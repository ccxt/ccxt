// AUTO_TRANSPILE_ENABLED

import ccxt from '../../../ccxt.js';
import testSharedMethods from '../Exchange/base/test.sharedMethods.js';

function testKeysort () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    // temporarily disable, as this test doesn't make sense in lib (bcz of GO)
    if (exchange.milliseconds () > 0) {
        return;
    }
    const cases: any[] = [
        [ { 'c': 3, 'a': 1, 'b': 2 }, { 'a': 1, 'b': 2, 'c': 3 } ],
        [ { 'alpha': 'first', 'beta': 'second', 'gamma': 'third' }, { 'alpha': 'first', 'beta': 'second', 'gamma': 'third' } ],
        [ { 'z': 'last', 'n': 'middle', 'a': 'first' }, { 'a': 'first', 'n': 'middle', 'z': 'last' } ],
        [ {}, {} ],
        [ { 'only': 'one' }, { 'only': 'one' } ],
        [ { '10': 'ten', '2': 'two', '1': 'one' }, { '1': 'one', '10': 'ten', '2': 'two' } ],
        [ { 'Banana': 1, 'apple': 2, 'Cherry': 3 }, { 'Banana': 1, 'Cherry': 3, 'apple': 2 } ],
    ];
    for (let i = 0; i < cases.length; i++) {
        testSharedMethods.assertDeepEqual (exchange, undefined, 'testKeysort', Object.keys (exchange.keysort (cases[i][0])), Object.keys (cases[i][1]));
    }
}

export default testKeysort;
