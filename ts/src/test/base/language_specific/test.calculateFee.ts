// @ts-nocheck
// todo: per https://github.com/ttodua/ccxt/blob/428f5b50da50b7401caa5ac452538fb0f6641af4/ts/src/test/base/test.calculateFee.ts

import assert, { strictEqual, deepEqual } from 'assert';
import ccxt, { Exchange, functions } from '../../../../ccxt.js';

const { index, aggregate, unCamelCase } = functions;

const equal = strictEqual;

function testCalculateFee () {
    const price  = 100.00;
    const amount = 10.00;
    const taker  = 0.0025;
    const maker  = 0.0010;
    const fees   = { taker, maker };
    const market = {
        'id':     'foobar',
        'symbol': 'FOO/BAR',
        'base':   'FOO',
        'quote':  'BAR',
        'taker':   taker,
        'maker':   maker,
        'spot': true,
        'precision': {
            'amount': 0.00000001,
            'price': 0.00000001,
        },
    };

    const exchange = new Exchange ({
        'id': 'mock',
        'markets': {
            'FOO/BAR': market,
        },
    });

    Object.keys (fees).forEach ((takerOrMaker) => {

        const result = exchange.calculateFee (market['symbol'], 'limit', 'sell', amount, price, takerOrMaker, {});

        deepEqual (result, {
            'type': takerOrMaker,
            'currency': 'BAR',
            'rate': fees[takerOrMaker],
            'cost': fees[takerOrMaker] * amount * price,
        });
    });

    // contract markets: amount is in contracts, so the fee is charged on
    // amount * contractSize valued in settle currency. JS-only for now:
    // the transpiled base tests cannot call calculateFee on a locally
    // constructed Exchange in every port (Java/Rust params handling)
    const contractExchange = new Exchange ({
        'id': 'sampleexchange',
        'markets': {
            'BTC/USDT:USDT': {
                'id': 'BTCUSDT',
                'symbol': 'BTC/USDT:USDT',
                'base': 'BTC',
                'quote': 'USDT',
                'settle': 'USDT',
                'spot': false,
                'swap': true,
                'contract': true,
                'linear': true,
                'inverse': false,
                'contractSize': 0.01,
                'taker': 0.0005,
                'maker': 0.0002,
                'feeSide': 'quote',
            },
            'BTC/USD:BTC': {
                'id': 'BTCUSD',
                'symbol': 'BTC/USD:BTC',
                'base': 'BTC',
                'quote': 'USD',
                'settle': 'BTC',
                'spot': false,
                'swap': true,
                'contract': true,
                'linear': false,
                'inverse': true,
                'contractSize': 100,
                'taker': 0.0005,
                'maker': 0.0001,
                'feeSide': 'base',
            },
        },
    });

    // linear swap: 10 * 0.01 * 100000 = 10000 USDT notional
    const linearFee = contractExchange.calculateFee ('BTC/USDT:USDT', 'limit', 'buy', 10, 100000, 'taker', {});
    equal (linearFee['currency'], 'USDT');
    equal (linearFee['cost'], 5);

    // inverse swap: 1 * 100 / 100000 = 0.001 BTC notional
    const inverseFee = contractExchange.calculateFee ('BTC/USD:BTC', 'limit', 'buy', 1, 100000, 'taker', {});
    equal (inverseFee['currency'], 'BTC');
    equal (inverseFee['cost'], 0.0000005);

    // a missing price must not silently return an undefined cost
    let caught = false;
    try {
        contractExchange.calculateFee ('BTC/USDT:USDT', 'market', 'buy', 10, 0, 'taker', {});
    } catch (error) {
        caught = true;
    }
    equal (caught, true);
}

export default testCalculateFee;
