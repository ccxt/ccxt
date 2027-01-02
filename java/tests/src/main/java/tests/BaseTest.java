package tests;

import io.github.ccxt.BaseExchange;
import io.github.ccxt.Exchange;
import io.github.ccxt.base.Functions;
import io.github.ccxt.base.JsonHelper;
import io.github.ccxt.errors.ExchangeError;
import io.github.ccxt.ws.WsClient;
import java.lang.reflect.*;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.stream.*;

public class BaseTest {
    public int TRUNCATE = Exchange.TRUNCATE, DECIMAL_PLACES = Exchange.DECIMAL_PLACES,
            ROUND = Exchange.ROUND, ROUND_UP = Exchange.ROUND_UP, ROUND_DOWN = Exchange.ROUND_DOWN,
            SIGNIFICANT_DIGITS = Exchange.SIGNIFICANT_DIGITS, TICK_SIZE = Exchange.TICK_SIZE,
            NO_PADDING = Exchange.NO_PADDING, PAD_WITH_ZERO = Exchange.PAD_WITH_ZERO;

    private static final Set<Object> wsCompletedClients = Collections.synchronizedSet(new HashSet<>());
    // Plain (non-ForkJoin) threads prevent helpAsyncBlocker work-stealing deadlocks in ws static tests.
    private static final ExecutorService isolatedJoinPool = Executors.newCachedThreadPool(r -> {
        Thread t = new Thread(r, "ccxt-test-isolated-join");
        t.setDaemon(true);
        return t;
    });
    private static final Map<Class<?>, Class<?>> PRIMITIVES = Map.of(
            boolean.class, Boolean.class, byte.class, Byte.class, short.class, Short.class, int.class, Integer.class,
            long.class, Long.class, float.class, Float.class, double.class, Double.class, char.class, Character.class);

    public static void Assert(Object condition2, Object message2) {
        boolean ok = condition2 != null && (!(condition2 instanceof Boolean b) || b);
        if (!ok) throw new RuntimeException("Assertion failed" + (message2 != null ? ": " + message2 : ""));
    }

    public static void Assert(Object condition2) { Assert(condition2, null); }

    public static void AssertDeepEqual(Exchange exchange, Object skippedProperties, Object method, Object a, Object b) {
        Assert(Objects.equals(Functions.json(a), Functions.json(b)),
                "two dicts do not match: " + Functions.json(a) + " != " + Functions.json(b) + method);
    }

    public static boolean getCliArgValue(Object option) {
        for (String arg : Main.args) if (arg.equals(option)) return true;
        return false;
    }

    public static void dump(Object... messObjects) {
        System.out.println(Arrays.stream(messObjects).map(String::valueOf).collect(Collectors.joining(" ")));
    }

    public static void exitScript(int code) { System.exit(code); }
    public boolean isSync() { return false; }
    public boolean isWindows() { return System.getProperty("os.name").toLowerCase().contains("win"); }
    public boolean isAmd64() { String a = System.getProperty("os.arch").toLowerCase(); return a.contains("amd64") || a.contains("x86_64"); }
    public String getLang() { return "java"; }
    public String getExt() { return ".java"; }
    public static CompletableFuture<Void> close(Object exchange) { return CompletableFuture.completedFuture(null); }

    public String exceptionMessage(Object e) {
        if (!(e instanceof Throwable t)) return String.valueOf(e);
        var sb = new StringBuilder();
        Throwable cur = t, deepest = t;
        for (int depth = 0; cur != null && depth < 5; depth++, cur = cur.getCause()) {
            if (depth > 0) sb.append(" → caused by: ");
            sb.append('[').append(cur.getClass().getSimpleName()).append("] ").append(cur.getMessage());
            deepest = cur;
        }
        if (deepest.getStackTrace() != null) {
            int shown = 0;
            for (StackTraceElement el : deepest.getStackTrace()) {
                if (shown >= 4) break;
                String fr = el.toString();
                if (fr.startsWith("java.base/jdk.internal") || fr.startsWith("java.base/java.util.Objects")) continue;
                sb.append(" @ ").append(fr);
                shown++;
            }
        }
        return sb.toString();
    }

    public static BaseExchange setFetchResponse(Object ex, Object response) {
        var e = (BaseExchange) ex; e.setFetchResponse(response); return e;
    }

    public static BaseExchange setFetchResponseByUrl(Object ex, Object responsesByUrl) {
        var e = (BaseExchange) ex; e.setFetchResponseByUrl(responsesByUrl); return e;
    }

    private static WsClient wsClient(Object ex, Object url) { return ((BaseExchange) ex).client(url); }

    public static Object setupWsMockTransport(Object exchange2, Object url) {
        BaseExchange.syncSleep = true;
        WsClient c = wsClient(exchange2, url);
        c.startedConnecting = c.isMock = c.isConnected = true;
        c.connected.complete(true);
        return exchange2;
    }

    public static void injectWsMessage(Object exchange2, Object url, Object message) {
        WsClient c = wsClient(exchange2, url);
        try { c.dispatchMessage(message); }
        catch (Exception e) {
            System.err.println("[STATIC_WS] handleMessage threw on injected frame: " + e);
            e.printStackTrace();
            c.reject(e);
        }
    }

    public static List<Object> getWsSentMessages(Object ex, Object url) { return wsClient(ex, url).mockSentMessages; }
    public static boolean wsClientHasPendingFutures(Object ex, Object url) { return !wsClient(ex, url).futures.isEmpty(); }
    public static void markWsTestCompleted(Object ex, Object url) { wsCompletedClients.add(wsClient(ex, url)); }
    public static boolean isWsTestCompleted(Object ex, Object url) { return wsCompletedClients.contains(wsClient(ex, url)); }

    public static void rejectPendingWsFutures(Object ex, Object url) {
        wsClient(ex, url).reject(new ExchangeError("static ws test: the injected messages did not resolve the watch future"));
    }

    public static CompletableFuture<Object> callExchangeMethodDynamicallySync(Object ex, Object methodName2, Object... args) throws Exception {
        throw new Exception("Not implemented");
    }

    private static Object coerceArg(Class<?> target, Object value) {
        if (value instanceof Number n) {
            if (target == String.class) return (n instanceof Long || n instanceof Integer) ? String.valueOf(n) : BigDecimal.valueOf(n.doubleValue()).toPlainString();
            if (target == Long.class) return n.longValue();
            if (target == Double.class) return n.doubleValue();
        }
        return value;
    }

    @SuppressWarnings("unchecked")
    public static CompletableFuture<Object> callExchangeMethodDynamically(Object exchange, Object methodName2, Object args) throws Exception {
        String methodName = (String) methodName2;
        List<Object> realArgs = args == null ? List.of() : (List<Object>) args;
        Method method = null, fallback = null;
        for (Method m : exchange.getClass().getMethods()) {
            if (!m.getName().equals(methodName) || m.isBridge()) continue;
            int n = m.getParameterCount();
            if (!(m.isVarArgs() ? realArgs.size() >= n - 1 : n >= realArgs.size())) continue;
            if (!CompletableFuture.class.isAssignableFrom(m.getReturnType())) { if (fallback == null) fallback = m; continue; }
            if (method == null || n < method.getParameterCount()) method = m;
        }
        if (method == null) method = fallback;
        if (method == null) throw new NoSuchMethodException(methodName);
        method.setAccessible(true);

        Class<?>[] pt = method.getParameterTypes();
        Object[] invokeArgs = new Object[pt.length];
        if (method.isVarArgs()) {
            int fixed = pt.length - 1;
            for (int i = 0; i < fixed; i++) invokeArgs[i] = coerceArg(pt[i], i < realArgs.size() ? realArgs.get(i) : null);
            int varCount = Math.max(0, realArgs.size() - fixed);
            Object varArr = Array.newInstance(pt[fixed].getComponentType(), varCount);
            for (int j = 0; j < varCount; j++) Array.set(varArr, j, realArgs.get(fixed + j));
            invokeArgs[fixed] = varArr;
        } else {
            for (int i = 0; i < pt.length; i++) {
                invokeArgs[i] = i >= realArgs.size() && pt[i] == Map.class
                        ? new HashMap<String, Object>()
                        : coerceArg(pt[i], i < realArgs.size() ? realArgs.get(i) : null);
            }
        }
        Object result = method.invoke(exchange, invokeArgs);
        if (result instanceof CompletableFuture<?> inner) {
            return CompletableFuture.supplyAsync(() -> ((CompletableFuture<Object>) inner).join(), isolatedJoinPool);
        }
        return CompletableFuture.completedFuture(result);
    }

    public static Object getExchangeProp(Object exchange, Object prop) { return getExchangeProp(exchange, prop, null); }

    public static Object getExchangeProp(Object exchange, Object prop, Object defaultValue) {
        if (exchange == null || !(prop instanceof String name)) return defaultValue;
        try {
            Object v = exchange.getClass().getField(name).get(exchange);
            return v != null ? v : defaultValue;
        } catch (Exception ignored) { return defaultValue; }
    }

    public static void setExchangeProp(Object exchange, Object prop, Object value) {
        if (exchange == null || !(prop instanceof String name)) return;
        try { exchange.getClass().getField(name).set(exchange, value); } catch (Exception ignored) {}
    }

    public static String getRootDir() {
        Path prefix = FileSystems.getDefault().getPath("").toAbsolutePath();
        if (prefix.endsWith("java")) return prefix + "/../";
        if (prefix.endsWith("tests")) return prefix + "/../../";
        return prefix + "/../../../../../";
    }

    public static Object ioFileRead(Object path2) {
        if (!(path2 instanceof String path)) return null;
        try { return JsonHelper.deserialize(Files.readString(Path.of(path), StandardCharsets.UTF_8)); }
        catch (Exception e) { return null; }
    }

    public static boolean ioFileExists(Object path2) {
        if (!(path2 instanceof String path)) return false;
        try { return Files.exists(Path.of(path)); } catch (Exception e) { return false; }
    }

    public static Object ioDirRead(Object path2) {
        if (!(path2 instanceof String path)) return null;
        try (Stream<Path> s = Files.list(Path.of(path))) {
            return s.filter(Files::isRegularFile).map(p -> p.getFileName().toString()).collect(Collectors.toCollection(ArrayList::new));
        } catch (Exception e) { return null; }
    }

    public static BaseExchange initExchange(Object id, Object args, Object isWs) { return initExchange(id, args, isWs != null && (boolean) isWs); }
    public static BaseExchange initExchange(Object id, Object args) { return initExchange(id, args, false); }

    public static BaseExchange initExchange(Object exchangeId, Object exchangeArgs, boolean isWs) {
        if (!(exchangeId instanceof String id)) return null;
        if ("Exchange".equals(id)) return new Exchange(exchangeArgs);
        return Exchange.dynamicallyCreateInstance(id, exchangeArgs, isWs, getCliArgValue("--prediction"));
    }

    public static CompletableFuture<Map<String, Object>> getTestFiles(Object properties, boolean ws) {
        return CompletableFuture.supplyAsync(() -> {
            List<String> keys = new ArrayList<>();
            if (properties instanceof Collection<?> c) for (Object o : c) if (o != null) keys.add(String.valueOf(o));
            keys.add("features");
            String pkg = ws ? "tests.exchange.ws" : "tests.exchange";
            Map<String, Object> classes = new HashMap<>();
            for (String key : keys) {
                if (key == null || key.isBlank()) continue;
                try { classes.put(key, Class.forName(pkg + ".Test" + capitalizeFirst(key))); }
                catch (ClassNotFoundException ignored) {}
            }
            return classes;
        });
    }

    private static String capitalizeFirst(String s) {
        return (s == null || s.isEmpty()) ? s : Character.toUpperCase(s.charAt(0)) + s.substring(1);
    }

    public static Map<String, Object> getTestFilesSync(Object properties, Object tests) { throw new RuntimeException("Not implemented"); }
    public static Object callMethodSync(Object testFiles2, Object methodName, Object exchange, Object... args) { throw new RuntimeException("Not implemented"); }

    @SuppressWarnings("unchecked")
    public static CompletableFuture<Object> callMethod(Object testFiles2, Object methodName, Object exchange, Object... args) {
        try {
            String key = String.valueOf(methodName);
            Class<?> testClass = ((Map<String, Class<?>>) testFiles2).get(key);
            if (testClass == null) return CompletableFuture.failedFuture(new IllegalArgumentException("No test class found for key: " + key));
            List<Object> callArgs = new ArrayList<>();
            callArgs.add(exchange);
            if (args != null) for (Object a : args) {
                if (a == null) continue;
                if (a instanceof List<?> list) callArgs.addAll(list); else callArgs.add(a);
            }
            String javaName = "test" + capitalizeFirst(key);
            Constructor<?> ctor = testClass.getDeclaredConstructor();
            ctor.setAccessible(true);
            Method method = findCompatibleMethod(testClass, javaName, callArgs);
            if (method == null) return CompletableFuture.failedFuture(new NoSuchMethodException("No compatible method " + javaName + "(...) found on " + testClass.getName()));
            method.setAccessible(true);
            Object result = method.invoke(ctor.newInstance(), callArgs.toArray());
            if (result instanceof CompletableFuture<?> cf) return cf.thenApply(ignored -> null);
            return CompletableFuture.completedFuture(null);
        } catch (Throwable t) { return CompletableFuture.failedFuture(t); }
    }

    private static Method findCompatibleMethod(Class<?> cls, String name, List<Object> args) {
        Method m = findCompatibleIn(cls.getMethods(), name, args);
        return m != null ? m : findCompatibleIn(cls.getDeclaredMethods(), name, args);
    }

    private static Method findCompatibleIn(Method[] methods, String name, List<Object> args) {
        for (Method m : methods) {
            Class<?>[] p = m.getParameterTypes();
            if (!m.getName().equals(name) || p.length != args.size()) continue;
            boolean ok = true;
            for (int i = 0; i < p.length && ok; i++) {
                Object a = args.get(i);
                if (a != null && !PRIMITIVES.getOrDefault(p[i], p[i]).isAssignableFrom(a.getClass())) ok = false;
            }
            if (ok) return m;
        }
        return null;
    }
}
