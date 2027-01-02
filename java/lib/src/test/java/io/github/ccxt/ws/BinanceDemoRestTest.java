package io.github.ccxt.ws;

import static io.github.ccxt.TestSupport.*;

import io.github.ccxt.*;
import java.util.*;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;

/** Comprehensive Binance REST smoke runner against demo/sandbox. */
public class BinanceDemoRestTest {
    static BaseExchange exchange;
    static final String SYMBOL = "BTC/USDT";
    static final int TIMEOUT_SEC = 30;
    static int passed, failed, skipped;

    public static void main(String[] args) throws Exception {
        String apiKey = System.getenv("BINANCE_APIKEY"), secret = System.getenv("BINANCE_SECRET");
        if (apiKey == null || apiKey.isEmpty() || secret == null || secret.isEmpty()) {
            System.err.println("BINANCE_APIKEY and BINANCE_SECRET must be set");
            System.exit(1);
        }
        exchange = Exchange.dynamicallyCreateInstance("binance", map("apiKey", apiKey, "secret", secret, "verbose", false));
        exchange.enableDemoTrading(true);
        exchange.loadMarkets(false, new HashMap<>()).join();

        Object[][] calls = {
            { "fetchTime" }, { "fetchStatus" }, { "fetchMarkets" }, { "fetchCurrencies" },
            { "fetchTicker", SYMBOL }, { "fetchTickers", List.of(SYMBOL, "ETH/USDT") }, { "fetchOrderBook", SYMBOL },
            { "fetchTrades", SYMBOL }, { "fetchOHLCV", SYMBOL, "1m" }, { "fetchBidsAsks", List.of(SYMBOL) },
            { "fetchLastPrices", List.of(SYMBOL) }, { "fetchBalance" }, { "fetchOpenOrders", SYMBOL },
            { "fetchClosedOrders", SYMBOL }, { "fetchCanceledOrders", SYMBOL }, { "fetchMyTrades", SYMBOL },
            { "fetchTradingFee", SYMBOL }, { "fetchTradingFees" }, { "fetchDepositAddress", "USDT" },
            { "fetchDeposits" }, { "fetchWithdrawals" }, { "fetchLedger" }, { "fetchDepositWithdrawFees" },
        };
        for (Object[] c : calls) test((String) c[0], Arrays.copyOfRange(c, 1, c.length));
        testCreateAndCancelOrder();
        System.out.printf("%nResults: %d passed, %d failed, %d skipped%n", passed, failed, skipped);
        System.exit(failed > 0 ? 1 : 0);
    }

    static void test(String method, Object... args) {
        String a = Arrays.stream(args).map(x -> shorten(String.valueOf(x), 30)).collect(Collectors.joining(", "));
        System.out.printf("  %-40s ", method + "(" + a + ")");
        try {
            System.out.println("PASS  " + describe(callAsync(exchange, method, args).get(TIMEOUT_SEC, TimeUnit.SECONDS)));
            passed++;
        } catch (Exception e) { handleError(e, true); }
    }

    @SuppressWarnings("unchecked")
    static void testCreateAndCancelOrder() {
        System.out.printf("  %-40s ", "createOrder(BTC/USDT limit buy)");
        try {
            var ticker = (Map<String, Object>) callAsync(exchange, "fetchTicker", SYMBOL).get(TIMEOUT_SEC, TimeUnit.SECONDS);
            double buyPrice = Math.floor(((Number) ticker.get("last")).doubleValue() * 0.80);
            var order = (Map<String, Object>) callAsync(exchange, "createOrder", SYMBOL, "limit", "buy", 0.001, buyPrice).get(TIMEOUT_SEC, TimeUnit.SECONDS);
            String orderId = String.valueOf(order.get("id"));
            System.out.println("PASS  id=" + orderId + " status=" + order.get("status"));
            passed++;
            System.out.printf("  %-40s ", "cancelOrder(" + orderId + ")");
            var canceled = (Map<String, Object>) callAsync(exchange, "cancelOrder", orderId, SYMBOL).get(TIMEOUT_SEC, TimeUnit.SECONDS);
            System.out.println("PASS  status=" + canceled.get("status"));
            passed++;
        } catch (Exception e) { handleError(e, false); }
    }

    static void handleError(Exception e, boolean checkUnsupported) {
        String msg = rootMessage(e);
        if (checkUnsupported && (msg.contains("not supported") || msg.contains("Not supported") || msg.contains("not available")
                || msg.contains("not allowed") || msg.contains("does not have") || msg.contains("contract wallets only"))) {
            System.out.println("SKIP  " + shorten(msg, 120)); skipped++;
        } else if (msg.contains("IP") || msg.contains("permissions") || msg.contains("-2015")
                || msg.contains("not whitelisted") || msg.contains("API-key")) {
            System.out.println("SKIP  (sandbox key limitation) " + shorten(msg, 120)); skipped++;
        } else {
            System.out.println("FAIL  " + shorten(msg, 120)); e.printStackTrace(System.err); failed++;
        }
    }

    static String describe(Object r) {
        if (r == null) return "null";
        if (r instanceof Map<?, ?> m) {
            if (m.containsKey("symbol")) return "symbol=" + m.get("symbol") + " keys=" + m.size();
            if (m.containsKey("asks")) return "ob asks=" + ((List<?>) m.get("asks")).size() + " bids=" + ((List<?>) m.get("bids")).size();
            return m.size() <= 5 ? "Map" + m.keySet() : "Map keys=" + m.size();
        }
        if (r instanceof List<?> l) {
            if (!l.isEmpty() && l.get(0) instanceof Map<?, ?> m && m.containsKey("symbol"))
                return "List[" + l.size() + "] first.symbol=" + m.get("symbol");
            return "List[" + l.size() + "]";
        }
        return shorten(String.valueOf(r), 80);
    }
}
