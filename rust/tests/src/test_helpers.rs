// Hand-written test-harness helpers consumed by transpiled tests (`tests.rs`, `exchange/`, `exchange_ws/`).
#![allow(non_snake_case, dead_code, unused)]

use ccxt::exchange::{BaseCore, Exchange};
use ccxt::exchange_generated::ExchangeBase;
use ccxt::value::{Bytes, ExtendHead, KeyRead, List, MergeOperands, ScalarArg};
use ccxt::Value;
use indexmap::IndexMap as HashMap;

pub const LANG: &str = "RUST";
pub const EXT: &str = "rs";

pub fn getCliArgValue(arg: Value) -> Value {
    let target = arg.to_string();
    Value::Bool(std::env::args().any(|a| a == target))
}

pub fn getCliPositionalArg(index: Value) -> Value {
    let idx = match &index { Value::Int(n) => *n as usize, _ => 0 };
    std::env::args().skip(1).filter(|a| !a.starts_with("--")).nth(idx)
        .map_or(Value::Null, |s| Value::Str(s.into()))
}

pub fn isSync() -> bool { false }
pub fn getLang() -> Value { Value::Str(LANG.to_string().into()) }
pub fn getExt() -> Value { Value::Str(EXT.to_string().into()) }
pub fn isWindows() -> bool { cfg!(target_os = "windows") }
pub fn isLinux() -> bool { cfg!(target_os = "linux") }
pub fn isAmd64() -> bool { cfg!(target_arch = "x86_64") }

pub fn getRootDir() -> Value {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("..");
    Value::Str(format!("{}/", root.to_string_lossy().trim_end_matches('/')).into())
}

pub fn getEnvVars() -> Value {
    Value::Map(std::env::vars().map(|(k, v)| (k, Value::Str(v.into()))).collect())
}

pub fn dump(args: &[Value]) {
    println!("{}", args.iter().map(ToString::to_string).collect::<Vec<_>>().join(" "));
}

pub fn ioFileExists(path: Value) -> Value {
    Value::Bool(path.as_str().is_some_and(|p| std::path::Path::new(p).exists()))
}

pub fn ioFileRead(path: Value, _optional_args: &[Value]) -> Value {
    path.as_str().and_then(|p| std::fs::read_to_string(p).ok())
        .and_then(|c| serde_json::from_str::<serde_json::Value>(&c).ok())
        .map_or(Value::Null, Value::from)
}

pub fn ioDirRead(path: Value) -> Value {
    let Some(p) = path.as_str() else { return Value::Null; };
    match std::fs::read_dir(p) {
        Ok(rd) => Value::Array(rd.filter_map(|e| e.ok()?.file_name().into_string().ok()).map(|s| Value::Str(s.into())).collect()),
        Err(_) => Value::Null,
    }
}

pub fn exitScript(code: Value) {
    let c = match &code { Value::Int(n) => *n as i32, _ => 0 };
    if c == 0 {
        if let Some(id) = std::env::args().skip(1).find(|a| !a.starts_with("--")) {
            println!("[RUST] {id} test run finished.");
        }
    }
    std::process::exit(c);
}

pub fn panic_to_value(payload: Box<dyn std::any::Any + Send>) -> Value {
    Value::from(ccxt::error::CaughtError::from_panic(payload))
}

pub trait Truthy { fn truthy(&self) -> bool; }
impl Truthy for bool { fn truthy(&self) -> bool { *self } }
impl Truthy for Value {
    fn truthy(&self) -> bool {
        match self {
            Value::Null => false, Value::Bool(b) => *b, Value::Int(n) => *n != 0,
            Value::Float(f) => *f != 0.0, Value::Str(s) => !s.is_empty(),
            Value::Dict(m) => !m.is_empty(), Value::Arr(a) => !a.is_empty(),
        }
    }
}
impl Truthy for &Value { fn truthy(&self) -> bool { <Value as Truthy>::truthy(*self) } }

pub fn assert<T: Truthy>(condition: T, optional_args: &[Value]) {
    if condition.truthy() { return; }
    let message = optional_args.iter().map(ToString::to_string).collect::<Vec<_>>().join(" ");
    if message.is_empty() { panic!("Assertion failed"); } else { panic!("Assertion failed: {message}"); }
}

fn read_exchange_field(ex: &Value, key: &str) -> Value {
    if let Value::Dict(m) = ex {
        if let Some(v) = m.get(key).filter(|v| !matches!(v, Value::Null)) { return v.clone(); }
        if let Some(Value::Str(id)) = m.get("__live_id") {
            if let Some(v) = crate::live_dispatch::read_live_field(id, key) { return v; }
        }
    }
    Value::Null
}

pub fn getExchangeProp(exchange: Value, prop: Value, optional_args: &[Value]) -> Value {
    let res = prop.as_str().map_or(Value::Null, |k| read_exchange_field(&exchange, k));
    if matches!(res, Value::Null) { optional_args.first().cloned().unwrap_or(Value::Null) } else { res }
}

pub fn setExchangeProp(_exchange: Value, _prop: Value, _value: Value) {}

pub fn setFetchResponse(exchange: &mut Value, response: Value) -> Value {
    if let Value::Dict(m) = exchange {
        let m = std::sync::Arc::make_mut(m);
        m.insert("__fetchResponse".into(), response);
        m.insert("__fetchResponseByUrl".into(), Value::Null);
    }
    exchange.clone()
}

pub fn setFetchResponseByUrl(exchange: &mut Value, responsesByUrl: Value) -> Value {
    if let Value::Dict(m) = exchange { std::sync::Arc::make_mut(m).insert("__fetchResponseByUrl".into(), responsesByUrl); }
    exchange.clone()
}

fn apply_skip_proxies(id: &str) {
    if !std::env::args().any(|a| a == "--useProxy") { return; }
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("..").join("skip-tests.json");
    let Ok(text) = std::fs::read_to_string(path) else { return; };
    let Ok(json) = serde_json::from_str::<serde_json::Value>(&text) else { return; };
    let Some(entry) = json.get(id) else { return; };
    for key in ["httpProxy", "httpsProxy", "socksProxy", "proxy", "wsProxy", "wssProxy", "wsSocksProxy"] {
        if let Some(v) = entry.get(key).and_then(|v| v.as_str()).filter(|v| !v.is_empty()) {
            crate::live_dispatch::write_field_for_id(id, key, Value::Str(v.to_string().into()));
        }
    }
}

pub fn initExchange(exchange_id: Value, optional_args: &[Value]) -> Value {
    let cfg = optional_args.first().cloned().unwrap_or_else(|| Value::Map(HashMap::new()));
    let id = exchange_id.as_str().unwrap_or_default().to_string();
    let ws = matches!(optional_args.get(1), Some(Value::Bool(true)));
    if !id.is_empty() {
        crate::live_dispatch::ensure_live_core(&id, cfg.clone(), ws);
        apply_skip_proxies(&id);
    }
    if let Value::Dict(m_arc) = crate::registry::exchange_snapshot(&id, cfg.clone(), ws) {
        let mut m = std::sync::Arc::try_unwrap(m_arc).unwrap_or_else(|a| (*a).clone());
        m.insert("id".into(), exchange_id.clone());
        m.insert("__live_id".into(), exchange_id);
        for k in ccxt::value::LIVE_SNAPSHOT_STRIPPED_KEYS { m.shift_remove(*k); }
        return Value::Map(m);
    }
    let mut m = match cfg {
        Value::Dict(om) => std::sync::Arc::try_unwrap(om).unwrap_or_else(|a| (*a).clone()),
        _ => HashMap::new(),
    };
    m.insert("id".into(), exchange_id);
    Value::Map(m)
}

pub async fn close(_exchange: Value) -> Value { Value::Null }

#[cfg(feature = "exchange-tests")]
pub async fn callMethod(_test_files: Value, method_name: Value, exchange: Value, skipped_properties: Value, args: Value) -> Value {
    let Some(name) = method_name.as_str() else { return Value::Null; };
    if name.starts_with("watch") || name.starts_with("unWatch") {
        crate::exchange_ws_transpiled::call_test(name, exchange, skipped_properties, args).await;
    } else {
        crate::exchange_transpiled::call_test(name, exchange, skipped_properties, args).await;
    }
    Value::Null
}
#[cfg(not(feature = "exchange-tests"))]
pub async fn callMethod(_: Value, _: Value, _: Value, _: Value, _: Value) -> Value { Value::Null }

pub fn callMethodSync(_: Value, _: Value, _: Value, _: Value, _: Value) -> Value { Value::Null }

pub async fn callExchangeMethodDynamically(exchange: &mut Value, method_name: Value, args: Value) -> Value {
    let Some(method) = method_name.as_str().map(str::to_owned) else { return Value::Null; };
    let arg_vec = match args {
        Value::Arr(a) => std::sync::Arc::try_unwrap(a).unwrap_or_else(|x| (*x).clone()),
        Value::Null => Vec::new(),
        other => vec![other],
    };
    crate::live_dispatch::dispatch(exchange, &method, arg_vec).await
}

pub fn callExchangeMethodDynamicallySync(_: Value, _: Value, _: Value) -> Value { Value::Null }

fn ws_url(url: &Value) -> &str { url.as_str().unwrap_or_default() }

pub fn setupWsMockTransport(_exchange: Value, url: Value) -> Value {
    crate::live_dispatch::set_static_ws_mode(true);
    ccxt::pro::ws_client::mock_setup(ws_url(&url));
    Value::Null
}
pub fn getWsSentMessages(_: Value, url: Value) -> Value { ccxt::pro::ws_client::mock_sent_messages(ws_url(&url)) }
pub fn injectWsMessage(_: Value, url: Value, message: Value) -> Value { ccxt::pro::ws_client::mock_inject(ws_url(&url), message); Value::Null }
pub fn wsClientHasPendingFutures(_: Value, url: Value) -> bool { ccxt::pro::ws_client::mock_has_pending_futures(ws_url(&url)) }
pub fn markWsTestCompleted(_: Value, url: Value) -> Value { ccxt::pro::ws_client::mock_mark_completed(ws_url(&url)); Value::Null }
pub fn isWsTestCompleted(_: Value, url: Value) -> bool { ccxt::pro::ws_client::mock_is_completed(ws_url(&url)) }
pub fn rejectPendingWsFutures(_: Value, url: Value) -> Value { ccxt::pro::ws_client::mock_reject_futures(ws_url(&url)); Value::Null }
pub fn wsHasQueuedMessages(_: Value, url: Value) -> bool { ccxt::pro::ws_client::mock_has_queued_messages(ws_url(&url)) }

pub fn preloadWsMessages(_: Value, url: Value, messages: Value) -> Value {
    let u = ws_url(&url);
    if let Value::Arr(a) = &messages {
        for m in a.iter() {
            let frame = match m {
                Value::Dict(d) => match d.get("binary") {
                    Some(Value::Str(h)) => Value::from(with_base(|e| e.base16_to_binary(Value::Str(h.clone()), &[]))),
                    _ => m.clone(),
                },
                _ => m.clone(),
            };
            ccxt::pro::ws_client::mock_inject(u, frame);
        }
    }
    Value::Null
}

pub async fn drainWsMessages(exchange: &mut Value, url: Value) -> Value {
    let u = ws_url(&url);
    let client = ccxt::pro::ws_client::client_value(u);
    for _ in 0..500 {
        let Some(msg) = ccxt::pro::ws_client::mock_pop_message(u) else { break; };
        crate::live_dispatch::dispatch(exchange, "handleMessage", vec![client.clone(), msg]).await;
    }
    Value::Null
}

#[cfg(feature = "exchange-tests")]
pub fn getTestFilesSync(_properties: Value, ws: Value) -> Value {
    if matches!(ws, Value::Bool(true)) { crate::exchange_ws_transpiled::available_tests() } else { crate::exchange_transpiled::available_tests() }
}
#[cfg(not(feature = "exchange-tests"))]
pub fn getTestFilesSync(_: Value, _: Value) -> Value { Value::Map(HashMap::new()) }
pub async fn getTestFiles(properties: Value, ws: Value) -> Value { getTestFilesSync(properties, ws) }

thread_local! {
    static BASE_EXCHANGE: std::cell::RefCell<BaseCore> = std::cell::RefCell::new(BaseCore::new(Exchange::new(None)));
}
fn with_base<F, R>(f: F) -> R where F: FnOnce(&mut BaseCore) -> R {
    BASE_EXCHANGE.with(|cell| f(&mut cell.borrow_mut()))
}

macro_rules! define_exchange_ops {
    (
        forward: [ $( $f:ident ( $( $a:ident : $t:ty ),* ) -> $r:ty ; )* ]
        fields: [ $( $fld:ident ),* $(,)? ]
    ) => {
        pub trait ExchangeOps {
            $( fn $f(&self $(, $a: $t )*) -> $r; )*
            $( fn $fld(&self) -> Value; )*
            fn deepExtend(&self, a: Value, o: &[Value]) -> Value;
            fn safeString(&self, d: Value, key: Value, o: &[Value]) -> Value;
            fn index_by(&self, arr: Value, key: Value) -> Value;
            fn group_by(&self, arr: Value, key: Value, o: &[Value]) -> Value;
            fn sum(&self, optional_args: &[Value]) -> Value;
            fn convert_to_safe_dictionary(&self, v: Value) -> Value;
            fn market(&self, symbol: Value) -> Value;
            fn set_sandbox_mode(&self, enabled: Value);
            fn extend_exchange_options(&mut self, options: Value) -> Value;
            fn check_required_credentials(&self, optional_args: &[Value]) -> Value;
            fn set_property(&mut self, redundant_exchange: Value, key: Value, value: Value);
            fn get_fetch_cache(&mut self) -> Value;
            fn exception_message(&self, e: Value) -> Value;
            fn decimal_to_precision(&self, n: impl ScalarArg, rounding: Value, precision: Value, o: &[Value]) -> Value;
            fn sleep(&self, ms: Value) -> impl std::future::Future<Output = Value>;
        }
        impl ExchangeOps for Value {
            $( fn $f(&self $(, $a: $t )*) -> $r { with_base(|e| e.$f($( $a ),*)) } )*
            $( fn $fld(&self) -> Value { read_exchange_field(self, stringify!($fld)) } )*
            fn deepExtend(&self, a: Value, o: &[Value]) -> Value { with_base(|e| e.deep_extend(a, o)) }
            fn safeString(&self, d: Value, key: Value, o: &[Value]) -> Value { with_base(|e| e.safe_string(d, key, o)) }
            fn index_by(&self, arr: Value, key: Value) -> Value { with_base(|e| Value::Dict(e.index_by(arr, key))) }
            fn group_by(&self, arr: Value, key: Value, o: &[Value]) -> Value { with_base(|e| Value::Dict(e.group_by(arr, key, o))) }
            fn sum(&self, o: &[Value]) -> Value { let r: Vec<&Value> = o.iter().collect(); with_base(|e| e.sum(&r)) }
            fn convert_to_safe_dictionary(&self, v: Value) -> Value { v }
            fn market(&self, symbol: Value) -> Value {
                if let (Value::Dict(m), Value::Str(sym)) = (self, &symbol) {
                    if let Some(Value::Str(id)) = m.get("__live_id") {
                        let mkt = crate::live_dispatch::market_for(id, sym);
                        if !matches!(mkt, Value::Null) { return mkt; }
                    }
                }
                read_exchange_field(self, "markets").as_map()
                    .and_then(|m| symbol.as_str().and_then(|k| m.get(k)).cloned()).unwrap_or(Value::Null)
            }
            fn set_sandbox_mode(&self, _enabled: Value) {}
            fn extend_exchange_options(&mut self, options: Value) -> Value {
                crate::live_dispatch::ws_test_options_accumulate(options.clone());
                let merged = with_base(|e| e.deep_extend(read_exchange_field(self, "options"), &[options]));
                if let Value::Dict(m) = self { std::sync::Arc::make_mut(m).insert("options".into(), merged.clone()); }
                merged
            }
            fn check_required_credentials(&self, _o: &[Value]) -> Value { Value::Bool(true) }
            fn set_property(&mut self, _redundant_exchange: Value, key: Value, value: Value) {
                if let (Value::Dict(m), Value::Str(k)) = (self, &key) { std::sync::Arc::make_mut(m).insert(k.to_string(), value); }
            }
            fn get_fetch_cache(&mut self) -> Value { with_base(|e| e.get_fetch_cache()) }
            fn exception_message(&self, e: Value) -> Value { with_base(|ex| ex.exception_message(e, &[])) }
            fn decimal_to_precision(&self, n: impl ScalarArg, rounding: Value, precision: Value, o: &[Value]) -> Value {
                let r: Vec<&Value> = o.iter().collect();
                with_base(|e| e.decimal_to_precision(n, rounding, precision, &r))
            }
            async fn sleep(&self, _ms: Value) -> Value { Value::Null }
        }
    };
}

define_exchange_ops!(
    forward: [
        safe_value(obj: impl KeyRead, key: impl ScalarArg, o: &[Value]) -> Value;
        safe_string(obj: impl KeyRead, key: impl ScalarArg, o: &[Value]) -> Value;
        safe_string2(obj: impl KeyRead, key1: Value, key2: Value, o: &[Value]) -> Value;
        safe_bool_k_opt(d: impl KeyRead, key: &str, o: &[Value]) -> Option<bool>;
        safe_bool_opt(d: impl KeyRead, key: impl ScalarArg, o: &[Value]) -> Option<bool>;
        safe_dict(d: impl KeyRead, key: Value, o: &[Value]) -> Value;
        safe_list(d: impl KeyRead, key: Value, o: &[Value]) -> Value;
        is_empty_string(value: impl std::borrow::Borrow<Value>) -> Value;
        json(v: Value) -> Value;
        in_array(needle: Value, haystack: Value) -> bool;
        extend(a: impl ExtendHead, o: impl MergeOperands) -> Value;
        deep_extend(a: Value, o: &[Value]) -> Value;
        filter_by(arr: Value, key: Value, value: Value, o: &[Value]) -> List;
        number_to_string(n: impl ScalarArg) -> Option<String>;
        base16_to_binary(s: Value, o: &[Value]) -> Bytes;
        precision_from_string(s: Value) -> i64;
        parse_precision(o: &[Value]) -> Value;
        sort_by(arr: Value, key: Value, o: &[Value]) -> Value;
        parse_to_int(n: impl ScalarArg) -> Option<i64>;
        parse_to_numeric(n: impl ScalarArg) -> Value;
        is_round_number(n: Value) -> Value;
        parse_number(n: impl ScalarArg, o: &[Value]) -> Value;
        safe_number(d: impl KeyRead, key: Value, o: &[Value]) -> Value;
        safe_integer(d: impl KeyRead, key: impl ScalarArg, o: &[Value]) -> Value;
        safe_string_n(d: impl KeyRead, keys: Value, o: &[Value]) -> Value;
        safe_string_opt(obj: impl KeyRead, key: impl ScalarArg, o: &[&dyn ScalarArg]) -> Option<String>;
        safe_string_n_opt(d: impl KeyRead, keys: Value, o: &[Value]) -> Option<String>;
        omit(obj: Value, keys: Value, o: &[Value]) -> Value;
        omit_zero(s: Value) -> Option<String>;
        array_concat(a: Value, b: Value) -> Value;
        parse_timeframe(tf: impl ScalarArg) -> i64;
        iso8601(ts: impl ScalarArg) -> Value;
        milliseconds() -> i64;
        get_ccxt_version() -> Value;
    ]
    fields: [
        id, alias, hostname, api, urls, has, options, markets, currencies,
        symbols, timeframes, features, last_request_url, last_request_body, last_request_headers,
    ]
);
