package io.github.ccxt;

import static org.junit.jupiter.api.Assertions.*;

import io.github.ccxt.types.MarketInterface;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.*;

/** Verifies concurrent loadMarkets(true) callers collapse onto a single in-flight helper fetch. */
class LoadMarketsConcurrencyTest {
    private static class CountingExchange extends Exchange {
        final AtomicInteger fetchCount = new AtomicInteger();
        final CompletableFuture<Object> gate = new CompletableFuture<>();
        @Override public CompletableFuture<Object> loadMarketsHelper(boolean reload) {
            fetchCount.incrementAndGet();
            return gate.thenApply(v -> { this.markets = new HashMap<>(); return this.markets; });
        }
    }

    @Test @Timeout(10)
    @SuppressWarnings("unchecked")
    void concurrentReloadCallsCollapseToSingleFetch() throws Exception {
        var ex = new CountingExchange();
        int threads = 20;
        CountDownLatch start = new CountDownLatch(1), finished = new CountDownLatch(threads);
        CompletableFuture<Map<String, MarketInterface>>[] futures = new CompletableFuture[threads];
        for (int i = 0; i < threads; i++) {
            final int idx = i;
            Thread.ofVirtual().start(() -> {
                try { start.await(); futures[idx] = ex.loadMarketsAsync(true); }
                catch (InterruptedException ignored) {}
                finally { finished.countDown(); }
            });
        }
        start.countDown();
        assertTrue(finished.await(5, TimeUnit.SECONDS), "threads didn't all start");
        assertEquals(1, ex.fetchCount.get(), "expected single fetch, observed " + ex.fetchCount.get());
        ex.gate.complete(null);
        for (var f : futures) assertNotNull(f.get(2, TimeUnit.SECONDS));
    }
}
