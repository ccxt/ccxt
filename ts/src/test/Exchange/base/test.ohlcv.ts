import assert from 'assert';
import { Exchange } from "../../../../ccxt.js";
import testSharedMethods from './test.sharedMethods.js';

function testOHLCV (exchange: Exchange, skippedProperties: object, method: string, entry: number[], symbol: string, now: number) {
    const n = exchange.parseNumber ('0.123');
    const format = [ 1638230400000, n, n, n, n, n ];
    testSharedMethods.assertStructure (exchange, skippedProperties, method, entry, format, [ 0, 1, 2, 3, 4, 5 ]);
    testSharedMethods.assertTimestampAndDatetime (exchange, skippedProperties, method, entry, now, 0);
    const logText = testSharedMethods.logTemplate (exchange, method, entry);
    assert (entry.length >= 6, 'ohlcv array length should be >= 6;' + logText);
    if (!('roundTimestamp' in skippedProperties)) {
        testSharedMethods.assertRoundMinuteTimestamp (exchange, skippedProperties, method, entry, 0);
    }
    const high = exchange.safeString (entry, 2);
    const low = exchange.safeString (entry, 3);
    if ('compareOHLCV' in skippedProperties) {
        return;
    }
    testSharedMethods.assertLessOrEqual (exchange, skippedProperties, method, entry, '1', high);
    testSharedMethods.assertGreaterOrEqual (exchange, skippedProperties, method, entry, '1', low);
    testSharedMethods.assertLessOrEqual (exchange, skippedProperties, method, entry, '4', high);
    testSharedMethods.assertGreaterOrEqual (exchange, skippedProperties, method, entry, '4', low);
    assert ((symbol === undefined) || (typeof symbol === 'string'), 'symbol ' + symbol + ' is incorrect' + logText);
}

export default testOHLCV;
