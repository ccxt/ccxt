import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { loadConfig } from '../../src/config.js';
import { startHostedServer, type RunningServer } from '../../src/server.js';
import { createTelemetry, telemetryConfigFromEnv } from '../../src/telemetry/index.js';
import { createVenue } from '../helpers/venue.js';

// What the server answers, byte for byte, over the fake venue: the proof that the alerts code
// changes nothing while its flags are off. fixtures/off.json was written by running this file
// on the commit the alerts work started from. After a change of the market tools or views that
// is meant to be seen, write it again from a commit that has the change and no alerts code:
//     npx tsx hosted/test/alerts/capture.ts > hosted/test/alerts/fixtures/off.json

export interface CaptureOptions {
    env?: Record<string, string>;
    analytics: boolean;
}

export type Capture = Record<string, { status: number, headers: Record<string, string>, bytes: number, sha256: string }>;

const VERSION = '2026-07-28';
const HEADERS_THAT_VARY = new Set ([ 'date', 'x-request-id', 'mcp-session-id' ]);

const ENVELOPE = {
    'io.modelcontextprotocol/protocolVersion': VERSION,
    'io.modelcontextprotocol/clientInfo': { 'name': 'capture', 'version': '1' },
    'io.modelcontextprotocol/clientCapabilities': { 'extensions': { 'io.modelcontextprotocol/ui': { 'mimeTypes': [ 'text/html;profile=mcp-app' ] } } },
};

// starts the server the way main.ts does (one environment for both configs), but with a
// PostHog that is a function in this process
export async function startForCapture (options: CaptureOptions): Promise<{ server: RunningServer, close: () => Promise<void> }> {
    const venue = createVenue ([ 'alpha', 'beta' ]);
    const env = { 'PORT': '0', 'HOST': '127.0.0.1', 'EXCHANGES': 'alpha,beta', 'MARKETS_REFRESH_MINUTES': '0', ...(options.env ?? {}) };
    const telemetry = await createTelemetry ({
        ...telemetryConfigFromEnv (env),
        'token': options.analytics ? 'phc_capture' : undefined,
        'clientHashSecret': 'capture',
        'stdout': () => {},
        'fetch': async () => new Response ('{}', { 'status': 200, 'headers': { 'content-type': 'application/json' } }),
    });
    const server = await startHostedServer ({ 'config': loadConfig (env, 'test'), 'ccxt': venue.module, telemetry });
    while (!server.hosted.ready ()) {
        await new Promise ((resolve) => setTimeout (resolve, 10));
    }
    return { server, 'close': async () => {
        venue.release ();
        await server.stop ('capture');
    } };
}

export async function capture (options: CaptureOptions): Promise<Capture> {
    const { server, close } = await startForCapture (options);
    const out: Capture = {};
    const record = async (name: string, response: Response): Promise<string> => {
        const text = await response.text ();
        const headers: Record<string, string> = {};
        response.headers.forEach ((value, key) => {
            headers[key] = HEADERS_THAT_VARY.has (key) ? 'varies' : value;
        });
        out[name] = { 'status': response.status, headers, 'bytes': Buffer.byteLength (text), 'sha256': createHash ('sha256').update (text).digest ('hex') };
        return text;
    };
    const post = async (era: 'legacy' | 'modern', label: string, method: string, params: any = {}, extra: Record<string, string> = {}): Promise<any> => {
        const modern = era === 'modern';
        const headers: Record<string, string> = { 'content-type': 'application/json', 'accept': 'application/json, text/event-stream', ...extra };
        if (modern) {
            headers['mcp-protocol-version'] = VERSION;
            headers['mcp-method'] = method;
            const name = params.name ?? params.uri;
            if (name !== undefined) {
                headers['mcp-name'] = name;
            }
        }
        const body = { 'jsonrpc': '2.0', 'id': 1, method, 'params': modern ? { ...params, '_meta': ENVELOPE } : params };
        const text = await record (era + ' ' + label, await fetch (server.url, { 'method': 'POST', headers, 'body': JSON.stringify (body) }));
        const json = text.startsWith ('{') ? text : text.split ('\n').filter ((line) => line.startsWith ('data:')).map ((line) => line.slice (5)).join ('');
        return (json.length > 0) ? JSON.parse (json) : undefined;
    };
    try {
        for (const era of [ 'legacy', 'modern' ] as const) {
            if (era === 'legacy') {
                await post (era, 'initialize', 'initialize', { 'protocolVersion': '2025-11-25', 'capabilities': {}, 'clientInfo': { 'name': 'capture', 'version': '1' } });
            } else {
                await post (era, 'server/discover', 'server/discover');
            }
            await post (era, 'tools/list', 'tools/list');
            const resources = await post (era, 'resources/list', 'resources/list');
            await post (era, 'resources/templates/list', 'resources/templates/list');
            await post (era, 'prompts/list', 'prompts/list');
            for (const resource of resources.result.resources) {
                await post (era, 'resources/read ' + resource.name, 'resources/read', { 'uri': resource.uri });
            }
            const ticker = { 'name': 'get_tickers', 'arguments': { 'exchange': 'alpha', 'symbols': [ 'BTC/USDT' ] } };
            await post (era, 'tools/call get_tickers', 'tools/call', ticker);
            await post (era, 'tools/call get_tickers with an Alerts ID', 'tools/call', ticker, { 'authorization': 'Bearer al_' + 'aB3'.repeat (10) + 'xx' });
            await post (era, 'tools/call show_chart', 'tools/call', { 'name': 'show_chart', 'arguments': { 'exchange': 'alpha', 'symbol': 'BTC/USDT', 'timeframe': '1h', 'since': 1700000000000, 'limit': 5 } });
            for (const tool of [ 'create_alert', 'alerts_panel' ]) {
                await post (era, 'tools/call ' + tool, 'tools/call', { 'name': tool, 'arguments': {} });
            }
            await post (era, 'events/list', 'events/list');
            for (const method of [ 'events/subscribe', 'events/unsubscribe', 'events/poll' ]) {
                await post (era, method, method, { 'name': 'price.crossed', 'arguments': { 'exchange': 'alpha', 'symbol': 'BTC/USDT', 'condition': 'crosses_above', 'value': '1' }, 'cursor': null });
            }
        }
        await record ('GET /mcp', await fetch (server.url));
        await record ('GET protected resource', await fetch (server.origin + '/.well-known/oauth-protected-resource'));
        await record ('GET /u/x/mcp', await fetch (server.origin + '/u/x/mcp'));
    } finally {
        await close ();
    }
    return out;
}

if (import.meta.url === pathToFileURL (process.argv[1] ?? '').href) {
    const result = { 'analyticsOff': await capture ({ 'analytics': false }), 'analyticsOn': await capture ({ 'analytics': true }) };
    process.stdout.write (JSON.stringify (result, null, 4) + '\n');
}
