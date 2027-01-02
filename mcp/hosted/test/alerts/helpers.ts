import { startHarness, type Harness } from '../helpers/harness.js';
import { FakeAlertsApi, SERVICE_KEY } from './fakeAlertsApi.js';

export interface AlertsHarness {
    api: FakeAlertsApi;
    mcp: Harness;
    close: () => Promise<void>;
}

export const FLAGS = { 'ALERTS_TOOLS': 'on', 'ALERTS_EVENTS': 'on', 'ALERTS_API_KEY': SERVICE_KEY, 'DEPLOYMENT_ENV': 'ci' };

// the hosted server with alerts on, in front of a fake alerts service
export async function startAlertsHarness (env: Record<string, string> = {}): Promise<AlertsHarness> {
    const api = await new FakeAlertsApi ().start ();
    const mcp = await startHarness ({ ...FLAGS, 'ALERTS_API_URL': api.url, 'RATE_LIMIT_PER_MINUTE': '60000', 'RATE_LIMIT_BURST': '1000', ...env });
    return { api, mcp, 'close': async () => {
        await mcp.close ();
        await api.stop ();
    } };
}

export type Era = 'legacy' | 'modern';
export const ERAS: readonly Era[] = [ 'legacy', 'modern' ];
const VERSION = '2026-07-28';

export interface Answer {
    status: number;
    result: any;
    error: any;
    text: string;
}

// one JSON-RPC request as a client of that era sends it. `drop` leaves headers out
export async function send (url: string, era: Era, method: string, params: any = {}, options: { headers?: Record<string, string>, drop?: string[], clientName?: string, capabilities?: any, meta?: any } = {}): Promise<Answer> {
    const headers: Record<string, string> = { 'content-type': 'application/json', 'accept': 'application/json, text/event-stream' };
    let sent = params;
    if (options.meta !== undefined) {
        sent = { ...params, '_meta': options.meta };
    }
    if (era === 'modern') {
        headers['mcp-protocol-version'] = VERSION;
        headers['mcp-method'] = method;
        if (typeof (params.name ?? params.uri) === 'string') {
            headers['mcp-name'] = params.name ?? params.uri;
        }
        sent = { ...params, '_meta': {
            'io.modelcontextprotocol/protocolVersion': VERSION,
            'io.modelcontextprotocol/clientInfo': { 'name': options.clientName ?? 'alerts-test', 'version': '1' },
            'io.modelcontextprotocol/clientCapabilities': options.capabilities ?? { 'extensions': { 'io.modelcontextprotocol/ui': { 'mimeTypes': [ 'text/html;profile=mcp-app' ] } } },
            ...(options.meta ?? {}),
        } };
    }
    for (const name of options.drop ?? []) {
        delete headers[name];
    }
    const response = await fetch (url, { 'method': 'POST', 'headers': { ...headers, ...(options.headers ?? {}) }, 'body': JSON.stringify ({ 'jsonrpc': '2.0', 'id': 7, method, 'params': sent }) });
    const text = await response.text ();
    const json = text.trim ().startsWith ('{') ? text : text.split ('\n').filter ((line) => line.startsWith ('data:')).map ((line) => line.slice (5)).join ('');
    const body = JSON.parse (json);
    return { 'status': response.status, 'result': body.result, 'error': body.error, text };
}

export interface ToolAnswer {
    result: any;
    data: any; // of the envelope in content
    error: any;
    text: string; // everything a model reads
    status: number;
}

export async function tool (url: string, era: Era, name: string, args: any, options: Parameters<typeof send>[4] = {}): Promise<ToolAnswer> {
    const answer = await send (url, era, 'tools/call', { name, 'arguments': args }, options);
    const text = (answer.result?.content ?? []).map ((block: any) => block.text).join ('\n');
    let envelope: any = {};
    try {
        envelope = JSON.parse (text);
    } catch (e) {
        // the SDK's own refusal is plain text
    }
    return { 'result': answer.result, 'data': envelope.data, 'error': envelope.error ?? answer.error, text, 'status': answer.status };
}

export const ID = /al_[A-Za-z0-9]{32}/g;
export const bearer = (alertsId: string) => ({ 'headers': { 'authorization': 'Bearer ' + alertsId } });
