// AUTO_TRANSPILE_ENABLED

import assert from 'assert';
import ccxt from '../../../ccxt.js';

function helperStrToBinary5 (exchange: any, str: string) {
    return exchange.base64ToBinary (exchange.stringToBase64 (str));
}

function testBinaryToBase58 () {

    const exchange = new ccxt.Exchange ({
        'id': 'sampleexchange',
    });

    assert (exchange.parseNumber (undefined) === undefined, 'GO skip trick');

    // @SKIP_START_GO
    // Test 1: Simple string
    const binary1 = helperStrToBinary5 (exchange, 'hello');
    assert (exchange.binaryToBase58 (binary1) === 'Cn8eVZg');

    // Test 2: String with space
    const binary2 = helperStrToBinary5 (exchange, 'hello world');
    assert (exchange.binaryToBase58 (binary2) === 'StV1DL6CwTryKyV');

    // Test 3: Short string
    const binary3 = helperStrToBinary5 (exchange, 'test');
    assert (exchange.binaryToBase58 (binary3) === '3yZe7d');

    // Test 4: Single byte
    const binary4 = helperStrToBinary5 (exchange, 'a');
    assert (exchange.binaryToBase58 (binary4) === '2g');

    // Test 5: Two bytes
    const binary5 = helperStrToBinary5 (exchange, 'ab');
    assert (exchange.binaryToBase58 (binary5) === '8Qq');

    // Test 6: Three bytes
    const binary6 = helperStrToBinary5 (exchange, 'abc');
    assert (exchange.binaryToBase58 (binary6) === 'ZiCa');

    // Test 7: JSON-like binary
    const binary7 = helperStrToBinary5 (exchange, '{"key":"value"}');
    assert (exchange.binaryToBase58 (binary7) === '4SoiMiEYtTt5tPdi81Fik');

    // Test 8: each leading zero byte is a leading '1'
    const binary8 = exchange.base16ToBinary ('000061');
    assert (exchange.binaryToBase58 (binary8) === '112g');

    // Test 9: only zero bytes
    const binary9 = exchange.base16ToBinary ('0000');
    assert (exchange.binaryToBase58 (binary9) === '11');
    // @SKIP_END_GO
}

export default testBinaryToBase58;
