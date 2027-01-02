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
    // Note: the limit = 0 asserts for filterByLimit, filterBySinceLimit
    // and filterByValueSinceLimit live in the JS-only
    // language_specific/test.filterByLimitZero.ts, because the Go and
    // Rust test emitters cannot compile direct calls to those helpers.
}

export default testFilterBy;
