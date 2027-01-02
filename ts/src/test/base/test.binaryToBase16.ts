import assert from 'assert';
import ccxt from '../../../ccxt.js';

function testBinaryToBase16 () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    assert (exchange.parseNumber (undefined) === undefined, 'GO_WORKAROUND');
    // @SKIP_START_GO
    const cases: any[] = [ [ 'ff', 1 ], [ '0000', 2 ], [ '01020304', 4 ], [ '00', 1 ], [ '00000000499602d2', 8 ], [ 'deadbeef', 4 ], [ 'cafebabe', 4 ] ];
    for (let i = 0; i < cases.length; i++) {
        const bin = exchange.base16ToBinary (cases[i][0]);
        assert (exchange.binaryToBase16 (bin) === cases[i][0]);
        assert (exchange.binaryLength (bin) === cases[i][1]);
        assert (exchange.isBinaryMessage (bin));
    }
    // @SKIP_END_GO
}

export default testBinaryToBase16;
