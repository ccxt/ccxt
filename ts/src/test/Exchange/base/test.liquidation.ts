import assert from 'assert';
import testSharedMethods from './test.sharedMethods.js';
import Precise from '../../../base/Precise.js';

function testLiquidation (exchange: any, skippedProperties: any, method: string, entry: object, symbol: string) {
    const n = exchange.parseNumber ('1.234');
    const format = {
        'info': {}, 'symbol': 'ETH/BTC', 'contracts': n, 'contractSize': n, 'price': n, 'baseValue': n, 'quoteValue': n,
        'timestamp': 1502962946216, 'datetime': '2017-09-01T00:00:00',
    };
    testSharedMethods.assertStructure (exchange, skippedProperties, method, entry, format, [ 'timestamp', 'datetime', 'quoteValue', 'baseValue', 'previousClose', 'price', 'contractSize', 'contracts' ]);
    testSharedMethods.assertTimestampAndDatetime (exchange, skippedProperties, method, entry);
    const logText = testSharedMethods.logTemplate (exchange, method, entry);
    const gtZeroKeys = [ 'contracts', 'contractSize', 'price', 'baseValue', 'quoteValue' ];
    for (let i = 0; i < gtZeroKeys.length; i++) {
        testSharedMethods.assertGreater (exchange, skippedProperties, method, entry, gtZeroKeys[i], '0');
    }
    const contracts = exchange.safeString (entry, 'contracts');
    const contractSize = exchange.safeString (entry, 'contractSize');
    const price = exchange.safeString (entry, 'price');
    const baseValue = exchange.safeString (entry, 'baseValue');
    if ((contracts !== undefined) && (contracts !== '') && (contractSize !== undefined) && (contractSize !== '')) {
        assert (Precise.stringEq (baseValue, Precise.stringMul (contracts, contractSize)), 'baseValue == contracts * contractSize' + logText);
        if ((price !== undefined) && (price !== '')) {
            assert (Precise.stringEq (baseValue, Precise.stringMul (Precise.stringMul (contracts, contractSize), price)), 'quoteValue == contracts * contractSize * price' + logText);
        }
    }
    if (method === 'watchLiquidations' || method === 'fetchLiquidations') {
        testSharedMethods.assertSymbol (exchange, skippedProperties, method, entry, 'symbol', symbol);
    }
}

export default testLiquidation;
