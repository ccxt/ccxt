// NO_AUTO_TRANSPILE
// @ts-nocheck

import assert from 'assert';
import ccxt from '../../../../ccxt.js';

function testBinanceRateLimitCosts () {
    const endpointConfig = (exchange, section, path) => {
        const api = exchange.safeDict (exchange.describe (), 'api', {});
        const sectionApi = exchange.safeDict (api, section, {});
        const getApi = exchange.safeDict (sectionApi, 'get', {});
        return exchange.safeDict (getApi, path, {});
    };
    const rateLimiterCost = (exchange, section, path, params = {}) => {
        return exchange.calculateRateLimiterCost ([ section ], 'GET', path, params, endpointConfig (exchange, section, path));
    };

    const binance = new ccxt.binance ();
    assert.strictEqual (rateLimiterCost (binance, 'public', 'aggTrades'), 0.8, 'binance - aggTrades must use Binance weight 4');
    assert.strictEqual (rateLimiterCost (binance, 'public', 'trades'), 5, 'binance - trades must use Binance weight 25');
    assert.strictEqual (rateLimiterCost (binance, 'public', 'historicalTrades'), 5, 'binance - historicalTrades must use Binance weight 25');
    assert.strictEqual (rateLimiterCost (binance, 'fapiPublic', 'premiumIndex'), 10, 'binance - premiumIndex without symbol must use Binance weight 10');
    assert.strictEqual (rateLimiterCost (binance, 'fapiPublic', 'premiumIndex', { 'symbol': 'BTCUSDT' }), 1, 'binance - premiumIndex with symbol must use Binance weight 1');

    for (const section of [ 'fapiPrivateV2', 'fapiPrivateV3' ]) {
        assert.strictEqual (rateLimiterCost (binance, section, 'account'), 5, 'binance - ' + section + ' account must use Binance weight 5');
        assert.strictEqual (rateLimiterCost (binance, section, 'balance'), 5, 'binance - ' + section + ' balance must use Binance weight 5');
        assert.strictEqual (rateLimiterCost (binance, section, 'positionRisk'), 5, 'binance - ' + section + ' positionRisk must use Binance weight 5');
    }

    // binanceus inherits the shared Binance spot rate-limit configuration
    const binanceus = new ccxt.binanceus ();
    assert.strictEqual (rateLimiterCost (binanceus, 'public', 'aggTrades'), 0.8, 'binanceus - aggTrades must use Binance weight 4');
    assert.strictEqual (rateLimiterCost (binanceus, 'public', 'trades'), 5, 'binanceus - trades must use Binance weight 25');
    assert.strictEqual (rateLimiterCost (binanceus, 'public', 'historicalTrades'), 5, 'binanceus - historicalTrades must use Binance weight 25');
}

export default testBinanceRateLimitCosts;
