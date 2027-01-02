# CCXT cross-language benchmark

A like-for-like benchmark of CCXT's REST and WebSocket paths across languages. Same exchange,
same endpoints, same workload, same metrics — so the only variable is the language runtime and
CCXT's per-language base implementation.

Blog write-up with results and charts:
**"Is CCXT slower in your language? We benchmarked four of them."**

## What it measures

Three workloads, each after a [warm-up](#warm-up-and-rate-limiter), against a real exchange
(default: Coinbase, `BTC/USD`) or against a [local server](#offline-mode) that anyone can
reproduce:

| Mode | Method | Captures |
|---|---|---|
| `rest` | `fetchOrderBook` × N (default 60, with a pause between calls) | per-call latency, CPU per call, peak RSS, bytes per response |
| `ws` | `watchOrderBook`: first books on new connections, then N updates (default 200) | time to the first book (the snapshot), cold and warm; steady-state gap, updates/s, CPU per update, peak RSS |
| `load` | `parseJson` + `parseOrderBook` in a tight offline loop | **compute-bound** CPU throughput (ops/s), CPU per op, peak RSS, and memory per retained parsed book — no network, so it isolates the language's raw parse speed and memory |

All metrics are collected **in-process** so they are identical across languages:

- **REST latency** — wall clock around `fetchOrderBook`, the same definition in every language.
  An earlier version split that into "network" and "processing" by instrumenting `fetch()` and
  `parseJson()`; the control in [`net-baseline/`](net-baseline/) showed those spans do not cover
  the same work across six independent implementations, so no harness measures it. Raw
  per-call samples are emitted as `latencySamplesMs` so any percentile can be recomputed.
- **CPU** — `getrusage` user/system counters (or the runtime's equivalent) of the whole
  process; network wait is excluded, so this is total compute (including the HTTP/TLS stack)
  per call/update. CPU per update and per REST call count user time.
- **Peak memory** — `VmHWM` from `/proc/self/status` (OS-level peak RSS). In `ws` it includes
  the garbage of the warm-up and snapshot instances, which a garbage collector may keep for a
  long time (and Rust keeps by design, see the notes); `coldPeakRssMb` is the peak right after
  the first book of the process.
- **Bandwidth** — `exchange.last_http_response` byte length (REST only; identical across
  languages by construction; the Rust harness does not report it).
- **Percentiles** — latency is reported as p50/p90/p95/p99, plus every raw sample.

### Warm-up and rate limiter

A JIT runtime (Node, .NET, the JVM, PHP when its JIT is on) needs hundreds to thousands of
repetitions before its speed is steady: with 15 warm-up calls most of the CPU time of a C#
REST call is compilation. So every mode first repeats its own unit of work, **the same number
of times in every language**, JIT or not:

| Mode | Cold figure, reported separately | Warm-up, not measured | Measured |
|---|---|---|---|
| `rest` | `loadMarketsMs`, `coldCallMs` (first `fetchOrderBook`) | 2,000 calls back to back; the offline server takes the network delay away for them | 60 calls with a pause |
| `ws`, snapshot | `coldSnapshotMs`, `coldPeakRssMb` (first book of the process) | 5 first books, each on a new exchange instance and connection | 3 more, `snapshotMs` is their median |
| `ws`, updates | | 2,000 updates at 200 per second | 199 updates |
| `load` | | 2,000 books | 8 seconds |

Against a real exchange the runner uses 300 REST calls, with the pause, and 300 updates.

The results contain what was done: `warmup.count`, `warmup.ms`, `warmupSnapshots`, and
`warmup.cpuFirstMs` and `warmup.cpuLastMs`, the user CPU per item in the first and in the last
tenth of the warm-up. Two things to look at there: a last tenth that is still far above the
measured value means that the runtime had not settled, and Java does keep improving slowly
after 2,000 items. In `ws` compare the last tenth only between runs: at 200 updates per second
one `watchOrderBook` call can cover several updates and the time between updates is shorter,
so an update costs less there than in the measured part. `snapshotSamplesMs` lists every
first book after the cold one, the warm-up ones first.

CCXT's own **rate limiter is off** in `rest` and `ws`. It has to be switched off through the
property (`enableRateLimit`, `EnableRateLimit` in Go, `set_enable_rate_limit` in Rust): the C#
and Java libraries do not read `enableRateLimit` from the constructor config, and coinbase's
`product_book` then waits for 102 ms (3 × 34) between requests. The harnesses report the
property as `enableRateLimit`, and the runner rejects a run in which it is on. To prove that
no wait is left, the `throttle` mode sends requests back to back to a server without network
delay and fails when a call takes more than half of those 102 ms on average:

```bash
node examples/benchmarks/run.mjs --offline --modes throttle
BENCH_RATE_LIMIT=1 node examples/benchmarks/run.mjs --offline --modes throttle   # control: must fail with about 102 ms or more
```

Every script prints one machine-readable line: `##RESULT## {…json…}`.

## Files

| File | Language |
|---|---|
| `bench.mjs` | JavaScript (Node) |
| `bench.py` | Python (asyncio) |
| `bench.php` | PHP (ReactPHP async) |
| [`go/`](go/) | Go — standalone module, `replace`s the checkout in `../../../go/v4` |
| [`cs/`](cs/) | C# |
| [`java/`](java/) | Java — standalone gradle build, composite-includes `../../../java` |
| [`rust/`](rust/) | Rust — standalone crate on `../../../rust/ccxt` and `ccxt-pro`, compiles only coinbase |
| [`offline/`](offline/) | The local server: coinbase REST and level2 websocket over TLS, from deterministic data |
| `run.mjs` | Orchestrator: builds, runs every language × mode × N reps round-robin, aggregates the median, writes the results file, prints Markdown tables |
| `trace-explorer.html` | Self-contained interactive/animated span-waterfall (Jaeger-style) of one `fetchOrderBook` call per language — open it in a browser; data mirrors `results.json` |
| [`net-baseline/`](net-baseline/) | Raw HTTP control runs without CCXT |

Every language runs `rest`, `ws` and `load`. The compiled ones (Go, C#, Java, Rust) are built
for coinbase only and refuse another `BENCH_EXCHANGE`.

## Running

Each language measures what is **in the checkout**, so its library must be there and up to
date: `npm install` and `npm run tsBuild` for JavaScript, `composer install` for PHP (with the
`gmp` extension), the packages of `pyproject.toml` for Python, the transpiled sources for the others. `run.mjs`
warns when a harness reports another CCXT version than the checkout's `package.json`.
Commits that change only `ts/src` do not contain the generated code: transpile first.
This holds for `--checkout` too. A fresh worktree can borrow the dependencies of JavaScript
(`ln -s $PWD/node_modules ../ccxt-before/node_modules`), but PHP needs its own
`composer install` there: composer's autoloader belongs to one checkout, a linked `vendor/`
loads the exchanges of the other one.

```bash
# everything against the exchange, aggregated
node examples/benchmarks/run.mjs

# everything against the local server, no exchange needed
node examples/benchmarks/run.mjs --offline

# also the websocket updates as fast as each client takes them
node examples/benchmarks/run.mjs --offline --modes rest,ws,wsmax,load

# is the rate limiter really off in every language?
node examples/benchmarks/run.mjs --offline --modes throttle

# two versions: this harness, another checkout, one results file each
git worktree add ../ccxt-before <commit>
node examples/benchmarks/run.mjs --offline --checkout ../ccxt-before --out before.json
node examples/benchmarks/run.mjs --offline --out after.json

# one language, one mode, by hand
node   examples/benchmarks/bench.mjs rest
python examples/benchmarks/bench.py  ws
php    examples/benchmarks/bench.php load
go run -C examples/benchmarks/go . ws
dotnet run -c Release --project examples/benchmarks/cs load
gradle -p examples/benchmarks/java run --args=load
cargo run --release --manifest-path examples/benchmarks/rust/Cargo.toml load
```

### Runner options

| Option | Variable | Default | Meaning |
|---|---|---|---|
| `--offline` | `BENCH_OFFLINE=1` | off | use the local server for `rest` and `ws` |
| `--checkout <dir>` | `BENCH_CHECKOUT` | this checkout | the CCXT checkout to measure |
| `--out <file>` | `BENCH_OUT` | `.build/results.json` | results file; modes and languages that were not run are kept |
| `--langs <list>` | `BENCH_LANGS` | `js,python,php,go,csharp,java,rust` | also `pythonorjson` |
| `--modes <list>` | `BENCH_MODES` | `rest,ws,load` | also `wsmax` and the `throttle` check (offline only) |
| `--reps <n>` | `REPS_REST` / `REPS_WS` / `REPS_LOAD` | `3` / `2` / `3` | repetitions |
| `--slim` | `BENCH_SLIM=1` | off | C# and Java: build a copy of the checkout without the other exchanges; the full builds need several minutes and gigabytes |
| `--no-build`, `--build-only` | | off | reuse the last build / only build |
| | `BENCH_PY`, `BENCH_PHP`, `BENCH_GRADLE` | `python3`, `php`, `gradle` | commands to use |
| | `BENCH_GO`, `BENCH_CS`, `BENCH_RUST` | built by the runner | a prebuilt harness, use with `--no-build` |
| | `BENCH_TIMEOUT` | `600` | seconds before a run is killed |

Builds go to `.build/<checkout>/`, one directory per checkout (a full Java or C# build of the
library also leaves its own output in the checkout). Every result records the `commit` it
measured. The exit code is 1 when a build or a run failed.

### Workload (environment variables)

| Var | Default | Meaning |
|---|---|---|
| `BENCH_EXCHANGE` | `coinbase` | any CCXT exchange id (JavaScript, Python and PHP, not offline) |
| `BENCH_SYMBOL` | `BTC/USD` | unified symbol |
| `BENCH_REST_ITERS` / `BENCH_REST_WARMUP` | `60` / `2000` | measured / warm-up REST calls per run; the runner uses 300 warm-up calls against a real exchange |
| `BENCH_WS_SNAPSHOTS` / `BENCH_WS_WARMUP_SNAPSHOTS` | `3` / `5` | timed / warm-up first books per run, after the cold one |
| `BENCH_WS_UPDATES` | `200` | WS updates per run, the snapshot included (so 199 are measured) |
| `BENCH_WS_WARMUP_UPDATES` | `2000` | warm-up updates before them; the runner uses 300 against a real exchange |
| `BENCH_SLEEP_MS` | `250` | pause between REST calls |
| `BENCH_LOAD_SECONDS` / `BENCH_LOAD_WARMUP` | `8` / `2000` | duration of the `load` parse loop / books parsed before it |
| `BENCH_LOAD_LEVELS` | `1000` | order-book depth (bids + asks) for `load` |
| `BENCH_LOAD_RETAIN` | `2000` | parsed books held to measure memory/book |
| `BENCH_RATE_LIMIT` | *(unset)* | `1` leaves CCXT's rate limiter on: the control run of `throttle` |
| `BENCH_ORJSON` | *(unset)* | Python `load` only: override `on_json_response` with `orjson.loads` to compare a faster JSON parser (needs `pip install orjson`) |

## Offline mode

[`offline/server.mjs`](offline/server.mjs) serves the coinbase endpoints and the level2
channel that the harness uses, over TLS on 127.0.0.1. It needs Node, the repository's
`node_modules` and the `openssl` command. The clients are pointed at it with normal options
(`urls`) and trust its throwaway certificate through their runtime's CA settings; only Rust,
which has no such setting, uses `validateServerSsl: false`.

- **REST** goes through a proxy that delays the encrypted bytes, so every network round trip
  costs `BENCH_RTT_MS`. A new connection pays its TCP and TLS handshakes and a reused one does
  not: at 50 ms a call takes about 50 ms on a kept connection and 150 ms on a new one.
  Bandwidth, TCP slow start and HTTP/2 are not modelled. Answers are gzipped for clients that
  accept it. A harness asks for the server time (`fetchTime`) before and after its warm-up
  calls: in between there is no delay.
- **WebSocket** (no added delay): a snapshot, then a fixed sequence of l2 updates (40% new
  size, 30% new price level, 30% removed level, mostly near the top) at `BENCH_WS_RATE` per
  second in `ws`, or as fast as the client reads them in `wsmax`. After its last first book
  the client asks for the server time, which starts the warm-up updates, and then once more,
  which starts the measured ones. The server serves one benchmark client at a time: a new
  websocket connection ends the previous one.
- Update number *k* carries the time `BENCH_WS_T0 + k` ms, so a client knows from the
  book's `timestamp` how many updates it contains. One `watchOrderBook` call can return after
  several of them: rates and CPU are per **applied update**, `watchCalls` counts the calls.
- Every run ends with a digest of the whole book (`bookDigest`, FNV-1a over all levels). The
  runner compares it with the server's own book and rejects the run if they differ, so all
  languages did the same work.

| Var | Default | Meaning |
|---|---|---|
| `BENCH_RTT_MS` | `50` | network round trip for REST |
| `BENCH_REST_LEVELS` | `1000` | levels per side of the REST book |
| `BENCH_WS_LEVELS` | `22750` | levels per side of the WS snapshot (45,500 in total) |
| `BENCH_WS_CHANGES` | `20` | changed levels per l2 update |
| `BENCH_WS_RATE` | `20` | l2 updates per second in `ws` |
| `BENCH_WS_WARMUP_RATE` | `200` | l2 updates per second in the warm-up |
| `BENCH_WSMAX_UPDATES` | `2000` | WS updates per run in `wsmax` |

To run a single harness against it, start the server by hand; it prints the variables to set:

```bash
node examples/benchmarks/offline/server.mjs > env.sh &
sleep 2; ( . ./env.sh; node examples/benchmarks/bench.mjs ws )
kill %1; rm env.sh
```

Keep the parentheses: the variables name the server's own certificate authority, and other HTTPS
programs in the same shell would then trust only that one.

## Notes

- Absolute latencies depend on your machine and network location — read the results as
  *relative* comparisons between languages, not as production latency.
- The offline server runs on the same machine and takes some CPU, most of it in `wsmax`. Only
  the client's own CPU is counted, but leave it a free core.
- `run.mjs` leaves the committed `results.json` alone. It holds the numbers of the first post, from before this warm-up
  and offline mode. Its fields differ: `firstUpdateMs` was the cold snapshot.
- Compare only runs from the same machine and session; the results record the `cpu`. .NET, for
  one, sizes its heap by the CPU's cache: the same C# program used twice the memory after the
  virtual machine had moved to another host.
- PHP runs as the command line does by default, without opcache and JIT. The results say so
  (`opcache`, `jit`); `BENCH_PHP` can name a wrapper script that enables them.
- The Rust crates share one websocket connection per URL and have no `close ()`. That is why
  every first book has its own URL, and why their peak memory in `ws` grows with the number of
  snapshots.
- Rust `load` uses `parse_json_value`, the only public JSON function of the crates. REST
  answers and WS messages go through a private, faster decoder, so this number is a lower
  bound for the throughput of the real path.
- Typed languages compile against the checkout's API: a much older version can need its own
  harness.
