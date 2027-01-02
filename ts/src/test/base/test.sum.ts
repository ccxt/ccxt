import ccxt from '../../../ccxt.js';
import testSharedMethods from '../Exchange/base/test.sharedMethods.js';

function testSum () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    testSharedMethods.assertDeepEqual (exchange, undefined, 'testSum', exchange.sum (2), 2);
    testSharedMethods.assertDeepEqual (exchange, undefined, 'testSum', exchange.sum (2, 30, 400), 432);
}

export default testSum;
