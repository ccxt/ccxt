package io.github.ccxt.ws;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.Test;

class OrderBookSideTest {
    private static void store(OrderBookSide side, double... pairs) {
        for (int i = 0; i < pairs.length; i += 2) side.storeArray(Arrays.asList(pairs[i], pairs[i + 1]));
    }

    private static List<Object> prices(OrderBookSide side) {
        var out = new ArrayList<Object>(side.size());
        for (int i = 0; i < side.size(); i++) out.add(((List<?>) side.get(i)).get(0));
        return out;
    }

    @Test void testAsksAndBidsOrdering() {
        var asks = new OrderBookSide.Asks();
        store(asks, 100.0, 1.0, 50.0, 2.0, 150.0, 3.0);
        assertEquals(List.of(50.0, 100.0, 150.0), prices(asks));

        var bids = new OrderBookSide.Bids();
        store(bids, 100.0, 1.0, 150.0, 2.0, 50.0, 3.0);
        assertEquals(List.of(150.0, 100.0, 50.0), prices(bids));
    }

    @Test void testUpdateDeleteAndLimit() {
        var upd = new OrderBookSide.Asks();
        store(upd, 100.0, 1.0, 100.0, 5.0);
        assertEquals(1, upd.size());
        assertEquals(5.0, ((List<?>) upd.get(0)).get(1));

        var del = new OrderBookSide.Asks();
        store(del, 100.0, 1.0, 200.0, 2.0, 100.0, 0.0, 999.0, 0.0);
        assertEquals(List.of(200.0), prices(del));

        var lim = new OrderBookSide.Asks(null, 2);
        store(lim, 100.0, 1.0, 200.0, 2.0, 300.0, 3.0);
        lim.limit();
        assertEquals(List.of(100.0, 200.0), prices(lim));
    }
}
