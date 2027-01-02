// AUTO_TRANSPILE_ENABLED
import ccxt from '../../../ccxt.js';
import testSharedMethods from '../Exchange/base/test.sharedMethods.js';

function testFilterBy () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    const sampleArray = [
        { 'foo': 'a' }, { 'foo': undefined }, { 'foo': 'b' }, { 'foo': 'a', 'bar': 'b' },
        { 'foo': 'c' }, { 'foo': 'd' }, { 'foo': 'b' }, { 'foo': 'c' }, { 'foo': 'c' },
    ];
    testSharedMethods.assertDeepEqual (exchange, undefined, 'testFilterBy', exchange.filterBy (sampleArray, 'foo', 'a'), [ { 'foo': 'a' }, { 'foo': 'a', 'bar': 'b' } ]);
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
    testSharedMethods.assertDeepEqual (exchange, undefined, 'testFilterByArray', exchange.filterByArray (rows, 'symbol', symbols, false), expected);
}

export default testFilterBy;
