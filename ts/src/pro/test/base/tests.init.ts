
import testWsOrderBook from "./test.orderBook.js";
import testWsOrderBookSideNative from "./test.orderBookSideNative.js";
import testWsCache from "./test.cache.js";
import testBackpackOrderBookReconnect from "./test.orderBookReconnect.backpack.js";
import testWsCacheNative from "./test.cacheNative.js";
import testWsSingleFlight from "./test.singleFlight.js";
import testWsSingleFlightWiring from "./test.singleFlightWiring.js";
import testBitvavoOrderBookReconnect from "./test.orderBookReconnect.bitvavo.js";
import testWsKeepAliveTimeout from "./test.keepAliveTimeout.js";
import testWsClientThrottleWiring from "./test.clientThrottleWiring.js";
import testBingxOrderFreshness from "./test.bingxOrderFreshness.js";
import testHyperliquidPendingUnsubscribe from "./test.pendingUnsubscribe.hyperliquid.js";
import testXtOrderBookReconnect from "./test.orderBookReconnect.xt.js";
import testHyperliquidUncorrelatedError from "./test.uncorrelatedError.hyperliquid.js";
import testKucoinUtaLogin from "./test.utaLogin.kucoin.js";
import testWatchPositionsNewUpdatesBinance from "./test.watchPositionsNewUpdates.binance.js";

async function testBaseWs () {
    testWsOrderBook ();
    testWsOrderBookSideNative (); // js-only: compares with a reference that moves the whole index
    testWsCache ();
    await testBackpackOrderBookReconnect ();
    testWsCacheNative (); // js-only: removeAt () has no port equivalent
    testBingxOrderFreshness (); // js-only: native handler/cache regression test
    // todo : testWsClose ();
    await testWsSingleFlight ();
    await testWsSingleFlightWiring ();
    await testBitvavoOrderBookReconnect ();
    await testWsKeepAliveTimeout ();
    await testWsClientThrottleWiring ();
    await testHyperliquidPendingUnsubscribe ();
    await testXtOrderBookReconnect ();
    await testHyperliquidUncorrelatedError ();
    await testKucoinUtaLogin ();
    await testWatchPositionsNewUpdatesBinance (); // js-only: native handler/cache regression test
}

export default testBaseWs;
