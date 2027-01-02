import assert from 'assert';
import ccxt from '../../../ccxt.js';

function testBase64ToBinary () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    // @SKIP_START_GO
    const cases = [
        'aGVsbG8=', 'aGVsbG8gd29ybGQ=', 'dGVzdA==', '', 'YQ==', 'YWI=', 'YWJj',
        'eyJrZXkiOiJ2YWx1ZSJ9', 'MTIzNDU2', 'aGVsbG8rd29ybGQvdGVzdA==',
    ];
    for (let i = 0; i < cases.length; i++) {
        assert (exchange.binaryToBase64 (exchange.base64ToBinary (cases[i])) === cases[i]);
    }
    // @SKIP_END_GO
    assert (exchange.safeString (undefined, 'key') === undefined, 'GO_WORKAROUND');
}

export default testBase64ToBinary;
