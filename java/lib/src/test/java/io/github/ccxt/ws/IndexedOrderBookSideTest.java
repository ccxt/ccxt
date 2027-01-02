package io.github.ccxt.ws;

import static io.github.ccxt.TestSupport.*;
import static org.junit.jupiter.api.Assertions.*;

import java.math.BigDecimal;
import java.util.*;
import org.junit.jupiter.api.Test;

/** Regression battery for IndexedOrderBookSide (same-price orders, price-less deltas, limits, reset/copy). */
public class IndexedOrderBookSideTest {
    private static IndexedOrderBookSide seedAsks(int n, Object depth) {
        var asks = new IndexedOrderBookSide(null, depth, false);
        for (int i = 1; i <= n; i++) asks.storeArray(list(i * 10.0, 1.0, "id" + i));
        return asks;
    }

    private static BigDecimal num(Object v) {
        return v instanceof BigDecimal bd ? bd : BigDecimal.valueOf(((Number) v).doubleValue());
    }

    private static String idAt(OrderBookSide side, int i) { return String.valueOf(((List<?>) side.get(i)).get(2)); }
    private static void assertSizes(IndexedOrderBookSide s, int n) { assertEquals(n, s.size()); assertEquals(n, s.hashmap.size()); }

    @Test public void limitTrimDeleteAndReinsert() {
        var asks = seedAsks(6, 3);
        asks.limit(); assertSizes(asks, 3);
        asks.limit(); assertSizes(asks, 3);
        assertDoesNotThrow(() -> asks.storeArray(list(60.0, 0.0, "id6"))); assertSizes(asks, 3);
        assertDoesNotThrow(() -> asks.storeArray(list(60.0, 2.0, "id6"))); assertSizes(asks, 4);
    }

    @Test public void staleHashmapEntryDegradesGracefully() {
        double[][] cases = { { 15.0, 2.0, 3 }, { 17.0, 2.0, 3 }, { 15.0, 0.0, 2 } };
        for (double[] c : cases) {
            var s = seedAsks(2, null);
            s.hashmap.put("ghost", BigDecimal.valueOf(15.0));
            assertDoesNotThrow(() -> s.storeArray(list(c[0], c[1], "ghost")));
            assertSizes(s, (int) c[2]);
        }
    }

    @Test public void crossTypeAndSamePriceIds() {
        var a = new IndexedOrderBookSide(null, null, false);
        a.storeArray(list(10.0, 1.0, 7));
        a.storeArray(list(10.0, 0.0, "7"));
        assertSizes(a, 0);

        a.storeArray(list(10.0, 1.0, "a"));
        a.storeArray(list(10.0, 2.0, "b"));
        assertEquals(2, a.size());
        a.storeArray(list(10.0, 0.0, "a"));
        assertEquals(1, a.size());
        assertEquals("b", idAt(a, 0));
    }

    @Test public void nullPriceDeltasAreBitmexSafe() {
        var a = new IndexedOrderBookSide(null, null, false);
        a.storeArray(list(10.0, 1.0, "8791115"));
        assertDoesNotThrow(() -> a.storeArray(list(null, 0.0, "8791115")));
        assertSizes(a, 0);

        var b = new IndexedOrderBookSide(null, null, false);
        b.storeArray(list(10.0, 1.0, "8791115"));
        assertDoesNotThrow(() -> b.storeArray(list(null, 5.0, "8791115")));
        assertEquals(1, b.size());
        var r = (List<?>) b.get(0);
        assertEquals(0, BigDecimal.valueOf(10.0).compareTo(num(r.get(0))));
        assertEquals(0, BigDecimal.valueOf(5.0).compareTo(num(r.get(1))));

        var c = new IndexedOrderBookSide(null, null, false);
        c.storeArray(list(10.0, 1.0, "a"));
        assertDoesNotThrow(() -> { c.storeArray(list(null, 0.0, "ghost")); c.storeArray(list(null, 5.0, "ghost2")); });
        assertEquals(1, c.size());
    }

    @Test public void bidsLifecycle() {
        var bids = new IndexedOrderBookSide(null, 3, true);
        for (int i = 1; i <= 5; i++) bids.storeArray(list(i * 10.0, 1.0, "b" + i));
        bids.limit();
        bids.storeArray(list(10.0, 2.0, "b1"));
        bids.storeArray(list(45.0, 3.0, "b3"));
        bids.storeArray(list(50.0, 0.0, "b5"));
        bids.limit();
        assertSizes(bids, 3);
        assertEquals(List.of("b3", "b4", "b1"), List.of(idAt(bids, 0), idAt(bids, 1), idAt(bids, 2)));
    }

    @Test public void standaloneClearIsSelfContained() {
        var asks = seedAsks(3, null);
        asks.clear();
        assertSizes(asks, 0);
        assertEquals(0, asks.index.size());
        assertDoesNotThrow(() -> asks.storeArray(list(10.0, 1.0, "fresh")));
        assertEquals(1, asks.size()); assertEquals(1, asks.index.size());

        var plain = new OrderBookSide.Asks(null, null);
        plain.storeArray(list(10.0, 1.0)); plain.storeArray(list(11.0, 2.0));
        plain.clear();
        assertEquals(0, plain.size()); assertEquals(0, plain.index.size());
        assertDoesNotThrow(() -> plain.storeArray(list(12.0, 3.0)));
        assertEquals(1, plain.size());
    }

    @Test public void indexedOrderBookSeedsResetsAndCopies() {
        var snapshot = map(
            "asks", list(list(11.0, 1.0, "a"), list(12.0, 1.0, "b"), list(13.0, 1.0, "c"), list(14.0, 1.0, "d"), list(15.0, 1.0, "e")),
            "bids", list(list(10.0, 1.0, "x"), list(9.0, 1.0, "y"), list(8.0, 1.0, "z"), list(7.0, 1.0, "w")),
            "timestamp", 1574827239000L, "nonce", 70);
        var book = new WsOrderBook.IndexedOrderBook(snapshot, 3);
        var asks = (IndexedOrderBookSide) book.asks;
        var bids = (IndexedOrderBookSide) book.bids;
        book.limit(); assertSizes(asks, 3); assertSizes(bids, 3);
        asks.storeArray(list(14.0, 0.0, "d"));
        bids.storeArray(list(7.0, 2.0, "w"));
        book.limit(); assertSizes(asks, 3); assertSizes(bids, 3);
        book.reset(snapshot); assertSizes(asks, 5);
        var copy = book.copy();
        assertEquals(IndexedOrderBookSide.IndexedAsks.class, copy.asks.getClass());
        assertEquals(5, ((IndexedOrderBookSide) copy.asks).hashmap.size());
    }
}
