import assert from 'assert';
import ccxt from '../../../ccxt.js';

function testJson () {
    const exchange = new ccxt.Exchange ({ 'id': 'regirock' });
    assert (exchange.json ({ 'k': 'v' }) === '{"k":"v"}');
    assert (exchange.json ([ 1, 2 ]) === '[1,2]');
}

export default testJson;
