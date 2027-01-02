package io.github.ccxt;

import static org.junit.jupiter.api.Assertions.*;

import io.github.ccxt.exchanges.Binance;
import java.util.Map;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.*;

/** Verifies exchange.options is thread-safe under concurrent put/remove + entrySet iteration. */
class SharedStateRaceTest {
    @Test @Timeout(10)
    void optionsMustToleratePutAndIterateRace() throws Exception {
        var exchange = new Binance();
        for (int i = 0; i < 64; i++) exchange.options.put("seed-" + i, i);
        var failure = new AtomicReference<Throwable>();
        var start = new CountDownLatch(1);
        int writers = 4, readers = 4, iterations = 5_000;
        Thread[] threads = new Thread[writers + readers];
        for (int t = 0; t < writers; t++) {
            final int id = t;
            threads[t] = new Thread(() -> {
                try {
                    start.await();
                    for (int i = 0; i < iterations && failure.get() == null; i++) {
                        exchange.options.put("cachedCurrencies-" + id, i);
                        exchange.options.remove("cachedCurrencies-" + id);
                    }
                } catch (Throwable e) { failure.compareAndSet(null, e); }
            }, "writer-" + t);
        }
        for (int t = 0; t < readers; t++) {
            threads[writers + t] = new Thread(() -> {
                try {
                    start.await();
                    for (int i = 0; i < iterations && failure.get() == null; i++) {
                        for (Map.Entry<String, Object> e : exchange.options.entrySet()) if (e.getKey() == null) fail("null key");
                    }
                } catch (Throwable e) { failure.compareAndSet(null, e); }
            }, "reader-" + t);
        }
        for (Thread th : threads) th.start();
        start.countDown();
        for (Thread th : threads) th.join();
        if (failure.get() != null) throw new AssertionError("Concurrent put/iterate on exchange.options failed", failure.get());
    }

    @Test void optionsFieldMustBeThreadSafeMap() {
        Map<String, Object> options = new Binance().options;
        assertNotNull(options);
        assertTrue(options instanceof ConcurrentHashMap || options.getClass().getName().contains("Synchronized"),
                "exchange.options must be thread-safe, was " + options.getClass().getName());
    }
}
