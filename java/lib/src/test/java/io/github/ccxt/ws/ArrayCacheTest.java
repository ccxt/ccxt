package io.github.ccxt.ws;

import static io.github.ccxt.TestSupport.*;
import static org.junit.jupiter.api.Assertions.*;

import io.github.ccxt.TestReflect;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Test;

/** Conformance tests for ArrayCache variants against ts/src/base/ws/Cache.ts. */
class ArrayCacheTest {
    private static Map<String, Object> ord(String sym, String id, int i) { return map("symbol", sym, "id", id, "i", i); }
    private static Map<String, Object> pos(String sym, String side, int c) { return map("symbol", sym, "side", side, "contracts", c); }
    @SuppressWarnings("unchecked") private static Map<String, Object> asMap(Object o) { return (Map<String, Object>) o; }
    private static Object at(ArrayCache c, int idx, String f) { return asMap(c.get(idx)).get(f); }
    private static Object nested(ArrayCache c, String k1, String k2, String f) { return asMap(asMap(c.hashmap.get(k1)).get(k2)).get(f); }
    private static List<Object> order(ArrayCache c, String f) { return c.snapshot().stream().map(o -> asMap(o).get(f)).toList(); }

    @Test void sizingEvictionAndUnboundedZero() {
        var c5 = new ArrayCache(5);
        for (String s : List.of("a", "b", "c")) c5.append(s);
        assertEquals(3, c5.size());

        var c3 = new ArrayCache(3);
        for (String s : List.of("a", "b", "c", "d")) c3.append(s);
        assertEquals(List.of("b", "c", "d"), c3.snapshot());

        var c1 = new ArrayCache(1);
        c1.append("a"); c1.append("b");
        assertEquals(List.of("b"), c1.snapshot());

        // D8: maxSize<=0 and no-arg are unbounded (Cache.ts:88-89)
        var zero = new ArrayCache(0); var noArg = new ArrayCache();
        var byTs = new ArrayCache.ArrayCacheByTimestamp(0); var byId = new ArrayCache.ArrayCacheBySymbolById(0);
        for (int i = 0; i < 1200; i++) {
            zero.append(map("symbol", "BTC/USDT", "i", i));
            noArg.append(map("symbol", "BTC/USDT", "i", i));
            byTs.append(list((long) i, 1.0));
            byId.append(ord("BTC/USDT", String.valueOf(i), i));
        }
        assertEquals(List.of(1200, 1200, 1200, 1200), List.of(zero.size(), noArg.size(), byTs.size(), byId.size()));
    }

    @Test void plainArrayCacheDoesNotDedupe() {
        var cache = new ArrayCache(10);
        cache.append(ord("BTC/USDT", "same", 1));
        cache.append(ord("BTC/USDT", "same", 2));
        assertEquals(2, cache.size(), "plain ArrayCache must not collapse repeated ids");
        assertEquals(List.of(1, 2), order(cache, "i"));
        assertEquals(2, cache.getLimit("BTC/USDT", 5L).intValue());
        assertTrue(cache.hashmap.isEmpty(), "plain ArrayCache never writes the hashmap index");
    }

    @Test void getLimitDeferredResetMinUnseenAndGlobal() {
        // D3: deferred reset lands on next append (Cache.ts:69,75,93-102)
        var cache = new ArrayCache(100);
        cache.append(map("symbol", "BTC/USDT"));
        cache.append(map("symbol", "BTC/USDT"));
        cache.append(map("symbol", "ETH/USDT"));
        assertEquals(2, cache.getLimit("BTC/USDT", null).intValue());
        assertEquals(1, cache.getLimit("ETH/USDT", null).intValue());
        assertEquals(2, cache.getLimit("BTC/USDT", null).intValue());
        cache.append(map("symbol", "BTC/USDT"));
        assertEquals(1, cache.getLimit("BTC/USDT", null).intValue());

        // D6: min semantics (Cache.ts:80-81)
        var byId = new ArrayCache.ArrayCacheBySymbolById();
        for (int i = 0; i < 3; i++) byId.append(ord("BTC/USDT", String.valueOf(i), i));
        assertEquals(3, byId.getLimit("BTC/USDT", 5L).intValue());
        assertEquals(2, byId.getLimit("BTC/USDT", 2L).intValue());
        assertEquals(3, byId.getLimit("BTC/USDT", 5L).intValue());

        // D7: unseen symbol returns limit verbatim; global starts at 0
        var empty = new ArrayCache(100);
        assertEquals(50, empty.getLimit("BTC/USDT", 50L).intValue());
        assertNull(empty.getLimit("BTC/USDT", null));
        empty.append(map("symbol", "BTC/USDT"));
        assertEquals(7, empty.getLimit("ETH/USDT", 7L).intValue());
        assertEquals(0, new ArrayCache(100).getLimit(null, 7L).intValue());

        // All-symbols counter
        var all = new ArrayCache.ArrayCacheBySymbolById();
        for (int i = 0; i < 5; i++) all.append(ord("BTC/USDT", String.valueOf(i), i));
        assertEquals(5, all.getLimit(null, null).intValue());
    }

    @Test void watchAllAndWatchBySymbolIndependenceAndDedupCount() {
        var cache = new ArrayCache.ArrayCacheBySymbolById();
        cache.append(ord("BTC/USDT", "one", 1));
        cache.append(ord("ETH/USDT", "two", 1));
        assertEquals(2, cache.getLimit(null, 5L).intValue());
        assertEquals(1, cache.getLimit("BTC/USDT", 5L).intValue());
        cache.append(ord("BTC/USDT", "one", 2));
        cache.append(ord("ETH/USDT", "two", 2));
        assertEquals(1, cache.getLimit("BTC/USDT", 5L).intValue());
        assertEquals(2, cache.getLimit(null, 5L).intValue());
        cache.append(ord("ETH/USDT", "two", 3));
        cache.append(ord("ETH/USDT", "three", 3));
        assertEquals(2, cache.getLimit(null, 5L).intValue());
        assertEquals(List.of("one", "two", "three"), order(cache, "id"));

        var dup = new ArrayCache.ArrayCacheBySymbolById();
        dup.append(ord("BTC/USDT", "singleId", 3));
        dup.append(ord("BTC/USDT", "singleId", 3));
        dup.append(ord("ETH/USDT", "singleId", 3));
        assertEquals(2, dup.size());
        assertEquals(1, dup.getLimit("BTC/USDT", 5L).intValue());
        assertEquals(2, dup.getLimit(null, 5L).intValue());
    }

    @Test void byTimestampInPlaceDistinctCountingAndLimits() {
        var mapCache = new ArrayCache.ArrayCacheByTimestamp(100);
        mapCache.append(map("timestamp", 1000L, "close", 50000.0));
        mapCache.append(map("timestamp", 1000L, "close", 51000.0));
        assertEquals(1, mapCache.size());
        assertEquals(51000.0, at(mapCache, 0, "close"));

        // D2: List rows (OHLCV) ignore symbol arg and count distinct timestamps
        var listCache = new ArrayCache.ArrayCacheByTimestamp();
        listCache.append(list(100L, 1.0, 2.0, 3.0));
        listCache.append(list(200L, 5.0, 6.0, 7.0));
        assertEquals(2, listCache.size());
        assertEquals(2, listCache.getLimit(null, null).intValue());
        assertEquals(2, listCache.getLimit("BTC/USDT", null).intValue());

        var repeat = new ArrayCache.ArrayCacheByTimestamp();
        for (double v : new double[]{ 1.0, 2.0, 3.0 }) repeat.append(list(5L, v));
        assertEquals(1, repeat.size());
        assertEquals(1, repeat.getLimit(null, null).intValue());
        assertEquals(List.of(5L, 3.0), repeat.get(0));

        // Updates keep position (do not move to end)
        var ordered = new ArrayCache.ArrayCacheByTimestamp();
        ordered.append(list(100L, 1.0)); ordered.append(list(200L, 2.0)); ordered.append(list(100L, 9.0));
        assertEquals(List.of(List.of(100L, 9.0), List.of(200L, 2.0)), ordered.snapshot());

        // Deferred reset, min semantics, and tail-ordered new rows
        var lim = new ArrayCache.ArrayCacheByTimestamp();
        for (int i = 0; i < 5; i++) lim.append(list((long) i * 10, (double) i));
        assertEquals(5, lim.getLimit(null, null).intValue());
        for (int i = 0; i < 3; i++) lim.append(list((long) i * 4, (double) i));
        assertEquals(7, lim.size());
        assertEquals(4L, ((List<?>) lim.get(5)).get(0));
        assertEquals(8L, ((List<?>) lim.get(6)).get(0));
        assertEquals(3, lim.getLimit(null, 5L).intValue());
        assertEquals(2, lim.getLimit(null, 2L).intValue());
        assertEquals(3, lim.getLimit(null, null).intValue());
    }

    @Test void byTimestampEvictionLengthChangesAndImmutableRows() {
        var cache = new ArrayCache.ArrayCacheByTimestamp(3);
        for (int i = 1; i <= 3; i++) cache.append(list(i * 1000L, (double) i));
        assertEquals(3, cache.hashmap.size());
        assertEquals(List.of(1000L, 1.0), cache.hashmap.get("1000"));
        cache.append(list(4000L, 4.0)); // evicts 1000
        assertEquals(3, cache.size());
        assertNull(cache.hashmap.get("1000"));
        assertEquals(3, cache.hashmap.size());
        assertEquals(2000L, ((List<?>) cache.get(0)).get(0));
        cache.append(list(3000L, 33.0));
        assertEquals(3, cache.size());
        assertEquals(List.of(3000L, 33.0), cache.get(1));

        // Shorter update drops stale tail; longer update extends
        var shrink = new ArrayCache.ArrayCacheByTimestamp();
        shrink.append(list(100L, 1.0, 2.0, 3.0, 4.0, 5.0));
        shrink.append(list(100L, 9.0, 9.0));
        assertEquals(1, shrink.size());
        assertEquals(List.of(100L, 9.0, 9.0), shrink.get(0));
        assertEquals(shrink.get(0), shrink.hashmap.get("100"));
        assertEquals(1, shrink.getLimit(null, null).intValue());

        var grow = new ArrayCache.ArrayCacheByTimestamp();
        grow.append(list(200L, 1.0));
        grow.append(list(200L, 2.0, 3.0, 4.0));
        assertEquals(List.of(List.of(200L, 2.0, 3.0, 4.0)), grow.snapshot());

        var imm = new ArrayCache.ArrayCacheByTimestamp();
        imm.append(List.of(1000L, 1.0));
        imm.append(List.of(1000L, 2.0));
        assertEquals(List.of(1000L, 2.0), imm.get(0));
        assertEquals(List.of(1000L, 2.0), imm.hashmap.get("1000"));
    }

    @Test void bySymbolByIdHashmapMoveToEndMergeAndCollisions() {
        var inPlace = new ArrayCache.ArrayCacheBySymbolById(100);
        inPlace.append(map("id", "order1", "symbol", "BTC/USDT", "status", "open", "price", 100.0));
        inPlace.append(map("id", "order1", "symbol", "BTC/USDT", "status", "closed"));
        assertEquals(1, inPlace.size());
        assertEquals("closed", at(inPlace, 0, "status"));
        assertEquals(100.0, at(inPlace, 0, "price"), "untouched field must survive merge");

        // D1 & D4: public hashmap + move-to-end on re-append
        var cache = new ArrayCache.ArrayCacheBySymbolById();
        cache.append(ord("BTC/USDT", "abcdef", 1));
        cache.append(ord("ETH/USDT", "qwerty", 2));
        assertEquals(2, cache.hashmap.size());
        assertEquals(1, nested(cache, "BTC/USDT", "abcdef", "i"));
        assertEquals(2, nested(cache, "ETH/USDT", "qwerty", "i"));
        cache.append(ord("BTC/USDT", "abcdef", 3));
        assertEquals(List.of("qwerty", "abcdef"), order(cache, "id"));
        assertEquals(3, at(cache, 1, "i"));
        assertEquals(3, nested(cache, "BTC/USDT", "abcdef", "i"));

        // Composite key & concatenation-collision safety
        var comp = new ArrayCache.ArrayCacheBySymbolById();
        comp.append(ord("BTC/USDT", "sharedId", 1));
        comp.append(ord("ETH/USDT", "sharedId", 2));
        assertEquals(List.of(1, 2), order(comp, "i"));

        var col = new ArrayCache.ArrayCacheBySymbolById();
        col.append(ord("BTC/USDT1", "2", 1));
        col.append(ord("BTC/USDT", "12", 2));
        assertEquals(2, col.hashmap.size());
        assertEquals(1, nested(col, "BTC/USDT1", "2", "i"));
        assertEquals(2, nested(col, "BTC/USDT", "12", "i"));
        col.append(ord("BTC/USDT", "12", 22));
        assertEquals(List.of("BTC/USDT1", "BTC/USDT"), order(col, "symbol"));
        assertEquals(List.of(1, 22), order(col, "i"));
    }

    @Test void bySymbolByIdEvictionEmptyBucketAndOutcome() {
        var cache = new ArrayCache.ArrayCacheBySymbolById(5);
        for (int i = 1; i <= 10; i++) cache.append(ord("BTC/USDT", String.valueOf(i), i));
        assertEquals(List.of("6", "7", "8", "9", "10"), order(cache, "id"));
        assertEquals(5, asMap(cache.hashmap.get("BTC/USDT")).size());
        assertEquals(5, cache.getLimit("BTC/USDT", null).intValue());
        for (int i = 1; i <= 10; i++) cache.append(ord("BTC/USDT", String.valueOf(i), i + 10));
        assertEquals(List.of("6", "7", "8", "9", "10"), order(cache, "id"));
        assertEquals(List.of(16, 17, 18, 19, 20), order(cache, "i"));
        cache.append(ord("BTC/USDT", "8", 28));
        assertEquals(List.of("6", "7", "9", "10", "8"), order(cache, "id"));
        cache.append(ord("BTC/USDT", "7", 27));
        assertEquals(List.of("6", "9", "10", "8", "7"), order(cache, "id"));
        for (int i = 30; i <= 32; i++) cache.append(ord("BTC/USDT", String.valueOf(i), i + 10));
        assertEquals(List.of("8", "7", "30", "31", "32"), order(cache, "id"));
        cache.append(ord("BTC/USDT", "8", 38));
        assertEquals(List.of("7", "30", "31", "32", "8"), order(cache, "id"));
        assertEquals(List.of(27, 40, 41, 42, 38), order(cache, "i"));

        // Evicting a symbol's last id empties its bucket but keeps the outer key
        var b = new ArrayCache.ArrayCacheBySymbolById(2);
        b.append(ord("BTC/USDT", "1", 1)); b.append(ord("ETH/USDT", "1", 2)); b.append(ord("XRP/USDT", "1", 3));
        assertEquals(List.of("ETH/USDT", "XRP/USDT"), order(b, "symbol"));
        assertEquals(3, b.hashmap.size());
        var btc = asMap(b.hashmap.get("BTC/USDT"));
        assertNotNull(btc); assertTrue(btc.isEmpty()); assertNull(btc.get("1"));
        assertEquals(1, asMap(b.hashmap.get("ETH/USDT")).size());
        b.append(ord("BTC/USDT", "1", 4));
        assertEquals(List.of("XRP/USDT", "BTC/USDT"), order(b, "symbol"));
        assertEquals(4, at(b, 1, "i"));
        assertEquals(4, nested(b, "BTC/USDT", "1", "i"));
        assertTrue(asMap(b.hashmap.get("ETH/USDT")).isEmpty());

        var outcome = new ArrayCache.ArrayCacheByOutcomeById();
        outcome.append(map("outcome", "YES", "id", "1", "i", 1));
        outcome.append(map("outcome", "NO", "id", "1", "i", 2));
        outcome.append(map("outcome", "YES", "id", "1", "i", 3));
        assertEquals(List.of("NO", "YES"), order(outcome, "outcome"));
        assertEquals(3, nested(outcome, "YES", "1", "i"));
        assertEquals(2, nested(outcome, "NO", "1", "i"));
    }

    @Test void bySymbolBySideBehavior() {
        var dedup = new ArrayCache.ArrayCacheBySymbolBySide();
        dedup.append(pos("BTC/USDT", "short", 1));
        dedup.append(pos("BTC/USDT", "short", 0));
        assertEquals(1, dedup.size());
        assertEquals(0, at(dedup, 0, "contracts"));
        assertEquals(1, dedup.getLimit("BTC/USDT", 5L).intValue());
        assertEquals(0, nested(dedup, "BTC/USDT", "short", "contracts"));
        dedup.append(pos("BTC/USDT", "long", 3));
        assertEquals(2, dedup.size());
        assertEquals(2, asMap(dedup.hashmap.get("BTC/USDT")).size());

        var splice = new ArrayCache.ArrayCacheBySymbolBySide();
        splice.append(pos("BTC/USDT", "long", 1));
        splice.append(pos("ETH/USDT", "long", 2));
        splice.append(pos("XRP/USDT", "long", 3));
        splice.append(pos("ETH/USDT", "long", 4));
        assertEquals(List.of("BTC/USDT", "XRP/USDT", "ETH/USDT"), order(splice, "symbol"));
        assertEquals(List.of(1, 3, 4), order(splice, "contracts"));

        var watchAll = new ArrayCache.ArrayCacheBySymbolBySide();
        watchAll.append(pos("BTC/USDT", "short", 1)); assertEquals(1, watchAll.getLimit(null, 5L).intValue());
        watchAll.append(pos("BTC/USDT", "short", 0)); assertEquals(1, watchAll.getLimit(null, 5L).intValue());
        watchAll.append(pos("BTC/USDT", "long", 3));  assertEquals(1, watchAll.getLimit(null, 5L).intValue());
        watchAll.append(pos("BTC/USDT", "long", 2));
        watchAll.append(pos("BTC/USDT", "long", 1));  assertEquals(1, watchAll.getLimit(null, 5L).intValue());
        assertEquals(List.of("short", "long"), order(watchAll, "side"));

        var unbounded = new ArrayCache.ArrayCacheBySymbolBySide();
        for (int i = 0; i < 1500; i++) unbounded.append(pos("SYM" + i + "/USDT", "long", i));
        assertEquals(1500, unbounded.size());
        assertEquals(1500, unbounded.hashmap.size());
    }

    @Test void clearResetsByIdAndByTimestamp() {
        var byId = new ArrayCache.ArrayCacheBySymbolById(100);
        byId.append(ord("BTC/USDT", "1", 1)); byId.append(ord("BTC/USDT", "2", 2));
        assertFalse(byId.hashmap.isEmpty());
        byId.clear();
        assertEquals(0, byId.size()); assertTrue(byId.hashmap.isEmpty()); assertNull(byId.getLimit("BTC/USDT", null));
        byId.append(ord("BTC/USDT", "1", 99));
        assertEquals(1, byId.size()); assertEquals(99, at(byId, 0, "i"));
        assertEquals(1, byId.getLimit("BTC/USDT", null).intValue());
        assertEquals(99, nested(byId, "BTC/USDT", "1", "i"));
        byId.append(ord("BTC/USDT", "2", 100));
        assertEquals(List.of("1", "2"), order(byId, "id"));

        var byTs = new ArrayCache.ArrayCacheByTimestamp();
        byTs.append(list(1000L, 1.0)); byTs.append(list(2000L, 2.0));
        assertEquals(2, byTs.getLimit(null, null).intValue());
        byTs.clear();
        assertEquals(0, byTs.size()); assertTrue(byTs.hashmap.isEmpty()); assertEquals(0, byTs.getLimit(null, null).intValue());
        byTs.append(list(1000L, 5.0));
        assertEquals(1, byTs.size()); assertEquals(1, byTs.getLimit(null, null).intValue());
    }

    @Test void reflectionDispatchAndGetLimitOf() {
        var ohlcv = new ArrayCache.ArrayCacheByTimestamp();
        ohlcv.append(list(100L, 1.0)); ohlcv.append(list(200L, 2.0));
        assertEquals(2L, TestReflect.callDynamically(ohlcv, "getLimit", new Object[]{ "BTC/USDT", 5 }));
        assertEquals(1L, TestReflect.callDynamically(ohlcv, "getLimit", new Object[]{ "BTC/USDT", 1 }));

        var orders = new ArrayCache.ArrayCacheBySymbolById();
        assertNull(TestReflect.callDynamically(orders, "getLimit", new Object[]{ "BTC/USDT", null }));
        orders.append(ord("BTC/USDT", "1", 1));
        assertEquals(1L, TestReflect.callDynamically(orders, "getLimit", new Object[]{ "BTC/USDT", 5 }));
        assertEquals(1L, TestReflect.callDynamically(orders, "getLimit", new Object[]{ null, 5 }));

        var orders2 = new ArrayCache.ArrayCacheBySymbolById();
        assertNull(ArrayCache.getLimitOf(orders2, "BTC/USDT", null));
        assertEquals(5L, ArrayCache.getLimitOf(orders2, "BTC/USDT", 5L));
        orders2.append(ord("BTC/USDT", "1", 1)); orders2.append(ord("BTC/USDT", "2", 2));
        assertEquals(2L, ArrayCache.getLimitOf(orders2, "BTC/USDT", 5L));
        assertEquals(1L, ArrayCache.getLimitOf(orders2, null, 1));

        var singleTs = new ArrayCache.ArrayCacheByTimestamp();
        singleTs.append(list(100L, 1.0));
        assertEquals(1L, ArrayCache.getLimitOf(singleTs, "BTC/USDT", null));
        assertEquals(7L, ArrayCache.getLimitOf(new ArrayList<>(), "BTC/USDT", 7L));
        assertNull(ArrayCache.getLimitOf(new ArrayList<>(), null, null));
    }

    @Test void concurrentAppendIsSafe() throws Exception {
        var cache = new ArrayCache.ArrayCacheBySymbolById(500);
        int threads = 8, perThread = 250;
        var pool = Executors.newFixedThreadPool(threads);
        var start = new CountDownLatch(1);
        try {
            for (int t = 0; t < threads; t++) {
                final int id = t;
                pool.submit(() -> {
                    start.await();
                    for (int i = 0; i < perThread; i++) {
                        cache.append(ord("S" + id, id + "-" + i, i));
                        cache.getLimit("S" + id, 10L);
                        cache.snapshot();
                    }
                    return null;
                });
            }
            start.countDown();
            pool.shutdown();
            assertTrue(pool.awaitTermination(60, TimeUnit.SECONDS), "workers must finish");
        } finally {
            pool.shutdownNow();
        }
        assertEquals(500, cache.size(), "maxSize must hold under concurrency");
        assertEquals(500, cache.snapshot().size());
    }
}
