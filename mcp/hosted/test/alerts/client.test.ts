import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { AlertsClient, AlertsApiError, API } from '../../src/alerts/client.js';
import { runInCallScope, type CallScope } from '../../src/scope.js';
import { FakeAlertsApi, SERVICE_KEY } from './fakeAlertsApi.js';

let api: FakeAlertsApi;
let now = 0;

beforeEach (async () => {
    api = await new FakeAlertsApi ().start ();
    now = 1000000;
});
afterEach (async () => api.stop ());

const make = (options: any = {}) => new AlertsClient ({ 'baseUrl': api.url, 'apiKey': SERVICE_KEY, 'timeoutMs': 300, 'maxConcurrent': 16, 'now': () => now, ...options });
const failure = async (call: Promise<any>): Promise<AlertsApiError> => {
    try {
        await call;
    } catch (error) {
        assert.ok (error instanceof AlertsApiError);
        return error;
    }
    throw new Error ('did not fail');
};
const scope = (signal: AbortSignal): CallScope => ({ 'requestId': 'r', 'clientKey': 'ip:192.0.2.7', 'deadlineAt': 0, signal, 'upstreamCalls': 0, 'cache': new Set () });

test ('M1 client: five failures in a row stop the calls for ten seconds, then one probe decides', async () => {
    const client = make ();
    for (const kind of [ '500', 'cut' ] as const) {
        api.broken = kind;
        for (let i = 0; i < 5; i++) {
            assert.equal ((await failure (client.call ('GET', API + '/alerts'))).code, 'UNAVAILABLE');
        }
        const before = api.requests.length;
        const stopped = await failure (client.call ('GET', API + '/alerts'));
        assert.deepEqual ([ stopped.code, stopped.retryAfterSeconds, stopped.retryable, api.requests.length ], [ 'UNAVAILABLE', 10, true, before ]);
        now += 10001;
        await failure (client.call ('GET', API + '/alerts'));
        assert.equal (api.requests.length, before + 1, 'one probe');
        await failure (client.call ('GET', API + '/alerts'));
        assert.equal (api.requests.length, before + 1, 'which failed, so it is closed again');
        now += 10001;
        api.broken = 'no';
        const [ first, second ] = await Promise.allSettled ([ client.call ('POST', API + '/ids'), client.call ('POST', API + '/ids') ]);
        assert.equal (first.status, 'fulfilled');
        assert.equal (second.status, 'rejected', 'only one call goes out while it is being tried');
        await client.call ('POST', API + '/ids');
    }
});

test ('M1 client: refusals of the service never open the breaker', async () => {
    const client = make ();
    for (let i = 0; i < 12; i++) {
        assert.equal ((await failure (client.call ('GET', API + '/alerts'))).code, 'ALERTS_ID_NEEDED');
        assert.equal ((await failure (client.call ('POST', API + '/alerts/preview', { 'body': { 'kind': 'price', 'condition': 'x' } }))).code, 'INVALID_RULE');
    }
    await client.call ('POST', API + '/ids');
});

test ('M1 client: a slow service costs its own limit, and a write says that it may have been saved', async () => {
    api.broken = 'hang';
    const started = Date.now ();
    const read = await failure (make ().call ('GET', API + '/alerts'));
    assert.ok (Date.now () - started < 1500);
    assert.doesNotMatch (read.message, /may have been saved/);
    assert.doesNotMatch ((await failure (make ().call ('POST', API + '/alerts/preview', { 'body': {} }))).message, /may have been saved/, 'a preview saves nothing');
    assert.doesNotMatch ((await failure (make ().call ('POST', API + '/ids'))).message, /may have been saved/, 'there is no ID to look with');
    assert.match ((await failure (make ().call ('POST', API + '/alerts', { 'body': {} }))).message, /did not answer in time.*may have been saved.*show_alerts/);
});

test ('M1 client: at most sixteen calls at once', async () => {
    api.delayMs = 100;
    const client = make ({ 'timeoutMs': 3000 });
    const all = await Promise.allSettled (Array.from ({ 'length': 20 }, () => client.call ('POST', API + '/ids')));
    assert.equal (all.filter ((item) => item.status === 'fulfilled').length, 16);
    assert.match (String ((all[19] as any).reason.message), /Too many alert calls/);
    api.delayMs = 0;
    await client.call ('POST', API + '/ids');
});

test ('M1 client: a caller that goes away ends its call and is no fault of the service', async () => {
    api.broken = 'hang';
    const client = make ({ 'timeoutMs': 5000 });
    for (let i = 0; i < 6; i++) {
        const gone = new AbortController ();
        setTimeout (() => gone.abort (), 20);
        await runInCallScope (scope (gone.signal), () => failure (client.call ('GET', API + '/alerts')));
    }
    api.broken = 'no';
    await client.call ('POST', API + '/ids');
});

test ('M1 client: no error holds the address of the service, the key or the bearer', async () => {
    const id = 'al_' + 'Q'.repeat (32);
    for (const kind of [ '500', 'cut' ] as const) {
        api.broken = kind;
        const error = await failure (make ().call ('POST', API + '/alerts', { 'bearer': id, 'body': { 'url': 'https://hooks.example.com/secret' } }));
        const text = JSON.stringify (error.envelope ()) + String (error.stack);
        for (const secret of [ id, SERVICE_KEY, api.url, 'hooks.example.com' ]) {
            assert.equal (text.includes (secret), false, kind);
        }
    }
});

const as = (client: string, shared: 'client' | 'host', fn: () => Promise<any>, alertsId?: string) => runInCallScope ({ ...scope (new AbortController ().signal), 'alerts': { client, 'scope': shared, 'family': 'other', 'openai': false, 'internalTest': false, alertsId } }, fn);

test ('M1 client: slow calls of one caller, or of many, leave room for everybody else', async () => {
    api.delayMs = 400;
    const client = make ({ 'timeoutMs': 3000 });
    const outcome = async (call: Promise<any>) => /Too many alert calls/.test (String ((await Promise.allSettled ([ call ]) as any)[0].reason?.message)) ? 'refused' : 'sent';
    const sent = async (calls: Promise<string>[]) => (await Promise.all (calls)).filter ((item) => item === 'sent').length;
    const times = (count: number, make: (i: number) => Promise<string>) => Array.from ({ 'length': count }, (_, i) => make (i));
    const slow = (key: string, shared: 'client' | 'host', bearer?: string, path = '/alerts/alr_1/test') => outcome (as (key, shared, () => client.call ('POST', API + path, { bearer, 'body': {} })));
    // one address gets four, with as many IDs as it likes
    const one = sent (times (16, (i) => slow ('a', 'client', 'al_' + i)));
    // behind a shared address one ID gets four, and those without one only the overall limit of twelve
    const person = sent (times (6, () => slow ('host', 'host', 'al_h')));
    const nobody = sent (times (9, () => slow ('host', 'host', undefined, '/alerts/preview')));
    const reads = sent (times (4, () => outcome (as ('b', 'client', () => client.call ('GET', API + '/alerts', { 'bearer': 'al_b' })))));
    assert.deepEqual ([ await one, await person, await nobody, await reads ], [ 4, 4, 4, 4 ]);
    for (const [ method, path, bearer ] of [ [ 'POST', API + '/alerts' ], [ 'PATCH', API + '/alerts/alr_1' ], [ 'POST', API + '/destinations' ], [ 'POST', '/internal/events/subscribe' ], [ 'POST', '/internal/events/poll' ], [ 'POST', '/internal/events/poll', 'al_c' ], [ 'DELETE', API + '/alerts/alr_1' ] ] as [ string, string, string? ][]) {
        const quick = method === 'DELETE' || bearer !== undefined;
        assert.equal (await sent (times (6, () => outcome (as ('c', 'client', () => client.call (method, path, { bearer, 'body': { 'name': 'x', 'arguments': {}, 'url': 'https://app.example.com/x', 'cursor': null } }))))), quick ? 6 : 4, method + ' ' + path);
    }
});

test ('M1 client: addresses that are slow on purpose leave room to check and save a rule', async () => {
    api.delayMs = 400;
    const client = make ({ 'timeoutMs': 3000 });
    const slow = (key: string, path: string) => as (key, 'client', () => client.call ('POST', path, { 'bearer': 'al_' + key, 'body': { 'name': 'x', 'arguments': {}, 'url': 'https://app.example.com/x', 'cursor': null } }));
    const refused = async (call: Promise<any>) => /Too many alert calls/.test (String ((await Promise.allSettled ([ call ]) as any)[0].reason?.message));
    const held = [ 'a', 'b', 'c' ].flatMap ((key) => Array.from ({ 'length': 4 }, () => refused (slow (key, '/internal/events/subscribe'))));
    const saved = [ 'preview', 'alerts' ].map ((name) => refused (slow ('d', API + ((name === 'alerts') ? '/alerts' : '/alerts/preview'))));
    assert.deepEqual (await Promise.all (saved), [ false, false ]);
    assert.equal ((await Promise.all (held)).filter ((item) => !item).length, 8);
});

test ('M1 client: a slow call is never the probe: it asks for something quick first', async () => {
    const client = make ();
    const slow = () => client.call ('POST', API + '/alerts/preview', { 'body': { 'kind': 'price', 'exchange': 'binance', 'symbol': 'BTC/USDT', 'condition': 'crosses_above', 'value': '1' } });
    api.broken = '500';
    for (let i = 0; i < 5; i++) {
        await failure (slow ());
    }
    now += 10001;
    api.requests = [];
    await failure (slow ());
    assert.deepEqual (api.requests.map ((request) => request.path), [ API + '/catalog' ]);
    now += 10001;
    api.broken = 'no';
    api.delayMs = 100;
    api.requests = [];
    const waiting = slow ();
    await new Promise ((resolve) => setTimeout (resolve, 150)); // the slow call itself is on its way
    await client.call ('POST', API + '/ids');
    await waiting;
    assert.deepEqual (api.requests.map ((request) => request.path), [ API + '/catalog', API + '/alerts/preview', API + '/ids' ]);
});

test ('M2 client: a dead ID from the connector\'s settings says that only the settings can change it', async () => {
    const dead = 'al_' + 'D'.repeat (32);
    const refused = await as ('a', 'client', () => failure (make ().call ('GET', API + '/alerts', { 'bearer': dead })), dead);
    assert.match (refused.message, /settings of this connector/);
    assert.match (JSON.stringify (refused.envelope ()), /removed or replaced there/);
    const typed = await as ('a', 'client', () => failure (make ().call ('GET', API + '/alerts', { 'bearer': dead })));
    assert.match (JSON.stringify (typed.envelope ()), /ask the person for the full one/);
});
