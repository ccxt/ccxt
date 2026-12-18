// NO_AUTO_TRANSPILE
import assert from 'assert';
import bybit from '../../bybit.js';
import okx from '../../okx.js';
import Client from '../../../base/ws/Client.js';

const noop = () => {};
const tick = async () => await new Promise (resolve => setTimeout (resolve, 0));

function mockedClient (exchange: any) {
    const client = new Client ('wss://localhost', noop, noop, noop, noop);
    const sent: any[] = [];
    client.connect = async () => {};
    Object.assign (client, { 'send': async (message: any) => { sent.push (message); } });
    exchange.client = () => client;
    exchange.enableRateLimit = false;
    return { client, sent };
}

async function testPublicADL () {
    const market = (id: string, symbol: string, base: string, info = {}) => ({ id, symbol, base, 'quote': 'USDT', 'settle': 'USDT', 'type': 'swap', 'swap': true, 'contract': true, 'linear': true, info });
    const bybitVenue = new bybit ();
    bybitVenue.setMarkets ([ market ('BTCUSDT', 'BTC/USDT:USDT', 'BTC'), market ('ETHUSDT', 'ETH/USDT:USDT', 'ETH') ]);
    bybitVenue.getUrlByMarketType = async () => 'wss://localhost';
    const bybitSocket = mockedClient (bybitVenue);
    const btc = bybitVenue.watchADLEvents ('BTC/USDT:USDT');
    const eth = bybitVenue.watchADLEvents ('ETH/USDT:USDT');
    const global = bybitSocket.client.future ('adlEvents');
    await tick ();
    assert.equal (bybitSocket.sent.length, 1);
    assert.deepEqual (bybitSocket.sent[0].args, [ 'adlAlert.USDT' ]);
    bybitVenue.handleMessage (bybitSocket.client, { 'topic': 'adlAlert.USDT', 'ts': 1700000000000, 'data': [ { 's': 'BTCUSDT', 'pr': 0 }, { 's': 'ETHUSDT', 'pr': 0.1 } ] });
    assert.equal ((await btc)[0].symbol, 'BTC/USDT:USDT');
    assert.equal ((await eth)[0].symbol, 'ETH/USDT:USDT');
    assert.equal ((await global).length, 2);
    const failedBybit = new bybit ();
    failedBybit.setMarkets ([ market ('BTCUSDT', 'BTC/USDT:USDT', 'BTC'), market ('ETHUSDT', 'ETH/USDT:USDT', 'ETH') ]);
    failedBybit.getUrlByMarketType = async () => 'wss://localhost';
    const failedBybitSocket = mockedClient (failedBybit);
    const failedBtc = failedBybit.watchADLEvents ('BTC/USDT:USDT');
    const failedEth = failedBybit.watchADLEvents ('ETH/USDT:USDT');
    const bybitRejections = Promise.all ([ assert.rejects (failedBtc), assert.rejects (failedEth) ]);
    await tick ();
    failedBybit.handleMessage (failedBybitSocket.client, { 'op': 'subscribe', 'success': false, 'req_id': failedBybitSocket.sent[0].req_id, 'ret_msg': 'subscription failed' });
    await bybitRejections;
    assert.equal (Object.keys (failedBybitSocket.client.subscriptions).length, 0);
    const privateBybit = new bybit ({ 'newUpdates': true });
    privateBybit.setMarkets ([ market ('BTCUSDT', 'BTC/USDT:USDT', 'BTC'), market ('ETHUSDT', 'ETH/USDT:USDT', 'ETH') ]);
    privateBybit.getUrlByMarketType = async () => 'wss://stream.bybit.com/v5/private';
    privateBybit.authenticate = async () => true;
    const privateSocket = mockedClient (privateBybit);
    const myEvents = privateBybit.watchMyADLEvents ('BTC/USDT:USDT');
    const myTrades = privateBybit.watchMyTrades ('BTC/USDT:USDT');
    await tick ();
    assert.equal (privateSocket.sent.length, 1);
    privateBybit.handleMessage (privateSocket.client, { 'topic': 'execution', 'data': [ { 'category': 'linear', 'symbol': 'BTCUSDT', 'execId': 'ordinary', 'execType': 'Trade', 'execTime': '1700000000000' } ] });
    assert.ok ('myADLEvents:BTC/USDT:USDT' in privateSocket.client.futures);
    assert.equal ((await myTrades).length, 1);
    const rawTrade = { 'category': 'linear', 'symbol': 'BTCUSDT', 'execId': 'adl-1', 'execType': 'AdlTrade', 'execPrice': '50000', 'execQty': '0.02', 'execTime': '1700000000000', 'side': 'Sell' };
    privateBybit.handleMessage (privateSocket.client, { 'topic': 'execution', 'data': [ rawTrade ] });
    const privateResult = await myEvents;
    assert.equal (privateResult[0].id, 'adl-1');
    assert.equal (privateResult[0].type, 'execution');
    assert.equal (privateResult[0].side, 'sell');
    const nextEvent = privateBybit.watchMyADLEvents ('BTC/USDT:USDT');
    await tick ();
    assert.equal (await privateBybit.unWatchMyTrades (), true);
    assert.equal (privateSocket.sent.length, 1);
    privateBybit.handleMessage (privateSocket.client, { 'topic': 'execution', 'data': [ rawTrade ] });
    assert.equal ((await nextEvent)[0].id, 'adl-1');
    const okxVenue = new okx ();
    okxVenue.setMarkets ([ market ('BTC-USDT-SWAP', 'BTC/USDT:USDT', 'BTC', { 'instFamily': 'BTC-USDT' }) ]);
    const okxSocket = mockedClient (okxVenue);
    const rank = okxVenue.watchADLRank ('BTC/USDT:USDT');
    const events = okxVenue.watchADLEvents ('BTC/USDT:USDT');
    await tick ();
    assert.equal (okxSocket.sent.length, 1);
    assert.equal (okxSocket.sent[0].args[0].instFamily, 'BTC-USDT');
    okxVenue.handleMessage (okxSocket.client, { 'arg': { 'channel': 'adl-warning', 'instType': 'SWAP', 'instFamily': 'BTC-USDT' }, 'data': [ { 'instType': 'SWAP', 'instFamily': 'BTC-USDT', 'state': 'normal', 'ts': '1700000000000' } ] });
    assert.ok ('adlRank:BTC/USDT:USDT' in okxSocket.client.futures);
    assert.ok ('adlEvents:BTC/USDT:USDT' in okxSocket.client.futures);
    okxVenue.handleMessage (okxSocket.client, { 'arg': { 'channel': 'adl-warning', 'instType': 'SWAP', 'instFamily': 'BTC-USDT' }, 'data': [ { 'instType': 'SWAP', 'instFamily': 'BTC-USDT', 'state': 'adl', 'ts': '1700000000000' } ] });
    assert.equal ((await rank).rating, 'adl');
    assert.equal ((await events)[0].rating, 'adl');
    const failed = new okx ();
    failed.setMarkets ([ market ('BTC-USDT-SWAP', 'BTC/USDT:USDT', 'BTC', { 'instFamily': 'BTC-USDT' }) ]);
    const failedSocket = mockedClient (failed);
    const failedRank = failed.watchADLRank ('BTC/USDT:USDT');
    const failedEvents = failed.watchADLEvents ('BTC/USDT:USDT');
    const rejections = Promise.all ([ assert.rejects (failedRank), assert.rejects (failedEvents) ]);
    await tick ();
    failed.handleMessage (failedSocket.client, { 'event': 'error', 'id': failedSocket.sent[0].id, 'code': '60012', 'msg': 'subscription failed' });
    await rejections;
    assert.equal (Object.keys (failedSocket.client.subscriptions).length, 0);
}

await testPublicADL ();
console.log ('test.adlPublic passed');
