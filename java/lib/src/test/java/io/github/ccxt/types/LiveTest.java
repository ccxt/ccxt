package io.github.ccxt.types;

import io.github.ccxt.exchanges.Binance;

/** Live integration test calling Binance public endpoints through ExchangeTyped. */
public class LiveTest {
    static void check(boolean cond, String msg) {
        if (!cond) throw new AssertionError("FAIL: " + msg);
    }

    public static void main(String[] args) throws Exception {
        var exchange = new Binance();
        exchange.verbose = false;

        var markets = exchange.loadMarkets(false);
        check(!markets.isEmpty(), "markets should not be empty");
        var btc = markets.get("BTC/USDT");
        if (btc != null) {
            check(btc.symbol != null, "symbol should not be null");
            System.out.printf("BTC/USDT: id=%s type=%s spot=%s active=%s%n", btc.id, btc.type, btc.spot, btc.active);
        }

        var ticker = exchange.fetchTicker("BTC/USDT");
        check(ticker.symbol != null && ticker.last != null && ticker.last > 0, "BTC/USDT ticker invalid");
        System.out.printf("Ticker: %s last=%s bid=%s ask=%s%n", ticker.symbol, ticker.last, ticker.bid, ticker.ask);

        var ob = exchange.fetchOrderBook("BTC/USDT");
        check(ob.bids != null && !ob.bids.isEmpty() && ob.asks != null && !ob.asks.isEmpty(), "orderbook empty");
        check(ob.bids.get(0).get(0) > 0, "bid price should be > 0");
        System.out.printf("OrderBook: bids=%d asks=%d%n", ob.bids.size(), ob.asks.size());

        var trades = exchange.fetchTrades("BTC/USDT");
        check(trades != null && !trades.isEmpty(), "trades should not be empty");
        var first = trades.get(0);
        check(first.price != null && first.price > 0 && first.amount != null && first.amount > 0, "trade invalid");

        var candles = exchange.fetchOHLCVAsync("BTC/USDT", "1h", null, 3L, null).join();
        check(candles != null && !candles.isEmpty(), "candles should not be empty");
        var c = candles.get(0);
        check(c.timestamp != null && c.timestamp > 0 && c.open != null && c.open > 0, "ohlcv invalid");

        var eth = exchange.fetchTickerAsync("ETH/USDT", null).get();
        check(eth.symbol != null && eth.last != null && eth.last > 0, "ETH/USDT async ticker invalid");
        System.out.println("=== All 6 live tests PASSED! ===");
    }
}
