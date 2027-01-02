// AUTO_TRANSPILE_ENABLED

import assert from 'assert';
import Precise from '../../base/Precise.js';
import ccxt from '../../../ccxt.js';
import type { Dict } from '../../base/types.js';

function testSafeTicker () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    const commonExpected: Dict = { 'open': '5.0', 'close': '6.0', 'last': '6.0', 'change': '1.0', 'percentage': '20.0', 'average': '5.5' };
    const cases: any[] = [
        // 1-7: two-field subsets all derive the same OHLC/change/percentage/average
        [ { 'open': 5.0, 'change': 1.0 }, commonExpected ],
        [ { 'open': 5.0, 'percentage': 20.0 }, commonExpected ],
        [ { 'close': 6.0, 'change': 1.0 }, commonExpected ],
        [ { 'close': 6.0, 'percentage': 20.0 }, commonExpected ],
        [ { 'average': 5.5, 'percentage': 20.0 }, commonExpected ],
        [ { 'average': 5.5, 'change': 1.0 }, commonExpected ],
        [ { 'open': 5.0, 'close': 6.0 }, commonExpected ],
        // 9: flat day preserves explicit zero change & percentage (issue #25971)
        [ { 'open': 6.0, 'close': 6.0, 'last': 6.0, 'change': 0.0, 'percentage': 0.0 }, { 'change': '0', 'percentage': '0', 'open': '6.0', 'last': '6.0' } ],
    ];
    for (let i = 0; i < cases.length; i++) {
        const ticker: Dict = cases[i][0];
        const res = exchange.safeTicker (ticker);
        const exp: Dict = cases[i][1];
        const keys = Object.keys (exp);
        for (let j = 0; j < keys.length; j++) {
            const k = keys[j];
            assert (Precise.stringEq (exchange.safeString (res, k), exchange.safeString (exp, k)));
        }
    }
    // 8: full ticker preserves every field and info
    const result8 = exchange.safeTicker ({ 'open': 5.0, 'close': 6.0, 'last': 6.0, 'high': 6.5, 'low': 4.5, 'average': 5.5, 'bid': 5.9, 'bidVolume': 100, 'ask': 6.1, 'askVolume': 200, 'change': 1.0, 'percentage': 20.0, 'vwap': 5.75, 'baseVolume': 1000, 'quoteVolume': 5750, 'previousClose': 4.9, 'indexPrice': 5.8, 'markPrice': 5.9, 'info': {} });
    const exp8: Dict = { 'open': '5.0', 'high': '6.5', 'low': '4.5', 'close': '6.0', 'last': '6.0', 'change': '1.0', 'percentage': '20.0', 'average': '5.5', 'bid': '5.9', 'bidVolume': '100.0', 'ask': '6.1', 'askVolume': '200.0', 'vwap': '5.75', 'baseVolume': '1000.0', 'quoteVolume': '5750.0', 'previousClose': '4.9', 'indexPrice': '5.8', 'markPrice': '5.9' };
    const keys8 = Object.keys (exp8);
    for (let i = 0; i < keys8.length; i++) {
        const k = keys8[i];
        assert (Precise.stringEq (exchange.safeString (result8, k), exchange.safeString (exp8, k)));
    }
    assert (result8['info'] !== undefined);
    // 10: open + average derives close & last, leaves change/percentage undefined
    const result10 = exchange.safeTicker ({ 'open': 5.0, 'average': 5.5 });
    assert (Precise.stringEq (exchange.safeString (result10, 'close'), '6.0'));
    assert (Precise.stringEq (exchange.safeString (result10, 'last'), '6.0'));
    assert (Precise.stringEq (exchange.safeString (result10, 'average'), '5.5'));
    assert (result10['change'] === undefined);
    assert (result10['percentage'] === undefined);
}

export default testSafeTicker;
