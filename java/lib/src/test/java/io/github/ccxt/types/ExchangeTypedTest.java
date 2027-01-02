package io.github.ccxt.types;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import io.github.ccxt.errors.*;
import io.github.ccxt.exchanges.Binance;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;
import org.junit.jupiter.api.*;

/** Live tests for ExchangeTyped wrapper: exceptions, concurrency, rate limiting, and typed payloads. */
class ExchangeTypedTest {
    static Binance exchange;

    @BeforeAll static void setup() {
        exchange = new Binance();
        exchange.verbose = false;
        String proxy = System.getenv("CCXT_HTTPS_PROXY");
        if (proxy != null && !proxy.isEmpty()) exchange.httpsProxy = proxy;
        try { exchange.loadMarkets(false); }
        catch (Exception e) { assumeTrue(false, "Skipping: exchange not reachable (" + e.getMessage() + ")"); }
    }

    @Test void testExceptionPropagation() throws Exception {
        var badSym = assertThrows(ExchangeError.class, () -> exchange.fetchTicker("INVALID/NOTEXIST"));
        assertTrue(badSym instanceof BadSymbol || badSym instanceof BadRequest || badSym instanceof ExchangeError,
                "Expected exchange error, got: " + badSym.getClass().getSimpleName() + ": " + badSym.getMessage());

        var exec = assertThrows(ExecutionException.class,
                () -> exchange.fetchTickerAsync("INVALID/NOTEXIST", null).get(30, TimeUnit.SECONDS));
        Throwable cause = unwrap(exec);
        assertTrue(cause instanceof BadSymbol || cause instanceof BadRequest || cause instanceof ExchangeError,
                "Expected exchange error, got: " + cause.getClass().getSimpleName());

        var auth = assertThrows(ExchangeError.class, () -> exchange.fetchBalance());
        assertTrue(auth instanceof AuthenticationError || auth instanceof ExchangeError,
                "Expected AuthenticationError, got: " + auth.getClass().getSimpleName() + ": " + auth.getMessage());

        var bogus = assertThrows(ExchangeError.class, () -> exchange.fetchTicker("TOTALLY/BOGUS"));
        assertTrue(bogus.getMessage() != null && !bogus.getMessage().isEmpty(), "Error message should not be empty");
    }

    @Test void testConcurrentFetchTickers() throws Exception {
        String[] symbols = {"BTC/USDT", "ETH/USDT", "BNB/USDT", "SOL/USDT", "XRP/USDT"};
        var latch = new CountDownLatch(symbols.length);
        var successes = new AtomicInteger();
        var firstError = new AtomicReference<Throwable>();
        for (String symbol : symbols) {
            Thread.ofVirtual().start(() -> {
                try {
                    Ticker t = exchange.fetchTicker(symbol);
                    assertTrue(t.symbol != null && t.last != null && t.last > 0);
                    successes.incrementAndGet();
                } catch (Throwable e) { firstError.compareAndSet(null, e); }
                finally { latch.countDown(); }
            });
        }
        assertTrue(latch.await(60, TimeUnit.SECONDS), "All threads should complete within 60s");
        if (firstError.get() != null) fail("Concurrent fetch failed: " + firstError.get().getMessage());
        assertEquals(symbols.length, successes.get(), "All concurrent fetches should succeed");
    }

    @Test void testConcurrentAsyncFetches() throws Exception {
        var symbols = List.of("BTC/USDT", "ETH/USDT", "BNB/USDT");
        var futures = symbols.stream().map(s -> exchange.fetchTickerAsync(s, null)).toList();
        CompletableFuture.allOf(futures.toArray(new CompletableFuture<?>[0])).get(30, TimeUnit.SECONDS);
        for (int i = 0; i < symbols.size(); i++) {
            Ticker t = futures.get(i).get();
            assertEquals(symbols.get(i), t.symbol);
            assertTrue(t.last > 0);
        }
    }

    @Test void testRateLimiterThrottlesRealRequests() throws Exception {
        assertTrue(exchange.enableRateLimit, "Rate limiting should be enabled");
        long start = System.currentTimeMillis();
        var futures = new CompletableFuture<?>[10];
        for (int i = 0; i < futures.length; i++) futures[i] = exchange.fetchTickerAsync("BTC/USDT", null);
        CompletableFuture.allOf(futures).get(120, TimeUnit.SECONDS);
        long elapsed = System.currentTimeMillis() - start;
        assertTrue(elapsed >= 200, "10 requests with rate limiting should take at least 200ms, took " + elapsed + "ms");
        for (var f : futures) assertTrue(f.isDone() && !f.isCompletedExceptionally());
    }

    @Test void testTypedResponses() {
        var trades = exchange.fetchTrades("BTC/USDT");
        assertTrue(trades != null && !trades.isEmpty());
        var first = trades.get(0);
        assertTrue(first.price != null && first.amount != null && ("buy".equals(first.side) || "sell".equals(first.side)),
                "side should be buy or sell, got: " + first.side);

        var ob = exchange.fetchOrderBook("BTC/USDT");
        assertTrue(ob.bids != null && !ob.bids.isEmpty() && ob.asks != null && !ob.asks.isEmpty());
        var bestBid = ob.bids.get(0);
        assertEquals(2, bestBid.size(), "Order book entry should have [price, amount]");
        assertTrue(bestBid.get(0) > 0 && bestBid.get(1) > 0);
        if (ob.bids.size() > 1) assertTrue(ob.bids.get(0).get(0) >= ob.bids.get(1).get(0));
        if (ob.asks.size() > 1) assertTrue(ob.asks.get(0).get(0) <= ob.asks.get(1).get(0));

        var candles = exchange.fetchOHLCVAsync("BTC/USDT", "1h", null, 5L, null).join();
        assertTrue(candles != null && !candles.isEmpty() && candles.size() <= 5);
        var c = candles.get(0);
        for (Object v : new Object[]{ c.timestamp, c.open, c.high, c.low, c.close, c.volume }) assertNotNull(v);
        assertTrue(c.high >= c.low && c.high >= c.open && c.high >= c.close);

        var btc = exchange.loadMarkets(false).get("BTC/USDT");
        assertNotNull(btc);
        assertEquals("BTC/USDT", btc.symbol);
        assertEquals("BTC", btc.base);
        assertEquals("USDT", btc.quote);
        for (Object v : new Object[]{ btc.id, btc.type, btc.precision, btc.limits }) assertNotNull(v);
    }

    private static Throwable unwrap(Throwable t) {
        while ((t instanceof CompletionException || t instanceof ExecutionException) && t.getCause() != null) t = t.getCause();
        while (t instanceof RuntimeException && t.getCause() != null && !(t instanceof BaseError)) t = t.getCause();
        return t;
    }
}
