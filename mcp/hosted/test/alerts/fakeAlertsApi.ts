import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createHash, randomBytes, randomUUID } from 'node:crypto';

// The alerts service as the MCP server sees it: the HTTP contract of its design (section C8),
// kept in memory, with switches for the faults the tests need. It judges Alerts IDs and passes
// for real, so a tool that sends the wrong one fails here too.

export const SERVICE_KEY = 'test-service-key-0123456789abcdef';

interface Owner {
    ref: string;
    alertsId: string;
    version: number;
    alerts: Map<string, any>;
    destinations: Map<string, any>;
    events: any[];
    deliveries: any[];
}

export interface SeenRequest {
    method: string;
    path: string;
    query: Record<string, string>;
    headers: http.IncomingHttpHeaders;
    body: any;
}

const STATUS: Record<string, number> = {
    'INVALID_RULE': 400, 'UNKNOWN_EXCHANGE': 400, 'UNKNOWN_SYMBOL': 400, 'NOT_SUPPORTED': 400, 'DESTINATION_REFUSED': 400,
    'UNAUTHORIZED': 401, 'ALERTS_ID_NEEDED': 401, 'NOT_FOUND': 404,
    'LIMIT_REACHED': 409, 'STILL_LOADING': 409, 'EXCHANGE_BUSY': 409, 'FEED_UNAVAILABLE': 409, 'SUBSCRIPTION_DELETED': 409,
    'RATE_LIMITED': 429, 'UNAVAILABLE': 503,
};

class Refusal extends Error {
    constructor (readonly code: string, message: string, readonly extra: Record<string, unknown> = {}) {
        super (message);
    }
}

function shortId (prefix: string): string {
    return prefix + Array.from (randomBytes (12), (byte) => 'abcdefghijklmnopqrstuvwxyz0123456789'[byte % 36]).join ('');
}

function newAlertsId (): string {
    return 'al_' + Array.from (randomBytes (32), (byte) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'[byte % 62]).join ('');
}

const KINDS = { 'price': [ 'crosses_above', 'crosses_below' ], 'price_move': [ 'rises_by', 'falls_by', 'moves_by' ], 'funding_rate': [ 'crosses_above', 'crosses_below' ] } as Record<string, string[]>;
const RULE = [ 'kind', 'exchange', 'symbol', 'condition', 'value', 'window', 'fire', 'cooldown' ];
const MASKED: Record<string, string> = {
    'telegram': '',
    'discord': 'https://discord.com/api/webhooks/1184…/k3Yq…',
    'slack': 'https://hooks.slack.com/services/T01…/B02…/x9fL…',
    'claude_task': 'https://api.anthropic.com/v1/claude_code/routines/rout…/fire',
};

export class FakeAlertsApi {
    owners: Owner[] = [];
    requests: SeenRequest[] = [];
    subscriptions = new Map<string, any> ();
    // switches
    loading = new Set<string> (); // exchanges that answer STILL_LOADING
    starting = new Set<string> (); // markets without a first price yet
    refuseGets = false; // the lists fail while changes work
    delayMs = 0;
    broken: 'no' | '500' | 'hang' | 'cut' | 'empty' = 'no'; // empty: 200 with {}
    refuse: Refusal | undefined; // the next call gets this error
    webhookEchoes = true;
    openaiCallback: RegExp | undefined;
    passTtlMs = 3600000;
    now: () => number = Date.now;
    seq = 1040;
    prices: Record<string, number> = { 'BTC/USDT': 96240, 'ETH/USDT': 3012, 'SOL/USDT:USDT': 212.4 };
    private server: http.Server | undefined;
    url = '';

    static refusal (code: string, message: string, extra: Record<string, unknown> = {}): Refusal {
        return new Refusal (code, message, extra);
    }

    async start (): Promise<this> {
        this.server = http.createServer ((request, response) => void this.serve (request, response));
        await new Promise<void> ((resolve) => this.server?.listen (0, '127.0.0.1', resolve));
        this.url = 'http://127.0.0.1:' + (this.server.address () as AddressInfo).port;
        return this;
    }

    async stop (): Promise<void> {
        this.server?.closeAllConnections ();
        await new Promise ((resolve) => this.server?.close (resolve));
    }

    calls (method: string, path: RegExp): SeenRequest[] {
        return this.requests.filter ((request) => request.method === method && path.test (request.path));
    }

    private async serve (request: http.IncomingMessage, response: http.ServerResponse): Promise<void> {
        const chunks: Buffer[] = [];
        for await (const chunk of request) {
            chunks.push (chunk as Buffer);
        }
        const url = new URL (request.url ?? '/', 'http://fake');
        const raw = Buffer.concat (chunks).toString ();
        const seen = { 'method': request.method ?? '', 'path': url.pathname, 'query': Object.fromEntries (url.searchParams), 'headers': request.headers, 'body': (raw.length > 0) ? JSON.parse (raw) : undefined };
        this.requests.push (seen);
        if (this.broken === 'hang') {
            return;
        }
        if (this.broken === 'cut') {
            request.socket.destroy ();
            return;
        }
        if (this.broken === 'empty') {
            response.writeHead (200, { 'content-type': 'application/json' }).end ('{}');
            return;
        }
        if (this.delayMs > 0) {
            await new Promise ((resolve) => setTimeout (resolve, this.delayMs));
        }
        let status = 200;
        let body: any;
        try {
            if (this.broken === '500') {
                response.writeHead (500, { 'content-type': 'text/html' }).end ('<html>oops</html>');
                return;
            }
            if (this.refuse !== undefined) {
                const refusal = this.refuse;
                this.refuse = undefined;
                throw refusal;
            }
            if (this.refuseGets && seen.method === 'GET') {
                throw new Refusal ('RATE_LIMITED', 'At most 60 calls a minute for one Alerts ID.', { 'retryAfterSeconds': 30 });
            }
            [ status, body ] = this.route (seen);
        } catch (error) {
            if (!(error instanceof Refusal)) {
                throw error;
            }
            status = STATUS[error.code];
            body = { 'error': { 'code': error.code, 'message': error.message, ...error.extra } };
        }
        response.writeHead (status, { 'content-type': 'application/json' }).end ((body === undefined) ? undefined : JSON.stringify (body));
    }

    // ---- who ----

    private pass (owner: Owner, firstIssued = this.now ()): { pass: string, expiresAt: string } {
        const expires = this.now () + this.passTtlMs;
        const body = Buffer.from (JSON.stringify ({ 'o': owner.ref, 'v': owner.version, 'i': firstIssued, 'e': expires })).toString ('base64url');
        return { 'pass': 'alp_' + body + '.' + createHash ('sha256').update ('pass' + body).digest ('base64url'), 'expiresAt': new Date (expires).toISOString () };
    }

    private owner (request: SeenRequest): { owner: Owner, pass?: any } {
        const bearer = /^Bearer (.+)$/.exec (request.headers.authorization ?? '')?.[1];
        if (bearer === undefined) {
            throw new Refusal ('ALERTS_ID_NEEDED', 'Send your Alerts ID.');
        }
        if (bearer.startsWith ('alp_')) {
            const [ body, mac ] = bearer.slice (4).split ('.');
            const read = (createHash ('sha256').update ('pass' + body).digest ('base64url') === mac) ? JSON.parse (Buffer.from (body, 'base64url').toString ()) : undefined;
            const owner = this.owners.find ((item) => item.ref === read?.o && item.version === read.v);
            if (owner === undefined || read.e <= this.now ()) {
                throw new Refusal ('UNAUTHORIZED', 'This pass is not valid.');
            }
            return { owner, 'pass': read };
        }
        const owner = this.owners.find ((item) => item.alertsId === bearer);
        if (owner === undefined) {
            throw new Refusal ('UNAUTHORIZED', 'This Alerts ID is not known.');
        }
        return { owner };
    }

    // ---- what ----

    private checkRule (input: any): any {
        const rule = Object.fromEntries (Object.entries (input).filter (([ key ]) => RULE.includes (key))) as any;
        const unknown = Object.keys (input).find ((key) => ![ ...RULE, 'note', 'destinationIds', 'previewId', 'origin', 'paused', 'renew' ].includes (key));
        if (unknown !== undefined) {
            throw new Refusal ('INVALID_RULE', 'Unknown field: ' + unknown + '.', { 'field': unknown });
        }
        if (KINDS[rule.kind]?.includes (rule.condition) !== true) {
            throw new Refusal ('INVALID_RULE', 'condition for ' + rule.kind + ' must be one of ' + String (KINDS[rule.kind]) + '.', { 'field': 'condition' });
        }
        if ((rule.kind === 'price') === String (rule.value).endsWith ('%')) {
            throw new Refusal ('INVALID_RULE', 'value needs a % sign for a move or a funding rate, and none for a price.', { 'field': 'value' });
        }
        if ((rule.kind === 'price_move') !== (rule.window !== undefined)) {
            throw new Refusal ('INVALID_RULE', 'window is only and always for price_move.', { 'field': 'window' });
        }
        if (rule.exchange === 'nowhere') {
            throw new Refusal ('UNKNOWN_EXCHANGE', 'There is no exchange "nowhere".', { 'field': 'exchange', 'suggestions': [ 'binance' ] });
        }
        if (this.loading.has (rule.exchange)) {
            throw new Refusal ('STILL_LOADING', 'The markets of ' + rule.exchange + ' are still loading.', { 'retryAfterSeconds': 5 });
        }
        if (this.prices[rule.symbol] === undefined) {
            throw new Refusal ('UNKNOWN_SYMBOL', rule.exchange + ' has no market ' + rule.symbol + '.', { 'field': 'symbol', 'suggestions': Object.keys (this.prices) });
        }
        return { ...rule, 'fire': rule.fire ?? 'repeat', ...((rule.fire === 'once') ? {} : { 'cooldown': rule.cooldown ?? '1h' }) };
    }

    private sentence (rule: any): string {
        const market = rule.symbol + ' on ' + rule.exchange[0].toUpperCase () + rule.exchange.slice (1);
        const value = String (rule.value).replace (/\B(?=(\d{3})+$)/g, ',');
        const often = { '5m': 'once every 5 minutes', '15m': 'once every 15 minutes', '1h': 'once an hour', '4h': 'once every 4 hours', '24h': 'once a day', '7d': 'once a week' } as Record<string, string>;
        const what = (rule.kind === 'price') ? market + ' trades at or ' + (rule.condition === 'crosses_above' ? 'above ' : 'below ') + value
            : (rule.kind === 'funding_rate') ? 'the funding rate of ' + market + ' is at or ' + (rule.condition === 'crosses_above' ? 'above ' : 'below ') + value
                : market + ' ' + ({ 'rises_by': 'rises ', 'falls_by': 'falls ', 'moves_by': 'moves ' } as Record<string, string>)[rule.condition] + value + ', compared with ' + rule.window + ' earlier';
        return (rule.fire === 'once') ? 'Once, when ' + what + '.' : 'Every time ' + what + ', at most ' + often[rule.cooldown] + '.';
    }

    private current (rule: any): any {
        const value = (rule.kind === 'price') ? String (this.prices[rule.symbol]) : ((rule.kind === 'price_move') ? '+3.2%' : '0.01%');
        return { value, 'at': new Date (this.now ()).toISOString () };
    }

    private view (owner: Owner, alert: any): any {
        const all = [ ...owner.destinations.values () ];
        const own = all.filter ((item) => (alert.channel === 'mcp_events') ? item.alertId === alert.id : (item.kind !== 'mcp' && (alert.destinationIds === null || alert.destinationIds.includes (item.id))));
        const ready = own.some ((item) => item.state === 'live');
        const status = (alert.state === 'paused') ? 'Paused.' : ((ready ? '' : 'Nowhere to send to yet: add Telegram or a webhook. ') + (this.starting.has (alert.symbol) ? 'Starting to watch.' : 'Watching live. ' + alert.symbol + ' is ' + this.current (alert).value + '.'));
        const { destinationIds, ...rest } = alert;
        return { ...rest, 'sentence': this.sentence (alert), status, 'delivery': ready ? 'ready' : 'waiting', 'allDestinations': destinationIds === null && alert.channel !== 'mcp_events', 'destinations': own.map ((item) => this.destination (item)), 'current': this.current (alert), 'feed': { 'mode': this.starting.has (alert.symbol) ? 'unavailable' : 'stream', 'delaySeconds': 0 }, 'expiresAt': new Date (this.now () + 30 * 86400000).toISOString () };
    }

    private destination (item: any): any {
        const { alertId: _alertId, ...rest } = item;
        return rest;
    }

    private find (map: Map<string, any>, id: string): any {
        const found = map.get (id);
        if (found === undefined) {
            throw new Refusal ('NOT_FOUND', 'Not found.');
        }
        return found;
    }

    // one firing, delivered (or not) to where the alert goes
    fire (owner: Owner, alert: any, options: { test?: boolean, only?: any } = {}): { eventId: string, deliveries: any[] } {
        this.seq += 1;
        const view = this.view (owner, alert);
        const at = new Date (this.now ()).toISOString ();
        const eventId = options.test ? 'evt_t' + this.seq : 'evt_' + alert.id.slice (4) + '_' + this.seq;
        const sentence = (options.test ? 'Test: ' + view.sentence : alert.symbol + ' on ' + alert.exchange + ' traded at or ' + (alert.condition === 'crosses_above' ? 'above ' : 'below ') + alert.value + '.');
        owner.events.push ({ eventId, 'name': 'price.crossed', 'timestamp': at, 'seq': this.seq, 'data': { 'alertId': alert.id, sentence, 'exchange': alert.exchange, 'symbol': alert.symbol, 'condition': alert.condition, 'value': alert.value, 'price': String (this.prices[alert.symbol]), 'late': false, ...(options.test ? { 'test': true } : {}) } });
        const to = (options.only === undefined) ? view.destinations.filter ((item: any) => item.state === 'live') : [ options.only ];
        const rows = (to.length > 0) ? to.map ((item: any) => ({ 'destination': { 'id': item.id, 'kind': item.kind, 'address': item.address }, 'state': 'delivered', 'reason': null, 'attempts': 1, 'httpStatus': (item.kind === 'telegram') ? null : 200, 'tookMs': 140, 'doneAt': at })) : [ { 'destination': null, 'state': 'skipped', 'reason': 'no_destination', 'attempts': 0, 'httpStatus': null, 'tookMs': null, 'doneAt': at } ];
        const deliveries = rows.map ((row: any) => ({ 'seq': this.seq, eventId, 'kind': options.test ? 'test' : 'firing', 'firedAt': at, sentence, 'alertId': alert.id, ...row }));
        owner.deliveries.unshift (...deliveries);
        if (!options.test) {
            alert.lastFiredAt = at;
        }
        return { eventId, deliveries };
    }

    private route (request: SeenRequest): [ number, any ] {
        const { method, path, body, query } = request;
        const service = request.headers['x-alerts-service-key'] === SERVICE_KEY;
        if (path.startsWith ('/internal/')) {
            if (!service) {
                throw new Refusal ('UNAUTHORIZED', 'A service key is needed.');
            }
            return this.internal (request);
        }
        const route = method + ' ' + path.replace ('/alerts/api/v1', '');
        if (route === 'GET /catalog') {
            return [ 200, { 'kinds': [], 'exchanges': [] } ];
        }
        if (route === 'POST /ids') {
            const owner: Owner = { 'ref': randomUUID (), 'alertsId': newAlertsId (), 'version': 1, 'alerts': new Map (), 'destinations': new Map (), 'events': [], 'deliveries': [] };
            this.owners.push (owner);
            return [ 201, { 'alertsId': owner.alertsId } ];
        }
        if (route === 'POST /alerts/preview') {
            const rule = this.checkRule (body);
            const beyond = rule.kind === 'price' && ((rule.condition === 'crosses_above') ? this.prices[rule.symbol] >= Number (rule.value) : this.prices[rule.symbol] <= Number (rule.value));
            return [ 200, { rule, 'sentence': this.sentence (rule), 'status': 'Watching live.', 'current': this.current (rule), 'alreadyBeyond': beyond, 'firings7d': 2, 'feed': { 'mode': 'stream', 'delaySeconds': 0 }, 'previewId': randomUUID () } ];
        }
        const { owner, pass } = this.owner (request);
        const needConfirm = () => {
            if (pass !== undefined && query['confirm'] !== 'true') {
                throw new Refusal ('UNAUTHORIZED', 'Confirm this in the panel.');
            }
        };
        if (route === 'POST /ids/replace') {
            needConfirm ();
            owner.alertsId = newAlertsId ();
            owner.version += 1;
            return [ 200, { 'alertsId': owner.alertsId } ];
        }
        if (route === 'DELETE /ids') {
            needConfirm ();
            this.owners.splice (this.owners.indexOf (owner), 1);
            return [ 204, undefined ];
        }
        if (route === 'GET /alerts') {
            return [ 200, { 'alerts': [ ...owner.alerts.values () ].map ((alert) => this.view (owner, alert)) } ];
        }
        if (route === 'POST /alerts') {
            const rule = this.checkRule (body);
            const same = [ ...owner.alerts.values () ].find ((alert) => RULE.every ((key) => alert[key] === rule[key]));
            if (same !== undefined) {
                return [ 200, { 'alert': this.view (owner, same), 'existing': true } ];
            }
            const alert = { 'id': shortId ('alr_'), ...rule, ...((body.note === undefined) ? {} : { 'note': body.note }), 'state': 'active', 'channel': body.origin ?? 'api', 'destinationIds': body.destinationIds ?? null, 'createdAt': new Date (this.now ()).toISOString (), 'lastFiredAt': null };
            owner.alerts.set (alert.id, alert);
            return [ 201, { 'alert': this.view (owner, alert), 'existing': false } ];
        }
        if (route === 'GET /destinations') {
            return [ 200, { 'destinations': [ ...owner.destinations.values () ].map ((item) => this.destination (item)) } ];
        }
        if (route === 'POST /destinations') {
            return this.addDestination (owner, body);
        }
        if (route === 'GET /events') {
            const after = (query['after'] === undefined) ? undefined : Number (/^c1\.(\d{16})$/.exec (query['after'])?.[1] ?? NaN);
            const events = owner.events.filter ((event) => !event.data.test && (after === undefined || event.seq > after) && (query['alert'] === undefined || event.data.alertId === query['alert']));
            return [ 200, { events, 'next': this.cursor (), 'truncated': Number.isNaN (after) } ];
        }
        if (route === 'GET /deliveries') {
            return [ 200, { 'deliveries': owner.deliveries.filter ((row) => query['alert'] === undefined || row.alertId === query['alert']).map (({ alertId: _alertId, ...row }) => row), 'next': null } ];
        }
        const match = /^\/alerts\/api\/v1\/(alerts|destinations)\/([a-z0-9_]+)(\/test)?$/.exec (path);
        if (match === null) {
            throw new Refusal ('NOT_FOUND', 'Not found.');
        }
        const map = (match[1] === 'alerts') ? owner.alerts : owner.destinations;
        const item = this.find (map, match[2]);
        if (method === 'DELETE') {
            map.delete (item.id);
            return [ 204, undefined ];
        }
        if (match[1] === 'destinations' && match[3] !== undefined) {
            item.state = 'live';
            const some = [ ...owner.alerts.values () ][0] ?? { 'id': 'alr_none', 'exchange': 'binance', 'symbol': 'BTC/USDT', 'condition': 'crosses_above', 'value': '1', 'kind': 'price', 'fire': 'once', 'destinationIds': null };
            return [ 200, this.fire (owner, some, { 'test': true, 'only': item }) ];
        }
        if (match[3] !== undefined) {
            return [ 200, this.fire (owner, item, { 'test': true }) ];
        }
        if (method === 'PATCH') {
            const { paused, renew: _renew, destinationIds, note, ...rule } = body;
            Object.assign (item, this.checkRule ({ ...Object.fromEntries (RULE.filter ((key) => item[key] !== undefined).map ((key) => [ key, item[key] ])), ...rule }));
            if (paused !== undefined) {
                item.state = paused ? 'paused' : 'active';
            }
            if (destinationIds !== undefined) {
                item.destinationIds = destinationIds;
            }
            if (note !== undefined) {
                item.note = note;
            }
        }
        return [ 200, { 'alert': this.view (owner, item) } ];
    }

    private addDestination (owner: Owner, body: any): [ number, any ] {
        const linkExpiresAt = new Date (this.now () + 7 * 86400000).toISOString ();
        const base = { 'id': shortId ('dst_'), 'kind': body.kind, ...((body.label === undefined) ? {} : { 'label': body.label }) };
        if (body.kind === 'webhook') {
            if (!String (body.url).startsWith ('https://')) {
                throw new Refusal ('DESTINATION_REFUSED', 'The address must start with https://.', { 'field': 'url', 'reason': 'blocked' });
            }
            const url = new URL (body.url);
            const masked = url.origin + url.pathname.split ('/').map ((part) => (/^(?=.*\d)(?=.*[a-z]).{7,}$/i.test (part) ? part.slice (0, 4) + '…' : part)).join ('/') + (url.search ? '?' + [ ...url.searchParams.keys () ].map ((key) => key + '=…').join ('&') : '');
            const destination = { ...base, 'address': masked, 'state': this.webhookEchoes ? 'live' : 'pending' };
            owner.destinations.set (destination.id, destination);
            return [ 201, { destination, 'secret': 'whsec_' + randomBytes (32).toString ('base64') } ];
        }
        const destination = { ...base, 'address': '', 'state': 'pending' };
        owner.destinations.set (destination.id, destination);
        const token = randomBytes (24).toString ('base64url').slice (0, 42);
        return [ 201, { destination, 'link': (body.kind === 'telegram') ? 'https://t.me/example_alerts_bot?start=t' + token : 'https://alerts.example.com/alerts/link#p' + token, linkExpiresAt } ];
    }

    // what a person does with the link
    connect (id: string, address?: string): void {
        for (const owner of this.owners) {
            const item = owner.destinations.get (id);
            if (item !== undefined) {
                item.state = 'live';
                item.address = address ?? (MASKED[item.kind] || 'Direct message to @example_user');
                item.lastOkAt = new Date (this.now ()).toISOString ();
            }
        }
    }

    private cursor (alertId?: string): string {
        return 'c1.' + String (this.seq).padStart (16, '0') + ((alertId === undefined) ? '' : '.' + alertId);
    }

    private internal (request: SeenRequest): [ number, any ] {
        const { path, body } = request;
        if (path === '/internal/panel-pass') {
            const { owner, pass } = this.owner (request);
            return [ 200, this.pass (owner, pass?.i) ];
        }
        const own = body.name === 'alert.fired';
        if (path === '/internal/events/poll') {
            if (body.cursor?.length > 200) {
                throw new Refusal ('INVALID_RULE', 'cursor is missing or not valid.', { 'field': 'cursor' });
            }
            const owner = own ? this.owner (request).owner : undefined;
            const alertId = own ? undefined : 'alr_poll00000001';
            if (!own) {
                this.checkRule ({ 'kind': { 'price.crossed': 'price', 'price.moved': 'price_move', 'funding.crossed': 'funding_rate' }[body.name as string], ...body.arguments });
            }
            const after = (body.cursor === null) ? undefined : /^c1\.(\d{16})/.exec (body.cursor)?.[1];
            const known = after !== undefined && Number (after) <= this.seq;
            const events = known ? (owner?.events ?? []).filter ((event) => event.seq > Number (after)).map ((event) => ({ ...event, 'eventId': event.eventId + '_a', 'name': 'alert.fired' })) : [];
            const max = body.maxEvents ?? 100;
            return [ 200, { 'events': events.slice (0, max), 'cursor': (events.length > max) ? 'c1.' + String (events[max - 1].seq).padStart (16, '0') : this.cursor (alertId), 'truncated': body.cursor !== null && !known, 'hasMore': events.length > max, 'nextPollMs': 15000 } ];
        }
        let principal: string;
        if (request.headers.authorization === undefined) {
            if (this.openaiCallback?.test (body.url) !== true) {
                throw new Refusal ('ALERTS_ID_NEEDED', 'This callback is not accepted.', (this.openaiCallback === undefined) ? {} : { 'reason': 'callback_not_accepted' });
            }
            principal = 'cb_' + createHash ('sha256').update (body.url).digest ('hex');
        } else {
            principal = 'owner:' + this.owner (request).owner.ref;
        }
        const id = 'sub_' + createHash ('sha256').update (JSON.stringify ([ principal, body.url, body.name, Object.entries (body.arguments).sort () ])).digest ('hex').slice (0, 32);
        if (path === '/internal/events/unsubscribe') {
            if (!this.subscriptions.delete (id)) {
                throw new Refusal ('NOT_FOUND', 'Not found.');
            }
            return [ 200, {} ];
        }
        const known = this.subscriptions.get (id);
        if (known?.deleted === true && body.cursor !== null) {
            throw new Refusal ('SUBSCRIPTION_DELETED', 'Deleted in the panel.');
        }
        if (!own && known === undefined) {
            this.checkRule ({ 'kind': { 'price.crossed': 'price', 'price.moved': 'price_move', 'funding.crossed': 'funding_rate' }[body.name as string], ...body.arguments });
        }
        if (/unreachable/.test (body.url)) {
            throw new Refusal ('DESTINATION_REFUSED', 'The callback did not answer the challenge.', { 'reason': 'challenge_failed' });
        }
        this.subscriptions.set (id, { ...body, principal });
        const ttl = Math.min (86400000, Math.max (300000, body.ttlMs ?? 86400000));
        return [ 200, { id, 'refreshBefore': new Date (this.now () + ttl).toISOString (), 'cursor': this.cursor (), 'truncated': false } ];
    }
}
