package io.github.ccxt.ws;

import static io.github.ccxt.TestSupport.*;

import io.github.ccxt.Exchange;
import java.util.*;
import java.util.concurrent.*;

public class WatchOrderBookExample {
    static Exchange exchange;

    public static void main(String[] args) throws Exception {
        var config = map("apiKey", System.getenv("BINANCE_APIKEY"), "secret", System.getenv("BINANCE_SECRET"));
        exchange = new io.github.ccxt.exchanges.pro.Binance(config);
        exchange.verbose = false;
        ((io.github.ccxt.exchanges.Binance) exchange).enableDemoTrading(true);
        exchange.loadMarkets(false, new HashMap<>()).get(60, TimeUnit.SECONDS);

        String symbol = "BTC/USDT";
        CompletableFuture<Object> watchFuture = callAsync(exchange, "watchOrders", symbol);
        Thread.sleep(3000);

        double lastPrice = 0;
        try {
            if (watch("watchTicker", symbol) instanceof Map<?, ?> t) {
                Object last = t.get("last");
                if (last instanceof Number n) lastPrice = n.doubleValue();
                else if (last instanceof String s) lastPrice = Double.parseDouble(s);
            }
        } catch (Exception e) { lastPrice = 66000; }
        double orderPrice = Math.round(lastPrice * 0.90 * 100.0) / 100.0, amount = 0.002;
        System.out.printf("%s last=%.2f orderPrice=%.2f amount=%.4f%n", symbol, lastPrice, orderPrice, amount);

        try {
            if (watch("createOrderWs", symbol, "limit", "buy", amount, orderPrice) instanceof Map<?, ?> o) {
                System.out.printf("WS order id=%s status=%s type=%s side=%s price=%s amount=%s%n",
                        o.get("id"), o.get("status"), o.get("type"), o.get("side"), o.get("price"), o.get("amount"));
            }
        } catch (Exception e) {
            System.out.println("createOrderWs error: " + rootMessage(e) + "; falling back to REST");
            try {
                if (watch("createOrder", symbol, "limit", "buy", amount, orderPrice) instanceof Map<?, ?> o)
                    System.out.printf("REST order id=%s status=%s%n", o.get("id"), o.get("status"));
            } catch (Exception e2) { System.out.println("REST error: " + rootMessage(e2)); }
        }

        try {
            Object result = unwrap(watchFuture, 15);
            if (result instanceof List<?> orders && !orders.isEmpty()) {
                System.out.println("Got " + orders.size() + " order update(s)");
                for (Object item : orders) if (item instanceof Map<?, ?> o)
                    System.out.printf("  id=%s symbol=%s status=%s price=%s amount=%s%n",
                            o.get("id"), o.get("symbol"), o.get("status"), o.get("price"), o.get("amount"));
            } else System.out.println("Result: " + (result != null ? result.getClass().getSimpleName() : "null"));
        } catch (TimeoutException e) { System.out.println("No order updates within 15s"); }
        catch (Exception e) { System.out.println("Error: " + rootMessage(e)); }

        try { watch("cancelAllOrders", symbol); System.out.println("Orders cancelled"); }
        catch (Exception e) { System.out.println("Cancel: " + rootMessage(e)); }
        System.exit(0);
    }

    static Object watch(String method, Object... a) throws Exception { return unwrap(callAsync(exchange, method, a), 30); }

    static Object unwrap(CompletableFuture<Object> f, long sec) throws Exception {
        Object r = f.get(sec, TimeUnit.SECONDS);
        while (r instanceof CompletableFuture<?> cf) r = cf.get(sec, TimeUnit.SECONDS);
        return r;
    }
}
