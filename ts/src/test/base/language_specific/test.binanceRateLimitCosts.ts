// NO_AUTO_TRANSPILE
// @ts-nocheck

import assert from 'assert';
import ccxt from '../../../../ccxt.js';

function testBinanceRateLimitCosts () {
    const exchange = new ccxt.binance ();
    const api = exchange.safeDict (exchange.describe (), 'api', {});
    const endpointConfig = (section, path) => {
        const sectionApi = exchange.safeDict (api, section, {});
        const getApi = exchange.safeDict (sectionApi, 'get', {});
        return exchange.safeDict (getApi, path, {});
    };
    const rateLimiterCost = (section, path, params = {}) => {
        return exchange.calculateRateLimiterCost ([ section ], 'GET', path, params, endpointConfig (section, path));
    };

    assert.strictEqual (rateLimiterCost ('public', 'aggTrades'), 0.8, 'binance - aggTrades must use Binance weight 4');
    assert.strictEqual (rateLimiterCost ('public', 'trades'), 5, 'binance - trades must use Binance weight 25');
    assert.strictEqual (rateLimiterCost ('public', 'historicalTrades'), 5, 'binance - historicalTrades must use Binance weight 25');
    assert.strictEqual (rateLimiterCost ('fapiPublic', 'premiumIndex'), 10, 'binance - premiumIndex without symbol must use Binance weight 10');
    assert.strictEqual (rateLimiterCost ('fapiPublic', 'premiumIndex', { 'symbol': 'BTCUSDT' }), 1, 'binance - premiumIndex with symbol must use Binance weight 1');

    for (const section of [ 'fapiPrivateV2', 'fapiPrivateV3' ]) {
        assert.strictEqual (rateLimiterCost (section, 'account'), 5, 'binance - ' + section + ' account must use Binance weight 5');
        assert.strictEqual (rateLimiterCost (section, 'balance'), 5, 'binance - ' + section + ' balance must use Binance weight 5');
        assert.strictEqual (rateLimiterCost (section, 'positionRisk'), 5, 'binance - ' + section + ' positionRisk must use Binance weight 5');
    }
}

export default testBinanceRateLimitCosts;
