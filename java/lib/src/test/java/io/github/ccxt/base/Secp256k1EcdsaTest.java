package io.github.ccxt.base;

import static org.junit.jupiter.api.Assertions.*;

import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** Pins secp256k1 Crypto.Ecdsa (RFC 6979 deterministic k, low-s, recovery id v) and eth address helpers. */
class Secp256k1EcdsaTest {
    private static final String KEY = "1a".repeat(32);
    private static final BigInteger HALF_N = new BigInteger("7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0", 16);

    private static String sha256Hex(String s) throws Exception {
        return Crypto.binaryToHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)));
    }

    @Test void knownAnswerVectors() throws Exception {
        var sha = Crypto.Ecdsa("hello", KEY, "secp256k1", "sha256");
        assertEquals("151d487f07cd968ccf360400143f03ef1db270228e749bb2be32a7bcb01f6f5e", sha.get("r"));
        assertEquals("1b16c09a716493621835d4f705d86ec44fd7a8f468bbcf6e855d2a42fb5ea645", sha.get("s"));
        assertEquals(0, sha.get("v"));

        var raw = Crypto.Ecdsa(sha256Hex("raw"), "0x" + KEY, "secp256k1", null);
        assertEquals("94374fb3904998ef5568dd3f0c867b39106b540f8ff9252a75034eb724265dfd", raw.get("r"));
        assertEquals(1, raw.get("v"));

        var kat = Crypto.Ecdsa(sha256Hex("Satoshi Nakamoto"), "0".repeat(63) + "1", "secp256k1", null);
        assertEquals("934b1ea10a4b3c1757e2b0c017d0b6143ce3c9a7e6a4a49860d7a6ab210ee3d8", kat.get("r"));
        assertEquals("2442ce9d2b916064108014783e923ec36b49743e2ffa1c4496f01a512aafd9e5", kat.get("s"));
        assertEquals(1, kat.get("v"));
    }

    @Test void deterministicAndLowS() {
        for (String m : new String[]{ "", "a", "The quick brown fox", "{\"a\":1}", "x".repeat(1000) }) {
            Map<String, Object> a = Crypto.Ecdsa(m, KEY, "secp256k1", "sha256");
            assertEquals(a, Crypto.Ecdsa(m, KEY, "secp256k1", "sha256"), "RFC 6979 must be deterministic for " + m);
            assertEquals(64, ((String) a.get("r")).length());
            assertEquals(64, ((String) a.get("s")).length());
            assertTrue(new BigInteger((String) a.get("s"), 16).compareTo(HALF_N) <= 0, "low-s for " + m);
            int v = (Integer) a.get("v");
            assertTrue(v == 0 || v == 1, "v in {0,1} for " + m);
        }
    }

    @Test void ethAddressMatchesWeb3j() {
        String expected = "0xef4b70013a5d27da61d71ad716fe1294f748d152";
        assertEquals(expected, Crypto.ethGetAddressFromPrivateKey(KEY));
        assertEquals(expected, Crypto.ethGetAddressFromPrivateKey("0x" + KEY));
        String checksummed = Crypto.ethGetChecksumAddressFromPrivateKey(KEY);
        assertEquals(expected, checksummed.toLowerCase());
        assertNotEquals(checksummed, checksummed.toLowerCase(), "EIP-55 must mix case");
    }
}
