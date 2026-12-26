// AUTO_TRANSPILE_ENABLED



import assert from 'assert';
import ccxt from '../../../ccxt.js';
import { ArrayCache, ArrayCacheByTimestamp, ArrayCacheBySymbolById, ArrayCacheBySymbolBySide } from '../../base/ws/Cache.js';
import type { Dict } from '../../base/types.js';

function equals (a: any, b: any) {
    // does not check if b has more properties than a
    // eslint-disable-next-line no-restricted-syntax
    for (const prop of Object.keys (a)) {
        if (a[prop] !== b[prop]) {
            return false;
        }
    }
    return true;
}

function helperDefaultInputDict () {
    return {
        'i': 1,
        'f': 0.123,
        'bool': true,
        'list': [ 1, 2, 3 ],
        'dict': { 'a': 1 },
        'listOfDicts': [ { 'a': 1 } ],
        'str': 'heLlo',
        'strNumber': '3',
        'zeroNumeric': 0,
        'zeroString': '0',
        'undefined': undefined,
        'emptyString': '',
        'randomList': [ 'Hi', 4 ],
        'floatNumeric': 0.123,
        'floatString': '0.123',
        'longInt': 123456789012345,
        'tiny': 0.5,
        'largeInt': 1000000000000000,
    };
}

function testSafeString () {

    const exchange = new ccxt.Exchange ({
        'id': 'sampleex',
    });

    const inputDict = helperDefaultInputDict ();
    const inputList = [ 'Hi', 2 ];

    // safeString
    assert (exchange.safeString (inputDict, 'i') === '1', 'safeString failed for integer');
    assert (exchange.safeString (inputDict, 'f') === '0.123', 'safeString failed for float');
    assert (exchange.safeString (inputDict, 'bool') === undefined, 'safeString failed for boolean');
    assert (exchange.safeString (inputDict, 'list') === undefined, 'safeString failed for list');
    assert (exchange.safeString (inputDict, 'dict') === undefined, 'safeString failed for dict');
    assert (exchange.safeString (inputDict, 'str') === 'heLlo', 'safeString failed for string');
    assert (exchange.safeString (inputDict, 'strNumber') === '3', 'safeString failed for string number');
    assert (exchange.safeString (inputDict, 'zeroNumeric') === '0', 'safeString failed for zero numeric');
    assert (exchange.safeString (inputDict, 'zeroString') === '0', 'safeString failed for zero string');
    assert (exchange.safeString (inputDict, 'undefined') === undefined, 'safeString failed for undefined');
    assert (exchange.safeString (inputDict, 'emptyString') === undefined, 'safeString failed for empty string');
    assert (exchange.safeString (inputList, 0) === 'Hi', 'safeString failed for list element');
    assert (exchange.safeString (inputDict, 'floatNumeric') === '0.123', 'safeString failed for float numeric');
    assert (exchange.safeString (inputDict, 'floatString') === '0.123', 'safeString failed for float string');
    assert (exchange.safeString (inputDict, 'longInt') === '123456789012345', 'safeString failed for long integer');
    // With defaults
    assert (exchange.safeString (inputDict, 'nonexistent', 'MiXed_Case') === 'MiXed_Case', 'safeString failed for nonexistent key with default');
    // the below fails in other langs
    // // @ts-expect-error
    // assert (exchange.safeString (inputDict, 'nonexistent', 1) === 1, 'safeString failed for nonexistent key with default integer');
    // // @ts-expect-error
    // assert (exchange.safeString (inputDict, 'nonexistent', true) === true, 'safeString failed for nonexistent key with default bool');
    // // @ts-expect-error
    // assert (exchange.safeString (inputDict, 'nonexistent', 0.2) === 0.2 , 'safeString failed for nonexistent key with default float');
    

    // safeString2
    assert (exchange.safeString2 (inputDict, 'a', 'i') === '1');
    assert (exchange.safeString2 (inputDict, 'a', 'f') === '0.123');
    assert (exchange.safeString2 (inputDict, 'a', 'str') === 'heLlo');
    assert (exchange.safeString2 (inputDict, 'a', 'strNumber') === '3');
    assert (exchange.safeString2 (inputList, 2, 0) === 'Hi');
    assert (exchange.safeString2 (inputList, 2, 'emptyString') === undefined);

    // safeStringN
    assert (exchange.safeStringN (inputDict, [ 'a', 'b', 'i' ]) === '1');
    assert (exchange.safeStringN (inputDict, [ 'a', 'b', 'f' ]) === '0.123');
    assert (exchange.safeStringN (inputDict, [ 'a', 'b', 'str' ]) === 'heLlo');
    assert (exchange.safeStringN (inputDict, [ 'a', 'b', 'strNumber' ]) === '3');
    assert (exchange.safeStringN (inputDict, [ 'a', 'b', 'emptyString' ]) === undefined);
    assert (exchange.safeStringN (inputList, [ 3, 2, 0 ]) === 'Hi');
    // With defaults
    assert (exchange.safeStringN (inputDict, [ 'a', 'b', 'nonexistent' ], 'MiXed_Case') === 'MiXed_Case');

    // safeStringLower
    assert (exchange.safeStringLower (inputDict, 'i') === '1');
    assert (exchange.safeStringLower (inputDict, 'f') === '0.123');
    assert (exchange.safeStringLower (inputDict, 'str') === 'hello');
    assert (exchange.safeStringLower (inputDict, 'strNumber') === '3');
    assert (exchange.safeStringLower (inputDict, 'emptyString') === undefined);
    assert (exchange.safeStringLower (inputList, 0) === 'hi');
    // With defaults
    assert (exchange.safeStringLower (inputDict, 'nonexistent', 'MiXed_Case') === 'MiXed_Case');

    // safeStringLower2testSafeString
    assert (exchange.safeStringLower2 (inputDict, 'a', 'i') === '1');
    assert (exchange.safeStringLower2 (inputDict, 'a', 'f') === '0.123');
    assert (exchange.safeStringLower2 (inputDict, 'a', 'str') === 'hello');
    assert (exchange.safeStringLower2 (inputDict, 'a', 'strNumber') === '3');
    assert (exchange.safeStringLower2 (inputDict, 'a', 'emptyString') === undefined);
    assert (exchange.safeStringLower2 (inputList, 2, 0) === 'hi');
    // With defaults
    assert (exchange.safeStringLower2 (inputDict, 'a', 'nonexistent', 'MiXed_Case') === 'MiXed_Case');

    // safeStringLowerN
    assert (exchange.safeStringLowerN (inputDict, [ 'a', 'b', 'i' ]) === '1');
    assert (exchange.safeStringLowerN (inputDict, [ 'a', 'b', 'f' ]) === '0.123');
    assert (exchange.safeStringLowerN (inputDict, [ 'a', 'b', 'str' ]) === 'hello');
    assert (exchange.safeStringLowerN (inputDict, [ 'a', 'b', 'emptyString' ]) === undefined);
    assert (exchange.safeStringLowerN (inputDict, [ 'a', 'b', 'strNumber' ]) === '3');
    assert (exchange.safeStringLowerN (inputList, [ 3, 2, 0 ]) === 'hi');
    // With defaults
    assert (exchange.safeStringLowerN (inputDict, [ 'a', 'b', 'nonexistent' ], 'MiXed_Case') === 'MiXed_Case');

    // safeStringUpper
    assert (exchange.safeStringUpper (inputDict, 'i') === '1');
    assert (exchange.safeStringUpper (inputDict, 'f') === '0.123');
    assert (exchange.safeStringUpper (inputDict, 'str') === 'HELLO');
    assert (exchange.safeStringUpper (inputDict, 'strNumber') === '3');
    assert (exchange.safeStringUpper (inputDict, 'emptyString') === undefined);
    assert (exchange.safeStringUpper (inputList, 0) === 'HI');
    // With defaults
    assert (exchange.safeStringUpper (inputDict, 'nonexistent', 'MiXed_Case') === 'MiXed_Case');

    // safeStringUpper2
    assert (exchange.safeStringUpper2 (inputDict, 'a', 'i') === '1');
    assert (exchange.safeStringUpper2 (inputDict, 'a', 'f') === '0.123');
    assert (exchange.safeStringUpper2 (inputDict, 'a', 'str') === 'HELLO');
    assert (exchange.safeStringUpper2 (inputDict, 'a', 'emptyString') === undefined);
    assert (exchange.safeStringUpper2 (inputDict, 'a', 'strNumber') === '3');
    assert (exchange.safeStringUpper2 (inputList, 2, 0) === 'HI');
    // With defaults
    assert (exchange.safeStringUpper2 (inputDict, 'a', 'nonexistent', 'MiXed_Case') === 'MiXed_Case');

    // safeStringUpperN
    assert (exchange.safeStringUpperN (inputDict, [ 'a', 'b', 'i' ]) === '1');
    assert (exchange.safeStringUpperN (inputDict, [ 'a', 'b', 'f' ]) === '0.123');
    assert (exchange.safeStringUpperN (inputDict, [ 'a', 'b', 'str' ]) === 'HELLO');
    assert (exchange.safeStringUpperN (inputDict, [ 'a', 'b', 'emptyString' ]) === undefined);
    assert (exchange.safeStringUpperN (inputDict, [ 'a', 'b', 'strNumber' ]) === '3');
    assert (exchange.safeStringUpperN (inputList, [ 3, 2, 0 ]) === 'HI');
    // With defaults
    assert (exchange.safeStringUpperN (inputDict, [ 'a', 'b', 'nonexistent' ], 'MiXed_Case') === 'MiXed_Case');
}

function testSafeValue () {

    const exchange = new ccxt.Exchange ({
        'id': 'sampleex',
    });

    const inputDict = helperDefaultInputDict ();
    const inputList = [ 'Hi', 2 ];
    
    const compareDict = {
        'a': 1,
    };

    const compareList = [ 1, 2, 3 ];

    
    // safeValue
    assert (exchange.safeValue (inputDict, 'i') === 1);
    assert (exchange.safeValue (inputDict, 'f') === 0.123);
    assert (exchange.safeValue (inputDict, 'bool') === true);
    assert (equals (exchange.safeValue (inputDict, 'list'), compareList));
    let dictObject = exchange.safeValue (inputDict, 'dict');
    assert (equals (dictObject, compareDict));
    assert (exchange.safeValue (inputDict, 'str') === 'heLlo');
    assert (exchange.safeValue (inputDict, 'strNumber') === '3');
    assert (exchange.safeValue (inputList, 0) === 'Hi');

    // safeValue2
    assert (exchange.safeValue2 (inputDict, 'a', 'i') === 1);
    assert (exchange.safeValue2 (inputDict, 'a', 'f') === 0.123);
    assert (exchange.safeValue2 (inputDict, 'a', 'bool') === true);
    assert (equals (exchange.safeValue2 (inputDict, 'a', 'list'), compareList));
    dictObject = exchange.safeValue2 (inputDict, 'a', 'dict');
    assert (equals (dictObject, compareDict));
    assert (exchange.safeValue2 (inputDict, 'a', 'str') === 'heLlo');
    assert (exchange.safeValue2 (inputDict, 'a', 'strNumber') === '3');
    assert (exchange.safeValue2 (inputList, 2, 0) === 'Hi');

    // safeValueN
    assert (exchange.safeValueN (inputDict, [ 'a', 'b', 'i' ]) === 1);
    assert (exchange.safeValueN (inputDict, [ 'a', 'b', 'f' ]) === 0.123);
    assert (exchange.safeValueN (inputDict, [ 'a', 'b', 'bool' ]) === true);
    assert (equals (exchange.safeValueN (inputDict, [ 'a', 'b', 'list' ]), compareList));
    dictObject = exchange.safeValueN (inputDict, [ 'a', 'b', 'dict' ]);
    assert (equals (dictObject, compareDict));
    assert (exchange.safeValueN (inputDict, [ 'a', 'b', 'str' ]) === 'heLlo');
    assert (exchange.safeValueN (inputDict, [ 'a', 'b', 'strNumber' ]) === '3');
    assert (exchange.safeValueN (inputList, [ 3, 2, 0 ]) === 'Hi');
}

function testSafeDict () {

    const exchange = new ccxt.Exchange ({
        'id': 'sampleex',
    });

    const inputDict = helperDefaultInputDict ();
    const inputList = [ 'Hi', 2 ];
    const compareDict = {
        'a': 1,
    };

    // safeDict
    let dictObject = exchange.safeDict (inputDict, 'dict');
    assert (equals (dictObject, compareDict));
    let listObject = exchange.safeDict (inputDict, 'list');
    assert (listObject === undefined);
    assert (exchange.safeDict (inputList, 1) === undefined);

    // safeDict2
    dictObject = exchange.safeDict2 (inputDict, 'a', 'dict');
    assert (equals (dictObject, compareDict));
    listObject = exchange.safeDict2 (inputDict, 'a', 'list');
    assert (listObject === undefined);
    // @ts-expect-error
    assert (exchange.safeDict2 (inputList, 2, 1) === undefined);

    // safeDictN
    dictObject = exchange.safeDictN (inputDict, [ 'a', 'b', 'dict' ]);
    assert (equals (dictObject, compareDict));
    listObject = exchange.safeDictN (inputDict, [ 'a', 'b', 'list' ]);
    assert (listObject === undefined);
    assert (exchange.safeDictN (inputList, [ 3, 2, 1 ]) === undefined);
}

function testSafeList () {

    const exchange = new ccxt.Exchange ({
        'id': 'sampleex',
    });

    const inputDict = helperDefaultInputDict ();
    const inputList = [ 'Hi', 2 ];

    // safeList
    assert (exchange.safeList (inputDict, 'dict') === undefined);
    assert (exchange.safeList (inputList, 1) === undefined);
    const arrayOfDicts = exchange.safeList (inputDict, 'listOfDicts');
    assert (equals ((arrayOfDicts as any[])[0], { 'a': 1 }));

    // safeList2
    assert (exchange.safeList2 (inputDict, 'a', 'dict') === undefined);
    // @ts-expect-error
    assert (exchange.safeList2 (inputList, 2, 1) === undefined);

    // safeListN
    assert (exchange.safeListN (inputDict, [ 'a', 'b', 'dict' ]) === undefined);
    assert (exchange.safeListN (inputList, [ 3, 2, 1 ]) === undefined);
}

function testSafeInteger () {

    const exchange = new ccxt.Exchange ({
        'id': 'sampleex',
    });
    
    // safeInteger
    const inputDict = helperDefaultInputDict ();
    const inputList = [ 'Hi', 2 ];
    const factor = 10;

    assert (exchange.safeInteger (inputDict, 'i') === 1);
    assert (exchange.safeInteger (inputDict, 'f') === 0);
    assert (exchange.safeInteger (inputDict, 'strNumber') === 3);
    assert (exchange.safeInteger (inputList, 1) === 2);

    // safeInteger2
    assert (exchange.safeInteger2 (inputDict, 'a', 'i') === 1);
    assert (exchange.safeInteger2 (inputDict, 'a', 'f') === 0);
    assert (exchange.safeInteger2 (inputDict, 'a', 'strNumber') === 3);
    assert (exchange.safeInteger2 (inputList, 2, 1) === 2);

    // safeIntegerN
    assert (exchange.safeIntegerN (inputDict, [ 'a', 'b', 'i' ]) === 1);
    assert (exchange.safeIntegerN (inputDict, [ 'a', 'b', 'f' ]) === 0);
    assert (exchange.safeIntegerN (inputDict, [ 'a', 'b', 'strNumber' ]) === 3);
    assert (exchange.safeIntegerN (inputList, [ 3, 2, 1 ]) === 2);

    // safeIntegerOmitZero
    assert (exchange.safeIntegerOmitZero (inputDict, 'i') === 1);
    assert (exchange.safeIntegerOmitZero (inputDict, 'f') === undefined);
    assert (exchange.safeIntegerOmitZero (inputDict, 'strNumber') === 3);
    assert (exchange.safeIntegerOmitZero (inputList, 1) === 2);

    // safeIntegerProduct
    assert (exchange.safeIntegerProduct (inputDict, 'i', factor) === 10);
    assert (exchange.safeIntegerProduct (inputDict, 'f', factor) === 1); // NB the result is 1
    assert (exchange.safeIntegerProduct (inputDict, 'strNumber', factor) === 30);
    assert (exchange.safeIntegerProduct (inputList, 1, factor) === 20);
    assert (exchange.safeIntegerProduct (inputDict, 'longInt', 0.000001) === 123456789);
    assert (exchange.safeIntegerProduct (inputDict, 'inexistent', 0.000001, 123456789) === 123456789);
    // regression: 0.5 * 0.000001 is 5e-7, the product is rendered in exponential notation and the old parseInt-based truncation returned 5 instead of 0
    assert (exchange.safeIntegerProduct (inputDict, 'tiny', 0.000001) === 0);
    // a product of 1e18 stays within fixed notation (no exponential form) and fits signed int64 range in non-JS target languages
    assert (exchange.safeIntegerProduct (inputDict, 'largeInt', 1000) === 1000000000000000000);

    // safeIntegerProduct2
    assert (exchange.safeIntegerProduct2 (inputDict, 'a', 'i', factor) === 10);
    assert (exchange.safeIntegerProduct2 (inputDict, 'a', 'f', factor) === 1); // NB the result is 1
    assert (exchange.safeIntegerProduct2 (inputDict, 'a', 'strNumber', factor) === 30);
    assert (exchange.safeIntegerProduct2 (inputList, 2, 1, factor) === 20);
    assert (exchange.safeIntegerProduct2 (inputDict, 'a', 'tiny', 0.000001) === 0);
    assert (exchange.safeIntegerProduct2 (inputDict, 'a', 'largeInt', 1000) === 1000000000000000000);

    // safeIntegerProductN
    assert (exchange.safeIntegerProductN (inputDict, [ 'a', 'b', 'i' ], factor) === 10);
    assert (exchange.safeIntegerProductN (inputDict, [ 'a', 'b', 'f' ], factor) === 1); // NB the result is 1
    assert (exchange.safeIntegerProductN (inputDict, [ 'a', 'b', 'strNumber' ], factor) === 30);
    assert (exchange.safeIntegerProductN (inputList, [ 3, 2, 1 ], factor) === 20);
    assert (exchange.safeIntegerProductN (inputDict, [ 'a', 'b', 'tiny' ], 0.000001) === 0);
    assert (exchange.safeIntegerProductN (inputDict, [ 'a', 'b', 'largeInt' ], 1000) === 1000000000000000000);
}

function testSafeTimestamp () {

    const exchange = new ccxt.Exchange ({
        'id': 'sampleex',
    });

    const inputDict = helperDefaultInputDict ();
    const inputList = [ 'Hi', 2 ];
    
    // safeTimestamp
    assert (exchange.safeTimestamp (inputDict, 'i') === 1000);
    assert (exchange.safeTimestamp (inputDict, 'f') === 123);
    assert (exchange.safeTimestamp (inputDict, 'strNumber') === 3000);
    assert (exchange.safeTimestamp (inputList, 1) === 2000);
    // 1e15 seconds multiplied by 1000 is 1e18 ms, the largest timestamp product every language represents exactly
    assert (exchange.safeTimestamp (inputDict, 'largeInt') === 1000000000000000000);

    // safeTimestamp2
    assert (exchange.safeTimestamp2 (inputDict, 'a', 'i') === 1000);
    assert (exchange.safeTimestamp2 (inputDict, 'a', 'f') === 123);
    assert (exchange.safeTimestamp2 (inputDict, 'a', 'strNumber') === 3000);
    assert (exchange.safeTimestamp2 (inputList, 2, 1) === 2000);
    assert (exchange.safeTimestamp2 (inputDict, 'a', 'largeInt') === 1000000000000000000);

    // safeTimestampN
    assert (exchange.safeTimestampN (inputDict, [ 'a', 'b', 'i' ]) === 1000);
    assert (exchange.safeTimestampN (inputDict, [ 'a', 'b', 'f' ]) === 123);
    assert (exchange.safeTimestampN (inputDict, [ 'a', 'b', 'strNumber' ]) === 3000);
    assert (exchange.safeTimestampN (inputList, [ 3, 2, 1 ]) === 2000);
    assert (exchange.safeTimestampN (inputDict, [ 'a', 'b', 'largeInt' ]) === 1000000000000000000);
}

function testSafeFloat () {

    const exchange = new ccxt.Exchange ({
        'id': 'sampleex',
    });
    
    const inputDict = helperDefaultInputDict ();
    const inputList = [ 'Hi', 2 ];

    // safeFloat
    // @ts-expect-error
    assert (exchange.safeFloat (inputDict, 'i') === parseFloat (1));
    assert (exchange.safeFloat (inputDict, 'f') === 0.123);
    // @ts-expect-error
    assert (exchange.safeFloat (inputDict, 'strNumber') === parseFloat (3));
    // @ts-expect-error
    assert (exchange.safeFloat (inputList, 1) === parseFloat (2));

    // safeFloat2
    // @ts-expect-error
    assert (exchange.safeFloat2 (inputDict, 'a', 'i') === parseFloat (1));
    assert (exchange.safeFloat2 (inputDict, 'a', 'f') === 0.123);
    // @ts-expect-error
    assert (exchange.safeFloat2 (inputDict, 'a', 'strNumber') === parseFloat (3));
    // @ts-expect-error
    assert (exchange.safeFloat2 (inputList, 2, 1) === parseFloat (2));

    // safeFloatN
    // @ts-expect-error
    assert (exchange.safeFloatN (inputDict, [ 'a', 'b', 'i' ]) === parseFloat (1));
    assert (exchange.safeFloatN (inputDict, [ 'a', 'b', 'f' ]) === 0.123);
    // @ts-expect-error
    assert (exchange.safeFloatN (inputDict, [ 'a', 'b', 'strNumber' ]) === parseFloat (3));
    // @ts-expect-error
    assert (exchange.safeFloatN (inputList, [ 3, 2, 1 ]) === parseFloat (2));

    // safeFloat - negative paths (missing key, empty string, non-numeric string, undefined container)
    assert (exchange.safeFloat (inputDict, 'nonexistent') === undefined, 'safeFloat failed for missing key');
    assert (exchange.safeFloat (inputDict, 'nonexistent', 5) === 5, 'safeFloat failed for missing key with default');
    assert (exchange.safeFloat (inputDict, 'emptyString') === undefined, 'safeFloat failed for empty string');
    assert (exchange.safeFloat (inputDict, 'str') === undefined, 'safeFloat failed for non-numeric string');
    assert (exchange.safeFloat (inputDict, 'undefined') === undefined, 'safeFloat failed for None value');
    assert (exchange.safeFloat (undefined, 'i') === undefined, 'safeFloat failed for undefined container');
    assert (exchange.safeFloat (undefined, 'i', 7) === 7, 'safeFloat failed for undefined container with default');
    assert (exchange.safeFloat (inputList, 5) === undefined, 'safeFloat failed for out-of-range list index');

    // safeFloat2 - negative paths
    assert (exchange.safeFloat2 (inputDict, 'nonexistent', 'nonexistent2') === undefined, 'safeFloat2 failed for missing keys');
    assert (exchange.safeFloat2 (inputDict, 'nonexistent', 'str') === undefined, 'safeFloat2 failed for missing then non-numeric');
    assert (exchange.safeFloat2 (inputDict, 'nonexistent', 'emptyString') === undefined, 'safeFloat2 failed for missing then empty string');
    assert (exchange.safeFloat2 (inputDict, 'nonexistent', 'nonexistent2', 9) === 9, 'safeFloat2 failed for missing keys with default');
    assert (exchange.safeFloat2 (undefined, 'i', 'f') === undefined, 'safeFloat2 failed for undefined container');

    // safeFloatN - negative paths
    assert (exchange.safeFloatN (inputDict, [ 'a', 'b', 'nonexistent' ]) === undefined, 'safeFloatN failed for missing keys');
    assert (exchange.safeFloatN (inputDict, [ 'a', 'b', 'emptyString' ]) === undefined, 'safeFloatN failed for empty string');
    assert (exchange.safeFloatN (inputDict, [ 'a', 'b', 'str' ]) === undefined, 'safeFloatN failed for non-numeric string');
    assert (exchange.safeFloatN (inputDict, [ 'a', 'b', 'nonexistent' ], 11) === 11, 'safeFloatN failed for missing keys with default');
    assert (exchange.safeFloatN (undefined, [ 'a', 'b', 'i' ]) === undefined, 'safeFloatN failed for undefined container');
    assert (exchange.safeFloatN (inputList, [ 5, 6 ]) === undefined, 'safeFloatN failed for out-of-range list indices');
}

function testSafeNumber () {

    const exchange = new ccxt.Exchange ({
        'id': 'sampleex',
    });
    const inputDict = helperDefaultInputDict ();
    const inputList = [ 'Hi', 2 ];
    
    // safeNumber
    assert (exchange.safeNumber (inputDict, 'i') === exchange.parseNumber (1));
    assert (exchange.safeNumber (inputDict, 'f') === exchange.parseNumber (0.123));
    assert (exchange.safeNumber (inputDict, 'strNumber') === exchange.parseNumber (3));
    assert (exchange.safeNumber (inputList, 1) === exchange.parseNumber (2));
    assert (exchange.safeNumber (inputList, 'bool') === undefined);
    assert (exchange.safeNumber (inputList, 'list') === undefined);
    assert (exchange.safeNumber (inputList, 'dict') === undefined);
    assert (exchange.safeNumber (inputList, 'str') === undefined);
    // non-numeric strings are not zero
    assert (exchange.safeNumber (inputDict, 'str') === undefined);
    assert (exchange.safeNumber (inputDict, 'str', 1.5) === 1.5);

    // safeNumber2
    assert (exchange.safeNumber2 (inputDict, 'a', 'i') === exchange.parseNumber (1));
    assert (exchange.safeNumber2 (inputDict, 'a', 'f') === exchange.parseNumber (0.123));
    assert (exchange.safeNumber2 (inputDict, 'a', 'strNumber') === exchange.parseNumber (3));
    assert (exchange.safeNumber2 (inputList, 2, 1) === exchange.parseNumber (2));

    // safeNumberN
    assert (exchange.safeNumberN (inputDict, [ 'a', 'b', 'i' ]) === exchange.parseNumber (1));
    assert (exchange.safeNumberN (inputDict, [ 'a', 'b', 'f' ]) === exchange.parseNumber (0.123));
    assert (exchange.safeNumberN (inputDict, [ 'a', 'b', 'strNumber' ]) === exchange.parseNumber (3));
    assert (exchange.safeNumberN (inputList, [ 3, 2, 1 ]) === exchange.parseNumber (2));

    // safeNumberOmitZero
    assert (exchange.safeNumberOmitZero (inputDict, 'zeroNumeric') === undefined);
    assert (exchange.safeNumberOmitZero (inputDict, 'zeroString') === undefined);
    assert (exchange.safeNumberOmitZero (inputDict, 'undefined') === undefined);
    assert (exchange.safeNumberOmitZero (inputDict, 'emptyString') === undefined);
    assert (exchange.safeNumberOmitZero (inputDict, 'floatNumeric') !== undefined);
    assert (exchange.safeNumberOmitZero (inputDict, 'floatString') !== undefined);
    // tbd assert (exchange.safeNumberOmitZero (inputDict, 'bool') === undefined);
    // tbd assert (exchange.safeNumberOmitZero (inputDict, 'str') === undefined);
}

function testSafeBool () {

    const exchange = new ccxt.Exchange ({
        'id': 'sampleex',
    });
    
    const inputDict = helperDefaultInputDict ();
    const inputList = [ 'Hi', 2 ];

    // safeBool
    assert (exchange.safeBool (inputDict, 'bool') === true);
    assert (exchange.safeBool (inputList, 1) === undefined);

    // safeBool2
    assert (exchange.safeBool2 (inputDict, 'a', 'bool') === true);
    assert (exchange.safeBool2 (inputList, 2, 1) === undefined);

    // safeBoolN
    assert (exchange.safeBoolN (inputDict, [ 'a', 'b', 'bool' ]) === true);
    assert (exchange.safeBoolN (inputList, [ 3, 2, 1 ]) === undefined);
}

function testNormalizationShortcuts () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    const tradeInput = { 'price': '2.5', 'amount': '4.1' };
    const trade: Dict = exchange.safeTrade (tradeInput);
    assert (exchange.safeNumber (trade, 'cost') === 10.25);
    const fee = exchange.safeDict (trade, 'fee');
    // Typed wrappers may represent an empty fee as null.
    assert (exchange.safeNumber (fee, 'cost') === undefined);
    assert (exchange.safeString (fee, 'currency') === undefined);
    const tradeFees = exchange.safeList (trade, 'fees');
    assert (tradeFees !== undefined);
    assert (exchange.isEmpty (tradeFees));
    const withFeeInput = { 'cost': '7.5', 'fee': { 'cost': '0.5', 'currency': 'USD' } };
    const withFee: Dict = exchange.safeTrade (withFeeInput);
    assert (exchange.safeNumber (withFee, 'cost') === 7.5);
    const fees = exchange.safeList (withFee, 'fees');
    const singleFee = exchange.safeDict (fees, 0);
    assert (exchange.safeNumber (singleFee, 'cost') === 0.5);
    const orderInput = { 'type': 'market', 'filled': '2', 'average': '3.25', 'trades': [] };
    const order: Dict = exchange.safeOrder (orderInput);
    assert (exchange.safeNumber (order, 'cost') === 6.5);
    assert (exchange.safeString (order, 'timeInForce') === 'IOC');
    const orderTrades = exchange.safeList (order, 'trades');
    const orderFees = exchange.safeList (order, 'fees');
    assert (orderTrades !== undefined);
    assert (orderFees !== undefined);
    assert (exchange.isEmpty (orderTrades));
    assert (exchange.isEmpty (orderFees));
    const triggeredInput = { 'type': 'market', 'triggerPrice': '25.5', 'fee': { 'cost': '1.5' } };
    const triggered: Dict = exchange.safeOrder (triggeredInput);
    assert (exchange.safeString (triggered, 'timeInForce') === undefined);
    assert (exchange.safeNumber (triggered, 'triggerPrice') === 25.5);
    const triggeredFees = exchange.safeList (triggered, 'fees');
    const triggeredFee = exchange.safeDict (triggeredFees, 0);
    assert (exchange.safeNumber (triggeredFee, 'cost') === 1.5);
    const tickerInput = { 'last': '12.5', 'baseVolume': '10', 'symbol': 'BTC/USD' };
    const ticker: Dict = exchange.safeTicker (tickerInput);
    assert (exchange.safeNumber (ticker, 'vwap') === undefined);
    assert (exchange.safeNumber (ticker, 'last') === 12.5);
    assert (exchange.safeString (ticker, 'symbol') === 'BTC/USD');
}

function testCacheSafeCalls () {

    const exchange = new ccxt.Exchange ({
        'id': 'sampleex',
    });

    // init array cache tests
    // Test cache types - ArrayCache
    const arrayCache = new ArrayCache (100);
    arrayCache.append ({ 'symbol': 'BTC/USDT', 'id': 'order1', 'price': 50000 });
    assert (arrayCache.length > 0);

    // Test cache types - ArrayCacheByTimestamp
    const arrayCacheByTimestamp = new ArrayCacheByTimestamp (100);
    arrayCacheByTimestamp.append ([ 1000, 50000, 1, 2, 3 ]);
    const arrayCacheByTimestampData = exchange.safeList (arrayCacheByTimestamp, 'Data');
    const cacheByTimestampData = arrayCacheByTimestampData !== undefined ? arrayCacheByTimestampData : arrayCacheByTimestamp;
    assert (cacheByTimestampData.length > 0);

    // Test cache types - ArrayCacheBySymbolById
    const arrayCacheBySymbolById = new ArrayCacheBySymbolById (100);
    arrayCacheBySymbolById.append ({ 'symbol': 'ETH/USDT', 'id': 'order2', 'price': 3000 });
    // Use direct property access for object attributes
    const arrayCacheBySymbolByIdHashmap: Dict = arrayCacheBySymbolById.hashmap;
    const ethOrderBucket = exchange.safeDict (arrayCacheBySymbolByIdHashmap, 'ETH/USDT');
    assert (ethOrderBucket !== undefined);
    assert (ethOrderBucket['order2'] !== undefined);
    const arrayCacheBySymbolByIdData = exchange.safeList (arrayCacheBySymbolById, 'Data');
    const cacheBySymbolByIdData = arrayCacheBySymbolByIdData !== undefined ? arrayCacheBySymbolByIdData : arrayCacheBySymbolById;
    assert (cacheBySymbolByIdData.length > 0);

    // Test cache types - ArrayCacheBySymbolBySide
    const arrayCacheBySymbolBySide = new ArrayCacheBySymbolBySide ();
    arrayCacheBySymbolBySide.append ({ 'symbol': 'BNB/USDT', 'side': 'buy', 'price': 400 });
    // Use direct property access for object attributes
    const arrayCacheBySymbolBySideHashmap: Dict = arrayCacheBySymbolBySide.hashmap;
    assert (arrayCacheBySymbolBySideHashmap['BNB/USDT'] !== undefined);
    const arrayCacheBySymbolBySideData = exchange.safeList (arrayCacheBySymbolBySide, 'Data');
    const cacheBySymbolBySideData = arrayCacheBySymbolBySideData !== undefined ? arrayCacheBySymbolBySideData : arrayCacheBySymbolBySide;
    assert (cacheBySymbolBySideData.length > 0);

    // Test map[string]map[string]interface{} (ArrayCache.hashmap)
    // Use direct property access for object attributes
    const arrayCacheHashmapDirect = arrayCache.hashmap;
    const nestedMap = arrayCacheHashmapDirect;
    assert (exchange.safeValue (nestedMap, 'NONEXISTENT') === undefined);
    // Test map[string]*ArrayCache (Trades structure)
    const tradesMap = {
        'BTC/USDT': arrayCache,
        'ETH/USDT': arrayCacheBySymbolById,
    };
    const stored = exchange.safeValue (tradesMap, 'BTC/USDT');
    assert (stored !== undefined);
    // Use direct property access for hashmap (object attribute)
    const retrievedArrayCacheHashmap = stored.hashmap;
    assert (retrievedArrayCacheHashmap !== undefined);
    const retrievedArrayCacheBySymbolById = exchange.safeValue (tradesMap, 'ETH/USDT');
    assert (retrievedArrayCacheBySymbolById !== undefined);
    // Use direct property access for hashmap (object attribute)
    const retrievedArrayCacheBySymbolByIdHashmap = retrievedArrayCacheBySymbolById.hashmap;
    assert (retrievedArrayCacheBySymbolByIdHashmap !== undefined);
    assert (exchange.safeValue (tradesMap, 'NONEXISTENT') === undefined);

    // Test map[string]*ArrayCacheByTimestamp (Ohlcvs inner structure)
    const ohlcvInnerMap = {
        '1m': arrayCacheByTimestamp,
        '5m': new ArrayCacheByTimestamp (100),
    };
    const retrievedArrayCacheByTimestamp = exchange.safeValue (ohlcvInnerMap, '1m');
    assert (retrievedArrayCacheByTimestamp !== undefined);
    // Use direct property access for object attributes
    const retrievedArrayCacheByTimestampHashmap = retrievedArrayCacheByTimestamp.hashmap;
    assert (retrievedArrayCacheByTimestampHashmap !== undefined);
    assert (exchange.safeValue (ohlcvInnerMap, '5m') !== undefined);
    assert (exchange.safeValue (ohlcvInnerMap, 'NONEXISTENT') === undefined);

    // Test map[string]*ArrayCacheBySymbolBySide
    const cacheBySideMap = {
        'BTC/USDT': arrayCacheBySymbolBySide,
    };
    const retrievedArrayCacheBySymbolBySide = exchange.safeValue (cacheBySideMap, 'BTC/USDT');
    assert (retrievedArrayCacheBySymbolBySide !== undefined);
    const retrievedArrayCacheBySymbolBySideHashmap = retrievedArrayCacheBySymbolBySide.hashmap;
    assert (retrievedArrayCacheBySymbolBySideHashmap !== undefined);
    assert (exchange.safeValue (cacheBySideMap, 'NONEXISTENT') === undefined);
}

function testSafeMethods () {
    testSafeString ();
    testSafeValue ();
    testSafeDict ();
    testSafeList ();
    testSafeInteger ();
    testSafeTimestamp ();
    testSafeFloat ();
    testSafeNumber ();
    testSafeBool ();
    testCacheSafeCalls ();
    testNormalizationShortcuts ();
}

export default testSafeMethods;
