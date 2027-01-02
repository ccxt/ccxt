import assert from 'assert';
import ccxt from '../../../ccxt.js';
import type { Dict } from '../../base/types.js';

function testMergeBalanceAccount () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    // extend keeps the reassigned local typed as a dictionary across ports
    let result: Dict = {};
    result = exchange.extend (exchange.mergeBalanceAccount (result, 'BTC', { 'free': '1', 'used': '0.5', 'debt': '0.1' }));
    assert (exchange.safeString (result['BTC'], 'free') === '1');
    result = exchange.extend (exchange.mergeBalanceAccount (result, 'BTC', { 'free': '2', 'used': '0.25', 'total': '2.25' }));
    assert (exchange.safeString (result['BTC'], 'free') === '3' && exchange.safeString (result['BTC'], 'used') === '0.75');
    assert (exchange.safeString (result['BTC'], 'total') === '2.25' && exchange.safeString (result['BTC'], 'debt') === '0.1');
    result = exchange.extend (exchange.mergeBalanceAccount (result, 'USDT', { 'free': '5' }));
    assert (exchange.safeString (result['USDT'], 'free') === '5' && exchange.safeString (result['USDT'], 'used') === undefined);
    const keys = Object.keys (result);
    assert (keys.length === 2);
    const balance = exchange.safeBalance (result);
    assert (exchange.safeNumber (balance['BTC'], 'free') === exchange.parseNumber ('3'));
    assert (exchange.safeNumber (balance['free'], 'USDT') === exchange.parseNumber ('5'));
    assert (exchange.safeNumber (balance['debt'], 'BTC') === exchange.parseNumber ('0.1'));
}

export default testMergeBalanceAccount;
