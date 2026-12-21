```rust
// WS health probe (TYPED API): for every pro exchange, load markets, pick a BTC
// symbol, and call the watch_* method under test once with a timeout + panic
// capture. Classifies each as OK / EMPTY / TIMEOUT / PANIC(msg) so systemic
// runtime bugs stand out from environmental failures.
//
// Each venue is built by id with `ccxt_pro::with_exchange`; because the method
// under test is chosen at runtime (CCXT_METHOD), it's dispatched by name via
// `TypedExchange::call::<Value>` (the dynamic escape hatch).
use std::panic::AssertUnwindSafe;
use std::time::Duration;

use ccxt::value::KeyRead;
use ccxt::Value;

// the library dropped its untyped `get_value` helper; `KeyRead::read` is the same lookup
fn get_value(v: &Value, key: &Value) -> Value {
    v.read(key)
}
use ccxt_pro::{ExchangeVisitor, TypedExchange};
use futures::stream::{self, StreamExt};
use futures::FutureExt;

const CANDIDATES: &[&str] = &[
    "BTC/USDT",
    "BTC/USDT:USDT",
    "BTC/USD",
    "BTC/USD:BTC",
    "BTC/USDC",
    "BTC/USDC:USDC",
    "BTC/EUR",
    "ETH/USDT",
    "BTC/JPY",
    "BTC/KRW",
];

// Every pro exchange constructible by id (`ccxt_pro::with_exchange`).
const VENUES: &[&str] = &[
    "alpaca",
    "apex",
    "aster",
    "backpack",
    "binance",
    "bingx",
    "bitfinex",
    "bitget",
    "bithumb",
    "bitopro",
    "bitrue",
    "bitstamp",
    "bittrade",
    "bitvavo",
    "blockchaincom",
    "blofin",
    "bullish",
    "bybit",
    "cex",
    "coinbase",
    "coinbaseexchange",
    "coinbaseinternational",
    "coincheck",
    "coinone",
    "cryptocom",
    "deepcoin",
    "deribit",
    "derive",
    "dydx",
    "extended",
    "gate",
    "gemini",
    "grvt",
    "hashkey",
    "hitbtc",
    "hollaex",
    "htx",
    "hyperliquid",
    "independentreserve",
    "kraken",
    "krakenfutures",
    "kucoin",
    "lbank",
    "lighter",
    "luno",
    "mexc",
    "modetrade",
    "nado",
    "ndax",
    "okx",
    "onetrading",
    "p2b",
    "pacifica",
    "paradex",
    "phemex",
    "poloniex",
    "toobit",
    "upbit",
    "weex",
    "whitebit",
    "woo",
    "woofipro",
    "xt",
];

struct Probe;

impl ExchangeVisitor for Probe {
    type Output = String;
    async fn visit<E: TypedExchange + 'static>(self, ex: E) -> String {
        watch_probe(ex).await
    }
}

fn panic_msg(e: Box<dyn std::any::Any + Send>) -> String {
    let s = if let Some(s) = e.downcast_ref::<String>() {
        s.clone()
    } else if let Some(s) = e.downcast_ref::<&str>() {
        s.to_string()
    } else {
        "<non-string panic>".to_string()
    };
    s.chars().take(90).collect()
}

fn probe_method() -> String {
    std::env::var("CCXT_METHOD").unwrap_or_else(|_| "watch_order_book".to_string())
}

fn extra_args(method: &str) -> Vec<Value> {
    match method {
        "watch_ohlcv" => vec![Value::Str("1m".to_string().into())],
        _ => vec![],
    }
}

fn nonempty_list(v: &Value) -> bool {
    !matches!(get_value(v, &Value::Int(0)), Value::Null)
}

fn classify(method: &str, result: &Value, sym: &str) -> String {
    match method {
        "watch_order_book" => {
            let bids = get_value(result, &Value::Str("bids".to_string().into()));
            let asks = get_value(result, &Value::Str("asks".to_string().into()));
            let bid = get_value(&get_value(&bids, &Value::Int(0)), &Value::Int(0))
                .as_f64()
                .unwrap_or(0.0);
            let ask = get_value(&get_value(&asks, &Value::Int(0)), &Value::Int(0))
                .as_f64()
                .unwrap_or(0.0);
            if bid > 0.0 && ask > 0.0 {
                format!("OK        [{sym}] {bid}/{ask}")
            } else if bid > 0.0 || ask > 0.0 {
                format!("OK1SIDE   [{sym}] {bid}/{ask}")
            } else {
                format!("EMPTY     [{sym}]")
            }
        }
        "watch_ticker" => {
            let field = |k: &str| {
                get_value(result, &Value::Str(k.to_string().into()))
                    .as_f64()
                    .unwrap_or(0.0)
            };
            let px = [field("last"), field("close"), field("bid"), field("ask")]
                .into_iter()
                .find(|x| *x > 0.0)
                .unwrap_or(0.0);
            if px > 0.0 {
                format!("OK        [{sym}] last={px}")
            } else {
                format!("EMPTY     [{sym}]")
            }
        }
        _ => {
            if nonempty_list(result) {
                let first = get_value(result, &Value::Int(0));
                let px = get_value(&first, &Value::Str("price".to_string().into()))
                    .as_f64()
                    .or_else(|| get_value(&first, &Value::Int(4)).as_f64())
                    .unwrap_or(0.0);
                format!("OK        [{sym}] px={px}")
            } else {
                format!("EMPTY     [{sym}]")
            }
        }
    }
}

async fn watch_probe<E: TypedExchange>(mut ex: E) -> String {
    // `call` dispatches by name and returns the raw `Result<Value>`.
    let lm = ex.call::<Value>("load_markets", vec![]);
    let markets =
        match tokio::time::timeout(Duration::from_secs(40), AssertUnwindSafe(lm).catch_unwind())
            .await
        {
            Err(_) => return "LOADMKTS_TIMEOUT".to_string(),
            Ok(Err(e)) => return format!("LOADMKTS_PANIC: {}", panic_msg(e)),
            Ok(Ok(Err(e))) => {
                return format!(
                    "LOADMKTS_ERR: {}",
                    e.to_string().chars().take(60).collect::<String>()
                )
            }
            Ok(Ok(Ok(m))) => m,
        };
    let candidate = CANDIDATES
        .iter()
        .find(|c| !matches!(get_value(&markets, &Value::Str(c.to_string().into())), Value::Null))
        .map(|s| s.to_string());
    let sym = candidate.or_else(|| match &markets {
        Value::Dict(d) => d
            .keys()
            .filter(|k| k.starts_with("BTC/"))
            .min_by_key(|k| k.len())
            .cloned(),
        _ => None,
    });
    let sym = match sym {
        Some(s) => s,
        None => {
            let sample: Vec<String> = match &markets {
                Value::Dict(d) => d.keys().take(12).cloned().collect(),
                _ => vec![],
            };
            return format!(
                "NO_BTC_SYMBOL (n={}, sample={:?})",
                match &markets {
                    Value::Dict(d) => d.len(),
                    _ => 0,
                },
                sample
            );
        }
    };
    let sym: &str = &sym;
    let method = probe_method();
    let extra = extra_args(&method);

    // Loop like real usage: many venues resolve an empty book first and fill via
    // subsequent deltas. Keep watching (within a budget) until two-sided.
    let deadline = tokio::time::Instant::now() + Duration::from_secs(22);
    let mut last = String::from("EMPTY     [never resolved]");
    let mut resolved_once = false;
    loop {
        let now = tokio::time::Instant::now();
        if now >= deadline {
            return if resolved_once {
                last
            } else {
                format!("TIMEOUT   [{sym}]")
            };
        }
        let mut args = vec![Value::Str(sym.to_string().into())];
        args.extend(extra.iter().cloned());
        let fut = ex.call::<Value>(&method, args);
        match tokio::time::timeout(deadline - now, AssertUnwindSafe(fut).catch_unwind()).await {
            Err(_) => {
                return if resolved_once {
                    last
                } else {
                    format!("TIMEOUT   [{sym}]")
                }
            }
            Ok(Err(e)) => return format!("PANIC     [{sym}]: {}", panic_msg(e)),
            Ok(Ok(Err(e))) => {
                return format!(
                    "ERR       [{sym}]: {}",
                    e.to_string().chars().take(60).collect::<String>()
                )
            }
            Ok(Ok(Ok(ob))) => {
                resolved_once = true;
                let c = classify(&method, &ob, sym);
                if c.starts_with("OK ") {
                    return c;
                }
                last = c;
            }
        }
    }
}

fn filter_ok(id: &str) -> bool {
    match std::env::var("CCXT_ONLY") {
        Ok(list) if !list.is_empty() => list.split(',').any(|x| x == id),
        _ => true,
    }
}

fn main() {
    std::panic::set_hook(Box::new(|_| {}));
    let rt = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(8)
        .thread_stack_size(64 * 1024 * 1024)
        .enable_all()
        .build()
        .unwrap();
    rt.block_on(async_main());
}

async fn async_main() {
    let ids: Vec<&'static str> = VENUES.iter().copied().filter(|id| filter_ok(id)).collect();
    eprintln!("probing {} venues (concurrency 6)…", ids.len());
    // one future type for every id: `with_exchange` picks the venue inside
    let mut results: Vec<(String, String)> = stream::iter(ids)
        .map(|id| async move { ccxt_pro::with_exchange(id, None, Probe).await.map(|out| (id.to_string(), out)) })
        .buffer_unordered(6)
        .filter_map(|r| async move { r })
        .collect::<Vec<_>>()
        .await;
    let total = results.len();
    results.sort();
    println!("\n==== {} health ====", probe_method());
    for (id, out) in &results {
        println!("{id:<22} {out}");
    }
    let mut ok = 0;
    let mut empty = 0;
    let mut timeout = 0;
    let mut panic = 0;
    let mut other = 0;
    for (_, o) in &results {
        if o.starts_with("OK") {
            ok += 1;
        } else if o.starts_with("EMPTY") {
            empty += 1;
        } else if o.starts_with("TIMEOUT") {
            timeout += 1;
        } else if o.starts_with("PANIC") {
            panic += 1;
        } else {
            other += 1;
        }
    }
    println!("\n==== summary: {total} venues ====");
    println!("OK={ok}  EMPTY={empty}  TIMEOUT={timeout}  PANIC={panic}  OTHER={other}");
}

```
