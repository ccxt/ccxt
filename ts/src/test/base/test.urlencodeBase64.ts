import assert from 'assert';
import ccxt from '../../../ccxt.js';

function testUrlencodeBase64 () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    const cases: any[] = [
        [ 'hello', 'aGVsbG8' ], [ 'hello world', 'aGVsbG8gd29ybGQ' ], [ 'test', 'dGVzdA' ], [ '', '' ],
        [ 'a', 'YQ' ], [ 'ab', 'YWI' ], [ 'abc', 'YWJj' ], [ 'abcd', 'YWJjZA' ],
        [ '{"user":"test"}', 'eyJ1c2VyIjoidGVzdCJ9' ], [ 'subjects?_d', 'c3ViamVjdHM_X2Q' ],
        [ 'The quick brown fox', 'VGhlIHF1aWNrIGJyb3duIGZveA' ], [ '123456789', 'MTIzNDU2Nzg5' ],
    ];
    for (let i = 0; i < cases.length; i++) {
        assert (exchange.urlencodeBase64 (cases[i][0]) === cases[i][1]);
    }
    assert (exchange.urlencodeBase64 (exchange.base16ToBinary ('191919191919')) === 'GRkZGRkZ');
}

export default testUrlencodeBase64;
