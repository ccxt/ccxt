import assert from 'assert';
import { Exchange } from "../../../ccxt.js";
import testTicker from './base/test.ticker.js';
import testSharedMethods from './base/test.sharedMethods.js';
import type { Dict, Str, Strings, Tickers } from '../../base/types.js';

async function testFetchTickers (exchange: Exchange, skippedProperties: object, symbol: string) {
    if (exchange.safeBool (exchange.has, 'prediction', false)) {
        const predictionResult = await fetchTickersHelperTest (exchange, skippedProperties, [ symbol ]);
        return [ predictionResult ];
    }
    const results = await Promise.all ([ fetchTickersHelperTest (exchange, skippedProperties, undefined), fetchTickersHelperTest (exchange, skippedProperties, [ symbol ]) ]);
    fetchTickersAmountsTest (exchange, skippedProperties, results[0]);
    return results;
}

async function fetchTickersHelperTest (exchange: Exchange, skippedProperties: object, argSymbols: Strings, argParams = {}) {
    const method = 'fetchTickers';
    const response = await exchange.fetchTickers (argSymbols, argParams);
    testSharedMethods.assertDictionaryResponse (exchange, method, response, exchange.json (argSymbols));
    const responseDict: Tickers = exchange.extend (response, {});
    const values = Object.values (responseDict);
    const checkedSymbol: Str = (argSymbols !== undefined && argSymbols.length === 1) ? argSymbols[0] : undefined;
    testSharedMethods.assertNonEmtpyArray (exchange, skippedProperties, method, values, checkedSymbol);
    for (let i = 0; i < values.length; i++) {
        const ticker: any = exchange.safeDict (values, i, {});
        try {
            testTicker (exchange, skippedProperties, method, ticker, checkedSymbol);
        } catch (ex) {
            let ohlcv = undefined;
            const tickerSymbol = exchange.safeString (ticker, 'symbol');
            if ((tickerSymbol !== undefined) && testSharedMethods.tickerExceptionNeedsOhlcv (ex, exchange, ticker)) {
                ohlcv = await exchange.fetchOHLCV (tickerSymbol, '1d', undefined, 5);
            }
            testSharedMethods.validateTickerExceptionForPercentage (ex, exchange, ticker, ohlcv);
        }
    }
    return response;
}

function fetchTickersAmountsTest (exchange: Exchange, skippedProperties: object, tickers: any) {
    const tickersDict: Dict = exchange.extend (tickers, {});
    const tickersValues = Object.values (tickersDict);
    if (!('checkActiveSymbols' in skippedProperties)) {
        const nonInactiveMarkets = testSharedMethods.getActiveMarkets (exchange);
        const notInactiveSymbolsLength = nonInactiveMarkets.length;
        const obtainedTickersLength = tickersValues.length;
        assert (obtainedTickersLength >= notInactiveSymbolsLength * 0.99, exchange.id + ' fetchTickers must return tickers for all active markets. but returned: ' + obtainedTickersLength.toString () + ' tickers, ' + notInactiveSymbolsLength.toString () + ' active markets');
        const allMarkets = exchange.markets;
        if (allMarkets === undefined) {
            return;
        }
        const allMarketsKeys = Object.keys (allMarkets);
        const allMarketsLength = allMarketsKeys.length;
        assert (obtainedTickersLength <= allMarketsLength, exchange.id + ' fetchTickers must return <= than all markets, but returned: ' + obtainedTickersLength.toString () + ' tickers, ' + allMarketsLength.toString () + ' markets');
    }
}

export default testFetchTickers;
