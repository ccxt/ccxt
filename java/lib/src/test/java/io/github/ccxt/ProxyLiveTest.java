package io.github.ccxt;

import static io.github.ccxt.TestSupport.*;

import java.util.*;
import java.util.concurrent.TimeUnit;

/** Live proxy integration runner against a local HTTP CONNECT proxy (default 127.0.0.1:18911). */
public class ProxyLiveTest {
    static int passed, failed;
    interface TestBody { String run() throws Exception; }

    public static void main(String[] args) {
        String host = Objects.requireNonNullElse(System.getenv("PROXY_HOST"), "127.0.0.1");
        String port = Objects.requireNonNullElse(System.getenv("PROXY_PORT"), "18911");
        String proxyUrl = "http://" + host + ":" + port;
        System.out.println("Testing with httpProxy=" + proxyUrl + "\n");

        test("fetchTicker via httpProxy", () -> {
            var t = (Map<?, ?>) fetchViaProxy("httpProxy", proxyUrl, "fetchTicker", "BTC/USDT");
            assert "BTC/USDT".equals(t.get("symbol")) && t.get("last") != null : "invalid ticker";
            return "symbol=" + t.get("symbol") + " last=" + t.get("last");
        });
        test("fetchOrderBook via httpProxy", () -> {
            var ob = (Map<?, ?>) fetchViaProxy("httpProxy", proxyUrl, "fetchOrderBook", "ETH/USDT");
            List<?> asks = (List<?>) ob.get("asks"), bids = (List<?>) ob.get("bids");
            assert asks != null && !asks.isEmpty() && bids != null && !bids.isEmpty() : "empty book";
            return "asks=" + asks.size() + " bids=" + bids.size();
        });
        test("fetchTrades via httpProxy", () -> {
            var trades = (List<?>) fetchViaProxy("httpProxy", proxyUrl, "fetchTrades", "BTC/USDT");
            assert trades != null && !trades.isEmpty() : "no trades";
            return "trades=" + trades.size();
        });
        test("fetchTicker via httpsProxy", () -> {
            var t = (Map<?, ?>) fetchViaProxy("httpsProxy", proxyUrl, "fetchTicker", "BTC/USDT");
            assert t.get("last") != null : "last price is null";
            return "last=" + t.get("last");
        });
        System.out.printf("%nResults: %d passed, %d failed%n", passed, failed);
        System.exit(failed > 0 ? 1 : 0);
    }

    static Object fetchViaProxy(String key, String proxyUrl, String method, String symbol) throws Exception {
        BaseExchange ex = Exchange.dynamicallyCreateInstance("binance", map(key, proxyUrl));
        ex.loadMarkets(false, new HashMap<>()).get(30, TimeUnit.SECONDS);
        return callAsync(ex, method, symbol).get(15, TimeUnit.SECONDS);
    }

    static void test(String name, TestBody body) {
        System.out.printf("  %-45s ", name);
        try { System.out.println("PASS  " + body.run()); passed++; }
        catch (Exception e) { System.out.println("FAIL  " + shorten(rootMessage(e), 100)); failed++; }
    }
}
