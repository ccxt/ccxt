import assert from 'assert';
import ccxt from '../../../../ccxt.js';
import { ROUND, TRUNCATE, DECIMAL_PLACES } from '../../../base/functions/number.js';

function testDecimalToPrecisionScientific () {
    const exchange = new ccxt.Exchange ();
    // scientific-notation strings, as produced by (1e-8).toString() in JS;
    // JS-only for now, the other ports' numberToString does not expand these yet
    assert (exchange.decimalToPrecision ('1e-8', ROUND, 8, DECIMAL_PLACES) === '0.00000001');
    assert (exchange.decimalToPrecision ('7.8E-7', ROUND, 8, DECIMAL_PLACES) === '0.00000078');
    assert (exchange.decimalToPrecision ('-2.5e-7', TRUNCATE, 8, DECIMAL_PLACES) === '-0.00000025');
    assert (exchange.decimalToPrecision ('1.5e3', ROUND, 2, DECIMAL_PLACES) === '1500');
    // leading zeros from the expansion are stripped, keeping a single 0
    assert (exchange.decimalToPrecision ('0.5e1', ROUND, 2, DECIMAL_PLACES) === '5');
    assert (exchange.decimalToPrecision ('0e5', ROUND, 2, DECIMAL_PLACES) === '0');
    assert (exchange.decimalToPrecision ('-0e-3', ROUND, 2, DECIMAL_PLACES) === '0');
}

export default testDecimalToPrecisionScientific;
