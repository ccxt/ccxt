package io.github.ccxt.types;

import static io.github.ccxt.TestSupport.map;
import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.Test;

class TypesTest {
    private static void assertEq(Object... pairs) {
        for (int i = 0; i < pairs.length; i += 2) assertEquals(pairs[i], pairs[i + 1]);
    }

    private static void assertNulls(Object... values) {
        for (Object v : values) assertNull(v);
    }

    @Test void testTypeHelpersAndPrimitives() {
        var nums = Map.<String, Object>of("price", 42.5, "count", 10, "timestamp", 1700000000000L);
        assertEq(42.5, TypeHelper.safeFloat(nums, "price"), 10.0, TypeHelper.safeFloat(nums, "count"),
                1700000000000L, TypeHelper.safeInteger(nums, "timestamp"));
        assertNulls(TypeHelper.safeFloat(nums, "missing"), TypeHelper.safeInteger(nums, "missing"));

        var t = new Ticker(map("symbol", "BTC/USDT", "datetime", ""));
        assertEquals("BTC/USDT", t.symbol);
        assertNull(t.datetime);

        var m = new MarketInterface(map("active", true, "margin", false, "linear", null, "inverse", "true", "spot", true, "swap", false));
        assertEq(Boolean.TRUE, m.active, Boolean.FALSE, m.margin, true, m.spot, false, m.swap, false, m.future);
        assertNulls(m.linear, m.inverse);

        var inner = map("raw", "data");
        var copy = new Ticker(map("info", inner, "symbol", "BTC/USDT"));
        assertNotNull(copy.info);
        assertEquals("data", copy.info.get("raw"));
        assertNotSame(inner, copy.info);
    }

    @Test void testBuildingBlockTypes() {
        var mm = new MinMax(map("min", 0.001, "max", 1000.0));
        assertEq(0.001, mm.min, 1000.0, mm.max);
        var emptyMm = new MinMax(map());
        assertNulls(emptyMm.min, emptyMm.max);

        var p = new Precision(map("amount", 8, "price", 2));
        assertEq(8.0, p.amount, 2.0, p.price);

        var f = new Fee(map("rate", 0.001, "cost", 0.5, "currency", "USDT"));
        assertEq(0.001, f.rate, 0.5, f.cost, "USDT", f.currency);

        var l = new Limits(map("amount", Map.of("min", 0.001, "max", 1000.0), "price", Map.of("min", 0.01, "max", 100000.0)));
        assertNotNull(l.amount);
        assertNotNull(l.price);
        assertEq(0.001, l.amount.min, 1000.0, l.amount.max);
        assertNulls(l.cost, l.leverage);
    }

    @Test void testTicker() {
        var t = new Ticker(map("symbol", "BTC/USDT", "timestamp", 1700000000000L, "datetime", "2023-11-14T22:13:20.000Z",
                "high", 37500.0, "low", 36000.0, "bid", 37000.0, "ask", 37050.0, "last", 37025.0,
                "baseVolume", 1234.5, "quoteVolume", 45678900.0, "info", Map.of("raw", "response")));
        assertEq("BTC/USDT", t.symbol, 1700000000000L, t.timestamp, 37500.0, t.high, 36000.0, t.low,
                37000.0, t.bid, 37050.0, t.ask, 37025.0, t.last, 1234.5, t.baseVolume, "response", t.info.get("raw"));

        var nulls = new Ticker(map("symbol", "ETH/USDT"));
        assertEquals("ETH/USDT", nulls.symbol);
        assertNulls(nulls.timestamp, nulls.high, nulls.low, nulls.bid, nulls.ask, nulls.info);
    }

    @Test void testTradeAndOrder() {
        var trade = new Trade(map("id", "123456", "symbol", "BTC/USDT", "side", "buy", "price", 37000.0,
                "amount", 0.5, "cost", 18500.0, "timestamp", 1700000000000L,
                "fee", Map.of("cost", 18.5, "currency", "USDT"), "info", Map.of("raw", true)));
        assertNotNull(trade.fee);
        assertEq("123456", trade.id, "BTC/USDT", trade.symbol, "buy", trade.side, 37000.0, trade.price,
                0.5, trade.amount, 18500.0, trade.cost, 18.5, trade.fee.cost, "USDT", trade.fee.currency);

        var o = new Order(map("id", "order-1", "clientOrderId", "client-1", "symbol", "BTC/USDT", "type", "limit",
                "side", "buy", "price", 37000.0, "amount", 1.0, "filled", 0.5, "remaining", 0.5,
                "status", "open", "reduceOnly", false, "postOnly", true, "info", Map.of()));
        assertEq("order-1", o.id, "client-1", o.clientOrderId, "limit", o.type, "buy", o.side, 37000.0, o.price,
                1.0, o.amount, 0.5, o.filled, 0.5, o.remaining, "open", o.status, false, o.reduceOnly, true, o.postOnly);

        var withTrades = new Order(map("id", "order-1", "trades", List.of(
                map("id", "t1", "price", 37000.0, "amount", 0.3), map("id", "t2", "price", 37001.0, "amount", 0.2))));
        assertNotNull(withTrades.trades);
        assertEq(2, withTrades.trades.size(), "t1", withTrades.trades.get(0).id, "t2", withTrades.trades.get(1).id);
    }

    @Test void testOrderBookAndOHLCV() {
        var ob = new OrderBook(map("bids", List.of(List.of(37000.0, 1.5), List.of(36999.0, 2.0)),
                "asks", List.of(List.of(37001.0, 0.8), List.of(37002.0, 1.2)),
                "symbol", "BTC/USDT", "timestamp", 1700000000000L));
        assertEq("BTC/USDT", ob.symbol, 2, ob.bids.size(), 2, ob.asks.size(),
                37000.0, ob.bids.get(0).get(0), 1.5, ob.bids.get(0).get(1), 37001.0, ob.asks.get(0).get(0));

        var c = new OHLCV(List.of(1700000000000L, 37000.0, 37500.0, 36500.0, 37200.0, 1234.5));
        assertEq(1700000000000L, c.timestamp, 37000.0, c.open, 37500.0, c.high, 36500.0, c.low, 37200.0, c.close, 1234.5, c.volume);
    }

    @Test void testMarketAndCurrencyInterfaces() {
        var m = new MarketInterface(map("id", "BTCUSDT", "symbol", "BTC/USDT", "base", "BTC", "quote", "USDT",
                "active", true, "type", "spot", "spot", true, "swap", false,
                "precision", Map.of("amount", 8, "price", 2), "limits", Map.of("amount", Map.of("min", 0.001)),
                "info", Map.of("raw", "data")));
        assertNotNull(m.precision);
        assertNotNull(m.limits);
        assertNotNull(m.limits.amount);
        assertEq("BTCUSDT", m.id, "BTC/USDT", m.symbol, "BTC", m.base, "USDT", m.quote, true, m.active,
                "spot", m.type, true, m.spot, false, m.swap, 8.0, m.precision.amount, 0.001, m.limits.amount.min);

        var c = new CurrencyInterface(map("id", "btc", "code", "BTC", "name", "Bitcoin", "active", true,
                "precision", 8, "fee", 0.0005,
                "networks", Map.of("BTC", Map.of("id", "btc", "network", "BTC", "name", "Bitcoin", "active", true)),
                "limits", Map.of("amount", Map.of("min", 0.00001)), "info", Map.of()));
        assertNotNull(c.networks);
        assertNotNull(c.networks.get("BTC"));
        assertEq("btc", c.id, "BTC", c.code, "Bitcoin", c.name, true, c.active, 8.0, c.precision,
                1, c.networks.size(), "Bitcoin", c.networks.get("BTC").name);
    }

    @Test void testExtendedTypes() {
        var p = new Position(map("symbol", "BTC/USDT:USDT", "side", "long", "contracts", 10.0,
                "leverage", 5.0, "entryPrice", 37000.0, "unrealizedPnl", 500.0, "info", Map.of()));
        assertEq("BTC/USDT:USDT", p.symbol, "long", p.side, 10.0, p.contracts, 5.0, p.leverage, 37000.0, p.entryPrice, 500.0, p.unrealizedPnl);

        var fr = new FundingRate(map("symbol", "BTC/USDT:USDT", "fundingRate", 0.0001,
                "timestamp", 1700000000000L, "nextFundingTimestamp", 1700028800000L, "info", Map.of()));
        assertEq("BTC/USDT:USDT", fr.symbol, 0.0001, fr.fundingRate, 1700000000000L, fr.timestamp, 1700028800000L, fr.nextFundingTimestamp);

        var tx = new Transaction(map("id", "tx-123", "txid", "0xabc", "type", "deposit",
                "currency", "BTC", "amount", 0.5, "status", "ok", "info", Map.of()));
        assertEq("tx-123", tx.id, "0xabc", tx.txid, "deposit", tx.type, "BTC", tx.currency, 0.5, tx.amount, "ok", tx.status);
    }

    @Test void testCollectionWrappers() {
        var tickers = new Tickers(map("BTC/USDT", Map.of("symbol", "BTC/USDT", "last", 37000.0),
                "ETH/USDT", Map.of("symbol", "ETH/USDT", "last", 2000.0)));
        assertEq(2, tickers.tickers.size(), "BTC/USDT", tickers.get("BTC/USDT").symbol,
                37000.0, tickers.get("BTC/USDT").last, 2000.0, tickers.get("ETH/USDT").last);
        assertThrows(NoSuchElementException.class, () -> new Tickers(map()).get("MISSING"));

        var b = new Balances(map("free", Map.of("BTC", 1.5, "USDT", 5000.0), "used", Map.of("BTC", 0.5, "USDT", 1000.0),
                "total", Map.of("BTC", 2.0, "USDT", 6000.0),
                "BTC", Map.of("free", 1.5, "used", 0.5, "total", 2.0),
                "USDT", Map.of("free", 5000.0, "used", 1000.0, "total", 6000.0), "info", Map.of()));
        assertNotNull(b.get("BTC"));
        assertEq(1.5, b.free.get("BTC"), 6000.0, b.total.get("USDT"),
                1.5, b.get("BTC").free, 0.5, b.get("BTC").used, 2.0, b.get("BTC").total);

        var currencies = new Currencies(map("BTC", Map.of("id", "btc", "code", "BTC", "name", "Bitcoin"),
                "ETH", Map.of("id", "eth", "code", "ETH", "name", "Ethereum")));
        assertEq(2, currencies.currencies.size(), "Bitcoin", currencies.get("BTC").name, "Ethereum", currencies.get("ETH").name);
    }
}
