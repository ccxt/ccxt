import { isLanguageId, type LanguageId } from "@/lib/languages";
import { AI_ENDPOINT, buildSystemPrompt } from "@/lib/ai/assistant";
import { clientIp, logEvent, truncate } from "@/lib/log";
import { captureServerEvent, captureServerException, serverLog } from "@/lib/posthog-server";

export const runtime = "nodejs";
export const maxDuration = 60;

type ChatMessage = { role: "user" | "assistant"; content: string };

export async function POST(request: Request) {
  if (!AI_ENDPOINT) {
    return Response.json(
      { error: "The AI assistant is not configured (PLAYGROUND_AI_URL is unset)." },
      { status: 503 },
    );
  }

  let body: {
    messages?: ChatMessage[];
    language?: string;
    code?: string;
  };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid JSON body" }, { status: 400 });
  }

  const messages = Array.isArray(body.messages) ? body.messages : [];
  if (messages.length === 0) {
    return Response.json({ error: "no messages" }, { status: 400 });
  }
  const language: LanguageId = isLanguageId(body.language ?? "") ? (body.language as LanguageId) : "ts";
  const code = typeof body.code === "string" ? body.code : "";

  const ip = clientIp(request);
  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  logEvent({
    kind: "ai",
    ip,
    ua: request.headers.get("user-agent") ?? "",
    language,
    prompt: truncate(lastUser?.content, 1000),
    turns: messages.length,
  });

  const payloadMessages = [
    { role: "system", content: buildSystemPrompt(language, code) },
    ...messages.map((m) => ({ role: m.role, content: m.content })),
  ];

  // PostHog (lib/posthog-server.ts): one playground_ai_request event per request with the
  // outcome and latency, never the prompt, the code or the IP. The trace id also goes to the
  // AI endpoint (X-Ai-Trace-Id), whose $ai_generation event (ai-proxy/posthog.mjs) carries
  // the same id, so the two can be joined.
  const traceId = crypto.randomUUID();
  const startedAt = Date.now();
  const report = (outcome: string, extra: Record<string, string | number | null> = {}) =>
    captureServerEvent("playground_ai_request", {
      language,
      turns: messages.length,
      outcome,
      trace_id: traceId,
      duration_ms: Date.now() - startedAt,
      ...extra,
    });

  let upstream: Response;
  try {
    upstream = await fetch(AI_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        // The endpoint meters per end user, and this server is the only hop
        // that knows who that is (nginx -> X-Forwarded-For -> clientIp).
        "X-Client-Ip": ip,
        "X-Ai-Trace-Id": traceId,
      },
      body: JSON.stringify({ stream: true, messages: payloadMessages }),
    });
  } catch (err) {
    const errorClass = err instanceof Error ? err.name : "unknown";
    report("unreachable", { error_class: errorClass });
    captureServerException(err, { source: "ai_route", trace_id: traceId });
    serverLog("error", "AI endpoint unreachable", { error_class: errorClass, trace_id: traceId });
    return Response.json({ error: "The AI assistant is unavailable right now." }, { status: 502 });
  }
  const ttfbMs = Date.now() - startedAt;

  if (!upstream.ok || !upstream.body) {
    // Upstream error bodies can describe deployment internals, so they are
    // logged for operators and never returned to the caller.
    const detail = (await upstream.text().catch(() => "")).slice(0, 300);
    logEvent({ kind: "ai_error", ip, status: upstream.status, detail });
    const rateLimited = upstream.status === 429;
    report(rateLimited ? "rate_limited" : "upstream_error", {
      status: upstream.status,
      error_class: `http_${upstream.status}`,
      ttfb_ms: ttfbMs,
    });
    if (!rateLimited) {
      serverLog("error", "AI endpoint returned an error", { status: upstream.status, trace_id: traceId });
    }
    if (upstream.status === 429) {
      return Response.json(
        { error: "You've sent a lot of requests — give it a minute and try again." },
        { status: 429 },
      );
    }
    return Response.json(
      { error: "The AI assistant is unavailable right now. Try again in a few seconds." },
      { status: 502 },
    );
  }

  const observed = observeStream(upstream.body, (outcome, errorClass) => {
    report(outcome, { status: upstream.status, ttfb_ms: ttfbMs, error_class: errorClass ?? null });
    if (outcome === "stream_error") {
      serverLog("warn", "AI stream broke off", { error_class: errorClass ?? "unknown", trace_id: traceId });
    }
  });

  return new Response(observed, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}

// Passes the upstream stream through unchanged and calls `done` once, when it ends: on the
// last chunk ("success"), on a read error ("stream_error"), or when the browser goes away
// ("client_aborted"). Only the outcome is reported; the chunks are never inspected.
function observeStream(
  source: ReadableStream<Uint8Array>,
  done: (outcome: "success" | "stream_error" | "client_aborted", errorClass?: string) => void,
): ReadableStream<Uint8Array> {
  const reader = source.getReader();
  let finished = false;
  const finish = (outcome: "success" | "stream_error" | "client_aborted", errorClass?: string) => {
    if (finished) return;
    finished = true;
    done(outcome, errorClass);
  };
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { value, done: end } = await reader.read();
        if (end) {
          controller.close();
          finish("success");
          return;
        }
        controller.enqueue(value);
      } catch (err) {
        controller.error(err);
        finish("stream_error", err instanceof Error ? err.name : "unknown");
      }
    },
    cancel(reason) {
      finish("client_aborted");
      return reader.cancel(reason);
    },
  });
}
