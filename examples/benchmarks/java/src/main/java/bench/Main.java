// CCXT cross-language benchmark — Java
//
// Mirrors examples/benchmarks/bench.mjs: same workload, same metrics, same ##RESULT##
// output, for the rest, ws and load modes. Every mode has a warm-up that is not part of the
// measurement, see ../README.md.
//
// Run:  gradle run --args=load   (from examples/benchmarks/java/)
//
// Config via env: see ../README.md. BENCH_REST_URL, BENCH_WS_URL and BENCH_WS_T0 point at
// the offline server (see ../offline).

package bench;

import com.sun.management.OperatingSystemMXBean;
import io.github.ccxt.BaseExchange;
import io.github.ccxt.Version;
import io.github.ccxt.exchanges.Coinbase;
import io.github.ccxt.types.OrderBook;
import java.lang.management.ManagementFactory;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

public class Main {

    static long statusKb(String field) throws Exception {
        for (String line : Files.readAllLines(Paths.get("/proc/self/status"))) {
            if (line.startsWith(field + ":")) {
                return Long.parseLong(line.trim().split("\\s+")[1]);
            }
        }
        return 0;
    }

    static String buildRawBook(int levels) {
        StringBuilder sb = new StringBuilder("{\"bids\":[");
        for (int i = 0; i < levels; i++) {
            if (i > 0) sb.append(',');
            sb.append('[').append(1000000 - i).append(',').append(500 + i).append(']');
        }
        sb.append("],\"asks\":[");
        for (int i = 0; i < levels; i++) {
            if (i > 0) sb.append(',');
            sb.append('[').append(1000000 + i).append(',').append(500 + i).append(']');
        }
        sb.append("],\"timestamp\":1700000000000}");
        return sb.toString();
    }

    static int envInt(String k, int d) {
        String v = System.getenv(k);
        return v != null ? Integer.parseInt(v) : d;
    }

    static double nowMs() {
        return System.nanoTime() / 1e6;
    }

    static double round(double v, int d) {
        double p = Math.pow(10, d);
        return Math.round(v * p) / p;
    }

    static String samples(List<Double> xs) {
        List<String> parts = new ArrayList<>(xs.size());
        for (Double x : xs) parts.add(String.format(Locale.ROOT, "%.2f", x));
        return "[" + String.join(",", parts) + "]";
    }

    static String stats(List<Double> xs) {
        List<Double> v = new ArrayList<>(xs);
        if (v.isEmpty()) v.add(0.0);
        Collections.sort(v);
        double sum = 0;
        for (double x : v) sum += x;
        return "{\"min\":" + round(v.get(0), 2) + ",\"p50\":" + pct(v, 0.5) + ",\"p90\":" + pct(v, 0.9)
             + ",\"p95\":" + pct(v, 0.95) + ",\"p99\":" + pct(v, 0.99)
             + ",\"max\":" + round(v.get(v.size() - 1), 2) + ",\"avg\":" + round(sum / v.size(), 2) + "}";
    }

    static double median(List<Double> xs) {
        List<Double> v = new ArrayList<>(xs);
        Collections.sort(v);
        return v.isEmpty() ? 0 : pct(v, 0.5);
    }

    // a watch call can return after several updates: offline the book tells how many it contains
    static long updatesIn(OrderBook book, long before) {
        return (WS_T0 == 0) ? before + 1 : book.timestamp - WS_T0;
    }

    static double pct(List<Double> sorted, double p) {
        return round(sorted.get(Math.min(sorted.size() - 1, (int) (p * sorted.size()))), 2);
    }

    // { user, system } cpu seconds. The total comes from the jvm (nanoseconds), the system
    // part from /proc/self/stat (10 ms ticks), java has no getrusage.
    static double[] cpuSecs() throws Exception {
        String stat = Files.readString(Paths.get("/proc/self/stat"));
        String[] fields = stat.substring(stat.lastIndexOf(')') + 2).split(" ");
        double system = Long.parseLong(fields[12]) / 100.0;
        OperatingSystemMXBean os = (OperatingSystemMXBean) ManagementFactory.getOperatingSystemMXBean();
        return new double[] { os.getProcessCpuTime() / 1e9 - system, system };
    }

    // key, value, key, value, ... values are json already
    static void emit(Object... fields) {
        StringBuilder r = new StringBuilder("##RESULT## {\"language\":\"Java\"");
        r.append(",\"runtime\":\"OpenJDK ").append(System.getProperty("java.version")).append('"');
        r.append(",\"ccxt\":\"").append(Version.VERSION).append('"');
        for (int i = 0; i < fields.length; i += 2) {
            r.append(",\"").append(fields[i]).append("\":").append(fields[i + 1]);
        }
        System.out.println(r.append('}'));
    }

    static String text(String v) {
        return "\"" + v + "\"";
    }

    // set when the offline server is used: the exchange time of its ws snapshot, l2 update
    // number k is stamped WS_T0 + k ms
    static final long WS_T0 = Long.parseLong(System.getenv().getOrDefault("BENCH_WS_T0", "0"));

    // the library's rate limiter is off, only the control run of the `throttle` check sets this
    static final boolean RATE_LIMIT = "1".equals(System.getenv("BENCH_RATE_LIMIT"));

    // The Java library does not read enableRateLimit from the constructor config, so this has
    // to be the property.
    static <T extends BaseExchange> T withoutRateLimit(T ex) {
        ex.enableRateLimit = RATE_LIMIT;
        return ex;
    }

    // Follows a warm-up of n items. The CPU per item in its first and in its last tenth shows
    // whether the runtime had settled before the measurement started.
    static class Warmup {
        final int n;
        final int tenth;
        final double start = nowMs();
        final double cpuStart = cpuSecs()[0];
        double cpuLast = cpuStart;
        double first = -1;
        long lastFrom = 0;

        Warmup(int n) throws Exception {
            this.n = n;
            this.tenth = Math.max(1, n / 10);
        }

        void done(long items) throws Exception {
            if (first < 0 && items >= tenth) {
                first = (cpuSecs()[0] - cpuStart) / items;
            }
            if (lastFrom == 0 && items >= n - tenth && items < n) {
                lastFrom = items;
                cpuLast = cpuSecs()[0];
            }
        }

        String result() throws Exception {
            double last = (n > 0) ? (cpuSecs()[0] - cpuLast) / (n - lastFrom) : 0;
            return "{\"count\":" + n + ",\"ms\":" + round(nowMs() - start, 1) + ",\"cpuFirstMs\":" + round(Math.max(first, 0) * 1000, 3)
                + ",\"cpuLastMs\":" + round(last * 1000, 3) + "}";
        }
    }

    static Map<String, Object> config(int connection) {
        Map<String, Object> config = new HashMap<>();
        String url = System.getenv("BENCH_REST_URL");
        if (url != null) {
            Map<String, Object> api = new HashMap<>();
            api.put("rest", url);
            api.put("ws", System.getenv("BENCH_WS_URL") + "&n=" + connection);
            Map<String, Object> urls = new HashMap<>();
            urls.put("api", api);
            config.put("urls", urls);
        }
        return config;
    }

    // what the caller ended up with, only comparable when every language gets the same data;
    // FNV-1a over every level of the book, see ../offline/data.mjs
    static String digest(OrderBook book) {
        if (WS_T0 == 0) return "null";
        int h = 0x811c9dc5;
        for (int s = 0; s < 2; s++) {
            for (List<Double> level : (s == 0) ? book.bids : book.asks) {
                String row = ((s == 0) ? "b" : "a") + Math.round(level.get(0) * 100) + "," + Math.round(level.get(1) * 1e8) + ";";
                for (int i = 0; i < row.length(); i++) h = (h ^ row.charAt(i)) * 0x01000193;
            }
        }
        return text(String.format(Locale.ROOT, "%08x", h));
    }

    static void benchRest(String symbol) throws Exception {
        int iters = envInt("BENCH_REST_ITERS", 60);
        int sleepMs = envInt("BENCH_SLEEP_MS", 250);
        Coinbase ex = withoutRateLimit(new Coinbase(config(0)));
        double w0 = nowMs();
        ex.loadMarkets(false);
        double loadMarketsMs = nowMs() - w0;
        double c0 = nowMs();
        ex.fetchOrderBook(symbol, null, null).get();
        double coldCallMs = nowMs() - c0;
        // the warm-up calls follow each other without a pause, except on a real exchange;
        // offline the first fetchTime takes the network delay away and the second brings it back
        ex.fetchTime(null).get();
        int warmupCalls = envInt("BENCH_REST_WARMUP", 2000);
        Warmup warmup = new Warmup(warmupCalls);
        for (int w = 1; w <= warmupCalls; w++) {
            ex.fetchOrderBook(symbol, null, null).get();
            if (WS_T0 == 0) Thread.sleep(sleepMs);
            warmup.done(w);
        }
        String warmupResult = warmup.result();
        ex.fetchTime(null).get();

        List<Double> latency = new ArrayList<>();
        long bytes = 0;
        OrderBook book = null;
        double[] cpu0 = cpuSecs();
        for (int i = 0; i < iters; i++) {
            double t0 = nowMs();
            book = ex.fetchOrderBook(symbol, null, null).get();
            latency.add(nowMs() - t0);
            bytes += String.valueOf(ex.last_http_response).length();
            Thread.sleep(sleepMs);
        }
        double[] cpu1 = cpuSecs();
        emit("mode", text("rest"), "exchange", text("coinbase"), "symbol", text(symbol),
            "iterations", iters,
            "enableRateLimit", ex.enableRateLimit,
            "warmup", warmupResult,
            "coldCallMs", round(coldCallMs, 2),
            "loadMarketsMs", round(loadMarketsMs, 2),
            "latencyMs", stats(latency),
            // raw per-call samples so any percentile can be recomputed from the data
            "latencySamplesMs", samples(latency),
            "cpuUserSec", round(cpu1[0] - cpu0[0], 3),
            "cpuSystemSec", round(cpu1[1] - cpu0[1], 3),
            "peakRssMb", round(statusKb("VmHWM") / 1024.0, 1),
            "bytesTotal", bytes,
            "bytesPerCall", bytes / iters,
            "bookLevels", book.bids.size() + book.asks.size(),
            "bookDigest", digest(book));
    }

    static io.github.ccxt.exchanges.pro.Coinbase wsExchange;

    // connection number i: a new exchange instance and its first book, which is the snapshot.
    // The url differs because the Rust crates share one connection per url in a process.
    static double firstBook(String symbol, int i) throws Exception {
        wsExchange = withoutRateLimit(new io.github.ccxt.exchanges.pro.Coinbase(config(i)));
        wsExchange.loadMarkets(false);
        double t0 = nowMs();
        wsExchange.watchOrderBook(symbol, null, null).get();
        return nowMs() - t0;
    }

    static void benchWs(String symbol) throws Exception {
        // the snapshot is a large one-time cost and measured on its own: the first one of the
        // process is the cold figure, then some to warm up, then the timed ones
        int warmupSnapshots = envInt("BENCH_WS_WARMUP_SNAPSHOTS", 5);
        double coldMs = firstBook(symbol, 0);
        long coldPeakKb = statusKb("VmHWM");
        List<Double> snapshots = new ArrayList<>();
        for (int i = 1; i <= warmupSnapshots + envInt("BENCH_WS_SNAPSHOTS", 3); i++) {
            wsExchange.close().get();
            snapshots.add(firstBook(symbol, i));
        }
        io.github.ccxt.exchanges.pro.Coinbase ex = wsExchange;
        int steady = envInt("BENCH_WS_UPDATES", 200) - 1;
        int warmupUpdates = envInt("BENCH_WS_WARMUP_UPDATES", 2000);
        long applied = 0;       // updates the book contains
        // fetchTime tells the offline server to send the next part of the updates: the warm-up
        // ones, and then the measured ones
        Warmup warmup = new Warmup(warmupUpdates);
        if (warmupUpdates > 0) {
            ex.fetchTime(null).get();
            while (applied < warmupUpdates) {
                applied = updatesIn(ex.watchOrderBook(symbol, null, null).get(), applied);
                warmup.done(applied);
            }
        }
        String warmupResult = warmup.result();
        ex.fetchTime(null).get();
        double[] cpu0 = cpuSecs();
        List<Double> gaps = new ArrayList<>();
        int watchCalls = 0;
        long firstApplied = 0;          // updates the book contained when the first call brought new
        double firstAt = 0, last = 0;   // ones, and that time: the clock starts there, not with the request
        OrderBook book = null;
        while (applied < warmupUpdates + steady) {
            long before = applied;
            book = ex.watchOrderBook(symbol, null, null).get();
            applied = updatesIn(book, applied);
            if (applied == before) continue; // a message without changes, sent while the server was waiting
            double t = nowMs();
            watchCalls++;
            if (watchCalls == 1) {
                firstApplied = applied;
                firstAt = t;
            } else {
                gaps.add(t - last);
            }
            last = t;
        }
        double[] cpu1 = cpuSecs();
        double rate = (applied > firstApplied) ? (applied - firstApplied) / ((last - firstAt) / 1000.0) : 0;
        double cpuUser = cpu1[0] - cpu0[0];
        emit("mode", text("ws"), "exchange", text("coinbase"), "symbol", text(symbol),
            "updates", steady,
            "enableRateLimit", ex.enableRateLimit,
            "warmupSnapshots", warmupSnapshots,
            "warmup", warmupResult,
            "coldSnapshotMs", round(coldMs, 2),
            "coldPeakRssMb", round(coldPeakKb / 1024.0, 1),
            "snapshotMs", median(snapshots.subList(warmupSnapshots, snapshots.size())),
            "snapshotSamplesMs", samples(snapshots), // the warm-up ones first
            "gapMs", stats(gaps),
            "updatesPerSec", round(rate, 2),
            "watchCalls", watchCalls,
            "cpuPerUpdateMs", round(cpuUser * 1000.0 / steady, 3),
            "cpuUserSec", round(cpuUser, 3),
            "cpuSystemSec", round(cpu1[1] - cpu0[1], 3),
            "peakRssMb", round(statusKb("VmHWM") / 1024.0, 1),
            "bookLevels", book.bids.size() + book.asks.size(),
            "bookDigest", digest(book));
        System.exit(0); // the open socket would keep the process alive
    }

    static void benchLoad(String symbol) throws Exception {
        int seconds = envInt("BENCH_LOAD_SECONDS", 8);
        int levels = envInt("BENCH_LOAD_LEVELS", 1000);
        int retain = envInt("BENCH_LOAD_RETAIN", 2000);
        Coinbase ex = new Coinbase();
        String raw = buildRawBook(levels);
        int warmupOps = envInt("BENCH_LOAD_WARMUP", 2000);
        Warmup warmup = new Warmup(warmupOps);
        for (int i = 1; i <= warmupOps; i++) {
            parse(ex, raw, symbol);
            warmup.done(i);
        }
        String warmupResult = warmup.result();

        double[] cpu0 = cpuSecs();
        double t0 = nowMs(), deadline = t0 + seconds * 1000.0;
        long ops = 0, sink = 0;
        while (nowMs() < deadline) {
            sink += parse(ex, raw, symbol).bids.size();
            ops++;
        }
        double wallA = nowMs() - t0;
        double[] cpu1 = cpuSecs();
        double cpu = (cpu1[0] - cpu0[0]) + (cpu1[1] - cpu0[1]);

        long rssBefore = statusKb("VmRSS");
        List<OrderBook> kept = new ArrayList<>();
        for (int i = 0; i < retain; i++) kept.add(parse(ex, raw, symbol));
        long rssAfter = statusKb("VmRSS");
        emit("mode", text("load"),
            "levels", levels,
            "seconds", seconds,
            "warmup", warmupResult,
            "ops", ops,
            "opsPerSec", round(ops / (wallA / 1000.0), 1),
            "cpuUserSec", round(cpu1[0] - cpu0[0], 3),
            "cpuSystemSec", round(cpu1[1] - cpu0[1], 3),
            "cpuPerOpUs", round(cpu * 1e6 / ops, 2),
            "peakRssMb", round(statusKb("VmHWM") / 1024.0, 1),
            "retainBooks", retain,
            "perBookKb", round((double) (rssAfter - rssBefore) / retain, 2),
            "keptLen", kept.size() + (sink < 0 ? 1 : 0));
    }

    static OrderBook parse(Coinbase ex, String raw, String symbol) {
        return ex.parseOrderBook(ex.parseJson(raw), symbol, null, null, null, null, null, null);
    }

    public static void main(String[] args) throws Exception {
        if (!System.getenv().getOrDefault("BENCH_EXCHANGE", "coinbase").equals("coinbase")) {
            System.err.println("the Java harness only builds coinbase");
            System.exit(1);
        }
        String symbol = System.getenv().getOrDefault("BENCH_SYMBOL", "BTC/USD");
        String mode = args.length > 0 ? args[0] : "load";
        try {
            if (mode.equals("rest")) {
                benchRest(symbol);
            } else if (mode.equals("ws")) {
                benchWs(symbol);
            } else {
                benchLoad(symbol);
            }
        } catch (Throwable e) {
            // the threads of an open websocket would keep the process alive
            e.printStackTrace();
            System.exit(1);
        }
        System.exit(0);
    }
}
