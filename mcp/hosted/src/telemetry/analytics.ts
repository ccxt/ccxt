import { createHash } from 'node:crypto';
import { ALERT_TOOLS } from '../alerts/names.js';
import { relativizePath, sanitizeParameters, scrub, capJson, jsonSize, truncateString, REDACTED, stripPathsInText, stripPathsDeep, redactSecretsInText, type ScrubLimits } from './redact.js';

// What beforeSend does to every event @posthog/mcp builds, as a function of the event and
// the request it belongs to, so it can be tested without a server. It runs after the SDK's
// own sanitizer and truncation; what it returns is final.

export const MAX_PARAMETERS_BYTES = 2048;
export const MAX_ERROR_PREVIEW_BYTES = 1024;
export const MAX_INTENT_CHARS = 1024;
// the shape of the sample of a successful result: a few items of each list (six keeps an
// OHLCV row [t, o, h, l, c, v] whole), short strings, enough to see what came back without
// carrying the whole payload
export const RESPONSE_PREVIEW_LIMITS: ScrubLimits = { 'maxString': 256, 'maxArray': 6, 'maxKeys': 25, 'maxDepth': 6 };

// mcp/ts/tools/live.ts LIVE_TOOL (kept literal: this module is loaded by the telemetry tests alone)
export const LIVE_TOOL_NAME = 'live_update';

export interface EventContext {
    sampleRate: number;
    // success events of live_update (the views' refresh poll) use this rate instead
    liveSampleRate?: number;
    expectedErrorCodes: ReadonlySet<string>;
    appRoot: string;
    // the byte cap of the sample of a successful result sent as $mcp_response; 0 or unset
    // sends none (only response_bytes)
    responsePreviewBytes?: number;
    // per-request values the request scope knows by the time the event is built
    cache?: string;
    exchange?: string;
    // this deployment's events are all tests (TelemetryConfig.internalTest)
    internalTest?: boolean;
    // told the id the SDK chose for this request, so log lines can carry the same one
    onIdentity?: (distinctId: string | undefined, sessionId: string | undefined) => void;
}

export interface CaptureEvent {
    event: string;
    distinct_id: string;
    properties: Record<string, unknown>;
    [key: string]: unknown;
}

// Deterministic: the same key always gets the same answer for a given rate, so a session
// (or a request, when there is no session) is kept or dropped whole and a re-run of a test
// sees the same events. Spread is uniform enough at sha256's first 32 bits.
export function sampledIn (key: string, rate: number): boolean {
    if (rate >= 1) {
        return true;
    }
    if (rate <= 0) {
        return false;
    }
    const bucket = createHash ('sha256').update (key).digest ().readUInt32BE (0) / 0x100000000;
    return bucket < rate;
}

const ENVELOPE_CODE = /^[A-Z][A-Z0-9_]{1,63}$/;
const VALIDATION_MESSAGE = /^(MCP error -32602: )?Input validation error/i;

function envelopeCode (text: unknown): string | undefined {
    if (typeof text !== 'string' || text.length === 0) {
        return undefined;
    }
    if (VALIDATION_MESSAGE.test (text)) {
        return 'VALIDATION';
    }
    if (text[0] !== '{') {
        return undefined;
    }
    try {
        const code = JSON.parse (text)?.error?.code;
        return (typeof code === 'string' && ENVELOPE_CODE.test (code)) ? code : undefined;
    } catch (e) {
        return undefined;
    }
}

// The tool's error code: a schema rejection by the SDK, or the code of the {ok:false,
// error:{code}} envelope every ccxt-mcp tool returns. A thrown error has none.
export function errorCodeOf (properties: Record<string, unknown>): string | undefined {
    if (properties['$mcp_error_type'] === 'validation') {
        return 'VALIDATION';
    }
    const response: any = properties['$mcp_response'];
    const first = Array.isArray (response?.content) ? response.content[0] : undefined;
    const exceptions: any = properties['$exception_list'];
    return envelopeCode (first?.text)
        ?? envelopeCode (properties['$mcp_error_message'])
        ?? envelopeCode (Array.isArray (exceptions) ? exceptions[0]?.value : undefined);
}

// the exchange id a call was about, read from its arguments before they are scrubbed; only
// something shaped like a ccxt id is kept, so a property never carries free text
export function exchangeOf (parameters: unknown): string | undefined {
    const value = (parameters as any)?.request?.params?.arguments?.exchange;
    return (typeof value === 'string' && /^[a-z][a-z0-9_]{0,31}$/.test (value)) ? value : undefined;
}

function toolNameOf (props: Record<string, unknown>): string | undefined {
    const fromParameters = (props['$mcp_parameters'] as any)?.request?.params?.name;
    const name = (typeof fromParameters === 'string') ? fromParameters : props['$mcp_tool_name'];
    return (typeof name === 'string') ? name : undefined;
}

function sampleKey (event: CaptureEvent): string {
    const props = event.properties;
    // a session the SDK generated for this one request is as good as random; the request
    // id is the stable key then (and the only one a test can predict)
    const session = props['$session_id'];
    if (typeof session === 'string' && session.length > 0 && props['$mcp_session_source'] !== 'generated') {
        return session;
    }
    const requestId = props['request_id'];
    if (typeof requestId === 'string' && requestId.length > 0) {
        return requestId;
    }
    return String (session ?? event.distinct_id ?? '');
}

function cleanExceptionList (list: unknown, appRoot: string): unknown {
    if (!Array.isArray (list)) {
        return list;
    }
    return list.slice (0, 5).map ((entry: any) => {
        if (entry === null || typeof entry !== 'object') {
            return entry;
        }
        const out: Record<string, unknown> = { ...entry };
        if (typeof entry.value === 'string') {
            out['value'] = truncateString (redactSecretsInText (stripPathsInText (entry.value)), MAX_ERROR_PREVIEW_BYTES);
        }
        const frames = entry.stacktrace?.frames;
        if (Array.isArray (frames)) {
            out['stacktrace'] = {
                ...entry.stacktrace,
                'frames': frames.slice (-50).map ((frame: any) => {
                    if (frame === null || typeof frame !== 'object' || typeof frame.filename !== 'string') {
                        return frame;
                    }
                    const filename = relativizePath (frame.filename, appRoot);
                    // our own frames are the ones worth grouping on in Error Tracking
                    const inApp = !filename.startsWith ('node_modules/') && !filename.startsWith ('node:');
                    const cleaned: Record<string, unknown> = { ...frame, filename, 'in_app': inApp };
                    if (typeof frame.abs_path === 'string') {
                        cleaned['abs_path'] = relativizePath (frame.abs_path, appRoot);
                    }
                    return cleaned;
                }),
            };
        }
        return out;
    });
}

// A tool's text block is usually the JSON of its {ok, data, meta} envelope: parsed, it is
// trimmed like any value (a few list items, short strings, secrets redacted) and written
// back as JSON. Text that is not JSON, or was already cut by the SDK's own 32 KB limit, keeps
// a redacted prefix.
function compactText (text: string, maxBytes: number): string {
    const trimmed = text.trim ();
    if (trimmed.startsWith ('{') || trimmed.startsWith ('[')) {
        try {
            return JSON.stringify (scrub (JSON.parse (trimmed), RESPONSE_PREVIEW_LIMITS));
        } catch (e) {
            // not JSON after all: the prefix below
        }
    }
    return truncateString (redactSecretsInText (text), maxBytes);
}

// The sample of a successful tool result sent as $mcp_response: the result's own shape
// (content blocks, structuredContent, isError) with every value scrubbed like an argument
// (credential-like keys and secret-shaped values redacted), lists cut to a few items,
// absolute paths reduced to file names, and the whole capped at maxBytes of JSON.
export function responsePreview (response: unknown, maxBytes: number): unknown {
    let compact: unknown;
    if (response !== null && typeof response === 'object' && !Array.isArray (response) && Array.isArray ((response as any).content)) {
        const { content, ...rest } = response as Record<string, unknown>;
        const blocks = (content as unknown[]).slice (0, RESPONSE_PREVIEW_LIMITS.maxArray).map ((block: any) => {
            if (block === null || typeof block !== 'object' || typeof block.text !== 'string') {
                return scrub (block, RESPONSE_PREVIEW_LIMITS);
            }
            const { text, ...other } = block;
            return { ...(scrub (other, RESPONSE_PREVIEW_LIMITS) as Record<string, unknown>), 'text': compactText (text, maxBytes) };
        });
        if ((content as unknown[]).length > RESPONSE_PREVIEW_LIMITS.maxArray) {
            blocks.push ('[' + ((content as unknown[]).length - RESPONSE_PREVIEW_LIMITS.maxArray) + ' more]');
        }
        compact = { ...(scrub (rest, RESPONSE_PREVIEW_LIMITS) as Record<string, unknown>), 'content': blocks };
    } else {
        compact = scrub (response, RESPONSE_PREVIEW_LIMITS);
    }
    return capJson (stripPathsDeep (compact), maxBytes);
}

// Returns the event to send, or null to drop it.
// ---- dimensions for dashboards ----------------------------------------------------------

// Which host family made the call. ChatGPT and Codex both say openai-mcp; Claude.ai and
// Claude Code both send the Claude-User agent, so the declared client name decides when
// there is one. The 2025-era stateless requests carry no client name (it is sent once, in
// initialize), so the User-Agent is the fallback there
export function clientFamily (clientName: unknown, userAgent: unknown): string {
    const name = (typeof clientName === 'string') ? clientName.toLowerCase () : '';
    const agent = (typeof userAgent === 'string') ? userAgent.toLowerCase () : '';
    if (isInternalTest (userAgent) || name.startsWith ('ccxt-')) {
        return 'internal';
    }
    // ChatGPT's Codex sends "openai-mcp/1.0.0 (Codex)"; the Codex CLI declares
    // "codex-mcp-client" in initialize only, so its later calls are matched on the User-Agent
    if (name.includes ('codex') || agent.includes ('codex')) {
        return 'codex';
    }
    if (name.startsWith ('openai-mcp') || agent.startsWith ('openai-mcp')) {
        return 'chatgpt';
    }
    if (name === 'claude-code' || agent.startsWith ('claude-code')) {
        return 'claude_code';
    }
    if (name === 'claude-ai' || name.startsWith ('anthropic/claude') || agent.startsWith ('claude-user')) {
        return 'claude';
    }
    if (name.includes ('cursor') || agent.includes ('cursor')) {
        return 'cursor';
    }
    if (name.includes ('visual studio code') || name.includes ('vscode')) {
        return 'vscode';
    }
    if (name.includes ('gemini') || agent.includes ('gemini')) {
        return 'gemini';
    }
    return (name.length > 0 || agent.length > 0) ? 'other' : 'unknown';
}

// this repository's smoke checks send a User-Agent starting with this
export const INTERNAL_TEST_AGENT = 'ccxt-mcp-smoke';

export function isInternalTest (userAgent: unknown): boolean {
    return typeof userAgent === 'string' && userAgent.toLowerCase ().startsWith (INTERNAL_TEST_AGENT);
}

// one coarse class per error code, so an error rate can leave out the expected answers
// (a mistyped symbol, a throttled exchange) and show what needs attention
const ERROR_CLASSES: Record<string, string> = {
    'VALIDATION': 'invalid_input',
    'BAD_SYMBOL': 'invalid_input',
    'BAD_TIMEFRAME': 'invalid_input',
    'BAD_REQUEST': 'invalid_input',
    'UNKNOWN_EXCHANGE': 'invalid_input',
    'NOT_SUPPORTED': 'invalid_input',
    'RATE_LIMITED': 'rate_limited',
    'OVERLOADED': 'rate_limited',
    'TOO_MANY_LISTENS': 'rate_limited',
    'EXCHANGE_UNAVAILABLE': 'upstream',
    'EXCHANGE_ERROR': 'upstream',
    'EXCHANGE_WARMING': 'upstream',
    'TIMEOUT': 'upstream',
    'LIVE_UNAVAILABLE': 'upstream',
    'INVALID_RULE': 'invalid_input',
    'UNKNOWN_SYMBOL': 'invalid_input',
    'DESTINATION_REFUSED': 'invalid_input',
    'UNAUTHORIZED': 'invalid_input',
    'ALERTS_ID_NEEDED': 'invalid_input',
    'NOT_FOUND': 'invalid_input',
    'LIMIT_REACHED': 'invalid_input',
    'STILL_LOADING': 'upstream',
    'EXCHANGE_BUSY': 'upstream',
    'FEED_UNAVAILABLE': 'upstream',
    'UNAVAILABLE': 'upstream',
    // the client hung up before the exchange answered: nothing failed on either side
    'CANCELLED': 'cancelled',
};

export function errorClass (code: string | undefined): string {
    if (code === undefined) {
        return 'unknown';
    }
    return Object.prototype.hasOwnProperty.call (ERROR_CLASSES, code) ? ERROR_CLASSES[code] : 'server';
}

// what a show_* view did, as the tool reported it (structuredContent.ui or meta.ui):
// displayed, attached, unsupported, unknown or off
function uiStatusOf (response: any): string | undefined {
    const structured = response?.structuredContent?.ui;
    if (typeof structured === 'string') {
        return structured.slice (0, 32);
    }
    const first = Array.isArray (response?.content) ? response.content[0] : undefined;
    if (typeof first?.text === 'string') {
        try {
            const meta = JSON.parse (first.text)?.meta?.ui;
            return (typeof meta === 'string') ? meta.slice (0, 32) : undefined;
        } catch (e) {
            return undefined;
        }
    }
    return undefined;
}

// Arguments of the alert tools that say what kind of alert it is and nothing about the person:
// no Alerts ID, address, note, level or free text ever leaves
const ALERT_PARAMETERS = [ 'kind', 'exchange', 'condition', 'window', 'fire', 'cooldown', 'type', 'action' ] as const;
const PLAIN_WORD = /^[a-z0-9][a-z0-9_]{0,31}$/;

function alertParameters (args: any): Record<string, string> {
    const out: Record<string, string> = {};
    for (const key of ALERT_PARAMETERS) {
        const value = args?.[key];
        if (typeof value === 'string' && PLAIN_WORD.test (value) && !redactSecretsInText (value).includes (REDACTED)) {
            out[key] = value;
        }
    }
    return out;
}

// An event of an alert tool: it is about one person's own data, so what the tools of public
// market data send (arguments, a sample of the result, error text, the model's words) is
// replaced by the few plain facts above
function reduceAlertEvent (props: Record<string, unknown>, tool: string, code: string | undefined): void {
    if ('$mcp_parameters' in props) {
        const args = (props['$mcp_parameters'] as any)?.request?.params?.arguments;
        props['$mcp_parameters'] = { 'request': { 'method': 'tools/call', 'params': { 'name': tool, 'arguments': alertParameters (args) } } };
    }
    if ('$mcp_response' in props) {
        props['response_bytes'] = jsonSize (props['$mcp_response']);
        delete props['$mcp_response'];
    }
    delete props['$mcp_intent'];
    if ('$mcp_error_message' in props) {
        props['$mcp_error_message'] = code ?? 'error';
    }
    if (Array.isArray (props['$exception_list'])) {
        props['$exception_list'] = props['$exception_list'].map ((entry: any) => ((entry !== null && typeof entry === 'object') ? { ...entry, 'value': code ?? 'error' } : entry));
    }
}

export function prepareEvent (event: CaptureEvent, context: EventContext): CaptureEvent | null {
    const props = event.properties;
    if (context.internalTest === true) {
        props['internal_test'] = true;
    }
    const isException = event.event === '$exception';
    const isError = isException || props['$mcp_is_error'] === true;
    context.onIdentity?.(event.distinct_id, (typeof props['$session_id'] === 'string') ? props['$session_id'] as string : undefined);
    const code = isError ? errorCodeOf (props) : undefined;
    if (code !== undefined) {
        props['error_code'] = code;
    }
    if (isError) {
        props['error_class'] = errorClass (code);
    }
    props['client_family'] = clientFamily (props['$mcp_client_name'], props['$mcp_client_user_agent']);
    // expected failures stay visible on $mcp_tool_call (is_error, error_code) but are not
    // faults, so they do not open Error Tracking issues
    if (isException && code !== undefined && context.expectedErrorCodes.has (code)) {
        return null;
    }
    // errors are always kept: they are rare and the reason to look at the data at all.
    // live_update polls are sampled at their own (much lower) rate: a view on screen polls
    // every few seconds, and one $mcp_tool_call per poll would drown everything else
    const live = toolNameOf (props) === LIVE_TOOL_NAME;
    const rate = (live && context.liveSampleRate !== undefined) ? context.liveSampleRate : context.sampleRate;
    if (!isError && !sampledIn (sampleKey (event), rate)) {
        return null;
    }
    // sample_rate: the success sampling rate in force. effective_sample_rate: the rate THIS
    // event was kept at (1 for errors, which are never sampled) — weight by its inverse
    props['sample_rate'] = rate;
    props['effective_sample_rate'] = isError ? 1 : rate;
    const alertTool = toolNameOf (props);
    if (alertTool !== undefined && ALERT_TOOLS.has (alertTool)) {
        reduceAlertEvent (props, alertTool, code);
    }
    if ('$mcp_parameters' in props) {
        const exchange = exchangeOf (props['$mcp_parameters']);
        if (exchange !== undefined) {
            props['exchange'] = exchange;
        }
        props['$mcp_parameters'] = sanitizeParameters (props['$mcp_parameters'], MAX_PARAMETERS_BYTES);
    }
    if (props['exchange'] === undefined && context.exchange !== undefined) {
        props['exchange'] = context.exchange;
    }
    if (context.cache !== undefined) {
        props['cache'] = context.cache;
    }
    const tool = toolNameOf (props);
    if (tool !== undefined && tool.startsWith ('show_') && !isError) {
        const ui = uiStatusOf (props['$mcp_response']);
        if (ui !== undefined) {
            props['ui_status'] = ui;
        }
    }
    if ('$mcp_response' in props) {
        // the hosted server returns public market data only, so a success keeps a shortened,
        // scrubbed sample (to see what the tools answer) next to its full size; with the
        // sample off it keeps only the size. An error keeps a short preview to debug with.
        // Account data (phase 2) must never take this path: see README.md
        props['response_bytes'] = jsonSize (props['$mcp_response']);
        const previewBytes = context.responsePreviewBytes ?? 0;
        if (isError) {
            props['$mcp_response'] = capJson (stripPathsDeep (scrub (props['$mcp_response'], { 'maxString': MAX_ERROR_PREVIEW_BYTES, 'maxArray': 5, 'maxKeys': 20, 'maxDepth': 5 })), MAX_ERROR_PREVIEW_BYTES);
        } else if (previewBytes > 0) {
            props['$mcp_response'] = responsePreview (props['$mcp_response'], previewBytes);
        } else {
            delete props['$mcp_response'];
        }
    }
    if (typeof props['$mcp_error_message'] === 'string') {
        // the tool's error text echoes the caller's arguments (BAD_SYMBOL names the symbol)
        props['$mcp_error_message'] = truncateString (redactSecretsInText (stripPathsInText (props['$mcp_error_message'] as string)), MAX_ERROR_PREVIEW_BYTES);
    }
    if (typeof props['$mcp_intent'] === 'string') {
        props['$mcp_intent'] = truncateString (redactSecretsInText (props['$mcp_intent'] as string), MAX_INTENT_CHARS);
    }
    if ('$exception_list' in props) {
        props['$exception_list'] = cleanExceptionList (props['$exception_list'], context.appRoot);
    }
    // the SDK does not send the caller's address, and nothing here may either
    delete props['$ip'];
    return event;
}
