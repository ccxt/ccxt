// AUTO_TRANSPILE_ENABLED

import assert from 'assert';
import ccxt from '../../../ccxt.js';

function testBase58ToBinary () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    // @SKIP_START_GO
    const cases = [ 'Cn8eVZg', 'StV1DL6CwTryKyV', '3yZe7d', '2g', '8Qq', 'ZiCa', '4SoiMiEYtTt5tPdi81Fik' ];
    for (let i = 0; i < cases.length; i++) {
        assert (exchange.binaryToBase58 (exchange.base58ToBinary (cases[i])) === cases[i]);
    }
    // @SKIP_END_GO
    assert (exchange.parseNumber (undefined) === undefined, 'GO skip trick');
}

export default testBase58ToBinary;
