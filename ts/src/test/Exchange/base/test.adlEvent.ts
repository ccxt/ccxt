import assert from 'assert';
import testSharedMethods from './test.sharedMethods.js';

function testAdlEvent (exchange: any, skippedProperties: any, method: string, entry: object, symbol: string) {
    const format = {
        'info': {},
        'id': '12345',
        'type': 'execution',
        'symbol': 'BTC/USDT:USDT',
        'timestamp': 1502962946216,
        'datetime': '2017-09-01T00:00:00',
        'side': 'sell',
        'price': exchange.parseNumber ('12345'),
        'amount': exchange.parseNumber ('0.001'),
        'rating': 'warning',
    };
    const emptyAllowedFor = [ 'id', 'timestamp', 'datetime', 'side', 'price', 'amount', 'rating' ];
    testSharedMethods.assertStructure (exchange, skippedProperties, method, entry, format, emptyAllowedFor);
    testSharedMethods.assertTimestampAndDatetime (exchange, skippedProperties, method, entry);
    testSharedMethods.assertSymbol (exchange, skippedProperties, method, entry, 'symbol', symbol);
    const eventType = exchange.safeString (entry, 'type');
    assert ((eventType === 'warning') || (eventType === 'execution') || (eventType === 'telemetry'), exchange.id + ' invalid ADL event type');
    const side = exchange.safeString (entry, 'side');
    assert ((side === undefined) || (side === 'buy') || (side === 'sell'), exchange.id + ' invalid ADL execution side');
    if ((eventType === 'warning') || (eventType === 'telemetry')) {
        assert (exchange.safeNumber (entry, 'price') === undefined, exchange.id + ' ADL risk information must not contain an execution price');
        assert (exchange.safeNumber (entry, 'amount') === undefined, exchange.id + ' ADL risk information must not contain an executed amount');
    }
    testSharedMethods.assertGreater (exchange, skippedProperties, method, entry, 'price', '0');
    testSharedMethods.assertGreaterOrEqual (exchange, skippedProperties, method, entry, 'amount', '0');
}

export default testAdlEvent;
