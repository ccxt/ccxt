package tests;

import io.github.ccxt.Exchange;
import io.github.ccxt.types.OrderBook;
import io.github.ccxt.ws.WsOrderBook;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import tests.exchange.TestOrderBook;
import static org.junit.jupiter.api.Assertions.*;

class OrderBookValidationTest {
    private static final String SYMBOL = "ETH/USDC:USDC";

    private static Map<String, Object> frame(double bid, double ask) {
        return Map.of("symbol", SYMBOL, "bids", List.of(List.of(bid, 1.0)),
            "asks", List.of(List.of(ask, 1.0)), "nonce", 1L,
            "timestamp", 1797074013562L, "datetime", "2026-12-12T11:13:33.562Z");
    }

    @Test void updateBetweenSideReadsCannotCreateACrossedSpread() {
        var live = new WsOrderBook(frame(1463.29, 1463.30), 100);
        var held = new OrderBook(live);
        var exchange = new Exchange() {
            @Override public List<?> safeList(Object source, Object key, List<Object> fallback) {
                var values = super.safeList(source, key, fallback);
                // Deterministically advance the live book after reading the old bid.
                if ("bids".equals(key)) live.reset(frame(1463.27, 1463.28));
                return values;
            }
        };
        TestOrderBook.testOrderBook(exchange, Map.of(), "watchOrderBookForSymbols", held, null);
        assertEquals(List.of(List.of(1463.28, 1.0)), held.get("asks"));
    }

    @Test void crossedSpreadWithinOneFrameStillFails() {
        var held = new OrderBook(new WsOrderBook(frame(1463.29, 1463.28), 100));
        var error = assertThrows(RuntimeException.class, () ->
            TestOrderBook.testOrderBook(new Exchange(), Map.of(), "watchOrderBook", held, SYMBOL));
        assertTrue(error.getMessage().contains("bids[0][0] (1463.29) should be < than asks[0][0] (1463.28)"), error.getMessage());
    }
}
