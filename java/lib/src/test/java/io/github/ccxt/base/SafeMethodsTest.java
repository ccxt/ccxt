package io.github.ccxt.base;

import static io.github.ccxt.TestSupport.*;
import static org.junit.jupiter.api.Assertions.*;

import io.github.ccxt.ws.WsOrderBook;
import java.util.*;
import org.junit.jupiter.api.Test;

/** Tests for SafeMethods across Map, List, and Java object sources. */
class SafeMethodsTest {
    private static WsOrderBook ob(String sym, Long nonce, Long ts, String dt) {
        var b = new WsOrderBook();
        b.symbol = sym;
        b.nonce = nonce;
        b.timestamp = ts;
        b.datetime = dt;
        return b;
    }

    @Test void safeValueAcrossSources() {
        var inner = Map.of("a", 1);
        var items = List.of(1, 2, 3);
        var m = map("key", "hello", "num", 42, "nil", null, "empty", "", "items", items, "nested", inner);
        assertEquals("hello", SafeMethods.SafeValue(m, "key"));
        assertEquals(42, SafeMethods.SafeValue(m, "num"));
        assertNull(SafeMethods.SafeValue(m, "missing"));
        assertEquals("fallback", SafeMethods.SafeValue(m, "missing", "fallback"));
        assertNull(SafeMethods.SafeValue(m, "nil"));
        assertNull(SafeMethods.SafeValue(m, "empty"));
        assertEquals(items, SafeMethods.SafeValue(m, "items"));
        assertEquals(inner, SafeMethods.SafeValue(m, "nested"));

        var l = list("zero", "one", "two");
        assertEquals("zero", SafeMethods.SafeValue(l, 0));
        assertEquals("two", SafeMethods.SafeValue(l, 2));
        assertNull(SafeMethods.SafeValue(list("zero"), 5));

        var b = ob("BTC/USDT", 12345L, 9999L, null);
        assertEquals("BTC/USDT", SafeMethods.SafeValue(b, "symbol"));
        assertEquals(12345L, SafeMethods.SafeValue(b, "nonce"));
        assertEquals(9999L, SafeMethods.SafeValue(b, "timestamp"));
        assertNull(SafeMethods.SafeValue(b, "nonExistentField"));
        assertNull(SafeMethods.SafeValue(new WsOrderBook(), "symbol"));
        assertEquals("fallback", SafeMethods.SafeValue(new WsOrderBook(), "nonExistentField", "fallback"));

        assertNull(SafeMethods.SafeValue(null, "key"));
        assertEquals("default", SafeMethods.SafeValue(null, "key", "default"));
    }

    @Test void safeValueNAndMultiKeyFallbacks() {
        assertEquals(1, SafeMethods.SafeValueN(Map.of("a", 1, "b", 2), List.of("a", "b")));
        assertEquals(2, SafeMethods.SafeValueN(Map.of("b", 2), List.of("a", "b")));
        assertNull(SafeMethods.SafeValueN(Map.of("c", 3), List.of("a", "b")));
        assertEquals("ETH/USDT", SafeMethods.SafeValueN(ob("ETH/USDT", null, null, null), List.of("missing", "symbol")));
        assertEquals(100L, SafeMethods.SafeInteger2(Map.of("U", 100L, "u", 200L), "U", "u"));
        assertEquals(200L, SafeMethods.SafeInteger2(Map.of("u", 200L), "U", "u"));
        assertEquals("Binance", SafeMethods.safeString2(Map.of("name", "Binance"), "title", "name"));
    }

    @Test void safeIntegerFloatAndString() {
        var m = map("ts", 1700000000000L, "count", 42, "strInt", "12345", "dbl", 99.7,
                "price", 37000.5, "qty", 1, "strFlt", "42.5", "symbol", "BTC/USDT", "side", "buy", "id", 12345L);
        assertEquals(1700000000000L, SafeMethods.SafeInteger(m, "ts"));
        assertEquals(42L, SafeMethods.SafeInteger(m, "count"));
        assertEquals(12345L, SafeMethods.SafeInteger(m, "strInt"));
        assertEquals(99L, SafeMethods.SafeInteger(m, "dbl"));
        assertNull(SafeMethods.SafeInteger(m, "missing"));
        assertNull(SafeMethods.SafeInteger(null, "key"));

        var b = ob("ETH/USDT", 54321L, 1700000000000L, null);
        assertEquals(54321L, SafeMethods.SafeInteger(b, "nonce"));
        assertEquals(1700000000000L, SafeMethods.SafeInteger(b, "timestamp"));
        assertNull(SafeMethods.SafeInteger(new WsOrderBook(), "nonExistentField"));
        assertNull(SafeMethods.SafeInteger(new WsOrderBook(), "nonce"));

        assertEquals(37000.5, SafeMethods.SafeFloat(m, "price"));
        assertEquals(1.0, SafeMethods.SafeFloat(m, "qty"));
        assertEquals(42.5, SafeMethods.SafeFloat(m, "strFlt"));
        assertNull(SafeMethods.SafeFloat(m, "missing"));
        assertEquals(100.0, SafeMethods.SafeFloat(ob(null, 100L, null, null), "nonce"));
        assertNull(SafeMethods.SafeFloat(new WsOrderBook(), "nonExistentField"));
        assertNull(SafeMethods.SafeFloat(null, "key"));

        assertEquals("BTC/USDT", SafeMethods.SafeString(m, "symbol"));
        assertEquals("buy", SafeMethods.SafeString(m, "side"));
        assertEquals("12345", SafeMethods.SafeString(m, "id"));
        assertNull(SafeMethods.SafeString(m, "missing"));
        assertEquals("ETH/USDT", SafeMethods.SafeString(b, "symbol"));
        assertNull(SafeMethods.SafeString(new WsOrderBook(), "nonExistentField"));
        assertNull(SafeMethods.SafeString(new WsOrderBook(), "symbol"));
        assertNull(SafeMethods.SafeString(null, "key"));
    }

    @Test void consistencyMapVsObject() {
        var m = map("nonce", 12345L, "timestamp", 9999L, "symbol", "BTC/USDT", "datetime", "2026-04-06T12:00:00Z");
        var b = ob("BTC/USDT", 12345L, 9999L, "2026-04-06T12:00:00Z");
        for (String k : List.of("nonce", "missing")) {
            assertEquals(SafeMethods.SafeValue(m, k), SafeMethods.SafeValue(b, k));
            assertEquals(SafeMethods.SafeFloat(m, k), SafeMethods.SafeFloat(b, k));
        }
        for (String k : List.of("nonce", "timestamp", "missing")) {
            assertEquals(SafeMethods.SafeInteger(m, k), SafeMethods.SafeInteger(b, k));
        }
        for (String k : List.of("symbol", "datetime", "missing")) {
            assertEquals(SafeMethods.SafeString(m, k), SafeMethods.SafeString(b, k));
        }
    }
}
