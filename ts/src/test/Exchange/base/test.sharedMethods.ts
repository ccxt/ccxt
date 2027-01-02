/* eslint no-restricted-syntax: ["error", "FunctionExpression", "WithStatement"] */

import assert from 'assert';
import { Exchange } from "../../../../ccxt.js";
import Precise from '../../../base/Precise.js';
import { OnMaintenance, OperationFailed } from '../../../base/errors.js';
import { Bool, Num, Order, Str } from '../../../base/types.js';

function logTemplate (exchange: Exchange, method: Str, entry: object | undefined) {
    const id = (exchange !== undefined) ? exchange.id : 'undefined';
    const methodString = (method !== undefined) ? method : 'undefined';
    const entryString = (exchange !== undefined && entry !== undefined) ? exchange.json (entry) : '';
    return ' <<< ' + id + ' ' + methodString + ' ::: ' + entryString + ' >>> ';
}

function isTemporaryFailure (e: any) {
    return (e instanceof OperationFailed) && (!(e instanceof OnMaintenance));
}

function stringValue (value: any) {
    if (typeof value === 'string') {
        return value;
    }
    return (value === undefined) ? 'undefined' : value.toString ();
}

function assertType (exchange: Exchange, skippedProperties: object, entry: object, key: string | number, format: object) {
    if (key in skippedProperties) {
        return undefined;
    }
    const entryKeyVal = exchange.safeValue (entry, key);
    const formatKeyVal = exchange.safeValue (format, key);
    const same_string = (typeof entryKeyVal === 'string') && (typeof formatKeyVal === 'string');
    const same_numeric = (typeof entryKeyVal === 'number') && (typeof formatKeyVal === 'number');
    const same_boolean = ((entryKeyVal === true) || (entryKeyVal === false)) && ((formatKeyVal === true) || (formatKeyVal === false));
    const same_array = Array.isArray (entryKeyVal) && Array.isArray (formatKeyVal);
    let formatIsEmptyArray = false;
    if (Array.isArray (formatKeyVal)) {
        const formatLen = formatKeyVal.length;
        formatIsEmptyArray = (formatLen === 0);
    }
    const same_object = exchange.isDictionary (entryKeyVal) && (exchange.isDictionary (formatKeyVal) || formatIsEmptyArray);
    return (entryKeyVal === undefined) || same_string || same_numeric || same_boolean || same_array || same_object;
}

function assertStructure (exchange: Exchange, skippedProperties: object, method: string, entry: object, format: any[] | object, emptyAllowedFor: any[] | undefined = undefined, deep = false) {
    const logText = logTemplate (exchange, method, entry);
    assert (entry !== undefined, 'item is null/undefined' + logText);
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
            if ((emptyAllowedForThisKey && (value === undefined)) || (i in skippedProperties)) {
                continue;
            }
            assert (value !== undefined, i.toString () + ' index is expected to have a value' + logText);
            assert (assertType (exchange, {}, entry, i, format) === true, i.toString () + ' index does not have an expected type ' + logText);
        }
    } else {
        assert (exchange.isDictionary (entry), 'entry is not a dict' + logText);
        const entryDict = exchange.extend (entry, {});
        const formatDict = exchange.extend (format, {});
        const keys = Object.keys (formatDict);
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            if (key in skippedProperties) {
                continue;
            }
            assert (key in entryDict, '"' + stringValue (key) + '" key is missing from structure' + logText);
            const emptyAllowedForThisKey = (emptyAllowedFor === undefined) || exchange.inArray (key, emptyAllowedFor);
            const value = entryDict[key];
            if (emptyAllowedForThisKey && (value === undefined)) {
                continue;
            }
            assert (value !== undefined, '"' + stringValue (key) + '" key is expected to have a value' + logText);
            if (key !== 'info') {
                assert (assertType (exchange, {}, entry, key, format) === true, '"' + stringValue (key) + '" key is neither undefined, neither of expected type' + logText);
                if (deep && (exchange.isDictionary (value) || Array.isArray (value))) {
                    assertStructure (exchange, skippedProperties, method, value, formatDict[key], emptyAllowedFor, deep);
                }
            }
        }
    }
}

function assertTimestamp (exchange: Exchange, skippedProperties: object, method: string, entry: object, nowToCheck: any = undefined, keyNameOrIndex: string | number = 'timestamp', allowNull: boolean = true) {
    const logText = logTemplate (exchange, method, entry);
    if (exchange.safeValue (skippedProperties, keyNameOrIndex) !== undefined) {
        return;
    }
    if (typeof keyNameOrIndex === 'string') {
        const entryDict = exchange.extend (entry, {});
        assert ((keyNameOrIndex in entryDict), 'timestamp key "' + keyNameOrIndex + '" is missing from structure' + logText);
    } else {
        assert (!(exchange.safeValue (entry, keyNameOrIndex) === undefined), 'timestamp index ' + stringValue (keyNameOrIndex) + ' is undefined' + logText);
    }
    const ts = exchange.safeValue (entry, keyNameOrIndex);
    assert (ts !== undefined || allowNull, 'timestamp is null' + logText);
    if (ts !== undefined) {
        assert (typeof ts === 'number', 'timestamp is not numeric' + logText);
        assert (Number.isInteger (ts), 'timestamp should be an integer' + logText);
        const tsInt = exchange.parseToInt (ts);
        const minTs = 1230940800000;
        const maxTs = 2147483648000;
        assert (tsInt > minTs, 'timestamp is impossible to be before ' + minTs.toString () + ' (03.01.2009)' + logText);
        assert (tsInt < maxTs, 'timestamp more than ' + maxTs.toString () + ' (19.01.2038)' + logText);
        if (nowToCheck !== undefined) {
            const nowInt = exchange.parseToInt (nowToCheck);
            assert (tsInt < nowInt + 60000, 'returned item timestamp (' + exchange.iso8601 (ts) + ') is ahead of the current time (' + exchange.iso8601 (nowToCheck) + ')' + logText);
        }
    }
}

function assertTimestampAndDatetime (exchange: Exchange, skippedProperties: object, method: string, entry: object, nowToCheck: any = undefined, keyNameOrIndex: any = 'timestamp', allowNull: boolean = true) {
    const logText = logTemplate (exchange, method, entry);
    if (exchange.safeValue (skippedProperties, keyNameOrIndex) !== undefined) {
        return;
    }
    assertTimestamp (exchange, skippedProperties, method, entry, nowToCheck, keyNameOrIndex);
    if (typeof keyNameOrIndex === 'string') {
        const entryDict = exchange.extend (entry, {});
        assert (('datetime' in entryDict), '"datetime" key is missing from structure' + logText);
        const dt = entryDict['datetime'];
        assert (dt !== undefined || allowNull, 'timestamp is null' + logText);
        if (dt !== undefined) {
            assert (typeof dt === 'string', '"datetime" key does not have a string value' + logText);
            const dtParsed = exchange.parse8601 (dt);
            const tsMs = exchange.safeInteger (entry, 'timestamp');
            assert (dtParsed !== undefined, 'datetime is not parseable: ' + dt + logText);
            if ((tsMs !== undefined) && (Math.abs (dtParsed - tsMs) >= 500)) {
                assert (false, 'datetime is not iso8601 of timestamp:' + exchange.iso8601 (dtParsed) + '(string) != ' + exchange.iso8601 (tsMs) + '(from ts)' + logText);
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
    if (('currency' in skippedProperties) || ('currencyIdAndCode' in skippedProperties)) {
        return;
    }
    const logText = logTemplate (exchange, method, entry);
    const undefinedValues = currencyId === undefined && currencyCode === undefined;
    const definedValues = currencyId !== undefined && currencyCode !== undefined;
    assert (undefinedValues || definedValues, 'currencyId and currencyCode should be either both defined or both undefined' + logText);
    assert (definedValues || allowNull, 'currency code and id is not defined' + logText);
    if (definedValues) {
        const currencyByCode = exchange.currency (currencyCode);
        assert (currencyByCode['id'] === currencyId, 'currencyId "' + stringValue (currencyId) + '" does not match currency id from instance: "' + stringValue (currencyByCode['id']) + '"' + logText);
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
    }
    if (expectedSymbol !== undefined) {
        assert (actualSymbol === expectedSymbol, 'symbol in response ("' + stringValue (actualSymbol) + '") should be equal to expected symbol ("' + stringValue (expectedSymbol) + '")' + logText);
    }
    assert ((actualSymbol !== undefined && expectedSymbol !== undefined) || allowNull, 'symbols are not defined' + logText);
}

function assertSymbolInMarkets (exchange: Exchange, skippedProperties: object, method: string, symbol: string) {
    const logText = logTemplate (exchange, method, {});
    assert ((exchange.markets !== undefined) && (symbol in exchange.markets), 'symbol should be present in exchange.symbols' + logText);
}

function assertCompare (exchange: Exchange, skippedProperties: object, method: Str, entry: object, key: string | number, compareTo: Str, op: string, allowNull: boolean) {
    if (key in skippedProperties) {
        return;
    }
    const logText = logTemplate (exchange, method, entry);
    const value = exchange.safeString (entry, key);
    assert (value !== undefined || allowNull, 'value is null' + logText);
    if (value !== undefined && compareTo !== undefined) {
        let ok = false;
        let desc = op;
        if (op === '>') {
            ok = Precise.stringGt (value, compareTo);
        } else if (op === '>=') {
            ok = Precise.stringGe (value, compareTo);
        } else if (op === '<') {
            ok = Precise.stringLt (value, compareTo);
        } else if (op === '<=') {
            ok = Precise.stringLe (value, compareTo);
        } else if (op === 'eq') {
            ok = Precise.stringEq (value, compareTo);
            desc = 'equal to';
        } else {
            ok = !Precise.stringEq (value, compareTo);
            desc = 'not to be equal to';
        }
        const verb = (op === 'ne') ? 'was expected ' : 'was expected to be ';
        assert (ok, stringValue (key) + ' key (with a value of ' + stringValue (value) + ') ' + verb + desc + ' ' + stringValue (compareTo) + logText);
    }
}

function assertGreater (exchange: Exchange, skippedProperties: object, method: string, entry: object, key: string | number, compareTo: string, allowNull: boolean = true) {
    assertCompare (exchange, skippedProperties, method, entry, key, compareTo, '>', allowNull);
}

function assertGreaterOrEqual (exchange: Exchange, skippedProperties: object, method: Str, entry: object, key: string | number, compareTo: Str, allowNull: boolean = true) {
    assertCompare (exchange, skippedProperties, method, entry, key, compareTo, '>=', allowNull);
}

function assertLess (exchange: Exchange, skippedProperties: object, method: string, entry: object, key: string | number, compareTo: string, allowNull: boolean = true) {
    assertCompare (exchange, skippedProperties, method, entry, key, compareTo, '<', allowNull);
}

function assertLessOrEqual (exchange: Exchange, skippedProperties: object, method: Str, entry: object, key: string | number, compareTo: Str, allowNull: boolean = true) {
    assertCompare (exchange, skippedProperties, method, entry, key, compareTo, '<=', allowNull);
}

function assertEqual (exchange: Exchange, skippedProperties: object, method: string, entry: object, key: string | number, compareTo: string, allowNull: boolean = true) {
    assertCompare (exchange, skippedProperties, method, entry, key, compareTo, 'eq', allowNull);
}

function assertUnifiedNetworkCode (exchange: Exchange, skippedProperties: object, method: string, entry: object, networkCode: Str) {
    if (('network' in skippedProperties) || (networkCode === undefined)) {
        return;
    }
    const logText = logTemplate (exchange, method, entry);
    const unifiedCode = exchange.safeString (exchange.networkAliases, networkCode, networkCode);
    assert (unifiedCode === networkCode, 'network code ' + networkCode + ' is an alias, expected the unified code ' + unifiedCode + logText);
}

function assertNonEqual (exchange: Exchange, skippedProperties: object, method: string, entry: object, key: string | number, compareTo: string, allowNull: boolean = true) {
    assertCompare (exchange, skippedProperties, method, entry, key, compareTo, 'ne', allowNull);
}

function assertInArray (exchange: Exchange, skippedProperties: object, method: string, entry: object | undefined, key: string | number, expectedArray: any[], allowNull: boolean = true) {
    if (key in skippedProperties) {
        return;
    }
    const logText = logTemplate (exchange, method, entry);
    const value = exchange.safeValue (entry, key);
    assert (value !== undefined || allowNull, 'value is null' + logText);
    if (value !== undefined) {
        const stingifiedArrayValue = exchange.json (expectedArray);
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
    if (feeValue !== undefined) {
        const feeObject = exchange.safeDict (entry, key, {});
        assert ('cost' in feeObject, keyString + ' fee object should contain "cost" key' + logText);
        if (feeObject['cost'] === undefined) {
            return;
        }
        assert (typeof feeObject['cost'] === 'number', keyString + ' "cost" must be numeric type' + logText);
        assert ('currency' in feeObject, '"' + keyString + '" fee object should contain "currency" key' + logText);
        assertCurrencyCode (exchange, skippedProperties, method, entry, feeObject['currency']);
    }
}

function assertTimestampOrder (exchange: Exchange, method: Str, codeOrSymbol: string, items: any[], ascending = true) {
    for (let i = 1; i < items.length; i++) {
        const currentTs = exchange.safeInteger (exchange.safeDict (items, i - 1, {}), 'timestamp');
        const nextTs = exchange.safeInteger (exchange.safeDict (items, i, {}), 'timestamp');
        if (currentTs !== undefined && nextTs !== undefined) {
            const ascendingOrDescending = ascending ? 'ascending' : 'descending';
            const comparison = ascending ? (currentTs <= nextTs) : (currentTs >= nextTs);
            assert (comparison, exchange.id + ' ' + method + ' ' + stringValue (codeOrSymbol) + ' must return a ' + ascendingOrDescending + ' sorted array of items by timestamp, but ' + currentTs.toString () + ' is opposite with its next ' + nextTs.toString () + ' ' + exchange.json (items));
        }
    }
}

function assertInteger (exchange: Exchange, skippedProperties: object, method: string, entry: object, key: string | number, allowNull: boolean = true) {
    if ((key in skippedProperties) || (entry === undefined)) {
        return;
    }
    const logText = logTemplate (exchange, method, entry);
    const value = exchange.safeValue (entry, key);
    assert (value !== undefined || allowNull, 'value is null' + logText);
    if (value !== undefined) {
        assert (Number.isInteger (value), '"' + stringValue (key) + '" key (value "' + stringValue (value) + '") is not an integer' + logText);
    }
}

function checkPrecisionAccuracy (exchange: Exchange, skippedProperties: object, method: string, entry: object, key: string | number) {
    if (key in skippedProperties) {
        return;
    }
    if (exchange.isTickPrecision ()) {
        assertGreater (exchange, skippedProperties, method, entry, key, '0');
        if (key === 'amount' && 'precisionAmountAbnormal' in skippedProperties) {
            return;
        }
        const decimalNumbers = [ '2', '3', '4', '5', '6', '7', '8', '9', '11', '12', '13', '14', '15', '16' ];
        for (let i = 0; i < decimalNumbers.length; i++) {
            assertNonEqual (exchange, skippedProperties, method, entry, key, decimalNumbers[i]);
        }
    } else {
        assertLessOrEqual (exchange, skippedProperties, method, entry, key, '18');
        assertGreaterOrEqual (exchange, skippedProperties, method, entry, key, '-8');
    }
}

async function fetchBestBidAsk (exchange: any, method: string, symbol: string) {
    const logText = logTemplate (exchange, method, {});
    let bestBid: Num = undefined;
    let bestAsk: Num = undefined;
    let usedMethod: Str = undefined;
    if ((exchange.has['fetchOrderBook'] !== undefined) && (exchange.has['fetchOrderBook'] !== false)) {
        usedMethod = 'fetchOrderBook';
        const orderbook = await exchange.fetchOrderBook (symbol);
        bestBid = exchange.safeNumber (exchange.safeList (exchange.safeList (orderbook, 'bids'), 0), 0);
        bestAsk = exchange.safeNumber (exchange.safeList (exchange.safeList (orderbook, 'asks'), 0), 0);
    } else {
        let ticker: any = undefined;
        if ((exchange.has['fetchBidsAsks'] !== undefined) && (exchange.has['fetchBidsAsks'] !== false)) {
            usedMethod = 'fetchBidsAsks';
            ticker = exchange.safeDict (await exchange.fetchBidsAsks ([ symbol ]), symbol);
        } else if ((exchange.has['fetchTicker'] !== undefined) && (exchange.has['fetchTicker'] !== false)) {
            usedMethod = 'fetchTicker';
            ticker = await exchange.fetchTicker (symbol);
        } else if ((exchange.has['fetchTickers'] !== undefined) && (exchange.has['fetchTickers'] !== false)) {
            usedMethod = 'fetchTickers';
            ticker = exchange.safeDict (await exchange.fetchTickers ([ symbol ]), symbol);
        }
        bestBid = exchange.safeNumber (ticker, 'bid');
        bestAsk = exchange.safeNumber (ticker, 'ask');
    }
    assert (bestBid !== undefined && bestAsk !== undefined, logText + ' ' + exchange.id + ' could not get best bid/ask for ' + symbol + ' using ' + usedMethod + ' while testing ' + method);
    return [ bestBid, bestAsk ];
}

async function fetchOrder (exchange: any, symbol: Str, orderId: Str, skippedProperties: any) {
    let fetchedOrder: Order | undefined = undefined;
    const sinceTime = exchange.milliseconds () - 1000 * 60 * 5;
    const methods_singular = [ 'fetchOrder', 'fetchOpenOrder', 'fetchClosedOrder', 'fetchCanceledOrder' ];
    for (let i = 0; i < methods_singular.length; i++) {
        const singularFetchName = methods_singular[i];
        if ((exchange.has[singularFetchName] !== undefined) && (exchange.has[singularFetchName] !== false)) {
            const currentOrder = await exchange[singularFetchName] (orderId, symbol);
            if (exchange.safeString (currentOrder, 'id') === orderId) {
                return currentOrder;
            }
        }
    }
    const methods_plural = [ 'fetchOrders', 'fetchOpenOrders', 'fetchClosedOrders', 'fetchCanceledOrders' ];
    for (let i = 0; i < methods_plural.length; i++) {
        const pluralFetchName = methods_plural[i];
        if ((exchange.has[pluralFetchName] !== undefined) && (exchange.has[pluralFetchName] !== false)) {
            const ordersRaw = await exchange[pluralFetchName] (symbol, sinceTime);
            const orders = exchange.safeList ({ 'orders': ordersRaw }, 'orders', []);
            for (let j = 0; j < orders.length; j++) {
                const currentOrder = exchange.safeDict (orders, j);
                if (exchange.safeString (currentOrder, 'id') === orderId) {
                    return currentOrder;
                }
            }
        }
    }
    return fetchedOrder;
}

function assertOrderState (exchange: any, skippedProperties: any, method: string, order: any, assertedStatus: string, strictCheck: boolean) {
    const logText = logTemplate (exchange, method, order);
    const msg = 'order should be ' + assertedStatus + ', but it was not asserted' + logText;
    const filled = exchange.safeString (order, 'filled');
    const amount = exchange.safeString (order, 'amount');
    const status = exchange.safeString (order, 'status');
    const statusUndefined = (status === undefined);
    const statusOpen = (status === 'open');
    const statusClosed = (status === 'closed');
    const statusClanceled = (status === 'canceled');
    const filledDefined = (filled !== undefined);
    const amountDefined = (amount !== undefined);
    const strictOpen = statusOpen && (filledDefined && amountDefined && filled < amount);
    const nonstrictOpen = (statusOpen || statusUndefined) && ((!filledDefined || !amountDefined) || Precise.stringLt (filled, amount));
    const closedStrict = statusClosed && (filledDefined && amountDefined && Precise.stringEq (filled, amount));
    const closedNonStrict = (statusClosed || statusUndefined) && ((!filledDefined || !amountDefined) || Precise.stringEq (filled, amount));
    const canceledStrict = statusClanceled && (filledDefined && amountDefined && Precise.stringLt (filled, amount));
    const canceledNonStrict = (statusClanceled || statusUndefined) && ((!filledDefined || !amountDefined) || Precise.stringLt (filled, amount));
    let condition: Bool = undefined;
    if (assertedStatus === 'open') {
        condition = strictCheck ? strictOpen : nonstrictOpen;
    } else if (assertedStatus === 'closed') {
        condition = strictCheck ? closedStrict : closedNonStrict;
    } else if (assertedStatus === 'canceled') {
        condition = strictCheck ? canceledStrict : canceledNonStrict;
    } else if (assertedStatus === 'closed_or_canceled') {
        condition = strictCheck ? (closedStrict || canceledStrict) : (closedNonStrict || canceledNonStrict);
    }
    if (condition !== undefined) {
        assert (condition, msg);
    }
}

function getActiveMarkets (exchange: any, includeUnknown = true) {
    const filteredActive = exchange.filterBy (exchange.markets, 'active', true);
    if (includeUnknown) {
        return exchange.arrayConcat (filteredActive, exchange.filterBy (exchange.markets, 'active', undefined));
    }
    return filteredActive;
}

function removeProxyOptions (exchange: Exchange, skippedProperties: object) {
    const proxyUrl = exchange.checkProxyUrlSettings ();
    const [ httpProxy, httpsProxy, socksProxy ] = exchange.checkProxySettings ();
    const props = [ 'proxyUrl', 'proxy_url', 'httpProxy', 'http_proxy', 'httpsProxy', 'https_proxy', 'socksProxy', 'socks_proxy' ];
    for (let i = 0; i < props.length; i++) {
        exchange.setProperty (exchange, props[i], undefined);
    }
    return [ proxyUrl, httpProxy, httpsProxy, socksProxy ];
}

function setProxyOptions (exchange: Exchange, skippedProperties: object, proxyUrl: Str, httpProxy: Str, httpsProxy: Str, socksProxy: Str) {
    exchange.proxyUrl = proxyUrl;
    exchange.httpProxy = httpProxy;
    exchange.httpsProxy = httpsProxy;
    exchange.socksProxy = socksProxy;
}

function concat (a: any[] | undefined = undefined, b: any[] | undefined = undefined) {
    if (a === undefined) {
        return b;
    } else if (b === undefined) {
        return a;
    }
    const result: any[] = [];
    for (let i = 0; i < a.length; i++) {
        result.push (a[i]);
    }
    for (let j = 0; j < b.length; j++) {
        result.push (b[j]);
    }
    return result;
}

function assertDictionaryResponse (exchange: Exchange, method: string, response: any, hint: Str = undefined) {
    let isEmptyArrayResponse = false;
    if (Array.isArray (response)) {
        const responseLength = response.length;
        isEmptyArrayResponse = (responseLength === 0);
    }
    const hintText = (hint !== undefined) ? (' ' + hint) : '';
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
    assert (Precise.stringMod (exchange.safeString (entry, key), '60000') === '0', 'timestamp should be a multiple of 60 seconds (1 minute)' + logText);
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
    return exchange.getProperty (exchange, exchange.capitalize (key.toString ()), defaultValue);
}

function tickerExceptionNeedsOhlcv (ex: any, exchange: Exchange, ticker: any): boolean {
    const eMessage: string = exchange.exceptionMessage (ex, false);
    if (eMessage.indexOf ('percentage should be above') >= 0 || eMessage.indexOf ('percentage should be below') >= 0) {
        const symbol: Str = exchange.safeString (ticker, 'symbol');
        if ((symbol !== undefined) && (exchange.markets !== undefined) && (symbol in exchange.markets) && (exchange.featureValue (symbol, 'fetchOHLCV') !== undefined)) {
            return true;
        }
    }
    return false;
}

function validateTickerExceptionForPercentage (ex: any, exchange: Exchange, ticker: any, ohlcv: any = undefined) {
    const eMessage: string = exchange.exceptionMessage (ex, false);
    if (eMessage.indexOf ('percentage should be above') >= 0 || eMessage.indexOf ('percentage should be below') >= 0) {
        const symbol = exchange.safeString (ticker, 'symbol');
        if (symbol !== undefined) {
            if ((exchange.markets === undefined) || !(symbol in exchange.markets)) {
                return;
            }
            if (ohlcv !== undefined) {
                const ohlcvList = exchange.safeList ({ 'ohlcv': ohlcv }, 'ohlcv', []);
                const ohlcvLength = ohlcvList.length;
                if (ohlcvLength <= 1) {
                    return;
                }
            }
        }
    }
    assert (eMessage === '', eMessage);
}

export default {
    exchangeProp, deepEqual, assertDeepEqual, logTemplate, isTemporaryFailure,
    assertTimestamp, assertTimestampAndDatetime, assertStructure, assertSymbol, assertSymbolInMarkets,
    assertCurrencyCode, assertInArray, assertFeeStructure, assertTimestampOrder,
    assertGreater, assertGreaterOrEqual, assertLess, assertLessOrEqual, assertEqual, assertNonEqual,
    assertUnifiedNetworkCode, assertInteger, checkPrecisionAccuracy, fetchBestBidAsk, fetchOrder,
    assertOrderState, assertValidCurrencyIdAndCode, assertType, removeProxyOptions, setProxyOptions,
    assertNonEmtpyArray, assertDictionaryResponse, assertRoundMinuteTimestamp, concat, getActiveMarkets,
    tickerExceptionNeedsOhlcv, validateTickerExceptionForPercentage,
};
