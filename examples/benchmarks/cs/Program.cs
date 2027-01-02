// CCXT cross-language benchmark — C# (.NET)
//
// Mirrors examples/benchmarks/bench.mjs: same workload, same metrics, same ##RESULT##
// output, for the rest, ws and load modes. Every mode has a warm-up that is not part of the
// measurement, see ../README.md.
//
// Run:  dotnet run -c Release --project examples/benchmarks/cs load
//
// Config via env: see ../README.md. BENCH_REST_URL, BENCH_WS_URL and BENCH_WS_T0 point at
// the offline server (see ../offline).

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using ccxt;

namespace ccxtbench
{
    static class Bench
    {
        static long StatusKb(string field)
        {
            foreach (var line in File.ReadLines("/proc/self/status"))
                if (line.StartsWith(field + ":", StringComparison.Ordinal))
                    return long.Parse(line.Split(new[] { ' ', '\t' }, StringSplitOptions.RemoveEmptyEntries)[1]);
            return 0;
        }
        static long PeakRssKb() => StatusKb("VmHWM");
        static long CurrentRssKb() => StatusKb("VmRSS");

        static string BuildRawBook(int levels)
        {
            bool str = Environment.GetEnvironmentVariable("BENCH_STRING_PRICES") == "1";
            var sb = new StringBuilder();
            sb.Append("{\"bids\":[");
            for (int i = 0; i < levels; i++)
            {
                if (i > 0) sb.Append(',');
                if (str) sb.Append("[\"").Append((112345.67 - i * 0.01).ToString("F2", CultureInfo.InvariantCulture)).Append("\",\"").Append((0.5 + i * 0.001).ToString("F8", CultureInfo.InvariantCulture)).Append("\"]");
                else sb.Append('[').Append(1000000 - i).Append(',').Append(500 + i).Append(']');
            }
            sb.Append("],\"asks\":[");
            for (int i = 0; i < levels; i++)
            {
                if (i > 0) sb.Append(',');
                if (str) sb.Append("[\"").Append((112345.68 + i * 0.01).ToString("F2", CultureInfo.InvariantCulture)).Append("\",\"").Append((0.5 + i * 0.001).ToString("F8", CultureInfo.InvariantCulture)).Append("\"]");
                else sb.Append('[').Append(1000000 + i).Append(',').Append(500 + i).Append(']');
            }
            sb.Append("],\"timestamp\":1700000000000}");
            return sb.ToString();
        }

        // coinbase's real shape: {"pricebook":{"bids":[{"price":"..","size":".."}],...}}
        static string BuildDictBook(int levels)
        {
            var sb = new StringBuilder();
            sb.Append("{\"bids\":[");
            for (int i = 0; i < levels; i++)
            {
                if (i > 0) sb.Append(',');
                sb.Append("{\"price\":\"").Append((112345.67 - i * 0.01).ToString("F2", CultureInfo.InvariantCulture))
                  .Append("\",\"size\":\"").Append((0.5 + i * 0.001).ToString("F8", CultureInfo.InvariantCulture)).Append("\"}");
            }
            sb.Append("],\"asks\":[");
            for (int i = 0; i < levels; i++)
            {
                if (i > 0) sb.Append(',');
                sb.Append("{\"price\":\"").Append((112345.68 + i * 0.01).ToString("F2", CultureInfo.InvariantCulture))
                  .Append("\",\"size\":\"").Append((0.5 + i * 0.001).ToString("F8", CultureInfo.InvariantCulture)).Append("\"}");
            }
            sb.Append("]}");
            return sb.ToString();
        }

        static int EnvInt(string k, int d) => int.TryParse(Environment.GetEnvironmentVariable(k), out var v) ? v : d;
        static double NowMs() => (double)Stopwatch.GetTimestamp() / Stopwatch.Frequency * 1000.0;
        static string N(double v) => v.ToString(CultureInfo.InvariantCulture);


        static string Samples(List<double> xs)
        {
            var parts = new List<string>(xs.Count);
            foreach (var x in xs) parts.Add(Math.Round(x, 2).ToString(CultureInfo.InvariantCulture));
            return "[" + string.Join(",", parts) + "]";
        }

        static string Stats(List<double> xs)
        {
            var v = new List<double>(xs); v.Sort();
            int n = v.Count;
            if (n == 0) { v.Add(0); n = 1; }
            double sum = 0;
            foreach (var x in v) sum += x;
            string R(double x) => N(Math.Round(x, 2));
            string Q(double p) => R(v[Math.Min(n - 1, (int)(p * n))]);
            return "{\"min\":" + R(v[0]) + ",\"p50\":" + Q(0.5) + ",\"p90\":" + Q(0.9) + ",\"p95\":" + Q(0.95)
                 + ",\"p99\":" + Q(0.99) + ",\"max\":" + R(v[n - 1]) + ",\"avg\":" + R(sum / n) + "}";
        }

        static string Median(List<double> xs)
        {
            var v = new List<double>(xs); v.Sort();
            return N(v.Count == 0 ? 0 : Math.Round(v[v.Count / 2], 2));
        }

        static (double user, double system) CpuSecs()
        {
            var proc = Process.GetCurrentProcess();
            return (proc.UserProcessorTime.TotalSeconds, proc.PrivilegedProcessorTime.TotalSeconds);
        }

        static string Text(string v) => "\"" + v + "\"";

        static void Emit(params (string, string)[][] groups)
        {
            var parts = new List<string>
            {
                "\"language\":\"C#\"",
                "\"runtime\":\".NET " + Environment.Version + "\"",
                "\"ccxt\":\"" + Exchange.ccxtVersion + "\"",
            };
            foreach (var fields in groups)
                foreach (var (key, value) in fields) parts.Add("\"" + key + "\":" + value);
            Console.WriteLine("##RESULT## {" + string.Join(",", parts) + "}");
        }

        // set when the offline server is used: the exchange time of its ws snapshot, l2
        // update number k is stamped WsT0 + k ms
        static readonly long WsT0 = long.TryParse(Environment.GetEnvironmentVariable("BENCH_WS_T0"), out var t0) ? t0 : 0;

        // the library's rate limiter is off, only the control run of the `throttle` check sets this
        static readonly bool RateLimit = Environment.GetEnvironmentVariable("BENCH_RATE_LIMIT") == "1";

        // The C# library does not read enableRateLimit from the constructor config, so this
        // has to be the property.
        static T WithoutRateLimit<T>(T ex) where T : Exchange
        {
            ex.enableRateLimit = RateLimit;
            return ex;
        }

        // Follows a warm-up of n items. The CPU per item in its first and in its last tenth
        // shows whether the runtime had settled before the measurement started.
        class Warmup
        {
            readonly int n, tenth;
            readonly double start = NowMs(), cpuStart = CpuSecs().user;
            double cpuLast, first = -1;
            long lastFrom = 0;
            public Warmup(int n) { this.n = n; tenth = Math.Max(1, n / 10); cpuLast = cpuStart; }
            public void Done(long items)
            {
                if (first < 0 && items >= tenth) first = (CpuSecs().user - cpuStart) / items;
                if (lastFrom == 0 && items >= n - tenth && items < n) { lastFrom = items; cpuLast = CpuSecs().user; }
            }
            public string Result()
            {
                double last = n > 0 ? (CpuSecs().user - cpuLast) / (n - lastFrom) : 0;
                return "{\"count\":" + n + ",\"ms\":" + N(Math.Round(NowMs() - start, 1)) + ",\"cpuFirstMs\":" + N(Math.Round(Math.Max(first, 0) * 1000, 3))
                     + ",\"cpuLastMs\":" + N(Math.Round(last * 1000, 3)) + "}";
            }
        }

        static string Bool(bool v) => v ? "true" : "false";

        static Dictionary<string, object> Config(int connection = 0)
        {
            var config = new Dictionary<string, object>();
            var url = Environment.GetEnvironmentVariable("BENCH_REST_URL");
            if (!string.IsNullOrEmpty(url))
                config["urls"] = new Dictionary<string, object>
                {
                    { "api", new Dictionary<string, object> { { "rest", url }, { "ws", Environment.GetEnvironmentVariable("BENCH_WS_URL") + "&n=" + connection } } },
                };
            return config;
        }

        // what the caller ended up with, only comparable when every language gets the same
        // data; the digest is FNV-1a over every level of the book, see ../offline/data.mjs
        static (string, string)[] BookFields(System.Collections.IEnumerable bids, System.Collections.IEnumerable asks)
        {
            if (WsT0 == 0) return Array.Empty<(string, string)>();
            uint h = 0x811c9dc5;
            int levels = 0;
            foreach (var (name, side) in new[] { ("b", bids), ("a", asks) })
            {
                foreach (System.Collections.IEnumerable level in side)
                {
                    var pair = new List<double>();
                    foreach (var x in level) pair.Add(Convert.ToDouble(x, CultureInfo.InvariantCulture));
                    var text = name + (long)Math.Round(pair[0] * 100) + "," + (long)Math.Round(pair[1] * 1e8) + ";";
                    foreach (var c in text) h = unchecked((h ^ c) * 0x01000193);
                    levels++;
                }
            }
            return new[] { ("bookLevels", N(levels)), ("bookDigest", Text(h.ToString("x8"))) };
        }

        static async Task BenchRest(string symbol)
        {
            int iters = EnvInt("BENCH_REST_ITERS", 60);
            int sleepMs = EnvInt("BENCH_SLEEP_MS", 250);
            var ex = WithoutRateLimit(new coinbase(Config()));
            double w0 = NowMs();
            await ex.LoadMarkets();
            double loadMarketsMs = NowMs() - w0;
            double c0 = NowMs();
            await ex.FetchOrderBook(symbol);
            double coldCallMs = NowMs() - c0;
            // the warm-up calls follow each other without a pause, except on a real exchange;
            // offline the first FetchTime takes the network delay away, the second brings it back
            await ex.FetchTime();
            int warmupCalls = EnvInt("BENCH_REST_WARMUP", 2000);
            var warmup = new Warmup(warmupCalls);
            for (int w = 1; w <= warmupCalls; w++)
            {
                await ex.FetchOrderBook(symbol);
                if (WsT0 == 0) await Task.Delay(sleepMs);
                warmup.Done(w);
            }
            var warmupResult = warmup.Result();
            await ex.FetchTime();

            var latency = new List<double>();
            long bytes = 0;
            OrderBook book = default;
            var cpu0 = CpuSecs();
            for (int i = 0; i < iters; i++)
            {
                double t0 = NowMs();
                book = await ex.FetchOrderBook(symbol);
                latency.Add(NowMs() - t0);
                bytes += (ex.last_http_response?.ToString() ?? "").Length;
                await Task.Delay(sleepMs);
            }
            var cpu1 = CpuSecs();
            Emit(new[]
            {
                ("mode", Text("rest")),
                ("exchange", Text("coinbase")),
                ("symbol", Text(symbol)),
                ("iterations", N(iters)),
                ("enableRateLimit", Bool(ex.enableRateLimit)),
                ("warmup", warmupResult),
                ("coldCallMs", N(Math.Round(coldCallMs, 2))),
                ("loadMarketsMs", N(Math.Round(loadMarketsMs, 2))),
                ("latencyMs", Stats(latency)),
                // raw per-call samples so any percentile can be recomputed from the data
                ("latencySamplesMs", Samples(latency)),
                ("cpuUserSec", N(Math.Round(cpu1.user - cpu0.user, 3))),
                ("cpuSystemSec", N(Math.Round(cpu1.system - cpu0.system, 3))),
                ("peakRssMb", N(Math.Round(PeakRssKb() / 1024.0, 1))),
                ("bytesTotal", N(bytes)),
                ("bytesPerCall", N(bytes / iters)),
            }, BookFields(book.bids, book.asks));
        }

        // connection number i: a new exchange instance and its first book, which is the snapshot.
        // The url differs because the Rust crates share one connection per url in a process.
        static async Task<(ccxt.pro.coinbase, double)> FirstBook(string symbol, int i)
        {
            var ex = WithoutRateLimit(new ccxt.pro.coinbase(Config(i)));
            await ex.LoadMarkets();
            double t0 = NowMs();
            await ex.WatchOrderBook(symbol);
            return (ex, NowMs() - t0);
        }

        static async Task BenchWs(string symbol)
        {
            // the snapshot is a large one-time cost and measured on its own: the first one of
            // the process is the cold figure, then some to warm up, then the timed ones
            int warmupSnapshots = EnvInt("BENCH_WS_WARMUP_SNAPSHOTS", 5);
            var (ex, coldMs) = await FirstBook(symbol, 0);
            long coldPeakKb = PeakRssKb();
            var snapshots = new List<double>();
            for (int i = 1; i <= warmupSnapshots + EnvInt("BENCH_WS_SNAPSHOTS", 3); i++)
            {
                await ex.Close();
                double ms;
                (ex, ms) = await FirstBook(symbol, i);
                snapshots.Add(ms);
            }
            int steady = EnvInt("BENCH_WS_UPDATES", 200) - 1;
            int warmupUpdates = EnvInt("BENCH_WS_WARMUP_UPDATES", 2000);
            long applied = 0;       // updates the book contains
            ccxt.pro.IOrderBook book = null;
            async Task NextBook()
            {
                book = await ex.WatchOrderBook(symbol);
                // a call can return after several updates: offline the book tells how many
                applied = (WsT0 == 0) ? applied + 1 : book.timestamp.Value - WsT0;
            }
            // FetchTime tells the offline server to send the next part of the updates: the
            // warm-up ones, and then the measured ones
            var warmup = new Warmup(warmupUpdates);
            if (warmupUpdates > 0)
            {
                await ex.FetchTime();
                while (applied < warmupUpdates)
                {
                    await NextBook();
                    warmup.Done(applied);
                }
            }
            var warmupResult = warmup.Result();
            await ex.FetchTime();
            var cpu0 = CpuSecs();
            var gaps = new List<double>();
            int watchCalls = 0;
            long firstApplied = 0;          // updates the book contained when the first call brought new
            double firstAt = 0, last = 0;   // ones, and that time: the clock starts there, not with the request
            while (applied < warmupUpdates + steady)
            {
                long before = applied;
                await NextBook();
                if (applied == before) continue; // a message without changes, sent while the server was waiting
                double t = NowMs();
                watchCalls++;
                if (watchCalls == 1) { firstApplied = applied; firstAt = t; }
                else gaps.Add(t - last);
                last = t;
            }
            var cpu1 = CpuSecs();
            double rate = (applied > firstApplied) ? (applied - firstApplied) / ((last - firstAt) / 1000.0) : 0;
            double cpuUser = cpu1.user - cpu0.user;
            Emit(new[]
            {
                ("mode", Text("ws")),
                ("exchange", Text("coinbase")),
                ("symbol", Text(symbol)),
                ("updates", N(steady)),
                ("enableRateLimit", Bool(ex.enableRateLimit)),
                ("warmupSnapshots", N(warmupSnapshots)),
                ("warmup", warmupResult),
                ("coldSnapshotMs", N(Math.Round(coldMs, 2))),
                ("coldPeakRssMb", N(Math.Round(coldPeakKb / 1024.0, 1))),
                ("snapshotMs", Median(snapshots.GetRange(warmupSnapshots, snapshots.Count - warmupSnapshots))),
                ("snapshotSamplesMs", Samples(snapshots)), // the warm-up ones first
                ("gapMs", Stats(gaps)),
                ("updatesPerSec", N(Math.Round(rate, 2))),
                ("watchCalls", N(watchCalls)),
                ("cpuPerUpdateMs", N(Math.Round(cpuUser * 1000.0 / steady, 3))),
                ("cpuUserSec", N(Math.Round(cpuUser, 3))),
                ("cpuSystemSec", N(Math.Round(cpu1.system - cpu0.system, 3))),
                ("peakRssMb", N(Math.Round(PeakRssKb() / 1024.0, 1))),
            }, BookFields(book.bids, book.asks));
            Environment.Exit(0); // the open socket would keep the process alive
        }

        static void Main(string[] args)
        {
            var symbol = Environment.GetEnvironmentVariable("BENCH_SYMBOL") ?? "BTC/USD";
            var mode = args.Length > 0 ? args[0] : "load";
            if ((Environment.GetEnvironmentVariable("BENCH_EXCHANGE") ?? "coinbase") != "coinbase")
            {
                Console.Error.WriteLine("the C# harness only builds coinbase");
                Environment.Exit(1);
            }
            if (mode == "rest") { BenchRest(symbol).GetAwaiter().GetResult(); return; }
            if (mode == "ws") { BenchWs(symbol).GetAwaiter().GetResult(); return; }
            int seconds = EnvInt("BENCH_LOAD_SECONDS", 8);
            int levels = EnvInt("BENCH_LOAD_LEVELS", 1000);
            int retain = EnvInt("BENCH_LOAD_RETAIN", 2000);

            var ex = new coinbase();
            bool dictShape = Environment.GetEnvironmentVariable("BENCH_BOOK_SHAPE") == "dict";
            string raw = dictShape ? BuildDictBook(levels) : BuildRawBook(levels);
            Func<OrderBook> parseOne = dictShape
                ? (() => ex.parseOrderBook(JsonHelper.Deserialize(raw), symbol, null, "bids", "asks", "price", "size"))
                : (() => ex.parseOrderBook(JsonHelper.Deserialize(raw), symbol));
            int warmupOps = EnvInt("BENCH_LOAD_WARMUP", 2000);
            var warmup = new Warmup(warmupOps);
            for (int i = 1; i <= warmupOps; i++) { parseOne(); warmup.Done(i); }
            var warmupResult = warmup.Result();

            var cpu0 = CpuSecs();
            double t0 = NowMs(), deadline = t0 + seconds * 1000.0;
            long ops = 0, sink = 0;
            while (NowMs() < deadline)
            {
                sink += parseOne().bids.Count;
                ops++;
            }
            double wallA = NowMs() - t0;
            var cpu1 = CpuSecs();
            double cpu = (cpu1.user - cpu0.user) + (cpu1.system - cpu0.system);

            long rssBefore = CurrentRssKb();
            var kept = new List<OrderBook>();
            for (int i = 0; i < retain; i++) kept.Add(parseOne());
            long rssAfter = CurrentRssKb();
            double perBookKb = Math.Round((double)(rssAfter - rssBefore) / retain, 2);

            Emit(new[]
            {
                ("mode", "\"load\""),
                ("levels", N(levels)),
                ("seconds", N(seconds)),
                ("warmup", warmupResult),
                ("ops", N(ops)),
                ("opsPerSec", N(Math.Round(ops / (wallA / 1000.0), 1))),
                ("cpuUserSec", N(Math.Round(cpu1.user - cpu0.user, 3))),
                ("cpuSystemSec", N(Math.Round(cpu1.system - cpu0.system, 3))),
                ("cpuPerOpUs", N(Math.Round(cpu * 1e6 / ops, 2))),
                ("peakRssMb", N(Math.Round(PeakRssKb() / 1024.0, 1))),
                ("retainBooks", N(retain)),
                ("perBookKb", N(perBookKb)),
                ("keptLen", N(kept.Count + (sink < 0 ? 1 : 0))),
            });
        }
    }
}
