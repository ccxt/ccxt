// AUTO_TRANSPILE_ENABLED

import assert from 'assert';
import ccxt from '../../../ccxt.js';

function testStringToBase16 () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    assert (exchange.stringToBase16 ('hello') === '0x68656c6c6f');
    assert (exchange.stringToBase16 ('world 1!@#$%^&*()') === '0x776f726c64203121402324255e262a2829');
}

export default testStringToBase16;
