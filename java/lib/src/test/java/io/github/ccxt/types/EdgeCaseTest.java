package io.github.ccxt.types;

import static io.github.ccxt.TestSupport.map;
import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.Test;

/** Edge cases for type wrappers: nulls, missing fields, wrong types, empty maps. */
class EdgeCaseTest {
    @Test void testTickerEdgeCases() {
        var empty = new Ticker(map());
        for (Object v : new Object[]{ empty.symbol, empty.last, empty.bid, empty.timestamp, empty.info }) assertNull(v);

        var nulls = new Ticker(map("symbol", null, "last", null, "timestamp", null));
        for (Object v : new Object[]{ nulls.symbol, nulls.last, nulls.timestamp }) assertNull(v);

        var strNums = new Ticker(map("symbol", "BTC/USDT", "last", "37000.5", "timestamp", "1700000000000", "high", "38000"));
        assertEquals("BTC/USDT", strNums.symbol);
        assertEquals(37000.5, strNums.last);
        assertEquals(1700000000000L, strNums.timestamp);
        assertEquals(38000.0, strNums.high);

        var ints = new Ticker(map("last", 37000, "timestamp", 1700000000000L));
        assertEquals(37000.0, ints.last);
        assertEquals(1700000000000L, ints.timestamp);
    }

    @Test void testOrderAndOrderBookEdgeCases() {
        var nullFee = new Order(map("id", "123", "fee", null, "trades", null));
        assertEquals("123", nullFee.id);
        assertNull(nullFee.fee);
        assertNull(nullFee.trades);

        var emptyTrades = new Order(map("id", "123", "trades", new ArrayList<>()));
        assertNotNull(emptyTrades.trades);
        assertTrue(emptyTrades.trades.isEmpty());

        var emptyOb = new OrderBook(map("bids", new ArrayList<>(), "asks", new ArrayList<>()));
        assertTrue(emptyOb.bids != null && emptyOb.bids.isEmpty() && emptyOb.asks != null && emptyOb.asks.isEmpty());

        var nullOb = new OrderBook(map("bids", null, "asks", null));
        assertNotNull(nullOb.bids);
        assertNotNull(nullOb.asks);
    }

    @Test void testOHLCVEdgeCases() {
        var shortRow = new OHLCV(List.of(1700000000000L, 37000.0));
        assertEquals(1700000000000L, shortRow.timestamp);
        assertEquals(37000.0, shortRow.open);
        for (Object v : new Object[]{ shortRow.high, shortRow.low, shortRow.close, shortRow.volume }) assertNull(v);

        var empty = new OHLCV(new ArrayList<>());
        assertNull(empty.timestamp);
        assertNull(empty.open);
    }

    @Test void testNestedAndCollectionEdgeCases() {
        var market = new MarketInterface(map("symbol", "BTC/USDT"));
        assertEquals("BTC/USDT", market.symbol);
        assertNull(market.precision);
        assertNull(market.limits);
        assertNull(market.marginModes);

        var cur = new CurrencyInterface(map("code", "BTC", "networks", map()));
        assertTrue(cur.networks != null && cur.networks.isEmpty());

        var bal = new Balances(map("info", Map.of("raw", "data")));
        assertTrue(bal.free != null && bal.used != null && bal.total != null && bal.free.isEmpty());

        var tickers = new Tickers(map("info", Map.of("raw", "data"), "BTC/USDT", Map.of("symbol", "BTC/USDT", "last", 37000.0)));
        assertEquals(1, tickers.tickers.size());
        assertNotNull(tickers.get("BTC/USDT"));

        var limits = new Limits(map("amount", Map.of("min", 0.001)));
        assertNotNull(limits.amount);
        assertEquals(0.001, limits.amount.min);
        assertNull(limits.amount.max);
        assertNull(limits.cost);
        assertNull(limits.leverage);

        var trade = new Trade(map("id", "t1", "price", 100.0, "unknownField", "should not crash", "anotherExtra", 42));
        assertEquals("t1", trade.id);
        assertEquals(100.0, trade.price);
    }
}
