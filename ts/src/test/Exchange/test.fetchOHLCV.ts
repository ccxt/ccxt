import assert from 'assert';
import { Exchange } from "../../../ccxt.js";
import testOHLCV from './base/test.ohlcv.js';
import testSharedMethods from './base/test.sharedMethods.js';
import Precise from '../../base/Precise.js';
import type { Num, Str } from '../../base/types.js';

async function testFetchOHLCV (exchange: Exchange, skippedProperties: object, symbol: string) {
    const method = 'fetchOHLCV';
    const timeframeKeys = Object.keys (exchange.timeframes);
    const logText = testSharedMethods.logTemplate (exchange, method, {});
    assert (timeframeKeys.length > 0, exchange.id + ' ' + method + ' - no timeframes found' + logText);
    const chosenTimeframeKey = exchange.inArray ('1m', timeframeKeys) ? '1m' : timeframeKeys[0];
    const durationMs = exchange.parseTimeframe (chosenTimeframeKey) * 1000;
    const sinceArray = [ undefined, exchange.milliseconds () - durationMs * 2800 ];
    const limitsArray = [ undefined, 50, 25000 ];
    for (let i = 0; i < sinceArray.length; i++) {
        for (let j = 0; j < limitsArray.length; j++) {
            const ohlcvs = await exchange.fetchOHLCV (symbol, chosenTimeframeKey, sinceArray[i], limitsArray[j]);
            helperFetchOHLCVChecker (exchange, skippedProperties, symbol, ohlcvs, chosenTimeframeKey, sinceArray[i], limitsArray[j]);
        }
    }
    if (exchange.inArray ('1d', timeframeKeys)) {
        await helperFetchOHLCVVolumeNotional (exchange, skippedProperties, symbol);
    }
    return true;
}

function helperFetchOHLCVChecker (exchange: Exchange, skippedProperties: object, symbol: string, ohlcvs: any, timeframe: Str, since: Num, limit: Num) {
    const method = 'fetchOHLCV';
    const logText = testSharedMethods.logTemplate (exchange, method, {});
    assert (Array.isArray (ohlcvs), exchange.id + ' ' + method + ' must return an array, returned ' + logText);
    const now = exchange.milliseconds ();
    for (let i = 0; i < ohlcvs.length; i++) {
        testOHLCV (exchange, skippedProperties, method, exchange.safeList (ohlcvs, i, []), symbol, now);
    }
    const durationMs = exchange.parseTimeframe (timeframe) * 1000;
    const barsLength = ohlcvs.length;
    if (limit !== undefined) {
        assert (barsLength <= limit, 'Returned bars amount (' + barsLength.toString () + ') is more than requested (' + limit.toString () + ')' + logText + '' + exchange.json (ohlcvs));
    }
    if (barsLength === 0) {
        if (!('compareAmountToZero' in skippedProperties)) {
            assert (barsLength > 0, 'Returned bars amount should be more then zero' + logText);
        }
        return;
    }
    for (let i = 0; i < barsLength; i++) {
        const ohlcv = exchange.safeList (ohlcvs, i, []);
        const barTs = exchange.safeInteger (ohlcv, 0);
        if (barTs !== undefined) {
            if (!('compareTimestampToSince' in skippedProperties) && (i === 0) && (since !== undefined)) {
                assert (barTs >= since, 'Returned bars earliest timestamp (' + barTs.toString () + ') is before than requested since (' + since.toString () + ')' + logText);
            }
            if (i === barsLength - 1) {
                if (!('compareToNow' in skippedProperties)) {
                    assert (barTs <= now, 'Returned bars latest timestamp (' + barTs.toString () + ') is after than current timestamp (' + now.toString () + ')' + logText);
                }
                if (!('compareTimestampToLimit' in skippedProperties) && (since !== undefined) && (limit !== undefined)) {
                    const maxExpectedTs = since + (limit * durationMs);
                    assert (barTs <= maxExpectedTs, 'Returned bars latest timestamp (' + barTs.toString () + ') is after than requested since + limit * duration (' + maxExpectedTs.toString () + ')' + logText);
                }
            }
        }
        if (!('compareDuration' in skippedProperties) && (i > 0)) {
            const barTsInt = exchange.safeInteger (ohlcv, 0);
            const previousBarTs = exchange.safeInteger (exchange.safeList (ohlcvs, i - 1), 0);
            assert ((barTsInt !== undefined) && (previousBarTs !== undefined), 'Bar timestamp should be defined' + logText);
            if ((barTsInt !== undefined) && (previousBarTs !== undefined)) {
                const diffBetweenCurrentAndPrevious = barTsInt - previousBarTs;
                assert (diffBetweenCurrentAndPrevious > 0, 'Difference between current bar timestamp (' + barTsInt.toString () + ') and previous bar timestamp (' + previousBarTs.toString () + ') should be positive' + logText);
                assert (exchange.isRoundNumber (diffBetweenCurrentAndPrevious / durationMs), 'Difference between current bar timestamp (' + barTsInt.toString () + ') and previous bar timestamp (' + previousBarTs.toString () + ') is not multiplier of duration (' + durationMs.toString () + ')' + logText);
            }
        }
    }
}

async function helperFetchOHLCVVolumeNotional (exchange: Exchange, skippedProperties: object, symbol: string) {
    const method = 'fetchOHLCV';
    if ((exchange.has['fetchTicker'] !== true) || ('ohlcvVolumeNotional' in skippedProperties)) {
        return true;
    }
    const market = exchange.market (symbol);
    let methods = exchange.safeDict (exchange.features, market['type']);
    const subType = exchange.safeString (market, 'subType');
    if (subType !== undefined) {
        methods = exchange.safeDict (methods, subType);
    }
    const features = exchange.safeDict (methods, method);
    const volumeUnit = exchange.safeString (features, 'volume');
    if (!exchange.inArray (volumeUnit, [ 'base', 'quote', 'contracts' ]) || market['inverse']) {
        return true;
    }
    let candleLimit = 100;
    const maxLimit = exchange.safeInteger (features, 'limit');
    if ((maxLimit !== undefined) && (maxLimit < candleLimit)) {
        candleLimit = maxLimit;
    }
    const ticker = await exchange.fetchTicker (symbol);
    const dailyCandles = await exchange.fetchOHLCV (symbol, '1d', undefined, candleLimit);
    const oneDay = 86400000;
    const utcDayStart = exchange.parseToInt (exchange.milliseconds () / oneDay) * oneDay;
    let closedCandle = undefined;
    let closedTimestamp = undefined;
    const candlesLength = dailyCandles.length;
    for (let i = 0; i < candlesLength; i++) {
        const candle = dailyCandles[i];
        const candleTimestamp = exchange.safeInteger (candle, 0);
        if ((candleTimestamp !== undefined) && (candleTimestamp < utcDayStart) && ((closedTimestamp === undefined) || (candleTimestamp > closedTimestamp))) {
            closedCandle = candle;
            closedTimestamp = candleTimestamp;
        }
    }
    if (closedCandle === undefined) {
        return true;
    }
    const close = exchange.omitZero (exchange.safeString (closedCandle, 4));
    const candleVolume = exchange.omitZero (exchange.safeString (closedCandle, 5));
    const quoteVolume = exchange.omitZero (exchange.safeString (ticker, 'quoteVolume'));
    if ((close === undefined) || (candleVolume === undefined) || (quoteVolume === undefined)) {
        return true;
    }
    const contractSize = exchange.safeString (market, 'contractSize', '1');
    const multiplier = (volumeUnit === 'contracts') ? contractSize : '1';
    const notional: Str = (volumeUnit === 'quote') ? candleVolume : Precise.stringMul (Precise.stringMul (candleVolume, multiplier), close);
    const quoteGreater = Precise.stringGt (quoteVolume, notional);
    const larger = quoteGreater ? quoteVolume : notional;
    const smaller = quoteGreater ? notional : quoteVolume;
    const logText = testSharedMethods.logTemplate (exchange, method, closedCandle);
    assert (Precise.stringLt (larger, Precise.stringMul (smaller, '10')), exchange.id + ' ' + symbol + ' ' + method + ' candle notional ' + notional + ' (' + volumeUnit + ') is not within 10x of ticker quoteVolume ' + quoteVolume + logText);
    return true;
}

export default testFetchOHLCV;
