import ccxt from '../../../ccxt.js';
import testSharedMethods from '../Exchange/base/test.sharedMethods.js';

function testSort () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    const cases: any[] = [
        [ [], [] ], [ [ 'a' ], [ 'a' ] ], [ [ 'a', 'b', 'c' ], [ 'a', 'b', 'c' ] ],
        [ [ 'b', 'a', 'b', 'c' ], [ 'a', 'b', 'b', 'c' ] ], [ [ 'b', 'a', 'c', 'd' ], [ 'a', 'b', 'c', 'd' ] ],
    ];
    for (let i = 0; i < cases.length; i++) {
        testSharedMethods.assertDeepEqual (exchange, undefined, 'sort', exchange.sort (cases[i][0]), cases[i][1]);
    }
    const original = [ 'b', 'a', 'c' ];
    exchange.sort (original);
    testSharedMethods.assertDeepEqual (exchange, undefined, 'sort', original, [ 'b', 'a', 'c' ]);
}

export default testSort;
