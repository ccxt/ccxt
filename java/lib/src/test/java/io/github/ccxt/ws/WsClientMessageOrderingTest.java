package io.github.ccxt.ws;

import static io.github.ccxt.TestSupport.wsClient;
import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.*;

/** Verifies WsClient.onMessage serializes handler invocations in arrival order per client. */
class WsClientMessageOrderingTest {
    private static void dispatchAndAwait(WsClient client, int n, CountDownLatch done) throws Exception {
        try {
            for (int i = 0; i < n; i++) client.onMessage(i);
            assertTrue(done.await(8, TimeUnit.SECONDS), "all frames must complete");
        } finally { client.close(); }
    }

    private static void sleepQuiet(long ms) { try { Thread.sleep(ms); } catch (InterruptedException ignored) {} }

    @Test @Timeout(10)
    void messagesProcessedInArrivalOrder() throws Exception {
        int n = 200;
        List<Integer> processed = new ArrayList<>();
        CountDownLatch done = new CountDownLatch(n);
        WsClient client = wsClient("wss://example.invalid/ws", (c, msg) -> {
            sleepQuiet(1);
            synchronized (processed) { processed.add((Integer) msg); }
            done.countDown();
        });
        dispatchAndAwait(client, n, done);
        assertEquals(n, processed.size());
        for (int i = 0; i < n; i++) assertEquals(i, processed.get(i), "frame " + i + " out of order");
    }

    @Test @Timeout(10)
    void atMostOneHandlerRunsAtATime() throws Exception {
        int n = 100;
        AtomicInteger inFlight = new AtomicInteger(), maxConcurrent = new AtomicInteger();
        CountDownLatch done = new CountDownLatch(n);
        WsClient client = wsClient("wss://example.invalid/ws", (c, msg) -> {
            maxConcurrent.accumulateAndGet(inFlight.incrementAndGet(), Math::max);
            sleepQuiet(2);
            inFlight.decrementAndGet();
            done.countDown();
        });
        dispatchAndAwait(client, n, done);
        assertEquals(1, maxConcurrent.get(), "expected serial execution, saw " + maxConcurrent.get());
    }
}
