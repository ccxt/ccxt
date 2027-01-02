package tests.base;

import io.github.ccxt.Exchange;
import io.github.ccxt.errors.BadRequest;
import java.util.*;
import java.util.concurrent.atomic.*;
import tests.BaseTest;

public class TestLanguageSpecific extends BaseTest {
    private static Map<String, Object> map(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) m.put((String) kv[i], kv[i + 1]);
        return m;
    }

    public void testLanguageSpecific() {
        testSafeMethodsCorrectness();
        testSafeMethodsConcurrentReadDuringWrite();
        testSafeMethodsPerformance();
        testOptionTypes();
    }

    private void testOptionTypes() {
        Exchange ex = new Exchange(map("id", "sampleexchange", "options", map("fetchX",
                map("wrongBool", "yes", "wrongString", 5, "wrongInteger", "5", "fractionInteger", 1.5, "integralDouble", 2.0))));
        assertOptionThrows(() -> ex.handleOptionBoolAndParams(new HashMap<>(), "fetchX", "wrongBool", false), "fetchX() option wrongBool must be a boolean");
        assertOptionThrows(() -> ex.handleOptionStringAndParams(new HashMap<>(), "fetchX", "wrongString", "x"), "fetchX() option wrongString must be a string");
        assertOptionThrows(() -> ex.handleOptionIntegerAndParams(new HashMap<>(), "fetchX", "wrongInteger", 1L), "fetchX() option wrongInteger must be an integer");
        assertOptionThrows(() -> ex.handleOptionIntegerAndParams(new HashMap<>(), "fetchX", "fractionInteger", 1L), "fetchX() option fractionInteger must be an integer");
        Assert(Long.valueOf(2L).equals(((List<?>) ex.handleOptionIntegerAndParams(new HashMap<>(), "fetchX", "integralDouble", 1L)).get(0)), "integral double option reads as Long");
        assertOptionThrows(() -> ex.handleMarginModeAndParams("fetchX", map("marginMode", false), null), "fetchX() option marginMode must be a string");
    }

    private void assertOptionThrows(Runnable call, String message) {
        try { call.run(); }
        catch (BadRequest e) { Assert(e.getMessage().contains(message), "unexpected BadRequest: " + message); return; }
        Assert(false, "expected a BadRequest: " + message);
    }

    private void testSafeMethodsCorrectness() {
        Exchange ex = new Exchange(map("id", "unit"));
        Map<String, Object> strMap = map("a", 1, "b", "two", "empty", "", "nullVal", null);
        Assert(Objects.equals(ex.safeValue(strMap, "a"), 1));
        Assert(Objects.equals(ex.safeValue(strMap, "b"), "two"));
        for (String miss : List.of("empty", "nullVal", "missing")) Assert(Objects.equals(ex.safeValue(strMap, miss, "fallback"), "fallback"));
        Assert(Objects.equals(ex.safeValueN(strMap, new ArrayList<>(List.of("missing", "empty", "b"))), "two"));

        Map<Object, Object> intKeyed = new HashMap<>(Map.of(1, "one", 2, "two"));
        Assert(Objects.equals(ex.safeValue(intKeyed, "1"), "one"));
        Assert(Objects.equals(ex.safeValue(intKeyed, 1), "one"));
        Assert(Objects.equals(ex.safeValue(intKeyed, "missing", "x"), "x"));

        Map<String, Object> linked = map("a", "first", "b", "second");
        Assert(Objects.equals(ex.safeValue(linked, "b"), "second"));
        Assert(Objects.equals(ex.safeValue(linked, "missing", "x"), "x"));

        List<Object> list = new ArrayList<>(List.of("zero", "one", "two"));
        Assert(Objects.equals(ex.safeValue(list, 0), "zero"));
        Assert(Objects.equals(ex.safeValue(list, 99, "fallback"), "fallback"));
        Assert(Objects.equals(ex.safeValue(null, "anything", "fallback"), "fallback"));
    }

    private void testSafeMethodsConcurrentReadDuringWrite() {
        Exchange ex = new Exchange(map("id", "unit"));
        Map<String, Object> shared = new HashMap<>();
        for (int i = 0; i < 64; i++) shared.put("k" + i, "v" + i);
        AtomicBoolean stop = new AtomicBoolean(), sawCme = new AtomicBoolean();
        AtomicLong reads = new AtomicLong(), writes = new AtomicLong();

        Thread writer = new Thread(() -> {
            for (int n = 0; !stop.get(); n++) {
                String k = "k" + (n & 127);
                if ((n & 1) == 0) shared.put(k, "v" + n); else shared.remove(k);
                writes.incrementAndGet();
            }
        });
        Thread[] readers = new Thread[4];
        for (int r = 0; r < readers.length; r++) readers[r] = new Thread(() -> {
            while (!stop.get()) {
                try {
                    ex.safeValue(shared, "k5");
                    ex.safeValueN(shared, new ArrayList<>(List.of("missing", "k7", "k13")));
                    ex.safeString(shared, "k20");
                    reads.incrementAndGet();
                } catch (ConcurrentModificationException cme) { sawCme.set(true); }
                catch (RuntimeException re) {
                    if (re.getCause() instanceof ConcurrentModificationException) sawCme.set(true);
                    else throw re;
                }
            }
        });
        writer.start();
        for (Thread r : readers) r.start();
        try { Thread.sleep(800); } catch (InterruptedException ignored) {}
        stop.set(true);
        try { writer.join(2000); for (Thread r : readers) r.join(2000); } catch (InterruptedException ignored) {}

        Assert(reads.get() > 1000, "expected many reads under contention, got " + reads.get());
        Assert(writes.get() > 1000, "expected many writes under contention, got " + writes.get());
        Assert(!sawCme.get(), "safeValue threw CME (reads=" + reads.get() + ", writes=" + writes.get() + ")");
    }

    private void testSafeMethodsPerformance() {
        Exchange ex = new Exchange(map("id", "unit"));
        Map<String, Object> dict = new HashMap<>();
        for (int i = 0; i < 20; i++) dict.put("k" + i, i & 1);
        dict.putAll(Map.of("price", "29543.21", "amount", "0.0125", "side", "buy"));
        List<Object> keys = new ArrayList<>(List.of("missing1", "missing2", "price"));
        List<Object> missKeys = new ArrayList<>(List.of("nope1", "nope2", "nope3"));
        int warmup = 50_000, iters = 500_000;
        for (int i = 0; i < warmup; i++) {
            ex.safeValue(dict, "side"); ex.safeString(dict, "price"); ex.safeValueN(dict, keys);
            ex.safeValue(dict, "totally_missing"); ex.safeValueN(dict, missKeys);
        }
        long t0 = System.nanoTime();
        for (int i = 0; i < iters; i++) { ex.safeValue(dict, "side"); ex.safeString(dict, "price"); ex.safeValueN(dict, keys); }
        long hitNs = System.nanoTime() - t0;
        long t1 = System.nanoTime();
        for (int i = 0; i < iters; i++) { ex.safeValue(dict, "totally_missing"); ex.safeValueN(dict, missKeys); ex.safeString(dict, "also_missing"); }
        long missNs = System.nanoTime() - t1;
        double nsPerOp = (double) hitNs / (iters * 3), nsPerMiss = (double) missNs / (iters * 3);
        System.out.printf("[perf] SafeMethods miss-only: %.0f ns/op (%d calls in %d ms)%n", nsPerMiss, iters * 3, missNs / 1_000_000);
        System.out.printf("[perf] SafeMethods: %.0f ns/op, %d ops/s (%d calls in %d ms)%n", nsPerOp, (long) (1e9 / nsPerOp), iters * 3, hitNs / 1_000_000);
        Assert(nsPerOp < 1500, "SafeValueN slower than budget: " + nsPerOp + " ns/op");
    }
}
