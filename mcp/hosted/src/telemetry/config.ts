// Telemetry configuration, read from the environment once at start-up. Every knob has a
// default that is safe to ship: with no POSTHOG_PROJECT_TOKEN the service runs with a
// no-op analytics client and stdout-only logs, and makes no network request at all.

import { alertsInternalTest } from '../alerts/config.js';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export const LOG_LEVELS: readonly LogLevel[] = [ 'debug', 'info', 'warn', 'error' ];

export interface AnalyticsOptions {
    // the injected `context` argument: the model says why it calls a tool -> $mcp_intent.
    // The one signal about what users are trying to do, so it is on
    context: boolean;
    // the injected `llm_model` argument -> $mcp_llm_model. Self-reported and unverified, and
    // it costs schema bytes on every tool, so it is off
    captureModel: boolean;
    // the injected `conversation_id` argument plus an extra content block on tool results.
    // Off: the extra block breaks clients that parse content[0] as the result
    conversationId: boolean;
    sendToolsListEvent: boolean;
    sendInitializeEvent: boolean;
    // $exception events for unexpected failures (expected ones are filtered in beforeSend)
    exceptionAutocapture: boolean;
}

export interface TelemetryConfig {
    token?: string;
    host: string;
    // fraction (0..1) of SUCCESS events kept; errors are always kept
    sampleRate: number;
    // the same for live_update, the views' refresh poll: one open view polls every few
    // seconds, so its successes are sampled far harder (errors are still always kept)
    liveSampleRate: number;
    serviceName: string;
    serviceVersion: string;
    // immutable build identifier (git sha, image digest) -> $mcp_server_build
    serverBuild?: string;
    deployment: string;
    // every event and request line carries internal_test: true. Set while market alerts are on
    // anywhere but in production, so a staging copy stays out of the usage numbers
    internalTest: boolean;
    logLevel: LogLevel;
    // HMAC key for client_hash. Shared by every instance so one client hashes the same
    // everywhere on a given day; a random per-process key is used when it is missing
    clientHashSecret?: string;
    analytics: AnalyticsOptions;
    // error codes (from the tool's error envelope) that are normal operation, not faults:
    // they stay on $mcp_tool_call but produce no $exception
    expectedErrorCodes: readonly string[];
    // a shortened sample of each successful tool result as $mcp_response (the hosted server
    // returns public market data only). Off: successes keep only response_bytes
    responsePreview: boolean;
    // the cap on that sample's JSON, in bytes (errors keep their own 1 KB preview)
    responsePreviewBytes: number;
    // PostHog Logs: whether log lines are mirrored there at all (stdout always gets them)
    posthogLogs: boolean;
    // the lowest level mirrored to PostHog Logs; a line must also pass logLevel. The
    // per-request summary line ("request") is the exception: at info it is the bulk of the
    // volume, so it goes only when its request is sampled in (below), or when it is a
    // warning or an error at or above this level
    posthogLogLevel: LogLevel;
    // the fraction of successful (info) per-request lines mirrored, decided per request id.
    // 0 keeps them on stdout only; failed requests' lines (warn, error) always go
    posthogLogRequestSampleRate: number;
    // per-HTTP-request timeout towards PostHog
    requestTimeoutMs: number;
    // directory stack frames are made relative to (absolute paths are never sent)
    appRoot: string;
    // test seams: where JSON log lines go, the fetch used for every PostHog request, the clock
    stdout?: (line: string) => void;
    fetch?: typeof globalThis.fetch;
    now?: () => number;
}

export const DEFAULT_HOST = 'https://eu.i.posthog.com';

// Codes a tool returns while working as designed: the caller asked for something that does
// not exist or is not offered here, an exchange throttled or was unreachable, or the client
// hung up before the answer (CANCELLED). Counting them as exceptions would bury real faults
// (INTERNAL_ERROR, EXCHANGE_ERROR, UNKNOWN_OUTCOME, thrown errors, any code not listed) under
// bot noise and outages. VALIDATION is the pseudo-code for an input-schema rejection by the SDK.
export const DEFAULT_EXPECTED_ERROR_CODES: readonly string[] = Object.freeze ([
    'VALIDATION',
    'RATE_LIMITED',
    'CANCELLED',
    'BAD_SYMBOL',
    'BAD_TIMEFRAME',
    'BAD_REQUEST',
    'NOT_SUPPORTED',
    'UNKNOWN_EXCHANGE',
    'UNKNOWN_ACCOUNT',
    'UNKNOWN_METHOD',
    'TIER_DISABLED',
    'USE_GET_TOOL',
    'USE_WATCH_TOOLS',
    'EXCHANGE_UNAVAILABLE',
    'TIMEOUT',
    'RESULT_TOO_LARGE',
    'EXCHANGE_WARMING',
    'LIVE_UNAVAILABLE',
    // the alert tools (the codes of the alerts service)
    'INVALID_RULE',
    'UNKNOWN_SYMBOL',
    'DESTINATION_REFUSED',
    'UNAUTHORIZED',
    'ALERTS_ID_NEEDED',
    'NOT_FOUND',
    'LIMIT_REACHED',
    'STILL_LOADING',
    'EXCHANGE_BUSY',
    'FEED_UNAVAILABLE',
    'UNAVAILABLE',
]);

function flag (value: string | undefined, fallback: boolean): boolean {
    if (value === undefined || value.trim () === '') {
        return fallback;
    }
    return /^(1|true|yes|on)$/i.test (value.trim ());
}

// a sampling rate: a plain number from 0 to 1, or unset. Anything else ("1%", "0,05", "5")
// fails at start-up, like an unknown on/off value, instead of becoming a rate nobody chose
function rate (name: string, value: string | undefined, fallback = 1): number {
    if (value === undefined || value.trim () === '') {
        return fallback;
    }
    const trimmed = value.trim ();
    const parsed = Number (trimmed);
    if (!/^(0|1|0?\.[0-9]+|1\.0*)$/.test (trimmed) || !Number.isFinite (parsed) || parsed < 0 || parsed > 1) {
        throw new Error (name + ' must be a number from 0 to 1 (e.g. 0.05), got ' + JSON.stringify (value));
    }
    return parsed;
}

function level (value: string | undefined, fallback: LogLevel = 'info'): LogLevel {
    const lower = (value ?? '').trim ().toLowerCase ();
    return (LOG_LEVELS as readonly string[]).includes (lower) ? (lower as LogLevel) : fallback;
}

export const DEFAULT_RESPONSE_PREVIEW_BYTES = 4096;
export const MIN_RESPONSE_PREVIEW_BYTES = 256;
export const MAX_RESPONSE_PREVIEW_BYTES = 32768;

// a byte cap: a whole number in range, or unset. Anything else fails at start-up
function bytes (name: string, value: string | undefined, fallback: number, min: number, max: number): number {
    if (value === undefined || value.trim () === '') {
        return fallback;
    }
    const trimmed = value.trim ();
    const parsed = Number (trimmed);
    if (!/^[0-9]+$/.test (trimmed) || parsed < min || parsed > max) {
        throw new Error (name + ' must be a whole number of bytes from ' + min + ' to ' + max + ', got ' + JSON.stringify (value));
    }
    return parsed;
}

export function telemetryConfigFromEnv (env: Record<string, string | undefined> = process.env): TelemetryConfig {
    const token = (env['POSTHOG_PROJECT_TOKEN'] ?? '').trim ();
    const extraCodes = (env['POSTHOG_EXPECTED_ERROR_CODES'] ?? '').split (',').map ((code) => code.trim ()).filter ((code) => code.length > 0);
    return {
        'token': (token === '') ? undefined : token,
        'host': (env['POSTHOG_HOST'] ?? '').trim ().replace (/\/+$/, '') || DEFAULT_HOST,
        'sampleRate': rate ('POSTHOG_SAMPLE_RATE', env['POSTHOG_SAMPLE_RATE']),
        'liveSampleRate': rate ('LIVE_TELEMETRY_SAMPLE_RATE', env['LIVE_TELEMETRY_SAMPLE_RATE'], 0.01),
        'serviceName': env['SERVICE_NAME'] || 'ccxt-mcp-hosted',
        'serviceVersion': env['SERVICE_VERSION'] || 'dev',
        'serverBuild': env['SERVER_BUILD'] || env['GIT_SHA'] || undefined,
        'deployment': env['DEPLOYMENT_ENV'] || 'development',
        'internalTest': alertsInternalTest (env),
        'logLevel': level (env['LOG_LEVEL']),
        'clientHashSecret': env['CLIENT_HASH_SECRET'] || undefined,
        'analytics': {
            'context': flag (env['POSTHOG_CONTEXT'], true),
            'captureModel': flag (env['POSTHOG_CAPTURE_MODEL'], false),
            'conversationId': flag (env['POSTHOG_CONVERSATION_ID'], false),
            'sendToolsListEvent': flag (env['POSTHOG_TOOLS_LIST_EVENT'], true),
            'sendInitializeEvent': flag (env['POSTHOG_INITIALIZE_EVENT'], true),
            'exceptionAutocapture': flag (env['POSTHOG_EXCEPTIONS'], true),
        },
        'expectedErrorCodes': [ ...DEFAULT_EXPECTED_ERROR_CODES, ...extraCodes ],
        'responsePreview': flag (env['POSTHOG_RESPONSE_PREVIEW'], true),
        'responsePreviewBytes': bytes ('POSTHOG_RESPONSE_PREVIEW_BYTES', env['POSTHOG_RESPONSE_PREVIEW_BYTES'], DEFAULT_RESPONSE_PREVIEW_BYTES, MIN_RESPONSE_PREVIEW_BYTES, MAX_RESPONSE_PREVIEW_BYTES),
        'posthogLogs': flag (env['POSTHOG_LOGS'], true),
        'posthogLogLevel': level (env['POSTHOG_LOGS_LEVEL'], 'info'),
        'posthogLogRequestSampleRate': rate ('POSTHOG_LOGS_REQUEST_SAMPLE_RATE', env['POSTHOG_LOGS_REQUEST_SAMPLE_RATE'], 0),
        'requestTimeoutMs': 5000,
        'appRoot': process.cwd (),
    };
}

// a config with every default filled in, for callers (tests, the live harness) that only
// set a few fields
export function resolveTelemetryConfig (partial: Partial<TelemetryConfig> = {}): TelemetryConfig {
    const base = telemetryConfigFromEnv ({});
    return {
        ...base,
        ...partial,
        'analytics': { ...base.analytics, ...(partial.analytics ?? {}) },
    };
}
