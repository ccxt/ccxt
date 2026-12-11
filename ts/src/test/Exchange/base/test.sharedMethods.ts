/* eslint no-restricted-syntax: ["error", "FunctionExpression", "WithStatement"] */

import assert from 'assert';
import { Exchange } from "../../../../ccxt.js";
import Precise from '../../../base/Precise.js';
import { OnMaintenance, OperationFailed } from '../../../base/errors.js';
import { Bool, Num, Order, Str } from '../../../base/types.js';

function logTemplate (exchange: Exchange, method: Str, entry: object | undefined) {
    // there are cases when exchange is undefined (eg. base tests)
    const id = (exchange !== undefined) ? exchange.id : 'undefined';
    const methodString = (method !== undefined) ? method : 'undefined';
    const entryString = (exchange !== undefined && entry !== undefined) ? exchange.json (entry) : '';
    return ' <<< ' + id + ' ' + methodString + ' ::: ' + entryString + ' >>> ';
}

function isTemporaryFailure (e: any) {
    return (e instanceof OperationFailed) && (!(e instanceof OnMaintenance));
}

function stringValue (value: any) {
    let stringVal: Str = undefined;
    if (typeof value === 'string') {
        stringVal = value;
    } else if (value === undefined) {
        stringVal = 'undefined';
    } else {
        stringVal = value.toString ();
    }
    return stringVal;
}

function assertType (exchange: Exchange, skippedProperties: object, entry: object, key: string | number, format: object) {
    if (key in skippedProperties) {
        return undefined;
    }
    // because "typeof" string is not transpilable without === 'name', we list them manually at this moment
    const entryKeyVal = exchange.safeValue (entry, key);
    const formatKeyVal = exchange.safeValue (format, key);
    const same_string = (typeof entryKeyVal === 'string') && (typeof formatKeyVal === 'string');
    const same_numeric = (typeof entryKeyVal === 'number') && (typeof formatKeyVal === 'number');
    const same_boolean = ((entryKeyVal === true) || (entryKeyVal === false)) && ((formatKeyVal === true) || (formatKeyVal === false));
    const same_array = Array.isArray (entryKeyVal) && Array.isArray (formatKeyVal);
    // PHP cannot tell an empty dict {} from an empty list [] (both are array()), so isDictionary
    // returns false for an empty {} format marker — accept a dict entry against an empty-array format
    let formatIsEmptyArray = false;
    if (Array.isArray (formatKeyVal)) {
        const formatLen = formatKeyVal.length;
        formatIsEmptyArray = (formatLen === 0);
    }
    const same_object = exchange.isDictionary (entryKeyVal) && (exchange.isDictionary (formatKeyVal) || formatIsEmptyArray);
    const result = (entryKeyVal === undefined) || same_string || same_numeric || same_boolean || same_array || same_object;
    return result;
}

function assertStructure (exchange: Exchange, skippedProperties: object, method: string, entry: object, format: any[] | object, emptyAllowedFor: any[] | undefined = undefined, deep = false) {
    const logText = logTemplate (exchange, method, entry);
    assert (entry !== undefined, 'item is null/undefined' + logText);
    // get all expected & predefined keys for this specific item and ensure thos ekeys exist in parsed structure
    const allowEmptySkips = exchange.safeList (skippedProperties, 'allowNull', []);
    if (emptyAllowedFor !== undefined) {
        emptyAllowedFor = concat (emptyAllowedFor, allowEmptySkips);
    }
    if (Array.isArray (format)) {
        assert (Array.isArray (entry), 'entry is not an array' + logText);
        const realLength = entry.length;
        const expectedLength = format.length;
        assert (realLength === expectedLength, 'entry length is not equal to expected length of ' + expectedLength.toString () + logText);
        for (let i = 0; i < format.length; i++) {
            const emptyAllowedForThisKey = (emptyAllowedFor === undefined) || exchange.inArray (i, emptyAllowedFor);
            const value = entry[i];
            // check when:
            // - it's not inside "allowe empty values" list
            // - it's not undefined
            if ((emptyAllowedForThisKey && (value === undefined)) || (i in skippedProperties)) {
                continue;
            }
            assert (value !== undefined, i.toString () + ' index is expected to have a value' + logText);
            // because of other langs, this is needed for arrays
            const typeAssertion = assertType (exchange, {}, entry, i, format);
            assert (typeAssertion === true, i.toString () + ' index does not have an expected type ' + logText);
        }
    } else {
        assert (exchange.isDictionary (entry), 'entry is not a dict' + logText);
        const entryDict = exchange.extend (entry, {});
        const formatDict = exchange.extend (format, {});
        const keys = Object.keys (formatDict);
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            if (key in skippedProperties) {
                // a skipped key must not be required to exist at all, e.g. prediction
                // market structures are keyed by an outcome handle and omit 'symbol'
                continue;
            }
            assert (key in entryDict, '"' + stringValue (key) + '" key is missing from structure' + logText);
            const emptyAllowedForThisKey = (emptyAllowedFor === undefined) || exchange.inArray (key, emptyAllowedFor);
            const value = entryDict[key];
            // check when:
            // - it's not inside "allowed empty values" list
            // - it's not undefined
            if (emptyAllowedForThisKey && (value === undefined)) {
                continue;
            }
            // if it was in needed keys, then it should have value.
            assert (value !== undefined, '"' + stringValue (key) + '" key is expected to have a value' + logText);
            // add exclusion for info key, as it can be any type
            if (key !== 'info') {
                const typeAssertion = assertType (exchange, {}, entry, key, format);
                assert (typeAssertion === true, '"' + stringValue (key) + '" key is neither undefined, neither of expected type' + logText);
                if (deep) {
                    if (exchange.isDictionary (value) || Array.isArray (value)) {
                        assertStructure (exchange, skippedProperties, method, value, formatDict[key], emptyAllowedFor, deep);
                    }
                }
            }
        }
    }
}

function assertTimestamp (exchange: Exchange, skippedProperties: object, method: string, entry: object, nowToCheck: any = undefined, keyNameOrIndex : string | number = 'timestamp', allowNull : boolean = true) {
    const logText = logTemplate (exchange, method, entry);
    const skipValue = exchange.safeValue (skippedProperties, keyNameOrIndex);
    if (skipValue !== undefined) {
        return; // skipped
    }
    const isDateTimeObject = typeof keyNameOrIndex === 'string';
    if (isDateTimeObject) {
        const entryDict = exchange.extend (entry, {});
        assert ((keyNameOrIndex in entryDict), 'timestamp key "' + keyNameOrIndex + '" is missing from structure' + logText);
    } else {
        // if index was provided (mostly from fetchOHLCV) then we check if it exists, as mandatory
        assert (!(exchange.safeValue (entry, keyNameOrIndex) === undefined), 'timestamp index ' + stringValue (keyNameOrIndex) + ' is undefined' + logText);
    }
    const ts = exchange.safeValue (entry, keyNameOrIndex);
    assert (ts !== undefined || allowNull, 'timestamp is null' + logText);
    if (ts !== undefined) {
        assert (typeof ts === 'number', 'timestamp is not numeric' + logText);
        assert (Number.isInteger (ts), 'timestamp should be an integer' + logText);
        const tsInt = exchange.parseToInt (ts);
        const minTs = 1230940800000; // 03 Jan 2009 - first block
        const maxTs = 2147483648000; // 19 Jan 2038 - max int
        assert (tsInt > minTs, 'timestamp is impossible to be before ' + minTs.toString () + ' (03.01.2009)' + logText); // 03 Jan 2009 - first block
        assert (tsInt < maxTs, 'timestamp more than ' + maxTs.toString () + ' (19.01.2038)' + logText); // 19 Jan 2038 - int32 overflows // 7258118400000  -> Jan 1 2200
        if (nowToCheck !== undefined) {
            const maxMsOffset = 60000; // 1 min
            const nowInt = exchange.parseToInt (nowToCheck);
            assert (tsInt < nowInt + maxMsOffset, 'returned item timestamp (' + exchange.iso8601 (ts) + ') is ahead of the current time (' + exchange.iso8601 (nowToCheck) + ')' + logText);
        }
    }
}

function assertTimestampAndDatetime (exchange: Exchange, skippedProperties: object, method: string, entry: object, nowToCheck: any = undefined, keyNameOrIndex : any = 'timestamp', allowNull : boolean = true) {
    const logText = logTemplate (exchange, method, entry);
    const skipValue = exchange.safeValue (skippedProperties, keyNameOrIndex);
    if (skipValue !== undefined) {
        return;
    }
    assertTimestamp (exchange, skippedProperties, method, entry, nowToCheck, keyNameOrIndex);
    const isDateTimeObject = typeof keyNameOrIndex === 'string';
    // only in case if the entry is a dictionary, thus it must have 'timestamp' & 'datetime' string keys
    if (isDateTimeObject) {
        // we also test 'datetime' here because it's certain sibling of 'timestamp'
        const entryDict = exchange.extend (entry, {});
        assert (('datetime' in entryDict), '"datetime" key is missing from structure' + logText);
        const dt = entryDict['datetime'];
        assert (dt !== undefined || allowNull, 'timestamp is null' + logText);
        if (dt !== undefined) {
            assert (typeof dt === 'string', '"datetime" key does not have a string value' + logText);
            // there are exceptional cases, like getting microsecond-targeted string '2022-08-08T22:03:19.014680Z', so parsed unified timestamp, which carries only 13 digits (millisecond precision) can not be stringified back to microsecond accuracy, causing the bellow assertion to fail
            //    assert (dt === exchange.iso8601 (entry['timestamp']))
            // so, we have to compare with millisecond accururacy
            const dtParsed = exchange.parse8601 (dt);
            const tsMs = exchange.safeInteger (entry, 'timestamp');
            if (dtParsed === undefined) {
                assert (false, 'datetime is not parseable: ' + dt + logText);
            }
            if (tsMs !== undefined) {
                const diff = Math.abs (dtParsed - tsMs);
                if (diff >= 500) { // tolerate up to 500ms skew // TODO: dont know if this is a proper solution
                    const dtParsedString = exchange.iso8601 (dtParsed);
                    const dtEntryString = exchange.iso8601 (tsMs);
                    assert (false, 'datetime is not iso8601 of timestamp:' + dtParsedString + '(string) != ' + dtEntryString + '(from ts)' + logText);
                }
            }
        }
    }
}

function assertCurrencyCode (exchange: Exchange, skippedProperties: object, method: string, entry: object, actualCode: Str, expectedCode: Str = undefined, allowNull: boolean = true) {
    if (('currency' in skippedProperties) || ('currencyIdAndCode' in skippedProperties)) {
        return;
    }
    const logText = logTemplate (exchange, method, entry);
    assert (actualCode !== undefined || allowNull, 'currency code is null' + logText);
    if (actualCode !== undefined) {
        assert (typeof actualCode === 'string', 'currency code should be either undefined or a string' + logText);
        assert ((actualCode in exchange.currencies), 'currency code ("' + actualCode + '") should be present in exchange.currencies' + logText);
        if (expectedCode !== undefined) {
            assert (actualCode === expectedCode, 'currency code in response ("' + stringValue (actualCode) + '") should be equal to expected code ("' + stringValue (expectedCode) + '")' + logText);
        }
    }
}

function assertValidCurrencyIdAndCode (exchange: Exchange, skippedProperties: object, method: string, entry: object, currencyId: Str, currencyCode: Str, allowNull: boolean = true) {
    // this is exclusive exceptional key name to be used in `skip-tests.json`, to skip check for currency id and code
    if (('currency' in skippedProperties) || ('currencyIdAndCode' in skippedProperties)) {
        return;
    }
    const logText = logTemplate (exchange, method, entry);
    const undefinedValues = currencyId === undefined && currencyCode === undefined;
    const definedValues = currencyId !== undefined && currencyCode !== undefined;
    assert (undefinedValues || definedValues, 'currencyId and currencyCode should be either both defined or both undefined' + logText);
    assert (definedValues || allowNull, 'currency code and id is not defined' + logText);
    if (definedValues) {
        // check by code
        const currencyByCode = exchange.currency (currencyCode);
        assert (currencyByCode['id'] === currencyId, 'currencyId "' + stringValue (currencyId) + '" does not match currency id from instance: "' + stringValue (currencyByCode['id']) + '"' + logText);
        // check by id
        const currencyById = exchange.safeCurrency (currencyId);
        assert (currencyById['code'] === currencyCode, 'currencyCode ' + stringValue (currencyCode) + ' does not match currency of id: ' + stringValue (currencyId) + logText);
    }
}

function assertSymbol (exchange: Exchange, skippedProperties: object, method: string, entry: object, key: string | number, expectedSymbol: Str = undefined, allowNull: boolean = true) {
    if (key in skippedProperties) {
        return;
    }
    const logText = logTemplate (exchange, method, entry);
    const actualSymbol = exchange.safeString (entry, key);
    if (actualSymbol !== undefined) {
        assert (typeof actualSymbol === 'string', 'symbol should be either undefined or a string' + logText);
        // todo fix: temporarily we remove check "symbol in exchange.markets" from here because some exchanges & methods return symbols that are not present in exchange.markets
        // assertSymbolInMarkets (exchange, skippedProperties, method, actualSymbol);
    }
    if (expectedSymbol !== undefined) {
        assert (actualSymbol === expectedSymbol, 'symbol in response ("' + stringValue (actualSymbol) + '") should be equal to expected symbol ("' + stringValue (expectedSymbol) + '")' + logText);
    }
    const definedValues = actualSymbol !== undefined && expectedSymbol !== undefined;
    assert (definedValues || allowNull, 'symbols are not defined' + logText);
}

function assertSymbolInMarkets (exchange: Exchange, skippedProperties: object, method: string, symbol: string) {
    const logText = logTemplate (exchange, method, {});
    assert ((exchange.markets !== undefined) && (symbol in exchange.markets), 'symbol should be present in exchange.symbols' + logText);
}

function assertGreater (exchange: Exchange, skippedProperties: object, method: string, entry: object, key: string | number, compareTo: string, allowNull: boolean = true) {
    if (key in skippedProperties) {
        return;
    }
    const logText = logTemplate (exchange, method, entry);
    const value = exchange.safeString (entry, key);
    assert (value !== undefined || allowNull, 'value is null' + logText);
    if (value !== undefined) {
        assert (Precise.stringGt (value, compareTo), stringValue (key) + ' key (with a value of ' + stringValue (value) + ') was expected to be > ' + stringValue (compareTo) + logText);
    }
}

function assertGreaterOrEqual (exchange: Exchange, skippedProperties: object, method: Str, entry: object, key: string | number, compareTo: Str, allowNull: boolean = true) {
    if (key in skippedProperties) {
        return;
    }
    const logText = logTemplate (exchange, method, entry);
    const value = exchange.safeString (entry, key);
    assert (value !== undefined || allowNull, 'value is null' + logText);
    if (value !== undefined && compareTo !== undefined) {
        assert (Precise.stringGe (value, compareTo), stringValue (key) + ' key (with a value of ' + stringValue (value) + ') was expected to be >= ' + stringValue (compareTo) + logText);
    }
}

function assertLess (exchange: Exchange, skippedProperties: object, method: string, entry: object, key: string | number, compareTo: string, allowNull: boolean = true) {
    if (key in skippedProperties) {
        return;
    }
    const logText = logTemplate (exchange, method, entry);
    const value = exchange.safeString (entry, key);
    assert (value !== undefined || allowNull, 'value is null' + logText);
    if (value !== undefined && compareTo !== undefined) {
        assert (Precise.stringLt (value, compareTo), stringValue (key) + ' key (with a value of ' + stringValue (value) + ') was expected to be < ' + stringValue (compareTo) + logText);
    }
}

function assertLessOrEqual (exchange: Exchange, skippedProperties: object, method: Str, entry: object, key: string | number, compareTo: Str, allowNull: boolean = true) {
    if (key in skippedProperties) {
        return;
    }
    const logText = logTemplate (exchange, method, entry);
    const value = exchange.safeString (entry, key);
    assert (value !== undefined || allowNull, 'value is null' + logText);
    if (value !== undefined && compareTo !== undefined) {
        assert (Precise.stringLe (value, compareTo), stringValue (key) + ' key (with a value of ' + stringValue (value) + ') was expected to be <= ' + stringValue (compareTo) + logText);
    }
}

function assertEqual (exchange: Exchange, skippedProperties: object, method: string, entry: object, key: string | number, compareTo: string, allowNull: boolean = true) {
    if (key in skippedProperties) {
        return;
    }
    const logText = logTemplate (exchange, method, entry);
    const value = exchange.safeString (entry, key);
    assert (value !== undefined || allowNull, 'value is null' + logText);
    if (value !== undefined && compareTo !== undefined) {
        assert (Precise.stringEq (value, compareTo), stringValue (key) + ' key (with a value of ' + stringValue (value) + ') was expected to be equal to ' + stringValue (compareTo) + logText);
    }
}

function assertUnifiedNetworkCode (exchange: Exchange, skippedProperties: object, method: string, entry: object, networkCode: Str) {
    // returned network codes must be the unified code, never one of its aliases (e.g. ERC20, not ETH)
    if (('network' in skippedProperties) || (networkCode === undefined)) {
        return;
    }
    const logText = logTemplate (exchange, method, entry);
    const unifiedCode = exchange.safeString (exchange.networkAliases, networkCode, networkCode);
    assert (unifiedCode === networkCode, 'network code ' + networkCode + ' is an alias, expected the unified code ' + unifiedCode + logText);
}

function assertNonEqual (exchange: Exchange, skippedProperties: object, method: string, entry: object, key: string | number, compareTo: string, allowNull: boolean = true) {
    if (key in skippedProperties) {
        return;
    }
    const logText = logTemplate (exchange, method, entry);
    const value = exchange.safeString (entry, key);
    assert (value !== undefined || allowNull, 'value is null' + logText);
    if (value !== undefined) {
        assert (!Precise.stringEq (value, compareTo), stringValue (key) + ' key (with a value of ' + stringValue (value) + ') was expected not to be equal to ' + stringValue (compareTo) + logText);
    }
}

function assertInArray (exchange: Exchange, skippedProperties: object, method: string, entry: object | undefined, key: string | number, expectedArray: any[], allowNull: boolean = true) {
    if (key in skippedProperties) {
        return;
    }
    const logText = logTemplate (exchange, method, entry);
    const value = exchange.safeValue (entry, key);
    assert (value !== undefined || allowNull, 'value is null' + logText);
    // todo: remove undefined check
    if (value !== undefined) {
        const stingifiedArrayValue = exchange.json (expectedArray); // don't use expectedArray.join (','), as it bugs in other languages, if values are bool, undefined or etc..
        assert (exchange.inArray (value, expectedArray), '"' + stringValue (key) + '" key (value "' + stringValue (value) + '") is not from the expected list : [' + stingifiedArrayValue + ']' + logText);
    }
}

function assertFeeStructure (exchange: Exchange, skippedProperties: object, method: string, entry: object, key: string | number, allowNull: boolean = true) {
    const logText = logTemplate (exchange, method, entry);
    const keyString = stringValue (key);
    if (Number.isInteger (key)) {
        assert (Array.isArray (entry), 'fee container is expected to be an array' + logText);
        assert (exchange.parseToInt (key) < entry.length, 'fee key ' + keyString + ' was expected to be present in entry' + logText);
    } else {
        assert (exchange.isDictionary (entry), 'fee container is expected to be a dict' + logText);
        const entryDict = exchange.extend (entry, {});
        assert (key in entryDict, 'fee key "' + key + '" was expected to be present in entry' + logText);
    }
    const feeValue = exchange.safeValue (entry, key);
    assert (feeValue !== undefined || allowNull, 'fee object is null' + logText);
    // todo: remove undefined check to make stricter
    if (feeValue !== undefined) {
        const feeObject = exchange.safeDict (entry, key, {});
        assert ('cost' in feeObject, keyString + ' fee object should contain "cost" key' + logText);
        if (feeObject['cost'] === undefined) {
            return; // todo: remove undefined check to make stricter
        }
        assert (typeof feeObject['cost'] === 'number', keyString + ' "cost" must be numeric type' + logText);
        // assertGreaterOrEqual (exchange, skippedProperties, method, feeObject, 'cost', '0'); // fee might be negative in the case of a rebate or reward
        assert ('currency' in feeObject, '"' + keyString + '" fee object should contain "currency" key' + logText);
        assertCurrencyCode (exchange, skippedProperties, method, entry, feeObject['currency']);

    }
}

function assertTimestampOrder (exchange: Exchange, method: Str, codeOrSymbol: string, items: any[], ascending = true) {
    for (let i = 0; i < items.length; i++) {
        if (i > 0) {
            const currentItem = exchange.safeDict (items, i - 1, {});
            const nextItem = exchange.safeDict (items, i, {});
            const currentTs = exchange.safeInteger (currentItem, 'timestamp');
            const nextTs = exchange.safeInteger (nextItem, 'timestamp');
            if (currentTs !== undefined && nextTs !== undefined) {
                const ascendingOrDescending = ascending ? 'ascending' : 'descending';
                const comparison = ascending ? (currentTs <= nextTs) : (currentTs >= nextTs);
                assert (comparison, exchange.id + ' ' + method + ' ' + stringValue (codeOrSymbol) + ' must return a ' + ascendingOrDescending + ' sorted array of items by timestamp, but ' + currentTs.toString () + ' is opposite with its next ' + nextTs.toString () + ' ' + exchange.json (items));
            }
        }
    }
}

function assertInteger (exchange: Exchange, skippedProperties: object, method: string, entry: object, key: string | number, allowNull: boolean = true) {
    if (key in skippedProperties) {
        return;
    }
    const logText = logTemplate (exchange, method, entry);
    if (entry !== undefined) {
        const value = exchange.safeValue (entry, key);
        assert (value !== undefined || allowNull, 'value is null' + logText);
        if (value !== undefined) {
            const isInteger = Number.isInteger (value);
            assert (isInteger, '"' + stringValue (key) + '" key (value "' + stringValue (value) + '") is not an integer' + logText);
        }
    }
}

function checkPrecisionAccuracy (exchange: Exchange, skippedProperties: object, method: string, entry: object, key: string | number) {
    if (key in skippedProperties) {
        return;
    }
    if (exchange.isTickPrecision ()) {
        // TICK_SIZE should be above zero
        assertGreater (exchange, skippedProperties, method, entry, key, '0');
        // the below array of integers are inexistent tick-sizes (theoretically technically possible, but not in real-world cases), so in our case, such values probably indicate an incorrectly implemented tick-sizes calculation, so we throw error
        const decimalNumbers = [ '2', '3', '4', '5', '6', '7', '8', '9', '11', '12', '13', '14', '15', '16' ];
        if (key === 'amount' && 'precisionAmountAbnormal' in skippedProperties) {
            return;
        }
        for (let i = 0; i < decimalNumbers.length; i++) {
            const num = decimalNumbers[i];
            const numStr = num;
            assertNonEqual (exchange, skippedProperties, method, entry, key, numStr);
        }
    } else {
        // todo: significant-digits return doubles from `this.parseNumber`, so for now can't assert against integer atm
        // assertInteger (exchange, skippedProperties, method, entry, key); // should be integer
        assertLessOrEqual (exchange, skippedProperties, method, entry, key, '18'); // should be under 18 decimals
        assertGreaterOrEqual (exchange, skippedProperties, method, entry, key, '-8'); // in real-world cases, there would not be less than that
    }
}

async function fetchBestBidAsk (exchange: any, method: string, symbol: string) {
    const logText = logTemplate (exchange, method, {});
    // find out best bid/ask price
    let bestBid: Num = undefined;
    let bestAsk: Num = undefined;

    let usedMethod: Str = undefined;
    if ((exchange.has['fetchOrderBook'] !== undefined) && (exchange.has['fetchOrderBook'] !== false)) {
        usedMethod = 'fetchOrderBook';
        const orderbook = await exchange.fetchOrderBook (symbol);
        const bids = exchange.safeList (orderbook, 'bids');
        const asks = exchange.safeList (orderbook, 'asks');
        const bestBidArray = exchange.safeList (bids, 0);
        const bestAskArray = exchange.safeList (asks, 0);
        bestBid = exchange.safeNumber (bestBidArray, 0);
        bestAsk = exchange.safeNumber (bestAskArray, 0);
    } else if ((exchange.has['fetchBidsAsks'] !== undefined) && (exchange.has['fetchBidsAsks'] !== false)) {
        usedMethod = 'fetchBidsAsks';
        const tickers = await exchange.fetchBidsAsks ([ symbol ]);
        const ticker = exchange.safeDict (tickers, symbol);
        bestBid = exchange.safeNumber (ticker, 'bid');
        bestAsk = exchange.safeNumber (ticker, 'ask');
    } else if ((exchange.has['fetchTicker'] !== undefined) && (exchange.has['fetchTicker'] !== false)) {
        usedMethod = 'fetchTicker';
        const ticker = await exchange.fetchTicker (symbol);
        bestBid = exchange.safeNumber (ticker, 'bid');
        bestAsk = exchange.safeNumber (ticker, 'ask');
    } else if ((exchange.has['fetchTickers'] !== undefined) && (exchange.has['fetchTickers'] !== false)) {
        usedMethod = 'fetchTickers';
        const tickers = await exchange.fetchTickers ([ symbol ]);
        const ticker = exchange.safeDict (tickers, symbol);
        bestBid = exchange.safeNumber (ticker, 'bid');
        bestAsk = exchange.safeNumber (ticker, 'ask');
    }
    //
    assert (bestBid !== undefined && bestAsk !== undefined, logText + ' ' +  exchange.id + ' could not get best bid/ask for ' + symbol + ' using ' + usedMethod + ' while testing ' + method);
    return [ bestBid, bestAsk ];
}

async function fetchOrder (exchange: any, symbol: Str, orderId: Str, skippedProperties: any) {
    let fetchedOrder: Order | undefined = undefined;
    const originalId = orderId;
    // set 'since' to 5 minute ago for optimal results
    const sinceTime = exchange.milliseconds () - 1000 * 60 * 5;
    // iterate
    const methods_singular = [ 'fetchOrder', 'fetchOpenOrder', 'fetchClosedOrder', 'fetchCanceledOrder' ];
    for (let i = 0; i < methods_singular.length; i++) {
        const singularFetchName = methods_singular[i];
        if ((exchange.has[singularFetchName] !== undefined) && (exchange.has[singularFetchName] !== false)) {
            const currentOrder = await exchange[singularFetchName] (originalId, symbol);
            // if there is an id inside the order, it means the order was fetched successfully
            if (exchange.safeString (currentOrder, 'id') === originalId) {
                fetchedOrder = currentOrder;
                break;
            }
        }
    }
    //
    // search through plural methods
    if (fetchedOrder === undefined) {
        const methods_plural = [ 'fetchOrders', 'fetchOpenOrders', 'fetchClosedOrders', 'fetchCanceledOrders' ];
        for (let i = 0; i < methods_plural.length; i++) {
            const pluralFetchName = methods_plural[i];
            if ((exchange.has[pluralFetchName] !== undefined) && (exchange.has[pluralFetchName] !== false)) {
                const ordersRaw = await exchange[pluralFetchName] (symbol, sinceTime);
                const orders = exchange.safeList ({ 'orders': ordersRaw }, 'orders', []);
                let found = false;
                for (let j = 0; j < orders.length; j++) {
                    const currentOrder = exchange.safeDict (orders, j);
                    if (exchange.safeString (currentOrder, 'id') === originalId) {
                        fetchedOrder = currentOrder;
                        found = true;
                        break;
                    }
                }
                if (found) {
                    break;
                }
            }
        }
    }
    return fetchedOrder;
}

function assertOrderState (exchange: any, skippedProperties: any, method: string, order: any, assertedStatus: string, strictCheck: boolean) {
    // note, `strictCheck` is `true` only from "fetchOrder" cases
    const logText = logTemplate (exchange, method, order);
    const msg = 'order should be ' + assertedStatus + ', but it was not asserted' + logText;
    const filled = exchange.safeString (order, 'filled');
    const amount = exchange.safeString (order, 'amount');
    // shorthand variables
    const status = exchange.safeString (order, 'status');
    const statusUndefined = (status === undefined);
    const statusOpen = (status === 'open');
    const statusClosed = (status === 'closed');
    const statusClanceled = (status === 'canceled');
    const filledDefined = (filled !== undefined);
    const amountDefined = (amount !== undefined);
    let condition: Bool = undefined;
    //
    // ### OPEN STATUS
    //
    // if strict check, then 'status' must be 'open' and filled amount should be less then whole order amount
    const strictOpen = statusOpen && (filledDefined && amountDefined && filled < amount);
    // if non-strict check, then accept & ignore undefined values
    const nonstrictOpen = (statusOpen || statusUndefined) && ((!filledDefined || !amountDefined) || Precise.stringLt (filled, amount));
    // check
    if (assertedStatus === 'open') {
        condition = strictCheck ? strictOpen : nonstrictOpen;
        assert (condition, msg);
        return;
    }
    //
    // ### CLOSED STATUS
    //
    // if strict check, then 'status' must be 'closed' and filled amount should be equal to the whole order amount
    const closedStrict = statusClosed && (filledDefined && amountDefined && Precise.stringEq (filled, amount));
    // if non-strict check, then accept & ignore undefined values
    const closedNonStrict = (statusClosed || statusUndefined) && ((!filledDefined || !amountDefined) || Precise.stringEq (filled, amount));
    // check
    if (assertedStatus === 'closed') {
        condition = strictCheck ? closedStrict : closedNonStrict;
        assert (condition, msg);
        return;
    }
    //
    // ### CANCELED STATUS
    //
    // if strict check, then 'status' must be 'canceled' and filled amount should be less then whole order amount
    const canceledStrict = statusClanceled && (filledDefined && amountDefined && Precise.stringLt (filled, amount));
    // if non-strict check, then accept & ignore undefined values
    const canceledNonStrict = (statusClanceled || statusUndefined) && ((!filledDefined || !amountDefined) || Precise.stringLt (filled, amount));
    // check
    if (assertedStatus === 'canceled') {
        condition = strictCheck ? canceledStrict : canceledNonStrict;
        assert (condition, msg);
        return;
    }
    //
    // ### CLOSED_or_CANCELED STATUS
    //
    if (assertedStatus === 'closed_or_canceled') {
        condition = strictCheck ? (closedStrict || canceledStrict) : (closedNonStrict || canceledNonStrict);
        assert (condition, msg);
        return;
    }
}

function getActiveMarkets (exchange: any, includeUnknown = true) {
    const filteredActive = exchange.filterBy (exchange.markets, 'active', true);
    if (includeUnknown) {
        const filteredUndefined = exchange.filterBy (exchange.markets, 'active', undefined);
        return exchange.arrayConcat (filteredActive, filteredUndefined);
    }
    return filteredActive;
}

function removeProxyOptions (exchange: Exchange, skippedProperties: object) {
    const proxyUrl = exchange.checkProxyUrlSettings ();
    const [ httpProxy, httpsProxy, socksProxy ] = exchange.checkProxySettings ();
    // because of bug in transpiled, about `.proxyUrl` being transpiled into `.proxy_url`, we have to use this workaround
    exchange.setProperty (exchange, 'proxyUrl', undefined);
    exchange.setProperty (exchange, 'proxy_url', undefined);
    exchange.setProperty (exchange, 'httpProxy', undefined);
    exchange.setProperty (exchange, 'http_proxy', undefined);
    exchange.setProperty (exchange, 'httpsProxy', undefined);
    exchange.setProperty (exchange, 'https_proxy', undefined);
    exchange.setProperty (exchange, 'socksProxy', undefined);
    exchange.setProperty (exchange, 'socks_proxy', undefined);
    return [ proxyUrl, httpProxy, httpsProxy, socksProxy ];
}

function setProxyOptions (exchange: Exchange, skippedProperties: object, proxyUrl: Str, httpProxy: Str, httpsProxy: Str, socksProxy: Str) {
    exchange.proxyUrl = proxyUrl;
    exchange.httpProxy = httpProxy;
    exchange.httpsProxy = httpsProxy;
    exchange.socksProxy = socksProxy;
}

function concat (a: any[] | undefined = undefined, b: any[] | undefined = undefined) {
    // we use this method temporarily, because of ast-transpiler issue across langs
    if (a === undefined) {
        return b;
    } else if (b === undefined) {
        return a;
    } else {
        const result: any[] = [];
        for (let i = 0; i < a.length; i++) {
            result.push (a[i]);
        }
        for (let j = 0; j < b.length; j++) {
            result.push (b[j]);
        }
        return result;
    }
}

function assertDictionaryResponse (exchange: Exchange, method: string, response: any, hint: Str = undefined) {
    // php cannot distinguish an empty dict from an empty list, both are a plain array
    // there, so an empty array response is shape indeterminate and accepted, observed
    // as false positive FAILs in the live tests on https://github.com/ccxt/ccxt/pull/29696
    let isEmptyArrayResponse = false;
    if (Array.isArray (response)) {
        const responseLength = response.length;
        isEmptyArrayResponse = (responseLength === 0);
    }
    let hintText = '';
    if (hint !== undefined) {
        hintText = ' ' + hint;
    }
    assert (exchange.isDictionary (response) || isEmptyArrayResponse, exchange.id + ' ' + method + hintText + ' must return a dict. ' + exchange.json (response));
}

function assertNonEmtpyArray (exchange: Exchange, skippedProperties: object, method: string, entry: any[] | object, hint: Str = undefined) {
    let logText = logTemplate (exchange, method, entry);
    if (hint !== undefined) {
        logText = logText + ' ' + hint;
    }
    assert (Array.isArray (entry), 'response is expected to be an array' + logText);
    if (!('emptyResponse' in skippedProperties)) {
        return;
    }
    assert (entry.length > 0, 'response is expected to be a non-empty array' + logText + ' (add "emptyResponse" in skip-tests.json to skip this check)');
}

function assertRoundMinuteTimestamp (exchange: Exchange, skippedProperties: object, method: string, entry: any[] | object, key: string | number) {
    if (key in skippedProperties) {
        return;
    }
    const logText = logTemplate (exchange, method, entry);
    const ts = exchange.safeString (entry, key);
    assert (Precise.stringMod (ts, '60000') === '0', 'timestamp should be a multiple of 60 seconds (1 minute)' + logText);
}

function deepEqual (exchange: Exchange, a: any, b: any) {
    return exchange.jsonStringifyWithNull (a) === exchange.jsonStringifyWithNull (b);
}

function assertDeepEqual (exchange: Exchange, skippedProperties: any, method: string, a: any, b: any) {
    const logText = logTemplate (exchange, method, {});
    assert (deepEqual (exchange, a, b), 'two dicts do not match: ' + exchange.jsonStringifyWithNull (a) + ' != ' + exchange.jsonStringifyWithNull (b) + logText);
}

function exchangeProp (exchange: Exchange, key: string, defaultValue: any = undefined) {
    const value = exchange.getProperty (exchange, key.toString ());
    if (value !== undefined) {
        return value;
    }
    // try UpperCase key also, for other langs
    const keyUpper = exchange.capitalize (key.toString ());
    return exchange.getProperty (exchange, keyUpper, defaultValue);
}

function tickerExceptionNeedsOhlcv (ex: any, exchange: Exchange, ticker: any): boolean {
    // pure helper (no awaits): files under test/Exchange/base transpile into a single
    // sync-flavored php shared by both lanes, so the actual fetchOHLCV await must live
    // in the per-lane callers - this tells them whether the probe is needed
    const eMessage: string = exchange.exceptionMessage (ex, false); // typed string so the php transpile uses mb_strpos, not in_array
    if (eMessage.indexOf ('percentage should be above') >= 0 || eMessage.indexOf ('percentage should be below') >= 0) {
        const symbol: Str = exchange.safeString (ticker, 'symbol');
        if (symbol !== undefined) {
            if ((exchange.markets !== undefined) && (symbol in exchange.markets)) {
                if (exchange.featureValue (symbol, 'fetchOHLCV') !== undefined) {
                    return true;
                }
            }
        }
    }
    return false;
}

function validateTickerExceptionForPercentage (ex: any, exchange: Exchange, ticker: any, ohlcv: any = undefined) {
    // only skip cases of "too far price" when it's the first day of listing, otherwise rethrow abnormality
    // pure (no awaits) for the sync-shared php transpile - the ohlcv candles, when needed
    // per tickerExceptionNeedsOhlcv, are fetched by the per-lane caller and passed in
    const eMessage: string = exchange.exceptionMessage (ex, false); // typed string so the php transpile uses mb_strpos, not in_array
    if (eMessage.indexOf ('percentage should be above') >= 0 || eMessage.indexOf ('percentage should be below') >= 0) {
        const symbol = exchange.safeString (ticker, 'symbol');
        if (symbol !== undefined) {
            // if it's not in markets, then maybe newly added symbol, so can can compromise there
            if ((exchange.markets === undefined) || !(symbol in exchange.markets)) {
                return;
            }
            if (ohlcv !== undefined) {
                const ohlcvList = exchange.safeList ({ 'ohlcv': ohlcv }, 'ohlcv', []);
                const ohlcvLength = ohlcvList.length;
                if (ohlcvLength <= 1) {
                    // if only 1 day of listing, then allow it
                    return;
                }
            }
        }
    }
    assert (eMessage === '', eMessage); // trigger error
}

function assertAmountPriceCost (exchange: Exchange, skippedProperties: any, method: string, symbol: string, entry: any, amountKey: string | number, priceKey: string | number, costKey: string | number) {
    const logText = logTemplate (exchange, method, entry);
    // check `cost, amount, price` correlation
    const market = exchange.market (exchange.safeString ({ 's': symbol }, 's', symbol)); // fix for golang transpilation
    if (!exchange.inArray (market['type'], [ 'spot', 'swap', 'future' ]) || !exchange.inArray (market['subType'], [ undefined, 'linear' ])) {
        // atm, skip inverse contracts (todo)
        return;
    }
    const amount = exchange.safeString (entry, amountKey);
    // let consider contractSize too for non-spot markets
    let amountWithContractSize: Str = amount;
    if (market['spot'] === false) {
        const contractSize = exchange.safeString (market, 'contractSize', '1'); // todo: handle missing contractSize better
        amountWithContractSize = Precise.stringMul (amount, contractSize);
    }
    const price = exchange.safeString (entry, priceKey);
    const cost = exchange.safeString (entry, costKey);
    const amountCalculated = Precise.stringDiv (cost, price);
    const compareResult = Precise.stringAbs (Precise.stringSub (amountWithContractSize, amountCalculated));
    // if exact calculation is correct
    if (!Precise.stringEq (compareResult, '0')) {
        // todo: only tick precision for now
        if (!exchange.isTickPrecision ()) {
            return;
        }
        // else we need to know the amountPrecision, so we would pass the test if the remainder is less than amountPrecision
        const precision = market['precision'];
        const amountPrecision = exchange.safeString (precision, 'amount');
        // todo: amountPrecision = (contractSize !== undefined) ? Precise.stringMul (amountPrecision, contractSize) : amountPrecision;
        assert (amountPrecision !== undefined, 'amount precision is not defined, you might add "amountPriceCost" in skips' + logText);
        // rounding loss more than then half of the market.precision.amount is not tolerable
        const amountPrecisionHalf = Precise.stringDiv (amountPrecision, '2');
        const isValid = Precise.stringLt (compareResult, amountPrecisionHalf);
        assert (isValid, 'cost & amount & price math is not correct' + logText);
    }
}

export default {
    exchangeProp,
    deepEqual,
    assertDeepEqual,
    logTemplate,
    isTemporaryFailure,
    assertTimestamp,
    assertTimestampAndDatetime,
    assertStructure,
    assertSymbol,
    assertSymbolInMarkets,
    assertCurrencyCode,
    assertInArray,
    assertFeeStructure,
    assertTimestampOrder,
    assertGreater,
    assertGreaterOrEqual,
    assertLess,
    assertLessOrEqual,
    assertEqual,
    assertNonEqual,
    assertUnifiedNetworkCode,
    assertInteger,
    checkPrecisionAccuracy,
    fetchBestBidAsk,
    fetchOrder,
    assertOrderState,
    assertValidCurrencyIdAndCode,
    assertType,
    removeProxyOptions,
    setProxyOptions,
    assertNonEmtpyArray,
    assertDictionaryResponse,
    assertRoundMinuteTimestamp,
    concat,
    getActiveMarkets,
    assertAmountPriceCost,
    tickerExceptionNeedsOhlcv,
    validateTickerExceptionForPercentage,
};
