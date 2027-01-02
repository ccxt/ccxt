package io.github.ccxt.base;

import static io.github.ccxt.TestSupport.*;
import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;

/** Functions.json prints numbers as JavaScript JSON.stringify does (expected strings are node output). */
class JsonWholeNumberTest {
    @Test void numbersMatchJavaScriptJson() {
        Object[][] cases = {
            { map("amount", 10.0, "neg", -3.0, "zero", 0.0, "negZero", -0.0, "f", 2.0f),
              "{\"amount\":10,\"neg\":-3,\"zero\":0,\"negZero\":0,\"f\":2}" },
            { list(9007199254740991.0, 9007199254740992.0), "[9007199254740991,9007199254740992]" },
            { 123456789012345678901.0, "123456789012345680000" },
            { 1e20, "100000000000000000000" }, { 1e21, "1e+21" }, { -1.5e300, "-1.5e+300" },
            { Double.MAX_VALUE, "1.7976931348623157e+308" },
            { list(Double.NaN, Double.POSITIVE_INFINITY, Float.NEGATIVE_INFINITY), "[null,null,null]" },
            { list(0.5, 1.25, -0.1, 0.1f, 10L, "10.0", null), "[0.5,1.25,-0.1,0.1,10,\"10.0\",null]" },
        };
        for (Object[] c : cases) assertEquals(c[1], Functions.json(c[0]));
    }
}
