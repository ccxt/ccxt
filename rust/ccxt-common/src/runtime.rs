// Runtime helpers used by transpiled Rust code.
//
// The ast-transpiler emits code like `add(&a, &b)`, `is_equal(&x, &y)`,
// `get_value(&obj, &key)`, etc. — a Value-only "duck-typed" runtime,
// modelled after how the Python/PHP transpilations work.
//
// These helpers implement those primitives on `crate::Value`. They aim to
// be lenient: any type mismatch returns `Value::Null` or `false` rather
// than panicking, mirroring JS semantics.

#![allow(clippy::float_cmp, clippy::needless_return, dead_code)]

use crate::Value;
use indexmap::IndexMap as HashMap;
use std::sync::Arc;

// ── numeric / arithmetic ─────────────────────────────────────────────────────

/// `as_f64` for the typed `in_array` needles (same numeric reading as `is_equal`).
pub(crate) fn value_as_f64(v: &Value) -> Option<f64> { as_f64(v) }

fn as_f64(v: &Value) -> Option<f64> {
    match v {
        Value::Int(n)   => Some(*n as f64),
        Value::Float(f) => Some(*f),
        Value::Str(s)   => s.parse().ok(),
        Value::Bool(b)  => Some(if *b { 1.0 } else { 0.0 }),
        _ => None,
    }
}

fn as_i64(v: &Value) -> Option<i64> {
    match v {
        Value::Int(n)   => Some(*n),
        Value::Float(f) => Some(*f as i64),
        Value::Str(s)   => s.parse().ok(),
        Value::Bool(b)  => Some(if *b { 1 } else { 0 }),
        _ => None,
    }
}

fn both_ints(a: &Value, b: &Value) -> bool {
    matches!(a, Value::Int(_)) && matches!(b, Value::Int(_))
}

pub fn add(a: &Value, b: &Value) -> Value {
    // String concatenation if either side is a string (JS-style)
    if let (Value::Str(sa), Value::Str(sb)) = (a, b) {
        return Value::Str(format!("{sa}{sb}").into());
    }
    if let Value::Str(_) = a { if let Some(_) = as_f64(b) {} return string_concat(a, b); }
    if let Value::Str(_) = b { return string_concat(a, b); }
    if both_ints(a, b) {
        return Value::Int(as_i64(a).unwrap() + as_i64(b).unwrap());
    }
    match (as_f64(a), as_f64(b)) {
        (Some(x), Some(y)) => Value::Float(x + y),
        _ => Value::Null,
    }
}

fn string_concat(a: &Value, b: &Value) -> Value {
    let sa = stringify_simple(a);
    let sb = stringify_simple(b);
    Value::Str(format!("{sa}{sb}").into())
}

pub fn stringify_param(v: &Value) -> String { stringify_simple(v) }

fn stringify_simple(v: &Value) -> String {
    match v {
        Value::Str(s)   => s.to_string(),
        Value::Int(n)   => n.to_string(),
        Value::Float(f) => f.to_string(),
        Value::Bool(b)  => b.to_string(),
        Value::Null     => "null".to_string(),
        // Precise sentinel — { integer, decimals, __precise: true }.
        // Reconstruct the decimal representation so `to_string_val` in
        // transpiled code returns the expected number string (phemex
        // `toEn` shifts decimals by `valueScale`, then reduce/stringify).
        Value::Dict(m) if m.contains_key("__precise") => precise_to_string(m),
        _ => format!("{v}"),
    }
}

fn precise_to_string(m: &indexmap::IndexMap<String, Value>) -> String {
    let decimals: i64 = match m.get("decimals") { Some(Value::Int(n)) => *n, _ => 0 };
    let integer: String = match m.get("integer") {
        Some(Value::Str(s)) => s.to_string(),
        _ => return "0".to_string(),
    };
    let (sign, mut digits) = if let Some(rest) = integer.strip_prefix('-') {
        ("-".to_string(), rest.to_string())
    } else { ("".to_string(), integer) };
    if decimals <= 0 {
        // Pad zeros onto the integer side.
        for _ in 0..(-decimals) { digits.push('0'); }
        return format!("{sign}{digits}");
    }
    let d = decimals as usize;
    if digits.len() <= d {
        // Need leading zeros: "1" with decimals=4 → "0.0001"
        let zeros = "0".repeat(d - digits.len());
        format!("{sign}0.{zeros}{digits}")
    } else {
        let split = digits.len() - d;
        let (int_part, frac_part) = digits.split_at(split);
        format!("{sign}{int_part}.{frac_part}")
    }
}

pub fn subtract(a: &Value, b: &Value) -> Value {
    if both_ints(a, b) { return Value::Int(as_i64(a).unwrap() - as_i64(b).unwrap()); }
    match (as_f64(a), as_f64(b)) {
        (Some(x), Some(y)) => Value::Float(x - y),
        _ => Value::Null,
    }
}

pub fn multiply(a: &Value, b: &Value) -> Value {
    if both_ints(a, b) { return Value::Int(as_i64(a).unwrap() * as_i64(b).unwrap()); }
    match (as_f64(a), as_f64(b)) {
        (Some(x), Some(y)) => Value::Float(x * y),
        _ => Value::Null,
    }
}

// Printed by the rust `/` wrapper table; keep at 0 call sites.
pub fn divide(a: &Value, b: &Value) -> Value {
    match (as_f64(a), as_f64(b)) {
        (Some(_), Some(y)) if y == 0.0 => Value::Null,
        (Some(x), Some(y)) => Value::Float(x / y),
        _ => Value::Null,
    }
}

// Printed by the rust `%` / `%=` wrapper table; keep at 0 call sites.
pub fn mod_val(a: &Value, b: &Value) -> Value {
    if both_ints(a, b) {
        let yi = as_i64(b).unwrap();
        if yi == 0 { return Value::Null; }
        return Value::Int(as_i64(a).unwrap() % yi);
    }
    match (as_f64(a), as_f64(b)) {
        (Some(_), Some(y)) if y == 0.0 => Value::Null,
        (Some(x), Some(y)) => Value::Float(x % y),
        _ => Value::Null,
    }
}

// Printed by printPrefixUnaryExpression when native negation declines; keep.
pub fn negate(v: &Value) -> Value {
    match v {
        Value::Int(n)   => Value::Int(-n),
        Value::Float(f) => Value::Float(-f),
        _ => match as_f64(v) {
            Some(x) => Value::Float(-x),
            None    => Value::Null,
        },
    }
}

// ── comparisons ─────────────────────────────────────────────────────────────

pub fn is_equal(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Null, Value::Null) => true,
        (Value::Bool(x), Value::Bool(y)) => x == y,
        (Value::Str(x), Value::Str(y))   => x == y,
        (Value::Int(x), Value::Int(y))   => x == y,
        (Value::Float(x), Value::Float(y)) => x == y,
        _ => match (as_f64(a), as_f64(b)) {
            (Some(x), Some(y)) => x == y,
            _ => false,
        },
    }
}

pub fn is_greater_than(a: &Value, b: &Value) -> bool {
    match (as_f64(a), as_f64(b)) {
        (Some(x), Some(y)) => x > y,
        _ => match (a, b) { (Value::Str(x), Value::Str(y)) => x > y, _ => false },
    }
}

pub fn is_less_than(a: &Value, b: &Value) -> bool {
    match (as_f64(a), as_f64(b)) {
        (Some(x), Some(y)) => x < y,
        _ => match (a, b) { (Value::Str(x), Value::Str(y)) => x < y, _ => false },
    }
}

pub fn is_greater_than_or_equal(a: &Value, b: &Value) -> bool {
    is_greater_than(a, b) || is_equal(a, b)
}

pub fn is_less_than_or_equal(a: &Value, b: &Value) -> bool {
    is_less_than(a, b) || is_equal(a, b)
}

// ── type checks ─────────────────────────────────────────────────────────────

/// `is_true(x)` — polymorphic truthy check. The transpiler emits
/// `is_true(&X)` where `X` may be a `Value`, a `bool`, or the result of
/// any other predicate (`is_equal`, `in_op`, …). This trait lets all of
/// them work without manual conversion at the call site.
pub trait IsTruthy { fn truthy(&self) -> bool; }
impl IsTruthy for Value     { fn truthy(&self) -> bool { self.is_truthy() } }
impl IsTruthy for bool      { fn truthy(&self) -> bool { *self } }
impl IsTruthy for &Value    { fn truthy(&self) -> bool { (*self).is_truthy() } }
impl IsTruthy for &bool     { fn truthy(&self) -> bool { **self } }

pub fn is_true<T: IsTruthy + ?Sized>(v: &T) -> bool { v.truthy() }

pub fn is_array(v: &Value)    -> bool { matches!(v, Value::Arr(_)) }
pub fn is_object(v: &Value)   -> bool { matches!(v, Value::Dict(_)) }
pub fn is_number(v: &Value)   -> bool { matches!(v, Value::Int(_) | Value::Float(_)) }
pub fn is_bool(v: &Value)     -> bool { matches!(v, Value::Bool(_)) }
pub fn is_function(_v: &Value)-> bool { false }

/// Convert a `catch_unwind` panic payload into the `Value::Str` shape
/// that transpiled `catch (e)` blocks expect. The transpiled code uses
/// this from the catch arm emitted by `rewriteTryCatchAsync` — kept in
/// the ccxt crate (rather than the test crate) so exchange files that
/// catch downstream panics (e.g. pacifica `try { approveBuilderCode }
/// catch { disable_builder_fee }`) can use it without a test-crate dep.
pub fn panic_to_value(payload: Box<dyn std::any::Any + Send>) -> Value {
    let msg = payload.downcast_ref::<String>().cloned()
        .or_else(|| payload.downcast_ref::<&str>().map(|s| (*s).to_string()))
        .unwrap_or_else(|| "panic".to_string());
    Value::Str(msg.into())
}

/// Parse a transpiled error payload (`"[Kind] message"`) into a typed
/// `ExchangeError`. Falls back to the generic `ExchangeError` kind when
/// the payload doesn't carry a leading `[Kind]` marker.
pub fn panic_msg_to_error(msg: &str) -> crate::ExchangeError {
    if let Some(start) = msg.find('[') {
        let after = &msg[start + 1..];
        if let Some(end) = after.find(']') {
            let kind = &after[..end];
            let rest = after[end + 1..].trim_start_matches(|c: char| c == ' ' || c == ':');
            return crate::ExchangeError::new(kind, rest);
        }
    }
    crate::ExchangeError::new("ExchangeError", msg)
}

/// Bridge an async exchange call's panic-based error convention onto Rust's
/// `Result`. The transpiled bodies use `panic!("[Kind] message")` (mirroring
/// the TS `throw new <Kind>(message)` pattern); the typed-wrapper layer
/// wraps every delegate call in this helper so its public surface is
/// idiomatic Rust (`Result<T, ExchangeError>`) rather than panicking.
/// Synchronous sibling of [`call_typed`]: runs a closure that may signal an
/// error the transpiled way (`panic!("[Kind] message")`) and converts that into
/// a typed `Result`. Used by the typed wrappers' non-async accessors.
pub fn catch_typed<F, T>(f: F) -> crate::Result<T>
where
    F: FnOnce() -> T,
{
    match std::panic::catch_unwind(std::panic::AssertUnwindSafe(f)) {
        Ok(v) => Ok(v),
        Err(payload) => {
            let msg = payload.downcast_ref::<String>().cloned()
                .or_else(|| payload.downcast_ref::<&str>().map(|s| (*s).to_string()))
                .unwrap_or_else(|| "panic".to_string());
            Err(panic_msg_to_error(&msg))
        }
    }
}

pub async fn call_typed<F, T>(fut: F) -> crate::Result<T>
where
    F: std::future::Future<Output = T>,
{
    use futures::FutureExt;
    use std::panic::AssertUnwindSafe;
    // boxed: a typed body awaiting another typed core (watchOrderBook -> watchOrderBookForSymbols)
    // would otherwise nest both state machines on the stack
    match AssertUnwindSafe(Box::pin(fut)).catch_unwind().await {
        Ok(v) => Ok(v),
        Err(payload) => {
            let msg = payload.downcast_ref::<String>().cloned()
                .or_else(|| payload.downcast_ref::<&str>().map(|s| (*s).to_string()))
                .unwrap_or_else(|| "panic".to_string());
            Err(panic_msg_to_error(&msg))
        }
    }
}

/// Mirrors TS `e instanceof <ClassName>`: panic payloads in the
/// transpiled tests are `Value::Str(format!("[{kind}] {message}"))`
/// (see `ExchangeError`'s `Display` impl), so the class name is whatever
/// sits between the first pair of square brackets. Matches the
/// expected-error-class names that broker-id and static-request tests
/// pass as `Value::Str("InvalidProxySettings")`.
pub fn is_instance(value: &Value, class: &Value) -> bool {
    let (msg, cls) = match (value, class) {
        (Value::Str(s), Value::Str(c)) => (s, c),
        _ => return false,
    };
    // Errors are stringified as `[Kind] message` (see ExchangeError's
    // Display). A direct `[cls]` hit covers the exact class and any
    // non-hierarchy class name.
    if msg.contains(&format!("[{cls}]")) {
        return true;
    }
    // Hierarchy-aware check: `[RateLimitExceeded]` IS-A `OperationFailed`.
    // Extract the actual class from the leading `[Kind]` and walk its
    // ancestor chain (errorHierarchy.ts) — without this, test_safe's
    // `is_instance(e, "OperationFailed")` retry/warn path never fires for
    // a rate-limit / network error and those get logged as failures.
    if let Some(actual) = extract_error_kind(msg) {
        let mut cur = error_parent(actual);
        while let Some(c) = cur {
            if c == cls.as_ref() {
                return true;
            }
            cur = error_parent(c);
        }
    }
    false
}

/// Extracts the class name from the leading `[Kind]` of an error message.
fn extract_error_kind(msg: &str) -> Option<&str> {
    let start = msg.find('[')? + 1;
    let end = msg[start..].find(']')? + start;
    Some(&msg[start..end])
}

/// Parent class in the CCXT error hierarchy (mirrors
/// `ts/src/base/errorHierarchy.ts`). `None` for `BaseError` / unknowns.
fn error_parent(class: &str) -> Option<&'static str> {
    Some(match class {
        // ExchangeError branch
        "ExchangeError" => "BaseError",
        "AuthenticationError" => "ExchangeError",
        "PermissionDenied" => "AuthenticationError",
        "AccountNotEnabled" => "PermissionDenied",
        "AccountSuspended" => "AuthenticationError",
        "ArgumentsRequired" => "ExchangeError",
        "BadRequest" => "ExchangeError",
        "BadSymbol" => "BadRequest",
        "OperationRejected" => "ExchangeError",
        "NoChange" => "OperationRejected",
        "MarginModeAlreadySet" => "NoChange",
        "MarketClosed" => "OperationRejected",
        "ManualInteractionNeeded" => "OperationRejected",
        "RestrictedLocation" => "OperationRejected",
        "InsufficientFunds" => "ExchangeError",
        "InvalidAddress" => "ExchangeError",
        "AddressPending" => "InvalidAddress",
        "InvalidOrder" => "ExchangeError",
        "OrderNotFound" => "InvalidOrder",
        "OrderNotCached" => "InvalidOrder",
        "OrderImmediatelyFillable" => "InvalidOrder",
        "OrderNotFillable" => "InvalidOrder",
        "DuplicateOrderId" => "InvalidOrder",
        "ContractUnavailable" => "InvalidOrder",
        "NotSupported" => "ExchangeError",
        "InvalidProxySettings" => "ExchangeError",
        "ExchangeClosedByUser" => "ExchangeError",
        // OperationFailed branch
        "OperationFailed" => "BaseError",
        "NetworkError" => "OperationFailed",
        "DDoSProtection" => "NetworkError",
        "RateLimitExceeded" => "NetworkError",
        "ExchangeNotAvailable" => "NetworkError",
        "OnMaintenance" => "ExchangeNotAvailable",
        "InvalidNonce" => "NetworkError",
        "ChecksumError" => "InvalidNonce",
        "RequestTimeout" => "NetworkError",
        "BadResponse" => "OperationFailed",
        "NullResponse" => "BadResponse",
        "CancelPending" => "OperationFailed",
        "UnsubscribeError" => "BaseError",
        _ => return None,
    })
}

// ── element access ───────────────────────────────────────────────────────────

pub fn get_value(obj: &Value, key: impl crate::value::ValueKey) -> Value {
    crate::value::get_value(obj, key)
}

/// Forge a `&mut Value` from a `&Value`. Used by the transpiler to
/// emit nested-key writes (`this.options['k1'][k2] = v` in TS) inside
/// `&self` parser methods like `bitstamp.parseCurrency` that accumulate
/// state into `self.options`. The naive `&mut self.options.clone()`
/// mutably borrows a temporary — the write never reaches `self.options`,
/// silently breaking the parser.
///
/// SAFETY: the caller must guarantee no concurrent readers of the same
/// `Value` exist. In CCXT's transpiled parsers the only reader is the
/// owning exchange (called sequentially from a single test or fetch),
/// so this is sound. Wraps the pointer cast in a function so the
/// `invalid_reference_casting` lint can be allowed in one place. Mirrors
/// `coerce_to_mut_unsafe` in `exchange_stubs.rs`.
#[allow(clippy::mut_from_ref, invalid_reference_casting)]
pub unsafe fn coerce_value_to_mut(v: &Value) -> &mut Value {
    let ptr = v as *const Value as *mut Value;
    &mut *ptr
}

/// ral-48e: the container a nested write hops through (`get_value_mut`): a `Value`, or a held `List` local.
pub trait MutHop { fn hop_mut<'a>(&'a mut self, key: &Value) -> &'a mut Value; }
impl MutHop for Value { fn hop_mut<'a>(&'a mut self, key: &Value) -> &'a mut Value { get_value_mut_boxed(self, key) } }
/// A held list hops an `Int` slot exactly as the `Value::Arr` arm (padded with `Null`); any other key reaches no slot,
/// so the write lands in a detached `Null` (the boxed arm handed the list itself back, where a keyed write is a no-op).
impl MutHop for crate::value::List {
    fn hop_mut<'a>(&'a mut self, key: &Value) -> &'a mut Value {
        match key {
            Value::Int(i) => {
                let idx = *i as usize;
                let a = Arc::make_mut(self);
                while a.len() <= idx { a.push(Value::Null); }
                &mut a[idx]
            }
            _ => Box::leak(Box::new(Value::Null)),
        }
    }
}

pub fn get_value_mut<'a, T: MutHop + ?Sized>(obj: &'a mut T, key: &Value) -> &'a mut Value {
    obj.hop_mut(key)
}

fn get_value_mut_boxed<'a>(obj: &'a mut Value, key: &Value) -> &'a mut Value {
    match (obj, key) {
        (Value::Dict(m), Value::Str(k)) => Arc::make_mut(m).entry(k.to_string()).or_insert(Value::Null),
        (Value::Arr(a), Value::Int(i)) => {
            let idx = *i as usize;
            let a = Arc::make_mut(a);
            while a.len() <= idx { a.push(Value::Null); }
            &mut a[idx]
        }
        (other, _) => other,
    }
}

/// ral-48b: the receiver of `add_element_to_object`: a boxed `Value`, a typed map local (`Dict`) or an optional one
/// (`Option<Dict>`). The map arms run the very hooks the boxed `Value::Dict` arm ran (book meta, ws subscriptions, ws
/// subscription fields, cache hashmap buckets) on the local's own handle, so a tagged map keeps its write-through.
pub trait AddTarget { fn add_element(&mut self, key: &Value, val: Value); }
impl AddTarget for Value {
    fn add_element(&mut self, key: &Value, val: Value) {
        match self {
            Value::Dict(m) => add_element_to_map(m, key, val),
            Value::Arr(a) => add_element_to_list(a, key, val),
            _ => {}
        }
    }
}
/// ral-50b: a typed list local (`List`) written at an index: the boxed `Value::Arr` arm (pads with `Null`; a non-integer
/// key writes nothing).
impl AddTarget for crate::value::List { fn add_element(&mut self, key: &Value, val: Value) { add_element_to_list(self, key, val) } }

fn add_element_to_list(a: &mut crate::value::List, key: &Value, val: Value) {
    if let Value::Int(i) = key {
        let idx = *i as usize;
        let a = Arc::make_mut(a);
        while a.len() <= idx { a.push(Value::Null); }
        a[idx] = val;
    }
}
impl AddTarget for crate::value::Dict { fn add_element(&mut self, key: &Value, val: Value) { add_element_to_map(self, key, val) } }
/// `None` is the boxed `Null` receiver: the write is skipped, as the helper skipped it.
impl AddTarget for Option<crate::value::Dict> {
    fn add_element(&mut self, key: &Value, val: Value) { if let Some(m) = self { add_element_to_map(m, key, val) } }
}

fn add_element_to_map(m: &mut crate::value::Dict, key: &Value, val: Value) {
    match key {
        Value::Str(k) => {
            if crate::value::try_book_meta_write(m, k, &val) { return; }
            // Persist to the live client AND update the local snapshot (see
            // set_value) so a read-back of client.subscriptions is coherent.
            crate::value::try_ws_subs_write(m, k, &val);
            crate::value::try_ws_sub_field_write(m, k, &val);
            // A write onto a tagged cache-hashmap bucket (`cache.hashmap[sym][id]
            // = order`) must reach the shared CACHE_STORE, not just this local
            // COW clone — mirrors the JS reference write.
            crate::value::try_cache_hashmap_write(m, k, &val);
            Arc::make_mut(m).insert(k.to_string(), val);
        }
        other => { Arc::make_mut(m).insert(stringify_simple(other), val); }
    }
}

/// `obj[key] = val`. ral-48b: `obj` is any `AddTarget` (a boxed `Value`, a `Dict` or `Option<Dict>` local), `key` any
/// `ValueKey` (a boxed `&Value` or a typed string), `val` anything that boxes into a `Value`.
pub fn add_element_to_object(obj: &mut impl AddTarget, key: impl crate::value::ValueKey, val: impl Into<Value>) {
    let val = val.into();
    key.with_key(|k| obj.add_element(k, val));
}

pub fn remove(obj: &mut Value, key: &Value) {
    match (obj, key) {
        (Value::Dict(m), Value::Str(k)) => {
            crate::value::try_ws_subs_remove(m, k);
            Arc::make_mut(m).shift_remove(k.as_ref());
        }
        (Value::Arr(a), Value::Int(i)) => {
            let idx = *i as usize;
            let a = Arc::make_mut(a);
            if idx < a.len() { a.remove(idx); }
        }
        _ => {}
    }
}

/// `Array.prototype.shift()` — removes and returns the first element.
/// Called as a free function from transpiled WS code (`shift(stored)`).
/// Returns `Value::Null` if the array is empty or the target isn't an
/// array.
pub fn shift(mut arr: Value) -> Value {
    if let Value::Arr(a) = &mut arr {
        let inner = Arc::make_mut(a);
        if !inner.is_empty() { return inner.remove(0); }
    }
    Value::Null
}

pub fn in_op(obj: &Value, key: &Value) -> bool {
    match (obj, key) {
        (Value::Dict(m), Value::Str(k)) => m.contains_key(k.as_ref()),
        (Value::Arr(a), v) => a.iter().any(|x| is_equal(x, v)),
        _ => false,
    }
}

/// Synthetic key that tags a live-subscriptions snapshot with its client URL
/// (see `try_ws_subs_write`). It must never surface to transpiled code that
/// enumerates `client.subscriptions` (upbit builds its subscribe frame from
/// those keys), so filter it out of key/value enumeration.
fn is_ws_internal_tag(k: &str) -> bool {
    k == "__ws_subs_url" || k == "__ws_sub_ref"
}

pub fn object_keys(v: &Value) -> Value {
    match v {
        Value::Dict(m) => Value::Array(
            m.keys().filter(|k| !is_ws_internal_tag(k))
                .map(|k| Value::Str(k.clone().into())).collect()),
        _ => Value::Array(vec![]),
    }
}

pub fn object_values(v: &Value) -> Value {
    match v {
        Value::Dict(m) => Value::Array(
            m.iter().filter(|(k, _)| !is_ws_internal_tag(k))
                .map(|(_, val)| val.clone()).collect()),
        _ => Value::Array(vec![]),
    }
}

pub fn get_array_length(v: &Value) -> Value {
    // Cache / order-book markers expose their rolling buffer via
    // `_data` / `_entries` — `cache.length` in TS refers to the
    // backing array, not the marker dict's keys. Look those up first
    // so `get_array_length(&cache)` reports the right number.
    if let Value::Dict(d) = v {
        if let Some(n) = crate::value::book_cache_len_of(d) {
            return Value::Int(n as i64);
        }
        if let Some(n) = crate::value::cache_len_of_marker(d) {
            return Value::Int(n as i64);
        }
        if d.contains_key("__sideKind") {
            return Value::Int(crate::value::side_entries_len(d) as i64);
        }
    }
    Value::Int(v.len() as i64)
}

// ── JSON ────────────────────────────────────────────────────────────────────

pub fn json_parse(v: &Value) -> Value {
    match v {
        Value::Str(s) => match serde_json::from_str::<serde_json::Value>(s) {
            Ok(j)  => Value::from_json(&j),
            Err(_) => Value::Null,
        },
        _ => Value::Null,
    }
}

/// Wraps every JSON object number VALUE in quotes, replicating CCXT's
/// `onJsonResponse` transform `responseBody.replace(/":([+.0-9eE-]+)([,}])/g, '":"$1"$2')`
/// used when `quoteJsonNumbers` is on (the default). This preserves big
/// integer ids and high-precision decimals as strings through parsing,
/// matching how the unified parsers (safeString/safeNumber/Precise)
/// expect to read them. Only object values (a number right after `":`
/// and right before `,` or `}`) are quoted — array elements are left
/// alone, mirroring the upstream regex. Byte-oriented so multi-byte
/// UTF-8 in the surrounding text is preserved.
pub fn quote_json_numbers(s: &str) -> String {
    let b = s.as_bytes();
    let n = b.len();
    let mut out: Vec<u8> = Vec::with_capacity(n + 16);
    let mut i = 0;
    while i < n {
        if b[i] == b'"' && i + 1 < n && b[i + 1] == b':' {
            out.push(b'"');
            out.push(b':');
            let start = i + 2;
            let mut j = start;
            while j < n && matches!(b[j], b'+' | b'.' | b'0'..=b'9' | b'e' | b'E' | b'-') {
                j += 1;
            }
            if j > start && j < n && (b[j] == b',' || b[j] == b'}') {
                out.push(b'"');
                out.extend_from_slice(&b[start..j]);
                out.push(b'"');
                out.push(b[j]);
                i = j + 1;
                continue;
            }
            i += 2;
            continue;
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8(out).unwrap_or_else(|_| s.to_string())
}

/// The operand of `json_stringify`: a `Value`, or a dict / list local (optional or not) lent by reference.
pub trait JsonOperand { fn to_json(self) -> serde_json::Value; }
impl JsonOperand for &Value { fn to_json(self) -> serde_json::Value { Value::to_json(self) } }
impl JsonOperand for &&Value { fn to_json(self) -> serde_json::Value { Value::to_json(self) } }
impl JsonOperand for &Vec<Value> { fn to_json(self) -> serde_json::Value { serde_json::Value::Array(self.iter().map(Value::to_json).collect()) } }
impl JsonOperand for &crate::value::Dict { fn to_json(self) -> serde_json::Value { Value::Dict(Arc::clone(self)).to_json() } }
impl JsonOperand for &crate::value::List { fn to_json(self) -> serde_json::Value { Value::Arr(Arc::clone(self)).to_json() } }
impl JsonOperand for &Option<crate::value::Dict> { fn to_json(self) -> serde_json::Value { Value::from(self).to_json() } }
impl JsonOperand for &Option<crate::value::List> { fn to_json(self) -> serde_json::Value { Value::from(self).to_json() } }

pub fn json_stringify(v: impl JsonOperand) -> Value {
    Value::Str(serde_json::to_string(&v.to_json()).unwrap_or_default().into())
}

// ── math ────────────────────────────────────────────────────────────────────

pub fn math_floor(v: &Value) -> Value {
    match as_f64(v) { Some(x) => Value::Float(x.floor()), None => Value::Null }
}
pub fn math_round(v: &Value) -> Value {
    match as_f64(v) { Some(x) => Value::Float(x.round()), None => Value::Null }
}
pub fn math_ceil(v: &Value) -> Value {
    match as_f64(v) { Some(x) => Value::Float(x.ceil()), None => Value::Null }
}

// ── misc ────────────────────────────────────────────────────────────────────

pub fn println_val(v: &Value) {
    println!("{v}");
}

/// Async equivalent of Promise.all — awaits all futures and collects results.
/// Currently a stub: takes a Value::Array and returns it unchanged.
pub async fn promise_all(v: &Value) -> Value {
    v.clone()
}

// ── variadic / array helpers ─────────────────────────────────────────────────

/// `get_arg(args, index, default)` — used by transpiled methods that accept
/// `params = []` variadic optional arguments.
pub fn get_arg(args: &[Value], idx: usize, default: Value) -> Value {
    // JS default parameters trigger on `undefined`, so `f(a, b)` and
    // `f(a, b, undefined, undefined)` both apply the declared defaults. The port
    // collapses `undefined`/`null` into `Value::Null`, and a caller may pass
    // any optional slot as an explicit `Null` (`request_typed` hands `sign`
    // `Null` headers and body). A plain `unwrap_or` would then hand an
    // override an explicit `Null` and clobber its own default (ndax
    // `parseOrderBook`'s priceKey=6/bidsKey='bids'), producing an empty book. So
    // when the slot is `Null` *and* a non-`Null` default is declared, honour the
    // default — matching JS. A `Null` default is unchanged (explicit `Null`
    // stays `Null`).
    match args.get(idx) {
        None => default,
        Some(Value::Null) if !matches!(default, Value::Null) => default,
        Some(v) => v.clone(),
    }
}

pub fn append_to_array(arr: &mut Value, v: Value) {
    if crate::value::try_book_cache_push(arr, &v) { return; }
    if let Value::Arr(a) = arr {
        Arc::make_mut(a).push(v);
    }
}

/// `obj[key].push(v)` — append to an array *field* of a dict in place. The
/// transpiled `dict['bids'].push(x)` otherwise lowers to
/// `append_to_array(&mut get_value(&dict, &key), x)`, whose `get_value` yields a
/// COW clone, so the push is lost (paradex's order-book inserts). Mutate the
/// field through the dict instead.
pub fn append_to_object_array(obj: &mut Value, key: &Value, v: Value) {
    // Registry-backed fields (a book's "cache") expose a live handle whose
    // append already reflects — route through it.
    let field = crate::get_value(obj, key);
    if crate::value::try_book_cache_push(&field, &v) {
        return;
    }
    // Plain array field: mutate through the dict (get_value would COW-clone).
    if let (Value::Dict(m), Value::Str(k)) = (obj, key) {
        let entry = Arc::make_mut(m).entry(k.to_string())
            .or_insert_with(|| Value::Array(Vec::new()));
        if let Value::Arr(a) = entry {
            Arc::make_mut(a).push(v);
        }
    }
}

/// Recursively deep-extend `base` with `over` (CCXT `deepExtend` semantics):
/// nested dicts are merged key-by-key rather than wholesale-replaced, and
/// `over`'s leaves win on conflict. Used by generated init() to merge a pro
/// Core's describe().options over the parent REST Core's — e.g. mexc's
/// options.timeframes is a flat `{1m: Min1}` in the pro block but a nested
/// `{spot, swap}` in REST; a shallow merge dropped one, breaking watchOHLCV's
/// interval lookup. Deep-merge yields the union both forms rely on.
pub fn deep_merge_dict(base: &Value, over: &Value) -> Value {
    match (base, over) {
        (Value::Dict(b), Value::Dict(o)) => {
            let mut out = (**b).clone();
            for (k, v) in o.iter() {
                let merged = match out.get(k) {
                    Some(existing) => deep_merge_dict(existing, v),
                    None => v.clone(),
                };
                out.insert(k.clone(), merged);
            }
            Value::Map(out)
        }
        _ => over.clone(),
    }
}

pub fn concat_arrays(a: &Value, b: &Value) -> Value {
    match (a, b) {
        (Value::Arr(x), Value::Arr(y)) => {
            let mut out = (**x).clone();
            out.extend(y.iter().cloned());
            Value::Array(out)
        }
        _ => Value::Array(vec![]),
    }
}

// ── error constructors – re-exported so transpiled code can call them ───────

pub use crate::exchange_errors::*;
pub use crate::precise::Precise;
pub use crate::value::{KeyRead, Rows};
pub use crate::pro::cache::{CacheShelves, CacheSlot, CacheStore};
pub use crate::pro::order_book::BookSlot;

// ── Math (TS Math.min/max/abs/pow) ──────────────────────────────────────────

#[allow(non_snake_case)]
pub mod Math {
    use super::Value;
    use super::{as_f64, as_i64, both_ints};
    // integer inputs to min/max/abs must stay integers (same contract as add/sub/mul above):
    // a Float result serializes as `10.0` in request JSON bodies, which servers
    // with strict integer fields reject (e.g. nado archive `limit: u32` -> HTTP 422),
    // which matches how the other language ports treat these three helpers
    pub fn min(a: &Value, b: &Value) -> Value {
        if both_ints(a, b) { return Value::Int(as_i64(a).unwrap().min(as_i64(b).unwrap())); }
        match (as_f64(a), as_f64(b)) { (Some(x), Some(y)) => Value::Float(x.min(y)), _ => Value::Null }
    }
    pub fn max(a: &Value, b: &Value) -> Value {
        if both_ints(a, b) { return Value::Int(as_i64(a).unwrap().max(as_i64(b).unwrap())); }
        match (as_f64(a), as_f64(b)) { (Some(x), Some(y)) => Value::Float(x.max(y)), _ => Value::Null }
    }
    pub fn abs(a: &Value) -> Value {
        // checked_abs so i64::MIN falls through to the float branch instead of
        // panicking on overflow, keeping the module's lenient no-panic contract
        if let Value::Int(n) = a { if let Some(v) = n.checked_abs() { return Value::Int(v); } }
        match as_f64(a) { Some(x) => Value::Float(x.abs()), None => Value::Null }
    }
    pub fn pow(a: &Value, b: &Value) -> Value {
        match (as_f64(a), as_f64(b)) { (Some(x), Some(y)) => Value::Float(x.powf(y)), _ => Value::Null }
    }
    pub fn floor(v: &Value) -> Value { super::math_floor(v) }
    pub fn round(v: &Value) -> Value { super::math_round(v) }
    pub fn ceil(v: &Value)  -> Value { super::math_ceil(v) }
    pub fn log(v: &Value) -> Value {
        match as_f64(v) { Some(x) => Value::Float(x.ln()), None => Value::Null }
    }
}

// Allow `Math.min(...)` style access through a Math singleton with method
// syntax (transpiler emits `Math.X(...)` which becomes `Math::X(...)` only
// if the rust transpiler picks up FullPropertyAccessReplacements). Post-
// processing in build/rustTranspiler.ts converts `Math.X(...)` to
// `crate::runtime::Math::X(...)`.

/// `join(array, separator)` — joins array elements into a string.
pub fn join(arr: &Value, sep: &Value) -> Value {
    let s = stringify_simple(sep);
    if let Value::Arr(a) = arr {
        let parts: Vec<String> = a.iter().map(stringify_simple).collect();
        Value::Str(parts.join(&s).into())
    } else { Value::Str(String::new().into()) }
}

/// Generic `.toString()` for Value.
pub fn to_string_val(v: &Value) -> Value {
    Value::Str(stringify_simple(v).into())
}

/// `parse_int(value)` — best-effort to integer.
pub fn parse_int(v: &Value) -> Value {
    match v {
        Value::Int(_)   => v.clone(),
        Value::Float(f) => Value::Int(*f as i64),
        Value::Str(s)   => s.trim().parse::<i64>().map(Value::Int).unwrap_or(Value::Null),
        _ => Value::Null,
    }
}

/// `parse_float(value)` — best-effort to float.
pub fn parse_float(v: &Value) -> Value {
    match v {
        Value::Float(_) => v.clone(),
        Value::Int(n)   => Value::Float(*n as f64),
        Value::Str(s)   => s.trim().parse::<f64>().map(Value::Float).unwrap_or(Value::Null),
        _ => Value::Null,
    }
}

/// `starts_with(haystack, prefix)` — true if Value haystack starts with prefix.
pub fn starts_with(haystack: &Value, prefix: &Value) -> bool {
    match (haystack, prefix) {
        (Value::Str(h), Value::Str(p)) => h.starts_with(p.as_ref()),
        _ => false,
    }
}

/// `ends_with(haystack, suffix)` — true if Value haystack ends with suffix.
pub fn ends_with(haystack: &Value, suffix: &Value) -> bool {
    match (haystack, suffix) {
        (Value::Str(h), Value::Str(s)) => h.ends_with(s.as_ref()),
        _ => false,
    }
}

/// `trim(s)` — string trim.
pub fn trim(v: &Value) -> Value {
    match v { Value::Str(s) => Value::Str(s.trim().to_string().into()), _ => Value::Null }
}

/// `contains(haystack, needle)` — substring check for `Value::Str`,
/// element check for `Value::Array`. Used by the transpiled tests
/// for `string.includes(...)` / `array.includes(...)` (the regex
/// transpiler rewrites both into this free function).
pub fn contains(haystack: &Value, needle: &Value) -> bool {
    match (haystack, needle) {
        (Value::Str(h), Value::Str(n))   => h.contains(n.as_ref()),
        (Value::Arr(a), n)             => a.iter().any(|el| is_equal(el, n)),
        _ => false,
    }
}

// ── Numeric / precision constants (mirrors decimal_to_precision.ts) ─────────

pub const TRUNCATE:  i64 = 0;
pub const ROUND:     i64 = 1;
pub const ROUND_UP:  i64 = 2;
pub const ROUND_DOWN: i64 = 3;
pub const DECIMAL_PLACES:       i64 = 2;
pub const SIGNIFICANT_DIGITS:   i64 = 3;
pub const TICK_SIZE: i64 = 4;
pub const NO_PADDING:           i64 = 5;
pub const PAD_WITH_ZERO:        i64 = 6;

/// `string_replace(s, old, new)` — string replacement.
pub fn string_replace(s: &Value, old: &Value, new_val: &Value) -> Value {
    match (s, old, new_val) {
        (Value::Str(s), Value::Str(o), Value::Str(n)) => Value::Str(s.replace(o.as_ref(), n.as_ref()).into()),
        _ => s.clone(),
    }
}

/// `split(s, delim)` — string split returning Value::Array of Value::Str.
pub fn split(s: &Value, delim: &Value) -> Value {
    match (s, delim) {
        (Value::Str(s), Value::Str(d)) => {
            Value::Array(s.split(d.as_ref()).map(|p| Value::Str(p.to_string().into())).collect())
        }
        _ => Value::Array(vec![]),
    }
}

/// `repeat(s, n)` — repeat string n times.
pub fn repeat(s: &Value, n: &Value) -> Value {
    let count = match as_i64(n) { Some(v) => v as usize, None => 0 };
    match s { Value::Str(s) => Value::Str(s.repeat(count).into()), _ => Value::Null }
}

/// RFC 4648 base32 decode (upper-case A–Z 2–7, `=` padding ignored). Unknown
/// characters (e.g. spaces already stripped by `totp`) are skipped.
fn base32_decode(s: &str) -> Vec<u8> {
    const ALPHA: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    let mut buf: u32 = 0;
    let mut bits: u32 = 0;
    let mut out = Vec::new();
    for c in s.bytes() {
        let up = c.to_ascii_uppercase();
        let val = match ALPHA.iter().position(|&x| x == up) {
            Some(v) => v as u32,
            None => continue,
        };
        buf = (buf << 5) | val;
        bits += 5;
        if bits >= 8 {
            bits -= 8;
            out.push((buf >> bits) as u8);
        }
    }
    out
}

/// `totp(secret)` — RFC 6238 time-based one-time password (HMAC-SHA1, 30s step,
/// 6 digits), mirroring `ts/src/base/functions/totp.ts`. The `secret` is a
/// base32 string (spaces allowed, as in "4TDV WOGO"). Returns `Value::Null` for
/// a non-string secret.
pub fn totp(secret: Value) -> Value {
    use hmac::{Hmac, Mac};
    use sha1::Sha1;
    let sec = match &secret {
        Value::Str(s) => s.replace(' ', ""),
        _ => return Value::Null,
    };
    let key = base32_decode(&sec);
    let epoch = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let counter: u64 = epoch / 30;
    let mut mac = match Hmac::<Sha1>::new_from_slice(&key) {
        Ok(m) => m,
        Err(_) => return Value::Null,
    };
    mac.update(&counter.to_be_bytes());
    let digest = mac.finalize().into_bytes(); // 20 bytes
    let offset = (digest[19] & 0x0f) as usize;
    let code = ((digest[offset] as u32 & 0x7f) << 24)
        | ((digest[offset + 1] as u32) << 16)
        | ((digest[offset + 2] as u32) << 8)
        | (digest[offset + 3] as u32);
    Value::Str(format!("{:06}", code % 1_000_000).into())
}

/// `encode(s)` — UTF-8 bytes of a string as a byte-array Value.
pub fn encode(s: Value) -> Value {
    match &s {
        Value::Str(st) => Value::Array(st.bytes().map(|b| Value::Int(b as i64)).collect()),
        Value::Arr(_) => s,
        _ => Value::Array(vec![]),
    }
}

/// Free-function `hash(data, algo, digest)` with a `'hex'` / `'base64'` digest (`base/functions/crypto.js`).
pub fn hash(data: Value, algo: Value, digest: Value) -> String {
    let dbytes = crate::exchange::value_to_bytes(&data);
    let a = match &algo { Value::Str(s) => s.as_ref(), _ => "sha256" };
    let dg = match &digest { Value::Str(s) => s.as_ref(), _ => "hex" };
    let raw = crate::exchange::hash_raw(&dbytes, a);
    match dg {
        "base64" => b64_encode(&raw),
        _        => crate::exchange::hex_encode(&raw),
    }
}

/// Free-function `hmac(data, secret, algo, digest)`.
pub fn hmac(data: Value, secret: Value, algo: Value, digest: Value) -> Value {
    let dbytes = crate::exchange::value_to_bytes(&data);
    let sbytes = crate::exchange::value_to_bytes(&secret);
    let a = match &algo { Value::Str(s) => s.as_ref(), _ => "sha256" };
    let dg = match &digest { Value::Str(s) => s.as_ref(), _ => "hex" };
    match crate::exchange::hmac_raw(&dbytes, &sbytes, a) {
        Some(raw) => crate::exchange::digest_value(&raw, dg),
        None => Value::Null,
    }
}

/// `crc32(string, signed)` — IEEE CRC-32. With `signed = true` the u32 is
/// reinterpreted as a signed 32-bit integer.
pub fn crc32(s: Value, signed: Value) -> Value {
    let bytes = crate::exchange::value_to_bytes(&s);
    let mut crc: u32 = 0xFFFF_FFFF;
    for &b in &bytes {
        crc ^= b as u32;
        for _ in 0..8 {
            crc = if crc & 1 != 0 { (crc >> 1) ^ 0xEDB8_8320 } else { crc >> 1 };
        }
    }
    crc = !crc;
    if matches!(signed, Value::Bool(true)) {
        Value::Int(crc as i32 as i64)
    } else {
        Value::Int(crc as i64)
    }
}

/// Minimal protobuf wire-format reader over a byte slice, sufficient to
/// decode mexc's `PushDataV3ApiWrapper` order-book frames.
struct PbReader<'a> {
    buf: &'a [u8],
    pos: usize,
}

impl<'a> PbReader<'a> {
    fn new(buf: &'a [u8]) -> Self {
        Self { buf, pos: 0 }
    }
    fn eof(&self) -> bool {
        self.pos >= self.buf.len()
    }
    /// Read a base-128 varint (LEB128, little-endian groups).
    fn read_varint(&mut self) -> u64 {
        let mut result: u64 = 0;
        let mut shift = 0u32;
        while self.pos < self.buf.len() && shift < 64 {
            let b = self.buf[self.pos];
            self.pos += 1;
            result |= ((b & 0x7f) as u64) << shift;
            if b & 0x80 == 0 {
                break;
            }
            shift += 7;
        }
        result
    }
    /// Read a tag → (field number, wire type).
    fn read_tag(&mut self) -> (u64, u8) {
        let t = self.read_varint();
        (t >> 3, (t & 7) as u8)
    }
    /// Read a length-delimited chunk (wire type 2).
    fn read_bytes(&mut self) -> &'a [u8] {
        let len = self.read_varint() as usize;
        let end = self.pos.saturating_add(len).min(self.buf.len());
        let s = &self.buf[self.pos..end];
        self.pos = end;
        s
    }
    /// Skip an unrecognised field by wire type.
    fn skip(&mut self, wire: u8) {
        match wire {
            0 => {
                self.read_varint();
            }
            1 => self.pos = self.pos.saturating_add(8).min(self.buf.len()),
            2 => {
                let len = self.read_varint() as usize;
                self.pos = self.pos.saturating_add(len).min(self.buf.len());
            }
            5 => self.pos = self.pos.saturating_add(4).min(self.buf.len()),
            _ => self.pos = self.buf.len(),
        }
    }
}

fn pb_string(b: &[u8]) -> Value {
    Value::Str(String::from_utf8_lossy(b).into_owned().into())
}

/// Decode a `Public*DepthV3ApiItem` — a `{ price, quantity }` pair.
fn pb_decode_depth_item(b: &[u8]) -> Value {
    let mut r = PbReader::new(b);
    let mut m: HashMap<String, Value> = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => {
                m.insert("price".to_string(), pb_string(r.read_bytes()));
            }
            (2, 2) => {
                m.insert("quantity".to_string(), pb_string(r.read_bytes()));
            }
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(m)
}

/// Decode a depth body (`PublicAggreDepthsV3Api` / `PublicIncreaseDepthsV3Api`
/// / `PublicLimitDepthsV3Api` — all share `asks`=1, `bids`=2, `eventType`=3).
fn pb_decode_depths(b: &[u8]) -> Value {
    let mut r = PbReader::new(b);
    let mut asks: Vec<Value> = Vec::new();
    let mut bids: Vec<Value> = Vec::new();
    let mut m: HashMap<String, Value> = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => asks.push(pb_decode_depth_item(r.read_bytes())),
            (2, 2) => bids.push(pb_decode_depth_item(r.read_bytes())),
            (3, 2) => {
                m.insert("eventType".to_string(), pb_string(r.read_bytes()));
            }
            (4, 2) => {
                m.insert("fromVersion".to_string(), pb_string(r.read_bytes()));
            }
            (5, 2) => {
                m.insert("toVersion".to_string(), pb_string(r.read_bytes()));
            }
            (_, wire) => r.skip(wire),
        }
    }
    m.insert("asks".to_string(), Value::List(asks));
    m.insert("bids".to_string(), Value::List(bids));
    Value::Map(m)
}

/// Decode a book-ticker body (`PublicBookTickerV3Api` / `PublicAggreBook
/// TickerV3Api` — bidPrice=1, bidQuantity=2, askPrice=3, askQuantity=4).
fn pb_decode_book_ticker(b: &[u8]) -> Value {
    let mut r = PbReader::new(b);
    let mut m: HashMap<String, Value> = HashMap::new();
    let fields = ["bidPrice", "bidQuantity", "askPrice", "askQuantity"];
    while !r.eof() {
        match r.read_tag() {
            (n @ 1..=4, 2) => {
                m.insert(fields[(n - 1) as usize].to_string(), pb_string(r.read_bytes()));
            }
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(m)
}

/// Decode a deal item (`PublicDealsV3ApiItem` / `PublicAggreDealsV3ApiItem` —
/// price=1, quantity=2, tradeType=3 (varint), time=4 (varint)).
fn pb_decode_deal_item(b: &[u8]) -> Value {
    let mut r = PbReader::new(b);
    let mut m: HashMap<String, Value> = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { m.insert("price".to_string(), pb_string(r.read_bytes())); }
            (2, 2) => { m.insert("quantity".to_string(), pb_string(r.read_bytes())); }
            (3, 0) => { m.insert("tradeType".to_string(), Value::Int(r.read_varint() as i64)); }
            (4, 0) => { m.insert("time".to_string(), Value::Int(r.read_varint() as i64)); }
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(m)
}

/// Decode a deals body (`PublicDealsV3Api` / `PublicAggreDealsV3Api` —
/// deals=1 (repeated), eventType=2).
fn pb_decode_deals(b: &[u8]) -> Value {
    let mut r = PbReader::new(b);
    let mut deals: Vec<Value> = Vec::new();
    let mut m: HashMap<String, Value> = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => deals.push(pb_decode_deal_item(r.read_bytes())),
            (2, 2) => { m.insert("eventType".to_string(), pb_string(r.read_bytes())); }
            (_, wire) => r.skip(wire),
        }
    }
    m.insert("deals".to_string(), Value::List(deals));
    Value::Map(m)
}

/// Decode a spot-kline body (`PublicSpotKlineV3Api`).
fn pb_decode_spot_kline(b: &[u8]) -> Value {
    let mut r = PbReader::new(b);
    let mut m: HashMap<String, Value> = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { m.insert("interval".to_string(), pb_string(r.read_bytes())); }
            (2, 0) => { m.insert("windowStart".to_string(), Value::Int(r.read_varint() as i64)); }
            (3, 2) => { m.insert("openingPrice".to_string(), pb_string(r.read_bytes())); }
            (4, 2) => { m.insert("closingPrice".to_string(), pb_string(r.read_bytes())); }
            (5, 2) => { m.insert("highestPrice".to_string(), pb_string(r.read_bytes())); }
            (6, 2) => { m.insert("lowestPrice".to_string(), pb_string(r.read_bytes())); }
            (7, 2) => { m.insert("volume".to_string(), pb_string(r.read_bytes())); }
            (8, 2) => { m.insert("amount".to_string(), pb_string(r.read_bytes())); }
            (9, 0) => { m.insert("windowEnd".to_string(), Value::Int(r.read_varint() as i64)); }
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(m)
}

/// Decode mexc's `PushDataV3ApiWrapper` protobuf frame into the same shape
/// protobufjs' `.toJSON()` produces, so the ported handlers read it unchanged.
/// Wires the public order-book (depth), book-ticker, deals and kline bodies.
pub fn decode_mexc_push_data(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut m: HashMap<String, Value> = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => {
                m.insert("channel".to_string(), pb_string(r.read_bytes()));
            }
            (3, 2) => {
                m.insert("symbol".to_string(), pb_string(r.read_bytes()));
            }
            (4, 2) => {
                m.insert("symbolId".to_string(), pb_string(r.read_bytes()));
            }
            (5, 0) => {
                m.insert("createTime".to_string(), Value::Int(r.read_varint() as i64));
            }
            (6, 0) => {
                m.insert("sendTime".to_string(), Value::Int(r.read_varint() as i64));
            }
            (302, 2) => {
                m.insert("publicIncreaseDepths".to_string(), pb_decode_depths(r.read_bytes()));
            }
            (303, 2) => {
                m.insert("publicLimitDepths".to_string(), pb_decode_depths(r.read_bytes()));
            }
            (313, 2) => {
                m.insert("publicAggreDepths".to_string(), pb_decode_depths(r.read_bytes()));
            }
            (301, 2) => {
                m.insert("publicDeals".to_string(), pb_decode_deals(r.read_bytes()));
            }
            (314, 2) => {
                m.insert("publicAggreDeals".to_string(), pb_decode_deals(r.read_bytes()));
            }
            (305, 2) => {
                m.insert("publicBookTicker".to_string(), pb_decode_book_ticker(r.read_bytes()));
            }
            (315, 2) => {
                m.insert("publicAggreBookTicker".to_string(), pb_decode_book_ticker(r.read_bytes()));
            }
            (308, 2) => {
                m.insert("publicSpotKline".to_string(), pb_decode_spot_kline(r.read_bytes()));
            }
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(m)
}

/// `rsa(message, key, hash)` - RSA PKCS#1 v1.5 signature, returned as standard
/// base64. Accepts unencrypted PKCS#1/PKCS#8 PEM and sha256/sha384/sha512.
/// Invalid inputs and signing failures use the runtime's typed error convention.
pub fn rsa(message: Value, key: Value, hash: Value) -> String {
    use rsa::RsaPrivateKey;
    use rsa::pkcs1::DecodeRsaPrivateKey;
    use rsa::pkcs8::DecodePrivateKey;
    use rsa::pkcs1v15::SigningKey;
    use rsa::signature::{SignatureEncoding, Signer};

    let bad = |why: &str| -> ! {
        panic!("{}", crate::exchange_errors::bad_request(
            Value::Str(format!("rsa: {why}").into())));
    };
    let algo = match &hash {
        Value::Null => "sha256",
        Value::Str(s) if matches!(s.as_ref(), "sha256" | "sha384" | "sha512") => s.as_ref(),
        _ => panic!("{}", crate::exchange_errors::not_supported(
            Value::Str("rsa: supported hashes are sha256, sha384 and sha512".into()))),
    };
    let bytes = |value: &Value| -> Vec<u8> {
        match value {
            Value::Str(s) => s.as_bytes().to_vec(),
            Value::Arr(values) => values.iter().map(|value| match value {
                Value::Int(n) if (0..=255).contains(n) => *n as u8,
                _ => bad("message and key byte arrays must contain integers in 0..=255"),
            }).collect(),
            _ => bad("message and key must be strings or byte arrays"),
        }
    };
    let msg = bytes(&message);
    let pem = String::from_utf8(bytes(&key))
        .unwrap_or_else(|_| bad("private key PEM must be UTF-8"));
    let pk = RsaPrivateKey::from_pkcs1_pem(pem.trim())
        .or_else(|_| RsaPrivateKey::from_pkcs8_pem(pem.trim()))
        .unwrap_or_else(|_| bad("invalid or unsupported private key; expected unencrypted RSA PKCS#1 or PKCS#8 PEM"));
    let sig = match algo {
        "sha384" => SigningKey::<sha2::Sha384>::new(pk).try_sign(&msg),
        "sha512" => SigningKey::<sha2::Sha512>::new(pk).try_sign(&msg),
        _ => SigningKey::<sha2::Sha256>::new(pk).try_sign(&msg),
    }.unwrap_or_else(|_| bad("PKCS#1 v1.5 signing failed for the selected hash and key"));
    b64_encode(&sig.to_bytes())
}

/// `ecdsa(message, secret, curve, preHash)` — secp256k1 ECDSA signature
/// with public-key recovery. Returns `{r, s, v}` (hex r/s, integer
/// recovery id). `message` is a hex digest (already hashed) unless
/// `preHash` names a hash algorithm to apply first.
pub fn ecdsa(message: Value, secret: Value, _curve: Value, pre_hash: Value) -> crate::value::Dict {
    use k256::ecdsa::SigningKey;
    let empty = || std::sync::Arc::new(indexmap::IndexMap::new());
    let msg_s = match &message { Value::Str(s) => s.trim_start_matches("0x").to_string(), _ => return empty() };
    let sk_s  = match &secret  { Value::Str(s) => s.trim_start_matches("0x").to_string(), _ => return empty() };
    let sk_bytes = match crate::exchange::hex_decode(&sk_s) { Some(b) => b, None => return empty() };
    // The 32-byte digest to sign.
    let digest: Vec<u8> = match &pre_hash {
        Value::Str(algo) => crate::exchange::hash_raw(
            &crate::exchange::value_to_bytes(&message), algo),
        _ => match crate::exchange::hex_decode(&msg_s) { Some(b) => b, None => return empty() },
    };
    let sk = match SigningKey::from_slice(&sk_bytes) { Ok(k) => k, Err(_) => return empty() };
    let (sig, recid) = match sk.sign_prehash_recoverable(&digest) {
        Ok(x) => x,
        Err(_) => return empty(),
    };
    let bytes = sig.to_bytes(); // 64 bytes: r || s, low-S normalized
    let mut m = indexmap::IndexMap::new();
    m.insert("r".to_string(), Value::Str(crate::exchange::hex_encode(&bytes[0..32]).into()));
    m.insert("s".to_string(), Value::Str(crate::exchange::hex_encode(&bytes[32..64]).into()));
    m.insert("v".to_string(), Value::Int(recid.to_byte() as i64));
    std::sync::Arc::new(m)
}

/// Strip PEM armor (`-----BEGIN…-----` / `-----END…-----`) and base64-decode the
/// body to DER bytes. Returns the input's raw base64 decode if there is no armor.
fn pem_to_der(pem: &str) -> Vec<u8> {
    use base64::{engine::general_purpose::STANDARD, Engine as _};
    let body: String = pem
        .lines()
        .filter(|l| !l.starts_with("-----"))
        .collect::<Vec<_>>()
        .join("");
    STANDARD.decode(body.trim()).unwrap_or_default()
}

/// `eddsa(request, secret, curve)` — Ed25519 signature, mirroring
/// `ts/src/base/functions/crypto.ts`. `request` is the message (already-bytes
/// `Value::Arr` as produced by `encode(...)`, or a hex/utf8 string); `secret` is
/// either a 32-byte raw seed string or a base64/PEM PKCS#8 key (seed at DER
/// offset 16). Returns the standard-base64 signature. Fails loudly (NotSupported
/// panic) rather than returning an empty/invalid signature.
pub fn eddsa(request: impl Into<Value>, secret: impl Into<Value>, _curve: Value) -> String {
    use ed25519_dalek::{Signer, SigningKey};
    let bad = |why: &str| -> ! {
        panic!("{}", crate::exchange_errors::not_supported(
            Value::Str(format!("eddsa: {why}").into())));
    };
    let msg: Vec<u8> = match &request.into() {
        request @ Value::Arr(_) => crate::exchange::value_to_bytes(request),
        Value::Str(s) => {
            let t = s.trim_start_matches("0x");
            crate::exchange::hex_decode(t).unwrap_or_else(|| s.as_bytes().to_vec())
        }
        _ => bad("request must be bytes or a string"),
    };
    // The seed (32 bytes) comes in as either raw bytes (`Value::Arr`, e.g.
    // pacifica's base58-decoded key sliced to 32), a 32-char raw string, or a
    // base64/PEM PKCS#8 key (seed at DER offset 16).
    let seed: [u8; 32] = match &secret.into() {
        secret @ Value::Arr(_) => {
            let b = crate::exchange::value_to_bytes(secret);
            if b.len() >= 32 { b[..32].try_into().unwrap() } else { bad("seed shorter than 32 bytes") }
        }
        Value::Str(sec_s) if sec_s.len() == 32 => {
            sec_s.as_bytes().try_into().unwrap()
        }
        Value::Str(sec_s) => {
            let der = pem_to_der(sec_s);
            if der.len() >= 48 {
                der[16..48].try_into().unwrap()
            } else if der.len() >= 32 {
                der[der.len() - 32..].try_into().unwrap()
            } else {
                bad("secret is not a 32-byte seed or a decodable PKCS#8 key");
            }
        }
        _ => bad("secret must be a string or byte array"),
    };
    let sk = SigningKey::from_bytes(&seed);
    let sig = sk.sign(&msg);
    b64_encode(&sig.to_bytes())
}

/// Standard base64.
fn b64_encode(data: &[u8]) -> String {
    use base64::{engine::general_purpose::STANDARD, Engine as _};
    STANDARD.encode(data)
}

/// URL-safe base64, no padding (the `urlencodeBase64` of CCXT).
fn b64url_encode(data: &[u8]) -> String {
    use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
    URL_SAFE_NO_PAD.encode(data)
}

/// `jwt(request, secret, algorithm, isRsa, opts)` — JSON Web Token.
/// HS256 (HMAC) or RS256 (RSA), signing `header.payload`.
pub fn jwt(request: impl Into<Value>, secret: impl Into<Value>, algorithm: Value, is_rsa: Value, _opts: Value) -> String {
    let rsa_mode = matches!(is_rsa, Value::Bool(true));
    let bits = match algorithm.as_str() {
        Some("sha512") => "512",
        Some("sha384") => "384",
        _ => "256",
    };
    let alg = format!("{}{}", if rsa_mode { "RS" } else { "HS" }, bits);
    // Header keys must be in a fixed order — build the JSON literally.
    let header = format!("{{\"alg\":\"{alg}\",\"typ\":\"JWT\"}}");
    let payload = serde_json::to_string(&request.into().to_json()).unwrap_or_else(|_| "{}".to_string());
    let token = format!("{}.{}",
        b64url_encode(header.as_bytes()),
        b64url_encode(payload.as_bytes()));
    // Signature: standard base64 from rsa()/hmac(), then made URL-safe.
    let sig_std: String = if rsa_mode {
        rsa(Value::Str(token.clone().into()), secret.into(), algorithm)
    } else {
        match hmac(encode(Value::Str(token.clone().into())), secret.into(), algorithm,
                   Value::Str("base64".into())) {
            Value::Str(s) => s.to_string(),
            _ => String::new(),
        }
    };
    let sig_url = sig_std.replace('+', "-").replace('/', "_")
        .trim_end_matches('=').to_string();
    format!("{token}.{sig_url}")
}

/// `replace_str(s, old, new)` — string replacement, alias for string_replace.
pub fn replace_str(s: &Value, old: &Value, new_val: &Value) -> Value {
    string_replace(s, old, new_val)
}

/// `replace_all_str(s, old, new)` — replace every occurrence (TS String.replaceAll).
pub fn replace_all_str(s: &Value, old: &Value, new_val: &Value) -> Value {
    let (Value::Str(sv), Value::Str(ov), Value::Str(nv)) = (s, old, new_val) else {
        return s.clone();
    };
    Value::Str(sv.replace(ov.as_ref(), nv.as_ref()).into())
}

/// `Date.now()` — current Unix time in milliseconds.
pub fn date_now() -> Value {
    let ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0);
    Value::Int(ms)
}

/// `pad_start(s, len, pad)` / `pad_end` — left/right pad strings.
pub fn pad_start(s: &Value, len: &Value, pad: &Value) -> Value {
    let target = match as_i64(len) { Some(v) => v as usize, None => 0 };
    let p = match pad { Value::Str(p) => p.clone(), _ => " ".to_string().into() };
    match s {
        Value::Str(sv) => {
            if sv.chars().count() >= target { Value::Str(sv.clone()) }
            else {
                let need = target - sv.chars().count();
                Value::Str(format!("{}{}", p.repeat((need / p.chars().count().max(1)).max(1)), sv).into())
            }
        }
        _ => Value::Null,
    }
}

pub fn pad_end(s: &Value, len: &Value, pad: &Value) -> Value {
    let target = match as_i64(len) { Some(v) => v as usize, None => 0 };
    let p = match pad { Value::Str(p) => p.clone(), _ => " ".to_string().into() };
    match s {
        Value::Str(sv) => {
            if sv.chars().count() >= target { Value::Str(sv.clone()) }
            else {
                let need = target - sv.chars().count();
                Value::Str(format!("{}{}", sv, p.repeat((need / p.chars().count().max(1)).max(1))).into())
            }
        }
        _ => Value::Null,
    }
}

/// `to_fixed(x, digits)` — JS `Number.prototype.toFixed`: format a number
/// with a fixed number of decimal places, returned as a string.
pub fn to_fixed(x: &Value, digits: &Value) -> Value {
    let d = match as_i64(digits) { Some(v) => v.max(0) as usize, None => 0 };
    let n = match x {
        Value::Int(i) => *i as f64,
        Value::Float(f) => *f,
        Value::Str(s) => s.trim().parse::<f64>().unwrap_or(0.0),
        _ => 0.0,
    };
    Value::Str(format!("{:.*}", d, n).into())
}

// ── Value helpers used by transpiled code in HashMap-construction blocks ─────

#[cfg(test)]
mod ral48b_add_target_tests {
    use super::*;
    use crate::value::Dict;

    fn map(pairs: &[(&str, i64)]) -> HashMap<String, Value> {
        pairs.iter().map(|(k, v)| (k.to_string(), Value::Int(*v))).collect()
    }

    /// A typed `Dict` / `Option<Dict>` receiver writes exactly what the boxed `Value::Dict` receiver wrote, for a string
    /// key, a typed string key, a non-string key and a `None` receiver (skipped, as the boxed `Null` was).
    #[test]
    fn ral48b_add_target_typed_maps_write_like_the_boxed_map() {
        for key in [Value::Str("a".into()), Value::Str("new".into()), Value::Int(3), Value::Null] {
            let mut boxed = Value::Dict(Arc::new(map(&[("a", 1)])));
            let mut typed: Dict = Arc::new(map(&[("a", 1)]));
            let mut opt: Option<Dict> = Some(Arc::new(map(&[("a", 1)])));
            add_element_to_object(&mut boxed, &key, Value::Int(9));
            add_element_to_object(&mut typed, &key, 9i64);
            add_element_to_object(&mut opt, &key, Value::Int(9));
            assert_eq!(Value::Dict(typed), boxed);
            assert_eq!(opt.map(Value::Dict).unwrap_or(Value::Null), boxed);
        }
        let mut typed: Dict = Arc::new(map(&[]));
        add_element_to_object(&mut typed, "k", Value::Int(1));
        add_element_to_object(&mut typed, Some("j"), Value::Int(2));
        assert_eq!(Value::Dict(typed), Value::Dict(Arc::new(map(&[("k", 1), ("j", 2)]))));
        let mut none: Option<Dict> = None;
        let mut null = Value::Null;
        add_element_to_object(&mut none, "k", Value::Int(1));
        add_element_to_object(&mut null, "k", Value::Int(1));
        assert!(none.is_none());
        assert_eq!(null, Value::Null);
    }

    /// The `Dict` arm writes through the local's own handle: a shared map copies on write, the other holder keeps the old
    /// map, the very copy-on-write the boxed arm made; a list receiver still writes its index.
    #[test]
    fn ral48b_add_target_copy_on_write_and_list_index() {
        let shared: Dict = Arc::new(map(&[("a", 1)]));
        let mut typed = Arc::clone(&shared);
        add_element_to_object(&mut typed, "b", Value::Int(2));
        assert_eq!(shared.len(), 1);
        assert_eq!(typed.get("b"), Some(&Value::Int(2)));
        let mut list = Value::Arr(Arc::new(vec![Value::Int(0)]));
        add_element_to_object(&mut list, &Value::Int(2), Value::Int(5));
        assert_eq!(list, Value::Arr(Arc::new(vec![Value::Int(0), Value::Null, Value::Int(5)])));
    }
}

#[cfg(test)]
mod ral50b_add_target_list_tests {
    // ral-50b: `xs[i] = v` on a typed `List` local writes exactly what the boxed `Value::Arr` receiver wrote.
    use super::*;
    fn rows() -> crate::value::List { Arc::new(vec![Value::Int(0), Value::Int(1)]) }
    #[test]
    fn ral50b_list_target_writes_like_the_boxed_list() {
        for key in [Value::Int(0), Value::Int(1), Value::Int(4), Value::Str("a".into()), Value::Null] {
            let mut typed = rows();
            let mut boxed = Value::Arr(rows());
            add_element_to_object(&mut typed, &key, Value::Int(9));
            add_element_to_object(&mut boxed, &key, Value::Int(9));
            assert_eq!(Value::Arr(typed), boxed);
        }
        let shared = rows();
        let mut typed = Arc::clone(&shared);
        add_element_to_object(&mut typed, &Value::Int(0), Value::Int(7));
        assert_eq!(shared[0], Value::Int(0));
        assert_eq!(typed[0], Value::Int(7));
    }
}

#[cfg(test)]
mod list_hop_tests {
    // ral-48e: `xs[i]['k'] = v` on a held `List` local hops the slot as the boxed `Value::Arr` did.
    use super::*;
    fn rows() -> crate::value::List { Arc::new(vec![Value::from(HashMap::<String, Value>::new()), Value::Int(3)]) }
    #[test]
    fn list_hop_matches_the_boxed_hop() {
        for k in [0i64, 1, 4] {
            let mut typed = rows();
            add_element_to_object(get_value_mut(&mut typed, &Value::Int(k)), &Value::Str("k".into()), Value::Bool(true));
            let mut boxed = Value::Arr(rows());
            add_element_to_object(get_value_mut(&mut boxed, &Value::Int(k)), &Value::Str("k".into()), Value::Bool(true));
            assert_eq!(Value::Arr(typed), boxed);
        }
        let mut typed = rows();
        add_element_to_object(get_value_mut(&mut typed, &Value::Str("x".into())), &Value::Str("k".into()), Value::Int(1));
        let mut boxed = Value::Arr(rows());
        add_element_to_object(get_value_mut(&mut boxed, &Value::Str("x".into())), &Value::Str("k".into()), Value::Int(1));
        assert_eq!(Value::Arr(typed), boxed);
    }
}
