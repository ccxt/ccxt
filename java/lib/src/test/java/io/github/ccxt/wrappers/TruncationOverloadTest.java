package io.github.ccxt.wrappers;

import static org.junit.jupiter.api.Assertions.*;

import io.github.ccxt.exchanges.Okx;
import io.github.ccxt.types.Trade;

import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.atomic.AtomicReference;

/**
 * The wrapper generator emits one truncation overload per arity from
 * required-only up to (but not including) the full signature. Each truncation
 * delegates to the full method, filling missing trailing args with the TS
 * default: the declared default value, {} for params, else null. This test pins the contract by
 * intercepting the full method on a subclass and observing what each
 * truncation actually forwards.
 *
 * Okx.fetchTrades(String symbol, Long since, Long limit, Map params) is
 * a 1-required + 3-optional shape: three sync truncations — (symbol),
 * (symbol, since), (symbol, since, limit) — call the typed async core at
 * full arity; the full arity is the core itself.
 */
class TruncationOverloadTest {

    /** Captures the args that reach the full typed method. */
    private static class CapturingOkx extends Okx {
        final AtomicReference<Object[]> captured = new AtomicReference<>();

        CapturingOkx() {
            super(new HashMap<String, Object>());
        }

        @Override
        public CompletableFuture<List<Trade>> fetchTrades(String symbol, Long since, Long limit, Map<String, Object> params) {
            captured.set(new Object[] { symbol, since, limit, params });
            return CompletableFuture.completedFuture(List.of());
        }
    }

    @Test
    void requiredOnlyTruncationFillsAllOptionalsWithNull() {
        CapturingOkx ex = new CapturingOkx();
        ex.fetchTrades("BTC/USD:USDC");
        Object[] args = ex.captured.get();
        assertNotNull(args, "full method must be invoked by the truncation");
        assertEquals("BTC/USD:USDC", args[0]);
        assertNull(args[1], "since must default to null");
        assertNull(args[2], "limit must default to null");
        assertEquals(Map.of(), args[3], "params must default to {}");
    }

    @Test
    void firstOptionalTruncationKeepsCallerValueNullsRest() {
        CapturingOkx ex = new CapturingOkx();
        ex.fetchTrades("ETH/USD:USDC", 1234567890L);
        Object[] args = ex.captured.get();
        assertEquals("ETH/USD:USDC", args[0]);
        assertEquals(1234567890L, args[1]);
        assertNull(args[2]);
        assertEquals(Map.of(), args[3]);
    }

    @Test
    void twoOptionalsTruncationKeepsCallerValuesNullsTail() {
        CapturingOkx ex = new CapturingOkx();
        ex.fetchTrades("BTC/USD:USDC", 1L, 50L);
        Object[] args = ex.captured.get();
        assertEquals("BTC/USD:USDC", args[0]);
        assertEquals(1L, args[1]);
        assertEquals(50L, args[2]);
        assertEquals(Map.of(), args[3]);
    }

    @Test
    void fullSignaturePassesEverythingThrough() {
        CapturingOkx ex = new CapturingOkx();
        Map<String, Object> params = new HashMap<>();
        params.put("custom", "value");
        ex.fetchTrades("BTC/USD:USDC", 1L, 50L, params).join();
        Object[] args = ex.captured.get();
        assertEquals("BTC/USD:USDC", args[0]);
        assertEquals(1L, args[1]);
        assertEquals(50L, args[2]);
        assertSame(params, args[3]);
    }

    @Test
    void syncTruncationUnwrapsCompletionExceptionToBaseError() {
        Okx ex = new Okx(new HashMap<String, Object>()) {
            @Override
            public CompletableFuture<List<Trade>> fetchTrades(String symbol, Long since, Long limit, Map<String, Object> params) {
                return CompletableFuture.failedFuture(new io.github.ccxt.errors.BadSymbol("bad symbol"));
            }
        };
        io.github.ccxt.errors.BadSymbol thrown = assertThrows(io.github.ccxt.errors.BadSymbol.class, () -> ex.fetchTrades("BAD/PAIR"));
        assertEquals("bad symbol", thrown.getMessage());
    }

    @Test
    void syncTruncationPeelsRawRuntimeExceptionBridgeOverBaseError() {
        Okx ex = new Okx(new HashMap<String, Object>()) {
            @Override
            public CompletableFuture<List<Trade>> fetchTrades(String symbol, Long since, Long limit, Map<String, Object> params) {
                return CompletableFuture.failedFuture(new RuntimeException(new io.github.ccxt.errors.AuthenticationError("no key")));
            }
        };
        io.github.ccxt.errors.AuthenticationError thrown = assertThrows(io.github.ccxt.errors.AuthenticationError.class, () -> ex.fetchTrades("BTC/USDT"));
        assertEquals("no key", thrown.getMessage());
    }
}
