package io.github.ccxt;

import io.github.ccxt.ws.WsClient;
import java.util.*;
import java.util.concurrent.CompletableFuture;
import java.util.function.BiConsumer;

public final class TestSupport {
    private TestSupport() {}

    public static Map<String, Object> map(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) m.put((String) kv[i], kv[i + 1]);
        return m;
    }

    public static List<Object> list(Object... items) {
        return new ArrayList<>(Arrays.asList(items));
    }

    public static Client wsClient(String url) {
        return wsClient(url, (c, m) -> {});
    }

    public static Client wsClient(String url, BiConsumer<WsClient, Object> onMessage) {
        return new Client(url, null, onMessage, c -> null, (c, r) -> {}, (c, e) -> {}, false, 30_000L, false, true);
    }

    @SuppressWarnings("unchecked")
    public static CompletableFuture<Object> callAsync(Object target, String method, Object... args) {
        return (CompletableFuture<Object>) TestReflect.callDynamically(target, method, args);
    }

    public static String rootMessage(Throwable e) {
        Throwable c = e;
        while (c.getCause() != null) c = c.getCause();
        return c.getMessage() != null ? c.getMessage() : c.getClass().getSimpleName();
    }

    public static String shorten(String s, int max) {
        return s.length() > max ? s.substring(0, max) + "..." : s;
    }
}
