package io.github.ccxt.types;

import static io.github.ccxt.TestSupport.*;
import static org.junit.jupiter.api.Assertions.*;

import io.github.ccxt.base.Functions;
import io.github.ccxt.base.Generic;
import io.github.ccxt.ws.ArrayCache;
import java.util.*;
import org.junit.jupiter.api.Test;

/** Unified types are views over the payload map/list: same identity for helpers, projections for typed fields. */
class TypedViewTest {
    private static Map<String, Object> ticker(String symbol, double last) {
        return map("symbol", symbol, "timestamp", 1700000000000L, "last", last, "info", map("raw", "x"));
    }

    @Test void typedValueIsTheBackingMap() {
        var raw = ticker("BTC/USDT", 100.0);
        var t = new Ticker(raw);
        assertInstanceOf(Map.class, t);
        assertSame(raw, t.raw());
        assertEquals("BTC/USDT", t.symbol);
        assertEquals("BTC/USDT", t.get("symbol"));
        assertEquals(100.0, t.get("last"));
        assertTrue(t.containsKey("info"));
        assertEquals(raw.size(), t.size());
        assertEquals(raw, t);
        assertEquals(Functions.json(raw), Functions.json(t));
    }

    @Test void wrappingAndNullPayloads() {
        var raw = ticker("BTC/USDT", 100.0);
        assertSame(raw, new Ticker(new Ticker(raw)).raw());
        var empty = new Ticker(null);
        assertEquals(0, empty.size());
        assertNull(empty.symbol);
        assertEquals(0, new OHLCV(null).size());
    }

    @Test void projectionsAreSnapshotsButViewIsLiveAndExtendCopies() {
        var raw = ticker("BTC/USDT", 100.0);
        var t = new Ticker(raw);
        raw.put("last", 101.0);
        assertEquals(100.0, t.last);
        assertEquals(101.0, t.get("last"));
        assertEquals(101.0, new Ticker(t).last);

        var extended = Generic.extend(t, Map.of("extra", 1));
        assertNotSame(t.raw(), extended);
        assertFalse(t.containsKey("extra"));
        assertEquals("BTC/USDT", extended.get("symbol"));
    }

    @Test void ohlcvAndDictionaryWrappersAreViews() {
        var row = list(1700000000000L, 1.0, 2.0, 0.5, 1.5, 10.0);
        var candle = new OHLCV(row);
        assertInstanceOf(List.class, candle);
        assertSame(row, candle.raw());
        assertEquals(1700000000000L, candle.timestamp);
        assertEquals(2.0, candle.high);
        assertEquals(row, candle);
        assertEquals(1.0, candle.get(1));

        var raw = map("BTC/USDT", ticker("BTC/USDT", 100.0), "ETH/USDT", ticker("ETH/USDT", 10.0));
        var tickers = new Tickers(raw);
        assertSame(raw, tickers.raw());
        assertEquals(100.0, tickers.get("BTC/USDT").last);
        assertSame(raw.get("BTC/USDT"), tickers.get("BTC/USDT").raw());
        assertEquals(2, tickers.size());
    }

    @Test void cacheMergeIsVisibleThroughTheViewNotTheFields() {
        var cache = new ArrayCache.ArrayCacheBySymbolById();
        var first = map("id", "1", "symbol", "BTC/USDT", "status", "open");
        cache.append(first);
        var handed = new Order(cache.get(0));
        assertEquals("open", handed.status);
        cache.append(map("id", "1", "symbol", "BTC/USDT", "status", "closed"));
        assertEquals("open", handed.status);
        assertEquals("closed", handed.get("status"));
        assertSame(first, handed.raw());
    }
}
