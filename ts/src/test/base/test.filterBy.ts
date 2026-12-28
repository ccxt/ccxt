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
    // Note: a limit of 0 returns no entries from filterByLimit,
    // filterBySinceLimit and filterByValueSinceLimit (guarded in
    // Exchange.ts), but there is deliberately no assert for it here:
    // a base test cannot call those helpers with a limit yet, because
    // the Go and Rust test emitters do not fill in defaults, *int64
    // pointers or the Rust optional-args slice for direct calls, so
    // the emitted test does not compile in those two languages.
    // Re-add the asserts once the emitters support the call shape.
}

export default testFilterBy;
