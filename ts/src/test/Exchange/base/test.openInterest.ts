import { Exchange } from "../../../../ccxt.js";
import testSharedMethods from './test.sharedMethods.js';

function testOpenInterest (exchange: Exchange, skippedProperties: object, method: string, entry: object) {
    const n = exchange.parseNumber ('3544581864.598');
    const format = { 'symbol': 'BTC/USDT', 'openInterestAmount': n, 'openInterestValue': n, 'timestamp': 1649373600000, 'datetime': '2022-04-07T23:20:00.000Z', 'info': {} };
    testSharedMethods.assertStructure (exchange, skippedProperties, method, entry, format, [ 'symbol', 'timestamp', 'openInterestAmount', 'openInterestValue', 'datetime' ]);
    testSharedMethods.assertSymbol (exchange, skippedProperties, method, entry, 'symbol');
    testSharedMethods.assertTimestampAndDatetime (exchange, skippedProperties, method, entry);
    testSharedMethods.assertGreater (exchange, skippedProperties, method, entry, 'openInterestAmount', '0');
    testSharedMethods.assertGreater (exchange, skippedProperties, method, entry, 'openInterestValue', '0');
}

export default testOpenInterest;
