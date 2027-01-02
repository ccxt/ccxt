import assert from 'assert';
import ccxt from '../../../ccxt.js';

function testToArray () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    const result1 = exchange.toArray ({ 'a': 1, 'b': 3, 'c': 2 });
    const result2 = exchange.toArray ({ 'a': 'x', 'b': 2 });
    assert (result1.length === 3);
    assert (result2.length === 2);
    assert (exchange.inArray (1, result1) && exchange.inArray (3, result1) && exchange.inArray (2, result1));
    assert (exchange.inArray ('x', result2) && exchange.inArray (2, result2));
}

export default testToArray;
