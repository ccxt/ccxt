// NO_AUTO_TRANSPILE
import assert from 'assert';
import gate from '../../gate.js';
import binance from '../../binance.js';
import aster from '../../aster.js';
import backpack from '../../backpack.js';
import dydx from '../../dydx.js';
import extended from '../../extended.js';
import lighter from '../../lighter.js';
import Client from '../../../base/ws/Client.js';
import type { ADLEvent, Dict } from '../../../base/types.js';
import testAdlEvent from '../../../test/Exchange/base/test.adlEvent.js';

const noop = () => {};
const symbol = 'BTC/USDT:USDT';
const markets = [
    { 'id': 'BTC_USDT', 'symbol': symbol, 'base': 'BTC', 'quote': 'USDT', 'settle': 'USDT', 'type': 'swap', 'swap': true, 'contract': true, 'linear': true, 'contractSize': 0.0001 },
    { 'id': 'BTC_USD', 'symbol': 'BTC/USD:BTC', 'base': 'BTC', 'quote': 'USD', 'settle': 'BTC', 'type': 'swap', 'swap': true, 'contract': true, 'inverse': true, 'contractSize': 1 },
    { 'id': 'ETH_USDT', 'symbol': 'ETH/USDT:USDT', 'base': 'ETH', 'quote': 'USDT', 'settle': 'USDT', 'type': 'swap', 'swap': true, 'contract': true, 'linear': true, 'contractSize': 0.01 },
];

async function testAdlEvents () {
    for (const Venue of [ gate, binance, aster, backpack, dydx, extended, lighter ]) {
        const venue = new Venue ();
        assert.equal (venue.has['watchMyADLEvent'], venue.has['watchMyADLEvents']);
        assert.equal (venue.has['watchADLEvent'], venue.has['watchADLEvents']);
    }
    const exchange = new gate ();
    exchange.setMarkets (markets);
    const url = 'wss://fx-ws.gateio.ws/v4/ws/usdt';
    const client = exchange.client (url);
    const requests: Dict[] = [];
    exchange.watch = (_url, hash, request) => {
        assert.equal (typeof hash, 'string');
        assert.ok (hash !== undefined);
        requests.push (request as Dict);
        return client.future (hash);
    };
    const rank = exchange.watchADLRank (symbol);
    const warning = exchange.watchADLEvent (symbol);
    await new Promise (resolve => setTimeout (resolve, 0));
    assert.equal (requests[0]['channel'], 'futures.adl_warning');
    assert.deepEqual (requests[0]['payload'], [ 'BTC_USDT' ]);
    let resolved = false;
    rank.then (() => { resolved = true; });
    exchange.handleMessage (client, { 'channel': 'futures.adl_warning', 'event': 'subscribe', 'id': 1, 'result': { 'status': 'success' } });
    await new Promise (resolve => setTimeout (resolve, 0));
    assert.equal (resolved, false);
    const elevated = { 'contract': 'BTC_USDT', 'settle': 'usdt', 'state': 'adl_risk', 'update_time': 1700000000000 };
    exchange.handleMessage (client, { 'channel': 'futures.adl_warning', 'event': 'all', 'result': [ elevated ] });
    assert.equal ((await rank)['rating'], 'adl_risk');
    const event = await warning;
    assert.equal (event['type'], 'warning');
    assert.equal (event['amount'], undefined);
    assert.equal (event['timestamp'], 1700000000000);
    testAdlEvent (exchange, {}, 'watchADLEvent', event, symbol);
    const recovery = exchange.watchADLRank (symbol);
    await new Promise (resolve => setTimeout (resolve, 0));
    exchange.handleMessage (client, { 'channel': 'futures.adl_warning', 'event': 'update', 'result': [ { ...elevated, 'state': 'normal' } ] });
    assert.equal ((await recovery)['rating'], 'normal');
    const inverseClient = new Client ('wss://fx-ws.gateio.ws/v4/ws/btc', noop, noop, noop, noop);
    const inverse = inverseClient.future ('adlEvents:BTC/USD:BTC');
    exchange.handleMessage (inverseClient, { 'channel': 'futures.adl_warning', 'event': 'all', 'result': [
        { 'contract': 'BTC_USD', 'settle': 'btc', 'state': 'warning', 'update_time': 1700000000001 },
    ] });
    assert.equal ((await inverse)[0]['symbol'], 'BTC/USD:BTC');
    const all = client.future ('myADLEvents');
    const btc = client.future ('myADLEvents:' + symbol);
    const eth = client.future ('myADLEvents:ETH/USDT:USDT');
    exchange.handleMessage (client, { 'channel': 'futures.auto_deleverages', 'event': 'update', 'result': [
        { 'contract': 'BTC_USDT', 'trade_size': '10', 'fill_price': '20000', 'time_ms': 1700000000000 },
        { 'contract': 'ETH_USDT', 'trade_size': '-3', 'fill_price': '1000', 'time_ms': 1700000000000 },
    ] });
    assert.equal ((await all).length, 2);
    assert.equal ((await btc)[0]['amount'], 0.001);
    assert.equal ((await eth)[0]['amount'], 0.03);
    const inverseFill = inverseClient.future ('myADLEvents:BTC/USD:BTC');
    exchange.handleMessage (inverseClient, { 'channel': 'futures.auto_deleverages', 'event': 'update', 'result': [
        { 'contract': 'BTC_USD', 'trade_size': '100', 'fill_price': '20000', 'time_ms': 1700000000000 },
    ] });
    assert.equal ((await inverseFill)[0]['amount'], 0.005);
    const pending = client.future ('adlEvents:' + symbol);
    client.subscriptions['99'] = 'adlEvents:' + symbol;
    client.subscriptions['adlEvents:' + symbol] = {};
    const rejected = assert.rejects (Promise.resolve (pending), /unknown contract/);
    exchange.handleMessage (client, { 'id': 99, 'channel': 'futures.adl_warning', 'event': 'subscribe', 'error': { 'code': '2', 'message': 'unknown contract' } });
    await rejected;
    assert.equal (client.subscriptions['adlEvents:' + symbol], undefined);
    const baseEvent: ADLEvent = { 'info': {}, 'id': undefined, 'symbol': symbol, 'type': 'warning', 'timestamp': 1, 'datetime': undefined };
    let batches = 0;
    exchange.watchADLEvents = async () => (++batches === 1) ? [] : [ baseEvent, { ...baseEvent, 'timestamp': 2 } ];
    assert.equal ((await exchange.watchADLEvent (symbol))['timestamp'], 1);
    exchange.watchMyADLEvents = async () => [ { ...baseEvent, 'type': 'execution' } ];
    assert.equal ((await exchange.watchMyADLEvent (symbol))['type'], 'execution');
    assert.deepEqual (exchange.filterBySinceLimit ([ baseEvent, { ...baseEvent, 'timestamp': 2 } ], 2, 1), [ { ...baseEvent, 'timestamp': 2 } ]);
    await exchange.close ();
}

await testAdlEvents ();
console.log ('test.adlEvents passed');
