// CCXT cross-language benchmark — Rust
//
// Mirrors examples/benchmarks/bench.mjs: same workload, same metrics, same ##RESULT##
// output, for the rest, ws and load modes. Every mode has a warm-up that is not part of the
// measurement, see ../README.md.
//
// Run from this directory:
//
//     cargo run --release rest   |   cargo run --release ws   |   cargo run --release load
//
// Config via env: see ../README.md. BENCH_REST_URL, BENCH_WS_URL and BENCH_WS_T0 point at
// the offline server (see ../offline).

use std::time::{Duration, Instant};

use ccxt::types::OrderBook;
use ccxt::{Config, ExchangeBase, ExchangeError, ExchangeRuntime, Params, Value};
use serde_json::{json, Map, Value as Json};

fn env_str(key: &str, default: &str) -> String {
    std::env::var(key).ok().filter(|v| !v.is_empty()).unwrap_or_else(|| default.to_string())
}

fn env_int(key: &str, default: i64) -> i64 {
    env_str(key, "").parse().unwrap_or(default)
}

fn ms_since(start: Instant) -> f64 {
    start.elapsed().as_secs_f64() * 1000.0
}

fn round(v: f64, digits: i32) -> f64 {
    let p = 10f64.powi(digits);
    (v * p).round() / p
}

fn status_kb(field: &str) -> f64 {
    let status = std::fs::read_to_string("/proc/self/status").unwrap_or_default();
    let line = status.lines().find(|l| l.starts_with(field)).unwrap_or("");
    line.split_whitespace().nth(1).and_then(|v| v.parse().ok()).unwrap_or(0.0)
}

fn peak_rss_mb() -> f64 {
    round(status_kb("VmHWM:") / 1024.0, 1)
}

// (user, system) seconds of the whole process
fn cpu_secs() -> (f64, f64) {
    let usage = unsafe {
        let mut usage: libc::rusage = std::mem::zeroed();
        libc::getrusage(libc::RUSAGE_SELF, &mut usage);
        usage
    };
    let secs = |t: libc::timeval| t.tv_sec as f64 + t.tv_usec as f64 / 1e6;
    (secs(usage.ru_utime), secs(usage.ru_stime))
}

fn stats(samples: &[f64]) -> Json {
    let mut s = if samples.is_empty() { vec![0.0] } else { samples.to_vec() };
    s.sort_by(f64::total_cmp);
    let n = s.len();
    let q = |p: f64| round(s[(n - 1).min((p * n as f64) as usize)], 2);
    json!({
        "min": round(s[0], 2),
        "p50": q(0.5),
        "p90": q(0.9),
        "p95": q(0.95),
        "p99": q(0.99),
        "max": round(s[n - 1], 2),
        "avg": round(s.iter().sum::<f64>() / n as f64, 2),
    })
}

fn emit(mode: &str, fields: Json, book: Option<&OrderBook>) {
    let mut out = Map::new();
    out.insert("language".into(), json!("Rust"));
    out.insert("runtime".into(), json!(option_env!("BENCH_RUSTC").unwrap_or("rustc")));
    // the crates are path dependencies, so this is always the checkout
    out.insert("ccxt".into(), json!(option_env!("BENCH_CCXT_VERSION").unwrap_or("checkout")));
    out.insert("mode".into(), json!(mode));
    if let Json::Object(fields) = fields {
        out.extend(fields);
    }
    if let Some(book) = book.filter(|_| ws_t0().is_some()) {
        out.insert("bookLevels".into(), json!(book.bids.len() + book.asks.len()));
        out.insert("bookDigest".into(), json!(digest(book)));
    }
    println!("##RESULT## {}", Json::Object(out));
}

// set when the offline server is used: the exchange time of its ws snapshot, l2 update
// number k is stamped ws_t0 + k ms
fn ws_t0() -> Option<i64> {
    env_str("BENCH_WS_T0", "").parse().ok()
}

// FNV-1a over every level of the book, see ../offline/data.mjs. Only comparable when every
// language gets the same data.
fn digest(book: &OrderBook) -> String {
    let mut h: u32 = 0x811c9dc5;
    for (name, side) in [("b", &book.bids), ("a", &book.asks)] {
        for level in side.iter() {
            let text = format!("{}{},{};", name, (level[0] * 100.0).round() as i64, (level[1] * 1e8).round() as i64);
            for byte in text.bytes() {
                h = (h ^ byte as u32).wrapping_mul(0x01000193);
            }
        }
    }
    format!("{h:08x}")
}

// the library's rate limiter is off, only the control run of the `throttle` check sets this
fn rate_limit() -> bool {
    env_str("BENCH_RATE_LIMIT", "") == "1"
}

// Follows a warm-up of n items. The CPU per item in its first and in its last tenth shows
// whether the runtime had settled before the measurement started.
struct Warmup {
    n: i64,
    tenth: i64,
    start: Instant,
    cpu_start: f64,
    cpu_last: f64,
    first: Option<f64>,
    last_from: i64,
}

impl Warmup {
    fn new(n: i64) -> Self {
        let cpu = cpu_secs().0;
        Warmup { n, tenth: (n / 10).max(1), start: Instant::now(), cpu_start: cpu, cpu_last: cpu, first: None, last_from: 0 }
    }

    fn done(&mut self, items: i64) {
        if self.first.is_none() && items >= self.tenth {
            self.first = Some((cpu_secs().0 - self.cpu_start) / items as f64);
        }
        if self.last_from == 0 && items >= self.n - self.tenth && items < self.n {
            self.last_from = items;
            self.cpu_last = cpu_secs().0;
        }
    }

    fn result(&self) -> Json {
        let last = if self.n > 0 { (cpu_secs().0 - self.cpu_last) / (self.n - self.last_from) as f64 } else { 0.0 };
        json!({
            "count": self.n,
            "ms": round(ms_since(self.start), 1),
            "cpuFirstMs": round(self.first.unwrap_or(0.0) * 1000.0, 3),
            "cpuLastMs": round(last * 1000.0, 3),
        })
    }
}

fn config(connection: i64) -> Config {
    let mut params = Params::new();
    if let Ok(url) = std::env::var("BENCH_REST_URL") {
        let api = Params::new().with_str("rest", &url).with_str("ws", &format!("{}&n={connection}", env_str("BENCH_WS_URL", "")));
        params = params
            .with_params("urls", Params::new().with_params("api", api))
            // the crates only trust their built-in list of authorities, there is no option
            // for the CA file that the other languages use. Only for the server on this machine.
            .with_bool("validateServerSsl", !url.starts_with("https://127.0.0.1:"));
    }
    Config::from(params.into_value())
}

async fn bench_rest(symbol: &str) -> Result<(), ExchangeError> {
    let iters = env_int("BENCH_REST_ITERS", 60);
    let sleep_ms = env_int("BENCH_SLEEP_MS", 250) as u64;
    let mut ex = ccxt::Coinbase::new(config(0));
    ex.set_enable_rate_limit(rate_limit()); // C# and Java ignore the constructor option, so every language sets the property
    let w0 = Instant::now();
    ex.load_markets(false, ()).await?;
    let load_markets_ms = ms_since(w0);
    let c0 = Instant::now();
    ex.fetch_order_book(symbol, None, ()).await?;
    let cold_call_ms = ms_since(c0);
    // the warm-up calls follow each other without a pause, except on a real exchange;
    // offline the first fetch_time takes the network delay away and the second brings it back
    ex.fetch_time(()).await?;
    let mut warmup = Warmup::new(env_int("BENCH_REST_WARMUP", 2000));
    for w in 1..=warmup.n {
        ex.fetch_order_book(symbol, None, ()).await?;
        if ws_t0().is_none() {
            tokio::time::sleep(Duration::from_millis(sleep_ms)).await;
        }
        warmup.done(w);
    }
    let warmup_result = warmup.result();
    ex.fetch_time(()).await?;
    let mut latency = Vec::new();
    let mut book = OrderBook::default();
    let cpu0 = cpu_secs();
    for _ in 0..iters {
        let t0 = Instant::now();
        book = ex.fetch_order_book(symbol, None, ()).await?;
        latency.push(ms_since(t0));
        tokio::time::sleep(Duration::from_millis(sleep_ms)).await;
    }
    let cpu1 = cpu_secs();
    emit("rest", json!({
        "exchange": "coinbase",
        "symbol": symbol,
        "iterations": iters,
        "enableRateLimit": ex.enableRateLimit.as_bool(),
        "warmup": warmup_result,
        "coldCallMs": round(cold_call_ms, 2),
        "loadMarketsMs": round(load_markets_ms, 2),
        "latencyMs": stats(&latency),
        // raw per-call samples so any percentile can be recomputed from the data
        "latencySamplesMs": latency.iter().map(|x| round(*x, 2)).collect::<Vec<_>>(),
        "cpuUserSec": round(cpu1.0 - cpu0.0, 3),
        "cpuSystemSec": round(cpu1.1 - cpu0.1, 3),
        "peakRssMb": peak_rss_mb(),
    }), Some(&book));
    Ok(())
}

// connection number i: a new exchange instance and its first book, which is the snapshot.
// The url differs because the crates share one connection per url in a process.
async fn first_book(symbol: &str, i: i64) -> Result<(ccxt_pro::Coinbase, f64), ExchangeError> {
    let mut ex = ccxt_pro::Coinbase::new(config(i));
    ex.set_enable_rate_limit(rate_limit());
    ex.load_markets(false, ()).await?;
    let t0 = Instant::now();
    ex.watch_order_book(symbol, None, ()).await?;
    let ms = ms_since(t0);
    Ok((ex, ms))
}

async fn bench_ws(symbol: &str) -> Result<(), ExchangeError> {
    // the snapshot is a large one-time cost and measured on its own: the first one of the
    // process is the cold figure, then some to warm up, then the timed ones
    let warmup_snapshots = env_int("BENCH_WS_WARMUP_SNAPSHOTS", 5);
    let (mut ex, cold_ms) = first_book(symbol, 0).await?;
    let cold_peak_mb = peak_rss_mb();
    let mut snapshots = Vec::new();
    for i in 1..=warmup_snapshots + env_int("BENCH_WS_SNAPSHOTS", 3) {
        // the crates have no close (), the server ends the previous connection
        drop(ex);
        let (next, ms) = first_book(symbol, i).await?;
        ex = next;
        snapshots.push(ms);
    }
    // a call can return after several updates: offline the book tells how many it contains
    let updates_in = |book: &OrderBook, before: i64| match ws_t0() {
        None => before + 1,
        Some(start) => book.timestamp.unwrap_or(start) - start,
    };
    let steady = env_int("BENCH_WS_UPDATES", 200) - 1;
    let mut applied = 0;
    // fetch_time tells the offline server to send the next part of the updates: the warm-up
    // ones, and then the measured ones
    let mut warmup = Warmup::new(env_int("BENCH_WS_WARMUP_UPDATES", 2000));
    if warmup.n > 0 {
        ex.fetch_time(()).await?;
        while applied < warmup.n {
            applied = updates_in(&ex.watch_order_book(symbol, None, ()).await?, applied);
            warmup.done(applied);
        }
    }
    let warmup_result = warmup.result();
    ex.fetch_time(()).await?;
    let mut book = OrderBook::default();
    let cpu0 = cpu_secs();
    let t0 = Instant::now();
    let mut last = 0.0;
    let mut gaps = Vec::new();
    let mut watch_calls = 0;
    // updates the book contained when the first call brought new ones, and that time: the
    // clock starts there, not with the request
    let mut first = (0, 0.0);
    while applied < warmup.n + steady {
        let before = applied;
        book = ex.watch_order_book(symbol, None, ()).await?;
        applied = updates_in(&book, applied);
        if applied == before {
            continue; // a message without changes, sent while the server was waiting
        }
        let t = ms_since(t0);
        watch_calls += 1;
        if watch_calls == 1 {
            first = (applied, t);
        } else {
            gaps.push(t - last);
        }
        last = t;
    }
    let cpu1 = cpu_secs();
    let rate = if applied > first.0 { (applied - first.0) as f64 / ((last - first.1) / 1000.0) } else { 0.0 };
    let cpu_user = cpu1.0 - cpu0.0;
    emit("ws", json!({
        "exchange": "coinbase",
        "symbol": symbol,
        "updates": steady,
        "enableRateLimit": ex.enableRateLimit.as_bool(),
        "warmupSnapshots": warmup_snapshots,
        "warmup": warmup_result,
        "coldSnapshotMs": round(cold_ms, 2),
        "coldPeakRssMb": cold_peak_mb,
        "snapshotMs": stats(&snapshots[warmup_snapshots as usize..])["p50"],
        // the warm-up ones first
        "snapshotSamplesMs": snapshots.iter().map(|x| round(*x, 2)).collect::<Vec<_>>(),
        "gapMs": stats(&gaps),
        "updatesPerSec": round(rate, 2),
        "watchCalls": watch_calls,
        "cpuPerUpdateMs": round(cpu_user * 1000.0 / steady as f64, 3),
        "cpuUserSec": round(cpu_user, 3),
        "cpuSystemSec": round(cpu1.1 - cpu0.1, 3),
        "peakRssMb": peak_rss_mb(),
    }), Some(&book));
    Ok(())
}

// deterministic synthetic order book (integer values), matching the other languages
fn build_raw_book(levels: i64) -> String {
    let side = |sign: i64| (0..levels).map(|i| [1000000 + sign * i, 500 + i]).collect::<Vec<_>>();
    json!({ "bids": side(-1), "asks": side(1), "timestamp": 1700000000000i64 }).to_string()
}

// offline compute-bound load: parse a large order book in a tight loop (no network).
// `parse_json_value` is the only public JSON entry point. It is not the decoder that REST
// responses go through (that one is private and faster), see the README.
fn bench_load(symbol: &str) {
    let seconds = env_int("BENCH_LOAD_SECONDS", 8);
    let levels = env_int("BENCH_LOAD_LEVELS", 1000);
    let retain = env_int("BENCH_LOAD_RETAIN", 2000);
    let ex = ccxt::Coinbase::new(Config::new());
    let raw = build_raw_book(levels);
    let parse = || ex.parse_order_book(ex.parse_json_value(Value::from(raw.as_str())), Value::from(symbol), &[]);
    let mut warmup = Warmup::new(env_int("BENCH_LOAD_WARMUP", 2000));
    for i in 1..=warmup.n {
        parse();
        warmup.done(i);
    }
    let warmup_result = warmup.result();
    // Part A — CPU throughput, time-boxed
    let cpu0 = cpu_secs();
    let t0 = Instant::now();
    let mut ops = 0u64;
    let mut sink = 0;
    while t0.elapsed() < Duration::from_secs(seconds as u64) {
        sink += parse().len();
        ops += 1;
    }
    let wall = t0.elapsed().as_secs_f64();
    let cpu1 = cpu_secs();
    let cpu = (cpu1.0 - cpu0.0) + (cpu1.1 - cpu0.1);
    // Part B — memory footprint of retained structures
    let rss_before = status_kb("VmRSS:");
    let kept: Vec<_> = (0..retain).map(|_| parse()).collect();
    let rss_after = status_kb("VmRSS:");
    emit("load", json!({
        "levels": levels,
        "seconds": seconds,
        "warmup": warmup_result,
        "ops": ops,
        "opsPerSec": round(ops as f64 / wall, 1),
        "cpuUserSec": round(cpu1.0 - cpu0.0, 3),
        "cpuSystemSec": round(cpu1.1 - cpu0.1, 3),
        "cpuPerOpUs": round(cpu * 1e6 / ops as f64, 2),
        "peakRssMb": peak_rss_mb(),
        "retainBooks": retain,
        "perBookKb": round((rss_after - rss_before) / retain as f64, 2),
        "keptLen": kept.len() + usize::from(sink == 0),
    }), None);
}

fn main() {
    let mode = std::env::args().nth(1).unwrap_or_else(|| "rest".to_string());
    if env_str("BENCH_EXCHANGE", "coinbase") != "coinbase" {
        eprintln!("the Rust harness only builds coinbase");
        std::process::exit(1);
    }
    let symbol = env_str("BENCH_SYMBOL", "BTC/USD");
    if mode == "load" {
        bench_load(&symbol);
        return;
    }
    // the runtime setup that the Rust documentation recommends
    let runtime = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .thread_stack_size(64 * 1024 * 1024)
        .enable_all()
        .build()
        .expect("tokio runtime");
    let result = runtime.block_on(async {
        match mode.as_str() {
            "ws" => bench_ws(&symbol).await,
            _ => bench_rest(&symbol).await,
        }
    });
    if let Err(e) = result {
        eprintln!("{e}");
        std::process::exit(1);
    }
    std::process::exit(0);
}
