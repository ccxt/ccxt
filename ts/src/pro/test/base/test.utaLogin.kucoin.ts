// NO_AUTO_TRANSPILE
import assert from 'assert';
import { createHmac } from 'crypto';
import kucoin from '../../kucoin.js';
import Client from '../../../base/ws/Client.js';
import { AuthenticationError } from '../../../base/errors.js';

// native ts test, intentionally not transpiled: it stubs the hand-written ws client. the private
// channels of a unified account need a signed login on the connection before the first subscribe.
// pins the login frame, one login per connection, a new login after a reconnect, and that a
// refused key rejects every waiting watch* call instead of leaving it hanging

const SECRET = 'test-secret';
const PASSPHRASE = 'test-passphrase';

function sleep (ms: number) {
    return new Promise ((resolve) => setTimeout (resolve, ms));
}

function hmac (payload: string) {
    return createHmac ('sha256', SECRET).update (payload).digest ('base64');
}

function installClient (exchange: any, url: string) {
    // a transport-less client: connect resolves at once and send records the frame
    const noop = () => {};
    const client: any = new Client (url, noop, noop, noop, noop, {});
    client.sentMessages = [];
    client.connect = () => {
        if (client.isConnected !== true) {
            client.isConnected = true;
            client.connected.resolve (url);
        }
        return client.connected;
    };
    client.send = async (message: any) => {
        client.sentMessages.push (message);
        return message;
    };
    exchange.clients[url] = client;
    return client;
}

function createExchange () {
    const exchange: any = new kucoin ({
        'enableRateLimit': false,
        'apiKey': 'test-api-key',
        'secret': SECRET,
        'password': PASSPHRASE,
        'options': { 'uta': true },
    });
    exchange.setMarkets ([ exchange.safeMarketStructure ({ 'id': 'BTC-USDT', 'symbol': 'BTC/USDT', 'base': 'BTC', 'quote': 'USDT', 'baseId': 'BTC', 'quoteId': 'USDT', 'type': 'spot', 'spot': true, 'active': true }) ]);
    // no rest snapshots, nothing here dials out
    exchange.options['watchBalance']['fetchBalanceSnapshot'] = false;
    exchange.options['watchPositions'] = { 'fetchPositionsSnapshot': false, 'awaitPositionsSnapshot': false };
    return exchange;
}

function track (promise: Promise<any>) {
    const outcome: any = { 'settled': false, 'error': undefined };
    promise.then (() => {
        outcome['settled'] = true;
    }, (e: any) => {
        outcome['settled'] = true;
        outcome['error'] = e;
    });
    return outcome;
}

function startAll (exchange: any) {
    return [
        track (exchange.watchBalance ({ 'uta': true })),
        track (exchange.watchPositions (undefined, undefined, undefined, { 'uta': true })),
        track (exchange.watchOrders (undefined, undefined, undefined, { 'uta': true })),
        track (exchange.watchMyTrades (undefined, undefined, undefined, { 'uta': true })),
    ];
}

async function testLoginBeforeSubscribe () {
    const exchange = createExchange ();
    const url = exchange.urls['api']['ws']['private'];
    let client = installClient (exchange, url);
    startAll (exchange);
    await sleep (20);
    assert.strictEqual (client.sentMessages.length, 1, 'four concurrent calls must send one login and no subscribe before the reply, sent ' + exchange.json (client.sentMessages));
    const login = client.sentMessages[0];
    assert.strictEqual (login['op'], 'auth');
    assert.strictEqual (login['kc-api-key'], 'test-api-key');
    assert.strictEqual (login['kc-api-sign'], hmac (login['kc-api-timestamp'] + 'POST' + '/api/websocket/users/verify'));
    assert.strictEqual (login['kc-api-passphrase'], hmac (PASSPHRASE));
    exchange.handleMessage (client, { 'id': login['id'], 'result': true, 'connId': 'c1' });
    await sleep (20);
    const channels = client.sentMessages.slice (1).map ((message: any) => message['channel']).sort ();
    assert.strictEqual (new Set (channels).size, 4, 'every channel must be subscribed after the login, sent ' + exchange.json (client.sentMessages));
    // the same connection does not log in again
    track (exchange.watchBalance ({ 'uta': true }));
    await sleep (20);
    const logins = client.sentMessages.filter ((message: any) => message['op'] === 'auth');
    assert.strictEqual (logins.length, 1, 'an authenticated connection must not log in again');
    // a new connection does
    client = installClient (exchange, url);
    track (exchange.watchBalance ({ 'uta': true }));
    await sleep (20);
    assert.strictEqual (client.sentMessages.length, 1);
    assert.strictEqual (client.sentMessages[0]['op'], 'auth', 'a new connection must log in before it subscribes');
}

async function testRefusedLogin () {
    const exchange = createExchange ();
    const client = installClient (exchange, exchange.urls['api']['ws']['private']);
    const outcomes = startAll (exchange);
    await sleep (20);
    exchange.handleMessage (client, { 'id': client.sentMessages[0]['id'], 'result': false, 'message': 'auth failed', 'connId': 'c1' });
    await sleep (20);
    for (let i = 0; i < outcomes.length; i++) {
        assert (outcomes[i]['error'] instanceof AuthenticationError, 'a refused login must reject call ' + i.toString () + ' with AuthenticationError, got ' + String (outcomes[i]['error']));
    }
    assert.strictEqual (client.sentMessages.length, 1, 'nothing may be subscribed after a refused login');
    // the next call tries again
    track (exchange.watchBalance ({ 'uta': true }));
    await sleep (20);
    assert.strictEqual (client.sentMessages.length, 2);
    assert.strictEqual (client.sentMessages[1]['op'], 'auth', 'a call after a refused login must log in again');
}

function testPing () {
    const exchange = createExchange ();
    const urls = exchange.urls['api']['ws'];
    const privatePing = exchange.ping ({ 'url': urls['private'] });
    assert.strictEqual (privatePing['op'], 'ping');
    assert (!('type' in privatePing), 'the unified account private channels refuse the type format');
    const publicPing = exchange.ping ({ 'url': 'wss://ws-api-spot.kucoin.com/?token=abc' });
    assert.strictEqual (publicPing['type'], 'ping');
    // ping runs on public connections too, a config without the private url must not break them
    delete urls['private'];
    assert.strictEqual (exchange.ping ({ 'url': 'wss://ws-api-spot.kucoin.com/?token=abc' })['type'], 'ping');
}

async function testKucoinUtaLogin () {
    await testLoginBeforeSubscribe ();
    await testRefusedLogin ();
    testPing ();
}

export default testKucoinUtaLogin;
