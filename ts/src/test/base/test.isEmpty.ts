import assert from 'assert';
import ccxt from '../../../ccxt.js';

function testIsEmpty () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    assert (exchange.isEmpty (undefined) && exchange.isEmpty (null) && exchange.isEmpty ({}) && exchange.isEmpty ([]));
    assert (!exchange.isEmpty ({ 'foo': 1 }) && !exchange.isEmpty ([ 1, 2 ]));
    // @ts-expect-error
    assert (!exchange.isEmpty ('') && !exchange.isEmpty (0) && !exchange.isEmpty (false) && !exchange.isEmpty ('non-empty string'));
}

export default testIsEmpty;
