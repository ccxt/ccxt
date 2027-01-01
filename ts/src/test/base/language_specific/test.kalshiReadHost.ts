// @ts-nocheck

import { strictEqual } from 'assert';
import { kalshi as perps, prediction } from '../../../../ccxt.js';

// kalshi serves GET requests from a separate host, the trading host refuses them with 410. the
// static request tests only compare the path and the query, so the host is checked here

const READ = 'external-api-read.kalshi.com';
const TRADE = 'external-api.kalshi.com';
const DEMO_READ = 'external-api-read.demo.kalshi.co';
const DEMO_TRADE = 'external-api.demo.kalshi.co';

function requestHost (exchange, path, api, method, params = {}) {
    return new URL (exchange.sign (path, api, method, params)['url']).host;
}

function testHosts (createExchange, apiPublic, readHost, tradeHost, sandbox) {
    const exchange = createExchange ({});
    if (sandbox) {
        exchange.setSandboxMode (true);
    }
    strictEqual (requestHost (exchange, 'markets', apiPublic, 'GET'), readHost);
    strictEqual (requestHost (exchange, 'markets/{ticker}', apiPublic, 'GET', { 'ticker': 'ABC' }), readHost);
    strictEqual (requestHost (exchange, 'orders', apiPublic, 'POST', { 'ticker': 'ABC' }), tradeHost);
    strictEqual (requestHost (exchange, 'orders/{order_id}', apiPublic, 'DELETE', { 'order_id': '1' }), tradeHost);
}

function testKalshiReadHost () {
    const createPerps = (config) => new perps (config);
    const createPrediction = (config) => new prediction.kalshi (config);
    testHosts (createPerps, [ 'public' ], READ, TRADE, false);
    testHosts (createPerps, [ 'public' ], DEMO_READ, DEMO_TRADE, true);
    testHosts (createPrediction, [ 'kalshi', 'public' ], READ, TRADE, false);
    testHosts (createPrediction, [ 'kalshi', 'public' ], DEMO_READ, DEMO_TRADE, true);
    // the search host is not affected
    const search = createPrediction ({});
    strictEqual (requestHost (search, 'search/series', [ 'elections', 'public' ], 'GET'), 'api.elections.kalshi.com');
    // a config that replaces the urls with a single host keeps using it for every request
    const customPerps = createPerps ({});
    customPerps.urls['api'] = { 'rest': 'https://proxy.example.com' };
    strictEqual (requestHost (customPerps, 'markets', [ 'public' ], 'GET'), 'proxy.example.com');
    const customPrediction = createPrediction ({});
    customPrediction.urls['api'] = { 'kalshi': 'https://proxy.example.com/trade-api/v2' };
    strictEqual (requestHost (customPrediction, 'markets', [ 'kalshi', 'public' ], 'GET'), 'proxy.example.com');
}

export default testKalshiReadHost;
