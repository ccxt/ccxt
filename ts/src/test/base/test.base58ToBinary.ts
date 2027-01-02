// AUTO_TRANSPILE_ENABLED

import assert from 'assert';
import ccxt from '../../../ccxt.js';

function testBase58ToBinary () {

    const exchange = new ccxt.Exchange ({
        'id': 'sampleexchange',
    });

    // todo: can be implemented stringToBinary in future

    // @SKIP_START_GO
    // Test 1: Simple base58
    const b58_1 = 'Cn8eVZg'; // hello
    const binary1 = exchange.base58ToBinary (b58_1);
    assert (exchange.binaryToBase58 (binary1) === b58_1);

    // Test 2: String with space in original
    const b58_2 = 'StV1DL6CwTryKyV'; // hello world
    const binary2 = exchange.base58ToBinary (b58_2);
    assert (exchange.binaryToBase58 (binary2) === b58_2);

    // Test 3: Short string
    const b58_3 = '3yZe7d'; // test
    const binary3 = exchange.base58ToBinary (b58_3);
    assert (exchange.binaryToBase58 (binary3) === b58_3);

    // Test 4: Single byte
    const b58_4 = '2g'; // a
    const binary4 = exchange.base58ToBinary (b58_4);
    assert (exchange.binaryToBase58 (binary4) === b58_4);

    // Test 5: Two bytes
    const b58_5 = '8Qq'; // ab
    const binary5 = exchange.base58ToBinary (b58_5);
    assert (exchange.binaryToBase58 (binary5) === b58_5);

    // Test 6: Three bytes
    const b58_6 = 'ZiCa'; // abc
    const binary6 = exchange.base58ToBinary (b58_6);
    assert (exchange.binaryToBase58 (binary6) === b58_6);

    // Test 7: JSON-like binary
    const b58_7 = '4SoiMiEYtTt5tPdi81Fik'; // {"key":"value"}
    const binary7 = exchange.base58ToBinary (b58_7);
    assert (exchange.binaryToBase58 (binary7) === b58_7);

    // Test 8: each leading '1' is a leading zero byte
    const binary8 = exchange.base58ToBinary ('112g');
    assert (exchange.binaryToBase16 (binary8) === '000061');

    // Test 9: only zero bytes
    const binary9 = exchange.base58ToBinary ('11');
    assert (exchange.binaryToBase16 (binary9) === '0000');
    // @SKIP_END_GO

    assert (exchange.parseNumber (undefined) === undefined, 'GO skip trick');
}

export default testBase58ToBinary;
