package io.github.ccxt.base;

import static io.github.ccxt.TestSupport.*;
import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.Test;

/** SS-13 default-value fidelity harness for safeString / safeString2 / safeStringN against TS ground truth. */
class SafeStringDefaultFidelityTest {
    @Test void safeStringHits() {
        Object[][] hits = {
            { "abc", "abc" }, { "0", "0" }, { "heLlo", "heLlo" },
            { 1, "1" }, { 0, "0" }, { 42L, "42" }, { 123456789012345L, "123456789012345" },
            { 1.0d, "1" }, { 0.0d, "0" }, { 100.0d, "100" }, { -7.0d, "-7" }, { 123456789012345.0d, "123456789012345" },
            { 1.5d, "1.5" }, { -1.5d, "-1.5" }, { 0.123d, "0.123" }, { -0.0d, "0" },
            { 1e-7d, "0.0000001" }, { 7.35946e+21d, "7359460000000000000000" }, { 9007199254740992.0d, "9007199254740992" },
            { 1.0f, "1" }, { 0.123f, "0.123" },
        };
        for (Object[] c : hits) {
            var m = map("k", c[0]);
            assertEquals(c[1], SafeMethods.safeString(m, "k"), "no-default for " + c[0]);
            assertEquals(c[1], SafeMethods.safeString(m, "k", "DEF"), "with-default for " + c[0]);
        }
    }

    @Test void safeStringMissesAndDefaults() {
        var absent = map("other", 1);
        assertNull(SafeMethods.safeString(absent, "k"));
        assertNull(SafeMethods.SafeString(absent, "k"));
        assertEquals("DEF", SafeMethods.safeString(absent, "k", "DEF"));
        assertEquals("", SafeMethods.safeString(absent, "k", ""));
        assertEquals("DEF", SafeMethods.SafeStringTyped(absent, "k", "DEF"));

        Object[] misses = { null, "", true, false, List.of(1, 2, 3), map("a", 1),
                Double.NaN, Double.POSITIVE_INFINITY, Double.NEGATIVE_INFINITY };
        for (Object v : misses) {
            var m = map("k", v);
            assertNull(SafeMethods.safeString(m, "k"), "expected null for " + v);
            assertEquals("DEF", SafeMethods.safeString(m, "k", "DEF"), "expected DEF for " + v);
        }
        assertEquals("", SafeMethods.safeString(map("k", ""), "k", ""));

        assertNull(SafeMethods.safeString(null, "k"));
        assertEquals("DEF", SafeMethods.safeString(null, "k", "DEF"));
        assertNull(SafeMethods.safeString(map("k", "v"), null));
        assertEquals("DEF", SafeMethods.safeString(map("k", "v"), null, "DEF"));
        for (Object nonStrDefault : new Object[]{ 0, true, 0.2d }) {
            assertNull(SafeMethods.safeString(absent, "k", nonStrDefault));
        }
    }

    @Test void safeString2Matrix() {
        var both = map("k1", "a", "k2", "b");
        assertEquals("a", SafeMethods.safeString2(both, "k1", "k2"));
        assertEquals("a", SafeMethods.safeString2(both, "k1", "k2", "DEF"));

        assertEquals("b", SafeMethods.safeString2(map("k2", "b"), "k1", "k2"));
        assertEquals("b", SafeMethods.safeString2(map("k1", null, "k2", "b"), "k1", "k2"));
        assertEquals("b", SafeMethods.safeString2(map("k1", "", "k2", "b"), "k1", "k2"));
        assertEquals("0", SafeMethods.safeString2(map("k1", 0, "k2", "b"), "k1", "k2"));
        assertEquals("1", SafeMethods.safeString2(map("k1", 1.0d, "k2", "b"), "k1", "k2"));

        for (var m : List.of(map("k1", true, "k2", "b"), map("k1", List.of(1), "k2", "b"), map("other", 1))) {
            assertNull(SafeMethods.safeString2(m, "k1", "k2"));
            assertEquals("DEF", SafeMethods.safeString2(m, "k1", "k2", "DEF"));
        }
        assertEquals("B", SafeMethods.safeString2(List.of("", "B", "C"), 0, 1));
        assertEquals("Hi", SafeMethods.safeString2(List.of("Hi", 2), 2, 0));
    }

    @Test void safeStringNMatrix() {
        var ab = list("a", "b");
        var both = map("a", "A", "b", "B");
        assertEquals("A", SafeMethods.safeStringN(both, ab));
        assertEquals("A", SafeMethods.safeStringN(both, ab, "DEF"));

        assertEquals("B", SafeMethods.safeStringN(map("b", "B"), ab));
        assertEquals("B", SafeMethods.safeStringN(map("a", null, "b", "B"), ab));
        assertEquals("B", SafeMethods.safeStringN(map("a", "", "b", "B"), ab));
        assertEquals("A", SafeMethods.safeStringN(map("a", "A"), list(null, "a")));
        assertEquals("1", SafeMethods.safeStringN(map("a", 1.0d, "b", "B"), ab));

        for (var m : List.of(map("a", true, "b", "B"), map("c", 1))) {
            assertNull(SafeMethods.safeStringN(m, ab));
            assertEquals("DEF", SafeMethods.safeStringN(m, ab, "DEF"));
        }
        assertEquals("MiXed_Case", SafeMethods.safeStringN(map("c", 1), list("a", "b", "nonexistent"), "MiXed_Case"));

        assertEquals("Hi", SafeMethods.safeStringN(List.of("Hi", 2), list(3, 2, 0)));
        assertEquals("B", SafeMethods.safeStringN(List.of("", "B", "C"), list(0, 1, 2)));
        assertEquals("A", SafeMethods.safeStringN(List.of("A", ""), list(0, 1)));
    }

    @Test void everyEntryPointAgreesOnTheMatrix() {
        Object[][] cases = { { map("k", "abc"), "abc" }, { map("k", 1), "1" }, { map("k", 1.0d), "1" },
                { map("k", true), null }, { map("k", ""), null }, { map("other", 1), null } };
        for (Object[] c : cases) {
            assertEquals(c[1], SafeMethods.safeString(c[0], "k"), "safeString");
            assertEquals(c[1], SafeMethods.SafeString(c[0], "k"), "SafeString");
            assertEquals(c[1], SafeMethods.SafeStringTyped(c[0], "k"), "SafeStringTyped");
        }
    }
}
