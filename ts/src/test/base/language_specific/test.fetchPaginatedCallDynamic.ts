// NO_AUTO_TRANSPILE
// @ts-nocheck

import assert from 'assert';
import ccxt from '../../../../ccxt.js';

async function testFetchPaginatedCallDynamic () {
    // OHLCV rows are arrays, so the timestamp lives at index 0 instead of
    // under a 'timestamp' key. Mocking the fetched method on the instance is
    // why this test is language-specific, like test.fetchTradesDiagnostics.
    const candles = [ 1000, 2000, 3000, 4000 ].map ((timestamp) => [ timestamp, 1, 2, 0.5, 1.5, 10 ]);
    const forwardExchange = new ccxt.Exchange ({ 'id': 'mock', 'enableRateLimit': false });
    forwardExchange.fetchOHLCV = async (symbol, since, limit, params) => {
        let rows = candles;
        if (since !== undefined) {
            rows = rows.filter ((row) => row[0] >= since);
        }
        return rows.slice (0, limit);
    };
    const forward = await forwardExchange.fetchPaginatedCallDynamic ('fetchOHLCV', 'BTC/USDT', 1000, undefined, { 'paginationDirection': 'forward', 'paginationCalls': 5 }, 2);
    assert.deepStrictEqual (forward.map ((row) => row[0]), [ 1000, 2000, 3000, 4000 ], 'forward pagination should walk past the first OHLCV page');
    const backwardExchange = new ccxt.Exchange ({ 'id': 'mock', 'enableRateLimit': false });
    backwardExchange.fetchOHLCV = async (symbol, since, limit, params) => {
        let rows = candles;
        if ((params !== undefined) && (params['until'] !== undefined)) {
            rows = rows.filter ((row) => row[0] <= params['until']);
        }
        return rows.slice (-limit);
    };
    const backward = await backwardExchange.fetchPaginatedCallDynamic ('fetchOHLCV', 'BTC/USDT', 1000, undefined, { 'paginationCalls': 5 }, 2);
    assert.deepStrictEqual (backward.map ((row) => row[0]), [ 1000, 2000, 3000, 4000 ], 'backward pagination should walk past the first OHLCV page');
    // dict entries keep working in the forward direction
    const orders = [ 1000, 2000, 3000 ].map ((timestamp) => ({ 'timestamp': timestamp, 'id': timestamp.toString () }));
    const dictExchange = new ccxt.Exchange ({ 'id': 'mock', 'enableRateLimit': false });
    dictExchange.fetchOrders = async (symbol, since, limit, params) => {
        let rows = orders;
        if (since !== undefined) {
            rows = rows.filter ((row) => row['timestamp'] >= since);
        }
        return rows.slice (0, limit);
    };
    const dictForward = await dictExchange.fetchPaginatedCallDynamic ('fetchOrders', 'BTC/USDT', 1000, undefined, { 'paginationDirection': 'forward', 'paginationCalls': 5 }, 2);
    assert.deepStrictEqual (dictForward.map ((row) => row['timestamp']), [ 1000, 2000, 3000 ], 'forward pagination should keep working for dict entries');
}

export default testFetchPaginatedCallDynamic;
