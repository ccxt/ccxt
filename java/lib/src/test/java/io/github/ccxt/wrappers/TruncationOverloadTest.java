package io.github.ccxt.wrappers;

import static org.junit.jupiter.api.Assertions.*;

import io.github.ccxt.errors.*;
import io.github.ccxt.exchanges.Okx;
import io.github.ccxt.types.Trade;
import java.util.*;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;

/** Pins generated truncation overloads: trailing defaults and exception unwrapping. */
class TruncationOverloadTest {
    private static class CapturingOkx extends Okx {
        final AtomicReference<Object[]> captured = new AtomicReference<>();
        CapturingOkx() { super(new HashMap<String, Object>()); }
        @Override public CompletableFuture<List<Trade>> fetchTrades(String symbol, Long since, Long limit, Map<String, Object> params) {
            captured.set(new Object[]{ symbol, since, limit, params });
            return CompletableFuture.completedFuture(List.of());
        }
    }

    private static Okx failingOkx(Throwable err) {
        return new Okx(new HashMap<String, Object>()) {
            @Override public CompletableFuture<List<Trade>> fetchTrades(String s, Long since, Long limit, Map<String, Object> p) {
                return CompletableFuture.failedFuture(err);
            }
        };
    }

    private static void assertArgs(Object[] args, Object... expected) {
        assertNotNull(args, "full method must be invoked");
        for (int i = 0; i < expected.length; i++) assertEquals(expected[i], args[i]);
    }

    @Test void truncationsForwardExpectedDefaultsAndValues() {
        var ex = new CapturingOkx();
        ex.fetchTrades("BTC/USD:USDC");
        assertArgs(ex.captured.get(), "BTC/USD:USDC", null, null, Map.of());

        ex.fetchTrades("ETH/USD:USDC", 1234567890L);
        assertArgs(ex.captured.get(), "ETH/USD:USDC", 1234567890L, null, Map.of());

        ex.fetchTrades("BTC/USD:USDC", 1L, 50L);
        assertArgs(ex.captured.get(), "BTC/USD:USDC", 1L, 50L, Map.of());

        Map<String, Object> params = new HashMap<>(Map.of("custom", "value"));
        ex.fetchTrades("BTC/USD:USDC", 1L, 50L, params).join();
        assertArgs(ex.captured.get(), "BTC/USD:USDC", 1L, 50L, params);
        assertSame(params, ex.captured.get()[3]);
    }

    @Test void syncTruncationUnwrapsBaseErrors() {
        var badSym = assertThrows(BadSymbol.class, () -> failingOkx(new BadSymbol("bad symbol")).fetchTrades("BAD/PAIR"));
        assertEquals("bad symbol", badSym.getMessage());

        var auth = assertThrows(AuthenticationError.class,
                () -> failingOkx(new RuntimeException(new AuthenticationError("no key"))).fetchTrades("BTC/USDT"));
        assertEquals("no key", auth.getMessage());
    }
}
