package io.github.ccxt.ws;

import static org.junit.jupiter.api.Assertions.*;

import io.github.ccxt.Client;
import io.github.ccxt.errors.ChecksumError;
import io.github.ccxt.exchanges.pro.Binance;
import io.github.ccxt.types.OrderBook;
import java.util.*;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.junit.jupiter.api.*;

@Timeout(10)
class OrderBookReplayTest {
    static final String SYMBOL = "BTC/USDT", HASH = "orderbook::" + SYMBOL;

    static class Venue extends Binance {
        final CompletableFuture<Object> response = new CompletableFuture<>();
        final CompletableFuture<Void> requested = new CompletableFuture<>();
        final Client socket = client("wss://stream.binance.com/ws");
        final WsOrderBook book = orderBook();

        Venue() { orderbooks.put(SYMBOL, book); }
        @Override public CompletableFuture<Object> fetchRestOrderBookSafe(String s, Long l, Map<String, Object> p) { requested.complete(null); return response; }
        @Override public Map<String, Object> safeMarket(String id, Map<String, Object> m, String d, String t) { return Map.of("symbol", SYMBOL); }
        @Override public Long getCacheIndex(Object snapshot, Object cache) { return 0L; }
        @Override public void handleBookDeltas(WsOrderBook book, List<Object> deltas) { for (Object d : deltas) book.nonce = d; }
        CompletableFuture<Void> start() { var t = fetchOrderBookSnapshot(socket, null, Map.of("symbol", SYMBOL, "type", "spot")); requested.join(); return t; }
        void delta(long n) { handleOrderBook(socket, Map.of("s", "BTCUSDT", "U", n, "u", n, "E", n, "b", List.of(List.of("10", "" + n)))); }
    }

    @Test void replaysBufferedUpdatesAndStillRejectsRealGaps() {
        var venue = new Venue();
        var task = venue.start();
        venue.delta(101);
        venue.response.complete(Map.of("nonce", 100L));
        task.join();
        assertEquals(101L, venue.book.nonce);
        venue.delta(102);
        assertEquals(102L, venue.book.nonce);
        var next = venue.socket.future(HASH).getFuture();
        venue.delta(104);
        assertInstanceOf(ChecksumError.class, assertThrows(CompletionException.class, next::join).getCause());
    }

    @Test void heldBookSeesNewFramesWithoutChangingPreviousReads() {
        var venue = new Venue();
        var result = venue.socket.future(HASH);
        venue.book.bids.store(10.0, 1.0); venue.book.bids.store(9.0, 1.0);
        venue.socket.resolve(venue.book, HASH);
        var published = new OrderBook(result.getFuture().join());
        var levels = (List<?>) published.get("bids");
        var it = levels.iterator();
        it.next();
        CompletableFuture.runAsync(() -> venue.socket.runFrame(() -> venue.book.bids.store(12.0, 1.0))).join();
        assertEquals(List.of(9.0, 1.0), it.next());
        assertEquals(2, published.bids.size());
        assertEquals(published.bids, levels);
        assertEquals(3, ((List<?>) published.raw().get("bids")).size());
    }

    @Test void staleSnapshotCannotResetOrRejectReplacement() {
        for (boolean failure : List.of(false, true)) {
            var venue = new Venue();
            var task = venue.start();
            var replacement = venue.orderBook();
            venue.orderbooks.put(SYMBOL, replacement);
            var next = venue.socket.future(HASH).getFuture();
            if (failure) venue.response.completeExceptionally(new IllegalStateException());
            else venue.response.complete(Map.of("nonce", 100L));
            task.join();
            assertNull(replacement.nonce);
            assertFalse(next.isDone());
        }
    }

    @Test void sharedLoaderBuffersDuringRestAndIgnoresDisconnectedClients() {
        for (boolean disconnect : List.of(false, true)) {
            var venue = new Venue();
            var load = CompletableFuture.runAsync(() -> venue.loadOrderBook(venue.socket, HASH, SYMBOL));
            venue.requested.join();
            venue.socket.runFrame(() -> venue.book.cache.add(101L));
            if (disconnect) venue.clients.remove(venue.socket.url);
            venue.response.complete(Map.of("nonce", 100L));
            load.join();
            assertEquals(disconnect ? null : 101L, venue.book.nonce);
            assertEquals(disconnect ? 1 : 0, venue.book.cache.size());
        }
    }

    @Test void replayFailureAndReplacedBuffer() {
        var failing = new Venue() {
            @Override public Object handleOrderBookMessage(Client c, Map<String, Object> m, WsOrderBook b) { throw new IllegalStateException("bad delta"); }
        };
        var fTask = failing.start();
        var result = failing.socket.future(HASH).getFuture();
        failing.delta(101); failing.response.complete(Map.of("nonce", 100L)); fTask.join();
        assertTrue(result.isCompletedExceptionally());
        assertInstanceOf(IllegalStateException.class, assertThrows(CompletionException.class, result::join).getCause());

        var replaced = new Venue();
        var rTask = replaced.start();
        replaced.book.put("cache", List.of());
        replaced.delta(101); replaced.response.complete(Map.of("nonce", 100L)); rTask.join();
        assertNull(replaced.book.nonce);
        assertEquals(1, replaced.book.cache.size());
    }

    @Test void frameCannotOvertakeBufferedReplay() throws Exception {
        CompletableFuture<Void> replaying = new CompletableFuture<>(), release = new CompletableFuture<>();
        var venue = new Venue() {
            @Override public Object handleOrderBookMessage(Client c, Map<String, Object> m, WsOrderBook b) {
                if (m.get("u").equals(101L)) { replaying.complete(null); release.orTimeout(5, TimeUnit.SECONDS).join(); }
                return super.handleOrderBookMessage(c, m, b);
            }
            @Override public void handleMessage(Client c, Map<String, Object> m) { delta(102); }
        };
        var task = venue.start();
        venue.delta(101); venue.response.complete(Map.of("nonce", 100L));
        replaying.get(5, TimeUnit.SECONDS);
        var started = new CompletableFuture<Void>();
        var frame = CompletableFuture.runAsync(() -> { started.complete(null); venue.socket.dispatchMessage(Map.of()); });
        try {
            started.get(5, TimeUnit.SECONDS);
            assertThrows(TimeoutException.class, () -> frame.get(100, TimeUnit.MILLISECONDS));
        } finally { release.complete(null); }
        task.join(); frame.join();
        assertEquals(102L, venue.book.nonce);
    }

    @Test void throwingFutureAndNestedFrameOrdering() {
        var socket = new Venue().socket;
        socket.futures.put("broken", new Future() { @Override public void resolve(Object v) { throw new IllegalStateException(); } });
        var next = socket.future("next");
        assertThrows(IllegalStateException.class, () -> socket.runFrame(() -> { socket.resolve(1, "broken"); socket.resolve(2, "next"); }));
        assertEquals(2, next.getFuture().getNow(null));
        var later = socket.future("later");
        socket.runFrame(() -> socket.resolve(3, "later"));
        assertEquals(3, later.getFuture().getNow(null));

        var venue = new Venue();
        var s = venue.socket;
        CompletableFuture<Object> first = s.future("first").getFuture(), second = s.future("second").getFuture();
        var completion = first.thenRun(() -> {
            assertFalse(second.isDone());
            CompletableFuture.runAsync(() -> s.runFrame(() -> {})).join();
        });
        s.runFrame(() -> {
            s.resolve(venue.book, "first");
            s.runFrame(() -> s.resolve(venue.book, "second"));
            assertFalse(first.isDone()); assertFalse(second.isDone());
        });
        completion.join();
        assertTrue(second.isDone());
    }
}
