package io.github.ccxt;

import static io.github.ccxt.TestSupport.wsClient;
import static org.junit.jupiter.api.Assertions.*;

import io.github.ccxt.errors.ExchangeClosedByUser;
import io.github.ccxt.ws.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;

/** Verifies Exchange.close() drains clients and rejects in-flight futures with ExchangeClosedByUser. */
class ExchangeCloseTest {
    @Test void closeClearsAllClients() {
        Exchange ex = new Exchange();
        Client a = wsClient("wss://example.invalid/a"), b = wsClient("wss://example.invalid/b");
        ex.clients.put(a.url, a);
        ex.clients.put(b.url, b);
        ex.close();
        assertTrue(ex.clients.isEmpty(), "Exchange.close() must remove every client");
    }

    @Test void closePropagatesTypedExceptionToInflightFutures() {
        Exchange ex = new Exchange();
        Client client = wsClient("wss://example.invalid/typed");
        ex.clients.put(client.url, client);
        Future inflight = client.future("BTC/USDT@orderbook");
        ex.close();
        Throwable rejection = assertThrows(Exception.class, () -> inflight.getFuture().get(2, TimeUnit.SECONDS)).getCause();
        assertNotNull(rejection, "future must be rejected after close()");
        assertTrue(rejection instanceof ExchangeClosedByUser || rejection.getCause() instanceof ExchangeClosedByUser,
                "expected ExchangeClosedByUser, got " + rejection);
    }
}
