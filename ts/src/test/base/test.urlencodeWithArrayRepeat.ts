import assert from 'assert';
import ccxt from '../../../ccxt.js';

function testUrlencodeWithArrayRepeat () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    const result = exchange.urlencodeWithArrayRepeat ({ 'a': 1, 'product_ids': [ 'AA', 'BB' ] });
    assert (result === 'a=1&product_ids=AA&product_ids=BB' || result === 'product_ids=AA&product_ids=BB&a=1', 'urlencodeWithArrayRepeat: ' + result);
}

export default testUrlencodeWithArrayRepeat;
