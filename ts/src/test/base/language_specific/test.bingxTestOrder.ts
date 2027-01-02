// NO_AUTO_TRANSPILE
// @ts-nocheck

import assert from 'assert';
import ccxt from '../../../../ccxt.js';

async function testBingxTestOrder () {
    const exchange = new ccxt.bingx ();
    exchange.markets = { 'BTC/USDT': { 'swap': false, 'inverse': false }, 'BTC/USD:BTC': { 'swap': true, 'inverse': true }, 'BTC/USDT:USDT': { 'swap': true, 'inverse': false } };
    const calls = [];
    exchange.createOrderRequest = (symbol, type, side, amount, price, params) => {
        calls.push ('build');
        assert (!('test' in params));
        return { 'symbol': symbol };
    };
    exchange.fetch = async () => { throw new Error ('unexpected network request'); };
    exchange.cswapV1PrivatePostTradeOrder = async () => { calls.push ('inverse'); return {}; };
    exchange.swapV2PrivatePostTradeOrder = async () => { calls.push ('linear'); return {}; };
    exchange.swapV2PrivatePostTradeOrderTest = async () => { calls.push ('linear-test'); return {}; };
    exchange.spotV1PrivatePostTradeOrder = async () => { calls.push ('spot'); return {}; };
    exchange.parseOrder = () => ({});
    for (const symbol of [ 'BTC/USD:BTC', 'BTC/USDT' ]) {
        await assert.rejects (
            exchange.createOrder (symbol, 'limit', 'buy', 1, 100, { 'test': true }),
            (error) => (error instanceof ccxt.NotSupported) && error.message.includes ('only supports test orders for linear swap markets'),
        );
        assert.deepStrictEqual (calls, []);
    }
    const routed = [
        [ 'BTC/USDT:USDT', { 'test': true }, 'linear-test' ], [ 'BTC/USD:BTC', { 'test': false }, 'inverse' ],
        [ 'BTC/USD:BTC', undefined, 'inverse' ], [ 'BTC/USDT:USDT', undefined, 'linear' ],
        [ 'BTC/USDT', { 'test': false }, 'spot' ], [ 'BTC/USDT', undefined, 'spot' ],
    ];
    for (const [ symbol, params, endpoint ] of routed) {
        await exchange.createOrder (symbol, 'limit', 'buy', 1, 100, params);
        assert.deepStrictEqual (calls.splice (0), [ 'build', endpoint ]);
    }
}

export default testBingxTestOrder;
