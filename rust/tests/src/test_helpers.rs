// Hand-written test-harness helpers used by the transpiled
// `tests.rs` (`TestMainClass`). Mirrors `go/tests/base/helpers.go`
// and `go/tests/base/utils.go` — the per-language test scaffolding
// that the transpiled `ts/src/test/tests.ts` imports as free
// functions (`getCliArgValue`, `ioFileRead`, `initExchange`, …).
//
// Names are kept camelCase to match what the transpiled code calls
// directly (the AST transpiler does not snake-case imported free
// function references).

#![allow(non_snake_case, dead_code, unused)]

use ccxt::Value;
use indexmap::IndexMap as HashMap;

pub const LANG: &str = "RUST";
pub const EXT:  &str = "rs";

// ── CLI args ────────────────────────────────────────────────────────────────

/// True iff the string flag `arg` is present in the process argv.
pub fn getCliArgValue(arg: Value) -> Value {
    let target = match &arg {
        Value::Str(s) => s.clone(),
        other => ccxt::runtime::stringify_param(other).into(),
    };
    Value::Bool(std::env::args().any(|a| a == target))
}

/// The Nth non-flag positional CLI argument (0-based), or Null.
pub fn getCliPositionalArg(index: Value) -> Value {
    let idx = match &index { Value::Int(n) => *n as usize, _ => 0 };
    let positionals: Vec<String> = std::env::args()
        .skip(1)
        .filter(|a| !a.starts_with("--"))
        .collect();
    match positionals.get(idx) {
        Some(s) => Value::Str(s.clone().into()),
        None => Value::Null,
    }
}

// ── environment / platform ──────────────────────────────────────────────────

pub fn isSync()    -> Value { Value::Bool(false) }
pub fn getLang()   -> Value { Value::Str(LANG.to_string().into()) }
pub fn getExt()    -> Value { Value::Str(EXT.to_string().into()) }
pub fn isWindows() -> Value { Value::Bool(cfg!(target_os = "windows")) }
pub fn isLinux()   -> Value { Value::Bool(cfg!(target_os = "linux")) }
pub fn isAmd64()   -> Value { Value::Bool(cfg!(target_arch = "x86_64")) }

/// Repo root with a trailing slash (mirrors Go's `GetRootDir`).
pub fn getRootDir() -> Value {
    Value::Str(getRootDir_str().into())
}

/// Plain-string variant used by hand-written helpers that don't need
/// the `Value` wrapper.
pub fn getRootDir_str() -> String {
    let here = env!("CARGO_MANIFEST_DIR");
    let root = std::path::Path::new(here).join("..").join("..");
    let s = root.to_string_lossy().to_string();
    format!("{}/", s.trim_end_matches('/'))
}

pub fn getEnvVars() -> Value {
    let mut m = HashMap::new();
    for (k, v) in std::env::vars() {
        m.insert(k, Value::Str(v.into()));
    }
    Value::Map(m)
}

pub fn convertAscii(input: Value) -> Value { input }

// ── logging ─────────────────────────────────────────────────────────────────

/// `dump(...)` — space-joined print, like `console.log`.
pub fn dump(args: &[Value]) {
    let parts: Vec<String> = args.iter().map(|v| match v {
        Value::Str(s) => s.to_string(),
        other => ccxt::runtime::stringify_param(other),
    }).collect();
    println!("{}", parts.join(" "));
}

// ── JSON ────────────────────────────────────────────────────────────────────

pub fn jsonParse(s: Value) -> Value {
    match &s {
        Value::Str(raw) => serde_json::from_str::<serde_json::Value>(raw).map(Value::from).unwrap_or(Value::Null),
        _ => Value::Null,
    }
}
pub fn jsonStringify(v: Value) -> Value { ccxt::runtime::json_stringify(&v) }

// ── file IO ─────────────────────────────────────────────────────────────────

pub fn ioFileExists(path: Value) -> Value {
    match &path {
        Value::Str(p) => Value::Bool(std::path::Path::new(p.as_ref()).exists()),
        _ => Value::Bool(false),
    }
}

/// Reads a file and JSON-parses its contents.
pub fn ioFileRead(path: Value, _optional_args: &[Value]) -> Value {
    let p = match &path { Value::Str(p) => p.clone(), _ => return Value::Null };
    match std::fs::read_to_string(&*p) {
        Ok(content) => serde_json::from_str::<serde_json::Value>(&content).map(Value::from).unwrap_or(Value::Null),
        Err(_) => Value::Null,
    }
}

/// Lists the entries of a directory.
pub fn ioDirRead(path: Value) -> Value {
    let p = match &path { Value::Str(p) => p.clone(), _ => return Value::Null };
    match std::fs::read_dir(&*p) {
        Ok(rd) => Value::Array(
            rd.filter_map(|e| e.ok())
              .filter_map(|e| e.file_name().into_string().ok())
              .map(|s| Value::Str(s.into()))
              .collect()
        ),
        Err(_) => Value::Null,
    }
}

// ── misc ────────────────────────────────────────────────────────────────────

pub fn isNullValue(value: Value) -> Value { Value::Bool(matches!(value, Value::Null)) }

pub fn exitScript(code: Value) {
    let c = match &code { Value::Int(n) => *n as i32, _ => 0 };
    // The live method-test path exits here (TestMainClass calls
    // `exitScript(0)` after `start_test`), `std::process::exit`-ing
    // before `main` can print anything. Without a line here a passing
    // run with `--info` off looks identical to a stall (the last output
    // is the symbol-selection banner). Emit a completion marker keyed by
    // the exchange under test so it's clear the run finished. Neutral
    // wording — the live path exits 0 even when individual
    // `[TEST_FAILURE]` lines were printed, so this is "finished", not a
    // success claim; failures are still visible inline above.
    if c == 0 {
        let id = std::env::args()
            .skip(1)
            .find(|a| !a.starts_with("--"));
        if let Some(id) = id {
            println!("[RUST] {id} test run finished.");
        }
    }
    std::process::exit(c);
}

pub fn exceptionMessage(exc: Value) -> Value {
    Value::Str(match &exc {
        Value::Str(s) => s.clone(),
        other => ccxt::runtime::stringify_param(other).into(),
    })
}

pub fn getTestName(s: Value) -> Value { s }

/// Converts a `catch_unwind` panic payload into a `Value::Str` for the test crate.
pub fn panic_to_value(payload: Box<dyn std::any::Any + Send>) -> Value {
    Value::from(ccxt::error::CaughtError::from_panic(payload))
}

/// `getRootException(e)` — TS unwraps nested `.cause` chains; the Rust
/// catch binding is already the rendered error, so return it as-is.
pub fn getRootException(e: Value) -> Value { e }

// ── assertions ──────────────────────────────────────────────────────────────

/// Truthiness for `assert` and transpiled tests — accepts `Value`, `&Value`, `bool`, or `&bool`.
pub trait IsTruthy { fn truthy(&self) -> bool; }
impl IsTruthy for Value {
    fn truthy(&self) -> bool {
        match self {
            Value::Null => false,
            Value::Bool(b) => *b,
            Value::Int(n) => *n != 0,
            Value::Float(f) => *f != 0.0,
            Value::Str(s) => !s.is_empty(),
            Value::Dict(m) => !m.is_empty(),
            Value::Arr(a) => !a.is_empty(),
        }
    }
}
impl IsTruthy for bool      { fn truthy(&self) -> bool { *self } }
impl IsTruthy for &Value    { fn truthy(&self) -> bool { <Value as IsTruthy>::truthy(*self) } }
impl IsTruthy for &bool     { fn truthy(&self) -> bool { **self } }

pub fn is_true<T: IsTruthy + ?Sized>(v: &T) -> bool { v.truthy() }

/// Test-only `parse_float` / `starts_with` / `contains` / `split` moved out of `ccxt::runtime`.
pub fn parse_float(v: &Value) -> Value {
    match v {
        Value::Float(_) => v.clone(),
        Value::Int(n)   => Value::Float(*n as f64),
        Value::Str(s)   => s.trim().parse::<f64>().map(Value::Float).unwrap_or(Value::Null),
        _ => Value::Null,
    }
}

pub fn starts_with(haystack: &Value, prefix: &Value) -> bool {
    match (haystack, prefix) {
        (Value::Str(h), Value::Str(p)) => h.starts_with(p.as_ref()),
        _ => false,
    }
}

/// Loose `==` of the transpiled tests: same kind compares the payload, otherwise both sides are read as a number.
pub fn is_equal(a: &Value, b: &Value) -> bool {
    fn num(v: &Value) -> Option<f64> {
        match v {
            Value::Int(n)   => Some(*n as f64),
            Value::Float(f) => Some(*f),
            Value::Str(s)   => s.parse().ok(),
            Value::Bool(b)  => Some(if *b { 1.0 } else { 0.0 }),
            _ => None,
        }
    }
    match (a, b) {
        (Value::Null, Value::Null) => true,
        (Value::Bool(x), Value::Bool(y)) => x == y,
        (Value::Str(x), Value::Str(y))   => x == y,
        (Value::Int(x), Value::Int(y))   => x == y,
        (Value::Float(x), Value::Float(y)) => x == y,
        _ => matches!((num(a), num(b)), (Some(x), Some(y)) if x == y),
    }
}

pub fn contains(haystack: &Value, needle: &Value) -> bool {
    match (haystack, needle) {
        (Value::Str(h), Value::Str(n)) => h.contains(n.as_ref()),
        (Value::Arr(a), n)             => a.iter().any(|el| is_equal(el, n)),
        _ => false,
    }
}

pub fn split(s: &Value, delim: &Value) -> Value {
    match (s, delim) {
        (Value::Str(s), Value::Str(d)) => {
            Value::Array(s.split(d.as_ref()).map(|p| Value::Str(p.to_string().into())).collect())
        }
        _ => Value::Array(vec![]),
    }
}

pub fn in_op(obj: &Value, key: &Value) -> bool {
    match (obj, key) {
        (Value::Dict(m), Value::Str(k)) => m.contains_key(k.as_ref()),
        (Value::Arr(a), v) => a.iter().any(|x| is_equal(x, v)),
        _ => false,
    }
}

pub trait Truthy { fn truthy(&self) -> bool; }
impl Truthy for bool      { fn truthy(&self) -> bool { *self } }
impl Truthy for Value     { fn truthy(&self) -> bool { is_true(self) } }
impl Truthy for &Value    { fn truthy(&self) -> bool { is_true(self) } }

/// `assert(condition, ...message)` — the test harness's assertion.
/// A plain function (not Rust's `assert!` macro) so the transpiled
/// `assert(...)` calls in `tests.rs` resolve directly. Panics with a
/// joined message when `condition` is falsy; the panic is caught by
/// the per-test `catch_unwind` in the runner.
pub fn assert<T: Truthy>(condition: T, optional_args: &[Value]) {
    if condition.truthy() {
        return;
    }
    let message: String = optional_args.iter()
        .map(|v| match v {
            Value::Str(s) => s.clone(),
            other => ccxt::runtime::stringify_param(other).into(),
        })
        .collect::<Vec<_>>()
        .join(" ");
    if message.is_empty() {
        panic!("Assertion failed");
    } else {
        panic!("Assertion failed: {message}");
    }
}

// ── exchange bridge ─────────────────────────────────────────────────────────
//
// These take/return `Value` for now. Once the transpiled `tests.rs`
// retypes its `exchange` locals to `ccxt::exchange::Exchange` (the
// dynamic-dispatch step), these signatures will be revisited so the
// helpers route into a real exchange instance.

pub fn getExchangeProp(exchange: Value, prop: Value, optional_args: &[Value]) -> Value {
    let res = get_value(&exchange, &prop);
    if !matches!(res, Value::Null) {
        return res;
    }
    optional_args.get(0).cloned().unwrap_or(Value::Null)
}

pub fn setExchangeProp(_exchange: Value, _prop: Value, _value: Value) {
    // Filled in by the dynamic-dispatch step.
}

/// `setFetchResponse(exchange, response)` — stashes a canned HTTP
/// response on the exchange value for static *response* tests.
/// `Null` clears it.
pub fn setFetchResponse(exchange: &mut Value, response: Value) -> Value {
    if let Value::Dict(m) = exchange {
        let m = std::sync::Arc::make_mut(m);
        m.insert("__fetchResponse".into(), response);
        m.insert("__fetchResponseByUrl".into(), Value::Null);
    }
    exchange.clone()
}

/// Serves a body per url fragment for methods that call several endpoints;
/// one shared body cannot cover two endpoints of different declared shapes.
pub fn setFetchResponseByUrl(exchange: &mut Value, responsesByUrl: Value) -> Value {
    if let Value::Dict(m) = exchange {
        std::sync::Arc::make_mut(m).insert("__fetchResponseByUrl".into(), responsesByUrl);
    }
    exchange.clone()
}

/// `initExchange(id, [config], [ws])` — synchronous in the TS source.
/// Returns a `Value`-shaped exchange handle: the supplied config map
/// (markets / currencies / options / credentials) with its `id` set.
/// The static request/response path dispatches by `id` + `options`
/// through the exchange registry.
pub fn initExchange(exchange_id: Value, optional_args: &[Value]) -> Value {
    let cfg = optional_args.get(0).cloned().unwrap_or(Value::Map(HashMap::new()));
    let id = match &exchange_id { Value::Str(s) => s.to_string(), _ => String::new() };
    // optional_args[1] is the wsTests flag (initExchange(id, cfg, ws)).
    let ws = matches!(optional_args.get(1), Some(Value::Bool(true)));
    // Always build the real exchange Core so `exchange.<method>(...)` in
    // tests runs the same code a user gets from `ccxt` (mirrors Go's
    // typed-interface dispatch). `apply_config` accepts pre-loaded
    // `markets` / `options` from offline harnesses (broker-id tests,
    // static request/response) — the cached Core simply uses them.
    if !id.is_empty() {
        crate::live_dispatch::ensure_live_core(&id, cfg.clone(), ws);
        // `--useProxy`: TS source mutates `exchange.httpProxy = …` on the
        // Value object directly. The Rust transpiler emits that as a
        // dict-insert mutation on `exchange`, but the surrounding test
        // harness passes `exchange.clone()` to `expand_settings` — so the
        // mutation lands on a discarded clone of the snapshot, never on
        // the live Core. We do the proxy lookup here, against the
        // hand-written runtime, so the writes land on the Core's actual
        // `httpProxy`/`httpsProxy`/`socksProxy` fields before any HTTP
        // client is built. `expand_settings` still runs its snapshot-side
        // mutation (kept for parity with TS) but it's now a no-op.
        let use_proxy_flag = std::env::args().any(|a| a == "--useProxy");
        if use_proxy_flag {
            if let Ok(text) = std::fs::read_to_string(format!("{}skip-tests.json", crate::test_helpers::getRootDir_str())) {
                if let Ok(json) = serde_json::from_str::<serde_json::Value>(&text) {
                    if let Some(entry) = json.get(&id) {
                        for key in ["httpProxy", "httpsProxy", "socksProxy", "proxy",
                                    "wsProxy", "wssProxy", "wsSocksProxy"] {
                            if let Some(v) = entry.get(key).and_then(|v| v.as_str()) {
                                if !v.is_empty() {
                                    crate::live_dispatch::write_field_for_id(
                                        &id, key, Value::Str(v.to_string().into()),
                                    );
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    // Snapshot the real exchange so its `describe()` output (notably
    // `options.brokerId`, which broker-id tests assert) is present.
    // Falls back to a bare config map for ids with no registered Core.
    let snap = crate::registry::exchange_snapshot(&id, cfg.clone(), ws);
    if let Value::Dict(m_arc) = snap {
        let mut m = std::sync::Arc::try_unwrap(m_arc).unwrap_or_else(|a| (*a).clone());
        m.insert("id".to_string(), exchange_id.clone());
        // `__live_id` flags this snapshot for `ccxt::value::get_value`'s
        // live-lookup fast path — heavy reads (`exchange.markets` etc.)
        // skip the deep-cloned snapshot copy and route to the cached
        // Core via `live_dispatch::live_lookup`.
        m.insert("__live_id".to_string(), exchange_id);
        // Drop the large describe()-derived config blocks from the
        // snapshot. The transpiled validators (`testMarket`, `testTicker`,
        // …) call `exchange.clone()` dozens of times per item; with a
        // 4k-market loop that deep-copied binance's whole `api` block
        // ~130k times (≈64s just for loadMarkets). These keys are
        // immutable during a test and resolve via `live_lookup`
        // (read_field) straight off the cached Core, so removing them
        // here is transparent to reads.
        // NB: do NOT strip `options` here — broker-id tests mutate
        // `exchange.options` on the snapshot and read it back; stripping
        // it routed those reads to the Core's pristine options (dropping
        // the per-case broker overrides → "id not in headers" failures).
        // `has` IS safe to strip: it's read-only in tests and resolves
        // via live_lookup. It's ~250 flags and the per-assert
        // `exchange.clone()` in the validators made cloning it the
        // dominant cost of large-collection loops (fetchTickers/markets).
        for k in ccxt::value::LIVE_SNAPSHOT_STRIPPED_KEYS {
            m.shift_remove(*k);
        }
        return Value::Map(m);
    }
    let mut m = match cfg {
        Value::Dict(om) => std::sync::Arc::try_unwrap(om).unwrap_or_else(|a| (*a).clone()),
        _ => HashMap::new(),
    };
    m.insert("id".to_string(), exchange_id);
    Value::Map(m)
}

pub async fn close(_exchange: Value) -> Value { Value::Null }

#[cfg(feature = "exchange-tests")]
pub async fn callMethod(
    _test_files: Value, method_name: Value, exchange: Value,
    skipped_properties: Value, args: Value,
) -> Value {
    let name = match &method_name { Value::Str(s) => s.clone(), _ => return Value::Null };
    // WS method tests (watch*/unWatch*) live in the exchange_ws module; every
    // other name is a REST unified-method test.
    if name.starts_with("watch") || name.starts_with("unWatch") {
        crate::exchange_ws_transpiled::call_test(&name, exchange, skipped_properties, args).await;
    } else {
        crate::exchange_transpiled::call_test(&name, exchange, skipped_properties, args).await;
    }
    Value::Null
}
#[cfg(not(feature = "exchange-tests"))]
pub async fn callMethod(
    _test_files: Value, _method_name: Value, _exchange: Value,
    _skipped_properties: Value, _args: Value,
) -> Value {
    Value::Null
}

pub fn callMethodSync(
    _test_files: Value, _method_name: Value, _exchange: Value,
    _skipped_properties: Value, _args: Value,
) -> Value {
    Value::Null
}

/// `callExchangeMethodDynamically(exchange, method, args)` — dispatches
/// `method(args)` against an offline exchange instance via the registry
/// and stores the captured request (`last_request_url` / `_body` /
/// `_headers`) back onto the `exchange` value. Mirrors Go's
/// `CallExchangeMethodDynamically` + `TestRequestStatically` capture.
pub async fn callExchangeMethodDynamically(
    exchange: &mut Value, method_name: Value, args: Value,
) -> Value {
    let method = match &method_name {
        Value::Str(s) => s.clone(),
        _ => return Value::Null,
    };
    let arg_vec: Vec<Value> = match args {
        Value::Arr(a) => std::sync::Arc::try_unwrap(a).unwrap_or_else(|x| (*x).clone()),
        Value::Null     => Vec::new(),
        other           => vec![other],
    };
    // Static *response* test: a canned response was stashed via
    // `setFetchResponse`. Live dispatch consumes it inside `fetch_typed`
    // (mirrors Go's `mockResponse`), then runs the exchange parser
    // against it. No proxy throw fires because the canned response
    // short-circuits the network path.
    crate::live_dispatch::dispatch(exchange, &method, arg_vec).await
}

pub fn callExchangeMethodDynamicallySync(
    _exchange: Value, _method_name: Value, _args: Value,
) -> Value {
    Value::Null
}

// ── static-WS-test mock transport helpers (mirror tests.helpers.ts) ──────────
// `url` arrives as a Value::Str; route to the url-keyed ClientState mock façade.
fn ws_url(url: &Value) -> String {
    match url { Value::Str(s) => s.to_string(), _ => String::new() }
}

/// Register a connected, socket-less client whose sends are captured.
pub fn setupWsMockTransport(_exchange: Value, url: Value) -> Value {
    // Mark static-WS mode so `dispatch` propagates per-case `options` (e.g. okx
    // `watchOrderBook` depth) to the fresh Core — safe here, unlike live `--ws`.
    crate::live_dispatch::set_static_ws_mode(true);
    ccxt::pro::ws_client::mock_setup(&ws_url(&url));
    Value::Null
}

/// The captured outgoing frames (subscribe requests etc.).
pub fn getWsSentMessages(_exchange: Value, url: Value) -> Value {
    ccxt::pro::ws_client::mock_sent_messages(&ws_url(&url))
}

/// Feed one already-parsed frame into the client's inbound queue — the watch's
/// own drive loop dispatches it to handle_message (so no concurrent &mut Core).
pub fn injectWsMessage(_exchange: Value, url: Value, message: Value) -> Value {
    ccxt::pro::ws_client::mock_inject(&ws_url(&url), message);
    Value::Null
}

pub fn wsClientHasPendingFutures(_exchange: Value, url: Value) -> Value {
    Value::Bool(ccxt::pro::ws_client::mock_has_pending_futures(&ws_url(&url)))
}

pub fn markWsTestCompleted(_exchange: Value, url: Value) -> Value {
    ccxt::pro::ws_client::mock_mark_completed(&ws_url(&url));
    Value::Null
}

pub fn isWsTestCompleted(_exchange: Value, url: Value) -> Value {
    Value::Bool(ccxt::pro::ws_client::mock_is_completed(&ws_url(&url)))
}

pub fn rejectPendingWsFutures(_exchange: Value, url: Value) -> Value {
    ccxt::pro::ws_client::mock_reject_futures(&ws_url(&url));
    Value::Null
}

/// Enqueue every fixture frame up front (no pending-future polling). Used for
/// the `parsedResponses` sequence case: the two sides (inject + watch loop) are
/// both `&mut self` in Rust and can't run concurrently, so instead we pre-load
/// the mock inbound queue and let `watch_and_assert_sequence` drain it one frame
/// per watch call (next_message's mock timeout bounds any under-feed).
pub fn preloadWsMessages(_exchange: Value, url: Value, messages: Value) -> Value {
    let u = ws_url(&url);
    if let Value::Arr(a) = &messages {
        for m in a.iter() { ccxt::pro::ws_client::mock_inject(&u, binary_frame(m)); }
    }
    Value::Null
}

/// A fixture frame given as `{ "binary": "<base16>" }` is a binary frame (e.g.
/// SBE): preload its bytes, as `injectWsMessages` does in the other languages.
fn binary_frame(m: &Value) -> Value {
    if let Value::Dict(d) = m {
        if let Some(Value::Str(h)) = d.get("binary") {
            return Value::from(with_base(|e| e.base16_to_binary(Value::Str(h.clone()), &[])));
        }
    }
    m.clone()
}

/// Replays every frame still queued on the mock transport straight into the
/// venue's `handle_message`. The parsedResponse harness otherwise drains leftovers
/// by calling the method again, which is right for watch* (the re-watch only
/// re-reads) but wrong for unWatch*: each call re-sends the unsubscribe and the
/// sentMessages assertion counts it (kraken acks a multi-symbol unsubscribe once
/// per symbol, so its fixture holds more acks than the one that resolves the call).
pub async fn drainWsMessages(exchange: &mut Value, url: Value) -> Value {
    let u = ws_url(&url);
    let client = ccxt::pro::ws_client::client_value(&u);
    let mut guard = 0;
    while let Some(msg) = ccxt::pro::ws_client::mock_pop_message(&u) {
        crate::live_dispatch::dispatch(exchange, "handleMessage", vec![client.clone(), msg]).await;
        guard += 1;
        if guard >= 500 { break; }
    }
    Value::Null
}

/// Whether the mock inbound queue still has frames to drain — the
/// parsedResponse loop keeps re-watching until every frame is consumed so the
/// asserted structure reflects the final state after all deltas.
pub fn wsHasQueuedMessages(_exchange: Value, url: Value) -> Value {
    Value::Bool(ccxt::pro::ws_client::mock_has_queued_messages(&ws_url(&url)))
}

#[cfg(feature = "exchange-tests")]
pub async fn getTestFiles(_properties: Value, ws: Value) -> Value {
    if matches!(ws, Value::Bool(true)) {
        crate::exchange_ws_transpiled::available_tests()
    } else {
        crate::exchange_transpiled::available_tests()
    }
}
#[cfg(not(feature = "exchange-tests"))]
pub async fn getTestFiles(_properties: Value, _ws: Value) -> Value {
    Value::Map(HashMap::new())
}

#[cfg(feature = "exchange-tests")]
pub fn getTestFilesSync(_properties: Value, ws: Value) -> Value {
    if matches!(ws, Value::Bool(true)) {
        crate::exchange_ws_transpiled::available_tests()
    } else {
        crate::exchange_transpiled::available_tests()
    }
}
#[cfg(not(feature = "exchange-tests"))]
pub fn getTestFilesSync(_properties: Value, _ws: Value) -> Value {
    Value::Map(HashMap::new())
}

// ── exchange-method surface (`ExchangeOps`) ─────────────────────────────────
//
// PURE-HELPER ONLY. Live methods (`fetch_*`, `create_*`, `load_markets`,
// `sign_in`, etc.) are NOT here — the transpiler now rewrites those calls
// to `live_dispatch::dispatch(&exchange, "<method>", vec![args])`, which
// forwards to the cached real `<X>Core`. Mirrors Go's `exchange
// ccxt.ICoreExchange` typed-interface dispatch: same code in tests as
// users get from `ccxt`.
//
// What stays here are the pure base helpers (`safe_value`, `parse_number`,
// `deep_extend`, …) that operate on the exchange Value's data, not on a
// cached Core. They're still callable as `exchange.safe_value(...)` from
// the transpiled tests, and route through a throwaway base Exchange
// instance — no network, no per-exchange state.

use ccxt::exchange::Exchange;
use ccxt::exchange::BaseCore;
// Base ops (safe_bool/safe_dict/parse_to_int/…) are ExchangeBase trait methods
// now (review #1: static dispatch), so the throwaway instance is a BaseCore.
use ccxt::exchange_generated::ExchangeBase;
// the readers take the container like the base ones: a `Value` by value, a map / list / `&Value` lent
use ccxt::value::KeyRead;

// One throwaway `Exchange` per thread for the ExchangeOps stub forwarders.
// `Exchange::new(None)` allocates ~10 large `Value::Map` defaults
// (`has`, `urls`, `features`, …); constructing one per call made
// `testMarket` (which calls `exchange.parse_number(...)` five times per
// market) build ~22k Exchange structs for binance, taking minutes.
// `with_base` reuses a single instance per thread for ~100x speedup.
thread_local! {
    static BASE_EXCHANGE: std::cell::RefCell<BaseCore> =
        std::cell::RefCell::new(BaseCore::new(Exchange::new(None)));
}

fn with_base<F, R>(f: F) -> R where F: FnOnce(&mut BaseCore) -> R {
    BASE_EXCHANGE.with(|cell| f(&mut cell.borrow_mut()))
}

pub trait ExchangeOps {
    fn safe_value(&self, obj: impl KeyRead, key: impl ccxt::value::ScalarArg, optional_args: &[Value]) -> Value;
    fn safe_string(&self, obj: impl KeyRead, key: impl ccxt::value::ScalarArg, optional_args: &[Value]) -> Value;
    fn safe_bool(&self, d: impl KeyRead, key: Value, optional_args: &[Value]) -> Value;
    fn safe_dict(&self, d: impl KeyRead, key: Value, optional_args: &[Value]) -> Value;
    fn safe_list(&self, d: impl KeyRead, key: Value, optional_args: &[Value]) -> Value;
    fn is_empty_string(&self, value: Value) -> Value;
    fn json(&self, v: Value) -> Value;
    fn in_array(&self, needle: Value, haystack: Value) -> bool;
    fn deep_extend(&self, a: Value, optional_args: &[Value]) -> Value;
    fn deepExtend(&self, a: Value, optional_args: &[Value]) -> Value;
    fn index_by(&self, arr: Value, key: Value) -> Value;
    fn group_by(&self, arr: Value, key: Value, optional_args: &[Value]) -> Value;
    fn filter_by(&self, arr: Value, key: Value, value: Value, optional_args: &[Value]) -> ccxt::value::List;
    fn number_to_string(&self, n: impl ccxt::value::ScalarArg) -> Option<String>;
    fn base16_to_binary(&self, s: Value, optional_args: &[Value]) -> ccxt::value::Bytes;
    fn precision_from_string(&self, s: Value) -> i64;
    fn parse_precision(&self, optional_args: &[Value]) -> Value;
    fn sort_by(&self, arr: Value, key: Value, optional_args: &[Value]) -> Value;
    fn parse_to_int(&self, n: impl ccxt::value::ScalarArg) -> Option<i64>;
    fn parse_to_numeric(&self, n: impl ccxt::value::ScalarArg) -> Value;
    fn is_round_number(&self, n: Value) -> Value;
    fn sum(&self, optional_args: &[Value]) -> Value;
    fn convert_to_safe_dictionary(&self, v: Value) -> Value;
    fn market(&self, symbol: Value) -> Value;
    fn set_sandbox_mode(&self, enabled: Value);
    fn extend_exchange_options(&mut self, options: Value) -> Value;
    fn check_required_credentials(&self, optional_args: &[Value]) -> Value;
    fn parse_number(&self, n: impl ccxt::value::ScalarArg, optional_args: &[Value]) -> Value;
    fn safe_number(&self, d: impl KeyRead, key: Value, optional_args: &[Value]) -> Value;
    fn safe_integer(&self, d: impl KeyRead, key: impl ccxt::value::ScalarArg, optional_args: &[Value]) -> Value;
    fn safe_string_n(&self, d: impl KeyRead, keys: Value, optional_args: &[Value]) -> Value;
    /// `Option<String>` twins of `safe_string` / `safe_string_n` (the base `_opt` readers: same lookup and
    /// default rules, `None` where the boxed reader yields `Null`).
    fn safe_string_opt(&self, obj: impl KeyRead, key: impl ccxt::value::ScalarArg, optional_args: &[&dyn ccxt::value::ScalarArg]) -> Option<String>;
    fn safe_string_n_opt(&self, d: impl KeyRead, keys: Value, optional_args: &[Value]) -> Option<String>;
    fn omit(&self, obj: Value, keys: Value, optional_args: &[Value]) -> Value;
    fn omit_zero(&self, s: Value) -> Option<String>;
    fn array_concat(&self, a: Value, b: Value) -> Value;
    /// Reflects `exchange.setProperty(exchange, key, value)` from TS —
    /// the receiver and first arg are the same Value, hence the
    /// `_redundant_exchange` slot. Mutates the Value-map keyed by `key`.
    fn set_property(&mut self, redundant_exchange: Value, key: Value, value: Value);
    fn get_fetch_cache(&mut self) -> Value;
    fn parse_timeframe(&self, tf: impl ccxt::value::ScalarArg) -> i64;
    fn iso8601(&self, ts: impl ccxt::value::ScalarArg) -> Value;
    fn milliseconds(&self) -> i64;
    fn get_ccxt_version(&self) -> Value;
    fn safeString(&self, d: Value, key: Value, optional_args: &[Value]) -> Value;
    fn exception_message(&self, e: Value) -> Value;
    fn decimal_to_precision(&self, n: impl ccxt::value::ScalarArg, rounding: Value, precision: Value, optional_args: &[Value]) -> Value;
    /// Offline tests don't really wait — `sleep` is a no-op so retry
    /// loops resolve instantly.
    fn sleep(&self, ms: Value) -> impl std::future::Future<Output = Value>;
}

impl ExchangeOps for Value {
    fn safe_value(&self, obj: impl KeyRead, key: impl ccxt::value::ScalarArg, o: &[Value]) -> Value { with_base(|e| e.safe_value(obj, key, o)) }
    fn safe_string(&self, obj: impl KeyRead, key: impl ccxt::value::ScalarArg, o: &[Value]) -> Value { with_base(|e| e.safe_string(obj, key, o)) }
    fn safe_bool(&self, d: impl KeyRead, key: Value, o: &[Value]) -> Value { with_base(|e| e.safe_bool(d, key, o)) }
    fn safe_dict(&self, d: impl KeyRead, key: Value, o: &[Value]) -> Value { with_base(|e| e.safe_dict(d, key, o)) }
    fn safe_list(&self, d: impl KeyRead, key: Value, o: &[Value]) -> Value { with_base(|e| e.safe_list(d, key, o)) }
    fn is_empty_string(&self, value: Value) -> Value { with_base(|e| e.is_empty_string(value)) }
    fn json(&self, v: Value) -> Value { with_base(|e| e.json(v)) }
    fn in_array(&self, needle: Value, haystack: Value) -> bool { with_base(|e| e.in_array(needle, haystack)) }
    fn deep_extend(&self, a: Value, o: &[Value]) -> Value { with_base(|e| e.deep_extend(a, o)) }
    fn deepExtend(&self, a: Value, o: &[Value]) -> Value { with_base(|e| e.deep_extend(a, o)) }
    fn index_by(&self, arr: Value, key: Value) -> Value { with_base(|e| Value::Dict(e.index_by(arr, key))) }
    fn group_by(&self, arr: Value, key: Value, o: &[Value]) -> Value { with_base(|e| Value::Dict(e.group_by(arr, key, o))) }
    fn filter_by(&self, arr: Value, key: Value, value: Value, o: &[Value]) -> ccxt::value::List { with_base(|e| e.filter_by(arr, key, value, o)) }
    fn number_to_string(&self, n: impl ccxt::value::ScalarArg) -> Option<String> { with_base(|e| e.number_to_string(n)) }
    fn base16_to_binary(&self, s: Value, o: &[Value]) -> ccxt::value::Bytes { with_base(|e| e.base16_to_binary(s, o)) }
    fn precision_from_string(&self, s: Value) -> i64 { with_base(|e| e.precision_from_string(s)) }
    fn parse_precision(&self, o: &[Value]) -> Value { with_base(|e| e.parse_precision(o)) }
    fn sort_by(&self, arr: Value, key: Value, o: &[Value]) -> Value { with_base(|e| e.sort_by(arr, key, o)) }
    fn parse_to_int(&self, n: impl ccxt::value::ScalarArg) -> Option<i64> { with_base(|e| e.parse_to_int(n)) }
    fn parse_to_numeric(&self, n: impl ccxt::value::ScalarArg) -> Value { with_base(|e| e.parse_to_numeric(n)) }
    fn is_round_number(&self, n: Value) -> Value { with_base(|e| e.is_round_number(n)) }
    fn sum(&self, optional_args: &[Value]) -> Value { with_base(|e| e.sum(optional_args)) }
    fn convert_to_safe_dictionary(&self, v: Value) -> Value { v }
    /// `market(symbol)` — look the unified symbol up in this exchange
    /// value's `markets` map (offline exchanges carry markets inline).
    /// For a `__live_id` snapshot, resolve the single market off the
    /// cached Core instead of `get_value(self, "markets")`, which would
    /// deep-clone the entire ~4k-market map on every call — the
    /// validators call this once per item, so that clone dominated
    /// large-collection loops (fetchTickers/loadMarkets).
    fn market(&self, symbol: Value) -> Value {
        if let (Value::Dict(m), Value::Str(sym)) = (self, &symbol) {
            if let Some(Value::Str(id)) = m.get("__live_id") {
                let mkt = crate::live_dispatch::market_for(id, sym);
                if !matches!(mkt, Value::Null) { return mkt; }
            }
        }
        let markets = get_value(self, &Value::Str("markets".into()));
        get_value(&markets, &symbol)
    }
    fn set_sandbox_mode(&self, _enabled: Value) { /* stub — no live exchange */ }
    /// Deep-merges `options` into this exchange value's `options` map
    /// (mirrors `Exchange.extendExchangeOptions`).
    fn extend_exchange_options(&mut self, options: Value) -> Value {
        // Record the delta so the static-WS dispatch can push per-case options
        // (e.g. okx watchOrderBook.depth) to the fresh Core — see live_dispatch.
        crate::live_dispatch::ws_test_options_accumulate(options.clone());
        let current = get_value(self, &Value::Str("options".into()));
        let merged = with_base(|e| e.deep_extend(current, &[options]));
        if let Value::Dict(m) = self {
            std::sync::Arc::make_mut(m).insert("options".into(), merged.clone());
        }
        merged
    }
    fn check_required_credentials(&self, _optional_args: &[Value]) -> Value { Value::Bool(true) }
    fn parse_number(&self, n: impl ccxt::value::ScalarArg, o: &[Value]) -> Value { with_base(|e| e.parse_number(n, o)) }
    fn safe_number(&self, d: impl KeyRead, key: Value, o: &[Value]) -> Value { with_base(|e| e.safe_number(d, key, o)) }
    fn safe_integer(&self, d: impl KeyRead, key: impl ccxt::value::ScalarArg, o: &[Value]) -> Value { with_base(|e| e.safe_integer(d, key, o)) }
    fn safe_string_n(&self, d: impl KeyRead, keys: Value, o: &[Value]) -> Value { with_base(|e| e.safe_string_n(d, keys, o)) }
    fn safe_string_opt(&self, obj: impl KeyRead, key: impl ccxt::value::ScalarArg, o: &[&dyn ccxt::value::ScalarArg]) -> Option<String> { with_base(|e| e.safe_string_opt(obj, key, o)) }
    fn safe_string_n_opt(&self, d: impl KeyRead, keys: Value, o: &[Value]) -> Option<String> { with_base(|e| e.safe_string_n_opt(d, keys, o)) }
    fn omit(&self, obj: Value, keys: Value, o: &[Value]) -> Value { with_base(|e| e.omit(obj, keys, o)) }
    fn omit_zero(&self, s: Value)                -> Option<String> { with_base(|e| e.omit_zero(s)) }
    fn array_concat(&self, a: Value, b: Value)   -> Value { with_base(|e| e.array_concat(a, b)) }
    fn parse_timeframe(&self, tf: impl ccxt::value::ScalarArg) -> i64 { with_base(|e| e.parse_timeframe(tf)) }
    fn iso8601(&self, ts: impl ccxt::value::ScalarArg) -> Value { with_base(|e| e.iso8601(ts)) }
    fn milliseconds(&self)                        -> i64 { with_base(|e| e.milliseconds()) }
    fn get_ccxt_version(&self)                     -> Value { with_base(|e| e.get_ccxt_version()) }
    /// Set a field on the exchange Value-map by key. The
    /// transpiled tests use this to inject precision/markets/etc.
    /// Three-arg form matches TS `setProperty(exchange, key, value)`.
    fn set_property(&mut self, _redundant_exchange: Value, key: Value, value: Value) {
        if let (Value::Dict(m), Value::Str(k)) = (self, &key) {
            std::sync::Arc::make_mut(m).insert(k.to_string(), value);
        }
    }
    fn get_fetch_cache(&mut self) -> Value { with_base(|e| e.get_fetch_cache()) }
    /// camelCase alias — some test files slip through the snake-case rewrite.
    fn safeString(&self, d: Value, key: Value, o: &[Value]) -> Value {
        with_base(|e| e.safe_string(d, key, o))
    }
    fn exception_message(&self, e: Value) -> Value { exceptionMessage(e) }
    fn decimal_to_precision(&self, n: impl ccxt::value::ScalarArg, rounding: Value, precision: Value, o: &[Value]) -> Value {
        with_base(|e| e.decimal_to_precision(n, rounding, precision, o))
    }
    async fn sleep(&self, _ms: Value) -> Value { Value::Null }
}

// Test-only Value helpers moved out of ccxt-common/src/runtime.rs (0 library call sites).
pub fn object_keys(v: &Value) -> Value {
    match v {
        Value::Dict(m) => Value::Array(
            m.keys().filter(|k| k.as_str() != "__ws_subs_url" && k.as_str() != "__ws_sub_ref")
                .map(|k| Value::Str(k.clone().into())).collect()),
        _ => Value::Array(vec![]),
    }
}
/// Test-only `xs.length` of a boxed value (`Value::len` handles arrays, strings, caches, and order-book sides).
pub fn get_array_length(v: &Value) -> Value {
    Value::Int(v.len() as i64)
}
/// Test-only dynamic element access on a boxed `Value`.
pub fn get_value(obj: &Value, key: impl ccxt::value::ValueKey) -> Value {
    key.with_key(|k| ccxt::value::KeyRead::read(obj, k))
}
/// Test-only mutable hop into a boxed `Value` container.
pub fn get_value_mut<'a>(obj: &'a mut Value, key: &Value) -> &'a mut Value {
    match (obj, key) {
        (Value::Dict(m), Value::Str(k)) => std::sync::Arc::make_mut(m).entry(k.to_string()).or_insert(Value::Null),
        (Value::Arr(a), Value::Int(i)) => {
            let idx = *i as usize;
            let a = std::sync::Arc::make_mut(a);
            while a.len() <= idx { a.push(Value::Null); }
            &mut a[idx]
        }
        (other, _) => other,
    }
}
/// Test-only element assignment target (`Value`, `Dict`, `Option<Dict>`, `List`).
pub trait TestAddTarget { fn add_element(&mut self, key: &Value, val: Value); }
impl TestAddTarget for Value {
    fn add_element(&mut self, key: &Value, val: Value) {
        if let Value::Str(k) = key {
            if matches!(self, Value::Dict(_)) {
                self.set_book_meta(k, val);
                return;
            }
        }
        match (self, key) {
            (Value::Dict(m), other) => { std::sync::Arc::make_mut(m).insert(ccxt::runtime::stringify_param(other), val); }
            (Value::Arr(a), Value::Int(i)) => { let idx = *i as usize; let a = std::sync::Arc::make_mut(a); while a.len() <= idx { a.push(Value::Null); } a[idx] = val; }
            _ => {}
        }
    }
}
impl TestAddTarget for ccxt::value::Dict {
    fn add_element(&mut self, key: &Value, val: Value) {
        let k = match key { Value::Str(s) => s.to_string(), other => ccxt::runtime::stringify_param(other) };
        std::sync::Arc::make_mut(self).insert(k, val);
    }
}
impl TestAddTarget for Option<ccxt::value::Dict> {
    fn add_element(&mut self, key: &Value, val: Value) { if let Some(m) = self { m.add_element(key, val); } }
}
impl TestAddTarget for ccxt::value::List {
    fn add_element(&mut self, key: &Value, val: Value) {
        if let Value::Int(i) = key { let idx = *i as usize; let a = std::sync::Arc::make_mut(self); while a.len() <= idx { a.push(Value::Null); } a[idx] = val; }
    }
}
/// Test-only dynamic element write.
pub fn add_element_to_object(obj: &mut impl TestAddTarget, key: impl ccxt::value::ValueKey, val: impl Into<Value>) {
    let val = val.into();
    key.with_key(|k| obj.add_element(k, val));
}
pub fn object_values(v: &Value) -> Value {
    match v {
        Value::Dict(m) => Value::Array(
            m.iter().filter(|(k, _)| k.as_str() != "__ws_subs_url" && k.as_str() != "__ws_sub_ref")
                .map(|(_, val)| val.clone()).collect()),
        _ => Value::Array(vec![]),
    }
}

pub fn println_val(v: &Value) {
    println!("{v}");
}

pub fn replace_str(s: &Value, old: &Value, new_val: &Value) -> Value {
    match (s, old, new_val) {
        (Value::Str(s), Value::Str(o), Value::Str(n)) => Value::Str(s.replace(o.as_ref(), n.as_ref()).into()),
        _ => s.clone(),
    }
}

pub fn replace_all_str(s: &Value, old: &Value, new_val: &Value) -> Value {
    let (Value::Str(sv), Value::Str(ov), Value::Str(nv)) = (s, old, new_val) else {
        return s.clone();
    };
    Value::Str(sv.replace(ov.as_ref(), nv.as_ref()).into())
}

/// Test-only `e instanceof <Class>` helper for transpiled tests.
pub fn is_instance(value: &Value, class: &Value) -> bool {
    match (value, class) {
        (Value::Str(s), Value::Str(c)) => {
            ccxt::error::CaughtError::from_panic(Box::new(s.to_string())).is_instance_of(c)
        }
        _ => false,
    }
}

/// Test-only `arr.push(v)` helper for transpiled tests.
pub fn append_to_array(arr: &mut Value, v: Value) {
    if let Value::Arr(a) = arr {
        std::sync::Arc::make_mut(a).push(v);
    }
}

pub fn date_now() -> Value {
    let ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0);
    Value::Int(ms)
}
