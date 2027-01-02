import assert from 'assert';
import ccxt from '../../../ccxt.js';

function testNumberToBE () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    // @SKIP_START_GO
    const cases: any[] = [
        [ 1234567890, 8, '00000000499602d2' ], [ 0, 1, '00' ], [ 1, 1, '01' ],
        [ 255, 1, 'ff' ], [ 256, 2, '0100' ], [ 1, 4, '00000001' ],
        [ 0, 8, '0000000000000000' ], [ 4294967295, 4, 'ffffffff' ], [ 16909060, 4, '01020304' ],
    ];
    for (let i = 0; i < cases.length; i++) {
        const res = exchange.numberToBE (cases[i][0], cases[i][1]);
        assert (exchange.isBinaryMessage (res));
        assert (exchange.binaryLength (res) === cases[i][1]);
        assert (exchange.binaryToBase64 (res) === exchange.binaryToBase64 (exchange.base16ToBinary (cases[i][2])));
    }
    // @SKIP_END_GO
    exchange.describe (); // avoid unused var
}

export default testNumberToBE;
