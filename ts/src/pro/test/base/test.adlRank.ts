// NO_AUTO_TRANSPILE
import assert from 'assert';
import bybit from '../../bybit.js';
import blofin from '../../blofin.js';
import okx from '../../okx.js';
import Client from '../../../base/ws/Client.js';

const noop = () => {};

async function testAdlRank () {
    const markets = [
        { 'id': 'BTCUSDT', 'symbol': 'BTC/USDT:USDT', 'base': 'BTC', 'quote': 'USDT', 'settle': 'USDT', 'type': 'swap', 'swap': true, 'contract': true, 'linear': true },
    ];
    const exchange = new bybit ();
    exchange.setMarkets (markets);
    const positions = [
        { 'symbol': 'BTC/USDT:USDT', 'side': 'long', 'id': '1', 'info': { 'symbol': 'BTCUSDT', 'adlRankIndicator': 3 } },
        { 'symbol': 'BTC/USDT:USDT', 'side': 'short', 'id': '2', 'info': { 'symbol': 'BTCUSDT', 'adlRankIndicator': 0 } },
        { 'symbol': 'BTC/USDT:USDT', 'side': 'long', 'id': '3', 'info': { 'symbol': 'BTCUSDT' } },
    ];
    const ranks = exchange.parsePositionADLRanks (positions);
    assert.equal (ranks.length, 2);
    assert.equal (ranks[0].rank, 3);
    assert.equal (ranks[0].side, 'long');
    assert.equal (ranks[0].positionId, '1');
    assert.equal (ranks[1].rank, 0);
    assert.equal (ranks[1].side, 'short');
    exchange.watchPositionsADLRank = async () => ranks;
    await assert.rejects (exchange.watchPositionADLRank ('BTC/USDT:USDT'), /side|positionId/);
    const short = await exchange.watchPositionADLRank ('BTC/USDT:USDT', { 'side': 'short' });
    assert.equal (short.rank, 0);
    const byId = await exchange.watchPositionADLRank ('BTC/USDT:USDT', { 'positionId': '1' });
    assert.equal (byId.rank, 3);
    exchange.options['defaultRequirePositionId'] = true;
    await assert.rejects (exchange.watchPositionADLRank ('BTC/USDT:USDT', { 'side': 'long' }), /positionId/);
    exchange.options['watchPositionADLRank'] = { 'requirePositionId': false };
    assert.equal ((await exchange.watchPositionADLRank ('BTC/USDT:USDT', { 'side': 'long' })).rank, 3);
    delete exchange.options['defaultRequirePositionId'];
    delete exchange.options['watchPositionADLRank'];
    const venue = new blofin ();
    venue.setMarkets ([ { ...markets[0], 'id': 'BTC-USDT' } ]);
    const client = new Client ('wss://localhost', noop, noop, noop, noop);
    const all = client.future ('positions');
    const one = client.future ('positions:BTC/USDT:USDT');
    venue.handlePositions (client, { 'arg': { 'channel': 'positions' }, 'data': [
        { 'instId': 'BTC-USDT', 'positionId': '10', 'positionSide': 'long', 'positions': '1', 'adl': '2', 'updateTime': '1700000000000' },
        { 'instId': 'BTC-USDT', 'positionId': '11', 'positionSide': 'long', 'positions': '1', 'adl': '4' },
    ] });
    const update = await all;
    assert.equal (update.length, 2);
    assert.equal ((await one).length, 2);
    const blofinRanks = venue.parsePositionADLRanks (update);
    assert.deepEqual (blofinRanks.map (rank => rank.positionId), [ '10', '11' ]);
    assert.equal (blofinRanks[0].timestamp, 1700000000000);
    await assert.rejects (venue.watchPositionADLRank ('BTC/USDT:USDT', { 'side': 'long' }), /positionId/);
    const okxVenue = new okx ();
    okxVenue.setMarkets ([ { ...markets[0], 'id': 'BTC-USDT-SWAP' } ]);
    const okxRanks = okxVenue.parsePositionADLRanks ([
        { 'symbol': 'BTC/USDT:USDT', 'side': 'long', 'id': '42', 'info': { 'instId': 'BTC-USDT-SWAP', 'adl': '2', 'uTime': '1700000000000' } },
    ]);
    assert.equal (okxRanks[0].rank, 2);
    assert.equal (okxRanks[0].positionId, '42');
    const closedInfo = { 'instId': 'BTC-USDT-SWAP', 'posId': '42', 'posSide': 'net', 'pos': '0', 'adl': '2' };
    okxVenue.authenticate = async () => true;
    okxVenue.subscribeMultiple = async () => [
        { 'symbol': 'BTC/USDT:USDT', 'side': 'short', 'info': closedInfo },
        { 'symbol': 'BTC/USDT:USDT', 'side': 'long', 'info': closedInfo },
    ];
    const closedRanks = await okxVenue.watchPositionsADLRank ([ 'BTC/USDT:USDT' ]);
    assert.equal (closedRanks.length, 1);
    assert.equal (closedRanks[0].positionId, '42');
    assert.equal (closedRanks[0].side, undefined);
    exchange.watchPositionsADLRank = async () => [ ranks[0], { ...ranks[0], 'positionId': 'other' } ];
    await assert.rejects (exchange.watchPositionADLRank ('BTC/USDT:USDT', { 'side': 'long' }), /multiple positions/);
    const simultaneous = new bybit ({ 'newUpdates': true, 'options': { 'watchPositions': { 'fetchPositionsSnapshot': false } } });
    simultaneous.setMarkets (markets);
    simultaneous.getUrlByMarketType = async () => 'wss://localhost';
    simultaneous.authenticate = async () => true;
    const shared = simultaneous.client ('wss://localhost');
    simultaneous.watchTopics = async (_url, hashes) => shared.future (hashes[0]);
    const positionPromise = simultaneous.watchPositions ();
    const rankPromise = simultaneous.watchPositionsADLRank ();
    await new Promise (resolve => setTimeout (resolve, 0));
    simultaneous.handlePositions (shared, { 'topic': 'position', 'data': [ { 'symbol': 'BTCUSDT', 'side': 'Buy', 'size': '1' } ] });
    assert.equal ((await positionPromise).length, 1);
    await new Promise (resolve => setTimeout (resolve, 0));
    simultaneous.handlePositions (shared, { 'topic': 'position', 'data': [ { 'symbol': 'BTCUSDT', 'side': 'Buy', 'size': '1', 'adlRankIndicator': 4 } ] });
    assert.equal ((await rankPromise)[0].rank, 4);
}

await testAdlRank ();
console.log ('test.adlRank passed');
