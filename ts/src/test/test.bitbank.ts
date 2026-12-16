import assert from 'node:assert/strict';
import { test } from 'node:test';
import bitbank from '../bitbank.js';
import type { Dict } from '../base/types.js';

test ('Bitbank fetchOHLCV selects the segment at the UTC year boundary', async () => {
    const exchange = new bitbank ();
    exchange.milliseconds = () => Date.UTC (2026, 0, 1, 0, 30);
    exchange.setMarkets ([{
        'id': 'btc_jpy',
        'symbol': 'BTC/JPY',
        'base': 'BTC',
        'quote': 'JPY',
        'baseId': 'btc',
        'quoteId': 'jpy',
        'spot': true,
    }]);
    const segments: string[] = [];
    exchange.publicGetPairCandlestickCandletypeYyyymmdd = async (request: Dict) => {
        segments.push (request['yyyymmdd']);
        return { 'success': 1, 'data': { 'candlestick': [] } };
    };
    for (const timeframe of [ '4h', '8h', '12h', '1d', '1w' ]) {
        await exchange.fetchOHLCV ('BTC/JPY', timeframe);
    }
    await exchange.fetchOHLCV ('BTC/JPY', '1w', Date.UTC (2025, 11, 31, 23, 30));
    await exchange.fetchOHLCV ('BTC/JPY', '1w', undefined, undefined, { 'yyyymmdd': '2024' });
    await exchange.fetchOHLCV ('BTC/JPY', '1h', undefined, 2);
    assert.deepEqual (segments, [ '2026', '2026', '2026', '2026', '2026', '2025', '2024', '20251231' ]);
});
