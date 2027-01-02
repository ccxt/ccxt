import assert from 'assert';
import ccxt from '../../../ccxt.js';

function testUrlencode () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    const expected1 = 'a=1&c=%2B%26';
    const expected2 = 'c=%2B%26&a=1';
    const encoded = exchange.urlencode ({ 'a': 1, 'c': '+&' });
    assert (encoded === expected1 || encoded === expected2, 'testUrlencode: expected ' + expected1 + ' or ' + expected2 + ' but got ' + encoded);
}

export default testUrlencode;
