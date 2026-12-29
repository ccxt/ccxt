import { redact } from './redact.js';
import { ccxt } from './ccxt-loader.js';
import type { Envelope } from './format.js';
import { currentRequestScope } from './request-scope.js';

interface ErrorMapping {
    classes: string[];
    code: string;
    retryable: boolean;
    hint: (exchangeId: string | undefined, accountName: string | undefined) => string;
}

// most-specific first — matched by walking the ccxt error class prototype chain by name
const MAPPINGS: ErrorMapping[] = [
    {
        'classes': [ 'AuthenticationError', 'PermissionDenied', 'AccountSuspended' ],
        'code': 'AUTH_FAILED',
        'retryable': false,
        'hint': (exchangeId, accountName) => 'credentials for ' + (accountName ? 'account ' + JSON.stringify (accountName) : 'this account') + ' were rejected by ' + (exchangeId ?? 'the exchange') + ' — the key may lack permission for this call, be expired, or be live keys pointed at a testnet (or vice versa); the user must fix the local ccxt-mcp config',
    },
    {
        'classes': [ 'InsufficientFunds' ],
        'code': 'INSUFFICIENT_FUNDS',
        'retryable': false,
        'hint': () => 'check available balance with get_balance before retrying with a smaller amount',
    },
    {
        'classes': [ 'RateLimitExceeded', 'DDoSProtection' ],
        'code': 'RATE_LIMITED',
        'retryable': true,
        'hint': () => 'the exchange throttled this call — wait a few seconds before retrying',
    },
    {
        'classes': [ 'BadSymbol' ],
        'code': 'BAD_SYMBOL',
        'retryable': false,
        'hint': () => 'symbol not found on this exchange — resolve symbols with search_markets (or search_events on prediction exchanges)',
    },
    {
        'classes': [ 'OrderNotFound' ],
        'code': 'ORDER_NOT_FOUND',
        'retryable': false,
        'hint': () => 'the order may already be filled or canceled — verify with get_orders (status "closed" or "canceled")',
    },
    {
        'classes': [ 'InvalidOrder', 'DuplicateOrderId', 'OrderNotFillable', 'OrderImmediatelyFillable', 'ContractUnavailable' ],
        'code': 'INVALID_ORDER',
        'retryable': false,
        'hint': (exchangeId) => 'the exchange rejected the order parameters — check amount/price against the market limits from search_markets, and supported features via describe_method {"method": "createOrder", "exchange": "' + (exchangeId ?? '<exchange>') + '"}',
    },
    {
        'classes': [ 'NotSupported' ],
        'code': 'NOT_SUPPORTED',
        'retryable': false,
        'hint': (exchangeId) => (exchangeId ?? 'this exchange') + ' does not implement this method — check capabilities with describe_exchange',
    },
    {
        'classes': [ 'BadRequest', 'BadResponse', 'NullResponse', 'ArgumentsRequired' ],
        'code': 'BAD_REQUEST',
        'retryable': false,
        'hint': () => 'check the arguments against describe_method for this method',
    },
    {
        'classes': [ 'RequestTimeout' ],
        'code': 'TIMEOUT',
        'retryable': true,
        'hint': () => 'the request timed out — safe to retry for reads; for writes, reconcile first (see UNKNOWN_OUTCOME semantics)',
    },
    {
        'classes': [ 'ExchangeNotAvailable', 'OnMaintenance', 'NetworkError' ],
        'code': 'EXCHANGE_UNAVAILABLE',
        'retryable': true,
        'hint': () => 'the exchange is unreachable or under maintenance — retry later',
    },
];

// The hosted profile registers neither search_events nor describe_method, so a hint that
// points at them sends a hosted model to a tool that answers "not found"
const HOSTED_HINTS: Readonly<Record<string, string>> = Object.freeze ({
    'BAD_SYMBOL': 'symbol not found on this exchange — resolve symbols with search_markets',
    'BAD_REQUEST': 'check the arguments against the tool schema (describe_exchange lists what this exchange supports)',
});

export function errorClassNames (error: any): string[] {
    const names: string[] = [];
    let proto = Object.getPrototypeOf (error);
    while (proto && proto.constructor && proto.constructor.name !== 'Object') {
        names.push (proto.constructor.name);
        proto = Object.getPrototypeOf (proto);
    }
    return names;
}

export function isCcxtError (error: any): boolean {
    try {
        return (ccxt.BaseError !== undefined) && (error instanceof ccxt.BaseError);
    } catch (e) {
        return false;
    }
}

// A rejection that is expected background noise rather than a fault: ccxt.pro rejects
// in-flight watch futures with ExchangeClosedByUser (and low-level socket errors) whenever
// a stream socket is closed — on unsubscribe, idle-expiry, or shutdown. Some of these are
// internal ccxt futures the registry never holds a reference to, so they surface as
// process-level unhandled rejections; the long-lived server must log them quietly and keep
// serving rather than treat a routine stream close as an error.
export function isBenignStreamClose (reason: any): boolean {
    const name = String (reason?.constructor?.name ?? '');
    const message = String (reason?.message ?? reason ?? '');
    return /ClosedByUser|ConnectionClosed/.test (name)
        || /closed by user|socket hang up|ECONNRESET/i.test (message)
        // WebSocket teardown variants, incl. a stream stopped before its socket finished
        // connecting (rapid subscribe/unsubscribe churn)
        || /WebSocket (connection closed|was closed|is closed|is closing|is not open)/i.test (message)
        || /closed before the connection (is|was) established/i.test (message);
}

// An error that already knows its envelope: thrown by layers that sit between a tool and
// the exchange (the hosted server's guarded exchange layer: full queues, an open circuit
// breaker, a passed deadline) and mapped by run () as is. Without it those failures would
// reach toErrorEnvelope as plain Errors and be reported as INTERNAL_ERROR ccxt-mcp bugs.
export class ToolError extends Error {
    code: string;
    retryable: boolean;
    hint: string;
    retryAfterSeconds: number | undefined;

    constructor (code: string, message: string, options: { retryable?: boolean, hint?: string, retryAfterSeconds?: number } = {}) {
        super (message);
        this.code = code;
        this.retryable = options.retryable ?? false;
        this.hint = options.hint ?? '';
        this.retryAfterSeconds = options.retryAfterSeconds;
    }

    envelope (exchange?: string): Envelope {
        const body: Record<string, any> = {
            'code': this.code,
            'message': this.message,
            'retryable': this.retryable,
            'hint': this.hint,
        };
        if (this.retryAfterSeconds !== undefined) {
            body['retryAfterSeconds'] = this.retryAfterSeconds;
        }
        if (exchange !== undefined) {
            body['exchange'] = exchange;
        }
        return { 'ok': false, 'error': body };
    }
}

export interface ErrorContext {
    exchange?: string;
    account?: string;
    tool?: string;
    mutating?: boolean;
    clientOrderId?: string;
    hosted?: boolean; // defaults to the current request scope's deployment
}

export const HOSTED_ERROR_MESSAGE_MAX = 300;

const URL_PATTERN = /\b(?:https?|wss?):\/\/[^\s"'<>]+/gi;
// where an upstream body starts: an HTML/XML tag or a JSON object/array opening
const BODY_START = /<(?:!doctype|\?xml|[a-z][a-z0-9]*[\s>\/])|[[{]\s*["{[\]}]/i;

// The message an upstream (exchange or network) error may show the caller. ccxt messages
// embed the request URL and the raw response body ("kraken GET https://… 403 <html>…",
// "binance {"code":-1121,…}"). Locally that is the user's own diagnostic data and is
// returned as is (redacted). On the hosted server it would hand any anonymous caller
// arbitrary upstream pages and the exact URLs the server calls, so there the message keeps
// only the leading prose: no URLs, no bodies, at most HOSTED_ERROR_MESSAGE_MAX characters.
export function sanitizeUpstreamError (error: any, options: { hosted: boolean }): string {
    const message = redact (String (error?.message ?? error));
    if (!options.hosted) {
        return message;
    }
    let text = message;
    const bodyStart = text.search (BODY_START);
    if (bodyStart !== -1) {
        text = text.slice (0, bodyStart) + '[response body removed]';
    }
    text = text.replace (URL_PATTERN, '[url]').replace (/\s+/g, ' ').trim ();
    if (text.length > HOSTED_ERROR_MESSAGE_MAX) {
        text = text.slice (0, HOSTED_ERROR_MESSAGE_MAX - 1) + '…';
    }
    return text;
}

export function toErrorEnvelope (error: any, context: ErrorContext = {}): Envelope {
    const names = errorClassNames (error);
    let code = 'EXCHANGE_ERROR';
    let retryable = false;
    let hint = 'unexpected exchange error — the message above is the exchange\'s own response';
    for (const mapping of MAPPINGS) {
        if (mapping.classes.some ((cls) => names.includes (cls))) {
            code = mapping.code;
            retryable = mapping.retryable;
            hint = mapping.hint (context.exchange, context.account);
            break;
        }
    }
    if (!isCcxtError (error) && code === 'EXCHANGE_ERROR') {
        code = 'INTERNAL_ERROR';
        hint = 'this is a ccxt-mcp bug or environment problem, not an exchange response — report it at https://github.com/ccxt/ccxt/issues';
    }
    // a timeout/network failure AFTER a mutating call was dispatched means the order may
    // or may not exist — never auto-retry, reconcile instead. A plain OperationFailed (a valid
    // request that failed non-deterministically, e.g. binance -1006 "execution status unknown") is the same
    const operationFailed = (code === 'EXCHANGE_ERROR') && names.includes ('OperationFailed');
    if (context.mutating && (code === 'TIMEOUT' || code === 'EXCHANGE_UNAVAILABLE' || operationFailed)) {
        code = 'UNKNOWN_OUTCOME';
        retryable = false;
        hint = 'the write was dispatched but its outcome is unknown — do NOT resubmit; reconcile with get_orders (status "open", then "closed" — a market order may already be filled) '
            + (context.clientOrderId ? 'looking for clientOrderId ' + context.clientOrderId + ' ' : '')
            + 'before doing anything else';
    }
    // a LOCAL DNS/socket failure (getaddrinfo ENOTFOUND / EAI_AGAIN / ECONNRESET / ETIMEDOUT —
    // e.g. many concurrent cold market loads starving the resolver threadpool) is NOT the venue
    // being down; don't have the agent report the exchange as unreachable
    if (code === 'EXCHANGE_UNAVAILABLE' && /ENOTFOUND|EAI_AGAIN|getaddrinfo|ECONNRESET|ETIMEDOUT/i.test (String (error?.message ?? error))) {
        hint = 'could not reach ' + (context.exchange ?? 'the exchange') + ' — this looks like a LOCAL network/DNS failure (often DNS/threadpool exhaustion from too many concurrent cold market loads or watch_subscribe calls), NOT necessarily an exchange outage; reduce concurrency (a few at a time) and retry';
    }
    const hosted = context.hosted ?? currentRequestScope ()?.hosted ?? false;
    if (hosted && HOSTED_HINTS[code] !== undefined) {
        hint = HOSTED_HINTS[code];
    }
    const message = sanitizeUpstreamError (error, { hosted });
    const errorBody: Record<string, any> = {
        code,
        'type': names[0] ?? 'Error',
        message,
        retryable,
        hint,
    };
    if (context.exchange !== undefined) {
        errorBody['exchange'] = context.exchange;
    }
    return { 'ok': false, 'error': errorBody };
}
