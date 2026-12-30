import assert from 'assert';
import ccxt from '../../../../ccxt.js';

function testFilterByLimitZero () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    const rows = [
        { 'symbol': 'A', 'timestamp': 1 },
        { 'symbol': 'A', 'timestamp': 2 },
        { 'symbol': 'B', 'timestamp': 3 },
    ];
    // a limit of 0 returns no entries; JS-only because the Go and Rust
    // test emitters cannot compile direct calls to these helpers yet
    assert.deepStrictEqual (exchange.filterByLimit (rows, 0), []);
    assert.deepStrictEqual (exchange.filterByLimit (rows, 0, 'timestamp', true), []);
    assert.deepStrictEqual (exchange.filterBySinceLimit (rows, undefined, 0, 'timestamp', true), []);
    assert.deepStrictEqual (exchange.filterByValueSinceLimit (rows, 'symbol', 'A', undefined, 0, 'timestamp', true), []);
    // sanity: other limits still return entries
    assert.deepStrictEqual (exchange.filterByLimit (rows, 2), [ rows[1], rows[2] ]);
    assert.deepStrictEqual (exchange.filterByLimit (rows, undefined), rows);
}

export default testFilterByLimitZero;
