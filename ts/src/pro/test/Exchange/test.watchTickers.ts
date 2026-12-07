
import assert from 'assert';
import testTicker from '../../../test/Exchange/base/test.ticker.js';
import testSharedMethods from '../../../test/Exchange/base/test.sharedMethods.js';
import { ArgumentsRequired } from '../../../base/errors.js';
import { Exchange, Tickers } from '../../../../ccxt.js';
import { Str, Strings } from '../../../base/types.js';

async function testWatchTickers (exchange: Exchange, skippedProperties: object, symbol: string) {
    const withoutSymbol = testWatchTickersHelper (exchange, skippedProperties, undefined);
    const withSymbol = testWatchTickersHelper (exchange, skippedProperties, [ symbol ]);
    await Promise.all ([ withSymbol, withoutSymbol ]);
}

async function testWatchTickersHelper (exchange: Exchange, skippedProperties: object, argSymbols: Strings, argParams = {}) {
    const method = 'watchTickers';
    let now = exchange.milliseconds ();
    const ends = now + 15000;
    const maxIdleTime = 5000;
    let idle = false;
    while ((now < ends) && !idle) {
        let response: Tickers = {};
        let success = true;
        let shouldReturn = false;
        const startTime = exchange.milliseconds ();
        try {
            response = await exchange.watchTickers (argSymbols);
        } catch (e) {
            // for some exchanges, specifically watchTickers method not subscribe
            // to "all tickers" itself, and it requires symbols to be set
            // so, in such case, if it's arguments-required exception, we don't
            // mark tests as failed, but just skip them
            if ((e instanceof ArgumentsRequired) && (argSymbols === undefined || argSymbols.length === 0)) {
                // todo: provide random symbols to try
                // return;
                // return false;
                shouldReturn = true;
            }
            else if (!testSharedMethods.isTemporaryFailure (e)) {
                throw e;
            }
            success = false;
        }
        now = exchange.milliseconds ();
        if (shouldReturn) {
            return false;
        }
        if (success) {
            assert (exchange.isDictionary (response), exchange.id + ' ' + method + ' ' + exchange.json (argSymbols) + ' must return a dictionary. ' + exchange.json (response));
            const values = Object.values (response);
            let checkedSymbol: Str = undefined;
            if (argSymbols !== undefined && argSymbols.length === 1) {
                checkedSymbol = argSymbols[0];
            }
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
            if ((now - startTime) > maxIdleTime) {
                idle = true;
            }
        }
    }
    return true;
}

export default testWatchTickers;
