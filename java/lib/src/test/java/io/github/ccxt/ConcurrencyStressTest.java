package io.github.ccxt;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import io.github.ccxt.base.JsonHelper;
import io.github.ccxt.exchanges.Binance;
import java.util.HashMap;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.*;

/** Stress tests for async I/O concurrency, non-blocking sleeps, loadMarkets dedup, and randNumber. */
class ConcurrencyStressTest {
    private static final String MOCK_TICKER = "{\"symbol\":\"BTCUSDT\",\"lastPrice\":\"50000.00\",\"bidPrice\":\"49999.00\",\"askPrice\":\"50001.00\",\"volume\":\"1000.0\",\"openPrice\":\"49000.00\",\"highPrice\":\"51000.00\",\"lowPrice\":\"48000.00\"}";

    private static Binance loadedBinance(boolean withMock) {
        var exchange = new Binance();
        exchange.verbose = false;
        exchange.enableRateLimit = false;
        String proxy = System.getenv("CCXT_HTTPS_PROXY");
        if (proxy != null && !proxy.isEmpty()) exchange.httpsProxy = proxy;
        try { exchange.loadMarkets(false, new HashMap<>()).join(); }
        catch (Exception e) { assumeTrue(false, "Skipping: exchange not reachable (" + e.getMessage() + ")"); }
        if (withMock) exchange.setFetchResponse(JsonHelper.deserialize(MOCK_TICKER));
        return exchange;
    }

    @Test @Timeout(60)
    void testHighConcurrencyThroughFullCallChain() {
        var exchange = loadedBinance(true);
        int n = 200;
        var futures = new CompletableFuture<?>[n];
        var completed = new AtomicInteger();
        long start = System.currentTimeMillis();
        for (int i = 0; i < n; i++) futures[i] = exchange.fetchTickerAsync("BTC/USDT", null).thenAccept(r -> completed.incrementAndGet());
        CompletableFuture.allOf(futures).join();
        long elapsed = System.currentTimeMillis() - start;
        assertEquals(n, completed.get());
        assertTrue(elapsed < 15000, n + " concurrent mock requests took " + elapsed + "ms");
    }

    @Test @Timeout(15)
    void testConcurrentSleepsDoNotBlockPoolThreads() {
        Exchange exchange = new Binance();
        int n = 100;
        long sleepMs = 200;
        int poolSize = ForkJoinPool.commonPool().getParallelism();
        var futures = new CompletableFuture<?>[n];
        long start = System.currentTimeMillis();
        for (int i = 0; i < n; i++) futures[i] = exchange.sleep(sleepMs);
        CompletableFuture.allOf(futures).join();
        long elapsed = System.currentTimeMillis() - start;
        assertTrue(elapsed < 1500, n + " concurrent " + sleepMs + "ms sleeps took " + elapsed + "ms (pool=" + poolSize + ")");
    }

    @Test @Timeout(30)
    void testPlatformThreadCountStaysBounded() {
        var exchange = loadedBinance(true);
        int n = 100, before = Thread.activeCount();
        var futures = new CompletableFuture<?>[n];
        for (int i = 0; i < n; i++) futures[i] = exchange.fetchTickerAsync("BTC/USDT", null);
        CompletableFuture.allOf(futures).join();
        int growth = Thread.activeCount() - before;
        assertTrue(growth < n, "Platform thread count grew by " + growth + " for " + n + " requests");
    }

    @Test @Timeout(60)
    void testExceptionPropagationUnderConcurrency() {
        var exchange = loadedBinance(false);
        int n = 10;
        var exceptions = new AtomicInteger();
        var futures = new CompletableFuture<?>[n];
        for (int i = 0; i < n; i++) {
            futures[i] = exchange.fetchTickerAsync("INVALID/NOTEXIST_" + i, null).exceptionally(ex -> { exceptions.incrementAndGet(); return null; });
        }
        CompletableFuture.allOf(futures).join();
        assertEquals(n, exceptions.get(), "All invalid symbol requests should propagate exceptions");
    }

    @Test @Timeout(60)
    @SuppressWarnings("unchecked")
    void testLoadMarketsConcurrentDedup() throws Exception {
        var exchange = new Binance();
        exchange.verbose = false;
        exchange.enableRateLimit = false;
        int n = 50;
        CompletableFuture<Object>[] futures = new CompletableFuture[n];
        Thread[] threads = new Thread[n];
        var barrier = new CountDownLatch(1);
        for (int i = 0; i < n; i++) {
            final int idx = i;
            threads[i] = new Thread(() -> {
                try { barrier.await(); futures[idx] = exchange.loadMarkets(false, new HashMap<>()); }
                catch (Exception ignored) {}
            });
            threads[i].start();
        }
        barrier.countDown();
        for (Thread t : threads) t.join();
        for (int i = 0; i < n; i++) assertNotNull(futures[i], "Caller " + i + " got null future");
        try { CompletableFuture.allOf(futures).get(30, TimeUnit.SECONDS); }
        catch (Exception e) { assumeTrue(false, "Exchange unreachable: " + e.getMessage()); }
    }

    @Test void testRandNumberWidthAndNonZeroLeading() {
        var exchange = new Binance();
        for (int size = 1; size <= 9; size++) {
            for (int trial = 0; trial < 200; trial++) {
                int n = exchange.randNumber(size);
                assertEquals(size, String.valueOf(n).length(), "randNumber(" + size + ")=" + n);
            }
        }
        assertEquals(0, exchange.randNumber(0));
    }
}
