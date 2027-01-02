package io.github.ccxt;

import static io.github.ccxt.TestSupport.wsClient;
import static org.junit.jupiter.api.Assertions.*;

import io.github.ccxt.errors.NetworkError;
import io.github.ccxt.ws.Future;
import java.util.*;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.*;

/** Pins WsClient retirement to the client instance rather than its registry URL key (offline). */
class WsClientRetirementRaceTest {
    private static final String URL = "ws://localhost:1234/retirement-race";

    private static Client makeSeededClient(String seed) {
        Client c = wsClient(URL);
        c.future(seed + "-pending");
        c.subscriptionsMap().put(seed + "-subscription", true);
        return c;
    }

    private static void assertRetired(Client client, String who) {
        assertNotNull(client.error, who + ": terminal error must be set");
        assertTrue(client.futures.isEmpty(), who + ": futures must clear");
        assertTrue(client.subscriptionsMap().isEmpty(), who + ": subscriptions must clear");
    }

    private static void assertRejectedWithNetworkError(Future future, String message) {
        assertTrue(future.getFuture().isCompletedExceptionally(), message + " (still pending)");
        Throwable cause = assertThrows(ExecutionException.class, () -> future.getFuture().get(2, TimeUnit.SECONDS)).getCause();
        assertInstanceOf(NetworkError.class, cause, message);
    }

    @Test @Timeout(10)
    void testRetirementReplacementRace() {
        var exchange = new Exchange();
        Client caller = makeSeededClient("caller"), replacement = makeSeededClient("replacement");
        Future callerFuture = caller.futures.get("caller-pending"), replacementFuture = replacement.futures.get("replacement-pending");
        exchange.clients.put(URL, replacement);
        caller.onErrorCallback = (c, e) -> exchange.onError((Client) c, e);
        caller.onError(new NetworkError("simulated reconnect failure"));

        assertRetired(caller, "caller");
        assertRejectedWithNetworkError(callerFuture, "caller future");
        assertNull(replacement.error);
        assertEquals(1, exchange.clients.size());
        assertSame(replacement, exchange.clients.get(URL));
        assertEquals(1, replacement.futures.size());
        assertFalse(replacementFuture.getFuture().isDone());
        assertEquals(1, replacement.subscriptionsMap().size());
    }

    @Test @Timeout(10)
    void testRetirementSameReferenceAndIdempotency() {
        var exchange = new Exchange();
        Client solo = makeSeededClient("solo");
        Future soloFuture = solo.futures.get("solo-pending");
        exchange.clients.put(URL, solo);
        solo.onErrorCallback = (c, e) -> exchange.onError((Client) c, e);
        solo.onError(new NetworkError("transport error"));
        assertRetired(solo, "solo");
        assertRejectedWithNetworkError(soloFuture, "solo future");
        assertTrue(exchange.clients.isEmpty());

        Client twice = makeSeededClient("twice");
        Future twiceFuture = twice.futures.get("twice-pending");
        var first = new NetworkError("first");
        twice.onError(first);
        twice.onError(new NetworkError("late close"));
        assertSame(first, twice.error, "first error must win");
        assertRetired(twice, "twice");
        assertRejectedWithNetworkError(twiceFuture, "twice future");
    }

    @Test @Timeout(60)
    void testConcurrentClosersElectOneWinner() throws Exception {
        for (int attempt = 0; attempt < 64; attempt++) {
            Client client = makeSeededClient("race-" + attempt);
            Future pending = client.futures.get("race-" + attempt + "-pending");
            var start = new CountDownLatch(1);
            var tasks = new ArrayList<java.util.concurrent.Future<?>>();
            try (ExecutorService pool = Executors.newVirtualThreadPerTaskExecutor()) {
                for (int i = 0; i < 4; i++) {
                    var mine = new NetworkError("racer-" + i);
                    tasks.add(pool.submit(() -> { start.await(); client.onError(mine); return null; }));
                }
                start.countDown();
                for (var t : tasks) t.get(30, TimeUnit.SECONDS);
            }
            assertNotNull(client.error);
            assertTrue(pending.getFuture().isCompletedExceptionally());
            assertTrue(client.futures.isEmpty());
        }
    }
}
