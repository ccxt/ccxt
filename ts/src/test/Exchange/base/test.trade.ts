import { Exchange } from "../../../../ccxt.js";
import testSharedMethods from './test.sharedMethods.js';

function testTrade (exchange: Exchange, skippedProperties: object, method: string, entry: object, symbol: string, now: number, isPublicTrade: boolean) {
    if (exchange.safeBool (exchange.has, 'prediction', false)) {
        skippedProperties = exchange.extend ({ 'symbol': true, 'fees': true }, skippedProperties);
    }
    const n = exchange.parseNumber ('1.5');
    const format = {
        'info': {}, 'id': '12345-67890:09876/54321', 'timestamp': 1502962946216, 'datetime': '2017-08-17 12:42:48.000',
        'symbol': 'ETH/BTC', 'order': '12345-67890:09876/54321', 'side': 'buy', 'takerOrMaker': 'taker',
        'price': n, 'amount': n, 'cost': n, 'fees': [], 'fee': { 'cost': exchange.parseNumber ('0.001'), 'currency': 'USDT' },
    };
    testSharedMethods.assertStructure (exchange, skippedProperties, method, entry, format, [ 'fees', 'fee', 'symbol', 'order', 'id', 'takerOrMaker' ]);
    testSharedMethods.assertTimestampAndDatetime (exchange, skippedProperties, method, entry, now);
    testSharedMethods.assertSymbol (exchange, skippedProperties, method, entry, 'symbol', symbol);
    testSharedMethods.assertInArray (exchange, skippedProperties, method, entry, 'side', [ 'buy', 'sell' ]);
    if (isPublicTrade) {
        testSharedMethods.assertInArray (exchange, skippedProperties, method, entry, 'takerOrMaker', [ 'taker', undefined ]);
    } else {
        testSharedMethods.assertInArray (exchange, skippedProperties, method, entry, 'takerOrMaker', [ 'taker', 'maker', undefined ]);
    }
    testSharedMethods.assertFeeStructure (exchange, skippedProperties, method, entry, 'fee');
    if (!('fees' in skippedProperties)) {
        const fees = exchange.safeList (entry, 'fees');
        if (fees !== undefined) {
            for (let i = 0; i < fees.length; i++) {
                testSharedMethods.assertFeeStructure (exchange, skippedProperties, method, fees, i);
            }
        }
    }
}

export default testTrade;
