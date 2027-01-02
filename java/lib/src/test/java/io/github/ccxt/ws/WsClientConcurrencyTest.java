package io.github.ccxt.ws;

import static io.github.ccxt.TestSupport.wsClient;
import static org.junit.jupiter.api.Assertions.*;

import java.net.*;
import java.util.ConcurrentModificationException;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.*;

/** Offline concurrency regressions for WsClient: atomic connect, CME-free close/reject, onError rotation. */
class WsClientConcurrencyTest {
    private static WsClient newClient() { return wsClient("wss://10.255.255.1/ws"); }

    @Test @Timeout(5)
    @SuppressWarnings("unchecked")
    void testConnectIsAtomic() throws Exception {
        try (var silent = new ServerSocket(0, 64, InetAddress.getLoopbackAddress())) {
            WsClient client = wsClient("ws://127.0.0.1:" + silent.getLocalPort() + "/ws");
            int n = 64;
            CompletableFuture<Boolean>[] returned = new CompletableFuture[n];
            Thread[] threads = new Thread[n];
            CountDownLatch start = new CountDownLatch(1);
            for (int i = 0; i < n; i++) {
                final int idx = i;
                threads[i] = new Thread(() -> {
                    try { start.await(); returned[idx] = client.connect(0); }
                    catch (InterruptedException ignored) {}
                });
                threads[i].start();
            }
            start.countDown();
            for (Thread t : threads) t.join();
            assertTrue(client.startedConnecting, "startedConnecting should be set after connect");
            for (int i = 1; i < n; i++) assertSame(returned[0], returned[i], "Caller " + i + " got a different future");
            client.close();
        }
    }

    @Test @Timeout(10)
    void testCloseAndRejectDoNotThrowConcurrentModification() throws Exception {
        WsClient a = newClient();
        for (int i = 0; i < 500; i++) a.future("hash-" + i);
        AtomicInteger errors = new AtomicInteger();
        Thread mutatorA = new Thread(() -> {
            try {
                for (int i = 500; i < 2000; i++) {
                    a.future("hash-" + i);
                    if ((i & 1) == 0) a.resolve("ok", "hash-" + i);
                }
            } catch (Throwable t) { errors.incrementAndGet(); }
        });
        mutatorA.start();
        try { a.close(); }
        catch (ConcurrentModificationException cme) { fail("close() threw ConcurrentModificationException"); }
        catch (Throwable t) { errors.incrementAndGet(); }
        mutatorA.join();
        assertEquals(0, errors.get(), "Concurrent mutate + close should not throw");

        WsClient b = newClient();
        for (int i = 0; i < 300; i++) b.future("hash-" + i);
        Thread mutatorB = new Thread(() -> { for (int i = 300; i < 1500; i++) b.future("hash-" + i); });
        mutatorB.start();
        assertDoesNotThrow(() -> b.reject(new RuntimeException("boom")));
        mutatorB.join();
    }

    @Test @Timeout(5)
    void testOnErrorSurfacesAndRotatesFuture() {
        WsClient client = newClient();
        CompletableFuture<Boolean> pending = client.connected;
        client.onError(new RuntimeException("net down"));
        assertTrue(pending.isCompletedExceptionally());
        CompletableFuture<Boolean> fresh = client.connected;
        assertNotSame(pending, fresh);
        assertFalse(fresh.isDone());

        client.connected.complete(true);
        CompletableFuture<Boolean> done = client.connected;
        client.onError(new RuntimeException("dropped"));
        assertTrue(done.isDone());
        assertNotSame(done, client.connected);
        assertFalse(client.connected.isDone());
    }
}
