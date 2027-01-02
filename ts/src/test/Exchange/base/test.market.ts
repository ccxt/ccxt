import assert from 'assert';
import Precise from '../../../base/Precise.js';
import { Exchange, Market } from "../../../../ccxt.js";
import testSharedMethods from './test.sharedMethods.js';
import type { Dict } from '../../../base/types.js';

function testMarket (exchange: Exchange, skippedProperties: object, method: string, market: Market) {
    if (market === undefined) {
        return;
    }
    const num1 = exchange.parseNumber ('0.001');
    const numMin = exchange.parseNumber ('0.01');
    const numMax = exchange.parseNumber ('1000');
    let format: Dict = {
        'id': 'btcusd', 'symbol': 'BTC/USD', 'base': 'BTC', 'quote': 'USD',
        'taker': exchange.parseNumber ('0.0011'), 'maker': exchange.parseNumber ('0.0009'),
        'baseId': 'btc', 'quoteId': 'usd', 'active': false, 'type': 'spot',
        'linear': false, 'inverse': false, 'spot': false, 'swap': false, 'future': false, 'option': false, 'margin': false, 'contract': false,
        'contractSize': num1, 'expiry': 1656057600000, 'expiryDatetime': '2022-06-24T08:00:00.000Z',
        'optionType': 'put', 'strike': exchange.parseNumber ('56000'), 'settle': 'XYZ', 'settleId': 'Xyz',
        'precision': { 'price': num1, 'amount': num1, 'cost': num1 },
        'limits': {
            'amount': { 'min': numMin, 'max': numMax },
            'price': { 'min': numMin, 'max': numMax },
            'cost': { 'min': numMin, 'max': numMax },
        },
        'marginModes': { 'cross': true, 'isolated': false },
        'info': {},
    };
    if ('quanto' in market) {
        format['quanto'] = false;
    }
    if ('cfd' in market) {
        format['cfd'] = false;
    }
    if ('product' in market) {
        format['product'] = 'crypto';
    }
    const spot = market['spot'];
    const contract = market['contract'];
    const swap = market['swap'];
    const future = market['future'];
    const option = market['option'];
    const cfd = exchange.safeBool (market, 'cfd');
    const isCfd = (cfd !== undefined) && cfd;
    const index = exchange.safeBool (market, 'index');
    const isIndex = (index !== undefined) && index;
    const linear = market['linear'];
    const inverse = market['inverse'];
    const quanto = exchange.safeBool (market, 'quanto');
    const isQuanto = (quanto !== undefined) && quanto;
    const isInactiveMarket = market['active'] === false;
    let emptyAllowedFor: any[] = [ 'margin' ];
    if (contract !== true) {
        emptyAllowedFor = exchange.arrayConcat (emptyAllowedFor, [ 'contractSize', 'linear', 'inverse', 'quanto', 'settle', 'settleId' ]);
    }
    if ((future !== true) && (option !== true)) {
        emptyAllowedFor = exchange.arrayConcat (emptyAllowedFor, [ 'expiry', 'expiryDatetime' ]);
    }
    if (option !== true) {
        emptyAllowedFor = exchange.arrayConcat (emptyAllowedFor, [ 'optionType', 'strike' ]);
    }
    if (isInactiveMarket) {
        emptyAllowedFor = exchange.arrayConcat (emptyAllowedFor, [ 'contractSize', 'settle', 'settleId', 'baseId', 'quoteId', 'base', 'quote' ]);
    }
    if (exchange.safeString (market, 'type') === 'prediction') {
        format = exchange.omit (format, [ 'symbol' ]);
    }
    testSharedMethods.assertStructure (exchange, skippedProperties, method, market, format, emptyAllowedFor);
    if (market['type'] !== 'prediction') {
        testSharedMethods.assertSymbol (exchange, skippedProperties, method, market, 'symbol');
    }
    const logText = testSharedMethods.logTemplate (exchange, method, market);
    testSharedMethods.assertGreater (exchange, skippedProperties, method, market, 'taker', '-100');
    testSharedMethods.assertLess (exchange, skippedProperties, method, market, 'taker', '100');
    testSharedMethods.assertGreater (exchange, skippedProperties, method, market, 'maker', '-100');
    testSharedMethods.assertLess (exchange, skippedProperties, method, market, 'maker', '100');
    testSharedMethods.assertInArray (exchange, skippedProperties, method, market, 'type', [ 'spot', 'margin', 'swap', 'future', 'option', 'index', 'prediction', 'cfd', 'other' ]);
    testSharedMethods.assertInArray (exchange, skippedProperties, method, market, 'product', [ 'crypto', 'forex', 'stock', 'etf', 'bond', 'commodity', 'fiat', 'other', undefined ]);
    testSharedMethods.assertInArray (exchange, skippedProperties, method, market, 'subType', [ 'linear', 'inverse', 'quanto', undefined ]);
    const checkedTypes = [ 'spot', 'swap', 'cfd', 'future', 'option' ];
    for (let i = 0; i < checkedTypes.length; i++) {
        const type = checkedTypes[i];
        if (exchange.safeBool (market, type, false)) {
            assert (type === market['type'], 'market.type (' + market['type'] + ') not equal to "' + type + '"' + logText);
        }
    }
    if ((swap === true) || (future === true)) {
        const checkedSubTypes = [ 'linear', 'inverse' ];
        for (let i = 0; i < checkedSubTypes.length; i++) {
            const subType = checkedSubTypes[i];
            if ((market as Dict)[subType] === true) {
                assert (subType === market['subType'], 'market.subType (' + market['subType'] + ') not equal to "' + subType + '"' + logText);
            }
        }
    }
    const allowedMargin = (spot === true) ? [ true, false, undefined ] : [ false, undefined ];
    testSharedMethods.assertInArray (exchange, skippedProperties, method, market, 'margin', allowedMargin);
    const isPrediction = (market['type'] === 'prediction');
    if (isPrediction) {
        assert ((spot !== true) && (contract !== true) && (future !== true) && (swap !== true) && (option !== true) && (cfd !== true), 'for prediction market, none of spot/contract/future/swap/option/cfd should be set' + logText);
    } else if (spot === true) {
        assert ((contract !== true) && (linear === undefined) && (inverse === undefined) && (option !== true) && (swap !== true) && (future !== true) && (cfd !== true), 'for spot market, none of contract/linear/inverse/option/swap/future should be set' + logText);
    } else {
        assert ((contract === true) && ((future === true) || (swap === true) || (option === true) || isIndex || isCfd), 'for non-spot markets, any of (future/swap/option/index/cfd) should be set' + logText);
    }
    const contractSize = exchange.safeString (market, 'contractSize');
    if ((contract === true) && !isInactiveMarket) {
        if (isQuanto) {
            assert (linear === false, 'linear must be false when "quanto" is true' + logText);
            assert (inverse === false, 'inverse must be false when "quanto" is true' + logText);
        } else {
            assert (inverse !== undefined, 'inverse must be defined when "contract" is true' + logText);
            assert (linear !== undefined, 'linear must be defined when "contract" is true' + logText);
            assert (linear !== inverse, 'linear and inverse must not be the same' + logText);
        }
        assert ((('contractSize' in skippedProperties) || contractSize !== undefined), '"contractSize" must be defined when "contract" is true' + logText);
        assert (('contractSize' in skippedProperties) || Precise.stringGt (contractSize, '0'), '"contractSize" must be > 0 when "contract" is true' + logText);
        assert (('settle' in skippedProperties) || (market['settle'] !== undefined && market['settleId'] !== undefined), '"settle" & "settleId" must be defined when "contract" is true' + logText);
    } else if (contract !== true) {
        assert (linear === undefined && inverse === undefined && quanto === undefined, 'market linear and inverse (and quanto) must be undefined when "contract" is false' + logText);
        assert (contractSize === undefined, '"contractSize" must be undefined when "contract" is false' + logText);
        assert ((market['settle'] === undefined) && (market['settleId'] === undefined), '"settle" must be undefined when "contract" is false' + logText);
    }
    if (future) {
        assert (!swap && !option && !isIndex && !isCfd, 'market swap, option, index and cfd must be false when "future" is true' + logText);
    } else if (swap) {
        assert (!future && !option && !isCfd, 'market future, option and cfd must be false when "swap" is true' + logText);
    } else if (option) {
        assert (!future && !swap && !isCfd, 'market future, swap and cfd must be false when "option" is true' + logText);
    }
    if ((option === true) || (future === true)) {
        assert (market['expiry'] !== undefined, '"expiry" must be defined when "future" is true' + logText);
        assert (market['expiryDatetime'] !== undefined, '"expiryDatetime" must be defined when "future" is true' + logText);
        const isoString = exchange.iso8601 (market['expiry']);
        assert (market['expiryDatetime'] === isoString, 'expiryDatetime ("' + market['expiryDatetime'] + '") must be equal to expiry in iso8601 format "' + isoString + '"' + logText);
        testSharedMethods.assertGreater (exchange, skippedProperties, method, market, 'expiry', '0');
        if (option === true) {
            assert ((('strike' in skippedProperties) || market['strike'] !== undefined), '"strike" must be defined when "option" is true' + logText);
            testSharedMethods.assertGreater (exchange, skippedProperties, method, market, 'strike', '0');
            assert ((('optionType' in skippedProperties) || market['optionType'] !== undefined), '"optionType" must be defined when "option" is true' + logText);
            testSharedMethods.assertInArray (exchange, skippedProperties, method, market, 'optionType', [ 'put', 'call' ]);
        } else {
            assert (market['strike'] === undefined, '"strike" must be undefined when "option" is false' + logText);
            assert (market['optionType'] === undefined, '"optionType" must be undefined when "option" is false' + logText);
        }
    } else if (spot === true) {
        assert ((market['expiry'] === undefined) && (market['expiryDatetime'] === undefined), '"expiry" and "expiryDatetime" must be undefined when it is not future|option market' + logText);
    }
    const precisionKeys = Object.keys (market['precision']);
    const precisionKeysLen = precisionKeys.length;
    assert (precisionKeysLen >= 2, 'precision should have "amount" and "price" keys at least' + logText);
    for (let i = 0; i < precisionKeys.length; i++) {
        const priceOrAmountKey = precisionKeys[i];
        if ((spot !== true) && (priceOrAmountKey === 'price') && (market['baseId'] === 'BTC') && Precise.stringEq ('5', exchange.safeString (market['precision'], priceOrAmountKey))) {
            continue;
        }
        if (!('precision' in skippedProperties)) {
            testSharedMethods.checkPrecisionAccuracy (exchange, skippedProperties, method, market['precision'], priceOrAmountKey);
        }
    }
    const limits = exchange.safeDict (market, 'limits', {});
    const limitsKeys = Object.keys (limits);
    const limitsKeysLength = limitsKeys.length;
    assert (limitsKeysLength >= 3, 'limits should have "amount", "price" and "cost" keys at least' + logText);
    if (!isInactiveMarket && !('limits' in skippedProperties)) {
        for (let i = 0; i < limitsKeys.length; i++) {
            const limitEntry = limits[limitsKeys[i]];
            testSharedMethods.assertGreaterOrEqual (exchange, skippedProperties, method, limitEntry, 'min', '0');
            testSharedMethods.assertGreater (exchange, skippedProperties, method, limitEntry, 'max', '0');
            const minString = exchange.safeString (limitEntry, 'min');
            if (minString !== undefined) {
                testSharedMethods.assertGreaterOrEqual (exchange, skippedProperties, method, limitEntry, 'max', minString);
            }
        }
    }
    if (!isInactiveMarket && !isPrediction) {
        testSharedMethods.assertValidCurrencyIdAndCode (exchange, skippedProperties, method, market, market['baseId'], market['base']);
        testSharedMethods.assertValidCurrencyIdAndCode (exchange, skippedProperties, method, market, market['quoteId'], market['quote']);
        testSharedMethods.assertValidCurrencyIdAndCode (exchange, skippedProperties, method, market, market['settleId'], market['settle']);
    }
    testSharedMethods.assertTimestamp (exchange, skippedProperties, method, market, undefined, 'created');
    if (!('marginModes' in skippedProperties)) {
        const marginModes = exchange.safeDict (market, 'marginModes', {});
        assert ('cross' in marginModes, 'marginModes should have "cross" key' + logText);
        assert ('isolated' in marginModes, 'marginModes should have "isolated" key' + logText);
        testSharedMethods.assertInArray (exchange, skippedProperties, method, marginModes, 'cross', [ true, false, undefined ]);
        testSharedMethods.assertInArray (exchange, skippedProperties, method, marginModes, 'isolated', [ true, false, undefined ]);
    }
}

export default testMarket;
