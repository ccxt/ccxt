package io.github.ccxt.ws;

import static io.github.ccxt.TestSupport.wsClient;
import static org.junit.jupiter.api.Assertions.*;

import io.github.ccxt.Client;
import io.github.ccxt.Exchange;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;

/** Verifies deferred messageExecutor shutdown after cleanup, in-flight drain, and disarm on reconnect. */
class WsClientExecutorShutdownTest {
    private static void deliver(Client c, Object frame) { ((WsClient) c).onMessage(frame); }

    private static Exchange disconnect(Client client, long delayMs) {
        client.executorShutdownDelayMs = delayMs;
        Exchange ex = new Exchange();
        ex.clients.put(client.url, client);
        ex.onError(client, new RuntimeException("simulated disconnect"));
        return ex;
    }

    private static void awaitShutdown(Client client, long timeoutMs) throws InterruptedException {
        long deadline = System.currentTimeMillis() + timeoutMs;
        while (!client.isMessageExecutorShutdown() && System.currentTimeMillis() < deadline) Thread.sleep(10);
    }

    @Test void cleanupSchedulesDeferredExecutorShutdown() throws Exception {
        Client client = wsClient("wss://example.invalid/leak");
        Exchange ex = disconnect(client, 100);
        assertFalse(ex.clients.containsKey(client.url), "client must be discarded");
        assertFalse(client.isMessageExecutorShutdown(), "executor must not shut down synchronously");
        awaitShutdown(client, 5_000);
        assertTrue(client.isMessageExecutorShutdown(), "executor must terminate after grace period");
    }

    @Test void queuedMessagesStillProcessedWithinGracePeriod() throws Exception {
        var handled = new CountDownLatch(1);
        Client client = wsClient("wss://example.invalid/drain", (c, m) -> handled.countDown());
        disconnect(client, 200);
        deliver(client, "late frame");
        assertTrue(handled.await(2, TimeUnit.SECONDS), "in-flight frame must still be handled");
        awaitShutdown(client, 5_000);
        assertTrue(client.isMessageExecutorShutdown());
    }

    @Test void frameAfterShutdownIsDroppedWithoutThrowing() throws Exception {
        Client client = wsClient("wss://example.invalid/drop");
        disconnect(client, 50);
        awaitShutdown(client, 5_000);
        assertTrue(client.isMessageExecutorShutdown());
        assertDoesNotThrow(() -> deliver(client, "post-shutdown frame"));
    }

    @Test void reconnectWithinGracePeriodDisarmsShutdown() throws Exception {
        var handled = new CountDownLatch(1);
        Client client = wsClient("wss://example.invalid/redial", (c, m) -> handled.countDown());
        Exchange ex = disconnect(client, 100);
        client.connect(60_000);
        Thread.sleep(400);
        assertFalse(client.isMessageExecutorShutdown(), "shutdown must be disarmed after reconnect");
        deliver(client, "post-reconnect frame");
        assertTrue(handled.await(2, TimeUnit.SECONDS), "reconnected client must still process frames");

        client.startedConnecting = false;
        ex.clients.put(client.url, client);
        ex.onError(client, new RuntimeException("second disconnect"));
        awaitShutdown(client, 5_000);
        assertTrue(client.isMessageExecutorShutdown());
    }

    @Test void schedulingIsIdempotentAndCoexistsWithClose() {
        Client client = wsClient("wss://example.invalid/idempotent");
        client.executorShutdownDelayMs = 50;
        client.scheduleExecutorShutdown();
        assertDoesNotThrow(client::scheduleExecutorShutdown);
        assertDoesNotThrow(client::close);
        assertTrue(client.isMessageExecutorShutdown());
    }
}
