package io.github.ccxt.base;

import static io.github.ccxt.TestSupport.map;
import static org.junit.jupiter.api.Assertions.*;

import io.github.ccxt.Exchange;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;

/** Pins binaryToBase58 / base58ToBinary to TS bitcoin-alphabet vectors. */
class Base58Test {
    private static final String[][] VECTORS = {
        { "hello", "Cn8eVZg" }, { "hello world", "StV1DL6CwTryKyV" }, { "test", "3yZe7d" },
        { "a", "2g" }, { "ab", "8Qq" }, { "abc", "ZiCa" }, { "{\"key\":\"value\"}", "4SoiMiEYtTt5tPdi81Fik" },
    };

    private static Exchange exchange() { return new Exchange(map("id", "sampleexchange")); }

    @Test void vectorsEncodeAndRoundTrip() {
        var ex = exchange();
        for (String[] v : VECTORS) {
            byte[] raw = v[0].getBytes(StandardCharsets.UTF_8);
            assertEquals(v[1], ex.binaryToBase58(raw), "binaryToBase58(" + v[0] + ")");
            byte[] decoded = Exchange.base58ToBinary(v[1]);
            assertArrayEquals(raw, decoded, "base58ToBinary(" + v[1] + ")");
            assertEquals(v[1], ex.binaryToBase58(decoded), "round trip " + v[1]);
        }
    }

    @Test void leadingZerosAnd64ByteSignatureRoundTrip() {
        var ex = exchange();
        byte[] lz = { 0, 0, 1, 2 };
        assertEquals("115T", ex.binaryToBase58(lz));
        assertArrayEquals(lz, Exchange.base58ToBinary("115T"));
        assertEquals("1", ex.binaryToBase58(new byte[]{ 0 }));
        assertArrayEquals(new byte[]{ 0 }, Exchange.base58ToBinary("1"));
        assertEquals("", ex.binaryToBase58(new byte[0]));

        byte[] sig = new byte[64];
        for (int i = 0; i < sig.length; i++) sig[i] = (byte) (i * 7 + 3);
        String s = assertInstanceOf(String.class, ex.binaryToBase58(sig));
        assertFalse(s.matches("^[0-9a-f]+$") && s.length() == 128, "must not be hex");
        assertTrue(s.matches("^[1-9A-HJ-NP-Za-km-z]+$"), "bitcoin alphabet only, got " + s);
        assertArrayEquals(sig, Exchange.base58ToBinary(s));
    }
}
