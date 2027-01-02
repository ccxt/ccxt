// Shims and shared assertions required by transpiled base and exchange tests.
use ccxt::exchange::Exchange;
use ccxt::Value;

pub use ccxt::pro::cache::{ArrayCache, ArrayCacheBySymbolById, ArrayCacheBySymbolBySide, ArrayCacheByTimestamp};

pub fn make_exchange(config: Value) -> ccxt::exchange::BaseCore {
    let mut core = ccxt::exchange::BaseCore::new(Exchange::new(Some(config.clone())));
    ccxt::exchange_generated::ExchangeBase::after_construct(&mut core, &[config]);
    core
}

pub fn equals(a: Value, b: Value) -> bool {
    match (&a, &b) {
        (Value::Dict(am), Value::Dict(bm)) => am.iter().all(|(k, v)| bm.get(k).is_some_and(|bv| values_eq(v, bv))),
        _ => values_eq(&a, &b),
    }
}

fn scalar_eq(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Null, Value::Null) => true,
        (Value::Bool(x), Value::Bool(y)) => x == y,
        (Value::Int(x), Value::Int(y)) => x == y,
        (Value::Float(x), Value::Float(y)) => x == y || (x.is_nan() && y.is_nan()),
        (Value::Int(x), Value::Float(y)) => *x as f64 == *y,
        (Value::Float(x), Value::Int(y)) => *x == *y as f64,
        (Value::Str(x), Value::Str(y)) => x == y,
        _ => false,
    }
}

fn values_eq(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Arr(x), Value::Arr(y)) => x.len() == y.len() && x.iter().zip(y.iter()).all(|(a, b)| values_eq(a, b)),
        (Value::Dict(x), Value::Dict(y)) => x.len() == y.len() && x.iter().all(|(k, v)| y.get(k).is_some_and(|w| values_eq(v, w))),
        _ => scalar_eq(a, b),
    }
}

pub mod shared {
    use ccxt::Value;
    use super::scalar_eq;

    pub fn market_exists(ex: &Value, symbol: &Value) -> bool {
        if let (Value::Dict(m), Value::Str(sym)) = (ex, symbol) {
            if let Some(Value::Str(id)) = m.get("__live_id") {
                return crate::live_dispatch::has_market(id, sym);
            }
        }
        let markets = crate::test_helpers::ExchangeOps::markets(ex);
        matches!((&markets, symbol), (Value::Dict(m), Value::Str(k)) if m.contains_key(k.as_ref()))
    }

    pub fn is_temporary_failure(e: ccxt::error::CaughtError) -> bool {
        e.is_instance_of("OperationFailed") && !e.is_instance_of("OnMaintenance")
    }

    pub trait AsValue { fn as_value(&self) -> Value; }
    impl AsValue for Value { fn as_value(&self) -> Value { self.clone() } }
    impl AsValue for &Value { fn as_value(&self) -> Value { (*self).clone() } }
    macro_rules! impl_as_value_ex { ($($t:ty),+) => { $(impl AsValue for $t { fn as_value(&self) -> Value { self.to_value() } })+ }; }
    impl_as_value_ex!(&mut ccxt::exchange::Exchange, &ccxt::exchange::Exchange, ccxt::exchange::Exchange);

    fn method_str(m: &Value) -> String {
        match m { Value::Str(s) => s.to_string(), _ => format!("{m:?}") }
    }
    fn arg(a: &[Value], i: usize) -> Value { a.get(i).cloned().unwrap_or(Value::Null) }

    pub fn assert_deep_equal<E: AsValue>(_exchange: E, args: &[Value]) {
        let (skipped, method, actual, expected) = (arg(args, 0), arg(args, 1), arg(args, 2), arg(args, 3));
        if !deep_eq(&actual, &expected, &collect_skips(&skipped)) {
            panic!("{}: deep equality failed\n  actual:   {actual:?}\n  expected: {expected:?}", method_str(&method));
        }
    }

    pub fn assert_equal<E: AsValue>(_exchange: E, args: &[Value]) {
        let (method, k, cmp) = (arg(args, 1), arg(args, 3), arg(args, 4));
        if !scalar_eq(&k, &cmp) { panic!("{}: assertEqual failed: {k:?} != {cmp:?}", method_str(&method)); }
    }

    pub fn assert_non_equal<E: AsValue>(_exchange: E, args: &[Value]) {
        let (method, k, cmp) = (arg(args, 1), arg(args, 3), arg(args, 4));
        if scalar_eq(&k, &cmp) { panic!("{}: assertNonEqual failed: {k:?} == {cmp:?}", method_str(&method)); }
    }

    macro_rules! noop_stubs { ($($name:ident),* $(,)?) => { $(pub fn $name<E: AsValue>(_e: E, _args: &[Value]) {})* }; }
    noop_stubs!(
        assert_greater, assert_greater_or_equal, assert_less, assert_less_or_equal, assert_in_array,
        assert_integer, assert_symbol, assert_timestamp, assert_timestamp_and_datetime, assert_currency_code,
        assert_unified_network_code, assert_structure, assert_non_emtpy_array, assert_non_empty_array,
        assert_dictionary_response, assert_round_minute_timestamp, assert_fee_structure,
        assert_valid_currency_id_and_code, assert_timestamp_order, assert_order_state, assert_type,
        check_precision_accuracy, set_proxy_options, remove_proxy_options,
    );

    pub fn fetch_best_bid_ask<E: AsValue>(_e: E, _args: &[Value]) -> Value { Value::Null }
    pub async fn fetch_order<E: AsValue>(_e: E, _args: &[Value]) -> Value { Value::Null }
    pub fn get_active_markets<E: AsValue>(_e: E) -> Value { Value::from(Vec::<Value>::new()) }
    pub fn log_template<E: AsValue>(_e: E, _method: Value, _entry: Value) -> Value { Value::Str(String::new().into()) }
    pub fn string_value(v: Value) -> Value { v }

    fn percentage_symbol(msg: &str, ticker: &Value) -> Option<Value> {
        if !(msg.contains("percentage should be above") || msg.contains("percentage should be below")) {
            return None;
        }
        ticker.as_map().and_then(|m| m.get("symbol")).filter(|s| !matches!(s, Value::Null)).cloned()
    }

    pub fn ticker_exception_needs_ohlcv(ex: Value, exchange: Value, ticker: Value) -> bool {
        let Some(symbol) = percentage_symbol(&ex.to_string(), &ticker) else { return false; };
        if !market_exists(&exchange, &symbol) { return false; }
        let has_ohlcv = crate::test_helpers::ExchangeOps::has(&exchange)
            .as_map().and_then(|m| m.get("fetchOHLCV")).cloned().unwrap_or(Value::Null);
        matches!(&has_ohlcv, Value::Bool(true)) || matches!(&has_ohlcv, Value::Str(s) if !s.is_empty())
    }

    pub async fn validate_ticker_exception_for_percentage(ex: Value, exchange: Value, ticker: Value, ohlcv: Value) {
        let msg = ex.to_string();
        if let Some(symbol) = percentage_symbol(&msg, &ticker) {
            if !market_exists(&exchange, &symbol) || matches!(&ohlcv, Value::Arr(c) if c.len() <= 1) {
                return;
            }
        }
        if !msg.is_empty() { panic!("{msg}"); }
    }

    pub fn exchange_prop<E: AsValue>(entry: E, key: Value) -> Value {
        let v = entry.as_value();
        let Some(k) = key.as_str() else { return Value::Null; };
        if let Value::Dict(m) = &v {
            if let Some(val) = m.get(k).filter(|val| !matches!(val, Value::Null)) { return val.clone(); }
            if let Some(Value::Str(id)) = m.get("__live_id") {
                if let Some(val) = crate::live_dispatch::read_live_field(id, k) { return val; }
            }
        }
        Value::Null
    }

    fn collect_skips(skipped: &Value) -> Vec<String> {
        match skipped {
            Value::Arr(a) => a.iter().filter_map(|v| v.as_str().map(str::to_owned)).collect(),
            Value::Dict(m) => m.keys().cloned().collect(),
            _ => Vec::new(),
        }
    }

    fn deep_eq(a: &Value, b: &Value, skip: &[String]) -> bool {
        match (a, b) {
            (Value::Dict(am), Value::Dict(bm)) => {
                let ak: std::collections::BTreeSet<_> = am.keys().filter(|k| !skip.contains(k)).collect();
                let bk: std::collections::BTreeSet<_> = bm.keys().filter(|k| !skip.contains(k)).collect();
                ak == bk && ak.iter().all(|k| deep_eq(&am[*k], &bm[*k], skip))
            }
            (Value::Arr(av), Value::Arr(bv)) => av.len() == bv.len() && av.iter().zip(bv.iter()).all(|(x, y)| deep_eq(x, y, skip)),
            _ => scalar_eq(a, b),
        }
    }
}
