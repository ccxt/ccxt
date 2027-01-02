package io.github.ccxt;

import static io.github.ccxt.TestSupport.map;
import static org.junit.jupiter.api.Assertions.*;

import java.util.Map;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;

class ThrottlerTest {
    private static Map<String, Object> config(double rateLimit, String algorithm) {
        return map("refillRate", 1.0 / rateLimit, "delay", 0.001, "capacity", 1.0, "cost", 1.0,
                "algorithm", algorithm, "rateLimit", rateLimit, "windowSize", 60000.0);
    }

    private static long runBatch(Throttler throttler, int count, long timeoutSec) throws Exception {
        long start = System.currentTimeMillis();
        var futures = new CompletableFuture<?>[count];
        for (int i = 0; i < count; i++) futures[i] = throttler.throttle(1.0);
        CompletableFuture.allOf(futures).get(timeoutSec, TimeUnit.SECONDS);
        return System.currentTimeMillis() - start;
    }

    @Test void testLeakyBucketAndRollingWindowBasics() throws Exception {
        new Throttler(config(50, "leakyBucket")).throttle(1.0).get(5, TimeUnit.SECONDS);
        long multi = runBatch(new Throttler(config(50, "leakyBucket")), 5, 10);
        assertTrue(multi >= 100, "5 requests at 50ms rate took " + multi + "ms");
        long three = runBatch(new Throttler(config(50, "leakyBucket")), 3, 10);
        assertTrue(three >= 50, "3 requests took " + three + "ms");

        new Throttler(config(50, "rollingWindow")).throttle(1.0).get(5, TimeUnit.SECONDS);
        runBatch(new Throttler(config(50, "rollingWindow")), 5, 5);

        var defaultCost = config(50, "leakyBucket");
        defaultCost.put("cost", 2.0);
        new Throttler(defaultCost).throttle().get(5, TimeUnit.SECONDS);
    }

    @Test void testFirstRequestDoesNotRequireTokenRefill() throws Exception {
        var cfg = config(50, "leakyBucket");
        cfg.put("tokens", 0.0); cfg.put("capacity", 0.0); cfg.put("refillRate", 0.0);
        new Throttler(cfg).throttle(1.0).get(5, TimeUnit.SECONDS);
    }

    @Test void testExactRateLimitTiming() throws Exception {
        long elapsed = runBatch(new Throttler(config(50, "leakyBucket")), 3, 10);
        assertTrue(elapsed >= 80 && elapsed < 300, "3 requests at 50ms took " + elapsed + "ms");
    }

    @Test void testConcurrentAndHighConcurrencyThrottle() throws Exception {
        var throttler = new Throttler(config(10, "leakyBucket"));
        int count = 10;
        var completed = new AtomicInteger();
        var latch = new CountDownLatch(count);
        for (int i = 0; i < count; i++) throttler.throttle(1.0).thenRun(() -> { completed.incrementAndGet(); latch.countDown(); });
        assertTrue(latch.await(10, TimeUnit.SECONDS));
        assertEquals(count, completed.get());

        long elapsed = runBatch(new Throttler(config(10, "leakyBucket")), 100, 10);
        assertTrue(elapsed < 3000, "100 requests at 10ms took " + elapsed + "ms");
    }
}
