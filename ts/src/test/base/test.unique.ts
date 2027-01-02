import ccxt from '../../../ccxt.js';
import testSharedMethods from '../Exchange/base/test.sharedMethods.js';

function testUnique () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    testSharedMethods.assertDeepEqual (exchange, undefined, 'testUnique', exchange.unique ([]), []);
    testSharedMethods.assertDeepEqual (exchange, undefined, 'testUnique', exchange.sort (exchange.unique ([ 'a', 'a', 'b', 'c', 'a', 'c' ])), [ 'a', 'b', 'c' ]);
}

export default testUnique;
