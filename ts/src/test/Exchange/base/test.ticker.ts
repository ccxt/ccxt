import assert from 'assert';
import { Exchange, Ticker, Market, Str } from "../../../../ccxt.js";
import Precise from '../../../base/Precise.js';
import testSharedMethods from './test.sharedMethods.js';

function testTicker (exchange: Exchange, skippedProperties: object, method: string, entry: Ticker, symbol: Str) {
    if (exchange.safeBool (exchange.has, 'prediction', false)) {
        skippedProperties = exchange.extend ({ 'symbol': true, 'spread': true, 'lastBetweenBidAsk': true, 'maxIncrease': true, 'vwap': true, 'previousClose': true }, skippedProperties);
    }
    const num = exchange.parseNumber ('1.234');
    const format = {
        'info': {}, 'symbol': 'ETH/BTC', 'timestamp': 1502962946216, 'datetime': '2017-09-01T00:00:00',
        'high': num, 'low': num, 'bid': num, 'bidVolume': num, 'ask': num, 'askVolume': num,
        'vwap': num, 'open': num, 'close': num, 'last': num, 'previousClose': num,
        'change': num, 'percentage': num, 'average': num, 'baseVolume': num, 'quoteVolume': num,
    };
    const emptyAllowedFor = [ 'timestamp', 'datetime', 'open', 'high', 'low', 'close', 'last', 'baseVolume', 'quoteVolume', 'previousClose', 'bidVolume', 'askVolume', 'vwap', 'change', 'percentage', 'average' ];
    if (!(method.toString ().includes ('BidsAsks'))) {
        emptyAllowedFor.push ('bid');
        emptyAllowedFor.push ('ask');
    }
    testSharedMethods.assertStructure (exchange, skippedProperties, method, entry, format, emptyAllowedFor);
    testSharedMethods.assertTimestampAndDatetime (exchange, skippedProperties, method, entry);
    const logText = testSharedMethods.logTemplate (exchange, method, entry);
    let market: Market = undefined;
    let isUnrecognizedSymbol = false;
    const isFetchTickerCalled = method === 'fetchTicker';
    const symbolForMarket = (symbol !== undefined) ? symbol : exchange.safeString (entry, 'symbol');
    if (symbolForMarket !== undefined) {
        if ((exchange.markets !== undefined) && (symbolForMarket in exchange.markets)) {
            market = exchange.market (symbolForMarket);
        } else {
            isUnrecognizedSymbol = true;
        }
    }
    if (!('checkInactiveMarkets' in skippedProperties) && (market !== undefined && market['active'] === false)) {
        return;
    }
    if (('skipNonActiveMarkets' in skippedProperties) && (market === undefined || (market['active'] !== true))) {
        return;
    }
    const valuesShouldBePositive = (market !== undefined && exchange.inArray (market['type'], [ 'spot', 'swap', 'future', 'option' ]));
    if (valuesShouldBePositive && !('positiveValues' in skippedProperties)) {
        const posKeys = [ 'open', 'high', 'low', 'close', 'ask', 'bid', 'average' ];
        for (let i = 0; i < posKeys.length; i++) {
            testSharedMethods.assertGreater (exchange, skippedProperties, method, entry, posKeys[i], '0');
        }
        testSharedMethods.assertGreaterOrEqual (exchange, skippedProperties, method, entry, 'vwap', '0');
    }
    const volKeys = [ 'askVolume', 'bidVolume', 'baseVolume', 'quoteVolume' ];
    for (let i = 0; i < volKeys.length; i++) {
        testSharedMethods.assertGreaterOrEqual (exchange, skippedProperties, method, entry, volKeys[i], '0');
    }
    const lastString = exchange.safeString (entry, 'last');
    const closeString = exchange.safeString (entry, 'close');
    assert (((closeString === undefined) && (lastString === undefined)) || Precise.stringEq (lastString, closeString), '`last` != `close`' + logText);
    const openPrice = exchange.safeString (entry, 'open');
    const baseVolume = exchange.omitZero (exchange.safeString (entry, 'baseVolume'));
    const quoteVolume = exchange.omitZero (exchange.safeString (entry, 'quoteVolume'));
    const high = exchange.omitZero (exchange.safeString (entry, 'high'));
    const low = exchange.omitZero (exchange.safeString (entry, 'low'));
    const open = exchange.omitZero (exchange.safeString (entry, 'open'));
    const close = exchange.omitZero (exchange.safeString (entry, 'close'));
    if (!('compareQuoteVolumeBaseVolume' in skippedProperties)) {
        const isInverse = exchange.safeBool (market, 'inverse', false);
        if ((baseVolume !== undefined) && (quoteVolume !== undefined) && (high !== undefined) && (low !== undefined) && (!isInverse)) {
            const amountPrecision = exchange.safeString (exchange.safeDict (market, 'precision'), 'amount');
            const tolerance = '1.0001';
            let baseLow = (amountPrecision !== undefined) ? Precise.stringMul (Precise.stringSub (baseVolume, amountPrecision), low) : Precise.stringMul (Precise.stringDiv (baseVolume, tolerance), low);
            let baseHigh = (amountPrecision !== undefined) ? Precise.stringMul (Precise.stringAdd (baseVolume, amountPrecision), high) : Precise.stringMul (Precise.stringMul (baseVolume, tolerance), high);
            baseLow = Precise.stringDiv (baseLow, tolerance);
            baseHigh = Precise.stringMul (baseHigh, tolerance);
            const quoteQuantum = exchange.parsePrecision (exchange.numberToString (exchange.precisionFromString (quoteVolume)));
            baseLow = Precise.stringSub (baseLow, quoteQuantum);
            baseHigh = Precise.stringAdd (baseHigh, quoteQuantum);
            assert (Precise.stringGe (quoteVolume, baseLow), 'quoteVolume should be => baseVolume * low' + logText);
            assert (Precise.stringLe (quoteVolume, baseHigh), 'quoteVolume should be <= baseVolume * high' + logText);
        }
    }
    const changeString = exchange.safeString (entry, 'change');
    const percentageString = exchange.safeString (entry, 'percentage');
    if ((changeString !== undefined) && (open !== undefined) && (close !== undefined) && !('compareChange' in skippedProperties)) {
        const pricePart = Precise.stringDiv (Precise.stringAbs (close), '1000000');
        const changeDecimals = exchange.precisionFromString (changeString);
        let changeWindow = pricePart;
        if (changeDecimals >= 0) {
            const changeQuantum = Precise.stringMin (exchange.parsePrecision (exchange.numberToString (changeDecimals)), Precise.stringDiv (Precise.stringAbs (close), '100'));
            changeWindow = Precise.stringMax (pricePart, changeQuantum);
        }
        assert (Precise.stringLe (Precise.stringAbs (Precise.stringSub (changeString, Precise.stringSub (close, open))), changeWindow), '`change` should be `last - open`' + logText);
    }
    if ((changeString !== undefined) && (percentageString !== undefined) && (open !== undefined) && !('comparePercentage' in skippedProperties)) {
        const derived = Precise.stringMul (Precise.stringDiv (changeString, open), '100');
        const allowed = Precise.stringMax (Precise.stringDiv (Precise.stringAbs (derived), '50'), '0.01');
        assert (Precise.stringLe (Precise.stringAbs (Precise.stringSub (percentageString, derived)), allowed), '`percentage` should be `(change/open) * 100`' + logText);
    }
    if (high !== undefined && low !== undefined && !('compareOHLC' in skippedProperties)) {
        if (open !== undefined) {
            assert (Precise.stringGe (open, low), 'open should be >= low' + logText);
            assert (Precise.stringLe (open, high), 'open should be <= high' + logText);
        }
        if (close !== undefined) {
            assert (Precise.stringGe (close, low), 'close should be >= low' + logText);
            assert (Precise.stringLe (close, high), 'close should be <= high' + logText);
        }
    }
    const vwap = exchange.safeString (entry, 'vwap');
    if (vwap !== undefined) {
        assert (!valuesShouldBePositive || Precise.stringGe (vwap, '0'), 'vwap is not greater than zero' + logText);
        if (baseVolume !== undefined) {
            assert (quoteVolume !== undefined, 'baseVolume & vwap is defined, but quoteVolume is not' + logText);
        }
        if (quoteVolume !== undefined) {
            assert (baseVolume !== undefined, 'quoteVolume & vwap is defined, but baseVolume is not' + logText);
        }
    }
    const askString = exchange.safeString (entry, 'ask');
    const bidString = exchange.safeString (entry, 'bid');
    if ((askString !== undefined) && (bidString !== undefined) && !('spread' in skippedProperties)) {
        testSharedMethods.assertGreaterOrEqual (exchange, skippedProperties, method, entry, 'ask', bidString);
    }
    const allowedPercentageVariation = '0.01';
    if (isFetchTickerCalled && lastString !== undefined && bidString !== undefined && askString !== undefined && !('lastBetweenBidAsk' in skippedProperties)) {
        const medianPrice = Precise.stringDiv (Precise.stringAdd (bidString, askString), '2');
        const medianLow = Precise.stringMul (medianPrice, Precise.stringSub ('1', allowedPercentageVariation));
        const medianHigh = Precise.stringMul (medianPrice, Precise.stringAdd ('1', allowedPercentageVariation));
        assert (Precise.stringGe (lastString, medianLow) && Precise.stringLe (lastString, medianHigh), 'last price should be within 1% of the bid/ask median price' + logText);
    }
    const percentage = exchange.safeString (entry, 'percentage');
    const change = exchange.safeString (entry, 'change');
    const isOptionMarket = exchange.safeBool (market, 'option', false);
    if (!('maxIncrease' in skippedProperties) && !isUnrecognizedSymbol) {
        const maxIncrease = '1000';
        if (percentage !== undefined) {
            assert (Precise.stringGe (percentage, '-100'), 'percentage should be above -100% ' + logText);
            if (!isOptionMarket) {
                assert (Precise.stringLe (percentage, Precise.stringMul ('+100', maxIncrease)), 'percentage should be below ' + maxIncrease + '00% ' + logText);
            }
        }
        const approxValue = exchange.safeStringN (entry, [ 'open', 'close', 'average', 'bid', 'ask', 'vwap', 'previousClose' ]);
        if (change !== undefined) {
            assert (Precise.stringGe (change, Precise.stringNeg (approxValue)), 'change should be above -price ' + logText);
            if (!isOptionMarket) {
                assert (Precise.stringLe (change, Precise.stringMul (approxValue, maxIncrease)), 'change should be below ' + maxIncrease + 'x price ' + logText);
            }
        }
    }
    if (lastString !== undefined) {
        if (percentage !== undefined) {
            assert (openPrice !== undefined && change !== undefined, 'open & change should be defined if last & percentage are defined' + logText);
        } else if (change !== undefined) {
            assert (openPrice !== undefined && percentage !== undefined, 'open & percentage should be defined if last & change are defined' + logText);
        }
    } else if (openPrice !== undefined) {
        if (percentage !== undefined) {
            assert (lastString !== undefined && change !== undefined, 'last & change should be defined if open & percentage are defined' + logText);
        } else if (change !== undefined) {
            assert (lastString !== undefined && percentage !== undefined, 'last & percentage should be defined if open & change are defined' + logText);
        }
    }
    testSharedMethods.assertSymbol (exchange, skippedProperties, method, entry, 'symbol', symbol);
}

export default testTicker;
