package io.github.ccxt.ws;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class WsOrderBookResetTest {
    @Test void resetPreservesDatetimeWhenTimestampIsNull() {
        WsOrderBook book = new WsOrderBook();
        Map<String, Object> initial = new HashMap<>();
        initial.put("symbol", "BTC/USDT");
        initial.put("timestamp", 1700000000000L);
        initial.put("bids", List.of(List.of(100.0, 1.0)));
        initial.put("asks", List.of(List.of(101.0, 2.0)));
        book.reset(initial);

        Map<String, Object> datetimeOnly = new HashMap<>();
        datetimeOnly.put("symbol", "BTC/USDT");
        datetimeOnly.put("timestamp", null);
        datetimeOnly.put("datetime", "2026-01-02T03:04:05.000Z");
        datetimeOnly.put("bids", List.of(List.of(200.0, 3.0)));
        datetimeOnly.put("asks", List.of(List.of(201.0, 4.0)));
        book.reset(datetimeOnly);

        assertNull(book.timestamp);
        assertEquals("2026-01-02T03:04:05.000Z", book.datetime);
        assertEquals("2026-01-02T03:04:05.000Z", book.get("datetime"));
        assertEquals("2026-01-02T03:04:05.000Z", book.toMap().get("datetime"));
    }

    @Test void resetDerivesDatetimeFromTimestampWhenPresent() {
        WsOrderBook book = new WsOrderBook();
        Map<String, Object> snapshot = new HashMap<>();
        snapshot.put("symbol", "BTC/USDT");
        snapshot.put("timestamp", 1777275365213L);
        snapshot.put("bids", List.of(List.of(100.0, 1.0)));
        snapshot.put("asks", List.of(List.of(101.0, 2.0)));
        book.reset(snapshot);

        assertEquals(1777275365213L, book.timestamp);
        assertEquals("2026-04-27T07:36:05.213Z", book.datetime);
        assertEquals("2026-04-27T07:36:05.213Z", book.get("datetime"));
    }

    @Test void resetClearsDatetimeWhenBothTimestampAndDatetimeAreNull() {
        WsOrderBook book = new WsOrderBook();
        Map<String, Object> initial = new HashMap<>();
        initial.put("symbol", "BTC/USDT");
        initial.put("timestamp", 1777275365213L);
        book.reset(initial);
        assertEquals("2026-04-27T07:36:05.213Z", book.datetime);

        Map<String, Object> emptyMeta = new HashMap<>();
        emptyMeta.put("symbol", "BTC/USDT");
        book.reset(emptyMeta);

        assertNull(book.timestamp);
        assertNull(book.datetime);
        assertNull(book.get("datetime"));
    }
}
