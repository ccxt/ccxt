import assert from 'assert';
import { Exchange, OrderBook } from "../../../../ccxt.js";
import Precise from '../../../base/Precise.js';
import testSharedMethods from './test.sharedMethods.js';

function testOrderBook (exchange: Exchange, skippedProperties: object, method: string, orderbook: OrderBook, symbol: string | undefined) {
    if (exchange.safeBool (exchange.has, 'prediction', false)) {
        skippedProperties = exchange.extend ({ 'symbol': true }, skippedProperties);
    }
    const format = {
        'symbol': 'ETH/BTC', 'timestamp': 1504224000000, 'datetime': '2017-09-01T00:00:00', 'nonce': 134234234,
        'asks': [ [ exchange.parseNumber ('1.24'), exchange.parseNumber ('0.453') ], [ exchange.parseNumber ('1.25'), exchange.parseNumber ('0.157') ] ],
        'bids': [ [ exchange.parseNumber ('1.23'), exchange.parseNumber ('0.123') ], [ exchange.parseNumber ('1.22'), exchange.parseNumber ('0.543') ] ],
    };
    testSharedMethods.assertStructure (exchange, skippedProperties, method, orderbook, format, [ 'nonce' ]);
    testSharedMethods.assertTimestampAndDatetime (exchange, skippedProperties, method, orderbook);
    testSharedMethods.assertSymbol (exchange, skippedProperties, method, orderbook, 'symbol', symbol);
    const logText = testSharedMethods.logTemplate (exchange, method, orderbook);
    const bids = exchange.safeList (orderbook, 'bids', []);
    const bidsLength = bids.length;
    for (let i = 0; i < bidsLength; i++) {
        const currentBidString = exchange.safeString (bids[i], 0);
        if (!('compareToNextItem' in skippedProperties) && (bidsLength > i + 1)) {
            const nextBidString = exchange.safeString (bids[i + 1], 0);
            assert (Precise.stringGt (currentBidString, nextBidString), 'current bid should be > than the next one: ' + currentBidString + '>' + nextBidString + logText);
        }
        if (!('compareToZero' in skippedProperties)) {
            testSharedMethods.assertGreater (exchange, skippedProperties, method, bids[i], 0, '0');
            testSharedMethods.assertGreater (exchange, skippedProperties, method, bids[i], 1, '0');
        }
    }
    const asks = exchange.safeList (orderbook, 'asks', []);
    const asksLength = asks.length;
    for (let i = 0; i < asksLength; i++) {
        const currentAskString = exchange.safeString (asks[i], 0);
        if (!('compareToNextItem' in skippedProperties) && (asksLength > i + 1)) {
            const nextAskString = exchange.safeString (asks[i + 1], 0);
            assert (Precise.stringLt (currentAskString, nextAskString), 'current ask should be < than the next one: ' + currentAskString + '<' + nextAskString + logText);
        }
        if (!('compareToZero' in skippedProperties)) {
            testSharedMethods.assertGreater (exchange, skippedProperties, method, asks[i], 0, '0');
            testSharedMethods.assertGreater (exchange, skippedProperties, method, asks[i], 1, '0');
        }
    }
    if (!('spread' in skippedProperties) && (bidsLength > 0) && (asksLength > 0)) {
        const firstBid = exchange.safeString (bids[0], 0);
        const firstAsk = exchange.safeString (asks[0], 0);
        assert (Precise.stringLt (firstBid, firstAsk), 'bids[0][0] (' + firstBid + ') should be < than asks[0][0] (' + firstAsk + ')' + logText);
    }
}

export default testOrderBook;
