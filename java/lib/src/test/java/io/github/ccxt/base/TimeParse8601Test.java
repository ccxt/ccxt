package io.github.ccxt.base;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;

/** Pins Time.parse8601 for ISO, space-separated, and trailing-UTC formats returned by exchanges. */
class TimeParse8601Test {
    @Test void parsesValidFormats() {
        Object[][] cases = {
            { "2025-12-29 22:43:54.639 UTC", 1767048234639L },
            { "2025-12-29 22:43:54 utc", 1767048234000L },
            { "2025-12-29T22:43:54 UTC", 1767048234000L },
            { "2025-12-29T22:43:54.639Z", 1767048234639L },
            { "2025-12-29 22:43:54", 1767048234000L },
        };
        for (Object[] c : cases) assertEquals(c[1], Time.parse8601((String) c[0]), (String) c[0]);
    }

    @Test void returnsNullForInvalidInputs() {
        for (String bad : new String[]{ null, "", "   ", "not a date" }) assertNull(Time.parse8601(bad));
    }
}
