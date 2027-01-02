package io.github.ccxt.ws;

import static io.github.ccxt.TestSupport.map;
import static org.junit.jupiter.api.Assertions.*;

import java.util.List;
import org.junit.jupiter.api.Test;

class WsOrderBookResetTest {
    @Test void resetPreservesDatetimeWhenTimestampIsNull() {
        var book = new WsOrderBook();
        book.reset(map("symbol", "BTC/USDT", "timestamp", 1700000000000L,
                "bids", List.of(List.of(100.0, 1.0)), "asks", List.of(List.of(101.0, 2.0))));
        book.reset(map("symbol", "BTC/USDT", "timestamp", null, "datetime", "2026-01-02T03:04:05.000Z",
                "bids", List.of(List.of(200.0, 3.0)), "asks", List.of(List.of(201.0, 4.0))));
        assertNull(book.timestamp);
        assertEquals("2026-01-02T03:04:05.000Z", book.datetime);
        assertEquals("2026-01-02T03:04:05.000Z", book.get("datetime"));
        assertEquals("2026-01-02T03:04:05.000Z", book.toMap().get("datetime"));
    }

    @Test void resetDerivesAndClearsDatetime() {
        var book = new WsOrderBook();
        book.reset(map("symbol", "BTC/USDT", "timestamp", 1777275365213L,
                "bids", List.of(List.of(100.0, 1.0)), "asks", List.of(List.of(101.0, 2.0))));
        assertEquals(1777275365213L, book.timestamp);
        assertEquals("2026-04-27T07:36:05.213Z", book.datetime);
        assertEquals("2026-04-27T07:36:05.213Z", book.get("datetime"));

        book.reset(map("symbol", "BTC/USDT"));
        assertNull(book.timestamp);
        assertNull(book.datetime);
        assertNull(book.get("datetime"));
    }
}
