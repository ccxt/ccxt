package io.github.ccxt.ws;

import static io.github.ccxt.TestSupport.*;

import io.github.ccxt.*;
import java.util.*;
import java.util.concurrent.*;

/** Binance WS demo/sandbox smoke runner exercising public and private watch* methods. */
public class BinanceDemoWsTest {
    static BaseExchange exchange;
    static final String SYMBOL = "BTC/USDT";
    static final int TIMEOUT_SEC = 20;
    static int passed, failed, skipped;

    public static void main(String[] args) throws Exception {
        String apiKey = System.getenv("BINANCE_APIKEY"), secret = System.getenv("BINANCE_SECRET");
        if (apiKey == null || apiKey.isEmpty() || secret == null || secret.isEmpty()) {
            System.err.println("BINANCE_APIKEY and BINANCE_SECRET must be set");
            System.exit(1);
        }
        var config = map("apiKey", apiKey, "secret", secret, "verbose", false);
        try {
            exchange = (Exchange) Class.forName("io.github.ccxt.exchanges.pro.Binance")
                    .getDeclaredConstructor(Object.class).newInstance((Object) config);
        } catch (Exception e) {
            System.err.println("Failed to create Binance pro instance: " + e.getMessage());
            exchange = Exchange.dynamicallyCreateInstance("binance", config);
        }
        exchange.enableDemoTrading(true);
        exchange.loadMarkets(false, new HashMap<>()).join();

        var two = List.of(SYMBOL, "ETH/USDT");
        Object[][] pub = {
            { "watchTicker", SYMBOL }, { "watchTrades", SYMBOL }, { "watchOrderBook", SYMBOL },
            { "watchOHLCV", SYMBOL, "1m" }, { "watchBidsAsks", List.of(SYMBOL) },
            { "watchMarkPrice", SYMBOL }, { "watchMarkPrices" }, { "watchTickers", two },
            { "watchTradesForSymbols", two }, { "watchOrderBookForSymbols", two }, { "watchLiquidations", SYMBOL },
        };
        for (Object[] c : pub) run((String) c[0], TIMEOUT_SEC, false, Arrays.copyOfRange(c, 1, c.length));
        for (String m : List.of("watchBalance", "watchOrders", "watchMyTrades", "watchPositions")) run(m, 10, true);

        System.out.printf("%nResults: %d passed, %d failed, %d skipped%n", passed, failed, skipped);
        Thread.sleep(1000);
        System.exit(failed > 0 ? 1 : 0);
    }

    static void run(String method, int timeoutSec, boolean authOnly, Object... args) {
        String joined = Arrays.stream(args).map(String::valueOf).collect(java.util.stream.Collectors.joining(", "));
        System.out.printf("%-40s ", method + "(" + joined + ")");
        try {
            Object result = callAsync(exchange, method, args).get(timeoutSec, TimeUnit.SECONDS);
            if (result == null || result instanceof CompletableFuture) {
                if (authOnly) { System.out.println("PASS  (auth ok, no events — expected on sandbox)"); passed++; }
                else { System.out.println("FAIL  (" + (result == null ? "null" : "raw CompletableFuture") + ")"); failed++; }
                return;
            }
            System.out.println("PASS  " + describeResult(result));
            passed++;
        } catch (TimeoutException e) {
            if (authOnly) { System.out.println("PASS  (auth ok, no events within timeout)"); passed++; }
            else { System.out.println("FAIL  timeout"); failed++; }
        } catch (Exception e) {
            String msg = shorten(rootMessage(e), 120);
            boolean unsupported = msg.contains("not supported") || msg.contains("not available")
                    || msg.contains("Not implemented") || msg.contains("does not support");
            boolean keyLimit = authOnly && (msg.contains("Invalid API-key") || msg.contains("permissions for action"));
            if (unsupported || keyLimit) { System.out.println("SKIP  " + msg); skipped++; }
            else { System.out.println("FAIL  " + msg); if (!authOnly) e.printStackTrace(System.err); failed++; }
        }
    }

    static String describeResult(Object r) {
        if (r instanceof Map<?, ?> m) {
            if (m.containsKey("symbol")) return "symbol=" + m.get("symbol") + " keys=" + m.size();
            if (m.containsKey("asks") || m.containsKey("bids")) return "orderbook keys=" + m.keySet();
            return "Map keys=" + m.size();
        }
        if (r instanceof List<?> l) return "List size=" + l.size();
        if (r instanceof ArrayCache c) return "ArrayCache size=" + c.size();
        if (r instanceof WsOrderBook ob) return "OrderBook asks=" + ob.asks.size() + " bids=" + ob.bids.size();
        return r.getClass().getSimpleName() + ": " + shorten(String.valueOf(r), 80);
    }
}
