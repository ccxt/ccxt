import assert from 'assert';
import { ROUND, TRUNCATE, ROUND_UP, ROUND_DOWN, DECIMAL_PLACES, SIGNIFICANT_DIGITS, TICK_SIZE, NO_PADDING, PAD_WITH_ZERO } from '../../base/functions/number.js';
import ccxt from '../../../ccxt.js';

function testConstants () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    assert (exchange.parseToInt (ROUND) === 1 && exchange.parseToInt (TRUNCATE) === 0 && exchange.parseToInt (ROUND_UP) === 2 && exchange.parseToInt (ROUND_DOWN) === 3);
    assert (exchange.parseToInt (DECIMAL_PLACES) === 2 && exchange.parseToInt (SIGNIFICANT_DIGITS) === 3 && exchange.parseToInt (TICK_SIZE) === 4);
    assert (exchange.parseToInt (NO_PADDING) === 5 && exchange.parseToInt (PAD_WITH_ZERO) === 6);
}

export default testConstants;
