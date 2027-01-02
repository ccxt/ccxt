import assert from 'assert';
import ccxt from '../../../ccxt.js';

function testIncrementingNonce () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    const seed = 9999999999999;
    exchange.options['lastNonce'] = seed;
    const first = exchange.incrementingNonce ();
    const second = exchange.incrementingNonce ();
    assert (first > seed && second === first + 1 && second > first);
}

export default testIncrementingNonce;
