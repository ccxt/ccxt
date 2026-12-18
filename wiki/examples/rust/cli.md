```rust
// CCXT Rust CLI — mirrors `cli.go` / `cli.cs`, built on the `ccxt` crate.
// `ccxt::exchanges::with_exchange(id, config, visitor)` builds the venue and hands
// it to a generic visitor; the method name is dispatched dynamically through
// `TypedExchange::call` (the runtime escape hatch), so no per-method signatures.
//
//   npm run cli.rs -- binance fetchTicker BTC/USDT
//   npm run cli.rs -- bybit  fetchOHLCV  BTC/USDT 1h
//   npm run cli.rs -- okx    fetchMarkets --verbose
//
// This bin requires the `all-venues` feature (every exchange compiled in),
// which `npm run cli.rs` passes; the other examples build only the venues
// listed on the ccxt dependencies in examples/rust/Cargo.toml.
//   npm run cli.rs -- gate   fetchTrades BTC/USDT null 5
//
// `watch*` methods stream over WebSocket (via the `ccxt_pro` crate) and keep
// printing each update until Ctrl-C. They need the `ws` feature — the
// `npm run cli.rs` script already passes it:
//   npm run cli.rs -- binance watchOrderBook BTC/USDT
//   npm run cli.rs -- bybit   watchTrades    BTC/USDT
//
// Args: bare `null`/`true`/`false` and JSON `{...}`/`[...]` parse to
//   Value::{Null,Bool,Map,Array}; everything else is a string.
// Credentials: `keys.local.json` (fallback `keys.json`) at the repo root, then
//   `<EXCHANGE_ID>_<CRED>` env vars override. Passed via the `config` map.
// Flags: --verbose --testnet --demo --no-keys
//        --httpProxy=URL --httpsProxy=URL --socksProxy=URL --proxy=URL
use ccxt::value::HashMap;
use ccxt::Value;
use std::env;
use std::panic;
use futures::FutureExt;

#[cfg(feature = "mimalloc")]
#[global_allocator]
static GLOBAL: mimalloc::MiMalloc = mimalloc::MiMalloc;

// ── color codes ───────────────────────────────────────────────────────────────
const RED: &str = "\x1b[31m";
const GREEN: &str = "\x1b[32m";
const YELLOW: &str = "\x1b[33m";
const RESET: &str = "\x1b[0m";

// ── pretty printer (JS-console style) ────────────────────────────────────────
fn is_ident(s: &str) -> bool {
    let mut chars = s.chars();
    match chars.next() {
        Some(c) if c.is_ascii_alphabetic() || c == '_' || c == '$' => {}
        _ => return false,
    }
    chars.all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '$')
}

fn pretty(v: &Value, indent: usize) -> String {
    let pad = "  ".repeat(indent);
    let pad_next = "  ".repeat(indent + 1);
    match v {
        Value::Null => "null".to_string(),
        Value::Bool(b) => b.to_string(),
        Value::Int(n) => n.to_string(),
        Value::Float(f) => {
            if f.is_nan() { "NaN".into() }
            else if f.is_infinite() { (if *f < 0.0 { "-Infinity" } else { "Infinity" }).into() }
            else { format!("{f}") }
        }
        Value::Str(s) => format!("'{}'", s.replace('\\', "\\\\").replace('\'', "\\'")),
        Value::Arr(a) => {
            if a.is_empty() { return "[]".into(); }
            let items: Vec<String> = a.iter().map(|x| format!("{pad_next}{}", pretty(x, indent + 1))).collect();
            format!("[\n{}\n{pad}]", items.join(",\n"))
        }
        Value::Dict(m) => {
            if m.is_empty() { return "{}".into(); }
            let items: Vec<String> = m.iter().map(|(k, val)| {
                let key = if is_ident(k) { k.clone() } else { format!("'{}'", k.replace('\'', "\\'")) };
                format!("{pad_next}{key}: {}", pretty(val, indent + 1))
            }).collect();
            format!("{{\n{}\n{pad}}}", items.join(",\n"))
        }
    }
}

// A WS order book is returned as an internal marker Dict — its bids/asks live
// in a global side store keyed by `__side_id`, not inline — so printing it raw
// exposes `{ __bookKind, __side_id, … }` instead of the levels. Resolve it into
// the plain JS-like shape (`{ symbol, bids: [[p,a],…], asks: […], timestamp,
// datetime, nonce }`) so `cli watchOrderBook` prints like ccxt-js. Non-book
// values (trades, tickers, REST books) pass through unchanged.
fn materialize_book(v: &Value) -> Value {
    // a WS book is a Dict carrying the `__bookKind` marker; anything else passes through
    let is_book = matches!(v, Value::Dict(d) if d.contains_key("__bookKind"));
    if !is_book {
        return v.clone();
    }
    // the typed decode resolves the marker-backed sides and the shared scalar fields
    let book = ccxt::types::OrderBook::from_value(v.clone());
    let levels = |side: &Vec<[f64; 2]>| -> Value {
        Value::Array(side.iter().map(|l| Value::Array(vec![Value::Float(l[0]), Value::Float(l[1])])).collect())
    };
    let mut out: HashMap<String, Value> = HashMap::new();
    out.insert("symbol".to_string(), book.symbol.map_or(Value::Null, |s| Value::Str(s.into())));
    out.insert("bids".to_string(), levels(&book.bids));
    out.insert("asks".to_string(), levels(&book.asks));
    out.insert("timestamp".to_string(), book.timestamp.map_or(Value::Null, Value::Int));
    out.insert("datetime".to_string(), book.datetime.map_or(Value::Null, |s| Value::Str(s.into())));
    out.insert("nonce".to_string(), book.nonce.map_or(Value::Null, Value::Int));
    Value::Map(out)
}

// JSON text -> Value, numbers kept as numbers (the library's own parse_json quotes them, which is
// meant for exchange responses, not for arguments typed on the command line).
fn json_parse(text: &str) -> Value {
    serde_json::from_str::<serde_json::Value>(text).map(Value::from).unwrap_or(Value::Null)
}

// ── arg parsing ──────────────────────────────────────────────────────────────
fn parse_arg(s: &str) -> Value {
    if s == "null" { return Value::Null; }
    if s == "true" { return Value::Bool(true); }
    if s == "false" { return Value::Bool(false); }
    if let Ok(n) = s.parse::<i64>() { return Value::Int(n); }
    if let Ok(f) = s.parse::<f64>() { return Value::Float(f); }
    if s.starts_with('{') || s.starts_with('[') {
        return json_parse(s);
    }
    Value::Str(s.to_string().into())
}

// Camel → snake matching the transpiler's `toSnakeCase` (fetchOHLCV → fetch_ohlcv).
fn snake(name: &str) -> String {
    let bytes: Vec<char> = name.chars().collect();
    let mut out = String::with_capacity(name.len() + 4);
    for i in 0..bytes.len() {
        let c = bytes[i];
        let prev = if i > 0 { Some(bytes[i - 1]) } else { None };
        let next = if i + 1 < bytes.len() { Some(bytes[i + 1]) } else { None };
        if c.is_ascii_uppercase() {
            let prev_lower_or_digit = prev.map(|p| p.is_ascii_lowercase() || p.is_ascii_digit()).unwrap_or(false);
            let prev_upper = prev.map(|p| p.is_ascii_uppercase()).unwrap_or(false);
            let next_lower = next.map(|n| n.is_ascii_lowercase()).unwrap_or(false);
            if prev_lower_or_digit { out.push('_'); }
            else if prev_upper && next_lower { out.push('_'); }
        }
        out.push(c.to_ascii_lowercase());
    }
    out
}

// ── credentials (keys.local.json / keys.json + env vars) ─────────────────────
const CRED_KEYS: &[&str] = &[
    "apiKey", "secret", "password", "uid",
    "walletAddress", "privateKey", "token", "twofa", "login", "accountId",
];

fn load_credentials(id: &str) -> HashMap<String, String> {
    let mut creds: HashMap<String, String> = HashMap::new();
    'outer: for fname in ["keys.local.json", "keys.json"] {
        let mut dir = env::current_dir().unwrap_or_default();
        for _ in 0..5 {
            let path = dir.join(fname);
            if path.is_file() {
                if let Ok(text) = std::fs::read_to_string(&path) {
                    let parsed = json_parse(&text);
                    if let Value::Dict(top) = &parsed {
                        if let Some(Value::Dict(ex_obj)) = top.get(id) {
                            for (k, v) in ex_obj.iter() {
                                if let Value::Str(s) = v { creds.insert(k.clone(), s.to_string()); }
                            }
                        }
                    }
                }
                break 'outer;
            }
            if !dir.pop() { break; }
        }
    }
    for &cred in CRED_KEYS {
        let env_name = format!("{}_{}", id.to_uppercase(), cred.to_uppercase());
        // CCXT_-prefixed name takes precedence, example: CCXT_KRAKEN_APIKEY
        let value = env::var(format!("CCXT_{env_name}")).ok().filter(|v| !v.is_empty())
            .or_else(|| env::var(&env_name).ok().filter(|v| !v.is_empty()));
        if let Some(v) = value { creds.insert(cred.to_string(), v); }
    }
    creds
}

fn flag_value(flags: &[String], name: &str) -> Option<String> {
    let key_eq = format!("--{name}=");
    flags.iter().find_map(|f| f.strip_prefix(&key_eq).map(|s| s.to_string()))
}

fn usage() -> ! {
    eprintln!("{RED}usage: cli <exchange> <method> [args...] [flags]{RESET}");
    eprintln!("examples:");
    eprintln!("  npm run cli.rs -- binance fetchTicker BTC/USDT");
    eprintln!("  npm run cli.rs -- bybit fetchOHLCV BTC/USDT 1h null 10");
    eprintln!("  npm run cli.rs -- okx fetchMarkets --verbose");
    eprintln!("  npm run cli.rs -- binance fetchBalance --testnet");
    eprintln!("  npm run cli.rs -- binance watchOrderBook BTC/USDT   (streams; Ctrl-C to stop)");
    eprintln!("flags: --verbose --testnet --demo --no-keys");
    eprintln!("       --httpProxy=URL --httpsProxy=URL --socksProxy=URL --proxy=URL");
    eprintln!("credentials: keys.local.json / keys.json or <ID>_<CRED> env vars");
    std::process::exit(2);
}

#[tokio::main]
async fn main() {
    let argv: Vec<String> = env::args().collect();
    if argv.len() < 3 { usage(); }

    let id = argv[1].clone();
    let method = argv[2].clone();
    let m_snake = snake(&method);

    let flags: Vec<String> = argv.iter().skip(3).filter(|a| a.starts_with("--")).cloned().collect();
    let positional: Vec<String> = argv.iter().skip(3).filter(|a| !a.starts_with("--")).cloned().collect();
    let verbose = flags.iter().any(|f| f == "--verbose");
    let testnet = flags.iter().any(|f| f == "--testnet");
    let demo = flags.iter().any(|f| f == "--demo");
    let no_keys = flags.iter().any(|f| f == "--no-keys");

    // Build the settings map `<Exchange>::new` takes: credentials + proxies +
    // verbose all go in here so the exchange is configured entirely at
    // construction.
    let mut config: HashMap<String, Value> = HashMap::new();
    if !no_keys {
        for (k, v) in load_credentials(&id) { config.insert(k, Value::Str(v.into())); }
    }
    for (flag, key) in [("httpProxy", "httpProxy"), ("httpsProxy", "httpsProxy"), ("socksProxy", "socksProxy"), ("proxy", "proxy")] {
        if let Some(s) = flag_value(&flags, flag) { config.insert(key.to_string(), Value::Str(s.into())); }
    }
    if verbose { config.insert("verbose".to_string(), Value::Bool(true)); }

    let args: Vec<Value> = positional.iter().map(|s| parse_arg(s)).collect();

    println!("{GREEN}exchange:{RESET} {id}");
    println!("{GREEN}method:{RESET}   {method} ({m_snake})");
    if !args.is_empty() { println!("{GREEN}args:{RESET}     {args:?}"); }
    if verbose { println!("{YELLOW}verbose mode{RESET}"); }
    if testnet { println!("{YELLOW}testnet mode{RESET}"); }
    if demo { println!("{YELLOW}demo trading mode{RESET}"); }
    let cred_names: Vec<&str> = config.keys().map(|k| k.as_str())
        .filter(|k| CRED_KEYS.contains(k)).collect();
    if !cred_names.is_empty() { println!("{GREEN}credentials:{RESET} {}", cred_names.join(", ")); }
    println!();

    let m = m_snake.clone();
    // `watch*` methods stream over WebSocket and live in the pro crate; every
    // other method is a one-shot REST call on the typed `ccxt` crate.
    if method.starts_with("watch") {
        #[cfg(feature = "ws")]
        {
            run_ws(&id, &m, args, testnet, demo, config).await;
        }
        #[cfg(not(feature = "ws"))]
        {
            let _ = (testnet, demo, args, config);
            eprintln!("\n{RED}error:{RESET} {method} is a WebSocket method — the pro venues \
                       aren't compiled in.\nrebuild with the `ws` feature, e.g.\n  \
                       cargo run --manifest-path examples/rust/Cargo.toml --features ws --bin cli -- {id} {method} …\n\
                       (the `npm run cli.rs` script already passes --features ws)");
            std::process::exit(1);
        }
    } else {
        run_rest(&id, &m, args, testnet, demo, config).await;
    }
}

// The CLI call on whichever venue `with_exchange` picked.
struct RestCall<'a> {
    m: &'a str,
    args: Vec<Value>,
    testnet: bool,
    demo: bool,
}

impl ccxt::ExchangeVisitor for RestCall<'_> {
    type Output = ccxt::Result<Value>;
    async fn visit<E: ccxt::TypedExchange + 'static>(self, mut ex: E) -> ccxt::Result<Value> {
        let RestCall { m, args, testnet, demo } = self;
        // --testnet / --demo route through the runtime dispatch, same as any method.
        if testnet { let _ = ex.call::<Value>("set_sandbox_mode", vec![Value::Bool(true)]).await; }
        if demo { let _ = ex.call::<Value>("enable_demo_trading", vec![Value::Bool(true)]).await; }
        // Most unified methods need markets loaded first.
        let skip_load = ["load_markets", "fetch_markets", "fetch_currencies", "fetch_time", "fetch_status", "describe"].contains(&m);
        if !skip_load { let _ = ex.load_markets(false, ()).await; }
        ex.call::<Value>(m, args).await
    }
}

// One-shot REST dispatch on the typed `ccxt` crate (the original CLI path).
async fn run_rest(id: &str, m: &str, args: Vec<Value>, testnet: bool, demo: bool, config: HashMap<String, Value>) {
    let result = panic::AssertUnwindSafe(async move {
        let call = RestCall { m, args, testnet, demo };
        match ccxt::exchanges::with_exchange(id, Some(Value::Map(config)), call).await {
            Some(r) => r,
            None => panic!("{RED}exchange not compiled in: {id} (build with --features all-venues){RESET}"),
        }
    }).catch_unwind().await;

    match result {
        Ok(Ok(v)) => println!("\n{GREEN}result:{RESET} {}", pretty(&materialize_book(&v), 0)),
        Ok(Err(e)) => { eprintln!("\n{RED}error:{RESET} {e}"); std::process::exit(1); }
        Err(payload) => {
            let msg = payload.downcast_ref::<String>().map(|s| s.as_str())
                .or_else(|| payload.downcast_ref::<&str>().copied())
                .unwrap_or("(unknown error)");
            eprintln!("\n{RED}error:{RESET} {msg}");
            std::process::exit(1);
        }
    }
}

// Streaming dispatch for `watch*` methods on the pro (`ccxt_pro`) crate. Mirrors
// `cli.ts`: after the first resolution it keeps re-invoking the same watch method
// in a loop, printing each update until Ctrl-C (or the first error).
#[cfg(feature = "ws")]
async fn run_ws(id: &str, m: &str, args: Vec<Value>, testnet: bool, demo: bool, config: HashMap<String, Value>) {
    let stream = WsStream { m, args, testnet, demo };
    if ccxt_pro::with_exchange(id, Some(Value::Map(config)), stream).await.is_none() {
        eprintln!("\n{RED}error:{RESET} no WebSocket (pro) venue compiled in for exchange: {id} (build with --features ws,all-venues)");
        std::process::exit(1);
    }
}

#[cfg(feature = "ws")]
struct WsStream<'a> {
    m: &'a str,
    args: Vec<Value>,
    testnet: bool,
    demo: bool,
}

#[cfg(feature = "ws")]
impl ccxt_pro::ExchangeVisitor for WsStream<'_> {
    type Output = ();
    async fn visit<E: ccxt_pro::TypedExchange + 'static>(self, mut ex: E) {
        let WsStream { m, args, testnet, demo } = self;
        if testnet { let _ = ex.call::<Value>("set_sandbox_mode", vec![Value::Bool(true)]).await; }
        if demo { let _ = ex.call::<Value>("enable_demo_trading", vec![Value::Bool(true)]).await; }
        let _ = ex.load_markets(false, ()).await;
        println!("{YELLOW}streaming {m} — press Ctrl-C to stop{RESET}");

        let mut i: u64 = 0;
        loop {
            // The pro exchanges surface their panic-based errors as `Result`, so a
            // plain match suffices — no per-iteration unwind guard needed.
            match ex.call::<Value>(m, args.clone()).await {
                Ok(v) => println!("\n{GREEN}[{i}]{RESET} {}", pretty(&materialize_book(&v), 0)),
                Err(e) => { eprintln!("\n{RED}error:{RESET} {e}"); std::process::exit(1); }
            }
            i += 1;
        }
    }
}

```
