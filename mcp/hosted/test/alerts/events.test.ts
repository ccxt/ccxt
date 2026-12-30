import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startAlertsHarness, send, tool, bearer, ERAS, ID, type AlertsHarness, type Era } from './helpers.js';
import { FakeAlertsApi } from './fakeAlertsApi.js';
import { EVENT_TYPES } from '../../src/alerts/eventTypes.js';

const NAME = 'price.crossed';
const ARGS = { 'exchange': 'binance', 'symbol': 'BTC/USDT', 'condition': 'crosses_below', 'value': '90000' };
const secret = (bytes: number) => 'whsec_' + Buffer.alloc (bytes, 7).toString ('base64');
const DELIVERY = { 'mode': 'webhook', 'url': 'https://receiver.example.com/hook', 'secret': secret (32) };
const CHATGPT = 'https://chatgpt.example.com/mcp-events/callback_123';
const OPENAI_IP = '13.65.138.112'; // in a published range (src/data/openai-egress.ts)

let h: AlertsHarness;
let url = '';
let alertsId = '';

before (async () => {
    h = await startAlertsHarness ({ 'TRUSTED_PROXY': 'nginx-x-real-ip' });
    url = h.mcp.url;
});
after (async () => h.close ());
beforeEach (async () => {
    h.api.owners = [];
    h.api.subscriptions.clear ();
    alertsId = (await tool (url, 'legacy', 'create_alert', { 'kind': 'price', ...ARGS })).text.match (ID)?.[0] as string;
    h.api.requests = [];
});

const subscribe = (era: Era, params: any = {}, options: any = bearer (alertsId)) => send (url, era, 'events/subscribe', { 'name': NAME, 'arguments': ARGS, 'delivery': DELIVERY, 'cursor': null, ...params }, options);

for (const era of ERAS) {
    test ('V1: (' + era + ') the capability keys, and the list without an ID', async () => {
        const { result } = (era === 'legacy') ? await send (url, era, 'initialize', { 'protocolVersion': '2025-11-25', 'capabilities': {}, 'clientInfo': { 'name': 'x', 'version': '1' } }) : await send (url, era, 'server/discover');
        assert.deepEqual (result.capabilities.events, {});
        assert.deepEqual (result.capabilities.extensions['io.modelcontextprotocol/events'], (era === 'modern') ? {} : undefined);
        assert.ok (result.capabilities.extensions['io.modelcontextprotocol/ui'], 'the views stay declared');
        const list = await send (url, era, 'events/list', {}, { 'drop': [ 'mcp-name' ] });
        assert.equal (list.status, 200);
        assert.equal (list.result.resultType, (era === 'modern') ? 'complete' : undefined);
        assert.deepEqual (list.result.events.map ((event: any) => event.name), [ 'price.crossed', 'price.moved', 'funding.crossed', 'alert.fired' ]);
        for (const event of list.result.events) {
            assert.deepEqual (event.delivery, [ 'webhook', 'poll' ]);
            assert.equal (event.inputSchema.additionalProperties, false);
            assert.equal (event.payloadSchema.additionalProperties, undefined, 'a later field must not break a saved copy');
        }
        assert.equal ((await send (url, era, 'events/stream', { 'name': NAME })).error.code, -32601);
    });

    test ('V1: (' + era + ') subscribe, refresh, unsubscribe', async () => {
        const first = await subscribe (era, { 'ttlMs': 3600000, 'maxAgeMs': 60000 });
        assert.equal (first.status, 200, first.text);
        assert.match (first.result.id, /^sub_[0-9a-f]{32}$/);
        assert.equal (first.result.truncated, false);
        assert.match (first.result.cursor, /^c1\.\d{16}$/);
        assert.ok (Date.parse (first.result.refreshBefore) > Date.now ());
        const sent = h.api.calls ('POST', /events\/subscribe/)[0];
        assert.equal (sent.headers.authorization, 'Bearer ' + alertsId);
        assert.deepEqual (sent.body, { 'name': NAME, 'arguments': ARGS, 'url': DELIVERY.url, 'secret': DELIVERY.secret, 'cursor': null, 'maxAgeMs': 60000, 'ttlMs': 3600000, 'profile': (era === 'modern') ? 'sep' : 'openai', 'app': (era === 'modern') ? 'alerts-test' : null, 'openai': false, 'session': null });
        const again = await subscribe (era, { 'cursor': first.result.cursor, 'delivery': { ...DELIVERY, 'secret': secret (24) } });
        assert.equal (again.result.id, first.result.id);
        const end = { 'name': NAME, 'arguments': ARGS, 'delivery': { 'url': DELIVERY.url } };
        const gone = await send (url, era, 'events/unsubscribe', end, bearer (alertsId));
        assert.equal (gone.error, undefined, gone.text);
        assert.deepEqual (Object.keys (gone.result).filter ((key) => ![ 'resultType', '_meta' ].includes (key)), []);
        const twice = await send (url, era, 'events/unsubscribe', end, bearer (alertsId));
        if (era === 'modern') {
            assert.deepEqual ([ twice.status, twice.error.code, twice.error.data.kind ], [ 200, -32023, 'subscription' ]);
        } else {
            assert.equal (twice.error, undefined, 'OpenAI wants this to be repeatable');
        }
    });

    test ('V1: (' + era + ') without an ID: HTTP 200 and -32024, and nothing is asked of the service', async () => {
        for (const answer of [
            await subscribe (era, {}, {}),
            await send (url, era, 'events/unsubscribe', { 'name': NAME, 'arguments': ARGS, 'delivery': { 'url': DELIVERY.url } }),
            await send (url, era, 'events/poll', { 'name': 'alert.fired', 'arguments': {}, 'cursor': null }),
        ]) {
            assert.equal (answer.status, 200);
            assert.equal (answer.error.code, -32024);
            assert.deepEqual (answer.error.data, { 'reason': 'alerts_id_required' });
        }
        assert.equal (h.api.requests.length, 0);
        const price = await tool (url, era, 'get_tickers', { 'exchange': 'alpha', 'symbols': [ 'BTC/USDT' ] });
        assert.equal (price.data[0].last, 100, 'a price tool still works after it');
        const stale = await subscribe (era, {}, bearer ('al_' + 'Z'.repeat (32)));
        assert.deepEqual ([ stale.status, stale.error.code, stale.error.data.reason ], [ 200, -32024, 'alerts_id_not_valid' ]);
    });

    test ('V3: (' + era + ') what is refused here, with the code of the standard', async () => {
        const code = async (params: any) => (await subscribe (era, params)).error.code;
        assert.equal (await code ({ 'name': 'price.sang' }), -32023);
        assert.equal (await code ({ 'delivery': { ...DELIVERY, 'mode': 'push' } }), -32026);
        for (const bad of [ 'http://receiver.example.com/', 'https://user:pass@receiver.example.com/', 'https://receiver.example.com/#x', 'https://receiver.example.com/' + 'x'.repeat (2048), 'receiver', undefined ]) {
            assert.equal (await code ({ 'delivery': { ...DELIVERY, 'url': bad } }), -32602, String (bad).slice (0, 60));
        }
        for (const bad of [ secret (23), secret (65), secret (32).slice (6), 'whsec_%%%', undefined ]) {
            assert.equal (await code ({ 'delivery': { ...DELIVERY, 'secret': bad } }), -32602, String (bad).slice (0, 40));
        }
        assert.equal (h.api.requests.length, 0);
        for (const good of [ secret (24), secret (64) ]) {
            assert.equal ((await subscribe (era, { 'delivery': { ...DELIVERY, 'secret': good } })).error, undefined);
        }
        assert.equal ((await send (url, era, 'events/poll', { 'name': 'price.sang', 'cursor': null })).error.code, -32023);
        assert.equal ((await subscribe (era, { 'ttlMs': null })).error, undefined, 'a request to never expire is no error');
    });

    test ('V3: (' + era + ') what the service refuses keeps its meaning; a passing fault never looks final', async () => {
        const answers: [ string, any, number, any ][] = [
            [ 'UNKNOWN_SYMBOL', { 'suggestions': [ 'BTC/USDC' ] }, -32602, { 'reason': 'UNKNOWN_SYMBOL', 'suggestions': [ 'BTC/USDC' ] } ],
            [ 'LIMIT_REACHED', {}, -32025, { 'limit': 'subscriptions' } ],
            [ 'SUBSCRIPTION_DELETED', {}, -32024, { 'reason': 'Deleted by the user' } ],
            [ 'DESTINATION_REFUSED', { 'reason': 'challenge_failed' }, (era === 'modern') ? -32027 : -32015, { 'reason': 'challenge_failed' } ],
            [ 'RATE_LIMITED', { 'retryAfterSeconds': 9 }, -32000, { 'reason': 'rate_limited', 'retryAfterSeconds': 9 } ],
            [ 'STILL_LOADING', { 'retryAfterSeconds': 5 }, -32603, { 'reason': 'STILL_LOADING', 'retryAfterSeconds': 5 } ],
            [ 'FEED_UNAVAILABLE', {}, -32603, { 'reason': 'FEED_UNAVAILABLE', 'retryAfterSeconds': 5 } ],
            [ 'UNAVAILABLE', { 'retryAfterSeconds': 5 }, -32603, { 'reason': 'UNAVAILABLE', 'retryAfterSeconds': 5 } ],
        ];
        for (const [ from, extra, code, data ] of answers) {
            h.api.refuse = FakeAlertsApi.refusal (from, 'text', extra);
            const answer = await subscribe (era);
            assert.deepEqual ([ answer.status, answer.error.code, answer.error.data ], [ 200, code, data ], from);
        }
    });

    test ('V3: (' + era + ') an answer without events is a passing fault, not "nothing fired"', async (t) => {
        t.after (() => { h.api.broken = 'no'; });
        h.api.broken = 'empty';
        const polled = await send (url, era, 'events/poll', { 'name': NAME, 'arguments': ARGS, 'cursor': null });
        assert.deepEqual ([ polled.status, polled.error?.code, polled.error?.data ], [ 200, -32603, { 'reason': 'UNAVAILABLE', 'retryAfterSeconds': 5 } ]);
        const { error } = await tool (url, era, 'get_alert_events', { alertsId });
        assert.deepEqual ([ error?.code, error?.retryable, error?.retryAfterSeconds ], [ 'UNAVAILABLE', true, 5 ]);
    });

    test ('V1: (' + era + ') poll: public events need no ID, alert.fired does', async () => {
        const params = { 'name': NAME, 'arguments': ARGS };
        const start = await send (url, era, 'events/poll', { ...params, 'cursor': null }, bearer (alertsId));
        assert.deepEqual ([ start.result.events, start.result.truncated, start.result.hasMore, start.result.nextPollMs ], [ [], false, false, 15000 ]);
        assert.equal (h.api.calls ('POST', /events\/poll/)[0].headers.authorization, undefined, 'an ID sent with a public event goes no further');
        const next = await send (url, era, 'events/poll', { ...params, 'cursor': start.result.cursor });
        assert.equal (next.result.truncated, false);
        assert.equal ((await send (url, era, 'events/poll', { ...params, 'cursor': 'garbage' })).result.truncated, true);
        assert.equal ((await send (url, era, 'events/poll', { ...params, 'cursor': 'x'.repeat (999) })).result?.truncated, true, 'longer than the service takes');

        const own = { 'name': 'alert.fired', 'arguments': {} };
        const from = (await send (url, era, 'events/poll', { ...own, 'cursor': null }, bearer (alertsId))).result.cursor;
        const owner = h.api.owners[0];
        const alert = [ ...owner.alerts.values () ][0];
        h.api.fire (owner, alert);
        h.api.fire (owner, alert);
        const one = (await send (url, era, 'events/poll', { ...own, 'cursor': from, 'maxEvents': 1 }, bearer (alertsId))).result;
        assert.equal (one.hasMore, true);
        assert.deepEqual (Object.keys (one.events[0]).sort (), [ 'data', 'eventId', 'name', 'timestamp' ]);
        assert.match (one.events[0].eventId, /_a$/);
        const rest = (await send (url, era, 'events/poll', { ...own, 'cursor': one.cursor }, bearer (alertsId))).result;
        assert.deepEqual ([ rest.events.length, rest.hasMore ], [ 1, false ]);
    });
}

test ('V1: Mcp-Name must name the event on modern calls, except from clients known to leave it out', async () => {
    const poll = (options: any) => send (url, 'modern', 'events/poll', { 'name': NAME, 'arguments': ARGS, 'cursor': null }, options);
    const missing = await poll ({ 'drop': [ 'mcp-name' ] });
    assert.deepEqual ([ missing.status, missing.error.code ], [ 400, -32020 ]);
    assert.equal ((await poll ({ 'headers': { 'mcp-name': 'price.moved' } })).status, 400);
    assert.equal ((await poll ({ 'headers': { 'mcp-name': '=?base64?' + Buffer.from (NAME).toString ('base64') + '?=' } })).status, 200);
    assert.equal ((await poll ({ 'headers': { 'mcp-name': '=?base64?%%?=' } })).status, 400);
    for (const clientName of [ 'hermes-agent', 'openclaw' ]) {
        assert.equal ((await poll ({ 'drop': [ 'mcp-name' ], clientName })).status, 200, clientName);
        assert.equal ((await poll ({ 'headers': { 'mcp-name': 'price.moved' }, clientName })).status, 400, clientName + ' with a wrong one');
    }
    assert.equal ((await poll ({ 'drop': [ 'mcp-name' ], 'headers': { 'x-real-ip': OPENAI_IP } })).status, 200, 'OpenAI');
    assert.equal ((await poll ({ 'drop': [ 'mcp-name' ], 'clientName': 'openclaw2' })).status, 400);
    assert.equal ((await send (url, 'legacy', 'events/poll', { 'name': NAME, 'arguments': ARGS, 'cursor': null })).status, 200, 'the older era has no such header');
});

test ('V1: a request of events/* is logged with its real outcome', async () => {
    h.mcp.telemetry.summaries.length = 0;
    await subscribe ('modern', {}, {});
    await subscribe ('modern');
    await new Promise ((resolve) => setTimeout (resolve, 50));
    assert.deepEqual (h.mcp.telemetry.summaries.map ((line) => [ line.mcpMethod, line.ok, line.errorCode ]), [ [ 'events/subscribe', false, 'JSONRPC_-32024' ], [ 'events/subscribe', true, undefined ] ]);
});

test ('M6: ChatGPT without a sign-in: refused while its flag is off, and with it only its own callback is accepted', async () => {
    const chat = { 'headers': { 'x-real-ip': OPENAI_IP }, 'meta': { 'openai/subject': 'v1.abc', 'openai/session': 'v1/chat' } };
    for (const era of ERAS) {
        assert.equal ((await subscribe (era, {}, chat)).error.data.reason, 'alerts_id_required');
    }
    const on = await startAlertsHarness ({ 'TRUSTED_PROXY': 'nginx-x-real-ip', 'ALERTS_EVENTS_OPENAI': 'on' });
    on.api.openaiCallback = /^https:\/\/chatgpt\.example\.com\/mcp-events\/callback_[0-9]+$/;
    const ask = (era: Era, method: string, params: any = {}, options: any = chat) => send (on.mcp.url, era, method, { 'name': NAME, 'arguments': ARGS, 'delivery': { ...DELIVERY, 'url': CHATGPT }, ...params }, { 'drop': [ 'mcp-name' ], ...options });
    try {
        for (const era of ERAS) {
            const made = await ask (era, 'events/subscribe', { 'cursor': null });
            assert.match (made.result.id, /^sub_/, made.text);
            const { body, headers } = on.api.calls ('POST', /events\/subscribe/).at (-1) as any;
            assert.equal (headers.authorization, undefined);
            assert.equal (headers['x-alerts-client-scope'], 'client');
            assert.deepEqual ([ body.profile, body.openai ], [ 'openai', true ]);
            assert.match (body.session, /^[0-9a-f]{64}$/);
            assert.doesNotMatch (JSON.stringify (body), /v1[./](abc|chat)/);
            assert.equal ((await ask (era, 'events/subscribe', { 'cursor': made.result.cursor })).result.id, made.result.id);
            assert.equal ((await ask (era, 'events/unsubscribe')).error, undefined);
            assert.equal ((await ask (era, 'events/unsubscribe')).error, undefined, 'again');
            const other = await ask (era, 'events/subscribe', { 'cursor': null, 'delivery': DELIVERY });
            assert.deepEqual ([ other.status, other.error.code, other.error.data.reason ], [ 200, -32024, 'callback_not_accepted' ]);
            assert.equal ((await ask (era, 'events/subscribe', { 'name': 'alert.fired', 'arguments': {} })).error.data.reason, 'alerts_id_required');
        }
        // the address of the caller only chooses the budget: the callback decides
        const elsewhere = await ask ('modern', 'events/subscribe', { 'cursor': null }, { 'drop': [], 'clientName': 'test' });
        assert.match (elsewhere.result.id, /^sub_/);
        assert.equal ((on.api.calls ('POST', /events\/subscribe/).at (-1) as any).body.openai, false);
        const saved = await tool (on.mcp.url, 'legacy', 'create_alert', { 'kind': 'price', ...ARGS }, chat);
        assert.match (saved.text, ID, 'the tools need no sign-in either');
    } finally {
        await on.close ();
    }
});

test ('V1: with ALERTS_EVENTS off no key is advertised and events/* is an unknown method; with only events on there are no alert tools', async () => {
    const tools = await startAlertsHarness ({ 'ALERTS_EVENTS': 'off' });
    const events = await startAlertsHarness ({ 'ALERTS_TOOLS': 'off' });
    try {
        const found = (await send (tools.mcp.url, 'modern', 'server/discover')).result.capabilities;
        assert.equal (found.events, undefined);
        assert.equal (found.extensions['io.modelcontextprotocol/events'], undefined);
        assert.equal ((await send (tools.mcp.url, 'modern', 'events/list')).error.code, -32601);
        const list = (await send (events.mcp.url, 'modern', 'tools/list')).result.tools;
        assert.equal (list.length, 13);
        assert.equal ((await send (events.mcp.url, 'modern', 'events/list')).result.events.length, 4);
        assert.match ((await send (events.mcp.url, 'modern', 'server/discover')).result.instructions, /read-only/);
    } finally {
        await tools.close ();
        await events.close ();
    }
});

test ('V1: what the service sends as data matches the published payload schemas', () => {
    const fired = { 'alertId': 'alr_1', 'sentence': 's', 'exchange': 'binance', 'symbol': 'BTC/USDT', 'condition': 'crosses_above', 'value': '1', 'late': false, 'price': null };
    for (const type of EVENT_TYPES) {
        for (const key of type.payloadSchema.required) {
            assert.ok (key in fired, type.name + ' ' + key);
        }
    }
});
