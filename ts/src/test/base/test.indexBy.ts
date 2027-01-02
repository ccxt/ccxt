import ccxt from '../../../ccxt.js';
import testSharedMethods from '../Exchange/base/test.sharedMethods.js';

function testIndexBy () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    const cases: any[] = [
        [ [ { 'id': 'a', 'val': 1 }, { 'id': 'b', 'val': 2 }, { 'id': 'c', 'val': 3 } ], 'id', { 'a': { 'id': 'a', 'val': 1 }, 'b': { 'id': 'b', 'val': 2 }, 'c': { 'id': 'c', 'val': 3 } } ],
        [ [ { 'id': 'a', 'val': 1 }, { 'id': 'b', 'val': 3 } ], 'id', { 'a': { 'id': 'a', 'val': 1 }, 'b': { 'id': 'b', 'val': 3 } } ],
        [ [ { 'id': 'a', 'val': 1 }, { 'val': 2 }, { 'id': 'b', 'val': 3 } ], 'id', { 'a': { 'id': 'a', 'val': 1 }, 'b': { 'id': 'b', 'val': 3 } } ],
        [ [], 'id', {} ],
        [ [ { 'id': 'a', 'val': 1 }, { 'id': 'a', 'val': 2 }, { 'id': 'a', 'val': 3 } ], 'id', { 'a': { 'id': 'a', 'val': 3 } } ],
        [ [ { 'code': 1, 'name': 'one' }, { 'code': 2, 'name': 'two' }, { 'code': 3, 'name': 'three' } ], 'code', { '1': { 'code': 1, 'name': 'one' }, '2': { 'code': 2, 'name': 'two' }, '3': { 'code': 3, 'name': 'three' } } ],
        [ [ [ 'a', 1 ], [ 'b', 2 ], [ 'c', 3 ] ], 0, { 'a': [ 'a', 1 ], 'b': [ 'b', 2 ], 'c': [ 'c', 3 ] } ],
        [ [ { 'id': 'only', 'val': 42 } ], 'id', { 'only': { 'id': 'only', 'val': 42 } } ],
    ];
    for (let i = 0; i < cases.length; i++) {
        testSharedMethods.assertDeepEqual (exchange, undefined, 'testIndexBy', exchange.indexBy (cases[i][0], cases[i][1]), cases[i][2]);
    }
}

export default testIndexBy;
