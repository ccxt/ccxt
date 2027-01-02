package io.github.ccxt;

import static io.github.ccxt.TestSupport.map;
import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.Test;

/** Tests proxy configuration and conflict handling in Exchange.initHttpClient(). */
class ProxyTest {
    private static Exchange createExchange(Map<String, Object> config) {
        return (Exchange) Exchange.dynamicallyCreateInstance("binance", config);
    }

    @Test void proxyConfigurationVariants() {
        Exchange direct = createExchange(null);
        assertNotNull(direct.httpClient);

        Exchange http = createExchange(map("httpProxy", "http://127.0.0.1:8888"));
        assertNotNull(http.httpClient);
        assertEquals("http://127.0.0.1:8888", http.httpProxy.toString());

        Exchange https = createExchange(map("httpsProxy", "http://127.0.0.1:9999"));
        assertNotNull(https.httpClient);
        assertEquals("http://127.0.0.1:9999", https.httpsProxy.toString());
    }

    @Test void conflictingProxiesThrowAtFetchTime() {
        for (var cfg : List.of(
                map("httpProxy", "http://127.0.0.1:8888", "httpsProxy", "http://127.0.0.1:9999"),
                map("proxyUrl", "http://proxy.example.com/", "httpProxy", "http://127.0.0.1:8888"))) {
            Exchange ex = createExchange(cfg);
            assertThrows(Exception.class, () -> ex.fetch("http://example.com", "GET", null, null).join());
        }
    }

    @Test void httpProxyUsedInFetch() {
        Exchange ex = createExchange(map("httpProxy", "http://127.0.0.1:1"));
        Exception err = assertThrows(Exception.class, () -> ex.fetch("https://api.ipify.org/", "GET", new HashMap<>(), null).join());
        String msg = err.getMessage() != null ? err.getMessage() : err.getCause().getMessage();
        assertFalse(msg.contains("InvalidProxy"), "Should be a connection error, not a proxy config error");
    }
}
