import assert from 'assert';
import ccxt from '../../../ccxt.js';

function testBinaryConcat () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    assert (exchange.binaryToString (exchange.binaryConcat (exchange.stringToBinary ('hello'), exchange.stringToBinary (' world'))) === 'hello world');
    assert (exchange.binaryToString (exchange.binaryConcat (exchange.stringToBinary ('foo'), exchange.stringToBinary ('bar'), exchange.stringToBinary ('baz'))) === 'foobarbaz');
    assert (exchange.binaryToString (exchange.binaryConcat (exchange.base16ToBinary ('68656c6c6f'), exchange.stringToBinary (' world'))) === 'hello world');
}

export default testBinaryConcat;
