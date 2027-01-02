import ccxt from '../../../ccxt.js';
import testSharedMethods from '../Exchange/base/test.sharedMethods.js';

function testSortBy1 () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    const arr = [ { 'x': 5 }, { 'x': 2 }, { 'x': 4 }, { 'x': 0 }, { 'x': 1 }, { 'x': 3 } ];
    testSharedMethods.assertDeepEqual (exchange, undefined, 'sortBy', exchange.sortBy (arr, 'x'), [ { 'x': 0 }, { 'x': 1 }, { 'x': 2 }, { 'x': 3 }, { 'x': 4 }, { 'x': 5 } ]);
    testSharedMethods.assertDeepEqual (exchange, undefined, 'sortBy', exchange.sortBy (arr, 'x', true), [ { 'x': 5 }, { 'x': 4 }, { 'x': 3 }, { 'x': 2 }, { 'x': 1 }, { 'x': 0 } ]);
    testSharedMethods.assertDeepEqual (exchange, undefined, 'sortBy', exchange.sortBy ([], 'x'), []);
    // numeric sort across digit-count boundary (1..10, not lexicographic)
    const arrTwoDigits = [ { 'x': 10 }, { 'x': 1 }, { 'x': 3 }, { 'x': 7 }, { 'x': 2 }, { 'x': 9 }, { 'x': 5 }, { 'x': 8 }, { 'x': 4 }, { 'x': 6 } ];
    testSharedMethods.assertDeepEqual (exchange, undefined, 'sortBy', exchange.sortBy (arrTwoDigits, 'x'), [ { 'x': 1 }, { 'x': 2 }, { 'x': 3 }, { 'x': 4 }, { 'x': 5 }, { 'x': 6 }, { 'x': 7 }, { 'x': 8 }, { 'x': 9 }, { 'x': 10 } ]);
    // immutability (ascending, descending, and numeric-keyed orderbook rows)
    const expectedOrig = [ { 'x': 5 }, { 'x': 2 }, { 'x': 4 }, { 'x': 0 }, { 'x': 1 }, { 'x': 3 } ];
    const original = [ { 'x': 5 }, { 'x': 2 }, { 'x': 4 }, { 'x': 0 }, { 'x': 1 }, { 'x': 3 } ];
    exchange.sortBy (original, 'x');
    testSharedMethods.assertDeepEqual (exchange, undefined, 'sortBy', original, expectedOrig);
    const originalDescending = [ { 'x': 5 }, { 'x': 2 }, { 'x': 4 }, { 'x': 0 }, { 'x': 1 }, { 'x': 3 } ];
    exchange.sortBy (originalDescending, 'x', true);
    testSharedMethods.assertDeepEqual (exchange, undefined, 'sortBy', originalDescending, expectedOrig);
    const originalRows = [ [ 3000.5, 1 ], [ 2900.5, 2 ], [ 2950.5, 3 ] ];
    const expectedRows = [ [ 3000.5, 1 ], [ 2900.5, 2 ], [ 2950.5, 3 ] ];
    exchange.sortBy (originalRows, 0);
    testSharedMethods.assertDeepEqual (exchange, undefined, 'sortBy', originalRows, expectedRows);
    exchange.sortBy (originalRows, 0, true);
    testSharedMethods.assertDeepEqual (exchange, undefined, 'sortBy', originalRows, expectedRows);
}

function testSortBy2 () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    const distinct = [ { 'x': 3, 'y': 1 }, { 'x': 1, 'y': 2 }, { 'x': 2, 'y': 3 }, { 'x': 0, 'y': 4 } ];
    testSharedMethods.assertDeepEqual (exchange, undefined, 'sortBy2', exchange.sortBy2 (distinct, 'x', 'y'), [ { 'x': 0, 'y': 4 }, { 'x': 1, 'y': 2 }, { 'x': 2, 'y': 3 }, { 'x': 3, 'y': 1 } ]);
    const distinct2 = [ { 'x': 3, 'y': 1 }, { 'x': 1, 'y': 2 }, { 'x': 2, 'y': 3 }, { 'x': 0, 'y': 4 } ];
    testSharedMethods.assertDeepEqual (exchange, undefined, 'sortBy2', exchange.sortBy2 (distinct2, 'x', 'y', true), [ { 'x': 3, 'y': 1 }, { 'x': 2, 'y': 3 }, { 'x': 1, 'y': 2 }, { 'x': 0, 'y': 4 } ]);
    const sameKey1 = [ { 'x': 1, 'y': 5 }, { 'x': 1, 'y': 2 }, { 'x': 1, 'y': 9 }, { 'x': 1, 'y': 1 } ];
    testSharedMethods.assertDeepEqual (exchange, undefined, 'sortBy2', exchange.sortBy2 (sameKey1, 'x', 'y'), [ { 'x': 1, 'y': 1 }, { 'x': 1, 'y': 2 }, { 'x': 1, 'y': 5 }, { 'x': 1, 'y': 9 } ]);
    const sameKey1Desc = [ { 'x': 1, 'y': 5 }, { 'x': 1, 'y': 2 }, { 'x': 1, 'y': 9 }, { 'x': 1, 'y': 1 } ];
    testSharedMethods.assertDeepEqual (exchange, undefined, 'sortBy2', exchange.sortBy2 (sameKey1Desc, 'x', 'y', true), [ { 'x': 1, 'y': 9 }, { 'x': 1, 'y': 5 }, { 'x': 1, 'y': 2 }, { 'x': 1, 'y': 1 } ]);
    const mixed = [ { 'x': 2, 'y': 3 }, { 'x': 1, 'y': 5 }, { 'x': 2, 'y': 1 }, { 'x': 1, 'y': 2 }, { 'x': 2, 'y': 2 } ];
    testSharedMethods.assertDeepEqual (exchange, undefined, 'sortBy2', exchange.sortBy2 (mixed, 'x', 'y'), [ { 'x': 1, 'y': 2 }, { 'x': 1, 'y': 5 }, { 'x': 2, 'y': 1 }, { 'x': 2, 'y': 2 }, { 'x': 2, 'y': 3 } ]);
    testSharedMethods.assertDeepEqual (exchange, undefined, 'sortBy2', exchange.sortBy2 ([], 'x', 'y'), []);
    const expectedOrig = [ { 'x': 3, 'y': 1 }, { 'x': 1, 'y': 2 }, { 'x': 2, 'y': 3 }, { 'x': 0, 'y': 4 } ];
    const original = [ { 'x': 3, 'y': 1 }, { 'x': 1, 'y': 2 }, { 'x': 2, 'y': 3 }, { 'x': 0, 'y': 4 } ];
    exchange.sortBy2 (original, 'x', 'y');
    testSharedMethods.assertDeepEqual (exchange, undefined, 'sortBy2', original, expectedOrig);
    const originalDescending = [ { 'x': 3, 'y': 1 }, { 'x': 1, 'y': 2 }, { 'x': 2, 'y': 3 }, { 'x': 0, 'y': 4 } ];
    exchange.sortBy2 (originalDescending, 'x', 'y', true);
    testSharedMethods.assertDeepEqual (exchange, undefined, 'sortBy2', originalDescending, expectedOrig);
}

function testSortBy () {
    testSortBy1 ();
    testSortBy2 ();
}

export default testSortBy;
