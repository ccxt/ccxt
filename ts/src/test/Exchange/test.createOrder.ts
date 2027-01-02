import assert from 'assert';
import testSharedMethods from './base/test.sharedMethods.js';
import testOrder from './base/test.order.js';
import Precise from '../../base/Precise.js';
import type { Order, Num, Str, Dict, NullableDict } from '../../base/types.js';

function tcoDebug (exchange: any, symbol: Str, message: Str) {
    const debugCreateOrder = true;
    if (debugCreateOrder) {
        const msg = ' >>>>> testCreateOrder [' + (exchange['id']).toString () + ' : ' + symbol + '] ' + message;
        console.log (msg);
    }
    return true;
}

async function testCreateOrder (exchange: any, skippedProperties: any, symbol: string) {
    const logPrefix = testSharedMethods.logTemplate (exchange, 'createOrder', [ symbol ]);
    const hasCancelOrder = (exchange.has['cancelOrder'] !== undefined) && (exchange.has['cancelOrder'] !== false);
    const hasCancelOrders = (exchange.has['cancelOrders'] !== undefined) && (exchange.has['cancelOrders'] !== false);
    const hasCancelAllOrders = (exchange.has['cancelAllOrders'] !== undefined) && (exchange.has['cancelAllOrders'] !== false);
    assert (hasCancelOrder || hasCancelOrders || hasCancelAllOrders, logPrefix + ' does not have cancelOrder|cancelOrders|canelAllOrders method, which is needed to make tests for `createOrder` method. Skipping the test...');
    const limitPriceSafetyMultiplierFromMedian = 1.045;
    const market = exchange.market (symbol);
    const isSwapFuture = (market['swap'] === true) || (market['future'] === true);
    assert ((exchange.has['fetchBalance'] !== undefined) && (exchange.has['fetchBalance'] !== false), logPrefix + ' does not have fetchBalance() method, which is needed to make tests for `createOrder` method. Skipping the test...');
    const balance = await exchange.fetchBalance ();
    const initialBaseBalance = exchange.safeDict (balance, market['base'], {})['free'];
    const initialQuoteBalance = exchange.safeDict (balance, market['quote'], {})['free'];
    assert (initialQuoteBalance !== undefined, logPrefix + ' - testing account not have balance of' + market['quote'] + ' in fetchBalance() which is required to test');
    tcoDebug (exchange, symbol, 'fetched balance for ' + symbol + ' : ' + initialBaseBalance.toString () + ' ' + market['base'] + '/' + initialQuoteBalance + ' ' + market['quote']);
    const bestBidAsk = await testSharedMethods.fetchBestBidAsk (exchange, 'createOrder', symbol);
    const bestBid = exchange.safeNumber (bestBidAsk, 0, 0);
    const bestAsk = exchange.safeNumber (bestBidAsk, 1, 0);
    tcoDebug (exchange, symbol, '### SCENARIO 1 ###');
    await tcoCreateUnfillableOrder (exchange, market, logPrefix, skippedProperties, bestBid, bestAsk, limitPriceSafetyMultiplierFromMedian, 'buy');
    if (isSwapFuture) {
        await tcoCreateUnfillableOrder (exchange, market, logPrefix, skippedProperties, bestBid, bestAsk, limitPriceSafetyMultiplierFromMedian, 'sell');
    }
    tcoDebug (exchange, symbol, '### SCENARIO 1 PASSED ###');
    tcoDebug (exchange, symbol, '### SCENARIO 2 ###');
    await tcoCreateFillableOrder (exchange, market, logPrefix, skippedProperties, bestBid, bestAsk, limitPriceSafetyMultiplierFromMedian, 'buy');
    if (isSwapFuture) {
        await tcoCreateFillableOrder (exchange, market, logPrefix, skippedProperties, bestBid, bestAsk, limitPriceSafetyMultiplierFromMedian, 'sell');
    }
    tcoDebug (exchange, symbol, '### SCENARIO 2 PASSED ###');
    return true;
}

async function tcoCreateUnfillableOrder (exchange: any, market: Dict, logPrefix: string, skippedProperties: any, bestBid: number, bestAsk: number, limitPriceSafetyMultiplierFromMedian: number, buyOrSell: string, predefinedAmount: Num = undefined) {
    try {
        const symbol = market['symbol'];
        const minimumPrice = exchange.safeNumber (exchange.safeDict (market['limits'], 'price', {}), 'min');
        const maximumPrice = exchange.safeNumber (exchange.safeDict (market['limits'], 'price', {}), 'max');
        let limitBuyPrice_nonFillable = bestBid / limitPriceSafetyMultiplierFromMedian;
        if (minimumPrice !== undefined && limitBuyPrice_nonFillable < minimumPrice) {
            limitBuyPrice_nonFillable = minimumPrice;
        }
        let limitSellPrice_nonFillable = bestAsk * limitPriceSafetyMultiplierFromMedian;
        if (maximumPrice !== undefined && limitSellPrice_nonFillable > maximumPrice) {
            limitSellPrice_nonFillable = maximumPrice;
        }
        const targetPrice = (buyOrSell === 'buy') ? limitBuyPrice_nonFillable : limitSellPrice_nonFillable;
        const orderAmount = tcoGetMinimumAmountForLimitPrice (exchange, market, targetPrice, predefinedAmount);
        const createdOrder: Order = await tcoCreateOrderSafe (exchange, symbol, 'limit', buyOrSell, orderAmount, targetPrice, {}, skippedProperties);
        const fetchedOrder = await testSharedMethods.fetchOrder (exchange, symbol, createdOrder['id'], skippedProperties);
        if (fetchedOrder !== undefined) {
            testOrder (exchange, skippedProperties, 'createOrder', fetchedOrder, symbol, exchange.milliseconds ());
        }
        testSharedMethods.assertOrderState (exchange, skippedProperties, 'createdOrder', createdOrder, 'open', false);
        testSharedMethods.assertOrderState (exchange, skippedProperties, 'fetchedOrder', fetchedOrder, 'open', true);
        testSharedMethods.assertInArray (exchange, skippedProperties, 'createdOrder', createdOrder, 'side', [ undefined, buyOrSell ]);
        testSharedMethods.assertInArray (exchange, skippedProperties, 'fetchedOrder', fetchedOrder, 'side', [ undefined, buyOrSell ]);
        await tcoCancelOrder (exchange, symbol, createdOrder['id']);
    } catch (e) {
        throw new Error (logPrefix + ' failed for Scenario 1: ' + (e as Error).toString ());
    }
    return true;
}

async function tcoCreateFillableOrder (exchange: any, market: Dict, logPrefix: string, skippedProperties: any, bestBid: number, bestAsk: number, limitPriceSafetyMultiplierFromMedian: number, buyOrSellString: string, predefinedAmount: Num = undefined) {
    try {
        const isSwapFuture = (market['swap'] === true) || (market['future'] === true);
        const isBuy = (buyOrSellString === 'buy');
        const entrySide = isBuy ? 'buy' : 'sell';
        const exitSide = isBuy ? 'sell' : 'buy';
        const entryorderPrice = isBuy ? bestAsk * limitPriceSafetyMultiplierFromMedian : bestBid / limitPriceSafetyMultiplierFromMedian;
        const exitorderPrice = isBuy ? bestBid / limitPriceSafetyMultiplierFromMedian : bestAsk * limitPriceSafetyMultiplierFromMedian;
        const symbol = market['symbol'];
        const entryAmount = tcoGetMinimumAmountForLimitPrice (exchange, market, entryorderPrice);
        const entryorderFilled = await tcoCreateOrderSafe (exchange, symbol, 'limit', entrySide, entryAmount, entryorderPrice, {}, skippedProperties);
        await tcoTryCancelOrder (exchange, symbol, entryorderFilled, skippedProperties);
        const entryorderFetched = await testSharedMethods.fetchOrder (exchange, symbol, exchange.safeString (entryorderFilled, 'id'), skippedProperties);
        tcoAssertFilledOrder (exchange, market, logPrefix, skippedProperties, entryorderFilled, entryorderFetched, entrySide, entryAmount);
        const amountToClose = exchange.safeNumber (entryorderFetched, 'filled');
        const params: Dict = {};
        if (isSwapFuture) {
            params['reduceOnly'] = true;
        }
        const exitorderPriceArg = (market['spot'] === true) ? undefined : exitorderPrice;
        const exitorderFilled = await tcoCreateOrderSafe (exchange, symbol, 'market', exitSide, amountToClose, exitorderPriceArg, params, skippedProperties);
        const exitorderFetched = await testSharedMethods.fetchOrder (exchange, symbol, exchange.safeString (exitorderFilled, 'id'), skippedProperties);
        tcoAssertFilledOrder (exchange, market, logPrefix, skippedProperties, exitorderFilled, exitorderFetched, exitSide, amountToClose);
    } catch (e) {
        throw new Error ('failed for Scenario 2: ' + (e as Error).toString ());
    }
    return true;
}

function tcoAssertFilledOrder (exchange: any, market: Dict, logPrefix: string, skippedProperties: any, createdOrder: any, fetchedOrder: any, requestedSide: string, requestedAmount: number) {
    const precisionAmount = exchange.safeString (market['precision'], 'amount');
    const entryorderAmountString = exchange.numberToString (requestedAmount);
    const filledString = exchange.safeString (fetchedOrder, 'filled');
    assert (filledString !== undefined, logPrefix + ' order should be filled, but it is not. ' + exchange.json (fetchedOrder));
    assert (Precise.stringLe (filledString, Precise.stringAdd (entryorderAmountString, precisionAmount)), logPrefix + ' filled amount is more than expected, possibly some implementation issue. ' + exchange.json (fetchedOrder));
    assert (Precise.stringGe (filledString, Precise.stringSub (entryorderAmountString, precisionAmount)), logPrefix + ' filled amount is less than expected, possibly some implementation issue. ' + exchange.json (fetchedOrder));
    testSharedMethods.assertOrderState (exchange, skippedProperties, 'createdOrder', createdOrder, 'closed', false);
    testSharedMethods.assertOrderState (exchange, skippedProperties, 'fetchedOrder', fetchedOrder, 'closed', true);
    testSharedMethods.assertInArray (exchange, skippedProperties, 'createdOrder', createdOrder, 'side', [ undefined, requestedSide ]);
    testSharedMethods.assertInArray (exchange, skippedProperties, 'fetchedOrder', fetchedOrder, 'side', [ undefined, requestedSide ]);
    return true;
}

async function tcoCancelOrder (exchange: any, symbol: Str, orderId: Str = undefined) {
    const logPrefix = testSharedMethods.logTemplate (exchange, 'createOrder', [ symbol ]);
    let usedMethod = '';
    let cancelResult: NullableDict = undefined;
    if ((exchange.has['cancelOrder'] !== undefined) && (exchange.has['cancelOrder'] !== false) && (orderId !== undefined)) {
        usedMethod = 'cancelOrder';
        cancelResult = await exchange.cancelOrder (orderId, symbol);
    } else if ((exchange.has['cancelAllOrders'] !== undefined) && (exchange.has['cancelAllOrders'] !== false)) {
        usedMethod = 'cancelAllOrders';
        cancelResult = await exchange.cancelAllOrders (symbol);
    } else if ((exchange.has['cancelOrders'] !== undefined) && (exchange.has['cancelOrders'] !== false)) {
        throw new Error (logPrefix + ' cancelOrders method is not unified yet, coming soon...');
    }
    tcoDebug (exchange, symbol, 'canceled order using ' + usedMethod + ':' + (cancelResult as Dict)['id']);
    return true;
}

async function tcoCreateOrderSafe (exchange: any, symbol: string, orderType: string, side: string, amount: number, price: Num, params: Dict, skippedProperties: object) {
    tcoDebug (exchange, symbol, 'Executing createOrder ' + orderType + ' ' + side + ' ' + amount + ' ' + price + ' ' + exchange.json (params));
    const order = await exchange.createOrder (symbol, orderType, side, amount, price, params);
    try {
        testOrder (exchange, skippedProperties, 'createOrder', order, symbol, Date.now ());
    } catch (e) {
        if (orderType !== 'market') {
            await tcoTryCancelOrder (exchange, symbol, order, skippedProperties);
        }
        throw e;
    }
    return order;
}

function tcoMinimumLimit (exchange: any, market: Dict, key: string) {
    const minVal = exchange.safeNumber (exchange.safeDict (market['limits'], key, {}), 'min');
    assert (minVal !== undefined, exchange.id + ' ' + market['symbol'] + ' can not determine minimum ' + key + ' for order');
    return minVal;
}

function tcoGetMinimumAmountForLimitPrice (exchange: any, market: Dict, price: number, predefinedAmount: Num = undefined) {
    const minimumAmount = tcoMinimumLimit (exchange, market, 'amount');
    const minimumCost = tcoMinimumLimit (exchange, market, 'cost');
    let finalAmount = minimumAmount;
    if (minimumCost !== undefined && (minimumAmount * price < minimumCost)) {
        finalAmount = minimumCost / price;
    }
    if (predefinedAmount !== undefined) {
        finalAmount = Math.max (finalAmount, predefinedAmount);
    }
    let amountPrecision = exchange.safeNumber (market['precision'], 'amount');
    if (amountPrecision === undefined) {
        amountPrecision = 0.000000000000001;
    } else if (exchange.precisionMode !== 4) {
        amountPrecision = 1 / Math.pow (10, amountPrecision);
    }
    finalAmount = (finalAmount + amountPrecision) * 1.10;
    return parseFloat (exchange.decimalToPrecision (finalAmount, 2, exchange.safeValue (market['precision'], 'amount'), exchange.precisionMode) as string);
}

async function tcoTryCancelOrder (exchange: any, symbol: Str, order: any, skippedProperties: any) {
    const orderId = exchange.safeString (order, 'id');
    const orderFetched = await testSharedMethods.fetchOrder (exchange, symbol, orderId, skippedProperties);
    if (orderFetched === undefined) {
        return true;
    }
    if (exchange.inArray (orderFetched['status'], [ 'open', 'pending', undefined ]) === true) {
        tcoDebug (exchange, symbol, 'trying to cancel the remaining amount of partially filled order...');
        try {
            await tcoCancelOrder (exchange, symbol, orderId);
        } catch (e) {
            tcoDebug (exchange, symbol, ' a moment ago order was reported as pending, but could not be cancelled at this moment. Exception message: ' + (e as Error).toString ());
        }
    } else {
        tcoDebug (exchange, symbol, 'order is already closed/filled, no need to cancel it');
    }
    return true;
}

export default testCreateOrder;
