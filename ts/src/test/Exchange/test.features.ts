import { Exchange } from "../../../ccxt.js";
import testSharedMethods from './base/test.sharedMethods.js';

async function testFeatures (exchange: Exchange, skippedProperties: object) {
    const marketTypes = [ 'spot', 'swap', 'cfd', 'future', 'option' ];
    const subTypes = [ 'linear', 'inverse' ];
    const features = exchange.features;
    const keys = Object.keys (features);
    for (let i = 0; i < keys.length; i++) {
        testSharedMethods.assertInArray (exchange, skippedProperties, 'features', keys, i, marketTypes);
        const marketType = keys[i];
        const value = exchange.safeDict (features, marketType);
        if (value === undefined) {
            continue;
        }
        if (marketType === 'spot') {
            testFeaturesInner (exchange, skippedProperties, value);
        } else {
            const subKeys = Object.keys (value);
            for (let j = 0; j < subKeys.length; j++) {
                testSharedMethods.assertInArray (exchange, skippedProperties, 'features', subKeys, j, subTypes);
                const subValue = exchange.safeDict (value, subKeys[j]);
                if (subValue !== undefined) {
                    testFeaturesInner (exchange, skippedProperties, subValue);
                }
            }
        }
    }
    return true;
}

function testFeaturesInner (exchange: Exchange, skippedProperties: object, featureObj: any) {
    const triggerTypes = { 'mark': false, 'last': false, 'index': false };
    const format = {
        'sandbox': false,
        'createOrder': {
            'marginMode': false, 'triggerPrice': false, 'triggerPriceType': triggerTypes,
            'stopLossPrice': false, 'takeProfitPrice': false,
            'attachedStopLossTakeProfit': { 'triggerPriceType': { 'last': false, 'mark': false, 'index': false }, 'price': false },
            'timeInForce': { 'GTC': false, 'IOC': false, 'FOK': false, 'PO': false, 'GTD': false },
            'hedged': false, 'trailing': false,
        },
        'createOrders': { 'max': 5 },
        'fetchMyTrades': { 'marginMode': false, 'daysBack': 0, 'limit': 0, 'untilDays': 0, 'symbolRequired': false },
        'fetchOrder': { 'marginMode': false, 'trigger': false, 'trailing': false, 'symbolRequired': false },
        'fetchOpenOrders': { 'marginMode': false, 'limit': 0, 'trigger': false, 'trailing': false, 'symbolRequired': false },
        'fetchOrders': { 'marginMode': false, 'limit': 0, 'daysBack': 0, 'untilDays': 0, 'trigger': false, 'trailing': false, 'symbolRequired': false },
        'fetchClosedOrders': { 'marginMode': false, 'limit': 0, 'daysBack': 0, 'daysBackCanceled': 0, 'untilDays': 0, 'trigger': false, 'trailing': false, 'symbolRequired': false },
        'fetchOHLCV': { 'limit': 0 },
    };
    const featureKeys = Object.keys (featureObj);
    const allMethods = Object.keys (exchange.has);
    for (let i = 0; i < featureKeys.length; i++) {
        testSharedMethods.assertInArray (exchange, skippedProperties, 'features', featureKeys, i, allMethods);
        testSharedMethods.assertStructure (exchange, skippedProperties, 'features', featureObj, format, undefined, true);
    }
    const fetchOHLCV = exchange.safeDict (featureObj, 'fetchOHLCV');
    if (fetchOHLCV !== undefined) {
        testSharedMethods.assertInArray (exchange, skippedProperties, 'features', fetchOHLCV, 'volume', [ 'base', 'quote', 'contracts' ]);
    }
}

export default testFeatures;
