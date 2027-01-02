package io.github.ccxt;

import static io.github.ccxt.TestSupport.map;
import static org.junit.jupiter.api.Assertions.*;

import java.net.StandardProtocolFamily;
import java.nio.channels.SocketChannel;
import java.util.Map;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.parallel.Isolated;

/** Offline dual-stack regression: construction must not set preferIPv4Stack or preferIPv6Addresses. */
@Isolated
class DualStackTest {
    private static final String PROP_V4 = "java.net.preferIPv4Stack", PROP_V6 = "java.net.preferIPv6Addresses";
    private static String savedV4;

    @BeforeAll static void clearProp() { savedV4 = System.getProperty(PROP_V4); System.clearProperty(PROP_V4); }
    @AfterAll static void restoreProp() { if (savedV4 != null) System.setProperty(PROP_V4, savedV4); else System.clearProperty(PROP_V4); }
    private static Exchange createExchange(Map<String, Object> cfg) { return (Exchange) Exchange.dynamicallyCreateInstance("binance", cfg); }

    @Test void constructionDoesNotForceAddressFamilyOrBreakHttpClient() {
        String savedV6 = System.getProperty(PROP_V6);
        System.clearProperty(PROP_V6);
        try {
            Exchange direct = createExchange(null);
            assertNotNull(direct.httpClient, "httpClient should be initialized");
            assertNull(System.getProperty(PROP_V4), "must not set preferIPv4Stack");
            assertNull(System.getProperty(PROP_V6), "must not set preferIPv6Addresses");
            assertNotNull(createExchange(map("enableRateLimit", true)));
            assertNotEquals("true", System.getProperty(PROP_V4));
        } finally {
            if (savedV6 != null) System.setProperty(PROP_V6, savedV6);
        }
    }

    @Test void jvmCanOpenIPv6Sockets() throws Exception {
        try (SocketChannel ch = SocketChannel.open(StandardProtocolFamily.INET6)) {
            assertTrue(ch.isOpen(), "JVM should be able to open an IPv6 socket");
        }
    }
}
