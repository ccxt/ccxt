import assert from 'assert';
import ccxt from '../../../ccxt.js';

function testIsDictionary () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    assert (exchange.isDictionary ({ 'a': 1 }) && exchange.isDictionary ({}));
    // empty [] omitted intentionally (indistinguishable from {} in PHP)
    const nonDicts: any[] = [ [ 1, 2, 3 ], null, undefined, 'str', 5, true ];
    for (let i = 0; i < nonDicts.length; i++) {
        assert (!exchange.isDictionary (nonDicts[i]));
    }
}

export default testIsDictionary;
