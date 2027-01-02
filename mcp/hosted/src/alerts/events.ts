import { createHash } from 'node:crypto';
import { z } from 'zod';
import { ProtocolError, type McpServer } from '@modelcontextprotocol/server';
import type { ServerContext } from '../../../ts/types.js';
import { currentCallScope } from '../scope.js';
import { AlertsApiError, eventsOf, type AlertsClient } from './client.js';
import { EVENT_TYPES } from './eventTypes.js';

// MCP Events (SEP-3415, and OpenAI's older profile of it) by webhook and poll. These handlers
// check the shape of a request and translate; the alerts service owns subscriptions, callback
// checks, cursors and sending.

export const EVENTS_EXTENSION_ID = 'io.modelcontextprotocol/events';
// the requests whose params.name must be repeated in the Mcp-Name header
export const NAMED_EVENT_METHODS: ReadonlySet<string> = new Set ([ 'events/subscribe', 'events/unsubscribe', 'events/poll' ]);

const CODES = { 'notFound': -32023, 'forbidden': -32024, 'exhausted': -32025, 'unsupported': -32026, 'callback': -32027, 'callbackOpenai': -32015, 'limited': -32000, 'params': -32602, 'internal': -32603 } as const;

type Profile = 'sep' | 'openai';

const milliseconds = z.number ().int ().min (0);
const named = z.object ({ 'name': z.string (), 'arguments': z.record (z.string (), z.unknown ()).default ({}) });
const LIST = z.object ({ 'cursor': z.string ().nullish () });
const SUBSCRIBE = named.extend ({
    'delivery': z.object ({ 'mode': z.string (), 'url': z.string ().optional (), 'secret': z.string ().optional () }),
    'cursor': z.string ().max (4096).nullish (),
    'maxAgeMs': milliseconds.nullish (),
    'ttlMs': milliseconds.nullish (),
});
const UNSUBSCRIBE = named.extend ({ 'delivery': z.object ({ 'mode': z.string ().optional (), 'url': z.string () }) });
const POLL = named.extend ({ 'cursor': z.string ().max (4096).nullish (), 'maxAgeMs': milliseconds.nullish (), 'maxEvents': z.number ().int ().min (1).nullish () });

// the service takes cursors of up to 200 characters. A longer one is not ours, and cut it stays
// what it was: unknown, which the answer says with truncated
function cursorOf (cursor: string | null | undefined): string | null {
    return cursor?.slice (0, 200) ?? null;
}

function forbidden (reason: string): ProtocolError {
    return new ProtocolError (CODES.forbidden, 'Forbidden', { reason });
}

function invalidParams (message: string): ProtocolError {
    return new ProtocolError (CODES.params, message);
}

// Always HTTP 200: a 401 or 403 would tell a client that this server wants a sign-in. A
// temporary fault must not look permanent, or a client drops its subscription over it
function protocolError (error: unknown, profile: Profile): unknown {
    if (!(error instanceof AlertsApiError)) {
        return error;
    }
    const reason = error.details.reason;
    if (reason === 'callback_not_accepted') {
        return forbidden (reason);
    }
    switch (error.code) {
        case 'ALERTS_ID_NEEDED':
            return forbidden ('alerts_id_required');
        case 'UNAUTHORIZED':
            return forbidden ('alerts_id_not_valid');
        case 'SUBSCRIPTION_DELETED':
            return forbidden ('Deleted by the user');
        case 'NOT_FOUND':
            return new ProtocolError (CODES.notFound, 'NotFound', { 'kind': 'subscription' });
        case 'INVALID_RULE':
        case 'UNKNOWN_EXCHANGE':
        case 'UNKNOWN_SYMBOL':
        case 'NOT_SUPPORTED':
            return new ProtocolError (CODES.params, error.message, { 'reason': error.code, ...((error.details.suggestions === undefined) ? {} : { 'suggestions': error.details.suggestions }) });
        case 'LIMIT_REACHED':
            return new ProtocolError (CODES.exhausted, 'ResourceExhausted', { 'limit': 'subscriptions' });
        case 'DESTINATION_REFUSED':
            return new ProtocolError ((profile === 'openai') ? CODES.callbackOpenai : CODES.callback, 'CallbackEndpointError', { 'reason': reason ?? 'refused' });
        case 'RATE_LIMITED':
            return new ProtocolError (CODES.limited, 'too many requests', { 'reason': 'rate_limited', 'retryAfterSeconds': error.retryAfterSeconds ?? 5 });
        default:
            return new ProtocolError (CODES.internal, error.message, { 'reason': error.code, 'retryAfterSeconds': error.retryAfterSeconds ?? 5 });
    }
}

function checkName (name: string): void {
    if (!EVENT_TYPES.some ((type) => type.name === name)) {
        throw new ProtocolError (CODES.notFound, 'NotFound', { 'kind': 'event' });
    }
}

// the parts of a callback that need no network: the rest is the service's guarded request
function checkCallback (url: string | undefined, secret: string | undefined): { url: string, secret: string } {
    const parsed = (url !== undefined && url.length <= 2048 && URL.canParse (url)) ? new URL (url) : undefined;
    if (parsed === undefined || parsed.protocol !== 'https:' || parsed.username !== '' || parsed.password !== '' || url?.includes ('#')) {
        throw invalidParams ('delivery.url must be an https address without credentials or a fragment, at most 2048 characters');
    }
    const encoded = /^whsec_([A-Za-z0-9+/]+={0,2})$/.exec (secret ?? '')?.[1];
    const bytes = Buffer.from (encoded ?? '', 'base64');
    if (encoded === undefined || bytes.toString ('base64').replace (/=+$/, '') !== encoded.replace (/=+$/, '') || bytes.length < 24 || bytes.length > 64) {
        throw invalidParams ('delivery.secret must be whsec_ followed by the base64 of 24 to 64 bytes');
    }
    return { 'url': url as string, 'secret': secret as string };
}

const APP_NAMES: Record<string, string> = { 'chatgpt': 'ChatGPT', 'codex': 'Codex', 'claude_code': 'Claude Code', 'claude': 'Claude', 'cursor': 'Cursor', 'vscode': 'VS Code', 'gemini': 'Gemini' };

// what the panel shows the person: which app made this subscription
function appName (): string | null {
    const caller = currentCallScope ()?.alerts;
    const known = APP_NAMES[caller?.family ?? ''];
    const own = caller?.clientName?.replace (/[^\p{L}\p{N} ._-]/gu, '').trim ().slice (0, 40);
    return known ?? ((own !== undefined && own !== '') ? own : null);
}

export function registerEvents (server: McpServer, ctx: ServerContext, client: AlertsClient, openaiAllowed: boolean): void {
    // ChatGPT and OpenClaw read the top-level key; the extension exists only from 2026-07-28 on
    server.server.registerCapabilities ({ 'events': {}, ...((ctx.era === 'modern') ? { 'extensions': { [EVENTS_EXTENSION_ID]: {} } } : {}) } as any);

    // decided per subscription, because the service delivers long after this request
    const profile = (): Profile => ((currentCallScope ()?.alerts?.openai === true || ctx.era !== 'modern') ? 'openai' : 'sep');

    const handle = <S extends z.ZodType> (method: string, params: S, handler: (params: z.output<S>, request: any) => Promise<any>) => {
        (server.server.setRequestHandler as any) (method, { params }, async (given: z.output<S>, request: any) => {
            try {
                return await handler (given, request);
            } catch (error) {
                throw protocolError (error, profile ());
            }
        });
    };

    // the Alerts ID of a webhook request. Without one only ChatGPT's own callback may be
    // accepted, and the service decides whether it is
    const webhookOwner = (name: string): string | undefined => {
        const alertsId = currentCallScope ()?.alerts?.alertsId;
        if (alertsId === undefined && (!openaiAllowed || name === 'alert.fired')) {
            throw forbidden ('alerts_id_required');
        }
        return alertsId;
    };

    handle ('events/list', LIST, async () => ({ 'events': EVENT_TYPES }));

    handle ('events/subscribe', SUBSCRIBE, async (params, request) => {
        checkName (params.name);
        if (params.delivery.mode !== 'webhook') {
            throw new ProtocolError (CODES.unsupported, 'Unsupported', { 'feature': 'deliveryMode', 'value': params.delivery.mode.slice (0, 64) });
        }
        const bearer = webhookOwner (params.name);
        const { url, secret } = checkCallback (params.delivery.url, params.delivery.secret);
        const session = request?.mcpReq?._meta?.['openai/session'];
        const granted = await client.call ('POST', '/internal/events/subscribe', { bearer, 'body': {
            'name': params.name,
            'arguments': params.arguments,
            url,
            secret,
            'cursor': cursorOf (params.cursor),
            'maxAgeMs': params.maxAgeMs ?? null,
            'ttlMs': params.ttlMs ?? null,
            'profile': profile (),
            'app': appName (),
            'openai': currentCallScope ()?.alerts?.openai === true,
            'session': (typeof session === 'string') ? createHash ('sha256').update (session).digest ('hex') : null,
        } });
        return {
            'id': granted.id,
            'refreshBefore': granted.refreshBefore,
            'cursor': granted.cursor ?? null,
            'truncated': granted.truncated === true,
            ...((granted.deliveryStatus === undefined) ? {} : { 'deliveryStatus': granted.deliveryStatus }),
        };
    });

    handle ('events/unsubscribe', UNSUBSCRIBE, async (params) => {
        checkName (params.name);
        const bearer = webhookOwner (params.name);
        try {
            await client.call ('POST', '/internal/events/unsubscribe', { bearer, 'body': { 'name': params.name, 'arguments': params.arguments, 'url': params.delivery.url, 'openai': currentCallScope ()?.alerts?.openai === true } });
        } catch (error) {
            // OpenAI asks for an unsubscribe that can be repeated
            if (profile () !== 'openai' || !(error instanceof AlertsApiError) || error.code !== 'NOT_FOUND') {
                throw error;
            }
        }
        return {};
    });

    handle ('events/poll', POLL, async (params) => {
        checkName (params.name);
        const own = params.name === 'alert.fired';
        const bearer = own ? currentCallScope ()?.alerts?.alertsId : undefined;
        if (own && bearer === undefined) {
            throw forbidden ('alerts_id_required');
        }
        const answer = await client.call ('POST', '/internal/events/poll', { bearer, 'body': { 'name': params.name, 'arguments': params.arguments, 'cursor': cursorOf (params.cursor), 'maxAgeMs': params.maxAgeMs ?? null, 'maxEvents': params.maxEvents ?? null } });
        return {
            'events': eventsOf (answer).map ((event) => ({ 'eventId': event.eventId, 'name': event.name, 'timestamp': event.timestamp, 'data': event.data })),
            'cursor': answer.cursor,
            'truncated': answer.truncated === true,
            'hasMore': answer.hasMore === true,
            'nextPollMs': answer.nextPollMs,
        };
    });
}

// clients whose current release does not send Mcp-Name on events/*. The header may be missing
// from them (and from OpenAI's addresses); a wrong one is refused from everybody
const WITHOUT_NAME_HEADER = new Set ([ 'hermes-agent', 'openclaw' ]);

function decodeHeader (value: string): string | undefined {
    const encoded = /^=\?base64\?(.*)\?=$/.exec (value)?.[1];
    if (encoded === undefined) {
        return value;
    }
    const bytes = Buffer.from (encoded, 'base64');
    return (bytes.toString ('base64') === encoded) ? bytes.toString ('utf8') : undefined;
}

// 2026-07-28 asks that params.name is repeated in Mcp-Name. The SDK checks it for the methods it
// knows; events/* is ours. Returns what is wrong, or undefined
export function nameHeaderProblem (method: string, name: unknown, header: string | null, caller: { clientName?: string, openai: boolean }): string | undefined {
    if (!NAMED_EVENT_METHODS.has (method)) {
        return undefined;
    }
    if (header === null) {
        return (caller.openai || WITHOUT_NAME_HEADER.has (caller.clientName ?? '')) ? undefined : 'the required Mcp-Name header is absent';
    }
    return (decodeHeader (header.trim ()) === name) ? undefined : 'the Mcp-Name header does not match params.name';
}
