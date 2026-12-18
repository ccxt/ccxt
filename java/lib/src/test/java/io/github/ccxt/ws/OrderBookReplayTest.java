package io.github.ccxt.ws;

import io.github.ccxt.Client;
import io.github.ccxt.errors.ChecksumError;
import io.github.ccxt.exchanges.pro.Binance;
import io.github.ccxt.types.OrderBook;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import static org.junit.jupiter.api.Assertions.*;

@Timeout(10)
class OrderBookReplayTest {
    static final String SYMBOL = "BTC/USDT";
    static final String HASH = "orderbook::" + SYMBOL;

    static class Venue extends Binance {
        final CompletableFuture<Object> response = new CompletableFuture<>();
        final CompletableFuture<Void> requested = new CompletableFuture<>();
        final Client socket = client("wss://stream.binance.com/ws");
        final WsOrderBook book = orderBook();

        Venue() {
            orderbooks.put(SYMBOL, book);
        }

        @Override public CompletableFuture<Object> fetchRestOrderBookSafe(String symbol, Long limit, Map<String, Object> params) {
            requested.complete(null);
            return response;
        }

        @Override public Map<String, Object> safeMarket(String marketId, Map<String, Object> market, String delimiter, String marketType) {
            return Map.of("symbol", SYMBOL);
        }

        CompletableFuture<Void> start() {
            var task = fetchOrderBookSnapshot(socket, null, Map.of("symbol", SYMBOL, "type", "spot"));
            requested.join();
            return task;
        }

        @Override public Long getCacheIndex(Object snapshot, Object cache) {
            return 0L;
        }

        @Override public void handleBookDeltas(WsOrderBook book, List<Object> deltas) {
            for (Object delta : deltas) book.nonce = delta;
        }

        void delta(long n) {
            handleOrderBook(socket, Map.of("s", "BTCUSDT", "U", n, "u", n, "E", n, "b", List.of(List.of("10", "" + n))));
        }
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
        venue.book.bids.store(10.0, 1.0);
        venue.book.bids.store(9.0, 1.0);
        venue.socket.resolve(venue.book, HASH);
        OrderBook published = new OrderBook(result.getFuture().join());
        var levels = (List<?>) published.get("bids");
        var iterator = levels.iterator();
        iterator.next();
        CompletableFuture.runAsync(() -> venue.socket.runFrame(() -> venue.book.bids.store(12.0, 1.0))).join();
        assertEquals(List.of(9.0, 1.0), iterator.next());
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

    @Test void replayFailureAfterBufferSwapStillRejectsWatcher() {
        var venue = new Venue() {
            @Override public Object handleOrderBookMessage(Client client, Map<String, Object> message, WsOrderBook book) {
                throw new IllegalStateException("bad delta");
            }
        };
        var task = venue.start();
        var result = venue.socket.future(HASH).getFuture();
        venue.delta(101);
        venue.response.complete(Map.of("nonce", 100L));
        task.join();
        assertTrue(result.isCompletedExceptionally());
        assertInstanceOf(IllegalStateException.class, assertThrows(CompletionException.class, result::join).getCause());
    }

    @Test void replacingBufferInvalidatesOutstandingSnapshot() {
        var venue = new Venue();
        var task = venue.start();
        venue.book.put("cache", List.of());
        venue.delta(101);
        venue.response.complete(Map.of("nonce", 100L));
        task.join();
        assertNull(venue.book.nonce);
        assertEquals(1, venue.book.cache.size());
    }

    @Test void frameCannotOvertakeBufferedReplay() throws Exception {
        var replaying = new CompletableFuture<Void>();
        var release = new CompletableFuture<Void>();
        var venue = new Venue() {
            @Override public Object handleOrderBookMessage(Client client, Map<String, Object> message, WsOrderBook book) {
                if (message.get("u").equals(101L)) {
                    replaying.complete(null);
                    release.orTimeout(5, TimeUnit.SECONDS).join();
                }
                return super.handleOrderBookMessage(client, message, book);
            }

            @Override public void handleMessage(Client client, Map<String, Object> message) {
                delta(102);
            }
        };
        var task = venue.start();
        venue.delta(101);
        venue.response.complete(Map.of("nonce", 100L));
        replaying.get(5, TimeUnit.SECONDS);
        var started = new CompletableFuture<Void>();
        var frame = CompletableFuture.runAsync(() -> {
            started.complete(null);
            venue.socket.dispatchMessage(Map.of());
        });
        try {
            started.get(5, TimeUnit.SECONDS);
            assertThrows(TimeoutException.class, () -> frame.get(100, TimeUnit.MILLISECONDS));
        } finally {
            release.complete(null);
        }
        task.join();
        frame.join();
        assertEquals(102L, venue.book.nonce);
    }

    @Test void throwingFutureDoesNotStrandLaterSettlements() {
        var socket = new Venue().socket;
        socket.futures.put("broken", new Future() {
            @Override public void resolve(Object value) { throw new IllegalStateException(); }
        });
        var next = socket.future("next");
        assertThrows(IllegalStateException.class, () -> socket.runFrame(() -> {
            socket.resolve(1, "broken");
            socket.resolve(2, "next");
        }));
        assertEquals(2, next.getFuture().getNow(null));
        var later = socket.future("later");
        socket.runFrame(() -> socket.resolve(3, "later"));
        assertEquals(3, later.getFuture().getNow(null));
    }

    @Test void nestedFramesPublishInOrderAfterUnlock() {
        var venue = new Venue();
        var socket = venue.socket;
        var first = socket.future("first").getFuture();
        var second = socket.future("second").getFuture();
        var completion = first.thenRun(() -> {
            assertFalse(second.isDone());
            CompletableFuture.runAsync(() -> socket.runFrame(() -> {})).join();
        });
        socket.runFrame(() -> {
            socket.resolve(venue.book, "first");
            socket.runFrame(() -> socket.resolve(venue.book, "second"));
            assertFalse(first.isDone());
            assertFalse(second.isDone());
        });
        completion.join();
        assertTrue(second.isDone());
    }
}
