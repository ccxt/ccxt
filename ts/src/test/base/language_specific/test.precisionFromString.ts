import assert from 'assert';
import ccxt from '../../../../ccxt.js';

export default function testPrecisionFromStringZero () {
    const exchange = new ccxt.Exchange ();
    for (const input of [ '1e0', '-1e0', '1E+00', '1e-0' ]) {
        assert (Object.is (exchange.precisionFromString (input), 0), input);
    }
}
