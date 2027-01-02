// AUTO_TRANSPILE_ENABLED

import assert from 'assert';
import ccxt from '../../../ccxt.js';

function testModPow () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    const modulus = '0x7fffffffffffffffffffffffffffffff';
    const cases: any[] = [
        [ '4', '13', '497', '1bd' ],
        [ '2', '100', modulus, '10000000000000000000000000' ],
        [ '0xffffffffffffffffffff', '3', modulus, '200000002fffffffffff9ffffffff' ],
    ];
    for (let i = 0; i < cases.length; i++) {
        const res = exchange.modPow (exchange.convertToBigInt (cases[i][0]), exchange.convertToBigInt (cases[i][1]), exchange.convertToBigInt (cases[i][2]));
        const hexRaw: string = exchange.intToBase16 (res);
        const hex = hexRaw.toLowerCase ();
        assert (hex === cases[i][3], 'modPow failed, expected: ' + cases[i][3] + ', got: ' + hex);
    }
}

export default testModPow;
