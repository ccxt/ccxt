import assert from 'assert';
import { Exchange } from "../../../ccxt.js";
import testMarket from './base/test.market.js';
import testSharedMethods from './base/test.sharedMethods.js';
import type { Dict } from '../../base/types.js';

async function testFetchMarkets (exchange: Exchange, skippedProperties: object) {
    const method = 'fetchMarkets';
    const markets = await exchange.fetchMarkets ();
    testSharedMethods.assertDictionaryResponse (exchange, method, markets);
    const marketValues = Object.values (markets);
    testSharedMethods.assertNonEmtpyArray (exchange, skippedProperties, method, marketValues);
    for (let i = 0; i < marketValues.length; i++) {
        const marketItem: any = exchange.safeDict (marketValues, i, {});
        testMarket (exchange, skippedProperties, method, marketItem);
    }
    detectMarketConflicts (exchange, markets);
    return true;
}

function detectMarketConflicts (exchange: Exchange, marketValues: any[]) {
    // detect if there are markets with different ids for the same symbol
    const ids: Dict = {};
    for (let i = 0; i < marketValues.length; i++) {
        const market = exchange.safeDict (marketValues, i, {});
        const symbol = market['symbol'];
        if (!(symbol in ids)) {
            ids[symbol] = market['id'];
        } else {
            const isDifferent = ids[symbol] !== market['id'];
            assert (!isDifferent, exchange.id + ' fetchMarkets() has different ids for the same symbol: ' + symbol + ' ' + ids[symbol] + ' ' + market['id']);
        }
    }
    return true;
}

export default testFetchMarkets;
