
import assert from 'assert';
import { ROUND, TRUNCATE, ROUND_UP, ROUND_DOWN, DECIMAL_PLACES, SIGNIFICANT_DIGITS, TICK_SIZE, NO_PADDING, PAD_WITH_ZERO } from '../../base/functions/number.js';
import ccxt from '../../../ccxt.js';

function testConstants () {
    const exchange = new ccxt.Exchange ({
        'id': 'sampleexchange',
    });
    // assert all
    assert (exchange.parseToInt (ROUND) === exchange.parseToInt ('1'), 'ROUND should be 1, current value is ' + exchange.numberToString (ROUND));
    assert (exchange.parseToInt (TRUNCATE) === exchange.parseToInt ('0'), 'TRUNCATE should be 0, current value is ' + exchange.numberToString (TRUNCATE));
    assert (exchange.parseToInt (ROUND_UP) === exchange.parseToInt ('2'), 'ROUND_UP should be 2, current value is ' + exchange.numberToString (ROUND_UP));
    assert (exchange.parseToInt (ROUND_DOWN) === exchange.parseToInt ('3'), 'ROUND_DOWN should be 3, current value is ' + exchange.numberToString (ROUND_DOWN));
    assert (exchange.parseToInt (DECIMAL_PLACES) === exchange.parseToInt ('2'), 'DECIMAL_PLACES should be 2, current value is ' + exchange.numberToString (DECIMAL_PLACES));
    assert (exchange.parseToInt (SIGNIFICANT_DIGITS) === exchange.parseToInt ('3'), 'SIGNIFICANT_DIGITS should be 3, current value is ' + exchange.numberToString (SIGNIFICANT_DIGITS));
    assert (exchange.parseToInt (TICK_SIZE) === exchange.parseToInt ('4'), 'TICK_SIZE should be 4, current value is ' + exchange.numberToString (TICK_SIZE));
    assert (exchange.parseToInt (NO_PADDING) === exchange.parseToInt ('5'), 'NO_PADDING should be 5, current value is ' + exchange.numberToString (NO_PADDING));
    assert (exchange.parseToInt (PAD_WITH_ZERO) === exchange.parseToInt ('6'), 'PAD_WITH_ZERO should be 6, current value is ' + exchange.numberToString (PAD_WITH_ZERO));
}

export default testConstants;
