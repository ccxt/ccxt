import ccxt from '../../../ccxt.js';
import testSharedMethods from '../Exchange/base/test.sharedMethods.js';

function testArraySlice () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    const arr = [ 'a', 'b', 'c', 'd', 'e', 'f' ];
    const cases: any[] = [ [ 0, 2, [ 'a', 'b' ] ], [ 2, 4, [ 'c', 'd' ] ], [ 3, 6, [ 'd', 'e', 'f' ] ], [ 0, 0, [] ], [ 3, 3, [] ] ];
    for (let i = 0; i < cases.length; i++) {
        testSharedMethods.assertDeepEqual (exchange, undefined, 'testArraySlice', exchange.arraySlice (arr, cases[i][0], cases[i][1]), cases[i][2]);
    }
    testSharedMethods.assertDeepEqual (exchange, undefined, 'testArraySlice', exchange.arraySlice (arr, 2), [ 'c', 'd', 'e', 'f' ]);
    testSharedMethods.assertDeepEqual (exchange, undefined, 'testArraySlice', exchange.arraySlice (arr, -2), [ 'e', 'f' ]);
}

export default testArraySlice;
