// NO_AUTO_TRANSPILE
import assert from 'assert';
import btse from '../../btse.js';
import Client from '../../../base/ws/Client.js';
import { BadRequest, InvalidNonce } from '../../../base/errors.js';

// native ts test, not transpiled
// a refused topic must reject the call that waits for it, and only that call
// a broken orderbook must be refilled in place, so that a reference to it stays live
// the orders and trades of spot and contracts must stay apart
// Run: npx tsx ts/src/pro/test/base/test.refusedSubscription.btse.ts

const SWAP = 'BTC/USDT:USDT';
const SPOT = 'BTC/USDT';

const MARKETS = [
    { 'id': 'BTC-PERP-USDT', 'symbol': SWAP, 'base': 'BTC', 'quote': 'USDT', 'settle': 'USDT', 'type': 'swap', 'spot': false, 'swap': true, 'future': false, 'option': false, 'contract': true, 'linear': true, 'inverse': false, 'active': true, 'precision': {}, 'limits': {}, 'info': { 'tradeCurrency': 'BTC-PERP' } },
    { 'id': 'BTC-USDT', 'symbol': SPOT, 'base': 'BTC', 'quote': 'USDT', 'type': 'spot', 'spot': true, 'swap': false, 'future': false, 'option': false, 'contract': false, 'active': true, 'precision': {}, 'limits': {}, 'info': {} },
];

function sleep (ms: number) {
    return new Promise ((resolve) => setTimeout (resolve, ms));
}

function createHarness (key: string) {
    const exchange: any = new btse ({ 'apiKey': 'test-api-key', 'secret': 'test-secret' });
    exchange.setMarkets (MARKETS);
    exchange.clients = {};
    return [ exchange, addClient (exchange, key) ];
}

function addClient (exchange: any, key: string) {
    const url = exchange.urls['api']['ws'][key];
    const noop = () => {};
    // a transport-less client: connect resolves at once and send records the frame
    const client: any = new Client (url, noop, noop, noop, noop, {});
    client.sentMessages = [];
    client.connect = () => {
        client.isConnected = true;
        client.connected.resolve (url);
        return client.connected;
    };
    client.send = async (message: any) => {
        client.sentMessages.push (message);
    };
    exchange.clients[url] = client;
    return client;
}

function track (promise: Promise<any>) {
    const outcome: any = { 'settled': false };
    promise.then ((result: any) => {
        outcome['settled'] = true;
        outcome['result'] = result;
    }, (e: any) => {
        outcome['settled'] = true;
        outcome['error'] = e;
    });
    return outcome;
}

async function waitForSent (client: any, op: string, topic: string, count: number = 1) {
    for (let i = 0; i < 100; i++) {
        const sent = client.sentMessages.filter ((message: any) => (message['op'] === op) && (message['args'][0] === topic));
        if (sent.length === count) {
            return;
        }
        await sleep (1);
    }
    throw new Error ('expected ' + count.toString () + ' ' + op + ' of ' + topic);
}

async function refuse (exchange: any, client: any, topic: string) {
    exchange.handleMessage (client, { 'severity': 'ERROR', 'errors': [ { 'arg': topic, 'error': { 'code': 1005, 'message': 'Topic provided does not exist.' } } ] });
    await sleep (1);
}

async function login (exchange: any, client: any) {
    await waitForSent (client, 'authKeyExpires', 'test-api-key');
    exchange.handleMessage (client, { 'event': 'login', 'success': true });
}

async function testPrivateRefused (key: string, topic: string, method: string, args: any[]) {
    const [ exchange, client ] = createHarness (key);
    const label = method + ' ' + topic;
    const watch = track (exchange[method] (...args));
    await login (exchange, client);
    await waitForSent (client, 'subscribe', topic);
    await refuse (exchange, client, topic);
    assert (watch['error'] instanceof BadRequest, label + ' must reject with BadRequest, got ' + String (watch['error']));
    assert (!(topic in client.subscriptions), label + ' must drop the subscription');
    // the next call subscribes again and is not hit by the old error
    const retry = track (exchange[method] (...args));
    await waitForSent (client, 'subscribe', topic, 2);
    assert (!retry['settled'], label + ' must wait again after a retry');
    client.reject (new Error ('cleanup'));
    await sleep (1);
}

async function testOtherCallsKeepWaiting () {
    const [ exchange, client ] = createHarness ('contract');
    const orders = track (exchange.watchOrders (SWAP));
    await login (exchange, client);
    await waitForSent (client, 'subscribe', 'notificationApiV4');
    const allOrders = track (exchange.watchOrders (undefined, undefined, undefined, { 'type': 'swap' }));
    const myTrades = track (exchange.watchMyTrades (SWAP));
    const trades = track (exchange.watchTrades (SWAP));
    await waitForSent (client, 'subscribe', 'fillsV2');
    await waitForSent (client, 'subscribe', 'tradeHistoryApiV3:BTC-PERP');
    await refuse (exchange, client, 'notificationApiV4');
    assert (orders['error'] instanceof BadRequest, 'watchOrders of a symbol must reject');
    assert (allOrders['error'] instanceof BadRequest, 'watchOrders of all symbols must reject');
    assert (!myTrades['settled'] && !trades['settled'], 'the other calls must keep waiting');
    assert ('fillsV2' in client.subscriptions, 'the other subscriptions must stay');
    client.reject (new Error ('cleanup'));
    await sleep (1);
}

async function testUnsubscribeRefused () {
    const [ exchange, client ] = createHarness ('contract');
    const topic = 'tradeHistoryApiV3:BTC-PERP';
    const trades = track (exchange.watchTrades (SWAP));
    await waitForSent (client, 'subscribe', topic);
    const unWatch = track (exchange.unWatchTrades (SWAP));
    await waitForSent (client, 'unsubscribe', topic);
    await refuse (exchange, client, topic);
    assert (unWatch['error'] instanceof BadRequest, 'a refused unWatchTrades must reject');
    assert (!('unsubscribe:' + topic in client.subscriptions), 'the refused unsubscribe must be dropped');
    assert (!trades['settled'] && (topic in client.subscriptions), 'watchTrades is still subscribed and must keep waiting');
    exchange.handleMessage (client, { 'topic': topic, 'data': [ { 'price': 5, 'size': 1, 'side': 'BUY', 'symbol': 'BTC-PERP', 'tradeId': 1, 'timestamp': 1798554304343 } ] });
    await sleep (1);
    assert.strictEqual (trades['result'].length, 1, 'watchTrades must still get the next trade');
}

async function testUnsubscribeAfterRefusedSubscribe () {
    const [ exchange, client ] = createHarness ('contract');
    const topic = 'tradeHistoryApiV3:BTC-PERP';
    const trades = track (exchange.watchTrades (SWAP));
    await waitForSent (client, 'subscribe', topic);
    await refuse (exchange, client, topic);
    assert (trades['error'] instanceof BadRequest, 'a refused watchTrades must reject');
    const unWatch = track (exchange.unWatchTrades (SWAP));
    await waitForSent (client, 'unsubscribe', topic);
    exchange.handleMessage (client, { 'event': 'unsubscribe', 'channel': [ topic ] });
    await sleep (1);
    assert.strictEqual (unWatch['result'], true, 'a later unWatchTrades must not get the old error');
}

async function testOrderBookRefilled (delta: any) {
    const [ exchange, client ] = createHarness ('contractOrderBook');
    const topic = 'update:BTC-PERP_0';
    const frame = (data: any) => ({ 'topic': topic, 'data': { 'bids': [ [ '10', '1' ] ], 'asks': [ [ '11', '1' ] ], 'symbol': 'BTC-PERP', 'timestamp': 1798554354249, ...data } });
    const first = track (exchange.watchOrderBook (SWAP));
    await waitForSent (client, 'subscribe', topic);
    exchange.handleMessage (client, frame ({ 'type': 'snapshot', 'seqNum': 5, 'prevSeqNum': 4 }));
    await sleep (1);
    const orderbook = first['result'];
    assert.strictEqual (orderbook['nonce'], 5);
    const broken = track (exchange.watchOrderBook (SWAP));
    exchange.handleMessage (client, frame ({ 'type': 'delta', ...delta }));
    // an update that comes before the unsubscribe must not be applied and must not unsubscribe again
    exchange.handleMessage (client, frame ({ 'type': 'delta', 'seqNum': 9, 'prevSeqNum': 8 }));
    await sleep (1);
    assert (broken['error'] instanceof InvalidNonce, 'a broken orderbook must reject with InvalidNonce, got ' + String (broken['error']));
    await waitForSent (client, 'unsubscribe', topic);
    const next = track (exchange.watchOrderBook (SWAP));
    await waitForSent (client, 'subscribe', topic, 2);
    exchange.handleMessage (client, frame ({ 'type': 'snapshot', 'bids': [ [ '10.5', '2' ] ], 'seqNum': 20, 'prevSeqNum': 19 }));
    await sleep (1);
    assert.strictEqual (next['result'], orderbook, 'the new snapshot must refill the same orderbook');
    assert.strictEqual (orderbook['nonce'], 20);
    assert.strictEqual (JSON.stringify (orderbook['bids']), '[[10.5,2]]');
}

async function testSpotAndContractsApart (method: string, spotTopic: string, contractTopic: string, row: any) {
    const [ exchange, spotClient ] = createHarness ('spot');
    const contractClient = addClient (exchange, 'contract');
    const watch = (type: string) => track (exchange[method] (undefined, undefined, undefined, { 'type': type }));
    const sendSpot = (id: string) => exchange.handleMessage (spotClient, { 'topic': spotTopic, 'data': [ { ...row, 'symbol': 'BTC-USDT', 'orderID': id, 'tradeId': id } ] });
    const sendContract = (id: string) => exchange.handleMessage (contractClient, { 'topic': contractTopic, 'data': [ { ...row, 'symbol': 'BTC-PERP', 'positionId': 'BTC-PERP-USDT', 'orderID': id, 'tradeId': id } ] });
    const ids = (outcome: any) => outcome['result'].map ((entry: any) => entry['symbol'] + ' ' + entry['id']).join (',');
    const spot = watch ('spot');
    const contract = watch ('swap');
    await login (exchange, spotClient);
    await login (exchange, contractClient);
    await waitForSent (spotClient, 'subscribe', spotTopic);
    await waitForSent (contractClient, 'subscribe', contractTopic);
    sendContract ('c1');
    sendSpot ('s1');
    await sleep (1);
    assert.strictEqual (ids (spot), SPOT + ' s1', method + ' of spot must not return contracts');
    assert.strictEqual (ids (contract), SWAP + ' c1', method + ' of swap must not return spot');
    // c2 comes while nobody waits for contracts, the spot call in between must not consume it
    const nextSpot = watch ('spot');
    sendContract ('c2');
    await sleep (1);
    sendSpot ('s2');
    await sleep (1);
    assert.strictEqual (ids (nextSpot), SPOT + ' s2');
    const nextContract = watch ('swap');
    await sleep (1);
    sendContract ('c3');
    await sleep (1);
    assert.strictEqual (ids (nextContract), SWAP + ' c2,' + SWAP + ' c3', method + ' of swap must not miss an update');
}

async function testBtseRefusedSubscription () {
    await testPrivateRefused ('contract', 'notificationApiV4', 'watchOrders', [ SWAP ]);
    await testPrivateRefused ('spot', 'notificationApiV3', 'watchOrders', [ SPOT ]);
    await testPrivateRefused ('contract', 'fillsV2', 'watchMyTrades', [ SWAP ]);
    await testPrivateRefused ('spot', 'fills', 'watchMyTrades', [ SPOT ]);
    await testPrivateRefused ('contract', 'positionsV3', 'watchPositions', []);
    await testPrivateRefused ('contract', 'positionsV3', 'watchPositions', [ [ SWAP ] ]);
    await testOtherCallsKeepWaiting ();
    await testUnsubscribeRefused ();
    await testUnsubscribeAfterRefusedSubscribe ();
    await testOrderBookRefilled ({ 'seqNum': 8, 'prevSeqNum': 7 }); // missed update
    await testOrderBookRefilled ({ 'seqNum': 6, 'prevSeqNum': 5, 'bids': [ [ '11', '1' ] ] }); // crossed
    const row = { 'side': 'BUY', 'price': 1, 'size': 1, 'status': 2, 'quote': 'USDT', 'timestamp': 1798555300000 };
    await testSpotAndContractsApart ('watchOrders', 'notificationApiV3', 'notificationApiV4', row);
    await testSpotAndContractsApart ('watchMyTrades', 'fills', 'fillsV2', row);
}

export default testBtseRefusedSubscription;

const invokedDirectly = process.argv[1] !== undefined && process.argv[1].indexOf ('test.refusedSubscription.btse') !== -1;
if (invokedDirectly) {
    testBtseRefusedSubscription ().then (() => {
        console.log ('test.refusedSubscription.btse passed');
    }).catch ((e) => {
        console.error (e);
        process.exit (1);
    });
}
