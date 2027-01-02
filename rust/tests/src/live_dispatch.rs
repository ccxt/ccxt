// Live-test dispatcher: caches one real exchange Core per id behind type-erased trampolines.
use crate::generated_cores::*;
use crate::registry::{for_each_core, for_each_prediction_core, for_each_ws_core};
use ccxt::exchange_generated::ExchangeBase;
use ccxt::Value;
use indexmap::IndexMap as HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};

type DynCallFn = for<'a> fn(*mut (), &'a str, Vec<Value>) -> std::pin::Pin<Box<dyn std::future::Future<Output = Value> + 'a>>;

static PREDICTION_MODE: AtomicBool = AtomicBool::new(false);
static STATIC_WS_MODE: AtomicBool = AtomicBool::new(false);
static WS_OPTIONS_PENDING: AtomicBool = AtomicBool::new(false);

pub fn set_prediction_mode(on: bool) { PREDICTION_MODE.store(on, Ordering::Relaxed); }
pub fn is_prediction_mode() -> bool { PREDICTION_MODE.load(Ordering::Relaxed) }
pub fn set_static_ws_mode(on: bool) {
    STATIC_WS_MODE.store(on, Ordering::Relaxed);
    WS_OPTIONS_PENDING.store(on, Ordering::Relaxed);
}
pub fn is_static_ws_mode() -> bool { STATIC_WS_MODE.load(Ordering::Relaxed) }
fn take_ws_options_pending() -> bool { WS_OPTIONS_PENDING.swap(false, Ordering::Relaxed) }

thread_local! {
    static WS_TEST_OPTIONS: std::cell::RefCell<Value> = const { std::cell::RefCell::new(Value::Null) };
}

pub fn ws_test_options_accumulate(new_options: Value) {
    WS_TEST_OPTIONS.with(|c| {
        let cur = c.borrow().clone();
        *c.borrow_mut() = crate::test_helpers::ExchangeOps::deep_extend(&Value::Null, cur, &[new_options]);
    });
}
fn ws_test_options_take() -> Value {
    WS_TEST_OPTIONS.with(|c| std::mem::replace(&mut *c.borrow_mut(), Value::Null))
}

#[derive(Copy, Clone)]
struct CorePtr(*mut ());
unsafe impl Send for CorePtr {}
unsafe impl Sync for CorePtr {}

#[derive(Copy, Clone)]
struct CoreEntry {
    call: DynCallFn,
    ptr: CorePtr,
    read_state: fn(*mut ()) -> Value,
    drop_core: fn(*mut ()),
    read_field: fn(*mut (), &str) -> Option<Value>,
    write_field: fn(*mut (), &str, Value),
    read_market: fn(*mut (), &str) -> Value,
    has_market: fn(*mut (), &str) -> bool,
    set_markets: fn(*mut (), Value) -> Value,
}

static CORES: OnceLock<Mutex<HashMap<String, CoreEntry>>> = OnceLock::new();
fn cores() -> &'static Mutex<HashMap<String, CoreEntry>> { CORES.get_or_init(|| Mutex::new(HashMap::new())) }
fn entry(id: &str) -> Option<CoreEntry> { cores().lock().ok()?.get(id).copied() }

pub fn has_live(id: &str) -> bool { entry(id).is_some() }

pub fn write_field_for_id(id: &str, key: &str, value: Value) {
    if let Some(e) = entry(id) { (e.write_field)(e.ptr.0, key, value); }
}

pub fn ensure_live_core(id: &str, cfg: Value, ws: bool) {
    if let Some(new) = build_core(id, cfg, ws) {
        if let Some(old) = cores().lock().unwrap().insert(id.to_string(), new) {
            (old.drop_core)(old.ptr.0);
        }
    }
}

pub async fn live_call(id: &str, method: &str, args: Vec<Value>) -> Value {
    let Some(e) = entry(id) else { return Value::Null; };
    (e.call)(e.ptr.0, &camel_to_snake(method), args).await
}

pub async fn dispatch(ex: &mut Value, method: &str, args: Vec<Value>) -> Value {
    let Some(id) = ex.as_map().and_then(|m| m.get("id")).and_then(Value::as_str).map(str::to_owned) else {
        return Value::Null;
    };
    let Some(e) = entry(&id) else { return Value::Null; };
    let is_ws = method.starts_with("watch") || method.starts_with("un_watch") || method.starts_with("unWatch");
    if !is_ws || (is_static_ws_mode() && take_ws_options_pending()) {
        if is_ws {
            let delta = ws_test_options_take();
            if matches!(delta, Value::Dict(_)) {
                let core_opts = (e.read_field)(e.ptr.0, "options").unwrap_or(Value::Null);
                (e.write_field)(e.ptr.0, "options", crate::test_helpers::ExchangeOps::deep_extend(&Value::Null, core_opts, &[delta]));
            }
        } else if let Some(opts @ Value::Dict(_)) = ex.as_map().and_then(|m| m.get("options")).cloned() {
            (e.write_field)(e.ptr.0, "options", opts);
        }
    }
    for key in [
        "walletAddress", "privateKey", "apiKey", "secret", "uid", "password", "token", "login",
        "accountId", "httpProxy", "httpsProxy", "socksProxy", "proxy", "wsProxy", "wssProxy", "wsSocksProxy",
    ] {
        if let Some(Value::Str(s)) = ex.as_map().and_then(|m| m.get(key)) {
            if !s.is_empty() { (e.write_field)(e.ptr.0, key, Value::Str(s.clone())); }
        }
    }
    if let Some(Value::Dict(c)) = ex.as_map().and_then(|m| m.get("currencies")) {
        if !c.is_empty() { (e.write_field)(e.ptr.0, "currencies", Value::Dict(std::sync::Arc::clone(c))); }
    }
    let mock = ex.as_map().and_then(|m| m.get("__fetchResponse")).cloned().unwrap_or(Value::Null);
    let mock_by_url = ex.as_map().and_then(|m| m.get("__fetchResponseByUrl")).cloned().unwrap_or(Value::Null);
    (e.write_field)(e.ptr.0, "__mock_response", mock);
    (e.write_field)(e.ptr.0, "__mock_response_by_url", mock_by_url);
    if let Value::Dict(m) = &mut *ex {
        let m = std::sync::Arc::make_mut(m);
        for k in ["currencies", "__fetchResponse", "__fetchResponseByUrl"] { m.shift_remove(k); }
    }
    let snake = camel_to_snake(method);
    let fut = (e.call)(e.ptr.0, &snake, args);
    let result = futures::FutureExt::catch_unwind(std::panic::AssertUnwindSafe(fut)).await;
    if let (Value::Dict(snapshot), Value::Dict(fresh)) = (&mut *ex, (e.read_state)(e.ptr.0)) {
        let snapshot = std::sync::Arc::make_mut(snapshot);
        let fresh = std::sync::Arc::try_unwrap(fresh).unwrap_or_else(|a| (*a).clone());
        for (k, v) in fresh { snapshot.insert(k, v); }
    }
    match result { Ok(v) => v, Err(panic) => std::panic::resume_unwind(panic) }
}

fn build_core(id: &str, cfg: Value, ws: bool) -> Option<CoreEntry> {
    macro_rules! arm { ($name:ident, $core:ident) => {
        if id == stringify!($name) {
            let mut ex = Box::new(<$core>::new(Some(cfg.clone())));
            ex.bind();
            let raw = Box::into_raw(ex) as *mut ();
            fn read_state(ptr: *mut ()) -> Value {
                let core: &$core = unsafe { &*(ptr as *const $core) };
                Value::Map(HashMap::from([
                    ("last_request_url".to_string(), core.last_request_url.clone()),
                    ("last_request_body".to_string(), core.last_request_body.clone()),
                    ("last_request_headers".to_string(), core.last_request_headers.clone()),
                    ("has".to_string(), Value::Dict(core.has.clone())),
                    ("options".to_string(), Value::Dict(core.options.clone())),
                ]))
            }
            fn read_field(ptr: *mut (), key: &str) -> Option<Value> {
                let core: &$core = unsafe { &*(ptr as *const $core) };
                Some(match key {
                    "markets" => Value::from(&core.markets), "markets_by_id" => Value::from(&core.markets_by_id),
                    "currencies" => Value::from(&core.currencies), "currencies_by_id" => Value::from(&core.currencies_by_id),
                    "symbols" => Value::Arr(core.symbols.clone()), "codes" => core.codes.clone(), "ids" => core.ids.clone(),
                    "has" => Value::Dict(core.has.clone()), "options" => Value::Dict(core.options.clone()),
                    "last_request_url" => core.last_request_url.clone(), "last_request_body" => core.last_request_body.clone(),
                    "last_request_headers" => core.last_request_headers.clone(), "id" => core.id.clone(),
                    "precisionMode" => core.precisionMode.clone(), "fees" => Value::Dict(core.fees.clone()),
                    "urls" => Value::Dict(core.urls.clone()), "api" => core.api.clone(),
                    "timeframes" => Value::from(&core.timeframes), "exceptions" => core.exceptions.clone(),
                    "features" => core.features.clone(), "precision" => core.precision.clone(), "limits" => core.limits.clone(),
                    _ => return None,
                })
            }
            fn write_field(ptr: *mut (), key: &str, value: Value) {
                let core: &mut $core = unsafe { &mut *(ptr as *mut $core) };
                match key {
                    "walletAddress" => core.walletAddress = value.as_str().map(str::to_owned),
                    "apiKey" => core.apiKey = value.as_str().map(str::to_owned),
                    "secret" => core.secret = value.as_str().map(str::to_owned),
                    "privateKey" => core.privateKey = value, "uid" => core.uid = value, "password" => core.password = value,
                    "token" => core.token = value, "login" => core.login = value, "accountId" => core.accountId = value,
                    "httpProxy" => core.httpProxy = value, "httpsProxy" => core.httpsProxy = value,
                    "socksProxy" => core.socksProxy = value, "proxy" => core.proxy = value,
                    "wsProxy" => core.wsProxy = value, "wssProxy" => core.wssProxy = value, "wsSocksProxy" => core.wsSocksProxy = value,
                    "options" => if let Value::Dict(m) = value { core.options = m; },
                    "__mock_response" => core.mock_response = value,
                    "__mock_response_by_url" => core.mock_response_by_url = value,
                    "markets" => core.markets = if let Value::Dict(m) = value { Some(m) } else { None },
                    "currencies" => if let Value::Dict(m) = value { core.currencies = m },
                    _ => {},
                }
            }
            fn drop_core(ptr: *mut ()) { unsafe { drop(Box::from_raw(ptr as *mut $core)); } }
            fn read_market(ptr: *mut (), symbol: &str) -> Value {
                ccxt::types::IntoRaw::into_raw(unsafe { &*(ptr as *const $core) }.market(symbol))
            }
            fn has_market(ptr: *mut (), symbol: &str) -> bool {
                let core: &$core = unsafe { &*(ptr as *const $core) };
                core.markets.as_ref().is_some_and(|m| m.contains_key(symbol))
                    || core.markets_by_id.as_ref().is_some_and(|m| m.contains_key(symbol))
            }
            fn set_markets(ptr: *mut (), markets: Value) -> Value {
                let core: &mut $core = unsafe { &mut *(ptr as *mut $core) };
                futures::executor::block_on(ExchangeBase::call_dynamic(core, "set_markets", &[markets]))
            }
            fn call_tramp(ptr: *mut (), method: &str, args: Vec<Value>) -> std::pin::Pin<Box<dyn std::future::Future<Output = Value> + '_>> {
                let core: &mut $core = unsafe { &mut *(ptr as *mut $core) };
                Box::pin(async move { ExchangeBase::call_dynamic(core, method, &args).await })
            }
            return Some(CoreEntry {
                call: call_tramp as DynCallFn, ptr: CorePtr(raw), read_state, drop_core,
                read_field, write_field, read_market, has_market, set_markets,
            });
        }
    }; }
    if PREDICTION_MODE.load(Ordering::Relaxed) { for_each_prediction_core!(arm); }
    if ws { for_each_ws_core!(arm); }
    for_each_core!(arm);
    None
}

pub(crate) fn read_live_field(id: &str, key: &str) -> Option<Value> { live_lookup(id, key) }
fn live_lookup(id: &str, key: &str) -> Option<Value> { let e = entry(id)?; (e.read_field)(e.ptr.0, key) }
pub fn market_for(id: &str, symbol: &str) -> Value { entry(id).map_or(Value::Null, |e| (e.read_market)(e.ptr.0, symbol)) }
pub fn has_market(id: &str, symbol: &str) -> bool { entry(id).is_some_and(|e| (e.has_market)(e.ptr.0, symbol)) }
pub fn live_set_markets(id: &str, markets: Value) -> Value { entry(id).map_or(Value::Null, |e| (e.set_markets)(e.ptr.0, markets)) }

pub fn dispatch_set_markets(ex: &mut Value, markets: Value) -> Value {
    let Some(id) = ex.as_map().and_then(|m| m.get("__live_id").or_else(|| m.get("id"))).and_then(Value::as_str).map(str::to_owned) else {
        return Value::Null;
    };
    live_set_markets(&id, markets)
}

fn read_snapshot_dict(ex: &Value, key: &str) -> Option<ccxt::value::Dict> {
    let Value::Dict(m) = ex else { return None; };
    if let Some(Value::Dict(d)) = m.get(key) { return Some(std::sync::Arc::clone(d)); }
    if let Some(Value::Str(id)) = m.get("__live_id") {
        if let Some(Value::Dict(d)) = live_lookup(id, key) { return Some(d); }
    }
    None
}

fn base_core_from_snapshot(ex: &Value) -> ccxt::exchange::BaseCore {
    let mut inner = ccxt::exchange::Exchange::new(None);
    if let Some(m) = read_snapshot_dict(ex, "options") { inner.options = m; }
    if let Some(m) = read_snapshot_dict(ex, "currencies") { inner.currencies = m; }
    ccxt::exchange::BaseCore::new(inner)
}

pub fn dispatch_network_code_to_id(ex: &Value, code: Option<&str>, currency: Option<&str>) -> Value {
    base_core_from_snapshot(ex).network_code_to_id(code, currency)
}
pub fn dispatch_network_id_to_code(ex: &Value, id: Option<&str>, currency: Option<&str>) -> Option<String> {
    base_core_from_snapshot(ex).network_id_to_code(id, currency)
}
pub fn init_live_lookup() { ccxt::value::set_live_lookup(live_lookup); }

fn camel_to_snake(s: &str) -> String {
    let chars: Vec<char> = s.chars().collect();
    let mut out = String::with_capacity(s.len() + 4);
    for (i, &c) in chars.iter().enumerate() {
        if c.is_ascii_uppercase() {
            let prev = i.checked_sub(1).map(|j| chars[j]);
            let next = chars.get(i + 1).copied();
            if prev.is_some_and(|p| p.is_ascii_lowercase() || p.is_ascii_digit())
                || (prev.is_some_and(|p| p.is_ascii_uppercase()) && next.is_some_and(|n| n.is_ascii_lowercase()))
            {
                out.push('_');
            }
        }
        out.push(c.to_ascii_lowercase());
    }
    out
}
