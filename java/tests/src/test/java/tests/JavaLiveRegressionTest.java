package tests;

import io.github.ccxt.base.Time;
import io.github.ccxt.errors.ExchangeError;
import io.github.ccxt.exchanges.Bitbank;
import io.github.ccxt.exchanges.Bitrue;
import io.github.ccxt.exchanges.Latoken;
import io.github.ccxt.exchanges.pro.Gate;
import io.github.ccxt.exchanges.pro.Upbit;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentMap;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class JavaLiveRegressionTest {
    @Test void latokenIndexesCurrenciesDuringLoad() {
        var exchange = new Latoken() {
            @Override public CompletableFuture<Map<String, Object>> fetchCurrencies(Map<String, Object> params) {
                return CompletableFuture.completedFuture(Map.of(
                    "BTC", Map.of("id", "base", "code", "BTC", "info", Map.of("tag", "BTC")),
                    "USDT", Map.of("id", "quote", "code", "USDT", "info", Map.of("tag", "USDT"))));
            }
            @Override public CompletableFuture<List<Object>> publicGetPair(Object... args) {
                return CompletableFuture.completedFuture(List.of(Map.of("id", "pair", "baseCurrency", "base",
                    "quoteCurrency", "quote", "status", "PAIR_STATUS_ACTIVE")));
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
            @Override public String yyyymmdd(Object timestamp, Object infix) {
                assertEquals(1797182031532L, timestamp);
                return super.yyyymmdd(timestamp, infix);
            }
            @Override public CompletableFuture<Map<String, Object>> publicGetPairCandlestickCandletypeYyyymmdd(Object... args) {
                assertEquals("20261213", ((Map<?, ?>) args[0]).get("yyyymmdd"));
                return CompletableFuture.completedFuture(Map.of());
            }
        };
        exchange.markets = Map.of("BTC/JPY", Map.of("id", "btc_jpy"));
        exchange.fetchOHLCV("BTC/JPY", "1m", null, 50L, Map.of()).join();
    }

    @Test void dateFormattersAcceptFloatingPointMilliseconds() {
        double timestamp = 1.797182031532E12;
        assertEquals("20261213", Time.yyyymmdd(timestamp, ""));
        assertEquals("261213", Time.yymmdd(timestamp));
        assertEquals("2026-12-13 17:13:51", Time.ymdhms(timestamp));
    }

    @Test void bitrueAcceptsArrayResponsesAndStillReportsErrors() {
        var exchange = new Bitrue();
        assertNull(exchange.handleErrors(200L, "OK", "", "GET", Map.of(), "[]", List.of(), Map.of(), null));
        assertThrows(ExchangeError.class, () -> exchange.handleErrors(200L, "OK", "", "GET", Map.of(), "error",
            Map.of("success", false, "msg", "[]"), Map.of(), null));
    }

    @Test void gateFullSnapshotHasDatetimeBeforeAnyDelta() {
        var exchange = new Gate();
        var client = exchange.client("wss://example.invalid");
        exchange.handleNewSpotOrderBook(client, Map.of("result", Map.of("s", "ob.XRP_USDT.50", "full", true,
            "t", 1777275365213L, "u", 9649549324L, "b", List.of(List.of("1.414", "1397.899")),
            "a", List.of(List.of("1.415", "17344.926")))));
        assertEquals("2026-04-27T07:36:05.213Z", exchange.orderbooks.get("XRP/USDT").limit().get("datetime"));
    }

    @Test void upbitSharesOneConcurrentChannelRegistryAcrossWatches() {
        var exchange = new Upbit() {
            @Override public <T> CompletableFuture<T> watchMultiple(Object url, Object hashes, Object message, Object keys, Object subscription) {
                return CompletableFuture.completedFuture(null);
            }
        };
        exchange.markets = Map.of("BTC/USDT", Map.of("id", "USDT-BTC", "symbol", "BTC/USDT", "spot", true));
        var symbols = List.of("BTC/USDT");
        CompletableFuture.allOf(exchange.watchPublicMultiple(symbols, "ticker", Map.of()),
            exchange.watchPublicMultiple(symbols, "trade", Map.of()),
            exchange.watchPublicMultiple(symbols, "orderbook", Map.of())).join();
        var client = exchange.clients.values().iterator().next();
        var channels = assertInstanceOf(ConcurrentMap.class, client.subscriptions.get("upbitPublicSubscriptions"));
        assertEquals(Set.of("ticker:BTC/USDT", "trade:BTC/USDT", "orderbook:BTC/USDT"), channels.keySet());
        exchange.cleanWsData();
        assertInstanceOf(ConcurrentMap.class, exchange.positionsByType);
    }
}
