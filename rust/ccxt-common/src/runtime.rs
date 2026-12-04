// Runtime helpers used by transpiled Rust code.
//
// The ast-transpiler emits code for Value-shaped containers and operations,
// `add_element_to_object(&mut obj, &key, val)`, etc. — a Value-only "duck-typed" runtime,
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

/// `as_f64` for the typed `in_array` needles (numbers, numeric strings and bools read as a number).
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

pub fn stringify_param(v: &Value) -> String { stringify_simple(v) }

fn stringify_simple(v: &Value) -> String {
    match v {
        Value::Str(s)   => s.to_string(),
        Value::Int(n)   => n.to_string(),
        Value::Float(f) => f.to_string(),
        Value::Bool(b)  => b.to_string(),
        Value::Null     => "null".to_string(),
        // Precise sentinel — { integer, decimals, __precise: true }.
        // Reconstruct the decimal representation so the text is the
        // expected number string (phemex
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

// ── comparisons ─────────────────────────────────────────────────────────────

/// The dict / list a map holds under `key`, read by reference: the shared container for a dict / list
/// value, an empty one for a missing key or any other value.
pub trait KeyDictRead {
    fn key_dict(&self, key: &str) -> crate::value::Dict;
    fn key_list(&self, key: &str) -> crate::value::List;
}
impl KeyDictRead for HashMap<String, Value> {
    fn key_dict(&self, key: &str) -> crate::value::Dict { if let Some(Value::Dict(m)) = self.get(key) { Arc::clone(m) } else { Arc::default() } }
    fn key_list(&self, key: &str) -> crate::value::List { if let Some(Value::Arr(a)) = self.get(key) { Arc::clone(a) } else { Arc::default() } }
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

// ── element access ───────────────────────────────────────────────────────────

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
pub unsafe fn coerce_value_to_mut<T>(v: &T) -> &mut T {
    let ptr = v as *const T as *mut T;
    &mut *ptr
}





// ── JSON ────────────────────────────────────────────────────────────────────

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
pub trait JsonOperand { fn into_json(self) -> serde_json::Value; }
impl JsonOperand for &Value { fn into_json(self) -> serde_json::Value { serde_json::Value::from(self) } }
impl JsonOperand for &&Value { fn into_json(self) -> serde_json::Value { serde_json::Value::from(*self) } }
impl JsonOperand for &Vec<Value> { fn into_json(self) -> serde_json::Value { serde_json::Value::Array(self.iter().map(serde_json::Value::from).collect()) } }
impl JsonOperand for &crate::value::Dict { fn into_json(self) -> serde_json::Value { serde_json::Value::from(&Value::Dict(Arc::clone(self))) } }
impl JsonOperand for &crate::value::List { fn into_json(self) -> serde_json::Value { serde_json::Value::from(&Value::Arr(Arc::clone(self))) } }
impl JsonOperand for &Option<crate::value::Dict> { fn into_json(self) -> serde_json::Value { serde_json::Value::from(&Value::from(self)) } }
impl JsonOperand for &Option<crate::value::List> { fn into_json(self) -> serde_json::Value { serde_json::Value::from(&Value::from(self)) } }

pub fn json_stringify(v: impl JsonOperand) -> Value {
    Value::Str(serde_json::to_string(&v.into_json()).unwrap_or_default().into())
}

// ── variadic / array helpers ─────────────────────────────────────────────────

/// `get_arg(args, index, default)` — used by transpiled methods that accept
/// `params = []` variadic optional arguments.
/// Takes owned (`&[Value]`) or lent (`&[&Value]`) slots.
pub fn get_arg<T: std::borrow::Borrow<Value>>(args: &[T], idx: usize, default: Value) -> Value {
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
    match args.get(idx).map(std::borrow::Borrow::borrow) {
        None => default,
        Some(Value::Null) if !matches!(default, Value::Null) => default,
        Some(v) => v.clone(),
    }
}

/// The optional `params` slot as a map: the dict it holds, else the empty map for an absent, `Null` or non-map slot.
pub fn get_arg_dict<T: std::borrow::Borrow<Value>>(args: &[T], idx: usize) -> crate::value::Dict {
    match args.get(idx).map(std::borrow::Borrow::borrow) { Some(Value::Dict(m)) => Arc::clone(m), _ => crate::value::Dict::default() }
}

// ── error constructors – re-exported so transpiled code can call them ───────

pub use crate::exchange_errors::*;
pub use crate::precise::Precise;
pub use crate::value::{KeyRead, Rows};
pub use crate::pro::cache::{CacheShelves, CacheSlot, CacheStore};
pub use crate::pro::order_book::BookSlot;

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

/// Standard base64.
fn b64_encode(data: &[u8]) -> String {
    use base64::{engine::general_purpose::STANDARD, Engine as _};
    STANDARD.encode(data)
}


