package io.github.ccxt.ws;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.IntStream;

@Timeout(10)
class WsClientBacklogDrainTest {

    @Test
    void consumerSeesEntireBufferedBacklogInOrder() throws Exception {
        assertEquals(50, drainBacklog(50), "consumer must see the last buffered update");
    }

    @Test
    void consumerWakesAtBatchLimitBeforeRemainingFrames() throws Exception {
        assertEquals(1024, drainBacklog(1200), "consumer must wake at the first batch boundary");
    }

    @Test
    void failedSettlementDoesNotStrandTheNextBatch() throws Exception {
        CountDownLatch handled = new CountDownLatch(1);
        WsClient client = new WsClient("wss://example.invalid/ws", null, (c, message) -> {
            if (message == null) {
                handled.countDown();
            } else if ("first".equals(message)) {
                c.onMessage(null);
                c.resolve(message, "broken");
            }
        }, null, null, null, false, 0, false, true);
        try {
            client.futures.put("broken", new Future() {
                @Override public void resolve(Object value) { throw new IllegalStateException(); }
            });
            client.onMessage("first");
            assertTrue(handled.await(5, TimeUnit.SECONDS), "queued null frame was not delivered");
        } finally {
            client.close();
        }
    }

    private static int drainBacklog(int count) throws InterruptedException {
        CountDownLatch started = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        CountDownLatch consumerWoke = new CountDownLatch(1);
        CountDownLatch handled = new CountDownLatch(count);
        List<Integer> order = new ArrayList<>();
        AtomicInteger latest = new AtomicInteger();
        AtomicInteger observed = new AtomicInteger();
        WsClient client = new WsClient("wss://example.invalid/ws", null, (c, message) -> {
            int id = (Integer) message;
            order.add(id);
            try {
                if (id == 0) {
                    started.countDown();
                    release.await();
                    return;
                }
                latest.set(id);
                c.resolve(latest, "book");
                // Give a prematurely woken consumer a chance to observe the partial batch.
                if (id == 2) consumerWoke.await(50, TimeUnit.MILLISECONDS);
                handled.countDown();
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException(e);
            }
        }, null, null, null, false, 0, false, true);

        try {
            client.onMessage(0);
            assertTrue(started.await(5, TimeUnit.SECONDS), "frame 0 must block the executor");
            for (int i = 1; i <= count; i++) client.onMessage(i);
            client.future("book").getFuture().thenAccept(book -> {
                observed.set(latest.get());
                consumerWoke.countDown();
            });
            release.countDown();
            assertTrue(consumerWoke.await(5, TimeUnit.SECONDS), "consumer did not wake");
            assertTrue(handled.await(5, TimeUnit.SECONDS), "backlog did not drain");
            assertEquals(IntStream.rangeClosed(0, count).boxed().toList(), order);
            return observed.get();
        } finally {
            release.countDown();
            client.close();
        }
    }
}
