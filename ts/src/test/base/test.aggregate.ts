import assert from 'assert';
import ccxt from '../../../ccxt.js';
import testSharedMethods from '../Exchange/base/test.sharedMethods.js';

function testAggregate () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    assert (exchange.milliseconds () > 0, 'go transpiler workaround');
    // @SKIP_START_GO
    const bids = [ [ 789.1, 111.05 ], [ 789.100, 111.05 ], [ 123.3, 456.2 ], [ 784.20, 111.05 ], [ 789.10, 111.05 ] ];
    testSharedMethods.assertDeepEqual (exchange, undefined, 'aggregate', exchange.aggregate (exchange.sortBy (bids, 0)), [ [ 123.3, 456.2 ], [ 784.20, 111.05 ], [ 789.1, 333.15 ] ]);
    const asks = [ [ 123.2, 456.2 ], [ 784.20, 222.44 ], [ 789.10, 111.01 ] ];
    testSharedMethods.assertDeepEqual (exchange, undefined, 'aggregate', exchange.aggregate (exchange.sortBy (asks, 0)), [ [ 123.2, 456.2 ], [ 784.20, 222.44 ], [ 789.10, 111.01 ] ]);
    const cases: any[] = [
        [ [], [] ],
        [ [ [ 100.2, 1.01 ], [ 101.5, 2.01 ], [ 100.2, 0.5 ] ], [ [ 100.2, 1.51 ], [ 101.5, 2.01 ] ] ],
        [ [ [ 100.2, 1.01, 'extra' ], [ 101.5, 2.01, 'data', 'more' ] ], [ [ 100.2, 1.01 ], [ 101.5, 2.01 ] ] ],
        [ [ [ 100.2, 1.01 ], [ 101.5, 0 ], [ 102.4, 2.01 ] ], [ [ 100.2, 1.01 ], [ 102.4, 2.01 ] ] ],
        [ [ [ 100.2, 1.01 ] ], [ [ 100.2, 1.01 ] ] ],
        [ [ [ 100.2, 0.12 ], [ 100.2, 0.2 ], [ 100.2, 0.3 ], [ 100.2, 0.4 ] ], [ [ 100.2, 1.02 ] ] ],
        [ [ [ 100.2, 0 ], [ 101.5, 0 ], [ 102.4, 0 ] ], [] ],
        [ [ [ 100.5, 1.04 ], [ 100.5, 2.04 ], [ 101.5, 1.05 ] ], [ [ 100.5, 3.08 ], [ 101.5, 1.05 ] ] ],
        [ [ [ 100.2, 1.04 ], [ 100.2, 0 ], [ 100.2, 2.04 ] ], [ [ 100.2, 3.08 ] ] ],
    ];
    for (let i = 0; i < cases.length; i++) {
        testSharedMethods.assertDeepEqual (exchange, undefined, 'testAggregate', exchange.aggregate (cases[i][0]), cases[i][1]);
    }
    // @SKIP_END_GO
    exchange.uuid (); // placeholder for astt
}

export default testAggregate;
