package io.github.ccxt.ws;

import static io.github.ccxt.TestSupport.wsClient;
import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.*;

/** Pins WsClient futures/rejections lock semantics offline (no network connection). */
class WsClientFuturesLockTest {
    private static final String HASH = "authenticate:spot";
    private static WsClient newClient() { return wsClient("wss://10.255.255.1/ws"); }

    @Test @Timeout(60)
    void testConcurrentFutureCallsJoinOneFlight() throws Exception {
        WsClient client = newClient();
        int threads = 64;
        Set<Future> distinct = Collections.newSetFromMap(new IdentityHashMap<>());
        CountDownLatch start = new CountDownLatch(1), registered = new CountDownLatch(threads);
        try (ExecutorService pool = Executors.newVirtualThreadPerTaskExecutor()) {
            for (int i = 0; i < threads; i++) pool.execute(() -> {
                try { start.await(); Future f = client.future(HASH); synchronized (distinct) { distinct.add(f); } }
                catch (InterruptedException ie) { Thread.currentThread().interrupt(); }
                finally { registered.countDown(); }
            });
            start.countDown();
            assertTrue(registered.await(30, TimeUnit.SECONDS), "registration did not finish");
        }
        assertEquals(1, distinct.size(), "concurrent future() calls must share one flight");
        client.resolve("token", HASH);
        for (Future f : distinct) assertEquals("token", f.getFuture().get(5, TimeUnit.SECONDS));
        client.close();
    }

    @Test @Timeout(10)
    void testRetainedRejectionFailsNextConsumerAndResolveClearsIt() {
        WsClient client = newClient();
        client.reject(new RuntimeException("boom"), HASH);
        Future afterError = client.future(HASH);
        assertTrue(afterError.getFuture().isCompletedExceptionally());
        assertThrows(ExecutionException.class, () -> afterError.getFuture().get(1, TimeUnit.SECONDS));
        client.resolve("fresh", HASH);
        Future afterRecovery = client.future(HASH);
        assertFalse(afterRecovery.isDone());
        assertTrue(client.futures.containsKey(HASH));
        client.close();
    }

    @Test @Timeout(10)
    void testRejectAllAndCloseSettleRegisteredFutures() {
        WsClient a = newClient();
        Future pendingA = a.future(HASH);
        a.reject(new RuntimeException("socket died"));
        assertTrue(pendingA.getFuture().isCompletedExceptionally());
        assertFalse(a.futures.containsKey(HASH));
        a.close();

        WsClient b = newClient();
        Future pendingB = b.future(HASH);
        b.close();
        assertTrue(pendingB.getFuture().isCompletedExceptionally());
        assertFalse(b.futures.containsKey(HASH));
    }

    @Test @Timeout(120)
    void testFutureRacingRejectNeverStrandsAConsumer() throws Exception {
        WsClient client = newClient();
        int rounds = 2000;
        AtomicInteger stranded = new AtomicInteger(), rejected = new AtomicInteger(), pendingButRegistered = new AtomicInteger();
        CountDownLatch start = new CountDownLatch(1), done = new CountDownLatch(rounds * 2);
        try (ExecutorService pool = Executors.newVirtualThreadPerTaskExecutor()) {
            for (int i = 0; i < rounds; i++) {
                final String hash = "r-" + i;
                pool.execute(() -> {
                    try {
                        start.await();
                        try {
                            client.future(hash).getFuture().get(2, TimeUnit.SECONDS);
                            stranded.incrementAndGet();
                        } catch (ExecutionException ee) { rejected.incrementAndGet(); }
                        catch (TimeoutException te) { (client.futures.containsKey(hash) ? pendingButRegistered : stranded).incrementAndGet(); }
                    } catch (Exception e) { stranded.incrementAndGet(); }
                    finally { done.countDown(); }
                });
                pool.execute(() -> {
                    try { start.await(); client.reject(new RuntimeException("nope-" + hash), hash); }
                    catch (Exception ignored) {} finally { done.countDown(); }
                });
            }
            start.countDown();
            assertTrue(done.await(90, TimeUnit.SECONDS), "race harness did not finish in time");
        }
        assertEquals(0, stranded.get(), "stranded consumers: " + stranded.get() + "/" + rounds);
        assertEquals(rounds, rejected.get() + pendingButRegistered.get());
        client.close();
    }
}
