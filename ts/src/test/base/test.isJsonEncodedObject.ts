import assert from 'assert';
import ccxt from '../../../ccxt.js';

function testIsJsonEncodedObject () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    const valid = [ '{"key":"value"}', '{}', '[]', '{x', '[x', '{', '[' ];
    for (let i = 0; i < valid.length; i++) {
        assert (exchange.isJsonEncodedObject (valid[i]));
    }
    const invalid = [ 'x', '', '}', ']', 'null', 'undefined' ];
    for (let i = 0; i < invalid.length; i++) {
        assert (!exchange.isJsonEncodedObject (invalid[i]));
    }
}

export default testIsJsonEncodedObject;
