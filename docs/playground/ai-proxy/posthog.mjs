// PostHog instrumentation for the playground's AI proxy (/opt/ccxt-ai-proxy/server.mjs on the
// docs box, which is not in this repository). Copy this file next to server.mjs and wire it in
// as README.md ("AI proxy analytics") shows.
//
// One PostHog LLM-analytics `$ai_generation` event per request (model, provider, latency,
// token counts when the upstream reports them, HTTP status, error, stream flag), plus
// warn/error records in PostHog Logs. No dependencies: Node 18+ fetch to PostHog's capture v1
// AI endpoint and its OTLP logs endpoint.
//
// Privacy: never the prompt or the completion, never the client IP. The distinct id is a
// salted hash of the client IP and the UTC date, so it groups one client's requests within a
// day and cannot be linked across days or back to the IP; events are personless.
//
// Off unless POSTHOG_PROJECT_TOKEN is set. Environment (e.g. in /etc/ccxt-ai-proxy.env):
//   POSTHOG_PROJECT_TOKEN  project token (phc_...); unset = nothing is sent
//   POSTHOG_HOST           ingestion host, default https://eu.i.posthog.com
//   POSTHOG_AI_PROVIDER    $ai_provider when the caller passes none, default "openrouter"
//   POSTHOG_ID_SALT        optional fixed salt for the daily client hash (default: random per
//                          process, so a restart also starts new ids)
import { createHash, randomBytes, randomUUID } from 'node:crypto';

const TOKEN = (process.env.POSTHOG_PROJECT_TOKEN ?? '').trim();
const HOST = (process.env.POSTHOG_HOST || 'https://eu.i.posthog.com').replace(/\/+$/, '');
const PROVIDER = process.env.POSTHOG_AI_PROVIDER || 'openrouter';
const SALT = process.env.POSTHOG_ID_SALT || randomBytes(32).toString('hex');
const SERVICE = 'ccxt-ai-proxy';
const TIMEOUT_MS = 5000;

export const posthogEnabled = TOKEN.length > 0;

// RFC 9562 UUIDv7 (capture v1 asks for v7 event ids)
function uuidv7() {
  const bytes = randomBytes(16);
  const ms = BigInt(Date.now());
  for (let i = 0; i < 6; i++) bytes[i] = Number((ms >> BigInt(8 * (5 - i))) & 0xffn);
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function dailyClientId(clientIp) {
  const day = new Date().toISOString().slice(0, 10);
  const digest = createHash('sha256').update(`${SALT}|${day}|${clientIp ?? ''}`).digest('hex');
  return `ai-client-${digest.slice(0, 32)}`;
}

function post(path, body) {
  return fetch(`${HOST}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
    .then((res) => res.body?.cancel())
    .catch(() => {}); // analytics must never break or slow down the proxy
}

// An error's class and code (TimeoutError, TypeError:ECONNRESET), not its message: upstream
// messages can quote the request. A string is taken as an operator-chosen label.
function errorText(error) {
  if (!error) return undefined;
  if (error instanceof Error) {
    const code = error.code ?? error.cause?.code;
    return typeof code === 'string' ? `${error.name}:${code}` : error.name;
  }
  return String(error).slice(0, 200);
}

/**
 * Records warn/error lines in PostHog Logs (OTLP JSON, service.name ccxt-ai-proxy).
 * Pass only operational attributes: never a prompt, completion, key or IP.
 */
export function posthogLog(level, message, attributes = {}) {
  if (!posthogEnabled) return;
  const severity = { warn: 13, error: 17 }[level] ?? 9;
  void post('/i/v1/logs', {
    resourceLogs: [
      {
        resource: { attributes: [{ key: 'service.name', value: { stringValue: SERVICE } }] },
        scopeLogs: [
          {
            scope: { name: SERVICE },
            logRecords: [
              {
                timeUnixNano: `${Date.now()}000000`,
                severityNumber: severity,
                severityText: level.toUpperCase(),
                body: { stringValue: String(message) },
                attributes: Object.entries(attributes).map(([key, value]) => ({
                  key,
                  value: typeof value === 'number' ? { doubleValue: value } : typeof value === 'boolean' ? { boolValue: value } : { stringValue: String(value) },
                })),
              },
            ],
          },
        ],
      },
    ],
  });
}

// Pulls token usage out of an OpenAI-compatible response: the `usage` object of a JSON body
// or of the last SSE `data:` chunk that carries one (OpenRouter sends it at the end of a
// stream). Only the numbers are kept. The object is found by brace depth, not a regex:
// OpenRouter's usage nests prompt_tokens_details, completion_tokens_details and cost_details.
// Braces inside JSON strings are skipped. An object cut off at the end of `text` is left for
// the next chunk, which the caller's tail buffer re-scans.
function usageFrom(text, usage) {
  const pattern = /"usage"\s*:\s*\{/g;
  let match;
  while ((match = pattern.exec(text)) !== null) {
    const start = match.index + match[0].length - 1;
    let depth = 0;
    let inString = false;
    let end = -1;
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (inString) {
        if (ch === '\\') i++;
        else if (ch === '"') inString = false;
      } else if (ch === '"') inString = true;
      else if (ch === '{') depth++;
      else if (ch === '}' && --depth === 0) {
        end = i;
        break;
      }
    }
    if (end === -1) return;
    try {
      const parsed = JSON.parse(text.slice(start, end + 1));
      if (typeof parsed.prompt_tokens === 'number') usage.input = parsed.prompt_tokens;
      if (typeof parsed.completion_tokens === 'number') usage.output = parsed.completion_tokens;
      if (typeof parsed.cost === 'number') usage.cost = parsed.cost;
    } catch {
      // not JSON after all (a "usage" key inside a string): skip it
    }
    pattern.lastIndex = end + 1;
  }
}

/**
 * Starts timing one AI request. Call `observe(chunk)` for each upstream chunk (optional:
 * it only reads token usage) and `end({ status, error })` once when the response is done.
 *
 *   const gen = startGeneration({ clientIp, model, stream, traceId })
 *   gen.observe(chunk)          // Buffer, Uint8Array or string
 *   gen.end({ status: 200 })    // or { status: 502, error }
 */
export function startGeneration({ clientIp, model, provider, stream = true, traceId } = {}) {
  const startedAt = Date.now();
  const usage = {};
  const decoder = new TextDecoder();
  let tail = '';
  let firstChunkAt;
  let ended = false;
  return {
    observe(chunk) {
      if (!posthogEnabled || ended || chunk == null) return;
      firstChunkAt ??= Date.now();
      const text = typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true });
      // keep a short tail so a usage object split across two chunks is still found
      const window = tail + text;
      if (window.includes('"usage"')) usageFrom(window, usage);
      tail = window.slice(-512);
    },
    end({ status, error, model: finalModel } = {}) {
      if (!posthogEnabled || ended) return;
      ended = true;
      const now = Date.now();
      const isError = Boolean(error) || (typeof status === 'number' && status >= 400);
      const properties = {
        $ai_trace_id: typeof traceId === 'string' && /^[\w.~@()!':|-]{1,128}$/.test(traceId) ? traceId : randomUUID(),
        $ai_session_id: null,
        $ai_span_name: 'playground_assistant',
        $ai_model: finalModel || model || 'unknown',
        $ai_provider: provider || PROVIDER,
        $ai_latency: (now - startedAt) / 1000,
        $ai_stream: Boolean(stream),
        $ai_http_status: status ?? null,
        $ai_is_error: isError,
        $geoip_disable: true,
        $process_person_profile: false,
        service: SERVICE,
      };
      if (firstChunkAt) properties.time_to_first_chunk_s = (firstChunkAt - startedAt) / 1000;
      if (usage.input !== undefined) properties.$ai_input_tokens = usage.input;
      if (usage.output !== undefined) properties.$ai_output_tokens = usage.output;
      if (usage.cost !== undefined) properties.$ai_total_cost_usd = usage.cost;
      if (isError) properties.$ai_error = errorText(error) ?? `HTTP ${status}`;
      // /batch/ (classic capture): /i/v1/ai/events rejects requests without the SDK's
      // PostHog-Sdk-Info / -Attempt / -Request-Id / -Request-Timestamp headers.
      void post('/batch/', {
        api_key: TOKEN,
        created_at: new Date(now).toISOString(),
        batch: [
          {
            event: '$ai_generation',
            uuid: uuidv7(),
            distinct_id: dailyClientId(clientIp),
            timestamp: new Date(now).toISOString(),
            options: { process_person_profile: false },
            properties,
          },
        ],
      });
      if (isError) {
        posthogLog(typeof status === 'number' && status < 500 ? 'warn' : 'error', 'AI request failed', {
          status: status ?? 0,
          error: properties.$ai_error,
          model: properties.$ai_model,
          trace_id: properties.$ai_trace_id,
        });
      }
    },
  };
}
