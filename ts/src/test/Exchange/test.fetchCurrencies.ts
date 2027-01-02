import assert from 'assert';
import { Exchange } from "../../../ccxt.js";
import testCurrency from './base/test.currency.js';
import testSharedMethods from './base/test.sharedMethods.js';
import type { Dict } from '../../base/types.js';

async function testFetchCurrencies (exchange: Exchange, skippedProperties: object) {
    const method = 'fetchCurrencies';
    const currencies = await exchange.fetchCurrencies ();
    let numInactiveCurrencies = 0;
    const maxInactiveCurrenciesPercentage = exchange.safeInteger (skippedProperties, 'maxInactiveCurrenciesPercentage', 50);
    const requiredActiveCurrencies = [ 'BTC', 'ETH', 'USDT', 'USDC' ];
    const featuresSpot = exchange.safeDict (exchange.features, 'spot', {});
    const fetchCurrencies = exchange.safeDict (featuresSpot, 'fetchCurrencies', {});
    const isFetchCurrenciesPrivate = exchange.safeValue (fetchCurrencies, 'private', false);
    if (isFetchCurrenciesPrivate !== true) {
        const values = Object.values (currencies);
        testSharedMethods.assertNonEmtpyArray (exchange, skippedProperties, method, values);
        const currenciesLength = values.length;
        assert (('amountOfCurrencies' in skippedProperties) || currenciesLength > 5, exchange.id + ' ' + method + ' must return at least several currencies, but it returned ' + currenciesLength.toString ());
        const skipActive = ('activeCurrenciesQuota' in skippedProperties);
        const skipMajorCurrencyCheck = ('activeMajorCurrencies' in skippedProperties);
        const isMicaCompliant = exchange.safeBool (exchange.options, 'mica', false);
        for (let i = 0; i < currenciesLength; i++) {
            const currency: any = exchange.safeDict (values, i, {});
            testCurrency (exchange, skippedProperties, method, currency);
            if (exchange.safeBool (currency, 'active') === false) {
                numInactiveCurrencies = numInactiveCurrencies + 1;
            }
            const code = exchange.safeString (currency, 'code');
            const withdraw = exchange.safeBool (currency, 'withdraw');
            const deposit = exchange.safeBool (currency, 'deposit');
            const skipUsdtForMica = (isMicaCompliant) && (code === 'USDT');
            if (exchange.inArray (code, requiredActiveCurrencies) && !skipMajorCurrencyCheck && (!skipUsdtForMica)) {
                assert ((withdraw === true) && (deposit === true), 'Major currency ' + code + ' should have withdraw and deposit flags enabled ::: ' + exchange.json (currency));
            }
        }
        const inactiveCurrenciesPercentage = (numInactiveCurrencies / currenciesLength) * 100;
        assert (skipActive || (inactiveCurrenciesPercentage < maxInactiveCurrenciesPercentage), 'Percentage of inactive currencies is too high at ' + inactiveCurrenciesPercentage.toString () + '% that is more than the allowed maximum of ' + maxInactiveCurrenciesPercentage.toString () + '%');
        detectCurrencyConflicts (exchange, currencies);
    }
    return true;
}

function detectCurrencyConflicts (exchange: Exchange, currencyValues: any) {
    const ids: Dict = {};
    const keys = Object.keys (currencyValues);
    for (let i = 0; i < keys.length; i++) {
        const currency = exchange.safeDict (currencyValues, keys[i], {});
        const code = currency['code'];
        if (!(code in ids)) {
            ids[code] = currency['id'];
        } else {
            assert (ids[code] === currency['id'], exchange.id + ' fetchCurrencies() has different ids for the same code: ' + code + ' ' + ids[code] + ' ' + currency['id']);
        }
    }
    return true;
}

export default testFetchCurrencies;
