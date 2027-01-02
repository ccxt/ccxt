package io.github.ccxt.ws;

import static io.github.ccxt.TestSupport.callAsync;
import static org.junit.jupiter.api.Assertions.*;

import io.github.ccxt.*;
import java.util.*;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIf;

/** Live WebSocket tests against Binance public endpoints (enable with CCXT_LIVE_WS_TESTS=true). */
@EnabledIf("isLiveTestEnabled")
class LiveWsTest {
    static BaseExchange exchange;

    static boolean isLiveTestEnabled() {
        return "true".equals(System.getenv("CCXT_LIVE_WS_TESTS")) || "true".equals(System.getProperty("CCXT_LIVE_WS_TESTS"));
    }

    @BeforeAll static void setup() {
        try { exchange = (Exchange) Class.forName("io.github.ccxt.exchanges.pro.Binance").getDeclaredConstructor().newInstance(); }
        catch (Exception e) { exchange = Exchange.dynamicallyCreateInstance("binance", null); }
        exchange.verbose = false;
        exchange.loadMarkets(false, new HashMap<>()).join();
    }

    @Test @Timeout(30)
    void testWatchTickerAndTrades() throws Exception {
        Object tickerObj = callAsync(exchange, "watchTicker", "BTC/USDT").get(20, TimeUnit.SECONDS);
        var ticker = assertInstanceOf(Map.class, tickerObj, "watchTicker should return a Map");
        assertNotNull(ticker.get("symbol"), "Ticker should have symbol");
        Object trades = callAsync(exchange, "watchTrades", "BTC/USDT").get(20, TimeUnit.SECONDS);
        assertNotNull(trades, "watchTrades should return data");
    }
}
