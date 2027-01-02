import assert from 'assert';
import { Currency, Exchange } from "../../../../ccxt.js";
import testSharedMethods from './test.sharedMethods.js';
import type { Dict } from '../../../base/types.js';

function testCurrency (exchange: Exchange, skippedProperties: object, method: string, entry: Currency) {
    if (entry === undefined) {
        return;
    }
    const format: Dict = { 'id': 'btc', 'code': 'BTC' };
    const emptyAllowedFor = [ 'name', 'fee' ];
    const isNative = (exchange.has['fetchCurrencies'] !== undefined) && (exchange.has['fetchCurrencies'] !== false) && (exchange.has['fetchCurrencies'] !== 'emulated');
    const currencyType = exchange.safeString (entry, 'type');
    if (isNative) {
        const lim = { 'min': exchange.parseNumber ('0.01'), 'max': exchange.parseNumber ('1000') };
        format['info'] = {};
        format['withdraw'] = true;
        format['deposit'] = true;
        format['precision'] = exchange.parseNumber ('0.0001');
        format['fee'] = exchange.parseNumber ('0.001');
        format['networks'] = {};
        format['limits'] = { 'withdraw': lim, 'deposit': lim };
        format['type'] = 'crypto';
        testSharedMethods.assertInArray (exchange, skippedProperties, method, entry, 'type', [ 'fiat', 'crypto', 'leveraged', 'other', undefined ]);
        if (currencyType !== 'crypto' && ('depositForNonCrypto' in skippedProperties)) {
            emptyAllowedFor.push ('deposit');
        }
        if (currencyType !== 'crypto' && ('withdrawForNonCrypto' in skippedProperties)) {
            emptyAllowedFor.push ('withdraw');
        }
        if (currencyType === 'leveraged' || currencyType === 'other') {
            emptyAllowedFor.push ('precision');
        }
    }
    testSharedMethods.assertCurrencyCode (exchange, skippedProperties, method, entry, entry['code']);
    const networks = exchange.safeDict (entry, 'networks', {});
    const networkKeys = Object.keys (networks);
    const networkKeysLength = networkKeys.length;
    for (let i = 0; i < networkKeysLength; i++) {
        testSharedMethods.assertUnifiedNetworkCode (exchange, skippedProperties, method, entry, networkKeys[i]);
    }
    if (networkKeysLength === 0 && ('skipCurrenciesWithoutNetworks' in skippedProperties)) {
        return;
    }
    try {
        testSharedMethods.assertStructure (exchange, skippedProperties, method, entry, format, emptyAllowedFor);
    } catch (e) {
        const message: string = exchange.exceptionMessage (e);
        if (message.indexOf ('"id" key') >= 0) {
            format['id'] = 123;
            testSharedMethods.assertStructure (exchange, skippedProperties, method, entry, format, emptyAllowedFor);
        } else {
            assert (message === '', message);
        }
    }
    testSharedMethods.checkPrecisionAccuracy (exchange, skippedProperties, method, entry, 'precision');
    testSharedMethods.assertGreaterOrEqual (exchange, skippedProperties, method, entry, 'fee', '0');
    if (!('limits' in skippedProperties)) {
        const limits = exchange.safeValue (entry, 'limits', {});
        const limitGroups = [ exchange.safeValue (limits, 'withdraw', {}), exchange.safeValue (limits, 'deposit', {}) ];
        for (let i = 0; i < limitGroups.length; i++) {
            const group = limitGroups[i];
            testSharedMethods.assertGreaterOrEqual (exchange, skippedProperties, method, group, 'min', '0');
            testSharedMethods.assertGreaterOrEqual (exchange, skippedProperties, method, group, 'max', '0');
            const minStr = exchange.safeString (group, 'min');
            if (minStr !== undefined) {
                testSharedMethods.assertGreaterOrEqual (exchange, skippedProperties, method, group, 'max', minStr);
            }
        }
        testSharedMethods.assertValidCurrencyIdAndCode (exchange, skippedProperties, method, entry, entry['id'], entry['code']);
    }
}

export default testCurrency;
