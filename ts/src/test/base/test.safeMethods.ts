// AUTO_TRANSPILE_ENABLED

import assert from 'assert';
import ccxt from '../../../ccxt.js';
import { ArrayCache, ArrayCacheByTimestamp, ArrayCacheBySymbolById, ArrayCacheBySymbolBySide } from '../../base/ws/Cache.js';
import type { Dict } from '../../base/types.js';

function equals (a: any, b: any) {
    for (const prop of Object.keys (a)) {
        if (a[prop] !== b[prop]) {
            return false;
        }
    }
    return true;
}

function helperDefaultInputDict () {
    return {
        'i': 1, 'f': 0.123, 'bool': true, 'list': [ 1, 2, 3 ], 'dict': { 'a': 1 }, 'listOfDicts': [ { 'a': 1 } ],
        'str': 'heLlo', 'strNumber': '3', 'zeroNumeric': 0, 'zeroString': '0', 'undefined': undefined, 'emptyString': '',
        'randomList': [ 'Hi', 4 ], 'floatNumeric': 0.123, 'floatString': '0.123', 'longInt': 123456789012345, 'tiny': 0.5, 'largeInt': 1000000000000000,
    };
}

function testSafeString () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleex' });
    const inputDict = helperDefaultInputDict ();
    const inputList = [ 'Hi', 2 ];
    const strCases: any[] = [
        [ 'i', '1' ], [ 'f', '0.123' ], [ 'bool', undefined ], [ 'list', undefined ], [ 'dict', undefined ],
        [ 'str', 'heLlo' ], [ 'strNumber', '3' ], [ 'zeroNumeric', '0' ], [ 'zeroString', '0' ], [ 'undefined', undefined ],
        [ 'emptyString', undefined ], [ 'floatNumeric', '0.123' ], [ 'floatString', '0.123' ], [ 'longInt', '123456789012345' ],
    ];
    for (let i = 0; i < strCases.length; i++) {
        assert (exchange.safeString (inputDict, strCases[i][0]) === strCases[i][1]);
    }
    assert (exchange.safeString (inputList, 0) === 'Hi');
    assert (exchange.safeString (inputDict, 'nonexistent', 'MiXed_Case') === 'MiXed_Case');
    // [ key, plain, lower, upper ] across safeString2/N, safeStringLower/2/N, safeStringUpper/2/N
    const variantCases: any[] = [
        [ 'i', '1', '1', '1' ], [ 'f', '0.123', '0.123', '0.123' ], [ 'str', 'heLlo', 'hello', 'HELLO' ],
        [ 'strNumber', '3', '3', '3' ], [ 'emptyString', undefined, undefined, undefined ],
    ];
    for (let i = 0; i < variantCases.length; i++) {
        const k = variantCases[i][0];
        const plain = variantCases[i][1];
        const lower = variantCases[i][2];
        const upper = variantCases[i][3];
        assert (exchange.safeString2 (inputDict, 'a', k) === plain);
        assert (exchange.safeStringN (inputDict, [ 'a', 'b', k ]) === plain);
        assert (exchange.safeStringLower (inputDict, k) === lower);
        assert (exchange.safeStringLower2 (inputDict, 'a', k) === lower);
        assert (exchange.safeStringLowerN (inputDict, [ 'a', 'b', k ]) === lower);
        assert (exchange.safeStringUpper (inputDict, k) === upper);
        assert (exchange.safeStringUpper2 (inputDict, 'a', k) === upper);
        assert (exchange.safeStringUpperN (inputDict, [ 'a', 'b', k ]) === upper);
    }
    assert (exchange.safeString2 (inputList, 2, 0) === 'Hi');
    assert (exchange.safeString2 (inputList, 2, 'emptyString') === undefined);
    assert (exchange.safeStringN (inputList, [ 3, 2, 0 ]) === 'Hi');
    assert (exchange.safeStringN (inputDict, [ 'a', 'b', 'nonexistent' ], 'MiXed_Case') === 'MiXed_Case');
    assert (exchange.safeStringLower (inputList, 0) === 'hi');
    assert (exchange.safeStringLower (inputDict, 'nonexistent', 'MiXed_Case') === 'MiXed_Case');
    assert (exchange.safeStringLower2 (inputList, 2, 0) === 'hi');
    assert (exchange.safeStringLower2 (inputDict, 'a', 'nonexistent', 'MiXed_Case') === 'MiXed_Case');
    assert (exchange.safeStringLowerN (inputList, [ 3, 2, 0 ]) === 'hi');
    assert (exchange.safeStringLowerN (inputDict, [ 'a', 'b', 'nonexistent' ], 'MiXed_Case') === 'MiXed_Case');
    assert (exchange.safeStringUpper (inputList, 0) === 'HI');
    assert (exchange.safeStringUpper (inputDict, 'nonexistent', 'MiXed_Case') === 'MiXed_Case');
    assert (exchange.safeStringUpper2 (inputList, 2, 0) === 'HI');
    assert (exchange.safeStringUpper2 (inputDict, 'a', 'nonexistent', 'MiXed_Case') === 'MiXed_Case');
    assert (exchange.safeStringUpperN (inputList, [ 3, 2, 0 ]) === 'HI');
    assert (exchange.safeStringUpperN (inputDict, [ 'a', 'b', 'nonexistent' ], 'MiXed_Case') === 'MiXed_Case');
}

function testSafeValue () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleex' });
    const inputDict = helperDefaultInputDict ();
    const inputList = [ 'Hi', 2 ];
    const compareDict = { 'a': 1 };
    const compareList = [ 1, 2, 3 ];
    assert (exchange.safeValue (inputDict, 'i') === 1);
    assert (exchange.safeValue (inputDict, 'f') === 0.123);
    assert (exchange.safeValue (inputDict, 'bool') === true);
    assert (equals (exchange.safeValue (inputDict, 'list'), compareList));
    assert (equals (exchange.safeValue (inputDict, 'dict'), compareDict));
    assert (exchange.safeValue (inputDict, 'str') === 'heLlo');
    assert (exchange.safeValue (inputDict, 'strNumber') === '3');
    assert (exchange.safeValue (inputList, 0) === 'Hi');
    assert (exchange.safeValue2 (inputDict, 'a', 'i') === 1);
    assert (exchange.safeValue2 (inputDict, 'a', 'f') === 0.123);
    assert (exchange.safeValue2 (inputDict, 'a', 'bool') === true);
    assert (equals (exchange.safeValue2 (inputDict, 'a', 'list'), compareList));
    assert (equals (exchange.safeValue2 (inputDict, 'a', 'dict'), compareDict));
    assert (exchange.safeValue2 (inputDict, 'a', 'str') === 'heLlo');
    assert (exchange.safeValue2 (inputDict, 'a', 'strNumber') === '3');
    assert (exchange.safeValue2 (inputList, 2, 0) === 'Hi');
    assert (exchange.safeValueN (inputDict, [ 'a', 'b', 'i' ]) === 1);
    assert (exchange.safeValueN (inputDict, [ 'a', 'b', 'f' ]) === 0.123);
    assert (exchange.safeValueN (inputDict, [ 'a', 'b', 'bool' ]) === true);
    assert (equals (exchange.safeValueN (inputDict, [ 'a', 'b', 'list' ]), compareList));
    assert (equals (exchange.safeValueN (inputDict, [ 'a', 'b', 'dict' ]), compareDict));
    assert (exchange.safeValueN (inputDict, [ 'a', 'b', 'str' ]) === 'heLlo');
    assert (exchange.safeValueN (inputDict, [ 'a', 'b', 'strNumber' ]) === '3');
    assert (exchange.safeValueN (inputList, [ 3, 2, 0 ]) === 'Hi');
}

function testSafeDictAndList () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleex' });
    const inputDict = helperDefaultInputDict ();
    const inputList = [ 'Hi', 2 ];
    const compareDict = { 'a': 1 };
    assert (equals (exchange.safeDict (inputDict, 'dict'), compareDict));
    assert (exchange.safeDict (inputDict, 'list') === undefined);
    assert (exchange.safeDict (inputList, 1) === undefined);
    assert (equals (exchange.safeDict2 (inputDict, 'a', 'dict'), compareDict));
    assert (exchange.safeDict2 (inputDict, 'a', 'list') === undefined);
    // @ts-expect-error
    assert (exchange.safeDict2 (inputList, 2, 1) === undefined);
    assert (equals (exchange.safeDictN (inputDict, [ 'a', 'b', 'dict' ]), compareDict));
    assert (exchange.safeDictN (inputDict, [ 'a', 'b', 'list' ]) === undefined);
    assert (exchange.safeDictN (inputList, [ 3, 2, 1 ]) === undefined);
    assert (exchange.safeList (inputDict, 'dict') === undefined);
    assert (exchange.safeList (inputList, 1) === undefined);
    const arrayOfDicts = exchange.safeList (inputDict, 'listOfDicts');
    assert (equals ((arrayOfDicts as any[])[0], { 'a': 1 }));
    assert (exchange.safeList2 (inputDict, 'a', 'dict') === undefined);
    // @ts-expect-error
    assert (exchange.safeList2 (inputList, 2, 1) === undefined);
    assert (exchange.safeListN (inputDict, [ 'a', 'b', 'dict' ]) === undefined);
    assert (exchange.safeListN (inputList, [ 3, 2, 1 ]) === undefined);
}

function testSafeIntegerAndTimestamp () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleex' });
    const inputDict = helperDefaultInputDict ();
    const inputList = [ 'Hi', 2 ];
    const factor = 10;
    assert (exchange.safeInteger (inputDict, 'i') === 1 && exchange.safeInteger (inputDict, 'f') === 0 && exchange.safeInteger (inputDict, 'strNumber') === 3 && exchange.safeInteger (inputList, 1) === 2);
    assert (exchange.safeInteger2 (inputDict, 'a', 'i') === 1 && exchange.safeInteger2 (inputDict, 'a', 'f') === 0 && exchange.safeInteger2 (inputDict, 'a', 'strNumber') === 3 && exchange.safeInteger2 (inputList, 2, 1) === 2);
    assert (exchange.safeIntegerN (inputDict, [ 'a', 'b', 'i' ]) === 1 && exchange.safeIntegerN (inputDict, [ 'a', 'b', 'f' ]) === 0 && exchange.safeIntegerN (inputDict, [ 'a', 'b', 'strNumber' ]) === 3 && exchange.safeIntegerN (inputList, [ 3, 2, 1 ]) === 2);
    assert (exchange.safeIntegerOmitZero (inputDict, 'i') === 1 && exchange.safeIntegerOmitZero (inputDict, 'f') === undefined && exchange.safeIntegerOmitZero (inputDict, 'strNumber') === 3 && exchange.safeIntegerOmitZero (inputList, 1) === 2);
    // safeIntegerProduct/2/N incl. sub-microsecond 5e-7 truncation and 1e18 int64 ceiling
    assert (exchange.safeIntegerProduct (inputDict, 'i', factor) === 10 && exchange.safeIntegerProduct (inputDict, 'f', factor) === 1 && exchange.safeIntegerProduct (inputDict, 'strNumber', factor) === 30 && exchange.safeIntegerProduct (inputList, 1, factor) === 20);
    assert (exchange.safeIntegerProduct (inputDict, 'longInt', 0.000001) === 123456789 && exchange.safeIntegerProduct (inputDict, 'inexistent', 0.000001, 123456789) === 123456789);
    assert (exchange.safeIntegerProduct (inputDict, 'tiny', 0.000001) === 0 && exchange.safeIntegerProduct (inputDict, 'largeInt', 1000) === 1000000000000000000);
    assert (exchange.safeIntegerProduct2 (inputDict, 'a', 'i', factor) === 10 && exchange.safeIntegerProduct2 (inputDict, 'a', 'f', factor) === 1 && exchange.safeIntegerProduct2 (inputDict, 'a', 'strNumber', factor) === 30 && exchange.safeIntegerProduct2 (inputList, 2, 1, factor) === 20);
    assert (exchange.safeIntegerProduct2 (inputDict, 'a', 'tiny', 0.000001) === 0 && exchange.safeIntegerProduct2 (inputDict, 'a', 'largeInt', 1000) === 1000000000000000000);
    assert (exchange.safeIntegerProductN (inputDict, [ 'a', 'b', 'i' ], factor) === 10 && exchange.safeIntegerProductN (inputDict, [ 'a', 'b', 'f' ], factor) === 1 && exchange.safeIntegerProductN (inputDict, [ 'a', 'b', 'strNumber' ], factor) === 30 && exchange.safeIntegerProductN (inputList, [ 3, 2, 1 ], factor) === 20);
    assert (exchange.safeIntegerProductN (inputDict, [ 'a', 'b', 'tiny' ], 0.000001) === 0 && exchange.safeIntegerProductN (inputDict, [ 'a', 'b', 'largeInt' ], 1000) === 1000000000000000000);
    // safeTimestamp/2/N
    assert (exchange.safeTimestamp (inputDict, 'i') === 1000 && exchange.safeTimestamp (inputDict, 'f') === 123 && exchange.safeTimestamp (inputDict, 'strNumber') === 3000 && exchange.safeTimestamp (inputList, 1) === 2000 && exchange.safeTimestamp (inputDict, 'largeInt') === 1000000000000000000);
    assert (exchange.safeTimestamp2 (inputDict, 'a', 'i') === 1000 && exchange.safeTimestamp2 (inputDict, 'a', 'f') === 123 && exchange.safeTimestamp2 (inputDict, 'a', 'strNumber') === 3000 && exchange.safeTimestamp2 (inputList, 2, 1) === 2000 && exchange.safeTimestamp2 (inputDict, 'a', 'largeInt') === 1000000000000000000);
    assert (exchange.safeTimestampN (inputDict, [ 'a', 'b', 'i' ]) === 1000 && exchange.safeTimestampN (inputDict, [ 'a', 'b', 'f' ]) === 123 && exchange.safeTimestampN (inputDict, [ 'a', 'b', 'strNumber' ]) === 3000 && exchange.safeTimestampN (inputList, [ 3, 2, 1 ]) === 2000 && exchange.safeTimestampN (inputDict, [ 'a', 'b', 'largeInt' ]) === 1000000000000000000);
}

function testSafeFloatNumberBool () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleex' });
    const inputDict = helperDefaultInputDict ();
    const inputList = [ 'Hi', 2 ];
    // @ts-expect-error
    assert (exchange.safeFloat (inputDict, 'i') === parseFloat (1) && exchange.safeFloat (inputDict, 'f') === 0.123);
    // @ts-expect-error
    assert (exchange.safeFloat (inputDict, 'strNumber') === parseFloat (3) && exchange.safeFloat (inputList, 1) === parseFloat (2));
    // @ts-expect-error
    assert (exchange.safeFloat2 (inputDict, 'a', 'i') === parseFloat (1) && exchange.safeFloat2 (inputDict, 'a', 'f') === 0.123);
    // @ts-expect-error
    assert (exchange.safeFloat2 (inputDict, 'a', 'strNumber') === parseFloat (3) && exchange.safeFloat2 (inputList, 2, 1) === parseFloat (2));
    // @ts-expect-error
    assert (exchange.safeFloatN (inputDict, [ 'a', 'b', 'i' ]) === parseFloat (1) && exchange.safeFloatN (inputDict, [ 'a', 'b', 'f' ]) === 0.123);
    // @ts-expect-error
    assert (exchange.safeFloatN (inputDict, [ 'a', 'b', 'strNumber' ]) === parseFloat (3) && exchange.safeFloatN (inputList, [ 3, 2, 1 ]) === parseFloat (2));
    const badFloatKeys = [ 'nonexistent', 'emptyString', 'str', 'undefined' ];
    for (let i = 0; i < badFloatKeys.length; i++) {
        const k = badFloatKeys[i];
        assert (exchange.safeFloat (inputDict, k) === undefined);
        assert (exchange.safeFloat2 (inputDict, 'nonexistent', k) === undefined);
        assert (exchange.safeFloatN (inputDict, [ 'a', 'b', k ]) === undefined);
    }
    assert (exchange.safeFloat (inputDict, 'nonexistent', 5) === 5 && exchange.safeFloat (undefined, 'i') === undefined && exchange.safeFloat (undefined, 'i', 7) === 7 && exchange.safeFloat (inputList, 5) === undefined);
    assert (exchange.safeFloat2 (inputDict, 'nonexistent', 'nonexistent2', 9) === 9 && exchange.safeFloat2 (undefined, 'i', 'f') === undefined);
    assert (exchange.safeFloatN (inputDict, [ 'a', 'b', 'nonexistent' ], 11) === 11 && exchange.safeFloatN (undefined, [ 'a', 'b', 'i' ]) === undefined && exchange.safeFloatN (inputList, [ 5, 6 ]) === undefined);
    // safeNumber/2/N/OmitZero
    assert (exchange.safeNumber (inputDict, 'i') === exchange.parseNumber (1) && exchange.safeNumber (inputDict, 'f') === exchange.parseNumber (0.123) && exchange.safeNumber (inputDict, 'strNumber') === exchange.parseNumber (3) && exchange.safeNumber (inputList, 1) === exchange.parseNumber (2));
    const listBadKeys = [ 'bool', 'list', 'dict', 'str' ];
    for (let i = 0; i < listBadKeys.length; i++) {
        assert (exchange.safeNumber (inputList, listBadKeys[i]) === undefined);
    }
    assert (exchange.safeNumber2 (inputDict, 'a', 'i') === exchange.parseNumber (1) && exchange.safeNumber2 (inputDict, 'a', 'f') === exchange.parseNumber (0.123) && exchange.safeNumber2 (inputDict, 'a', 'strNumber') === exchange.parseNumber (3) && exchange.safeNumber2 (inputList, 2, 1) === exchange.parseNumber (2));
    assert (exchange.safeNumberN (inputDict, [ 'a', 'b', 'i' ]) === exchange.parseNumber (1) && exchange.safeNumberN (inputDict, [ 'a', 'b', 'f' ]) === exchange.parseNumber (0.123) && exchange.safeNumberN (inputDict, [ 'a', 'b', 'strNumber' ]) === exchange.parseNumber (3) && exchange.safeNumberN (inputList, [ 3, 2, 1 ]) === exchange.parseNumber (2));
    const omitZeroKeys = [ 'zeroNumeric', 'zeroString', 'undefined', 'emptyString' ];
    for (let i = 0; i < omitZeroKeys.length; i++) {
        assert (exchange.safeNumberOmitZero (inputDict, omitZeroKeys[i]) === undefined);
    }
    assert (exchange.safeNumberOmitZero (inputDict, 'floatNumeric') !== undefined && exchange.safeNumberOmitZero (inputDict, 'floatString') !== undefined);
    // safeBool/2/N
    assert (exchange.safeBool (inputDict, 'bool') === true && exchange.safeBool (inputList, 1) === undefined);
    assert (exchange.safeBool2 (inputDict, 'a', 'bool') === true && exchange.safeBool2 (inputList, 2, 1) === undefined);
    assert (exchange.safeBoolN (inputDict, [ 'a', 'b', 'bool' ]) === true && exchange.safeBoolN (inputList, [ 3, 2, 1 ]) === undefined);
}

function testNormalizationShortcuts () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    const trade: Dict = exchange.safeTrade ({ 'price': '2.5', 'amount': '4.1' });
    assert (exchange.safeNumber (trade, 'cost') === 10.25);
    const fee = exchange.safeDict (trade, 'fee');
    assert (exchange.safeNumber (fee, 'cost') === undefined && exchange.safeString (fee, 'currency') === undefined);
    const tradeFees = exchange.safeList (trade, 'fees');
    assert (tradeFees !== undefined && exchange.isEmpty (tradeFees));
    const withFee: Dict = exchange.safeTrade ({ 'cost': '7.5', 'fee': { 'cost': '0.5', 'currency': 'USD' } });
    assert (exchange.safeNumber (withFee, 'cost') === 7.5);
    const singleFee = exchange.safeDict (exchange.safeList (withFee, 'fees'), 0);
    assert (exchange.safeNumber (singleFee, 'cost') === 0.5);
    const order: Dict = exchange.safeOrder ({ 'type': 'market', 'filled': '2', 'average': '3.25', 'trades': [] });
    assert (exchange.safeNumber (order, 'cost') === 6.5 && exchange.safeString (order, 'timeInForce') === 'IOC');
    const orderTrades = exchange.safeList (order, 'trades');
    const orderFees = exchange.safeList (order, 'fees');
    assert (orderTrades !== undefined && orderFees !== undefined && exchange.isEmpty (orderTrades) && exchange.isEmpty (orderFees));
    const triggered: Dict = exchange.safeOrder ({ 'type': 'market', 'triggerPrice': '25.5', 'fee': { 'cost': '1.5' } });
    assert (exchange.safeString (triggered, 'timeInForce') === undefined && exchange.safeNumber (triggered, 'triggerPrice') === 25.5);
    const triggeredFee = exchange.safeDict (exchange.safeList (triggered, 'fees'), 0);
    assert (exchange.safeNumber (triggeredFee, 'cost') === 1.5);
    const ticker: Dict = exchange.safeTicker ({ 'last': '12.5', 'baseVolume': '10', 'symbol': 'BTC/USD' });
    assert (exchange.safeNumber (ticker, 'vwap') === undefined && exchange.safeNumber (ticker, 'last') === 12.5 && exchange.safeString (ticker, 'symbol') === 'BTC/USD');
}

function testCacheSafeCalls () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleex' });
    const arrayCache = new ArrayCache (100);
    arrayCache.append ({ 'symbol': 'BTC/USDT', 'id': 'order1', 'price': 50000 });
    assert (arrayCache.length > 0);
    const arrayCacheByTimestamp = new ArrayCacheByTimestamp (100);
    arrayCacheByTimestamp.append ([ 1000, 50000, 1, 2, 3 ]);
    const arrayCacheByTimestampData = exchange.safeList (arrayCacheByTimestamp, 'Data');
    const cacheByTimestampData = arrayCacheByTimestampData !== undefined ? arrayCacheByTimestampData : arrayCacheByTimestamp;
    assert (cacheByTimestampData.length > 0);
    const arrayCacheBySymbolById = new ArrayCacheBySymbolById (100);
    arrayCacheBySymbolById.append ({ 'symbol': 'ETH/USDT', 'id': 'order2', 'price': 3000 });
    const arrayCacheBySymbolByIdHashmap: Dict = arrayCacheBySymbolById.hashmap;
    const ethOrderBucket = exchange.safeDict (arrayCacheBySymbolByIdHashmap, 'ETH/USDT');
    assert (ethOrderBucket !== undefined && ethOrderBucket['order2'] !== undefined);
    const arrayCacheBySymbolByIdData = exchange.safeList (arrayCacheBySymbolById, 'Data');
    const cacheBySymbolByIdData = arrayCacheBySymbolByIdData !== undefined ? arrayCacheBySymbolByIdData : arrayCacheBySymbolById;
    assert (cacheBySymbolByIdData.length > 0);
    const arrayCacheBySymbolBySide = new ArrayCacheBySymbolBySide ();
    arrayCacheBySymbolBySide.append ({ 'symbol': 'BNB/USDT', 'side': 'buy', 'price': 400 });
    const arrayCacheBySymbolBySideHashmap: Dict = arrayCacheBySymbolBySide.hashmap;
    assert (arrayCacheBySymbolBySideHashmap['BNB/USDT'] !== undefined);
    const arrayCacheBySymbolBySideData = exchange.safeList (arrayCacheBySymbolBySide, 'Data');
    const cacheBySymbolBySideData = arrayCacheBySymbolBySideData !== undefined ? arrayCacheBySymbolBySideData : arrayCacheBySymbolBySide;
    assert (cacheBySymbolBySideData.length > 0);
    const nestedMap = arrayCache.hashmap;
    assert (exchange.safeValue (nestedMap, 'NONEXISTENT') === undefined);
    const tradesMap = { 'BTC/USDT': arrayCache, 'ETH/USDT': arrayCacheBySymbolById };
    const stored = exchange.safeValue (tradesMap, 'BTC/USDT');
    assert (stored !== undefined && stored.hashmap !== undefined);
    const retrievedArrayCacheBySymbolById = exchange.safeValue (tradesMap, 'ETH/USDT');
    assert (retrievedArrayCacheBySymbolById !== undefined && retrievedArrayCacheBySymbolById.hashmap !== undefined);
    assert (exchange.safeValue (tradesMap, 'NONEXISTENT') === undefined);
    const ohlcvInnerMap = { '1m': arrayCacheByTimestamp, '5m': new ArrayCacheByTimestamp (100) };
    const retrievedArrayCacheByTimestamp = exchange.safeValue (ohlcvInnerMap, '1m');
    assert (retrievedArrayCacheByTimestamp !== undefined && retrievedArrayCacheByTimestamp.hashmap !== undefined);
    assert (exchange.safeValue (ohlcvInnerMap, '5m') !== undefined && exchange.safeValue (ohlcvInnerMap, 'NONEXISTENT') === undefined);
    const cacheBySideMap = { 'BTC/USDT': arrayCacheBySymbolBySide };
    const retrievedArrayCacheBySymbolBySide = exchange.safeValue (cacheBySideMap, 'BTC/USDT');
    assert (retrievedArrayCacheBySymbolBySide !== undefined && retrievedArrayCacheBySymbolBySide.hashmap !== undefined);
    assert (exchange.safeValue (cacheBySideMap, 'NONEXISTENT') === undefined);
}

function testSafeMethods () {
    testSafeString ();
    testSafeValue ();
    testSafeDictAndList ();
    testSafeIntegerAndTimestamp ();
    testSafeFloatNumberBool ();
    testCacheSafeCalls ();
    testNormalizationShortcuts ();
}

export default testSafeMethods;
