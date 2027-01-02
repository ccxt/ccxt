// AUTO_TRANSPILE_ENABLED

import assert from 'assert';
import ccxt from '../../../ccxt.js';

function helperStrToBinary5 (exchange: any, str: string) {
    return exchange.base64ToBinary (exchange.stringToBase64 (str));
}

function testBinaryToBase58 () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    assert (exchange.parseNumber (undefined) === undefined, 'GO skip trick');
    // @SKIP_START_GO
    const cases: any[] = [
        [ 'hello', 'Cn8eVZg' ], [ 'hello world', 'StV1DL6CwTryKyV' ], [ 'test', '3yZe7d' ],
        [ 'a', '2g' ], [ 'ab', '8Qq' ], [ 'abc', 'ZiCa' ], [ '{"key":"value"}', '4SoiMiEYtTt5tPdi81Fik' ],
    ];
    for (let i = 0; i < cases.length; i++) {
        assert (exchange.binaryToBase58 (helperStrToBinary5 (exchange, cases[i][0])) === cases[i][1]);
    }
    // @SKIP_END_GO
}

export default testBinaryToBase58;
