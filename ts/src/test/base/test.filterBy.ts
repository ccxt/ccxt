// AUTO_TRANSPILE_ENABLED
import ccxt from '../../../ccxt.js';
import testSharedMethods from '../Exchange/base/test.sharedMethods.js';

function testFilterBy () {

    const exchange = new ccxt.Exchange ({
        'id': 'sampleexchange',
    });

    const sampleArray = [
        { 'foo': 'a' },
        { 'foo': undefined },
        { 'foo': 'b' },
        // { }, todo : bugs in py
        { 'foo': 'a', 'bar': 'b' },
        { 'foo': 'c' },
        { 'foo': 'd' },
        { 'foo': 'b' },
        { 'foo': 'c' },
        { 'foo': 'c' },
    ];

    const currentValue = exchange.filterBy (sampleArray, 'foo', 'a');
    const storedValue = [
        { 'foo': 'a' },
        { 'foo': 'a', 'bar': 'b' },
    ];
    testSharedMethods.assertDeepEqual (exchange, undefined, 'testFilterBy', currentValue, storedValue);
    // Keep source order and duplicate rows when filtering a large symbol list.
    const symbols = [ 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P' ];
    const rows = [];
    const expected = [];
    const first = { 'symbol': 'P' };
    const second = { 'symbol': 'A' };
    for (let i = 0; i < 32; i++) {
        rows.push (first);
        rows.push ({ 'symbol': 'Q' });
        rows.push (second);
        expected.push (first);
        expected.push (second);
    }
    const selected = exchange.filterByArray (rows, 'symbol', symbols, false);
    testSharedMethods.assertDeepEqual (exchange, undefined, 'testFilterByArray', selected, expected);
    // A limit of 0 must return no entries on every path, not the whole array.
    const ascending = [
        { 'timestamp': 1 },
        { 'timestamp': 2 },
        { 'timestamp': 3 },
    ];
    const descending = [
        { 'timestamp': 3 },
        { 'timestamp': 2 },
        { 'timestamp': 1 },
    ];
    testSharedMethods.assertDeepEqual (exchange, undefined, 'testFilterByLimitZeroAscending', exchange.filterByLimit (ascending, 0), []);
    testSharedMethods.assertDeepEqual (exchange, undefined, 'testFilterByLimitZeroDescending', exchange.filterByLimit (descending, 0), []);
    testSharedMethods.assertDeepEqual (exchange, undefined, 'testFilterByLimitZeroFromStartAscending', exchange.filterByLimit (ascending, 0, 'timestamp', true), []);
    testSharedMethods.assertDeepEqual (exchange, undefined, 'testFilterByLimitZeroFromStartDescending', exchange.filterByLimit (descending, 0, 'timestamp', true), []);
    testSharedMethods.assertDeepEqual (exchange, undefined, 'testFilterBySinceLimitZeroTail', exchange.filterBySinceLimit (ascending, undefined, 0, 'timestamp', true), []);
    testSharedMethods.assertDeepEqual (exchange, undefined, 'testFilterBySinceLimitZero', exchange.filterBySinceLimit (ascending, undefined, 0), []);
    testSharedMethods.assertDeepEqual (exchange, undefined, 'testFilterByValueSinceLimitZeroTail', exchange.filterByValueSinceLimit (ascending, 'symbol', undefined, undefined, 0, 'timestamp', true), []);
    testSharedMethods.assertDeepEqual (exchange, undefined, 'testFilterByValueSinceLimitZero', exchange.filterByValueSinceLimit (ascending, 'symbol', undefined, undefined, 0), []);
    // A positive or undefined limit keeps its existing behaviour.
    testSharedMethods.assertDeepEqual (exchange, undefined, 'testFilterByLimitTwo', exchange.filterByLimit (ascending, 2), [ { 'timestamp': 2 }, { 'timestamp': 3 } ]);
    testSharedMethods.assertDeepEqual (exchange, undefined, 'testFilterByLimitUndefined', exchange.filterByLimit (ascending, undefined), ascending);
}

export default testFilterBy;
