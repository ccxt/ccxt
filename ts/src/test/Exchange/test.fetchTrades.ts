import assert from 'assert';
import { Exchange } from "../../../ccxt.js";
import testSharedMethods from './base/test.sharedMethods.js';
import testTrade from './base/test.trade.js';
import Precise from '../../base/Precise.js';

async function testFetchTrades (exchange: Exchange, skippedProperties: object, symbol: string) {
    const method = 'fetchTrades';
    const trades = await exchange.fetchTrades (symbol, undefined, 12000);
    testSharedMethods.assertNonEmtpyArray (exchange, skippedProperties, method, trades);
    const now = exchange.milliseconds ();
    for (let i = 0; i < trades.length; i++) {
        testTrade (exchange, skippedProperties, method, trades[i], symbol, now, true);
    }
    const tradesLength = trades.length;
    if (!('requireBothSides' in skippedProperties) && tradesLength > 99) {
        const grouped = exchange.groupBy (trades, 'side');
        const msg = 'Both sides of trades are not being returned, instead only one side is being returned. If this error happens consistently, then it might be an implementation issue' + testSharedMethods.logTemplate (exchange, method, trades);
        assert (('buy' in grouped), msg);
        assert (('sell' in grouped), msg);
    }
    if (!('timestampSort' in skippedProperties)) {
        testSharedMethods.assertTimestampOrder (exchange, method, symbol, trades);
    }
    if (!('side' in skippedProperties) && !('sideSequence' in skippedProperties)) {
        await helperTestFetchTradesSideSequence (exchange, skippedProperties, symbol, method, trades);
    }
    return true;
}

async function helperTestFetchTradesSideSequence (exchange: Exchange, skippedProperties: object, symbol: string, method: string, trades: any[]) {
    let lastTs = undefined;
    let lastPrice = undefined;
    let lastSide = undefined;
    let lastTrade: object | undefined = undefined;
    for (let i = 0; i < trades.length; i++) {
        const trade = exchange.safeDict (trades, i, {});
        const ts = trade['timestamp'];
        const price = exchange.safeString (trade, 'price');
        const side = trade['side'];
        if ((ts === lastTs) && (side === lastSide) && !Precise.stringEq (price, lastPrice)) {
            const pair = { 'previous': lastTrade, 'current': trade };
            if (Precise.stringGt (price, lastPrice)) {
                assert (side === 'buy', 'Price is increasing, but side is not `buy`, either implementation needs fix or exchange returns unsorted trades, so add "sideSequence" skip' + testSharedMethods.logTemplate (exchange, method, pair));
            } else if (Precise.stringLt (price, lastPrice)) {
                assert (side === 'sell', 'Price is decreasing, but side is not `sell`, either implementation needs fix or exchange returns unsorted trades, so add "sideSequence" skip' + testSharedMethods.logTemplate (exchange, method, pair));
            }
        }
        lastPrice = price;
        lastTs = ts;
        lastSide = side;
        lastTrade = trade;
    }
    return true;
}

export default testFetchTrades;
