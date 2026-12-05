// NO_AUTO_TRANSPILE
// @ts-nocheck

import assert from 'assert';
import ccxt from '../../../../ccxt.js';

function testPolymarketCalculateFee () {
    // polymarket charges takers shares * feeRate * price * (1 - price) at match time and never charges makers
    // https://docs.polymarket.com/trading/fees
    const exchange = new ccxt.prediction.polymarket ();
    exchange.fetch = async () => {
        throw new Error ('unexpected network request');
    };
    const feeMarket = {
        'market': 'FEE_MARKET',
        'outcomes': [ { 'outcome': 'FEE_MARKET:YES', 'outcomeId': '1', 'market': 'FEE_MARKET' } ],
        'info': {
            'feesEnabled': true,
            'feeSchedule': { 'exponent': 1, 'rate': 0.04, 'takerOnly': true, 'rebateRate': 0.25 },
        },
    };
    const freeMarket = {
        'market': 'FREE_MARKET',
        'outcomes': [ { 'outcome': 'FREE_MARKET:YES', 'outcomeId': '2', 'market': 'FREE_MARKET' } ],
        'info': {
            'feesEnabled': false,
            'feeSchedule': null,
        },
    };
    const squaredMarket = {
        'market': 'SQUARED_MARKET',
        'outcomes': [ { 'outcome': 'SQUARED_MARKET:YES', 'outcomeId': '3', 'market': 'SQUARED_MARKET' } ],
        'info': {
            'feesEnabled': true,
            'feeSchedule': { 'exponent': 2, 'rate': 0.04, 'takerOnly': true, 'rebateRate': 0.25 },
        },
    };
    exchange.markets = {
        'FEE_MARKET': feeMarket,
        'FREE_MARKET': freeMarket,
        'SQUARED_MARKET': squaredMarket,
    };
    exchange.populateOutcomes ();
    // 100 * 0.04 * 0.5 * 0.5, the fee peaks at a price of 0.5
    assert.deepStrictEqual (exchange.calculateFee ('FEE_MARKET', 'limit', 'buy', 100, 0.5, 'taker'), { 'type': 'taker', 'currency': 'USDC', 'rate': 0.04, 'cost': 1 });
    // 100 * 0.04 * 0.3 * 0.7, the same fee is charged at 0.3 and at 0.7
    assert.deepStrictEqual (exchange.calculateFee ('FEE_MARKET', 'limit', 'sell', 100, 0.3, 'taker'), { 'type': 'taker', 'currency': 'USDC', 'rate': 0.04, 'cost': 0.84 });
    assert.deepStrictEqual (exchange.calculateFee ('FEE_MARKET', 'limit', 'buy', 100, 0.7, 'taker'), { 'type': 'taker', 'currency': 'USDC', 'rate': 0.04, 'cost': 0.84 });
    // makers are never charged
    assert.deepStrictEqual (exchange.calculateFee ('FEE_MARKET', 'limit', 'buy', 100, 0.5, 'maker'), { 'type': 'maker', 'currency': 'USDC', 'rate': 0, 'cost': 0 });
    // a market order always takes liquidity
    assert.deepStrictEqual (exchange.calculateFee ('FEE_MARKET', 'market', 'buy', 100, 0.5, 'maker'), { 'type': 'taker', 'currency': 'USDC', 'rate': 0.04, 'cost': 1 });
    // an outcome resolves to its market
    assert.deepStrictEqual (exchange.calculateFee ('FEE_MARKET:YES', 'limit', 'buy', 100, 0.5, 'taker'), { 'type': 'taker', 'currency': 'USDC', 'rate': 0.04, 'cost': 1 });
    // a market without fees charges nothing
    assert.deepStrictEqual (exchange.calculateFee ('FREE_MARKET', 'limit', 'buy', 100, 0.5, 'taker'), { 'type': 'taker', 'currency': 'USDC', 'rate': 0, 'cost': 0 });
    // fees are charged in 5 decimals: 1 * 0.04 * 0.01 * 0.99 = 0.000396 is charged as 0.00039
    assert.deepStrictEqual (exchange.calculateFee ('FEE_MARKET', 'limit', 'buy', 1, 0.01, 'taker'), { 'type': 'taker', 'currency': 'USDC', 'rate': 0.04, 'cost': 0.00039 });
    // anything below 0.00001 USDC rounds to zero: 0.1 * 0.04 * 0.001 * 0.999 = 0.000003996
    assert.deepStrictEqual (exchange.calculateFee ('FEE_MARKET', 'limit', 'buy', 0.1, 0.001, 'taker'), { 'type': 'taker', 'currency': 'USDC', 'rate': 0.04, 'cost': 0 });
    // the schedule's exponent applies to the price component: 100 * 0.04 * (0.5 * 0.5) ^ 2
    assert.deepStrictEqual (exchange.calculateFee ('SQUARED_MARKET', 'limit', 'buy', 100, 0.5, 'taker'), { 'type': 'taker', 'currency': 'USDC', 'rate': 0.04, 'cost': 0.25 });
    assert.throws (() => exchange.calculateFee ('UNKNOWN_MARKET', 'limit', 'buy', 100, 0.5, 'taker'), ccxt.BadSymbol);
}

export default testPolymarketCalculateFee;
