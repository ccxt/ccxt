import assert from 'assert';
import { Exchange } from "../../../ccxt.js";
import testOrderBook from './base/test.orderBook.js';
import testSharedMethods from './base/test.sharedMethods.js';

async function testFetchOrderBooks (exchange: Exchange, skippedProperties: object) {
    const method = 'fetchOrderBooks';
    const symbols = exchange.symbols;
    assert (symbols !== undefined, exchange.id + ' ' + method + ' requires exchange.symbols to be loaded');
    const symbol = symbols[0];
    const orderBooks = await exchange.fetchOrderBooks ([ symbol ]);
    testSharedMethods.assertDictionaryResponse (exchange, method, orderBooks);
    const orderBookKeys = Object.keys (orderBooks);
    assert (orderBookKeys.length > 0, exchange.id + ' ' + method + ' returned 0 length data');
    for (let i = 0; i < orderBookKeys.length; i++) {
        const symbolInner = orderBookKeys[i];
        testOrderBook (exchange, skippedProperties, method, exchange.safeValue (orderBooks, symbolInner), symbolInner);
    }
    return true;
}

export default testFetchOrderBooks;
