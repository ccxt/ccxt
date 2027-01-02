import assert from 'assert';
import ccxt from '../../../ccxt.js';

function testParsePrecision () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    assert (exchange.parsePrecision ('15') === '0.000000000000001' && exchange.parsePrecision ('1') === '0.1' && exchange.parsePrecision ('0') === '1' && exchange.parsePrecision ('-5') === '100000');
}

export default testParsePrecision;
