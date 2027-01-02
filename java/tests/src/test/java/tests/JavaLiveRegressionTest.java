package tests;

import static org.junit.jupiter.api.Assertions.*;

import io.github.ccxt.base.Time;
import io.github.ccxt.errors.ExchangeError;
import io.github.ccxt.exchanges.Bitbank;
import io.github.ccxt.exchanges.Bitrue;
import io.github.ccxt.exchanges.Latoken;
import io.github.ccxt.exchanges.pro.Gate;
import io.github.ccxt.exchanges.pro.Upbit;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Test;

class JavaLiveRegressionTest {
    @Test void latokenIndexesCurrenciesDuringLoad() {
        var exchange = new Latoken() {
            @Override public CompletableFuture<Map<String, Object>> fetchCurrencies(Map<String, Object> params) {
                return CompletableFuture.completedFuture(Map.of(
                    "BTC", Map.of("id", "base", "code", "BTC", "info", Map.of("tag", "BTC")),
                    "USDT", Map.of("id", "quote", "code", "USDT", "info", Map.of("tag", "USDT"))));
            }
            @Override public CompletableFuture<List<Object>> publicGetPair(Object... args) {
                return CompletableFuture.completedFuture(List.of(Map.of("id", "pair", "baseCurrency", "base", "quoteCurrency", "quote", "status", "PAIR_STATUS_ACTIVE")));
            }
        };
        exchange.options.put("adjustForTimeDifference", false);
        exchange.loadMarkets(false, Map.of()).join();
        assertEquals(List.of("BTC/USDT"), exchange.symbols);
        assertNull(exchange.cachedCurrenciesForLoad());
    }

    @Test void bitbankKeepsTheComputedWindowIntegral() {
        var exchange = new Bitbank() {
            @Override public Long milliseconds() { return 1797185031532L; }
            @Override public String yyyymmdd(Object timestamp, Object infix) { assertEquals(1797182031532L, timestamp); return super.yyyymmdd(timestamp, infix); }
            @Override public CompletableFuture<Map<String, Object>> publicGetPairCandlestickCandletypeYyyymmdd(Object... args) {
                assertEquals("20261213", ((Map<?, ?>) args[0]).get("yyyymmdd"));
                return CompletableFuture.completedFuture(Map.of());
            }
        };
        exchange.markets = Map.of("BTC/JPY", Map.of("id", "btc_jpy"));
        exchange.fetchOHLCV("BTC/JPY", "1m", null, 50L, Map.of()).join();
    }

    @Test void dateFormattersBitrueGateAndUpbitRegressions() {
        double ts = 1.797182031532E12;
        assertEquals("20261213", Time.yyyymmdd(ts, ""));
        assertEquals("261213", Time.yymmdd(ts));
        assertEquals("2026-12-13 17:13:51", Time.ymdhms(ts));

        var bitrue = new Bitrue();
        assertNull(bitrue.handleErrors(200L, "OK", "", "GET", Map.of(), "[]", List.of(), Map.of(), null));
        assertThrows(ExchangeError.class, () -> bitrue.handleErrors(200L, "OK", "", "GET", Map.of(), "error", Map.of("success", false, "msg", "[]"), Map.of(), null));

        var gate = new Gate();
        gate.handleNewSpotOrderBook(gate.client("wss://example.invalid"), Map.of("result", Map.of("s", "ob.XRP_USDT.50", "full", true,
            "t", 1777275365213L, "u", 9649549324L, "b", List.of(List.of("1.414", "1397.899")), "a", List.of(List.of("1.415", "17344.926")))));
        assertEquals("2026-04-27T07:36:05.213Z", gate.orderbooks.get("XRP/USDT").limit().get("datetime"));

        var upbit = new Upbit() {
            @Override public <T> CompletableFuture<T> watchMultiple(Object u, Object h, Object m, Object k, Object s) { return CompletableFuture.completedFuture(null); }
        };
        upbit.markets = Map.of("BTC/USDT", Map.of("id", "USDT-BTC", "symbol", "BTC/USDT", "spot", true));
        var symbols = List.of("BTC/USDT");
        CompletableFuture.allOf(upbit.watchPublicMultiple(symbols, "ticker", Map.of()),
            upbit.watchPublicMultiple(symbols, "trade", Map.of()), upbit.watchPublicMultiple(symbols, "orderbook", Map.of())).join();
        var channels = assertInstanceOf(ConcurrentMap.class, upbit.clients.values().iterator().next().subscriptions.get("upbitPublicSubscriptions"));
        assertEquals(Set.of("ticker:BTC/USDT", "trade:BTC/USDT", "orderbook:BTC/USDT"), channels.keySet());
        upbit.cleanWsData();
        assertInstanceOf(ConcurrentMap.class, upbit.positionsByType);
    }
}
