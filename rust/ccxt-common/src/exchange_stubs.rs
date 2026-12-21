// Hand-written methods that are ABOVE the
// `METHODS BELOW THIS LINE ARE TRANSPILED FROM TYPESCRIPT` marker in
// `ts/src/base/Exchange.ts`. These are TS class-field aliases that bind
// imported free functions (`safeValue = safeValue;` etc.) — they aren't
// transpiled, so we implement them by hand here.
//
// Signature convention to match the transpiler's call shape:
//
//   pub fn name(&self, arg1: Value, arg2: Value, optional_args: &[Value]) -> Value
//
// The call-site post-processor in `build/rustTranspiler.ts` wraps trailing
// args (defaults) into the `&[Value]` slice so `self.safe_value(obj, key)`
// becomes `self.safe_value(obj, key, &[])` and `self.safe_value(obj, key, d)`
// becomes `self.safe_value(obj, key, &[d])`.

#![allow(non_snake_case, dead_code, unused_variables)]

use crate::exchange::Exchange;
use crate::{ExchangeError, Value};
use crate::value::ScalarRef;
use chrono::{Datelike, TimeZone, Utc};
use indexmap::IndexMap as HashMap;
use std::sync::Arc;

/// The needle of `in_array`: a `Value` (as before), or a typed string / integer local lent as is, so the transpiled
/// code passes it without boxing or copying it. Same kind compares the payload, otherwise both sides are read as a number.
pub trait InArrayNeedle {
    fn needle_eq(&self, x: &Value) -> bool;
}
impl InArrayNeedle for Value {
    fn needle_eq(&self, x: &Value) -> bool {
        match self {
            Value::Null => matches!(x, Value::Null),
            Value::Bool(b) => b.needle_eq(x),
            Value::Int(n) => n.needle_eq(x),
            Value::Float(f) => f.needle_eq(x),
            Value::Str(s) => (**s).needle_eq(x),
            _ => false,
        }
    }
}
impl InArrayNeedle for bool {
    fn needle_eq(&self, x: &Value) -> bool {
        match x {
            Value::Bool(y) => y == self,
            _ => x.as_f64() == Some(if *self { 1.0 } else { 0.0 }),
        }
    }
}
impl InArrayNeedle for f64 {
    fn needle_eq(&self, x: &Value) -> bool {
        match x {
            Value::Float(y) => y == self,
            _ => x.as_f64() == Some(*self),
        }
    }
}
impl InArrayNeedle for str {
    fn needle_eq(&self, x: &Value) -> bool {
        match x {
            Value::Str(y) => y.as_ref() == self,
            _ => matches!((x.as_f64(), self.parse::<f64>().ok()), (Some(a), Some(b)) if a == b),
        }
    }
}
impl InArrayNeedle for String {
    fn needle_eq(&self, x: &Value) -> bool { self.as_str().needle_eq(x) }
}
impl InArrayNeedle for Option<String> {
    fn needle_eq(&self, x: &Value) -> bool { match self { Some(s) => s.as_str().needle_eq(x), None => matches!(x, Value::Null) } }
}
impl InArrayNeedle for i64 {
    fn needle_eq(&self, x: &Value) -> bool {
        match x {
            Value::Int(y) => y == self,
            _ => x.as_f64() == Some(*self as f64),
        }
    }
}
impl InArrayNeedle for Option<i64> {
    fn needle_eq(&self, x: &Value) -> bool { match self { Some(n) => n.needle_eq(x), None => matches!(x, Value::Null) } }
}
impl<T: InArrayNeedle + ?Sized> InArrayNeedle for &T {
    fn needle_eq(&self, x: &Value) -> bool { (**self).needle_eq(x) }
}

/// The container `in_array` / `is_empty` only read: a `Value` or a typed list/map, by value or lent.
/// `any_item` tests list items (anything else holds none); `container_empty` is Null or an empty list/map.
pub trait ContainerArg {
    fn any_item(&self, f: &mut dyn FnMut(&Value) -> bool) -> bool;
    fn container_empty(&self) -> bool;
}
impl ContainerArg for Value {
    fn any_item(&self, f: &mut dyn FnMut(&Value) -> bool) -> bool { matches!(self, Value::Arr(a) if a.iter().any(|x| f(x))) }
    fn container_empty(&self) -> bool { matches!(self, Value::Null) || self.as_array().is_some_and(Vec::is_empty) || self.as_map().is_some_and(HashMap::is_empty) }
}
impl ContainerArg for Vec<Value> {
    fn any_item(&self, f: &mut dyn FnMut(&Value) -> bool) -> bool { self.iter().any(|x| f(x)) }
    fn container_empty(&self) -> bool { self.is_empty() }
}
impl ContainerArg for [Value] {
    fn any_item(&self, f: &mut dyn FnMut(&Value) -> bool) -> bool { self.iter().any(|x| f(x)) }
    fn container_empty(&self) -> bool { self.is_empty() }
}
impl ContainerArg for crate::value::List {
    fn any_item(&self, f: &mut dyn FnMut(&Value) -> bool) -> bool { self.iter().any(|x| f(x)) }
    fn container_empty(&self) -> bool { self.is_empty() }
}
impl ContainerArg for crate::value::Dict {
    fn any_item(&self, _f: &mut dyn FnMut(&Value) -> bool) -> bool { false }
    fn container_empty(&self) -> bool { self.is_empty() }
}
impl ContainerArg for HashMap<String, Value> {
    fn any_item(&self, _f: &mut dyn FnMut(&Value) -> bool) -> bool { false }
    fn container_empty(&self) -> bool { self.is_empty() }
}
impl ContainerArg for Vec<String> {
    fn any_item(&self, f: &mut dyn FnMut(&Value) -> bool) -> bool { self.iter().any(|s| f(&Value::from(s.as_str()))) }
    fn container_empty(&self) -> bool { self.is_empty() }
}
impl<T: ContainerArg> ContainerArg for Option<T> {
    fn any_item(&self, f: &mut dyn FnMut(&Value) -> bool) -> bool { self.as_ref().is_some_and(|c| c.any_item(f)) }
    fn container_empty(&self) -> bool { self.as_ref().map_or(true, |c| c.container_empty()) }
}
impl<T: ContainerArg + ?Sized> ContainerArg for &T {
    fn any_item(&self, f: &mut dyn FnMut(&Value) -> bool) -> bool { (**self).any_item(f) }
    fn container_empty(&self) -> bool { (**self).container_empty() }
}

#[test]
fn shared_request_updates_are_visible_and_flush_before_exclusive_writes() {
    let mut ex = Exchange::new(None);
    ex.fetchHistoryCacheSize = Value::Int(2);
    let shared = &ex;
    shared.set_last_rest_request_timestamp();
    shared.set_last_request(Value::Map(HashMap::from([
        ("url".into(), Value::from("url")), ("headers".into(), Value::Int(1)), ("body".into(), Value::Int(2)),
    ])));
    shared.add_fetch_cache(Value::Int(1));
    let snapshot = shared.get_fetch_cache();
    shared.add_fetch_cache(Value::Int(2));
    let props = shared.to_value();
    assert!(props.at("lastRestRequestTimestamp").as_i64().is_some_and(|t| t > 0));
    assert_eq!(props.at("last_request_url").as_str(), Some("url"));
    assert_eq!(props.at("last_request_headers"), &Value::Int(1));
    assert_eq!(props.at("last_request_body"), &Value::Int(2));
    assert_eq!(snapshot.len(), 1);
    ex.add_fetch_cache_mut(Value::Int(3));
    assert_eq!(ex.fetchHistoryCache.as_slice(), &[Value::Int(2), Value::Int(3)]);
    assert_eq!(&ex.lastRestRequestTimestamp, props.at("lastRestRequestTimestamp"));
    assert_eq!(ex.last_request_url.as_str(), Some("url"));
    ex.set_last_request_mut(Value::Null);
    assert_eq!(ex.to_value().at("last_request_url"), &Value::Null);
}

fn request_fields(request: &Value) -> [Value; 3] {
    ["headers", "body", "url"].map(|key| request.at(key).to_owned())
}

fn push_fetch(history: &mut crate::value::List, size: f64, data: Value) {
    let list = Arc::make_mut(history);
    while (list.len() as f64) >= size {
        list.remove(0);
    }
    list.push(data);
}

// One owner thread hands out the counter, so two tasks can never take the same
// value and no call site touches an atomic.
static RANDOM_COUNTER: std::sync::LazyLock<crate::value::OwnerThread<u64>> =
    std::sync::LazyLock::new(|| crate::value::OwnerThread::spawn("ccxt-random", 0u64));

/// Non-cryptographic 64-bit PRNG (splitmix64) seeded from a global
/// counter mixed with the high-resolution clock. Good enough for the
/// `uuid*` helpers — uniqueness across calls, not security.
fn random_u64() -> u64 {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos() as u64)
        .unwrap_or(0);
    let n = RANDOM_COUNTER.run(|c| { *c = c.wrapping_add(1); *c });
    let mut z = now ^ n.wrapping_mul(0x9E37_79B9_7F4A_7C15);
    z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
    z ^ (z >> 31)
}

/// Returns `n` random lowercase hex characters.
fn random_hex(n: usize) -> String {
    let mut s = String::with_capacity(n);
    while s.len() < n {
        s.push_str(&format!("{:016x}", random_u64()));
    }
    s.truncate(n);
    s
}

/// Wraps a byte slice into the port's binary representation —
/// a `Value::Array` of `Value::Int` byte values.
pub(crate) fn bytes_to_value(bytes: &[u8]) -> Value {
    Value::Array(bytes.iter().map(|b| Value::Int(*b as i64)).collect())
}

/// True when `v` is a `Value::Array` whose elements are all integer
/// byte values (0..=255) — the port's stand-in for a binary buffer.
pub(crate) fn is_byte_array(v: &Value) -> bool {
    match v {
        Value::Arr(a) => a
            .iter()
            .all(|x| matches!(x, Value::Int(n) if (0..=255).contains(n))),
        _ => false,
    }
}

/// Recursive helper for `urlencodeNested` — flattens nested maps and
/// arrays into bracketed keys (`b[c]`, `d[0]`), encoding only values.
fn urlencode_nested_walk(prefix: &str, v: &Value, out: &mut Vec<String>) {
    match v {
        Value::Dict(m) => {
            for (k, val) in m.iter() {
                urlencode_nested_walk(&format!("{prefix}[{k}]"), val, out);
            }
        }
        Value::Arr(a) => {
            for (i, val) in a.iter().enumerate() {
                urlencode_nested_walk(&format!("{prefix}[{i}]"), val, out);
            }
        }
        scalar => {
            out.push(format!(
                "{}={}",
                prefix,
                crate::exchange::url_pct(&scalar.to_string())
            ));
        }
    }
}

/// f64 → plain decimal string (Rust's `{}` never uses scientific
/// notation for f64, matching TS `numberToString`).
fn dtp_num_to_string(x: f64) -> String {
    format!("{x}")
}

/// Free-function form of `precisionFromString` (returns i64).
fn precision_from_string_i64(s: &str) -> i64 {
    if let Some(idx) = s.find(['e', 'E']) {
        let exp: i64 = s[idx + 1..].parse().unwrap_or(0);
        return -exp;
    }
    let trimmed = s.trim_end_matches('0');
    match trimmed.split_once('.') {
        Some((_, frac)) => frac.len() as i64,
        None => 0,
    }
}

/// Port of `truncate_to_string` from `functions/number.ts`.
fn truncate_to_string(num: &str, precision: i64) -> String {
    if precision > 0 {
        if let Some(dot) = num.find('.') {
            let frac = &num[dot + 1..];
            if frac.len() as i64 > precision {
                return format!("{}.{}", &num[..dot], &frac[..precision as usize]);
            }
        }
        return num.to_string();
    }
    let int_part = num.split('.').next().unwrap_or("0");
    int_part
        .parse::<i64>()
        .map(|n| n.to_string())
        .unwrap_or_else(|_| "0".to_string())
}

/// Faithful port of `_decimalToPrecision` from `functions/number.ts`.
fn decimal_to_precision_impl(
    x: &str,
    rounding_mode: i64,
    num_precision_digits: f64,
    counting_mode: i64,
    padding_mode: i64,
) -> String {
    use crate::runtime::{
        DECIMAL_PLACES, NO_PADDING, ROUND, SIGNIFICANT_DIGITS, TICK_SIZE, TRUNCATE,
    };
    const ZERO: i64 = 48;
    const ONE: i64 = 49;
    const FIVE: i64 = 53;
    const NINE: i64 = 57;

    // ── negative precision ───────────────────────────────────────────
    if num_precision_digits < 0.0 {
        let to_nearest = 10f64.powf(-num_precision_digits);
        let xnum: f64 = x.parse().unwrap_or(0.0);
        if rounding_mode == ROUND {
            let inner = decimal_to_precision_impl(
                &dtp_num_to_string(xnum / to_nearest),
                rounding_mode,
                0.0,
                counting_mode,
                padding_mode,
            );
            let inner_num: f64 = inner.parse().unwrap_or(0.0);
            return dtp_num_to_string(to_nearest * inner_num);
        }
        if rounding_mode == TRUNCATE {
            return dtp_num_to_string(xnum - (xnum % to_nearest));
        }
    }

    // ── tick size ────────────────────────────────────────────────────
    if counting_mode == TICK_SIZE {
        let precision_digits_string = decimal_to_precision_impl(
            &dtp_num_to_string(num_precision_digits),
            ROUND,
            22.0,
            DECIMAL_PLACES,
            NO_PADDING,
        );
        let new_npd = precision_from_string_i64(&precision_digits_string);
        if rounding_mode == TRUNCATE {
            let truncated_x = truncate_to_string(x, new_npd.max(0));
            let x_num: f64 = truncated_x.parse().unwrap_or(0.0);
            let scale = 10f64.powi(new_npd as i32);
            let x_scaled = (x_num * scale).round();
            let tick_scaled = (num_precision_digits * scale).round();
            let ticks = (x_scaled / tick_scaled).trunc();
            let x_new = (ticks * tick_scaled) / scale;
            if padding_mode == NO_PADDING {
                let fixed = format!("{:.*}", new_npd.max(0) as usize, x_new);
                let renum: f64 = fixed.parse().unwrap_or(0.0);
                return dtp_num_to_string(renum);
            }
            return decimal_to_precision_impl(
                &dtp_num_to_string(x_new),
                ROUND,
                new_npd as f64,
                DECIMAL_PLACES,
                padding_mode,
            );
        }
        let mut x_num: f64 = x.parse().unwrap_or(0.0);
        let mut missing = x_num % num_precision_digits;
        missing = decimal_to_precision_impl(
            &dtp_num_to_string(missing),
            ROUND,
            8.0,
            DECIMAL_PLACES,
            NO_PADDING,
        )
        .parse()
        .unwrap_or(0.0);
        let fp_error = decimal_to_precision_impl(
            &dtp_num_to_string(missing / num_precision_digits),
            ROUND,
            new_npd.max(8) as f64,
            DECIMAL_PLACES,
            NO_PADDING,
        );
        if precision_from_string_i64(&fp_error) != 0 {
            if x_num > 0.0 {
                if missing >= num_precision_digits / 2.0 {
                    x_num = x_num - missing + num_precision_digits;
                } else {
                    x_num -= missing;
                }
            } else if missing >= num_precision_digits / 2.0 {
                x_num -= missing;
            } else {
                x_num = x_num - missing - num_precision_digits;
            }
        }
        return decimal_to_precision_impl(
            &dtp_num_to_string(x_num),
            ROUND,
            new_npd as f64,
            DECIMAL_PLACES,
            padding_mode,
        );
    }

    // ── main char-buffer path ────────────────────────────────────────
    let npd = num_precision_digits as i64;
    let bytes: Vec<u8> = x.as_bytes().to_vec();
    let str_end = bytes.len() as i64;
    if str_end == 0 {
        return String::new();
    }
    let is_negative = bytes[0] == b'-';
    let str_start: i64 = if is_negative { 1 } else { 0 };
    let mut str_dot = str_end;
    for k in 0..str_end {
        if bytes[k as usize] == b'.' {
            str_dot = k;
            break;
        }
    }
    let has_dot = str_dot < str_end;
    let chars_len = ((str_end - str_start) + if has_dot { 0 } else { 1 }) as usize;
    let mut chars = vec![ZERO as u8; chars_len];

    let mut after_dot = chars_len as i64;
    let mut digits_start: i64 = -1;
    let mut digits_end: i64;
    {
        let mut i: i64 = 1;
        let mut j: i64 = str_start;
        while j < str_end {
            let c = bytes[j as usize];
            if c == b'.' {
                after_dot = i;
                i -= 1;
            } else if !c.is_ascii_digit() {
                return x.to_string();
            } else {
                if (i as usize) < chars.len() {
                    chars[i as usize] = c;
                }
                if c != b'0' && digits_start < 0 {
                    digits_start = i;
                }
            }
            j += 1;
            i += 1;
        }
    }
    if digits_start < 0 {
        digits_start = 1;
    }

    let mut precision_start = if counting_mode == DECIMAL_PLACES {
        after_dot
    } else {
        digits_start
    };

    digits_end = -1;
    let mut all_zeros = true;
    let mut sign_needed = is_negative;
    {
        let mut memo: i64 = 0;
        let mut i = chars.len() as i64 - 1;
        while i >= 0 {
            let mut c = chars[i as usize] as i64;
            if i != 0 {
                c += memo;
                if i >= precision_start + npd {
                    let ceil =
                        (rounding_mode == ROUND) && (c >= FIVE) && !((c == FIVE) && memo != 0);
                    c = if ceil { NINE + 1 } else { ZERO };
                }
                if c > NINE {
                    c = ZERO;
                    memo = 1;
                } else {
                    memo = 0;
                }
            } else if memo != 0 {
                c = ONE;
            }
            chars[i as usize] = c as u8;
            if c != ZERO {
                all_zeros = false;
                digits_start = i;
                digits_end = if digits_end < 0 { i + 1 } else { digits_end };
            }
            i -= 1;
        }
    }

    if counting_mode == SIGNIFICANT_DIGITS {
        precision_start = digits_start;
    }
    let precision_end = precision_start + npd;
    if all_zeros {
        sign_needed = false;
    }

    let read_start = if digits_start >= after_dot || all_zeros {
        after_dot - 1
    } else {
        digits_start
    };
    let read_end = if digits_end < after_dot {
        after_dot
    } else {
        digits_end
    };

    let n_sign: i64 = if sign_needed { 1 } else { 0 };
    let n_before_dot = n_sign + (after_dot - read_start);
    let n_after_dot = (read_end - after_dot).max(0);
    let actual_length = read_end - read_start;
    let desired_length = if padding_mode == NO_PADDING {
        actual_length
    } else {
        precision_end - read_start
    };
    let pad = (desired_length - actual_length).max(0);
    let pad_start = n_before_dot + 1 + n_after_dot;
    let pad_end = pad_start + pad;
    let is_integer = (n_after_dot + pad) == 0;

    let out_len =
        (n_before_dot + if is_integer { 0 } else { 1 } + n_after_dot + pad).max(0) as usize;
    let mut out = vec![ZERO as u8; out_len];
    let get_char = |idx: i64| -> u8 {
        if idx >= 0 && (idx as usize) < chars.len() {
            chars[idx as usize]
        } else {
            ZERO as u8
        }
    };
    if sign_needed && !out.is_empty() {
        out[0] = b'-';
    }
    {
        let mut i = n_sign;
        let mut j = read_start;
        while i < n_before_dot {
            if (i as usize) < out.len() {
                out[i as usize] = get_char(j);
            }
            i += 1;
            j += 1;
        }
    }
    if !is_integer && (n_before_dot as usize) < out.len() {
        out[n_before_dot as usize] = b'.';
    }
    {
        let mut i = n_before_dot + 1;
        let mut j = after_dot;
        while i < pad_start {
            if (i as usize) < out.len() {
                out[i as usize] = get_char(j);
            }
            i += 1;
            j += 1;
        }
    }
    {
        let mut i = pad_start;
        while i < pad_end {
            if (i as usize) < out.len() {
                out[i as usize] = ZERO as u8;
            }
            i += 1;
        }
    }
    String::from_utf8(out).unwrap_or_default()
}

/// Coerces a `Value` (or a missing one) to `f64` — used by `aggregate`.
fn value_as_f64(v: Option<&Value>) -> f64 {
    match v {
        Some(Value::Int(n)) => *n as f64,
        Some(Value::Float(f)) => *f,
        Some(Value::Str(s)) => s.parse().unwrap_or(0.0),
        _ => 0.0,
    }
}

/// Generic ordering for `Value`s — numeric when both sides are
/// numbers, lexical for strings, used by `sortBy`/`sortBy2`.
fn value_cmp(a: &Value, b: &Value) -> std::cmp::Ordering {
    use std::cmp::Ordering;
    let num = |v: &Value| -> Option<f64> {
        match v {
            Value::Int(n) => Some(*n as f64),
            Value::Float(f) => Some(*f),
            _ => None,
        }
    };
    match (num(a), num(b)) {
        (Some(x), Some(y)) => x.partial_cmp(&y).unwrap_or(Ordering::Equal),
        _ => a.to_string().cmp(&b.to_string()),
    }
}

const BASE58_ALPHABET: &[u8] = b"123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

/// Base58 encode (Bitcoin alphabet).
fn base58_encode(input: &[u8]) -> String {
    if input.is_empty() {
        return String::new();
    }
    let zeros = input.iter().take_while(|&&b| b == 0).count();
    let mut digits: Vec<u8> = Vec::new();
    for &byte in input {
        let mut carry = byte as u32;
        for d in digits.iter_mut() {
            carry += (*d as u32) << 8;
            *d = (carry % 58) as u8;
            carry /= 58;
        }
        while carry > 0 {
            digits.push((carry % 58) as u8);
            carry /= 58;
        }
    }
    let mut out = String::with_capacity(zeros + digits.len());
    for _ in 0..zeros {
        out.push('1');
    }
    for &d in digits.iter().rev() {
        out.push(BASE58_ALPHABET[d as usize] as char);
    }
    out
}

/// Base58 decode (Bitcoin alphabet). Returns `None` on invalid input.
fn base58_decode(input: &str) -> Option<Vec<u8>> {
    if input.is_empty() {
        return Some(Vec::new());
    }
    let zeros = input.bytes().take_while(|&b| b == b'1').count();
    let mut bytes: Vec<u8> = Vec::new();
    for ch in input.bytes() {
        let mut carry = BASE58_ALPHABET.iter().position(|&a| a == ch)? as u32;
        for b in bytes.iter_mut() {
            carry += (*b as u32) * 58;
            *b = (carry & 0xff) as u8;
            carry >>= 8;
        }
        while carry > 0 {
            bytes.push((carry & 0xff) as u8);
            carry >>= 8;
        }
    }
    let mut out = vec![0u8; zeros];
    out.extend(bytes.iter().rev());
    Some(out)
}

// Preserve exact integer strings before trying decimal truncation. Only the string fallback rejects non-finite inputs.
fn integer_value(value: Value) -> Option<i64> {
    match value {
        Value::Int(n) => Some(n),
        Value::Float(f) => Some(f as i64),
        Value::Str(s) => s.parse().ok().or_else(|| s.parse::<f64>().ok().filter(|n| n.is_finite()).map(|n| n as i64)),
        _ => None,
    }
}

#[test]
fn typed_numeric_readers_preserve_defaults_and_lookup_order() {
    use crate::{exchange::BaseCore, exchange_generated::ExchangeBase};
    let ex = BaseCore::new(Exchange::new(None));
    let row = Value::Map(HashMap::from([
        ("bad".into(), Value::from("bad")), ("sec".into(), Value::from("-1.25")),
        ("zero".into(), Value::from("-0e0")), ("nan".into(), Value::from("NaN")),
        ("big".into(), Value::from("9007199254740993")), ("float".into(), Value::Float(f64::NAN)),
    ]));
    for input in [Value::Null, Value::from(""), Value::from(" 3"), Value::from("1e2"), Value::Int(3)] {
        assert_eq!(ex.parse_number_f64(&input), ex.parse_number(&input, &[]).as_f64());
    }
    assert!(ex.parse_number_f64("NaN").unwrap().is_nan());
    assert_eq!(ex.parse_number_f64("inf"), Some(f64::INFINITY));
    assert_eq!(ex.safe_integer_k_i64(&row, "big"), Some(9_007_199_254_740_993));
    assert_eq!(ex.safe_integer_k_i64(&row, "float"), Some(0));
    assert_eq!(ex.safe_integer_k_i64(&row, "nan"), None);
    assert_eq!(ex.safe_integer_n_i64(&row, ["bad", "sec"]), Some(-1));
    assert_eq!(ex.safe_integer_k(&row, "nan", &[Value::from("fallback")]), Value::from("fallback"));
    assert_eq!(ex.safe_integer_product_k_i64(&row, "sec", Value::Int(10)), Some(-12));
    assert_eq!(ex.safe_integer_product_k_i64(&row, "sec", Value::from("10")), None);
    assert_eq!(ex.safe_timestamp_n_i64(&row, ["bad", "sec"]), Some(-1250));
    assert_eq!(ex.safe_number_n_f64(&row, ["bad", "sec"]), None);
    assert_eq!(ex.safe_float_n_f64(&row, ["bad", "sec"]), Some(-1.25));
    assert_eq!(ex.safe_number2_f64(&row, Value::from("bad"), Value::from("sec")).or(Some(7.0)),
               ex.safe_number2(&row, Value::from("bad"), Value::from("sec"), &[Value::Int(7)]).as_f64());
    for key in ["zero", "bad", "missing", "sec"] {
        assert_eq!(ex.safe_integer_omit_zero_i64(&row, Value::from(key)),
                   ex.safe_integer_omit_zero(&row, Value::from(key), &[]).as_i64());
        assert_eq!(ex.safe_number_omit_zero_f64(&row, Value::from(key)),
                   ex.safe_number_omit_zero(&row, Value::from(key), &[]).as_f64());
    }
}

fn arg_default(opt: &[Value]) -> Value {
    opt.get(0).cloned().unwrap_or(Value::Null)
}

/// The one body of the `safe_string_{lower,upper}*_opt` twins: a found string is case-transformed, else
/// the default is returned verbatim when it is a string (`None` where the boxed helper's
/// `arg_default(..).as_str()` is `None`), matching TS `safeStringLower/Upper` (type.ts).
fn cased_or_default(found: Option<String>, upper: bool, optional_args: &[Value]) -> Option<String> {
    match found {
        Some(s) => Some(if upper { s.to_uppercase() } else { s.to_lowercase() }),
        None => match arg_default(optional_args) {
            Value::Str(d) => Some(d.into_owned()),
            _ => None,
        },
    }
}

/// The lent default of the `safe_string*_opt` readers: only a string default is answered (as `arg_default`'s
/// `Value::Str` arm did); a number, null or missing default is `None`.
fn lent_str_default(opt: &[&dyn crate::value::ScalarArg]) -> Option<String> {
    match opt.first().map(|d| d.scalar()) { Some(ScalarRef::Str(d)) => Some(d.to_owned()), _ => None }
}

/// A lent scalar key as the `Value` key `safe_value` reads (`safe_value` reads every key by its text).
fn scalar_key(key: &impl crate::value::ScalarArg) -> Value {
    match key.scalar() { ScalarRef::Null => Value::Null, ScalarRef::Num(v) => v, ScalarRef::Str(s) => Value::Str(s.to_owned().into()), ScalarRef::Other(v) => Value::Str(key_str(v).into()) }
}

fn key_str(key: &Value) -> String {
    key.to_string()
}

/// Parses an int / decimal string / 0x-prefixed hex string into an unsigned big integer
/// (the Value-bag keeps big ints that overflow i64 as strings, see `convert_to_big_int`).
fn value_to_biguint(v: &Value) -> Option<num_bigint::BigUint> {
    match v {
        Value::Int(n) if *n >= 0 => Some(num_bigint::BigUint::from(*n as u64)),
        Value::Float(f) if *f >= 0.0 => Some(num_bigint::BigUint::from(*f as u64)),
        Value::Str(s) => {
            let t = s.trim();
            if let Some(h) = t.strip_prefix("0x").or_else(|| t.strip_prefix("0X")) {
                num_bigint::BigUint::parse_bytes(h.as_bytes(), 16)
            } else {
                num_bigint::BigUint::parse_bytes(t.as_bytes(), 10)
            }
        }
        _ => None,
    }
}

// ── deferred coroutine (`spawn` / `delay`) queue ─────────────────────────────
// JS `this.spawn(this.method, ...args)` backgrounds a coroutine. We can't truly
// background it (it needs `&mut self`, held by the WS drive loop), so `spawn`
// records the (method-name, args) and the drive loop (`ws_run`) drains and runs
// them inline. The transpiler already lowers the method reference to a
// dispatchable name string.
/// A queued coroutine. `due_at` is `None` for `spawn` (run at the next drain)
/// and `Some(instant)` for `delay` (run at the first drain at or after it —
/// the drive loop bounds its socket read by the earliest deadline so a timer
/// fires even on a silent stream).
///
/// The queue is thread-local, so a coroutine is only ever run by the drive loop
/// that queued it. That holds because a `watch` drive loop and the venue code
/// feeding it are one task, and tokio only migrates a task when another worker
/// steals it — measured as not happening for this loop. A long-deadline item
/// (a 20-minute `keepAliveListenKey`) now sits here across many iterations
/// rather than being drained immediately, so if a future change contends the
/// runtime hard enough to provoke stealing, this queue is the thing to move to
/// a task-local.
struct QueuedSpawn {
    method: String,
    args: Vec<Value>,
    due_at: Option<std::time::Instant>,
}

thread_local! {
    static SPAWN_QUEUE: std::cell::RefCell<Vec<QueuedSpawn>> =
        std::cell::RefCell::new(Vec::new());
}

/// Take everything queued by `spawn`, plus every `delay` whose deadline has
/// passed. Items still waiting on their deadline stay queued.
pub(crate) fn drain_spawn_queue() -> Vec<(String, Vec<Value>)> {
    let now = std::time::Instant::now();
    SPAWN_QUEUE.with(|q| {
        let mut q = q.borrow_mut();
        let mut due = Vec::new();
        let mut pending = Vec::new();
        for item in std::mem::take(&mut *q) {
            if item.due_at.map(|t| t <= now).unwrap_or(true) {
                due.push((item.method, item.args));
            } else {
                pending.push(item);
            }
        }
        *q = pending;
        due
    })
}

/// How long until the earliest not-yet-due `delay` fires, or `None` when
/// nothing is waiting on a deadline. The WS drive loop uses this to bound its
/// read, so a timer still fires on a stream that has gone quiet.
pub(crate) fn next_spawn_due() -> Option<std::time::Duration> {
    let now = std::time::Instant::now();
    SPAWN_QUEUE.with(|q| {
        q.borrow()
            .iter()
            .filter_map(|i| i.due_at)
            .min()
            .map(|t| t.saturating_duration_since(now))
    })
}

/// Await a WS single-flight handle (what `client.future ()` /
/// `client.reusable_future ()` return). Re-exported here because the generated
/// venue files reach the base through `crate::exchange_stubs::…`, a path that
/// resolves in both `ccxt-base` and `ccxt-pro`.
pub async fn ws_await_flight(handle: impl Into<crate::pro::ws_client::Flight>) -> Value {
    crate::pro::ws_client::ws_await_flight(handle.into()).await
}

/// Queue an async WS handler for the drive loop to run. The sync
/// `dispatch_ws_handler` can't `.await` an async handler (e.g. htx's
/// `handle_order_book_snapshot`), so it enqueues it here; `ws_run` drains and
/// dispatches it asynchronously right after the current `handle_message`.
pub fn enqueue_spawn(name: &str, args: Vec<Value>) {
    SPAWN_QUEUE.with(|q| {
        q.borrow_mut().push(QueuedSpawn {
            method: name.to_string(),
            args,
            due_at: None,
        })
    });
}

pub fn enqueue_spawn_refs(name: &str, args: &[&Value]) {
    enqueue_spawn(name, args.iter().map(|&v| v.clone()).collect());
}

/// Queue a coroutine to run no earlier than `ms` from now — the scheduling half
/// of `delay`. Used for the venues' periodic self-rescheduling loops
/// (`keepAliveListenKey`, token refresh, …), which must fire on their own
/// cadence rather than on the next inbound frame.
fn enqueue_spawn_after(name: &str, args: Vec<Value>, ms: i64) {
    let due_at = std::time::Instant::now() + std::time::Duration::from_millis(ms.max(0) as u64);
    SPAWN_QUEUE.with(|q| {
        q.borrow_mut().push(QueuedSpawn {
            method: name.to_string(),
            args,
            due_at: Some(due_at),
        })
    });
}

impl Exchange {
    // ── safe_* aliases (above-marker in TS) ─────────────────────────────────

    /// Coerce a caught panic payload into the `[ClassName] message`
    /// shape TS uses (see `Exchange.exceptionMessage`). Truncates to
    /// 100k chars to match. Rust panics carry just a string in `Value`,
    /// so we trust it as the formatted message and trim it. Used by
    /// exchanges that re-throw with a contextual prefix in their
    /// catch arms (grvt.transfer is the canonical case).
    pub fn exception_message(&self, exc: impl Into<Value>, _optional_args: &[Value]) -> Value {
        let s = exc.into().to_string();
        let n = s.chars().count().min(100_000);
        Value::Str(s.chars().take(n).collect())
    }

    /// Port of `Exchange.getCcxtVersion()`. The TS reads the static
    /// `Exchange.ccxtVersion` (a class member the release process bumps); the
    /// transpiler can't lower that `(Exchange as any).ccxtVersion` static access,
    /// so `getCcxtVersion` is dropped from `exchange_generated.rs` and lives here
    /// as a hand-written stub instead. Value mirrors `ts/src/base/Exchange.ts`'s
    /// `static ccxtVersion` (== package.json "version"); only foxbit consumes it
    /// (the `X-FB-CLIENT-VERSION` request header), and no static fixture asserts
    /// the header, so a version bump can't break the suites.
    pub fn get_ccxt_version(&self) -> Value {
        Value::Str("4.5.71".into())
    }

    // ── Hot-path `safe_*_k` variants — take `key: &str` directly so the
    // transpiler can skip wrapping every literal key in a `Value::Str`.
    // Each `_k` saves two String allocations per call (the key Value +
    // the key_str re-extraction). On a 500-trade fetchTrades, cumulative
    // savings are several thousand allocations.

    #[inline]
    pub fn safe_value_k(&self, obj: impl crate::value::KeyRead, key: &str, optional_args: &[Value]) -> Value {
        let v = obj.key_read(key);
        let missing = matches!(&v, Value::Null) || matches!(&v, Value::Str(s) if s.is_empty());
        if missing {
            arg_default(optional_args)
        } else {
            v
        }
    }

    #[inline]
    pub fn safe_string_k(&self, obj: impl crate::value::KeyRead, key: &str, optional_args: &[Value]) -> Value {
        let v = self.safe_value_k(obj, key, &[]);
        match v {
            Value::Str(_) => v,
            Value::Int(n) => Value::Str(n.to_string().into()),
            Value::Float(f) => Value::Str(f.to_string().into()),
            // Booleans/lists/dicts are not strings or finite numbers → return
            // the default, matching TS `safeString` (base/functions/type.ts).
            _ => arg_default(optional_args),
        }
    }

    /// `safe_string_k` without the box: same lookup, empty-string and default
    /// rules, `None` where the boxed helper yields `Value::Null`.
    #[inline]
    pub fn safe_string_k_opt(&self, obj: impl crate::value::KeyRead, key: &str, optional_args: &[&dyn crate::value::ScalarArg]) -> Option<String> {
        match self.safe_value_k(obj, key, &[]) {
            Value::Str(s) => Some(s.into_owned()),
            Value::Int(n) => Some(n.to_string()),
            Value::Float(f) => Some(f.to_string()),
            _ => lent_str_default(optional_args),
        }
    }

    /// `safe_string` without the box (Value key): same lookup and default rules.
    #[inline]
    pub fn safe_string_opt(&self, obj: impl crate::value::KeyRead, key: impl crate::value::ScalarArg, optional_args: &[&dyn crate::value::ScalarArg]) -> Option<String> {
        match self.safe_value(obj, scalar_key(&key), &[]) {
            Value::Str(s) => Some(s.into_owned()),
            Value::Int(n) => Some(n.to_string()),
            Value::Float(f) => Some(f.to_string()),
            _ => lent_str_default(optional_args),
        }
    }

    #[inline]
    pub fn safe_integer_k_i64(&self, obj: impl crate::value::KeyRead, key: &str) -> Option<i64> {
        integer_value(self.safe_value_k(obj, key, &[]))
    }

    #[inline]
    pub fn safe_integer_k(&self, obj: impl crate::value::KeyRead, key: &str, optional_args: &[Value]) -> Value {
        self.safe_integer_k_i64(obj, key).map_or_else(|| arg_default(optional_args), Value::Int)
    }

    #[inline]
    pub fn safe_float_k_f64(&self, obj: impl crate::value::KeyRead, key: &str) -> Option<f64> {
        self.parse_number_f64(self.safe_value_k(obj, key, &[]))
    }

    #[inline]
    pub fn safe_float_k(&self, obj: impl crate::value::KeyRead, key: &str, optional_args: &[Value]) -> Value {
        self.safe_float_k_f64(obj, key).map_or_else(|| arg_default(optional_args), Value::Float)
    }

    #[inline]
    pub fn safe_number_k_f64(&self, obj: impl crate::value::KeyRead, key: &str) -> Option<f64> {
        self.safe_float_k_f64(obj, key)
    }

    #[inline]
    pub fn safe_number_k(&self, obj: impl crate::value::KeyRead, key: &str, optional_args: &[Value]) -> Value {
        self.safe_float_k(obj, key, optional_args)
    }

    /// `safe_bool_k` without the box: `Some` only for an actual boolean, else `None`.
    #[inline]
    pub fn safe_bool_k_opt(&self, obj: impl crate::value::KeyRead, key: &str, _optional_args: &[Value]) -> Option<bool> {
        match self.safe_value_k(obj, key, &[]) {
            Value::Bool(b) => Some(b),
            _ => None,
        }
    }

    /// `safe_bool` without the box: same lookup rule as `safe_bool_k_opt`.
    #[inline]
    pub fn safe_bool_opt(&self, obj: impl crate::value::KeyRead, key: impl crate::value::ScalarArg, _optional_args: &[Value]) -> Option<bool> {
        match self.safe_value(obj, key, &[]) {
            Value::Bool(b) => Some(b),
            _ => None,
        }
    }

    /// `safe_bool2` without the box: first key holding a real boolean wins, else `None`.
    #[inline]
    pub fn safe_bool2_opt(&self, obj: impl crate::value::KeyRead, k1: Value, k2: Value, _optional_args: &[Value]) -> Option<bool> {
        if let Value::Bool(b) = self.safe_value(&obj, k1, &[]) {
            return Some(b);
        }
        match self.safe_value(obj, k2, &[]) {
            Value::Bool(b) => Some(b),
            _ => None,
        }
    }

    /// `safe_bool_n` without the box: `Some` only for an actual boolean, else `None`.
    #[inline]
    pub fn safe_bool_n_opt(&self, obj: impl crate::value::KeyRead, keys: impl crate::value::LookupKeys, _optional_args: &[Value]) -> Option<bool> {
        match self.safe_value_n(obj, keys, &[]) {
            Value::Bool(b) => Some(b),
            _ => None,
        }
    }

    /// `safe_string2` without the box: first key whose `safe_string` is non-null, then the
    /// default; `None` where the boxed helper yields `Value::Null`.
    #[inline]
    pub fn safe_string2_opt(&self, obj: impl crate::value::KeyRead, k1: Value, k2: Value, optional_args: &[&dyn crate::value::ScalarArg]) -> Option<String> {
        self.safe_string_opt(&obj, k1, &[])
            .or_else(|| self.safe_string_opt(obj, k2, &[]))
            .or_else(|| lent_str_default(optional_args))
    }

    /// `safe_string_n` without the box: first key whose `safe_string` is non-null, then the
    /// default; `None` where the boxed helper yields `Value::Null`.
    #[inline]
    pub fn safe_string_n_opt(&self, obj: impl crate::value::KeyRead, keys: impl crate::value::LookupKeys, optional_args: &[Value]) -> Option<String> {
        for k in keys.lookup_keys() {
            if let Some(s) = self.safe_string_opt(&obj, k, &[]) {
                return Some(s);
            }
        }
        match arg_default(optional_args) {
            Value::Str(d) => Some(d.into_owned()),
            _ => None,
        }
    }


    #[inline]
    pub fn safe_bool_k(&self, obj: impl crate::value::KeyRead, key: &str, optional_args: &[Value]) -> Value {
        // Mirror CCXT `safeBool`: the value is returned ONLY when it is an
        // actual boolean (`typeof value === 'boolean'`). A string like
        // "true" or an integer is NOT a boolean, so it yields the default
        // — coercing them (as a previous version did) diverges from every
        // other language and broke e.g. zebpay `fetchCurrencies`, where
        // `isDepositEnabled: "true"` (a string) must read as the default.
        let v = self.safe_value_k(obj, key, &[]);
        match v {
            Value::Bool(_) => v,
            _ => arg_default(optional_args),
        }
    }

    #[inline]
    pub fn safe_dict_k(&self, obj: impl crate::value::KeyRead, key: &str, optional_args: &[Value]) -> Value {
        let v = self.safe_value_k(obj, key, &[]);
        if matches!(v, Value::Dict(_)) {
            v
        } else {
            arg_default(optional_args)
        }
    }

    #[inline]
    pub fn safe_list_k(&self, obj: impl crate::value::KeyRead, key: &str, optional_args: &[Value]) -> Value {
        let v = self.safe_value_k(obj, key, &[]);
        if matches!(v, Value::Arr(_)) {
            v
        } else {
            arg_default(optional_args)
        }
    }

    /// Typed twins of `safe_dict*` / `safe_list*` with no or an empty default: the member when it is a map / list,
    /// else the empty one (`_t`) or `None` (`_o`), exactly what the boxed reader's `.into_*()` answered.
    pub fn safe_dict_k_t(&self, obj: impl crate::value::KeyRead, key: &str) -> crate::value::Dict { self.safe_dict_k_o(obj, key).unwrap_or_default() }
    pub fn safe_dict_k_o(&self, obj: impl crate::value::KeyRead, key: &str) -> Option<crate::value::Dict> { if let Value::Dict(m) = self.safe_value_k(obj, key, &[]) { Some(m) } else { None } }
    pub fn safe_list_k_t(&self, obj: impl crate::value::KeyRead, key: &str) -> crate::value::List { self.safe_list_k_o(obj, key).unwrap_or_default() }
    pub fn safe_list_k_o(&self, obj: impl crate::value::KeyRead, key: &str) -> Option<crate::value::List> { if let Value::Arr(a) = self.safe_value_k(obj, key, &[]) { Some(a) } else { None } }
    pub fn safe_list_t(&self, obj: impl crate::value::KeyRead, key: impl crate::value::ScalarArg) -> crate::value::List { self.safe_list_o(obj, key).unwrap_or_default() }
    pub fn safe_list_o(&self, obj: impl crate::value::KeyRead, key: impl crate::value::ScalarArg) -> Option<crate::value::List> { if let Value::Arr(a) = self.safe_value(obj, scalar_key(&key), &[]) { Some(a) } else { None } }
    /// Twins of the readers above with a one-value default: the member when it is a map / list, else what the
    /// default converts to (`Dict`/`List`: the default's container or the empty one; `_o`: `None` for a non-container).
    pub fn safe_dict_k_or(&self, obj: impl crate::value::KeyRead, key: &str, d: impl std::borrow::Borrow<Value>) -> crate::value::Dict { self.safe_dict_k_or_o(obj, key, d).unwrap_or_default() }
    pub fn safe_dict_k_or_o(&self, obj: impl crate::value::KeyRead, key: &str, d: impl std::borrow::Borrow<Value>) -> Option<crate::value::Dict> { self.safe_dict_k_o(obj, key).or_else(|| if let Value::Dict(m) = d.borrow() { Some(m.clone()) } else { None }) }
    pub fn safe_list_k_or(&self, obj: impl crate::value::KeyRead, key: &str, d: impl std::borrow::Borrow<Value>) -> crate::value::List { self.safe_list_k_or_o(obj, key, d).unwrap_or_default() }
    pub fn safe_list_k_or_o(&self, obj: impl crate::value::KeyRead, key: &str, d: impl std::borrow::Borrow<Value>) -> Option<crate::value::List> { self.safe_list_k_o(obj, key).or_else(|| if let Value::Arr(a) = d.borrow() { Some(a.clone()) } else { None }) }
    pub fn safe_dict_or(&self, obj: impl crate::value::KeyRead, key: impl crate::value::ScalarArg, d: impl std::borrow::Borrow<Value>) -> crate::value::Dict { self.safe_dict_or_o(obj, key, d).unwrap_or_default() }
    pub fn safe_dict_or_o(&self, obj: impl crate::value::KeyRead, key: impl crate::value::ScalarArg, d: impl std::borrow::Borrow<Value>) -> Option<crate::value::Dict> { if let Value::Dict(m) = self.safe_value(obj, scalar_key(&key), &[]) { Some(m) } else if let Value::Dict(m) = d.borrow() { Some(std::sync::Arc::clone(m)) } else { None } }
    pub fn safe_list_or_o(&self, obj: impl crate::value::KeyRead, key: impl crate::value::ScalarArg, d: impl std::borrow::Borrow<Value>) -> Option<crate::value::List> { self.safe_list_o(obj, key).or_else(|| if let Value::Arr(a) = d.borrow() { Some(a.clone()) } else { None }) }

    /// Twins of `safe_dict2` / `safe_list2`: the first key's member that is a map / list, else the second's, else the
    /// default's container (`_t`/`_or`: the empty one; `_o`: `None`), exactly what the boxed reader's `.into_*()` answered.
    pub fn safe_dict2_o(&self, obj: impl crate::value::KeyRead, k1: Value, k2: Value) -> Option<crate::value::Dict> { let r = |k: Value| obj.read(&Value::Str(key_str(&k).into())); if let Value::Dict(m) = r(k1) { Some(m) } else if let Value::Dict(m) = r(k2) { Some(m) } else { None } }
    pub fn safe_dict2_t(&self, obj: impl crate::value::KeyRead, k1: Value, k2: Value) -> crate::value::Dict { self.safe_dict2_o(obj, k1, k2).unwrap_or_default() }
    pub fn safe_list2_o(&self, obj: impl crate::value::KeyRead, k1: Value, k2: Value) -> Option<crate::value::List> { let r = |k: Value| obj.read(&Value::Str(key_str(&k).into())); if let Value::Arr(a) = r(k1) { Some(a) } else if let Value::Arr(a) = r(k2) { Some(a) } else { None } }
    pub fn safe_list2_t(&self, obj: impl crate::value::KeyRead, k1: Value, k2: Value) -> crate::value::List { self.safe_list2_o(obj, k1, k2).unwrap_or_default() }
    pub fn safe_list2_or(&self, obj: impl crate::value::KeyRead, k1: Value, k2: Value, d: Value) -> crate::value::List { match (self.safe_list2_o(obj, k1, k2), d) { (Some(a), _) | (None, Value::Arr(a)) => a, _ => Default::default() } }

    pub fn safe_value(&self, obj: impl crate::value::KeyRead, key: impl crate::value::ScalarArg, optional_args: &[Value]) -> Value {
        // Match TS `prop` semantics: an empty string is treated as
        // "missing" — same as null/undefined. Without this, exchanges
        // that signal end-of-pagination with `cursor: ""` loop forever
        // because an empty string never compares equal to `Value::Null`.
        // A string key is already its own text: read it without formatting it again.
        let v = match key.scalar() {
            ScalarRef::Str(s) => obj.read(&Value::Str(s.to_owned().into())),
            _ => obj.read(&Value::Str(key_str(&scalar_key(&key)).into())),
        };
        let missing = matches!(&v, Value::Null) || matches!(&v, Value::Str(s) if s.is_empty());
        if missing {
            arg_default(optional_args)
        } else {
            v
        }
    }

    pub fn safe_value2(&self, obj: impl crate::value::KeyRead, k1: impl crate::value::ScalarArg, k2: Value, optional_args: &[Value]) -> Value {
        let v = self.safe_value(&obj, k1, &[]);
        if !matches!(v, Value::Null) {
            return v;
        }
        let v = self.safe_value(obj, k2, &[]);
        if !matches!(v, Value::Null) {
            v
        } else {
            arg_default(optional_args)
        }
    }

    pub fn safe_value_n(&self, obj: impl crate::value::KeyRead, keys: impl crate::value::LookupKeys, optional_args: &[Value]) -> Value {
        for k in keys.lookup_keys() {
            let v = self.safe_value(&obj, k, &[]);
            if !matches!(v, Value::Null) {
                return v;
            }
        }
        arg_default(optional_args)
    }

    pub fn safe_string(&self, obj: impl crate::value::KeyRead, key: impl crate::value::ScalarArg, optional_args: &[Value]) -> Value {
        let v = self.safe_value(obj, scalar_key(&key), &[]);
        match v {
            Value::Str(_) => v,
            Value::Int(n) => Value::Str(n.to_string().into()),
            Value::Float(f) => Value::Str(f.to_string().into()),
            // A boolean is NOT a string or finite number — TS `safeString`
            // (base/functions/type.ts) returns the default for it, not "true"/
            // "false". Same for lists/dicts (the `_` arm).
            Value::Null => arg_default(optional_args),
            _ => arg_default(optional_args),
        }
    }

    pub fn safe_string2(&self, obj: impl crate::value::KeyRead, k1: Value, k2: Value, optional_args: &[Value]) -> Value {
        let v = self.safe_string(&obj, k1, &[]);
        if !matches!(v, Value::Null) {
            return v;
        }
        let v = self.safe_string(obj, k2, &[]);
        if !matches!(v, Value::Null) {
            v
        } else {
            arg_default(optional_args)
        }
    }

    pub fn safe_string_n(&self, obj: impl crate::value::KeyRead, keys: impl crate::value::LookupKeys, optional_args: &[Value]) -> Value {
        for k in keys.lookup_keys() {
            let v = self.safe_string(&obj, k, &[]);
            if !matches!(v, Value::Null) {
                return v;
            }
        }
        arg_default(optional_args)
    }

    // NB: case-transform the *found* value only, and return the default
    // UNCHANGED — matching TS `safeStringLower/Upper` (type.ts), which lower/
    // upper-cases `String(x)` when the key resolves and otherwise returns
    // `$default` verbatim. Passing the default through `safe_string` first
    // (and then casing the result) wrongly lower-cased mixed-case defaults
    // such as hyperliquid's checksummed builder address.
    pub fn safe_string_upper(&self, obj: impl crate::value::KeyRead, key: Value, optional_args: &[Value]) -> Value {
        let v = self.safe_string(obj, key, &[]);
        if !matches!(v, Value::Null) {
            if let Value::Str(s) = v {
                return Value::Str(s.to_uppercase().into());
            }
            return v;
        }
        arg_default(optional_args)
    }

    /// `safe_string_upper` with a `&str` key — the `safe_*_k` twin.
    #[inline]
    pub fn safe_string_upper_k(&self, obj: impl crate::value::KeyRead, key: &str, optional_args: &[Value]) -> Value {
        let v = self.safe_string_k(obj, key, &[]);
        if !matches!(v, Value::Null) {
            if let Value::Str(s) = v {
                return Value::Str(s.to_uppercase().into());
            }
            return v;
        }
        arg_default(optional_args)
    }

    /// `safe_string_upper_k` without the box: the found value is upper-cased, a
    /// default is returned verbatim (`None` where the boxed helper yields `Null`).
    #[inline]
    pub fn safe_string_upper_k_opt(&self, obj: impl crate::value::KeyRead, key: &str, optional_args: &[Value]) -> Option<String> {
        cased_or_default(self.safe_string_k_opt(obj, key, &[]), true, optional_args)
    }

    pub fn safe_string_lower_n(&self, obj: impl crate::value::KeyRead, keys: impl crate::value::LookupKeys, optional_args: &[Value]) -> Value {
        for k in keys.lookup_keys() {
            let v = self.safe_string(&obj, k, &[]);
            if !matches!(v, Value::Null) {
                if let Value::Str(s) = v {
                    return Value::Str(s.to_lowercase().into());
                }
                return v;
            }
        }
        arg_default(optional_args)
    }

    pub fn safe_string_upper_n(&self, obj: impl crate::value::KeyRead, keys: impl crate::value::LookupKeys, optional_args: &[Value]) -> Value {
        for k in keys.lookup_keys() {
            let v = self.safe_string(&obj, k, &[]);
            if !matches!(v, Value::Null) {
                if let Value::Str(s) = v {
                    return Value::Str(s.to_uppercase().into());
                }
                return v;
            }
        }
        arg_default(optional_args)
    }

    pub fn safe_string_lower(&self, obj: impl crate::value::KeyRead, key: Value, optional_args: &[Value]) -> Value {
        let v = self.safe_string(obj, key, &[]);
        if !matches!(v, Value::Null) {
            if let Value::Str(s) = v {
                return Value::Str(s.to_lowercase().into());
            }
            return v;
        }
        arg_default(optional_args)
    }

    /// `safe_string_lower` with a `&str` key — the `safe_*_k` twin of the
    /// lookup above (same `key_read` path as the rest of the family).
    #[inline]
    pub fn safe_string_lower_k(&self, obj: impl crate::value::KeyRead, key: &str, optional_args: &[Value]) -> Value {
        let v = self.safe_string_k(obj, key, &[]);
        if !matches!(v, Value::Null) {
            if let Value::Str(s) = v {
                return Value::Str(s.to_lowercase().into());
            }
            return v;
        }
        arg_default(optional_args)
    }

    /// `safe_string_lower_k` without the box: the found value is lower-cased, a
    /// default is returned verbatim (`None` where the boxed helper yields `Null`).
    #[inline]
    pub fn safe_string_lower_k_opt(&self, obj: impl crate::value::KeyRead, key: &str, optional_args: &[Value]) -> Option<String> {
        cased_or_default(self.safe_string_k_opt(obj, key, &[]), false, optional_args)
    }

    pub fn safe_string_lower2(
        &self,
        obj: impl crate::value::KeyRead,
        k1: Value,
        k2: Value,
        optional_args: &[Value],
    ) -> Value {
        let v = self.safe_string2(obj, k1, k2, &[]);
        if !matches!(v, Value::Null) {
            if let Value::Str(s) = v {
                return Value::Str(s.to_lowercase().into());
            }
            return v;
        }
        arg_default(optional_args)
    }

    pub fn safe_string_upper2(
        &self,
        obj: impl crate::value::KeyRead,
        k1: Value,
        k2: Value,
        optional_args: &[Value],
    ) -> Value {
        let v = self.safe_string2(obj, k1, k2, &[]);
        if !matches!(v, Value::Null) {
            if let Value::Str(s) = v {
                return Value::Str(s.to_uppercase().into());
            }
            return v;
        }
        arg_default(optional_args)
    }

    /// `safe_string_lower` without the box (Value key): see `cased_or_default`.
    #[inline]
    pub fn safe_string_lower_opt(&self, obj: impl crate::value::KeyRead, key: Value, optional_args: &[Value]) -> Option<String> {
        cased_or_default(self.safe_string_opt(obj, key, &[]), false, optional_args)
    }

    /// `safe_string_upper` without the box (Value key): see `cased_or_default`.
    #[inline]
    pub fn safe_string_upper_opt(&self, obj: impl crate::value::KeyRead, key: Value, optional_args: &[Value]) -> Option<String> {
        cased_or_default(self.safe_string_opt(obj, key, &[]), true, optional_args)
    }

    /// `safe_string_lower2` without the box: see `cased_or_default`.
    #[inline]
    pub fn safe_string_lower2_opt(&self, obj: impl crate::value::KeyRead, k1: Value, k2: Value, optional_args: &[Value]) -> Option<String> {
        cased_or_default(self.safe_string2_opt(obj, k1, k2, &[]), false, optional_args)
    }

    /// `safe_string_upper2` without the box: see `cased_or_default`.
    #[inline]
    pub fn safe_string_upper2_opt(&self, obj: impl crate::value::KeyRead, k1: Value, k2: Value, optional_args: &[Value]) -> Option<String> {
        cased_or_default(self.safe_string2_opt(obj, k1, k2, &[]), true, optional_args)
    }

    /// `safe_string_lower_n` without the box: see `cased_or_default`.
    #[inline]
    pub fn safe_string_lower_n_opt(&self, obj: impl crate::value::KeyRead, keys: impl crate::value::LookupKeys, optional_args: &[Value]) -> Option<String> {
        cased_or_default(self.safe_string_n_opt(obj, keys, &[]), false, optional_args)
    }

    /// `safe_string_upper_n` without the box: see `cased_or_default`.
    #[inline]
    pub fn safe_string_upper_n_opt(&self, obj: impl crate::value::KeyRead, keys: impl crate::value::LookupKeys, optional_args: &[Value]) -> Option<String> {
        cased_or_default(self.safe_string_n_opt(obj, keys, &[]), true, optional_args)
    }

    // ── request bookkeeping (hand-written, above the transpile marker) ──
    fn request_updates(&self) -> std::sync::MutexGuard<'_, crate::exchange::RequestUpdates> {
        self.internals.request_updates.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Publish shared setter calls to the public fields. `to_value` and `get_fetch_cache` see them immediately.
    pub fn flush_request_bookkeeping(&mut self) {
        let updates = self.internals.request_updates.get_mut().unwrap_or_else(|e| e.into_inner());
        if let Some(ts) = updates.timestamp.take() { self.lastRestRequestTimestamp = ts; }
        if let Some(fields) = updates.request.take() {
            [self.last_request_headers, self.last_request_body, self.last_request_url] = fields;
        }
        if let Some(history) = updates.history.take() { self.fetchHistoryCache = history; }
    }

    /// Shared writes are visible via `prop`; call `flush_request_bookkeeping` before reading fields directly.
    pub fn set_last_rest_request_timestamp(&self) {
        self.request_updates().timestamp = Some(Value::Int(self.milliseconds()));
    }

    /// Shared writes are visible via `prop`; call `flush_request_bookkeeping` before reading fields directly.
    pub fn set_last_request(&self, request: Value) {
        self.request_updates().request = Some(request_fields(&request));
    }

    pub fn get_fetch_cache(&self) -> Value {
        Value::Arr(Arc::clone(self.request_updates().history.as_ref().unwrap_or(&self.fetchHistoryCache)))
    }

    /// Shared writes are visible via `get_fetch_cache`; flush before reading fields directly.
    pub fn add_fetch_cache(&self, data: Value) {
        let size = self.fetchHistoryCacheSize.as_f64().unwrap_or(f64::NAN);
        if size <= 0.0 { return; }
        let mut updates = self.request_updates();
        let history = updates.history.get_or_insert_with(|| Arc::clone(&self.fetchHistoryCache));
        push_fetch(history, size, data);
    }

    // The generated fetch path has exclusive access: update the fields directly without locking or copying the cache.
    pub(crate) fn set_last_rest_request_timestamp_mut(&mut self) {
        self.flush_request_bookkeeping();
        self.lastRestRequestTimestamp = Value::Int(self.milliseconds());
    }

    pub(crate) fn set_last_request_mut(&mut self, request: Value) {
        self.flush_request_bookkeeping();
        [self.last_request_headers, self.last_request_body, self.last_request_url] = request_fields(&request);
    }

    pub(crate) fn add_fetch_cache_mut(&mut self, data: Value) {
        self.flush_request_bookkeeping();
        let size = self.fetchHistoryCacheSize.as_f64().unwrap_or(f64::NAN);
        if size <= 0.0 { return; }
        push_fetch(&mut self.fetchHistoryCache, size, data);
    }

    // ── WS (pro) stubs ─────────────────────────────────────────────────────
    // The transpiled pro/<id>.rs files reference `self.watch()`, `self.client()`,
    // `self.spawn()` etc. from the WS Client infrastructure that hasn't been
    // ported yet. These stubs make the WS-extends-REST inheritance compile —
    // calls at runtime panic with a clear "WS not yet ported" error so we
    // surface the gap loudly instead of silently no-op'ing.
    //
    // `watch()` / `watch_multiple()` are the WS drive loop and live in the
    // `ExchangeRuntime` trait (generic `self`) so they can dispatch to the
    // concrete Core's `handle_message` override — see exchange.rs.
    //
    // `client(url)` returns the client-handle `Value` (`Map{url, subscriptions,
    // futures}`) the transpiled `handle_message` reads; the live connection is
    // established lazily by `watch()`.
    pub fn client<'a>(&mut self, url: impl Into<Option<&'a str>>) -> Value {
        match url.into() {
            Some(url) => crate::pro::ws_client::client_value(url),
            None => Value::Null,
        }
    }
    // `spawn(fn, ...)` / `delay(ms, fn, ...)`: the transpiler lowers the JS
    // function reference to `Value::Null` (it has no Rust callable to pass), so
    // these can't invoke the coroutine and are necessarily no-ops. Background
    // keep-alive/auth-refresh loops that rely on them are a known gap.
    pub fn spawn(&self, args: &[Value]) -> Value {
        // args = [ method_name, ...call_args ]; queue it for the drive loop.
        if let Some(Value::Str(name)) = args.get(0) {
            let call_args: Vec<Value> = args.get(1..).map(|s| s.to_vec()).unwrap_or_default();
            enqueue_spawn(name, call_args);
        }
        Value::Null
    }
    pub async fn delay(&mut self, ms: Value, args: &[Value]) -> Value {
        // `delay(ms, method, ...args)` schedules a coroutine after a warm-up
        // delay (bitvavo's snapshot fetch, htx's resync retry) or on a long
        // period (binance's `keepAliveListenKey`, every 20 min). We can't sleep
        // and then call it — that needs &mut self — so queue it with its
        // deadline; the WS drive loop bounds its socket read by the earliest
        // deadline and runs the coroutine when it comes due.
        if let Some(Value::Str(name)) = args.get(0) {
            let call_args: Vec<Value> = args.get(1..).map(|s| s.to_vec()).unwrap_or_default();
            enqueue_spawn_after(name, call_args, ms.as_f64().unwrap_or(0.0) as i64);
        }
        Value::Null
    }
    pub fn order_book(&self, args: &[Value]) -> crate::pro::order_book::Book {
        crate::pro::order_book::new_book(crate::pro::order_book::BOOK_PLAIN, 
            crate::runtime::get_arg(args, 0, Value::Null),
            crate::runtime::get_arg(args, 1, Value::Null),
        )
    }
    pub fn indexed_order_book(&self, args: &[Value]) -> crate::pro::order_book::Book {
        crate::pro::order_book::new_book(crate::pro::order_book::BOOK_INDEXED, 
            crate::runtime::get_arg(args, 0, Value::Null),
            crate::runtime::get_arg(args, 1, Value::Null),
        )
    }
    pub fn counted_order_book(&self, args: &[Value]) -> crate::pro::order_book::Book {
        crate::pro::order_book::new_book(crate::pro::order_book::BOOK_COUNTED, 
            crate::runtime::get_arg(args, 0, Value::Null),
            crate::runtime::get_arg(args, 1, Value::Null),
        )
    }
    pub async fn un_watch(&mut self, _topic: Value, _args: &[Value]) -> Value {
        Value::Null
    }
    pub fn send(&self, _payload: Value) -> Value {
        Value::Null
    }
    pub fn lock_id(&self, _args: &[Value]) -> Value {
        Value::Null
    }
    pub fn unlock_id(&self, _args: &[Value]) -> Value {
        Value::Null
    }
    pub fn lock_last_nonce(&self, _args: &[Value]) -> Value {
        Value::Null
    }
    pub fn unlock_last_nonce(&self, _args: &[Value]) -> Value {
        Value::Null
    }
    pub fn extend_exchange_options(&self, _args: &[Value]) -> Value {
        Value::Null
    }
    pub fn on_error(&self, _args: &[Value]) -> Value {
        Value::Null
    }
    pub fn on_close(&self, _args: &[Value]) -> Value {
        Value::Null
    }
    /// `crc32(str, signed)` — IEEE CRC-32; `signed = true` reinterprets the u32 as signed i32.
    pub fn crc32(&self, s: &str, signed: bool) -> i64 {
        let mut crc: u32 = 0xFFFF_FFFF;
        for &b in s.as_bytes() {
            crc ^= b as u32;
            for _ in 0..8 {
                crc = if crc & 1 != 0 { (crc >> 1) ^ 0xEDB8_8320 } else { crc >> 1 };
            }
        }
        crc = !crc;
        if signed { crc as i32 as i64 } else { crc as i64 }
    }
    /// `decode_proto_msg(message)` — exchange-specific protobuf decoder for mexc binary frames.
    pub fn decode_proto_msg(&self, args: &[Value]) -> Value {
        match args.get(0) {
            Some(v) if is_byte_array(v) => {
                let bytes = crate::exchange::value_to_bytes(v);
                decode_mexc_proto(&bytes)
            }
            Some(v) => v.clone(),
            None => Value::Null,
        }
    }
    // ── hand-written base helpers ──────────────────────────────────────────
    // These live above the `METHODS BELOW THIS LINE ARE TRANSPILED` marker in
    // ts/src/base/Exchange.ts, so they are language-specific hand-written code
    // rather than transpiled into exchange_generated.rs.

    /// `remove0xPrefix(hexData)` — strips a leading `0x`/`0X` if present.
    pub fn remove0x_prefix(&self, hex_data: Value) -> Value {
        match &hex_data {
            Value::Str(s) if s.len() >= 2 && (&s[0..2] == "0x" || &s[0..2] == "0X") => {
                Value::Str(s[2..].to_string().into())
            }
            _ => hex_data,
        }
    }

    /// `handleHttpStatusCode(code, reason, url, method, body)` — throws the
    /// `httpExceptions` class for the status; a status outside the table passes.
    pub fn handle_http_status_code(&self, code: Value, reason: Value, url: Value, method: Value, body: Value) {
        let code_as_string = Value::Str(code.to_string().into());
        if let Some(error_class) = self.httpExceptions.get(code_as_string.as_str().unwrap_or_default()) {
            let message = [&self.id, &method, &url, &code_as_string, &reason, &body]
                .iter()
                .map(|part| part.to_string())
                .collect::<Vec<_>>()
                .join(" ");
            panic!("{}", crate::exchange_errors::create_error(&error_class.to_string(), message));
        }
    }

    /// `randNumber(size)` — a random integer with `size` decimal digits.
    pub fn rand_number(&self, size: Value) -> i64 {
        use rsa::rand_core::{OsRng, RngCore};
        let n = size.as_i64().unwrap_or(0).max(0) as usize;
        let mut s = String::new();
        let mut byte = [0u8; 1];
        while s.len() < n {
            OsRng.fill_bytes(&mut byte);
            // Reject 250..=255 so every digit is equally likely.
            if byte[0] < 250 {
                s.push(char::from(b'0' + byte[0] % 10));
            }
        }
        s.parse::<i64>().unwrap_or(0)
    }

    /// `randomBytes(length)` — `length` random bytes as a hex string.
    pub fn random_bytes(&self, length: Value) -> String {
        use rsa::rand_core::{OsRng, RngCore};
        let n = length.as_i64().unwrap_or(0).max(0) as usize;
        let mut bytes = vec![0u8; n];
        OsRng.fill_bytes(&mut bytes);
        crate::exchange::hex_encode(bytes)
    }

    /// `convertToBigInt(value)` — the Value-bag has no distinct bigint type,
    /// so coerce to a 64-bit integer.
    pub fn convert_to_big_int(&self, value: Value) -> Value {
        match &value {
            Value::Int(_) => value,
            Value::Float(f) => Value::Int(*f as i64),
            Value::Str(s) => {
                let t = s.trim();
                // A uint256 (e.g. polymarket tokenId) overflows i64; keep the
                // decimal/0x-hex string so downstream big-int consumers
                // (eth_abi_encode) encode the full value instead of truncating.
                match t.parse::<i64>() {
                    Ok(n) => Value::Int(n),
                    Err(_) => Value::Str(t.to_string().into()),
                }
            }
            _ => Value::Int(0),
        }
    }

    /// `fixStringifiedJsonMembers(content)` — un-escapes a JSON string whose
    /// members are themselves stringified JSON (used by bingx).
    pub fn fix_stringified_json_members(&self, content: Value) -> Value {
        match &content {
            Value::Str(s) => Value::Str(
                s.replace('\\', "")
                    .replace("\"{", "{")
                    .replace("}\"", "}")
                    .replace("\"[", "[")
                    .replace("]\"", "]").into(),
            ),
            _ => content,
        }
    }

    /// `uuid5(namespace, name)` — RFC-4122 v5 (SHA-1 based) UUID.
    pub fn uuid5(&self, namespace: Value, name: Value) -> Value {
        use sha1::{Digest, Sha1};
        let ns = namespace.as_str().unwrap_or("").replace('-', "");
        let mut data: Vec<u8> = Vec::new();
        let mut i = 0;
        while i + 1 < ns.len() {
            if let Ok(b) = u8::from_str_radix(&ns[i..i + 2], 16) {
                data.push(b);
            }
            i += 2;
        }
        data.extend_from_slice(name.as_str().unwrap_or("").as_bytes());
        let mut hasher = Sha1::new();
        hasher.update(&data);
        let mut hash = hasher.finalize().to_vec();
        hash[6] = (hash[6] & 0x0f) | 0x50;
        hash[8] = (hash[8] & 0x3f) | 0x80;
        let h = crate::exchange::hex_encode(&hash[0..16]);
        Value::Str(format!(
            "{}-{}-{}-{}-{}",
            &h[0..8],
            &h[8..12],
            &h[12..16],
            &h[16..20],
            &h[20..32]
        ).into())
    }

    /// `ethAbiEncode(types, values)` — Solidity `abi.encode` of a head-only
    /// (all-static) tuple: every element becomes one 32-byte word. Supports the
    /// static types the callers use (address, bytesN, uint*/int*, bool). Dynamic
    /// types (`bytes`, `string`, arrays) are not needed (polymarket ERC-7739) and
    /// return Null. Values arrive as: bytesN → binary `Value::Arr` (or 0x-hex
    /// string); uint/int → `Value::Int` or a decimal/0x-hex string (big uint256
    /// like tokenId exceed i64, so string form is preserved by convert_to_big_int);
    /// address → 0x-hex string. Result is the encoded bytes (`None` on an unsupported type).
    pub fn eth_abi_encode(&self, types: Value, values: Value) -> Option<crate::value::Bytes> {
        use num_bigint::BigInt;
        let ts: Vec<Value> = match &types {
            Value::Arr(a) => (**a).clone(),
            _ => return None,
        };
        let vs: Vec<Value> = match &values {
            Value::Arr(a) => (**a).clone(),
            _ => return None,
        };
        let to_bytes = |v: &Value| -> Vec<u8> {
            match v {
                Value::Arr(a) => a
                    .iter()
                    .filter_map(|x| {
                        if let Value::Int(n) = x {
                            Some(*n as u8)
                        } else {
                            None
                        }
                    })
                    .collect(),
                Value::Str(s) => crate::exchange::hex_decode(s.trim_start_matches("0x")).unwrap_or_default(),
                _ => Vec::new(),
            }
        };
        let to_bigint = |v: &Value| -> BigInt {
            match v {
                Value::Int(n) => BigInt::from(*n),
                Value::Float(f) => BigInt::from(*f as i64),
                Value::Str(s) => {
                    let t = s.trim();
                    if let Some(h) = t.strip_prefix("0x") {
                        BigInt::parse_bytes(h.as_bytes(), 16).unwrap_or_default()
                    } else {
                        BigInt::parse_bytes(t.as_bytes(), 10).unwrap_or_default()
                    }
                }
                _ => BigInt::from(0),
            }
        };
        let mut out: Vec<u8> = Vec::new();
        for (t, v) in ts.iter().zip(vs.iter()) {
            let ty = match t {
                Value::Str(s) => s.as_ref(),
                _ => return None,
            };
            let mut word = [0u8; 32];
            if ty == "address" {
                let b = to_bytes(v);
                let n = b.len().min(20);
                word[32 - n..].copy_from_slice(&b[b.len() - n..]);
            } else if ty.starts_with("bytes") && ty != "bytes" {
                // fixed bytesN — left-aligned
                let b = to_bytes(v);
                let n = b.len().min(32);
                word[..n].copy_from_slice(&b[..n]);
            } else if ty.starts_with("uint") || ty.starts_with("int") {
                // uintN/intN — validate the declared bit width, reject
                // negative-for-unsigned / overflow, then encode (review #15).
                word = crate::exchange::eip712_int_word(ty, &to_bigint(v));
            } else if ty == "bool" {
                if matches!(v, Value::Bool(true)) {
                    word[31] = 1;
                }
            } else {
                return None; // unsupported (dynamic) type
            }
            out.extend_from_slice(&word);
        }
        Some(crate::value::Bytes::of(&out))
    }

    /// `setProperty(this, key, value)` — dynamic field setter. The typed
    /// `Exchange` struct has no Value-shaped dynamic field store, so this
    /// is currently a no-op (the receiver arg is dropped by the transpiler).
    pub fn set_property(&self, _property: Value, _optional_args: &[Value]) -> Value {
        Value::Null
    }

    // ── exchange-specific signing helpers (above-the-marker base methods) ──
    // These wrap heavy crypto (curve25519, StarkNet, dydx protobuf, lighter
    // zk-proofs) that has not yet been ported to Rust. The terminal
    // signature-producing methods fail loudly with NotSupported rather than
    // returning a null/empty signature — an unsigned request silently sent to an
    // exchange is worse than an explicit error (review #4). The static request
    // fixtures mark the affected private cases `disabledRS`, as Go/Java do.

    /// Fail loudly for an unported crypto/signing primitive. Diverges (`-> !`),
    /// so it satisfies any `-> Value` stub body.
    fn crypto_not_supported(&self, what: &str) -> ! {
        let id = match &self.id {
            Value::Str(s) => s.clone(),
            _ => String::new().into(),
        };
        panic!(
            "{}",
            crate::exchange_errors::not_supported(Value::Str(format!(
                "{id} {what}() signing is not implemented in the Rust port yet"
            ).into(),))
        );
    }

    /// `retrieveStarkAccount(signature, accountClassHash, accountProxyClassHash)`.
    pub fn retrieve_stark_account(
        &self,
        _signature: Value,
        _class_hash: Value,
        _proxy_hash: Value,
    ) -> Value {
        Value::Null
    }

    /// `starknetEncodeStructuredData(domain, messageTypes, messageData, address)`.
    pub fn starknet_encode_structured_data(
        &self,
        _domain: Value,
        _types: Value,
        _data: Value,
        _address: Value,
    ) -> Value {
        Value::Null
    }

    /// `starknetSign(msgHash, pri)`.
    pub fn starknet_sign(&self, _msg_hash: Value, _pri: Value) -> Value {
        self.crypto_not_supported("starknetSign")
    }

    /// `extendedStarknetSign(msgHash, pri)` — starknet-curve signing for the
    /// `extended` exchange. Stub: starknet crypto (poseidon/stark-curve) is
    /// not ported to Rust yet, matching `starknet_sign` above.
    pub fn extended_starknet_sign(&self, _msg_hash: Value, _pri: Value) -> String {
        self.crypto_not_supported("extendedStarknetSign")
    }

    /// `extendedStarknetGetSelectorFromName(name)`.
    pub fn extended_starknet_get_selector_from_name(&self, _name: Value) -> Value {
        Value::Null
    }

    /// `extendedStarknetComputePoseidonHashOnElements(data)`.
    pub fn extended_starknet_compute_poseidon_hash_on_elements(&self, _data: Value) -> Value {
        Value::Null
    }

    /// `toDydxLong(numStr)`.
    pub fn to_dydx_long(&self, _num_str: Value) -> Value {
        Value::Null
    }

    /// `retrieveDydxCredentials(entropy)`.
    pub fn retrieve_dydx_credentials(&self, _entropy: Value) -> Value {
        Value::Null
    }

    /// `loadDydxProtos()`.
    pub async fn load_dydx_protos(&self) -> Value {
        Value::Null
    }

    /// `encodeDydxTxRaw(signDoc, signature)`.
    pub fn encode_dydx_tx_raw(&self, _sign_doc: Value, _signature: Value) -> Value {
        self.crypto_not_supported("encodeDydxTxRaw")
    }

    /// `encodeDydxTxForSimulation(message, memo, sequence, publicKey)`.
    pub fn encode_dydx_tx_for_simulation(
        &self,
        _message: Value,
        _memo: Value,
        _sequence: Value,
        _public_key: Value,
    ) -> Value {
        Value::Null
    }

    /// `encodeDydxTxForSigning(message, memo, chainId, account, authenticators, fee?)`.
    pub fn encode_dydx_tx_for_signing(
        &self,
        _message: Value,
        _memo: Value,
        _chain_id: Value,
        _account: Value,
        _authenticators: Value,
        _optional_args: &[Value],
    ) -> Value {
        Value::Null
    }

    /// `loadLighterLibrary(libraryPath, chainId, privateKey, apiKeyIndex, accountIndex, createClient?)`.
    pub async fn load_lighter_library(
        &self,
        _library_path: Value,
        _chain_id: Value,
        _private_key: Value,
        _api_key_index: Value,
        _account_index: Value,
        _optional_args: &[Value],
    ) -> Value {
        Value::Null
    }

    /// `lighterCreateClient(signer, chainId, privateKey, apiKeyIndex, accountIndex)`.
    pub fn lighter_create_client(
        &self,
        _signer: Value,
        _chain_id: Value,
        _private_key: Value,
        _api_key_index: Value,
        _account_index: Value,
    ) -> Value {
        Value::Null
    }

    /// `lighterGenerateApiKey(signer)`.
    pub fn lighter_generate_api_key(&self, _signer: Value) -> Value {
        self.crypto_not_supported("lighterGenerateApiKey")
    }

    /// `getZKTransferSignatureObj(seeds, order)` — apex StarkEx signing.
    pub async fn get_zk_transfer_signature_obj(
        &self,
        _seeds: Value,
        _optional_args: &[Value],
    ) -> Value {
        self.crypto_not_supported("getZKTransferSignatureObj")
    }

    /// `getZKContractSignatureObj(seeds, order)` — apex StarkEx signing.
    pub async fn get_zk_contract_signature_obj(
        &self,
        _seeds: Value,
        _optional_args: &[Value],
    ) -> Value {
        self.crypto_not_supported("getZKContractSignatureObj")
    }

    /// `futuresTransfer(code, amount, type, params?)` — binance futures
    /// wallet transfer; inherited by binancecoinm / binanceusdm.
    pub async fn futures_transfer(
        &self,
        _code: &str,
        _amount: Value,
        _transfer_type: Value,
        _optional_args: &[Value],
    ) -> Value {
        Value::Null
    }

    /// `lighterSign*(signer, request)` — lighter zk-proof signing helpers.
    pub fn lighter_sign_create_order(&self, _signer: Value, _request: Value) -> Value {
        self.crypto_not_supported("lighterSignCreateOrder")
    }
    pub fn lighter_sign_create_grouped_orders(&self, _signer: Value, _request: Value) -> Value {
        self.crypto_not_supported("lighterSignCreateGroupedOrders")
    }
    pub fn lighter_sign_cancel_order(&self, _signer: Value, _request: Value) -> Value {
        self.crypto_not_supported("lighterSignCancelOrder")
    }
    pub fn lighter_sign_cancel_all_orders(&self, _signer: Value, _request: Value) -> Value {
        self.crypto_not_supported("lighterSignCancelAllOrders")
    }
    pub fn lighter_sign_withdraw(&self, _signer: Value, _request: Value) -> Value {
        self.crypto_not_supported("lighterSignWithdraw")
    }
    pub fn lighter_sign_create_sub_account(&self, _signer: Value, _request: Value) -> Value {
        self.crypto_not_supported("lighterSignCreateSubAccount")
    }
    pub fn lighter_sign_modify_order(&self, _signer: Value, _request: Value) -> Value {
        self.crypto_not_supported("lighterSignModifyOrder")
    }
    pub fn lighter_sign_transfer(&self, _signer: Value, _request: Value) -> Value {
        self.crypto_not_supported("lighterSignTransfer")
    }
    pub fn lighter_sign_update_leverage(&self, _signer: Value, _request: Value) -> Value {
        self.crypto_not_supported("lighterSignUpdateLeverage")
    }
    pub fn lighter_sign_update_margin(&self, _signer: Value, _request: Value) -> Value {
        self.crypto_not_supported("lighterSignUpdateMargin")
    }
    pub fn lighter_sign_approve_integrator(&self, _signer: Value, _request: Value) -> Value {
        self.crypto_not_supported("lighterSignApproveIntegrator")
    }
    pub fn lighter_sign_change_pubkey(&self, _signer: Value, _request: Value) -> Value {
        self.crypto_not_supported("lighterSignChangePubkey")
    }
    pub fn lighter_create_auth_token(&self, _signer: Value, _request: Value) -> Value {
        self.crypto_not_supported("lighterCreateAuthToken")
    }

    /// `urlencodeWithArrayRepeat(params)` — `qs.stringify(object, { arrayFormat: 'repeat' })`:
    /// array values repeat the key (`a=1&a=2`); scalars encode normally.
    pub fn urlencode_with_array_repeat(&self, params: impl crate::value::EncodeOperand) -> String {
        params.with_operand(|params| {
        let Value::Dict(m) = params else {
            return String::new();
        };
        let mut pairs: Vec<String> = Vec::new();
        for (k, v) in m.iter() {
            let key = crate::exchange::url_pct(k);
            match v {
                Value::Arr(items) => {
                    for item in items.iter() {
                        pairs.push(format!(
                            "{}={}",
                            key,
                            crate::exchange::url_pct(&item.to_string())
                        ));
                    }
                }
                other => {
                    pairs.push(format!(
                        "{}={}",
                        key,
                        crate::exchange::url_pct(&other.to_string())
                    ));
                }
            }
        }
        pairs.join("&")
        })
    }

    pub fn safe_integer_i64(&self, obj: impl crate::value::KeyRead, key: impl crate::value::ScalarArg) -> Option<i64> {
        integer_value(self.safe_value(obj, key, &[]))
    }

    pub fn safe_integer2_i64(&self, obj: impl crate::value::KeyRead, k1: Value, k2: Value) -> Option<i64> {
        self.safe_integer_i64(&obj, k1).or_else(|| self.safe_integer_i64(obj, k2))
    }

    pub fn safe_integer_n_i64(&self, obj: impl crate::value::KeyRead, keys: impl crate::value::LookupKeys) -> Option<i64> {
        keys.lookup_keys().find_map(|k| self.safe_integer_i64(&obj, k))
    }

    pub fn safe_integer_omit_zero_i64(&self, obj: impl crate::value::KeyRead, key: Value) -> Option<i64> {
        self.safe_integer_i64(obj, key).filter(|n| *n != 0)
    }

    pub fn safe_integer(&self, obj: impl crate::value::KeyRead, key: impl crate::value::ScalarArg, optional_args: &[Value]) -> Value {
        self.safe_integer_i64(obj, key).map_or_else(|| arg_default(optional_args), Value::Int)
    }

    pub fn safe_integer2(&self, obj: impl crate::value::KeyRead, k1: Value, k2: Value, optional_args: &[Value]) -> Value {
        self.safe_integer2_i64(obj, k1, k2).map_or_else(|| arg_default(optional_args), Value::Int)
    }

    pub fn safe_integer_n(&self, obj: impl crate::value::KeyRead, keys: impl crate::value::LookupKeys, optional_args: &[Value]) -> Value {
        self.safe_integer_n_i64(obj, keys).map_or_else(|| arg_default(optional_args), Value::Int)
    }



    // Multiply before truncation. Factors, unlike source values, must be numeric, not numeric strings.
    pub fn safe_integer_product_i64(&self, obj: impl crate::value::KeyRead, key: Value, factor: Value) -> Option<i64> {
        Some((self.safe_float_f64(obj, key)? * factor.as_f64()?) as i64)
    }

    pub fn safe_integer_product_k_i64(&self, obj: impl crate::value::KeyRead, key: &str, factor: Value) -> Option<i64> {
        Some((self.safe_float_k_f64(obj, key)? * factor.as_f64()?) as i64)
    }

    pub fn safe_integer_product2_i64(&self, obj: impl crate::value::KeyRead, k1: Value, k2: Value, factor: Value) -> Option<i64> {
        Some((self.safe_float2_f64(obj, k1, k2)? * factor.as_f64()?) as i64)
    }

    pub fn safe_integer_product_n_i64(&self, obj: impl crate::value::KeyRead, keys: impl crate::value::LookupKeys, factor: Value) -> Option<i64> {
        Some((self.safe_float_n_f64(obj, keys)? * factor.as_f64()?) as i64)
    }

    pub fn safe_integer_product(&self, obj: impl crate::value::KeyRead, key: Value, factor: Value, optional_args: &[Value]) -> Value {
        self.safe_integer_product_i64(obj, key, factor).map_or_else(|| arg_default(optional_args), Value::Int)
    }

    #[inline]
    pub fn safe_integer_product_k(&self, obj: impl crate::value::KeyRead, key: &str, factor: Value, optional_args: &[Value]) -> Value {
        self.safe_integer_product_k_i64(obj, key, factor).map_or_else(|| arg_default(optional_args), Value::Int)
    }

    pub fn safe_integer_product2(&self, obj: impl crate::value::KeyRead, k1: Value, k2: Value, factor: Value, optional_args: &[Value]) -> Value {
        self.safe_integer_product2_i64(obj, k1, k2, factor).map_or_else(|| arg_default(optional_args), Value::Int)
    }

    pub fn safe_integer_product_n(&self, obj: impl crate::value::KeyRead, keys: impl crate::value::LookupKeys, factor: Value, optional_args: &[Value]) -> Value {
        self.safe_integer_product_n_i64(obj, keys, factor).map_or_else(|| arg_default(optional_args), Value::Int)
    }

    pub fn safe_timestamp_i64(&self, obj: impl crate::value::KeyRead, key: Value) -> Option<i64> {
        self.safe_integer_product_i64(obj, key, Value::Int(1000))
    }

    pub fn safe_timestamp_k_i64(&self, obj: impl crate::value::KeyRead, key: &str) -> Option<i64> {
        self.safe_integer_product_k_i64(obj, key, Value::Int(1000))
    }

    pub fn safe_timestamp2_i64(&self, obj: impl crate::value::KeyRead, k1: Value, k2: Value) -> Option<i64> {
        self.safe_integer_product2_i64(obj, k1, k2, Value::Int(1000))
    }

    pub fn safe_timestamp_n_i64(&self, obj: impl crate::value::KeyRead, keys: impl crate::value::LookupKeys) -> Option<i64> {
        self.safe_integer_product_n_i64(obj, keys, Value::Int(1000))
    }

    pub fn safe_timestamp2(
        &self,
        obj: impl crate::value::KeyRead,
        k1: Value,
        k2: Value,
        optional_args: &[Value],
    ) -> Value {
        self.safe_integer_product2(obj, k1, k2, Value::Int(1000), optional_args)
    }

    pub fn safe_timestamp_n(&self, obj: impl crate::value::KeyRead, keys: impl crate::value::LookupKeys, optional_args: &[Value]) -> Value {
        self.safe_integer_product_n(obj, keys, Value::Int(1000), optional_args)
    }

    pub fn safe_float_f64(&self, obj: impl crate::value::KeyRead, key: Value) -> Option<f64> {
        self.parse_number_f64(self.safe_value(obj, key, &[]))
    }

    pub fn safe_float2_f64(&self, obj: impl crate::value::KeyRead, k1: Value, k2: Value) -> Option<f64> {
        self.safe_float_f64(&obj, k1).or_else(|| self.safe_float_f64(obj, k2))
    }

    pub fn safe_float_n_f64(&self, obj: impl crate::value::KeyRead, keys: impl crate::value::LookupKeys) -> Option<f64> {
        keys.lookup_keys().find_map(|k| self.safe_float_f64(&obj, k))
    }

    pub fn safe_float(&self, obj: impl crate::value::KeyRead, key: Value, optional_args: &[Value]) -> Value {
        self.safe_float_f64(obj, key).map_or_else(|| arg_default(optional_args), Value::Float)
    }

    // ExchangeBase's dynamic number readers select the first string before parsing, unlike safe_float2/n.
    pub fn safe_number_f64(&self, obj: impl crate::value::KeyRead, key: Value) -> Option<f64> {
        self.parse_number_f64(self.safe_string_opt(obj, key, &[]))
    }

    pub fn safe_number2_f64(&self, obj: impl crate::value::KeyRead, k1: Value, k2: Value) -> Option<f64> {
        self.parse_number_f64(self.safe_string2_opt(obj, k1, k2, &[]))
    }

    pub fn safe_number_n_f64(&self, obj: impl crate::value::KeyRead, keys: impl crate::value::LookupKeys) -> Option<f64> {
        self.parse_number_f64(self.safe_string_n_opt(obj, keys, &[]))
    }

    pub fn safe_number_omit_zero_f64(&self, obj: impl crate::value::KeyRead, key: Value) -> Option<f64> {
        self.safe_number_f64(obj, key).filter(|n| *n != 0.0)
    }

    pub fn safe_timestamp(&self, obj: impl crate::value::KeyRead, key: Value, optional_args: &[Value]) -> Value {
        self.safe_timestamp_i64(obj, key).map_or_else(|| arg_default(optional_args), Value::Int)
    }

    #[inline]
    pub fn safe_timestamp_k(&self, obj: impl crate::value::KeyRead, key: &str, optional_args: &[Value]) -> Value {
        self.safe_timestamp_k_i64(obj, key).map_or_else(|| arg_default(optional_args), Value::Int)
    }

    /// `isEmpty(value)` — true when an array/dict is empty, or the
    /// value is null/undefined. Scalars (strings, numbers, bools) are
    /// never considered empty — mirrors `functions/generic.ts`.
    pub fn is_empty(&self, v: impl ContainerArg) -> Value {
        Value::Bool(v.container_empty())
    }

    pub fn value_is_defined(&self, v: impl std::borrow::Borrow<Value>) -> bool {
        !matches!(v.borrow(), Value::Null)
    }

    // ── extend / deep_extend / omit ─────────────────────────────────────────

    // Borrow scalar metadata directly when resolution requires no disambiguation.
    pub(crate) fn cached_single_symbol(&self, id: Option<&str>) -> Option<Value> {
        let [market] = self.markets_by_id.as_ref()?.get(id?)?.as_array()?.as_slice() else { return None };
        let symbol = market.as_map()?.get("symbol")?;
        symbol.as_str().filter(|s| !s.is_empty()).map(|_| symbol.clone())
    }

    pub(crate) fn cached_currency_code(&self, id: Option<&str>) -> Option<String> {
        let currency = self.currencies_by_id.as_ref()?.get(id?)?;
        currency.as_map()?.get("code")?.as_str().filter(|s| !s.is_empty()).map(str::to_owned)
    }

    // Only build a set for large string filters. Mixed values need in_array's comparison rules.
    pub(crate) fn filter_string_rows(&self, rows: &[Value], key: &Value, values: &Value) -> Option<crate::value::List> {
        let key = key.as_str()?;
        let values = values.as_array()?;
        if rows.len() < 64 || values.len() < 16 || values.len() > rows.len() * 4 {
            return None;
        }
        let wanted = values.iter().map(Value::as_str).collect::<Option<std::collections::HashSet<_>>>()?;
        let mut matches = Vec::with_capacity(rows.len().min(wanted.len()));
        for row in rows {
            let field = row.as_map()?.get(key)?.as_str()?;
            if wanted.contains(field) {
                matches.push(row.clone());
            }
        }
        Some(Arc::new(matches))
    }

    pub(crate) fn extend_parsed(&self, parsed: impl crate::value::ExtendHead, params: &Value) -> crate::value::Dict {
        if params.as_map().is_some_and(|m| m.is_empty()) {
            return Self::detach_subscription(parsed.into_dict_head());
        }
        self.extend_t(parsed, &[params])
    }

    pub fn extend(&self, a: impl crate::value::ExtendHead, optional_args: impl crate::value::MergeOperands) -> Value {
        let mut out = a.into_dict_head();
        optional_args.for_each_map(|m| {
            if !m.is_empty() {
                let target = Arc::make_mut(&mut out);
                for (k, v) in m.iter() {
                    target.insert(k.clone(), v.clone());
                }
            }
        });
        Value::Dict(Self::detach_subscription(out))
    }

    fn detach_subscription(mut out: crate::value::Dict) -> crate::value::Dict {
        // Even an empty merge must detach WebSocket subscription references.
        for tag in ["__ws_sub_ref", "__ws_subs_url"] {
            if out.contains_key(tag) {
                Arc::make_mut(&mut out).shift_remove(tag);
            }
        }
        out
    }

    pub fn deep_extend(&self, a: impl Into<Value>, optional_args: impl crate::value::MergeOperands) -> Value {
        fn merge(dst: Value, src: Value) -> Value {
            match (dst, src) {
                (Value::Dict(mut d), Value::Dict(s)) => {
                    let dm = Arc::make_mut(&mut d);
                    for (k, v) in Arc::unwrap_or_clone(s) {
                        let entry = dm.shift_remove(&k).unwrap_or(Value::Null);
                        dm.insert(k, merge(entry, v));
                    }
                    Value::Dict(d)
                }
                (_, src) => src,
            }
        }
        let mut current = a.into();
        optional_args.for_each_operand(|extra| {
            current = merge(std::mem::take(&mut current), extra);
        });
        current
    }

    pub fn omit(&self, obj: impl crate::value::OmitSource, keys: impl crate::value::OmitKeys, _optional_args: &[Value]) -> Value {
        match obj.into_operand() {
            Value::Dict(mut m) => {
                let mm = Arc::make_mut(&mut m);
                keys.for_each_key(|k| { mm.shift_remove(k); });
                Value::Dict(m)
            }
            other => other,
        }
    }

    /// Typed twins of `extend` / `deep_extend` / `omit`: the map the boxed result holds (`extend` always builds one),
    /// else the empty map (`_o`: `None`) for a non-dict pass-through.
    pub fn extend_t(&self, a: impl crate::value::ExtendHead, optional_args: impl crate::value::MergeOperands) -> crate::value::Dict {
        if let Value::Dict(m) = self.extend(a, optional_args) { m } else { crate::value::Dict::default() }
    }
    pub fn deep_extend_t(&self, a: impl Into<Value>, optional_args: impl crate::value::MergeOperands) -> crate::value::Dict {
        if let Value::Dict(m) = self.deep_extend(a, optional_args) { m } else { crate::value::Dict::default() }
    }
    pub fn omit_t(&self, obj: impl crate::value::OmitSource, keys: impl crate::value::OmitKeys, optional_args: &[Value]) -> crate::value::Dict {
        self.omit_o(obj, keys, optional_args).unwrap_or_default()
    }
    pub fn omit_o(&self, obj: impl crate::value::OmitSource, keys: impl crate::value::OmitKeys, optional_args: &[Value]) -> Option<crate::value::Dict> {
        if let Value::Dict(m) = self.omit(obj, keys, optional_args) { Some(m) } else { None }
    }

    pub fn omit_zero(&self, v: Value) -> Option<String> {
        // Mirrors TS `omitZero`: undefined/'' or any value that parses to
        // numeric 0 → undefined. The old `s == "0"` check missed "0.0",
        // "0.00", "0e0" etc. — e.g. gate echoes `gt_fee:"0.0"`, and
        // keeping it as a non-null fee left `safeTrade` with 3 fee
        // entries (so it couldn't collapse to a single `fee`).
        // The TS parameter is `string | undefined`; any other input reads as its text.
        match &v {
            Value::Null | Value::Int(0) => None,
            Value::Float(f) if *f == 0.0 => None,
            Value::Str(s) => {
                if s.is_empty() {
                    return None;
                }
                match s.parse::<f64>() {
                    Ok(n) if n == 0.0 => None,
                    _ => Some(s.to_string()),
                }
            }
            _ => Some(v.to_string()),
        }
    }

    // ── array / object utilities ────────────────────────────────────────────

    pub fn to_array(&self, v: impl Into<Value>) -> Value {
        let v: Value = v.into();
        // A WS cache (ArrayCache / order-book cache) keeps its entries in `_data`
        // or the shared cache registry, not the dict's meta fields — surface
        // those, else `to_array` would leak `__cacheKind`/counters/flags as rows.
        if let Some(entries) = crate::value::cache_entries(&v) {
            return Value::Arr(entries);
        }
        match v {
            Value::Arr(_) => v,
            Value::Dict(m) => Value::Array(m.values().cloned().collect()),
            Value::Null => Value::Array(vec![]),
            other => Value::Array(vec![other]),
        }
    }

    pub fn array_concat(&self, a: impl Into<Value>, b: impl Into<Value>) -> Value {
        match (a.into(), b.into()) {
            (Value::Arr(x), Value::Arr(y)) => {
                let mut out = (*x).clone();
                out.extend(y.iter().cloned());
                Value::Array(out)
            }
            _ => Value::Array(vec![]),
        }
    }

    /// Typed twins of `to_array` / `array_concat` / `sort_by`: the list the boxed result holds, else the empty list,
    /// exactly what `.into_list()` answered (a non-list `sort_by` input passes through and converts to empty).
    pub fn to_array_t(&self, v: impl Into<Value>) -> crate::value::List {
        if let Value::Arr(a) = self.to_array(v) { a } else { crate::value::List::default() }
    }
    pub fn array_concat_t(&self, a: impl Into<Value>, b: impl Into<Value>) -> crate::value::List {
        if let Value::Arr(l) = self.array_concat(a, b) { l } else { crate::value::List::default() }
    }
    pub fn sort_by_t(&self, arr: impl crate::value::Rows, key: Value, optional_args: &[Value]) -> crate::value::List {
        if let Value::Arr(l) = self.sort_by(arr, key, optional_args) { l } else { crate::value::List::default() }
    }

    /// Typed twins of `filter_by_array` with a literal `indexed`: the list (`false`) / map (`true`) the boxed result holds.
    pub fn filter_by_array_list(&self, objects: impl crate::value::Rows, key: Value, values: impl Into<Value>) -> crate::value::List {
        self.filter_rows_by(objects, &key, &Into::<Value>::into(values))
    }
    pub fn filter_by_array_dict(&self, objects: impl crate::value::Rows, key: Value, values: impl Into<Value>) -> crate::value::Dict {
        let rows = self.filter_rows_by(objects, &key, &Into::<Value>::into(values));
        self.index_by(&rows, key)
    }
    fn filter_rows_by(&self, objects: impl crate::value::Rows, key: &Value, values: &Value) -> crate::value::List {
        let rows: crate::value::List = self.to_array_t(crate::value::Rows::rows(objects));
        let num = values.as_f64().or_else(|| values.as_str().and_then(|s| s.parse::<f64>().ok())).or_else(|| values.as_bool().map(|b| if b { 1.0 } else { 0.0 }));
        if matches!(values, Value::Null) || num == Some(0.0) || values.as_str() == Some("") {
            return rows;
        }
        if let Some(matches) = self.filter_string_rows(&rows, key, values) {
            return matches;
        }
        Arc::new(rows.iter().filter(|row| {
            let field = crate::value::KeyRead::read(*row, key);
            values.any_item(&mut |x| field.needle_eq(x))
        }).cloned().collect())
    }

    pub fn array_slice(&self, v: impl crate::value::Rows, start: Value, optional_args: &[Value]) -> crate::value::List {
        let Value::Arr(a) = crate::value::Rows::rows(v) else {
            return crate::value::List::default();
        };
        let len = a.len() as i64;
        let s = match start {
            Value::Int(n) => n,
            _ => 0,
        };
        let s = if s < 0 {
            (len + s).max(0) as usize
        } else {
            (s as usize).min(a.len())
        };
        let e = match optional_args.get(0) {
            None | Some(Value::Null) => a.len(),
            Some(Value::Int(n)) => {
                if *n < 0 {
                    ((len) + n).max(0) as usize
                } else {
                    (*n as usize).min(a.len())
                }
            }
            _ => a.len(),
        };
        if s <= e {
            Arc::new(a[s..e].to_vec())
        } else {
            crate::value::List::default()
        }
    }

    pub fn in_array(&self, needle: impl InArrayNeedle, haystack: impl ContainerArg) -> bool {
        haystack.any_item(&mut |x| needle.needle_eq(x))
    }

    pub fn unique(&self, v: Value) -> Value {
        if let Value::Arr(a) = v {
            let mut out: Vec<Value> = vec![];
            for item in a.iter().cloned() {
                if !out.iter().any(|x| item.needle_eq(x)) {
                    out.push(item);
                }
            }
            Value::Array(out)
        } else {
            Value::Array(vec![])
        }
    }

    pub fn index_by(&self, arr: impl crate::value::Rows, key: Value) -> crate::value::Dict {
        let k = key_str(&key);
        let mut out: HashMap<String, Value> = HashMap::new();
        // TS `indexBy` accepts an array OR an object — for an object it
        // iterates `Object.values`. okx's parseDepositAddress relies on
        // this: `indexBy(currency['networks'], 'id')` where `networks` is
        // a dict keyed by network code. Array-only would return {} and
        // collapse every parsed address to a null network.
        let items: Vec<Value> = match crate::value::Rows::rows(arr) {
            Value::Arr(items) => Arc::try_unwrap(items).unwrap_or_else(|a| (*a).clone()),
            Value::Dict(m) => m.values().cloned().collect(),
            _ => return Arc::new(out),
        };
        for item in items {
            if let Some(kv) = crate::value::safe_string(&item, &k, None) {
                out.insert(kv, item);
            }
        }
        Arc::new(out)
    }

    pub fn group_by(&self, arr: impl crate::value::Rows, key: Value, _optional_args: &[Value]) -> crate::value::Dict {
        let k = key_str(&key);
        let mut out: HashMap<String, Vec<Value>> = HashMap::new();
        if let Value::Arr(items) = crate::value::Rows::rows(arr) {
            for item in items.iter().cloned() {
                if let Some(kv) = crate::value::safe_string(&item, &k, None) {
                    out.entry(kv).or_default().push(item);
                }
            }
        }
        Arc::new(out.into_iter().map(|(k, v)| (k, Value::Array(v))).collect())
    }

    pub fn filter_by(
        &self,
        arr: Value,
        key: Value,
        value: Value,
        _optional_args: &[Value],
    ) -> crate::value::List {
        let k = key_str(&key);
        let index = k.parse::<usize>().ok();
        if let Value::Arr(items) = arr {
            let items = Arc::try_unwrap(items).unwrap_or_else(|a| (*a).clone());
            let out: Vec<Value> = items
                .into_iter()
                .filter(|it| {
                    value.needle_eq(index.and_then(|i| it.as_array().and_then(|r| r.get(i))).unwrap_or_else(|| it.at(&k)))
                })
                .collect();
            Arc::new(out)
        } else {
            Arc::new(Vec::new())
        }
    }

    /// `sortBy(array, key, descending=false)` — stable sort of an array
    /// of objects by `obj[key]`. Mirrors `functions/generic.ts`.
    pub fn sort_by(&self, arr: impl crate::value::Rows, key: Value, optional_args: &[Value]) -> Value {
        let mut items = match crate::value::Rows::rows(arr) {
            Value::Arr(a) => Arc::try_unwrap(a).unwrap_or_else(|x| (*x).clone()),
            other => return other,
        };
        let descending = matches!(optional_args.get(0), Some(Value::Bool(true)));
        // a numeric key orders list rows by that position, any other key orders dict rows by that field
        let name = key.to_string();
        let index = name.parse::<usize>().ok();
        items.sort_by(|a, b| {
            let (av, bv) = match index {
                Some(i) => (a.as_array().and_then(|r| r.get(i)).unwrap_or_else(|| a.at(&name)), b.as_array().and_then(|r| r.get(i)).unwrap_or_else(|| b.at(&name))),
                None => (a.at(&name), b.at(&name)),
            };
            let ord = value_cmp(av, bv);
            if descending {
                ord.reverse()
            } else {
                ord
            }
        });
        Value::Array(items)
    }

    /// `sortBy2(array, key1, key2, descending=false)` — sort by `key1`,
    /// then `key2` as a tiebreaker. Mirrors `functions/generic.ts`.
    pub fn sort_by2(&self, arr: impl crate::value::Rows, k1: Value, k2: Value, optional_args: &[Value]) -> crate::value::List {
        // a non-list input answers the empty list (TS `sortBy2` throws on it)
        let mut items = match crate::value::Rows::rows(arr) {
            Value::Arr(a) => Arc::try_unwrap(a).unwrap_or_else(|x| (*x).clone()),
            _ => return crate::value::List::default(),
        };
        let descending = matches!(optional_args.get(0), Some(Value::Bool(true)));
        let (n1, n2) = (k1.to_string(), k2.to_string());
        let (i1, i2) = (n1.parse::<usize>().ok(), n2.parse::<usize>().ok());
        items.sort_by(|a, b| {
            let (a1, b1) = match i1 {
                Some(i) => (a.as_array().and_then(|r| r.get(i)).unwrap_or_else(|| a.at(&n1)), b.as_array().and_then(|r| r.get(i)).unwrap_or_else(|| b.at(&n1))),
                None => (a.at(&n1), b.at(&n1)),
            };
            let (a2, b2) = match i2 {
                Some(i) => (a.as_array().and_then(|r| r.get(i)).unwrap_or_else(|| a.at(&n2)), b.as_array().and_then(|r| r.get(i)).unwrap_or_else(|| b.at(&n2))),
                None => (a.at(&n2), b.at(&n2)),
            };
            let ord = value_cmp(a1, b1).then(value_cmp(a2, b2));
            if descending {
                ord.reverse()
            } else {
                ord
            }
        });
        Arc::new(items)
    }

    pub fn keysort(&self, obj: Value, _optional_args: &[Value]) -> Value {
        if let Value::Dict(m) = obj {
            let mut keys: Vec<&String> = m.keys().collect();
            keys.sort();
            let mut out = HashMap::new();
            for k in &keys {
                out.insert((*k).clone(), m[*k].clone());
            }
            Value::Map(out)
        } else {
            obj
        }
    }
    /// Typed twin of `keysort`: the sorted map, else the empty map for a non-dict pass-through.
    pub fn keysort_t(&self, obj: Value, optional_args: &[Value]) -> crate::value::Dict {
        if let Value::Dict(m) = self.keysort(obj, optional_args) { m } else { crate::value::Dict::default() }
    }

    /// `aggregate(bidasks)` — groups `[price, volume]` rows by price,
    /// summing volume and dropping zero-volume rows. Preserves the
    /// first-occurrence order of prices. Mirrors `functions/misc.ts`.
    pub fn aggregate(&self, arr: Value) -> Value {
        // An order-book side is a marker Dict backed by the shared side store,
        // not a plain array (in JS `OrderBookSide` extends Array). Snapshot its
        // `[[price, size], …]` rows so aggregate iterates the levels.
        let arr = crate::value::side_entries_as_value(&arr).unwrap_or(arr);
        let items = match arr {
            Value::Arr(a) => Arc::try_unwrap(a).unwrap_or_else(|x| (*x).clone()),
            _ => return Value::Array(vec![]),
        };
        let mut order: Vec<u64> = Vec::new();
        let mut buckets: HashMap<u64, (f64, f64)> = HashMap::new();
        for item in items {
            let row = match item {
                Value::Arr(r) => r,
                _ => continue,
            };
            let price = value_as_f64(row.get(0));
            let volume = value_as_f64(row.get(1));
            if volume > 0.0 {
                let bits = price.to_bits();
                let entry = match buckets.entry(bits) {
                    indexmap::map::Entry::Occupied(o) => o.into_mut(),
                    indexmap::map::Entry::Vacant(slot) => {
                        order.push(bits);
                        slot.insert((price, 0.0))
                    }
                };
                entry.1 += volume;
            }
        }
        let out: Vec<Value> = order
            .iter()
            .map(|b| {
                let (p, v) = buckets[b];
                Value::Array(vec![Value::Float(p), Value::Float(v)])
            })
            .collect();
        Value::Array(out)
    }
    pub fn map_to_safe_map(&self, v: Value) -> Value {
        v
    }
    pub fn create_safe_dictionary(&self, _optional_args: &[Value]) -> Value {
        Value::Map(HashMap::new())
    }
    /// `convertToSafeDictionary(dict)` — the Value-bag dict is already safe to share.
    pub fn convert_to_safe_dictionary(&self, dict: Value) -> Value {
        dict
    }

    /// `initFileSystem()` — file io is synchronous here, nothing to load before the first `read_file`.
    pub async fn init_file_system(&self) -> Value {
        Value::Null
    }

    /// `decryptPrivateKey(encryptionPrivKey, encryptionSecret)` — RSA PKCS#1 v1.5 decryption of a
    /// base64-encoded ciphertext with a PEM RSA private key (PKCS#1 or PKCS#8), same as node's
    /// crypto.privateDecrypt({ key, padding: RSA_PKCS1_PADDING }, base64.decode(secret)).
    pub fn decrypt_private_key(&self, encryption_priv_key: Value, encryption_secret: Value) -> Value {
        use base64::{engine::general_purpose::STANDARD, Engine as _};
        use rsa::pkcs1::DecodeRsaPrivateKey;
        use rsa::pkcs8::DecodePrivateKey;
        use rsa::{Pkcs1v15Encrypt, RsaPrivateKey};
        let pem = String::from_utf8_lossy(&crate::exchange::value_to_bytes(&encryption_priv_key)).into_owned();
        let pem = pem.trim();
        let key = match RsaPrivateKey::from_pkcs1_pem(pem).or_else(|_| RsaPrivateKey::from_pkcs8_pem(pem)) {
            Ok(k) => k,
            Err(e) => panic!("{}", crate::exchange_errors::exchange_error(format!("{} decryptPrivateKey() could not read the RSA private key: {}", self.id, e))),
        };
        let secret = String::from_utf8_lossy(&crate::exchange::value_to_bytes(&encryption_secret)).into_owned();
        let cipher_text = match STANDARD.decode(secret.trim().as_bytes()) {
            Ok(b) => b,
            Err(e) => panic!("{}", crate::exchange_errors::exchange_error(format!("{} decryptPrivateKey() invalid base64 secret: {}", self.id, e))),
        };
        match key.decrypt(Pkcs1v15Encrypt, &cipher_text) {
            // binary is an Array of byte Ints, same as base16_to_binary / base64_to_binary
            Ok(plain) => Value::Array(plain.into_iter().map(|n| Value::Int(n as i64)).collect()),
            Err(e) => panic!("{}", crate::exchange_errors::exchange_error(format!("{} decryptPrivateKey() failed: {}", self.id, e))),
        }
    }

    /// `readDhParam(path)` — reads a PEM-encoded DH parameters file
    /// (DER SEQUENCE { INTEGER prime, INTEGER generator }) and returns the prime as a hex string.
    pub fn read_dh_param(&self, path: Value) -> Value {
        use base64::{engine::general_purpose::STANDARD, Engine as _};
        let pem = match self.read_file(path.clone()) {
            Value::Str(s) => s.to_string(),
            _ => panic!("{}", crate::exchange_errors::exchange_error(format!("{} readDhParam() could not read the DH_param file: {}", self.id, path))),
        };
        let cleaned: String = pem
            .lines()
            .filter(|line| !line.starts_with("-----"))
            .flat_map(|line| line.chars())
            .filter(|c| !c.is_whitespace())
            .collect();
        let der = match STANDARD.decode(cleaned.as_bytes()) {
            Ok(b) => b,
            Err(e) => panic!("{}", crate::exchange_errors::exchange_error(format!("{} readDhParam() invalid base64 in the DH_param file: {}", self.id, e))),
        };
        fn fail_with(id: &str, msg: &str) -> ! {
            panic!("{}", crate::exchange_errors::exchange_error(format!("{} readDhParam() {}", id, msg)))
        }
        let id = self.id.to_string();
        let fail = |msg: &str| fail_with(&id, msg);
        let mut pos: usize = 0;
        let read_byte = |pos: &mut usize| -> usize {
            if *pos >= der.len() {
                fail("unexpected end of the DH_param file");
            }
            let b = der[*pos] as usize;
            *pos += 1;
            b
        };
        let read_len = |pos: &mut usize| -> usize {
            let mut len = read_byte(pos);
            if len & 0x80 != 0 {
                let n = len & 0x7f;
                len = 0;
                for _ in 0..n {
                    len = (len << 8) | read_byte(pos);
                }
            }
            len
        };
        let read_int = |pos: &mut usize| -> String {
            if read_byte(pos) != 0x02 {
                fail("expected INTEGER while reading DH_param file");
            }
            let len = read_len(pos);
            if *pos + len > der.len() {
                fail("unexpected end of the DH_param file");
            }
            let hex_value = crate::exchange::hex_encode(&der[*pos..*pos + len]);
            *pos += len;
            match hex_value.strip_prefix("00") { // strip sign byte
                Some(rest) => rest.to_string(),
                None => hex_value,
            }
        };
        if read_byte(&mut pos) != 0x30 {
            fail("expected SEQUENCE while reading DH_param file");
        }
        read_len(&mut pos);
        let prime = read_int(&mut pos);
        read_int(&mut pos); // generator
        Value::Str(prime.into())
    }

    /// `modPow(base, exponent, modulus)` — arguments may be ints, decimal or
    /// 0x-prefixed hex strings; the result is a decimal string (the big-int form
    /// `convert_to_big_int` keeps for values that overflow i64).
    pub fn mod_pow(&self, base: Value, exponent: Value, modulus: Value) -> Value {
        let b = value_to_biguint(&base);
        let e = value_to_biguint(&exponent);
        let m = value_to_biguint(&modulus);
        match (b, e, m) {
            (Some(b), Some(e), Some(m)) if m != num_bigint::BigUint::from(0u8) => {
                Value::Str(b.modpow(&e, &m).to_str_radix(10).into())
            }
            _ => panic!("{}", crate::exchange_errors::exchange_error(format!("{} modPow() invalid arguments", self.id))),
        }
    }

    /// `bigToBytes(value)` — big-endian two's complement bytes, same as java's
    /// BigInteger.toByteArray () expected by IBKR.
    pub fn big_to_bytes(&self, value: Value) -> Value {
        let v = match value_to_biguint(&value) {
            Some(v) => v,
            None => panic!("{}", crate::exchange_errors::exchange_error(format!("{} bigToBytes() invalid value", self.id))),
        };
        let mut hex_value = v.to_str_radix(16);
        if hex_value.len() % 2 == 1 {
            hex_value = format!("0{}", hex_value);
        }
        if u8::from_str_radix(&hex_value[0..1], 16).unwrap_or(0) >= 8 {
            hex_value = format!("00{}", hex_value); // prepend the sign byte
        }
        self.base16_to_binary(Value::Str(hex_value.into()), &[]).into()
    }

    // only the C#, Java and Go ports type-check an option value; here it passes through unchanged
    pub fn check_option_string(&self, _method_name: Value, _option_name: Value, value: Value) -> Value {
        value
    }
    // "true"/"false" strings and 1/0 numbers read as booleans; any other present non-boolean panics BadRequest
    pub fn check_option_bool(&self, method_name: Value, option_name: Value, value: Value) -> Value {
        if matches!(value, Value::Null) {
            return Value::Null;
        }
        let parsed = match &value {
            Value::Bool(b) => Some(*b),
            Value::Str(s) if s == "true" || s == "false" => Some(s == "true"),
            Value::Int(n) if *n == 1 || *n == 0 => Some(*n == 1),
            Value::Float(n) if *n == 1.0 || *n == 0.0 => Some(*n == 1.0),
            _ => None,
        };
        if parsed.is_none() {
            let label = if matches!(method_name, Value::Null) { "exchange-wide".to_string() } else { format!("{}()", method_name) };
            let message = format!("{} {} option {} must be a boolean", self.id, label, option_name);
            panic!("{}", crate::exchange_errors::create_error("BadRequest", message));
        }
        Value::Bool(parsed == Some(true))
    }
    // Int and null pass; an integral finite Float reads as Int; any other present value panics BadRequest (as the Go/C#/Java ports)
    pub fn check_option_integer(&self, method_name: Value, option_name: Value, value: Value) -> Value {
        match value {
            Value::Null | Value::Int(_) => value,
            Value::Float(f) if f.is_finite() && f == f.trunc() => Value::Int(f as i64),
            _ => {
                let label = if matches!(method_name, Value::Null) { "exchange-wide".to_string() } else { format!("{}()", method_name) };
                let message = format!("{} {} option {} must be an integer", self.id, label, option_name);
                panic!("{}", crate::exchange_errors::create_error("BadRequest", message));
            }
        }
    }

    /// `clone(value)` — CCXT's deep clone, distinct from Rust's `Clone` trait.
    /// We disambiguate by name; the transpiler emits `self.clone(x)`.
    pub fn clone_value(&self, v: Value) -> Value {
        v
    }

    /// `sum(...)` — variadic numeric sum. Pure variadic (0 fixed
    /// args) so single-arg `sum(x)` (e.g. from test.sum) also works.
    pub fn sum(&self, optional_args: &[&Value]) -> Value {
        let mut acc: Option<Value> = None;
        for &x in optional_args {
            acc = Some(match (acc, x) {
                (None, v) => v.clone(),
                (Some(Value::Int(a)), Value::Int(b)) => Value::Int(a + b),
                (Some(a), b) => match (a.as_f64(), b.as_f64()) {
                    (Some(x), Some(y)) => Value::Float(x + y),
                    _ => Value::Null,
                },
            });
        }
        acc.unwrap_or(Value::Null)
    }

    /// `parse_json(text)` — JSON parse. Mirrors CCXT `parseJson`. The text is
    /// parsed as is first, so numbers stay numbers. Only when that document
    /// carries an integer outside the safe range (beyond 2^53, e.g. bingx's
    /// 18-digit `orderId`, detected by `has_unsafe_integer`) is the text
    /// reparsed with every object number VALUE wrapped in quotes
    /// (`quote_json_numbers`), so such ids survive as strings instead of
    /// lossy f64/i64. An already parsed object/array is passed through.
    pub fn parse_json_value(&self, v: Value) -> Value {
        match v {
            Value::Str(s) => {
                // like TS `parseJson`: a plain parse first, the numbers are
                // requoted only when the document carries an integer beyond
                // 2^53 (the only values a plain parse can lose), so numbers
                // stay numbers and escaped json inside strings is not touched
                let parsed = match serde_json::from_str::<serde_json::Value>(&s) {
                    Ok(p) => p,
                    Err(_) => return Value::Null,
                };
                if !has_unsafe_integer(&parsed) {
                    return Value::from(parsed);
                }
                let prepared = quote_json_numbers(&s);
                serde_json::from_str::<serde_json::Value>(&prepared).map(Value::from).unwrap_or(Value::Null)
            }
            // Already a parsed object/array (some fixtures store the
            // response pre-parsed) — pass it through untouched.
            other => other,
        }
    }

    // `yymmdd()` / `yyyymmdd()` — date formatters.
    // ── methods called by transpiled base tests ─────────────────────────────

    /// Test helper: tests sometimes call `exchange.clone()` to deep-copy
    /// state. We don't implement structural clone (the trait pointer
    /// can't be cloned safely) — return a fresh empty Exchange so the
    /// call compiles and tests can move on.
    /// No-arg `exchange.clone()` form — a structural copy of every
    /// `Value` field. The copy gets a fresh `Internals` (no shared http
    /// client / derived pointers), which is all the transpiled tests need.
    pub fn clone_self(&self) -> Exchange {
        Clone::clone(self)
    }

    /// `clone(v)` — deep-clone a Value. Matches TS `exchange.clone(x)`.
    /// Note: keep this name even though it shadows the (manual) `clone_self`,
    /// because the transpiled tests call `exchange.clone(value)`. Empty-arg
    /// calls `exchange.clone()` get post-processed to `clone_self()`.
    pub fn clone(&self, v: Value) -> Value {
        v
    }

    /// Dynamic-property lookup for transpiled base tests. The TS code
    /// does `exchange['options']`, `exchange['markets']`, etc. — this
    /// reads from the unified `to_value()` view so both access paths
    /// (`exchange.prop(k)` and `testSharedMethods.exchangeProp`) agree.
    pub fn prop(&self, key: &Value) -> Value {
        match (self.to_value(), key) {
            (Value::Dict(m), Value::Str(k)) => m.get(k.as_ref()).cloned().unwrap_or(Value::Null),
            _ => Value::Null,
        }
    }

    /// Full `Value::Map` snapshot of every transpiler-visible field —
    /// the Rust analogue of indexing a JS object by property name.
    /// Used by `prop()` and by the base-test `exchangeProp` shim.
    pub fn to_value(&self) -> Value {
        let mut m = indexmap::IndexMap::new();
        let mut put = |k: &str, v: &Value| {
            m.insert(k.to_string(), v.clone());
        };
        put("id", &self.id);
        put("name", &self.name);
        put("countries", &self.countries);
        put("version", &self.version);
        put("alias", &self.alias);
        put("certified", &self.certified);
        put("pro", &self.pro);
        put("hostname", &self.hostname);
        put("apiKey", &Value::from(&self.apiKey));
        put("secret", &Value::from(&self.secret));
        put("password", &self.password);
        put("uid", &self.uid);
        put("walletAddress", &Value::from(&self.walletAddress));
        put("privateKey", &self.privateKey);
        put("twofa", &self.twofa);
        put("token", &self.token);
        put("login", &self.login);
        put("accountId", &self.accountId);
        put("requiredCredentials", &self.requiredCredentials);
        put("timeout", &self.timeout);
        put("rateLimit", &self.rateLimit);
        put("enableRateLimit", &self.enableRateLimit);
        put("fetchHistoryCacheSize", &self.fetchHistoryCacheSize);
        put("rateLimiterAlgorithm", &self.rateLimiterAlgorithm);
        put("rollingWindowSize", &self.rollingWindowSize);
        put("tokenBucket", &self.tokenBucket);
        put("verbose", &self.verbose);
        put("isSandboxModeEnabled", &self.isSandboxModeEnabled);
        put("validateServerSsl", &self.validateServerSsl);
        put("proxy", &self.proxy);
        put("proxyUrl", &self.proxyUrl);
        put("proxy_url", &self.proxy_url);
        put("proxyUrlCallback", &self.proxyUrlCallback);
        put("proxy_url_callback", &self.proxy_url_callback);
        put("httpProxy", &self.httpProxy);
        put("http_proxy", &self.http_proxy);
        put("httpProxyCallback", &self.httpProxyCallback);
        put("http_proxy_callback", &self.http_proxy_callback);
        put("httpsProxy", &self.httpsProxy);
        put("https_proxy", &self.https_proxy);
        put("httpsProxyCallback", &self.httpsProxyCallback);
        put("https_proxy_callback", &self.https_proxy_callback);
        put("socksProxy", &self.socksProxy);
        put("socks_proxy", &self.socks_proxy);
        put("socksProxyCallback", &self.socksProxyCallback);
        put("socks_proxy_callback", &self.socks_proxy_callback);
        put("wsProxy", &self.wsProxy);
        put("ws_proxy", &self.ws_proxy);
        put("wssProxy", &self.wssProxy);
        put("wss_proxy", &self.wss_proxy);
        put("wsSocksProxy", &self.wsSocksProxy);
        put("ws_socks_proxy", &self.ws_socks_proxy);
        put("markets", &Value::from(&self.markets));
        put("markets_by_id", &Value::from(&self.markets_by_id));
        put("currencies", &Value::from(&self.currencies));
        put("currencies_by_id", &Value::from(&self.currencies_by_id));
        put("commonCurrencies", &self.commonCurrencies);
        put("baseCurrencies", &self.baseCurrencies);
        put("quoteCurrencies", &self.quoteCurrencies);
        put("symbols", &Value::from(&self.symbols));
        put("ids", &self.ids);
        put("codes", &self.codes);
        put("timeframes", &Value::from(&self.timeframes));
        put("precision", &self.precision);
        put("limits", &self.limits);
        put("fees", &Value::Dict(self.fees.clone()));
        put("features", &self.features);
        put("has", &Value::Dict(self.has.clone()));
        put("exceptions", &self.exceptions);
        put("urls", &Value::Dict(self.urls.clone()));
        put("api", &self.api);
        put("options", &Value::Dict(self.options.clone()));
        put("headers", &self.headers);
        put("accounts", &self.accounts);
        put("accountsById", &self.accountsById);
        put("orderbooks", &Value::from(&self.orderbooks));
        put("orders", &Value::from(&self.orders));
        put("trades", &Value::from(&self.trades));
        put("myTrades", &Value::from(&self.myTrades));
        put("positions", &Value::from(&self.positions));
        put("positionsByType", &Value::from(&self.positionsByType));
        put("bidsasks", &self.bidsasks);
        put("ohlcvs", &Value::from(&self.ohlcvs));
        put("clients", &self.clients);
        put("balance", &Value::from(&self.balance));
        put("liquidations", &Value::from(&self.liquidations));
        put("myLiquidations", &Value::from(&self.myLiquidations));
        put("transactions", &self.transactions);
        put("reloadingMarkets", &self.reloadingMarkets);
        put("marketsLoading", &self.marketsLoading);
        {
            let updates = self.request_updates();
            let fields = updates.request.as_ref();
            put("last_request_url", fields.map_or(&self.last_request_url, |r| &r[2]));
            put("last_request_headers", fields.map_or(&self.last_request_headers, |r| &r[0]));
            put("last_request_body", fields.map_or(&self.last_request_body, |r| &r[1]));
            put("last_http_response", &self.last_http_response);
            put("last_response_headers", &self.last_response_headers);
            put("last_json_response", &self.last_json_response);
            put("lastRestRequestTimestamp", updates.timestamp.as_ref().unwrap_or(&self.lastRestRequestTimestamp));
        }
        put("paddingMode", &self.paddingMode);
        put("precisionMode", &self.precisionMode);
        put(
            "substituteCommonCurrencyCodes",
            &self.substituteCommonCurrencyCodes,
        );
        put("reduceFees", &self.reduceFees);
        put("minFundingAddressLength", &self.minFundingAddressLength);
        put("networkAliases", &Value::from(&self.networkAliases));
        put("MAX_VALUE", &self.MAX_VALUE);
        put("returnResponseHeaders", &self.returnResponseHeaders);
        put("httpExceptions", &Value::Dict(self.httpExceptions.clone()));
        put("status", &self.status);
        put("userAgent", &self.userAgent);
        put("user_agent", &self.user_agent);
        put("userAgents", &Value::Dict(self.userAgents.clone()));
        // Typed `Dict` field: one Arc share straight into the map, not a temporary `Value` cloned again by `put`.
        m.insert("tickers".to_string(), Value::from(&self.tickers));
        Value::Map(m)
    }

    pub fn base58_to_binary(&self, s: Value, _optional_args: &[Value]) -> crate::value::Bytes {
        match &s {
            Value::Str(s) => crate::value::Bytes::of(&base58_decode(s).unwrap_or_default()),
            _ => crate::value::Bytes::default(),
        }
    }
    pub fn binary_to_base58(&self, b: impl Into<Value>, _optional_args: &[Value]) -> String {
        base58_encode(&crate::exchange::value_to_bytes(&b.into()))
    }
    pub fn binary_length(&self, b: impl Into<Value>, _optional_args: &[Value]) -> i64 {
        match b.into() {
            Value::Arr(a) => a.len() as i64,
            _ => 0,
        }
    }
    /// `isBinaryMessage` — in this port a binary buffer is a
    /// `Value::Array` of byte-valued ints (see `base16_to_binary`,
    /// `string_to_binary`). `instanceof Uint8Array` can't transpile.
    pub fn is_binary_message(&self, v: impl Into<Value>, _optional_args: &[Value]) -> Value {
        Value::Bool(is_byte_array(&v.into()))
    }
    /// `numberToBE(n, padding)` — big-endian byte array of width `padding`.
    pub fn number_to_be(&self, n: Value, optional_args: &[Value]) -> crate::value::Bytes {
        let num: u64 = match &n {
            Value::Int(i) => (*i).max(0) as u64,
            Value::Float(f) => (*f).max(0.0) as u64,
            Value::Str(s) => s.parse().unwrap_or(0),
            _ => 0,
        };
        let padding: usize = match optional_args.get(0) {
            Some(Value::Int(i)) => (*i).max(0) as usize,
            Some(Value::Float(f)) => (*f).max(0.0) as usize,
            _ => 8,
        };
        let be = num.to_be_bytes(); // 8 bytes
        let mut out: Vec<u8> = Vec::with_capacity(padding);
        if padding >= be.len() {
            out.extend(std::iter::repeat(0u8).take(padding - be.len()));
            out.extend_from_slice(&be);
        } else {
            out.extend_from_slice(&be[be.len() - padding..]);
        }
        crate::value::Bytes::of(&out)
    }
    /// `parseDate(x)` — ports `functions/time.ts`. Parses an ISO-8601
    /// timestamp (with `T`/`Z` or a plain `YYYY-MM-DD HH:MM:SS` form,
    /// treated as UTC) into epoch milliseconds. Invalid → Null.
    pub fn parse_date(&self, s: Value, _optional_args: &[Value]) -> Value {
        let text = match &s {
            Value::Str(s) if !s.is_empty() => s.clone(),
            _ => return Value::Null,
        };
        // rfc3339 (handles the `T...Z` and offset forms)
        if let Ok(t) = chrono::DateTime::parse_from_rfc3339(&text) {
            return Value::Int(t.timestamp_millis());
        }
        // naive `YYYY-MM-DD HH:MM:SS[.fff]` — interpreted as UTC
        for fmt in [
            "%Y-%m-%d %H:%M:%S%.f",
            "%Y-%m-%d %H:%M:%S",
            "%Y-%m-%dT%H:%M:%S%.f",
            "%Y-%m-%dT%H:%M:%S",
        ] {
            if let Ok(ndt) = chrono::NaiveDateTime::parse_from_str(&text, fmt) {
                return Value::Int(ndt.and_utc().timestamp_millis());
            }
        }
        Value::Null
    }
    /// `ymd(timestamp, infix='')` — like `yyyymmdd` but the infix
    /// defaults to empty (TS `functions/time.ts`).
    pub fn ymd(&self, ts: Value, optional_args: &[Value]) -> Value {
        if optional_args.is_empty() {
            self.yyyymmdd(ts, &[Value::Str(String::new().into())])
        } else {
            self.yyyymmdd(ts, optional_args)
        }
    }
    pub fn safe_float_n(&self, obj: impl crate::value::KeyRead, keys: impl crate::value::LookupKeys, optional_args: &[Value]) -> Value {
        self.safe_float_n_f64(obj, keys).map_or_else(|| arg_default(optional_args), Value::Float)
    }
    pub fn safe_float2(&self, obj: impl crate::value::KeyRead, k1: Value, k2: Value, optional_args: &[Value]) -> Value {
        self.safe_float2_f64(obj, k1, k2).map_or_else(|| arg_default(optional_args), Value::Float)
    }
    /// `binaryConcat(a, b, ...)` — concatenates byte buffers. The
    /// variadic call-site wrap folds the tail args into `optional_args`.
    pub fn binary_concat(&self, first: impl Into<Value>, optional_args: &[Value]) -> crate::value::Bytes {
        let mut out = crate::exchange::value_to_bytes(&first.into());
        for v in optional_args {
            out.extend(crate::exchange::value_to_bytes(v));
        }
        crate::value::Bytes::of(&out)
    }
    /// `binaryToString(buffer)` — decodes a byte buffer as UTF-8.
    pub fn binary_to_string(&self, b: impl Into<Value>, _optional_args: &[Value]) -> String {
        let bytes = crate::exchange::value_to_bytes(&b.into());
        String::from_utf8_lossy(&bytes).into_owned()
    }
    pub fn string_to_binary(&self, s: Value, _optional_args: &[Value]) -> crate::value::Bytes {
        match s {
            Value::Str(s) => crate::value::Bytes::of(s.as_bytes()),
            _ => crate::value::Bytes::default(),
        }
    }
    /// `urlencodeBase64(payload)` — url-safe base64 with `+/` → `-_`
    /// and trailing `=` padding stripped. Accepts a string or a byte
    /// buffer (`Value::Array`).
    pub fn urlencode_base64(&self, v: impl Into<Value>, _optional_args: &[Value]) -> Value {
        // a string reads as its UTF-8 bytes, as `value_to_bytes` does for `Value::Str`
        let bytes = crate::exchange::value_to_bytes(&v.into());
        let encoded = self.binary_to_base64(bytes_to_value(&bytes), &[]);
        let trimmed = encoded.trim_end_matches('=');
        Value::Str(trimmed.replace('+', "-").replace('/', "_").into())
    }
    /// `urlencodeNested(object)` — `qs.stringify(object, { encodeValuesOnly: true })`:
    /// nested maps → `parent[child]`, arrays → `parent[index]`, only
    /// values are percent-encoded.
    pub fn urlencode_nested(&self, v: impl crate::value::EncodeOperand, _optional_args: &[Value]) -> String {
        v.with_operand(|v| {
        let Value::Dict(m) = v else {
            return String::new();
        };
        let mut pairs: Vec<String> = Vec::new();
        for (k, val) in m.iter() {
            urlencode_nested_walk(k, val, &mut pairs);
        }
        pairs.join("&")
        })
    }
    pub fn is_json_encoded_object(&self, optional_args: &[Value]) -> bool {
        match optional_args.get(0) {
            Some(Value::Str(s)) => s.starts_with('{') || s.starts_with('['),
            _ => false,
        }
    }
    pub fn strip(&self, s: Value, _optional_args: &[Value]) -> Value {
        match s {
            Value::Str(s) => Value::Str(s.trim().to_string().into()),
            other => other,
        }
    }
    pub fn sort(&self, v: Value, _optional_args: &[Value]) -> crate::value::List {
        let Value::Arr(a) = v else { return Default::default() };
        let mut a = Arc::try_unwrap(a).unwrap_or_else(|x| (*x).clone());
        a.sort_by(|x, y| {
            let xs = x.to_string();
            let ys = y.to_string();
            xs.cmp(&ys)
        });
        Arc::new(a)
    }
    /// `roundTimeframe(timeframe, timestamp, direction)` — snap a
    /// timestamp to the timeframe boundary (down by default, up for
    /// `ROUND_UP`).
    pub fn round_timeframe(&self, tf: Value, ts: Value, direction: Value) -> Value {
        let timeframe = match &tf {
            Value::Str(timeframe) => timeframe.as_ref(),
            _ => "",
        };
        let unit = timeframe.chars().last().unwrap_or(' ');
        let amount = timeframe[..timeframe.len().saturating_sub(1)]
            .parse::<i64>()
            .unwrap_or(0);
        let secs = self.parse_timeframe(tf);
        let ms = secs * 1000;
        let t = match &ts {
            Value::Int(i) => *i,
            Value::Float(f) => *f as i64,
            _ => return ts,
        };
        if ms == 0 {
            return ts;
        }
        if ((unit == 'w') || (unit == 'M') || (unit == 'y')) && (amount >= 1) {
            let date = match Utc.timestamp_millis_opt(t).single() {
                Some(date) => date,
                None => return ts,
            };
            let mut rounded = date.date_naive().and_hms_opt(0, 0, 0).unwrap().and_utc();
            if unit == 'w' {
                let days_since_monday = date.weekday().num_days_from_monday() as i64;
                let monday = rounded - chrono::Duration::days(days_since_monday);
                let epoch_monday = Utc.with_ymd_and_hms(1970, 1, 5, 0, 0, 0).unwrap();
                let weeks_since_epoch_monday = (monday - epoch_monday).num_days() / 7;
                rounded = epoch_monday
                    + chrono::Duration::days(
                        weeks_since_epoch_monday.div_euclid(amount) * amount * 7,
                    );
                if matches!(&direction, Value::Int(d) if *d == crate::runtime::ROUND_UP) {
                    rounded = rounded + chrono::Duration::days(amount * 7);
                }
            } else if unit == 'M' {
                let months_since_year_zero = date.year() as i64 * 12 + date.month0() as i64;
                let rounded_months = months_since_year_zero.div_euclid(amount) * amount;
                let year = rounded_months.div_euclid(12) as i32;
                let month = (rounded_months.rem_euclid(12) + 1) as u32;
                rounded = Utc.with_ymd_and_hms(year, month, 1, 0, 0, 0).unwrap();
                if matches!(&direction, Value::Int(d) if *d == crate::runtime::ROUND_UP) {
                    rounded = rounded + chrono::Months::new(amount as u32);
                }
            } else {
                let year = (date.year() as i64).div_euclid(amount) * amount;
                rounded = Utc.with_ymd_and_hms(year as i32, 1, 1, 0, 0, 0).unwrap();
                if matches!(&direction, Value::Int(d) if *d == crate::runtime::ROUND_UP) {
                    rounded = rounded + chrono::Months::new((amount * 12) as u32);
                }
            }
            return Value::Int(rounded.timestamp_millis());
        }
        let offset = t % ms;
        let is_up = matches!(&direction, Value::Int(d) if *d == crate::runtime::ROUND_UP);
        Value::Int(t - offset + if is_up { ms } else { 0 })
    }
    pub async fn sleep(&self, ms: Value) -> Value {
        if let Some(n) = match ms {
            Value::Int(n) => Some(n),
            Value::Float(f) => Some(f as i64),
            _ => None,
        } {
            if n > 0 {
                tokio::time::sleep(std::time::Duration::from_millis(n as u64)).await;
            }
        }
        Value::Null
    }
    /// `ethGetAddressFromPrivateKey(pk)` — derive the Ethereum address
    /// (keccak256 of the uncompressed secp256k1 public key, last 20 bytes).
    pub fn eth_get_address_from_private_key(&self, pk: impl std::borrow::Borrow<Value>, _optional_args: &[Value]) -> String {
        use k256::ecdsa::SigningKey;
        let pk_s = match pk.borrow() {
            Value::Str(s) => s.trim_start_matches("0x").to_string(),
            _ => return String::new(),
        };
        let pk_bytes = match crate::exchange::hex_decode(&pk_s) {
            Some(b) => b,
            None => return String::new(),
        };
        let sk = match SigningKey::from_slice(&pk_bytes) {
            Ok(k) => k,
            Err(_) => return String::new(),
        };
        let point = sk.verifying_key().to_encoded_point(false); // 0x04 || X || Y
        let pubkey = &point.as_bytes()[1..]; // 64 bytes
        let hash = crate::exchange::hash_raw(pubkey, "keccak");
        format!("0x{}", crate::exchange::hex_encode(&hash[12..32]))
    }
    /// ensures the file path has a whitelisted extension, so users are safeguarded from arbitrary file access
    fn ensure_whitelisted_file(&self, p: &Value) {
        let path = match p {
            Value::Str(s) => s.to_string(),
            _ => panic!("invalid file path: {}", p),
        };
        let exts = ["ccxtfile", "pem", "wasm"];
        if exts.iter().any(|ext| path.ends_with(&format!(".{}", ext))) {
            return;
        }
        panic!("invalid file path: {}, allowed extensions are: {}", path, exts.join(" | "));
    }
    pub fn exists_file(&self, p: Value) -> Value {
        self.ensure_whitelisted_file(&p);
        match &p {
            Value::Str(path) => Value::Bool(std::path::Path::new(path.as_ref()).is_file()),
            _ => Value::Bool(false),
        }
    }
    pub fn read_file(&self, p: Value) -> Value {
        self.ensure_whitelisted_file(&p);
        match &p {
            Value::Str(path) => match std::fs::read_to_string(path.as_ref()) {
                Ok(s) => Value::Str(s.into()),
                Err(_) => Value::Null,
            },
            _ => Value::Null,
        }
    }
    pub fn write_file(&self, p: Value, content: Value) -> Value {
        self.ensure_whitelisted_file(&p);
        let path = match &p {
            Value::Str(s) => s.to_string(),
            _ => return Value::Bool(false),
        };
        let body = content.to_string();
        Value::Bool(std::fs::write(&*path, body).is_ok())
    }
    pub fn get_temp_dir(&self) -> Value {
        Value::Str(format!(
            "{}/",
            std::env::temp_dir().to_string_lossy().trim_end_matches('/')
        ).into())
    }
    fn format_utc_millis(ts: Value, format: &str) -> Value {
        let millis = match ts {
            Value::Int(n) => n,
            Value::Float(f) if f.is_finite() => f as i64,
            _ => return Value::Null,
        };
        chrono::DateTime::<Utc>::from_timestamp_millis(millis)
            .map(|t| Value::Str(t.format(format).to_string().into()))
            .unwrap_or(Value::Null)
    }
    pub fn yymmdd(&self, ts: Value, optional_args: &[Value]) -> Value {
        let infix = optional_args.first().and_then(Value::as_str).unwrap_or("");
        Self::format_utc_millis(ts, &format!("%y{infix}%m{infix}%d"))
    }
    pub fn yyyymmdd(&self, ts: Value, optional_args: &[Value]) -> Value {
        let infix = optional_args.first().and_then(Value::as_str).unwrap_or("-");
        Self::format_utc_millis(ts, &format!("%Y{infix}%m{infix}%d"))
    }
    /// `ymdhms(timestamp, infix=' ')` — UTC `YYYY-MM-DD<infix>HH:MM:SS`.
    pub fn ymdhms(&self, ts: Value, optional_args: &[Value]) -> Value {
        let infix = optional_args.first().and_then(Value::as_str).unwrap_or(" ");
        Self::format_utc_millis(ts, &format!("%Y-%m-%d{infix}%H:%M:%S"))
    }

    /// `rawencode(params, [doSeq])` — URL-encode without sorting.
    /// `rawencode(object)` — `qs.stringify(object, { encode: false })`:
    /// flat `key=value` pairs with no percent-encoding.
    pub fn rawencode(&self, params: impl crate::value::EncodeOperand, _optional_args: &[Value]) -> String {
        params.with_operand(|params| {
        let Value::Dict(m) = params else {
            return String::new();
        };
        let pairs: Vec<String> = m
            .iter()
            .map(|(k, v)| format!("{}={}", k, v))
            .collect();
        pairs.join("&")
        })
    }

    /// `intToBase16(n)` — int → lowercase hex string.
    pub fn int_to_base16(&self, n: impl crate::value::ScalarArg, _optional_args: &[Value]) -> String {
        let v = match n.scalar() {
            ScalarRef::Num(Value::Int(n)) => n as u64,
            ScalarRef::Num(Value::Float(f)) => f as u64,
            ScalarRef::Str(s) => match s.parse::<u64>() {
                Ok(parsed) => parsed,
                Err(_) => {
                    // decimal string of a big integer, e.g. the result of mod_pow
                    return match num_bigint::BigUint::parse_bytes(s.as_bytes(), 10) {
                        Some(big) => big.to_str_radix(16),
                        None => "0".to_string(),
                    };
                }
            },
            _ => 0,
        };
        format!("{:x}", v)
    }

    /// `packb(action)` — MessagePack pack stub. Hyperliquid signs the
    /// packed bytes of an action. Returning empty bytes here is enough
    /// to make the call compile; live signing won't be correct.
    /// `packb(value)` — MessagePack-encode a Value into a byte array.
    pub fn packb(&self, action: Value, _optional_args: &[Value]) -> crate::value::Bytes {
        // Narrowest-form MessagePack: non-negative ints as uint, negative as int, floats as f64.
        fn head(buf: &mut Vec<u8>, fix: u8, fix_max: u64, tags: [u8; 4], n: u64) {
            match n {
                n if n <= fix_max => buf.push(fix | n as u8),
                n if n <= 0xff && tags[0] != 0 => buf.extend([tags[0], n as u8]),
                n if n <= 0xffff => { buf.push(tags[1]); buf.extend((n as u16).to_be_bytes()) }
                n if n <= 0xffff_ffff => { buf.push(tags[2]); buf.extend((n as u32).to_be_bytes()) }
                n => { buf.push(tags[3]); buf.extend(n.to_be_bytes()) }
            }
        }
        fn enc(buf: &mut Vec<u8>, v: &Value) {
            match v {
                Value::Null => buf.push(0xc0),
                Value::Bool(b) => buf.push(0xc2 | *b as u8),
                Value::Int(i) if *i >= 0 => head(buf, 0x00, 0x7f, [0xcc, 0xcd, 0xce, 0xcf], *i as u64),
                Value::Int(i) if *i >= -32 => buf.push(*i as u8),
                Value::Int(i) if *i >= -128 => buf.extend([0xd0, *i as u8]),
                Value::Int(i) if *i >= -32768 => { buf.push(0xd1); buf.extend((*i as i16).to_be_bytes()) }
                Value::Int(i) if *i >= i32::MIN as i64 => { buf.push(0xd2); buf.extend((*i as i32).to_be_bytes()) }
                Value::Int(i) => { buf.push(0xd3); buf.extend(i.to_be_bytes()) }
                Value::Float(f) => { buf.push(0xcb); buf.extend(f.to_be_bytes()) }
                Value::Str(s) => { head(buf, 0xa0, 31, [0xd9, 0xda, 0xdb, 0xdb], s.len() as u64); buf.extend(s.as_bytes()) }
                Value::Arr(a) => { head(buf, 0x90, 15, [0, 0xdc, 0xdd, 0xdd], a.len() as u64); a.iter().for_each(|x| enc(buf, x)) }
                Value::Dict(m) => {
                    head(buf, 0x80, 15, [0, 0xde, 0xdf, 0xdf], m.len() as u64);
                    m.iter().for_each(|(k, x)| { enc(buf, &Value::Str(k.clone().into())); enc(buf, x) })
                }
            }
        }
        let mut buf: Vec<u8> = Vec::new();
        enc(&mut buf, &action);
        crate::value::Bytes::of(&buf)
    }

    /// `ethEncodeStructuredData(domain, types, message)` — EIP-712
    /// encoding: returns the `\x19\x01 || domainSeparator || structHash`
    /// preimage that the caller keccak-hashes before signing.
    /// Returns the typed byte handle (TS `Uint8Array`); `Value::from` boxes it to the same list as before.
    pub fn eth_encode_structured_data(&self, domain: Value, types: Value, message: Value) -> crate::value::Bytes {
        let bytes = crate::exchange::eip712_encode(&domain, &types, &message);
        crate::value::Bytes::of(&bytes)
    }

    /// `uuid22()` — pseudo-random 22-char hex id.
    pub fn uuid22(&self, _optional_args: &[Value]) -> String {
        random_hex(22)
    }
    /// `uuid16()` — pseudo-random 16-char hex id.
    pub fn uuid16(&self, _optional_args: &[Value]) -> String {
        random_hex(16)
    }
    /// `uuid()` — pseudo-random UUID v4: `xxxxxxxx-xxxx-4xxx-[89ab]xxx-xxxxxxxxxxxx`.
    pub fn uuid(&self, _optional_args: &[Value]) -> String {
        let h = random_hex(32);
        let variant = ['8', '9', 'a', 'b'][(random_u64() % 4) as usize];
        let s = format!(
            "{}-{}-4{}-{}{}-{}",
            &h[0..8],
            &h[8..12],
            &h[13..16],
            variant,
            &h[17..20],
            &h[20..32],
        );
        s
    }

    /// `urlencode(params)` — wraps the typed `urlencode_kv` for Value args.
    pub fn urlencode(&self, params: impl crate::value::EncodeOperand, _optional_args: &[Value]) -> String {
        params.with_operand(|params| self.urlencode_kv(params))
    }

    /// `json(value)` — JSON-stringify.
    pub fn json(&self, v: impl crate::value::EncodeOperand) -> Value {
        v.with_operand(|v| Value::Str(self.json_str(v).into()))
    }

    /// `encode(s)` — UTF-8 encode string to bytes (as Value::Array of ints).
    pub fn encode(&self, s: impl crate::value::ScalarArg) -> crate::value::Bytes {
        match s.scalar() {
            ScalarRef::Str(s) => crate::value::Bytes::of(s.as_bytes()),
            _ => crate::value::Bytes::default(),
        }
    }

    /// `decode(bytes)` — decode bytes to a UTF-8 string.
    pub fn decode(&self, b: impl Into<Value>) -> Value {
        match b.into() {
            Value::Str(s) => Value::Str(s),
            Value::Arr(a) => {
                let bytes: Vec<u8> = a
                    .iter()
                    .filter_map(|v| match v {
                        Value::Int(n) => Some(*n as u8),
                        _ => None,
                    })
                    .collect();
                Value::Str(String::from_utf8_lossy(&bytes).into_owned().into())
            }
            _ => Value::Str(String::new().into()),
        }
    }

    /// `log(msg)` — debug print.
    pub fn log(&self, msg: Value) {
        if matches!(self.verbose, Value::Bool(true)) {
            println!("[ccxt] {}", msg);
        }
    }

    // Dynamic dispatch for the implicit API (`public_get_exchange_info`, …)
    // now lives in the `ExchangeRuntime::call_method` trait method (review #1),
    // routing through `implicit_api_call` → `request_typed` → `fetch_typed`.

    // ── string / number formatting ──────────────────────────────────────────

    pub fn number_to_string(&self, n: impl crate::value::ScalarArg) -> Option<String> {
        // TS `numberToString(undefined)` returns undefined — don't
        // stringify a missing value into the literal "null".
        match n.scalar() {
            ScalarRef::Null => None,
            ScalarRef::Num(v) => Some(v.to_string()),
            ScalarRef::Str(s) => Some(s.to_string()),
            ScalarRef::Other(v) => Some(v.to_string()),
        }
    }

    pub fn parse_number_f64(&self, v: impl crate::value::ScalarArg) -> Option<f64> {
        match v.scalar() {
            ScalarRef::Num(n) => n.as_f64(),
            ScalarRef::Str(s) => s.parse().ok(),
            _ => None,
        }
    }

    pub fn parse_number(&self, v: impl crate::value::ScalarArg, optional_args: &[Value]) -> Value {
        match v.scalar() {
            ScalarRef::Num(v) => v,
            ScalarRef::Str(s) => match s.parse::<f64>() {
                Ok(n) => Value::Float(n),
                Err(_) => arg_default(optional_args),
            },
            _ => arg_default(optional_args),
        }
    }

    pub fn parse_timeframe(&self, tf: impl crate::value::ScalarArg) -> i64 {
        let s = match tf.scalar() { ScalarRef::Str(s) => s.to_string(), ScalarRef::Null => "null".to_string(), ScalarRef::Num(v) => v.to_string(), ScalarRef::Other(v) => v.to_string() };
        let last = s.chars().last().unwrap_or('m');
        let num: i64 = s[..s.len().saturating_sub(1)].parse().unwrap_or(0);
        match last {
            's' => num,
            'm' => num * 60,
            'h' => num * 3600,
            'd' => num * 86400,
            'w' => num * 604800,
            'M' => num * 2592000,
            'y' => num * 31536000,
            _ => 0,
        }
    }

    /// `precisionFromString(str)` — ports `functions/number.ts`.
    /// Scientific notation (`1e-4` → 4, `1e4` → -4); otherwise the
    /// number of fractional digits after stripping trailing zeros.
    pub fn precision_from_string(&self, s: Value) -> i64 {
        let s = s.to_string();
        if let Some(idx) = s.find(['e', 'E']) {
            let exp: i64 = s[idx + 1..].parse().unwrap_or(0);
            return -exp;
        }
        let trimmed = s.trim_end_matches('0');
        match trimmed.split_once('.') {
            Some((_, frac)) => frac.len() as i64,
            None => 0,
        }
    }

    /// `decimalToPrecision(n, roundingMode, numPrecisionDigits, [countingMode], [paddingMode])`
    /// — faithful port of `_decimalToPrecision` from `functions/number.ts`.
    pub fn decimal_to_precision(
        &self,
        n: impl crate::value::ScalarArg,
        rounding: impl crate::value::ScalarArg,
        precision: impl crate::value::ScalarArg,
        optional_args: &[&Value],
    ) -> Value {
        let n_s = match n.scalar() {
            ScalarRef::Null => "null".to_string(),
            ScalarRef::Num(v) => v.to_string(),
            ScalarRef::Str(s) => s.to_string(),
            ScalarRef::Other(v) => v.to_string(),
        };
        let prec_f: f64 = match precision.scalar() {
            ScalarRef::Num(Value::Int(i)) => i as f64,
            ScalarRef::Num(Value::Float(f)) => f,
            ScalarRef::Str(s) => s.parse().unwrap_or(f64::NAN),
            _ => return Value::Str(n_s.into()),
        };
        let counting: i64 = match optional_args.get(0).copied() {
            Some(Value::Int(c)) => *c,
            _ => crate::runtime::DECIMAL_PLACES,
        };
        let padding: i64 = match optional_args.get(1).copied() {
            Some(Value::Int(p)) => *p,
            _ => crate::runtime::NO_PADDING,
        };
        let rounding_mode: i64 = match rounding.scalar() {
            ScalarRef::Num(Value::Int(r)) => r,
            _ => crate::runtime::TRUNCATE,
        };
        Value::Str(decimal_to_precision_impl(
            &n_s,
            rounding_mode,
            prec_f,
            counting,
            padding,
        ).into())
    }

    pub fn capitalize(&self, s: Value) -> String {
        let s = s.to_string();
        let mut c = s.chars();
        match c.next() {
            None => String::new(),
            Some(f) => f.to_uppercase().chain(c).collect(),
        }
    }

    pub fn encode_uri_component(&self, s: Value) -> Value {
        let s = s.to_string();
        Value::Str(
            s.bytes()
                .map(|b| match b {
                    b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                        (b as char).to_string()
                    }
                    _ => format!("%{b:02X}"),
                })
                .collect(),
        )
    }

    pub fn string_to_chars_array(&self, s: Value) -> Value {
        let s = s.to_string();
        Value::Array(s.chars().map(|c| Value::Str(c.to_string().into())).collect())
    }

    pub fn string_to_base64(&self, s: impl crate::value::ScalarArg, _optional_args: &[Value]) -> String {
        self.binary_to_base64(Value::from(s.scalar()), &[])
    }

    /// `extract_params(path)` — pulls `{name}` placeholders from a URL
    /// template. Returns a Value::Array of names.
    pub fn extract_params(&self, path: Value) -> Value {
        let p = path.to_string();
        let mut out: Vec<Value> = vec![];
        let mut chars = p.chars().peekable();
        while let Some(c) = chars.next() {
            if c == '{' {
                let mut name = String::new();
                while let Some(&nc) = chars.peek() {
                    if nc == '}' {
                        chars.next();
                        break;
                    }
                    name.push(nc);
                    chars.next();
                }
                if !name.is_empty() {
                    out.push(Value::Str(name.into()));
                }
            }
        }
        Value::Array(out)
    }

    // ── async lifecycle stubs ───────────────────────────────────────────────

    // Minimal port of TS `loadMarketsHelper`:
    //   1. Return the cached `markets` if already populated and not
    //      forcing a reload.
    //   2. If `has.fetchCurrencies === true`, dispatch `fetch_currencies`
    //      first — passing the result into `set_markets` avoids the
    //      O(N²) "synthesize from markets" branch (cloning the
    //      grouped-by-code Map inside an outer loop).
    //   3. Dispatch `fetch_markets` to the derived exchange.
    //   4. `set_markets(markets, currencies)` populates `markets`,
    //      `markets_by_id`, `symbols`, `ids`, and merges currencies.
    // Returns cached markets on hit; otherwise fetches markets (and
    // currencies when supported) and pushes everything through
    // `set_markets`. The built-in synthesize branch of `set_markets` is
    // O(N) per code with full Map clones —
    // for binance (~4k markets, ~1k unique codes) that grew to minutes
    // and looked like a hang. `load_markets_fast_synthesize_currencies`
    // below short-circuits when currencies are empty by synthesizing
    // them here in idiomatic Rust (HashMap-direct, no Value cloning of
    // the whole grouped map per code).

    // Proxy callback "methods" — the post-processor rewrites
    // `self.proxy_url_callback(args)` → `self.proxy_url_callback_fn(args)`
    // so the field `proxy_url_callback: Value` can coexist with this
    // method-form for the call sites.
    pub fn proxy_fn(&self, _url: &Value, _method: &Value, _headers: &Value, _body: &Value) -> Value {
        self.proxy.clone()
    }
    pub fn proxy_url_callback_fn(
        &self,
        _url: &Value,
        _method: &Value,
        _headers: &Value,
        _body: &Value,
    ) -> Value {
        self.proxy_url_callback.clone()
    }
    pub fn http_proxy_callback_fn(
        &self,
        _url: &Value,
        _method: &Value,
        _headers: &Value,
        _body: &Value,
    ) -> Value {
        self.http_proxy_callback.clone()
    }
    pub fn https_proxy_callback_fn(
        &self,
        _url: &Value,
        _method: &Value,
        _headers: &Value,
        _body: &Value,
    ) -> Value {
        self.https_proxy_callback.clone()
    }
    pub fn socks_proxy_callback_fn(
        &self,
        _url: &Value,
        _method: &Value,
        _headers: &Value,
        _body: &Value,
    ) -> Value {
        self.socks_proxy_callback.clone()
    }
    pub fn init_throttler(&mut self) { /* stub */
    }
    /// Leaky-bucket rate limiter, mirroring `ts/src/base/functions/throttle.ts`.
    /// `rateLimit` is milliseconds-per-token, so `refillRate = 1/rateLimit`
    /// tokens/ms; `tokens` may go negative (a request proceeds when `tokens >= 0`
    /// and then subtracts its cost), and the next request waits until the bucket
    /// refills back to zero. The bucket is owned by one task, so concurrent calls
    /// on one instance serialize by queuing there (the TS single queue).
    /// A no-op when `enableRateLimit` is false or the rate is effectively
    /// unlimited.
    pub async fn throttle(&self, cost: &[Value]) -> Value {
        if !matches!(self.enableRateLimit, Value::Bool(true)) {
            return Value::Null;
        }
        let tb = |key: &str| -> Option<f64> {
            self.tokenBucket.at(key).as_f64()
        };
        let rate_limit = self.rateLimit.as_f64().unwrap_or(0.0);
        let refill_rate = tb("refillRate").unwrap_or(if rate_limit > 0.0 { 1.0 / rate_limit } else { f64::MAX });
        if !(refill_rate.is_finite() && refill_rate > 0.0) {
            return Value::Null; // effectively unlimited
        }
        let capacity = tb("capacity").unwrap_or(1.0);
        let delay_ms = tb("delay").unwrap_or(0.001) * 1000.0;
        let this_cost = cost
            .first()
            .and_then(|v| v.as_f64())
            .unwrap_or_else(|| tb("cost").unwrap_or(1.0));

        self.internals.throttle.wait(refill_rate, capacity, delay_ms, this_cost).await;
        Value::Null
    }

    pub fn resolve<T>(&self, v: T) -> T {
        v
    }
    pub fn reject(&self, err: ExchangeError) -> ExchangeError {
        err
    }
}

/// Synthesizes a `code → currency` map from a list of markets, mirroring
/// what `Exchange::set_markets`' else-branch does in TS — but in straight
/// Rust without re-cloning the grouped Map per outer iteration. For
/// binance (~4k markets, ~1k codes) the transpiled path took minutes;
/// this version completes in milliseconds.
pub(crate) fn synthesize_currencies_from_markets(markets: &Value, precision_mode: &Value) -> Value {
    let market_list: Vec<&Value> = match markets {
        Value::Arr(a) => a.iter().collect(),
        Value::Dict(m) => m.values().collect(),
        _ => return Value::Map(HashMap::new()),
    };
    let is_tick_size = matches!(precision_mode, Value::Int(n) if *n == crate::runtime::TICK_SIZE);
    let default_precision = if is_tick_size {
        Value::Float(1e-8)
    } else {
        Value::Int(8)
    };

    // Helper to compare precision: tick size → smaller is more precise;
    // decimal places → larger is more precise.
    let more_precise = |new: &Value, cur: &Value| -> bool {
        let to_f = |v: &Value| -> f64 {
            match v {
                Value::Int(n) => *n as f64,
                Value::Float(f) => *f,
                Value::Str(s) => s.parse().unwrap_or(f64::NAN),
                _ => f64::NAN,
            }
        };
        let n = to_f(new);
        let c = to_f(cur);
        if n.is_nan() {
            return false;
        }
        if c.is_nan() {
            return true;
        }
        if is_tick_size {
            n < c
        } else {
            n > c
        }
    };

    // Pull out the "code", "id", "precision" triple for each side. We
    // dedupe by code, keeping the most-precise instance.
    let mut by_code: HashMap<String, HashMap<String, Value>> = HashMap::new();
    for market in market_list {
        let market_precision = market.at("precision");
        // base side
        for (id_key, code_key, prec_keys) in [
            ("baseId", "base", ["base", "amount"]),
            ("quoteId", "quote", ["quote", "price"]),
        ] {
            let code_s = match market.at(code_key) {
                Value::Str(s) if !s.is_empty() => s.clone(),
                _ => continue,
            };
            let id_v = match market.at(id_key) {
                Value::Null => Value::Str(code_s.clone()),
                other => other.clone(),
            };
            let mut precision = market_precision.at(prec_keys[0]);
            if matches!(precision, Value::Null) {
                precision = market_precision.at(prec_keys[1]);
            }
            if matches!(precision, Value::Null) {
                precision = &default_precision;
            }
            let entry = match by_code.entry(code_s.to_string()) {
                indexmap::map::Entry::Occupied(o) => o.into_mut(),
                indexmap::map::Entry::Vacant(slot) => slot.insert(HashMap::from([
                    ("id".to_string(), id_v),
                    ("numericId".to_string(), Value::Null),
                    ("code".to_string(), Value::Str(code_s)),
                    ("precision".to_string(), precision.clone()),
                ])),
            };
            let existing_precision = entry.get("precision").cloned().unwrap_or(Value::Null);
            if more_precise(precision, &existing_precision) {
                entry.insert("precision".to_string(), precision.clone());
            }
        }
    }
    let result: HashMap<String, Value> = by_code
        .into_iter()
        .map(|(k, v)| (k, Value::Map(v)))
        .collect();
    Value::Map(result)
}

#[cfg(test)]
mod built_list_sort_parity_tests {
    // ral-xf: `x = self.sort_by(Value::Arr(x), ..).into_list()` on a native list against the boxed
    // `x = self.sort_by(x, ..)`: same order, and an Arr input always answers a `Value::Arr`.
    use super::*;

    fn rows() -> Vec<Value> {
        let mut out = Vec::new();
        for (ts, id) in [(3, "c"), (1, "a"), (2, "b"), (1, "z")] {
            let mut m = HashMap::new();
            m.insert("timestamp".to_string(), Value::Int(ts));
            m.insert("id".to_string(), Value::Str(id.into()));
            out.push(Value::Dict(Arc::new(m)));
        }
        out.push(Value::Null);
        out
    }

    #[test]
    fn native_list_sort_matches_boxed_sort() {
        let ex = Exchange::default();
        let sort: fn(&Exchange, Value, Value, &[Value]) -> Value = Exchange::sort_by;
        let sort2: fn(&Exchange, crate::value::List, Value, Value, &[Value]) -> crate::value::List = Exchange::sort_by2;
        for desc in [false, true] {
            let native: crate::value::List = Arc::new(rows());
            let Value::Arr(native) = sort(&ex, Value::Arr(native), Value::Str("timestamp".into()), &[Value::Bool(desc)]) else { panic!("an Arr input answers an Arr") };
            assert_eq!(Value::Arr(native), sort(&ex, Value::Array(rows()), Value::Str("timestamp".into()), &[Value::Bool(desc)]));
            let native2: crate::value::List = Arc::new(rows());
            let native2 = sort2(&ex, native2, Value::Str("timestamp".into()), Value::Str("id".into()), &[Value::Bool(desc)]);
            assert_eq!(native2, ex.sort_by2(Value::Array(rows()), Value::Str("timestamp".into()), Value::Str("id".into()), &[Value::Bool(desc)]));
        }
    }
}

fn exchange_id_text(ex: &Exchange) -> std::borrow::Cow<'_, str> {
    if let Value::Bool(b) = &ex.id {
        std::borrow::Cow::Owned(b.to_string())
    } else {
        ex.id.as_text().unwrap_or(std::borrow::Cow::Borrowed(""))
    }
}

fn value_to_text(v: &Value) -> std::borrow::Cow<'_, str> {
    if let Value::Bool(b) = v {
        std::borrow::Cow::Owned(b.to_string())
    } else {
        v.as_text().unwrap_or(std::borrow::Cow::Borrowed(""))
    }
}

fn split_delimiter_pair(id: &str, delim: &str) -> Option<(Option<String>, Option<String>)> {
    if delim.is_empty() {
        let mut chars = id.chars();
        match (chars.next(), chars.next(), chars.next()) {
            (Some(c0), Some(c1), None) => Some((Some(c0.to_string()), Some(c1.to_string()))),
            _ => None,
        }
    } else {
        let mut it = id.split(delim);
        match (it.next(), it.next(), it.next()) {
            (Some(p0), Some(p1), None) => Some((
                (!p0.is_empty()).then(|| p0.to_owned()),
                (!p1.is_empty()).then(|| p1.to_owned()),
            )),
            _ => None,
        }
    }
}

fn resolve_cached_market<'a>(
    ex: &impl crate::exchange_generated::ExchangeBase,
    id: &str,
    market: Option<&crate::types::Market>,
    market_type: &Value,
    records: &'a [crate::types::Market],
) -> Option<&'a crate::types::Market> {
    if let [single] = records {
        return Some(single);
    }
    if matches!(market_type, Value::Null) && market.is_none() {
        panic!(
            "{}",
            crate::exchange_errors::arguments_required(format!(
                "{} safeMarket() requires a fourth argument for {} to disambiguate between different markets with the same market id",
                exchange_id_text(ex),
                id
            ))
        );
    }
    let resolved: std::borrow::Cow<'_, str> = if matches!(market_type, Value::Null) {
        std::borrow::Cow::Owned(ex.safe_string_k_opt(market, "type", &[]).unwrap_or_default())
    } else {
        value_to_text(market_type)
    };
    for current in records {
        let matched = match resolved.as_ref() {
            "spot" => current.spot,
            "swap" => current.swap,
            "future" => current.future,
            "option" => current.option,
            "contract" => current.contract,
            other => ex.safe_bool_k_opt(&current.raw, other, &[]).unwrap_or(false),
        };
        if matched {
            return Some(current);
        }
    }
    None
}

pub(crate) fn resolve_safe_currency_code(
    ex: &impl crate::exchange_generated::ExchangeBase,
    currency_id: Option<&str>,
    currency: Option<&crate::types::Currency>,
) -> Option<String> {
    let Some(id) = currency_id else {
        let c = currency?;
        if let Some(code) = c.code.as_deref() {
            return (!code.is_empty()).then(|| code.to_owned());
        }
        return ex.safe_string_k_opt(Some(c), "code", &[]);
    };
    if let Some(code) = ex.cached_currency_code(Some(id)) {
        return Some(code);
    }
    if ex.currencies_by_id.is_some() {
        if let Some([cached]) = ex.currencies_by_id_typed().records_by_id(id) {
            return cached.code.as_deref().filter(|s| !s.is_empty()).map(str::to_owned);
        }
    }
    let code = ex.common_currency_code(Value::from(id.to_uppercase()));
    match &code {
        Value::Bool(b) => Some(b.to_string()),
        _ => code.as_text().filter(|s| !s.is_empty()).map(std::borrow::Cow::into_owned),
    }
}

pub(crate) fn resolve_safe_currency(
    ex: &impl crate::exchange_generated::ExchangeBase,
    currency_id: Option<&str>,
    optional_args: &[Value],
) -> crate::types::Currency {
    let currency = crate::runtime::get_arg(optional_args, 0, Value::Null);
    if currency_id.is_none() && !matches!(currency, Value::Null) {
        return crate::types::Currency::from_value(currency);
    }
    if let Some(id) = currency_id {
        if ex.currencies_by_id.is_some() {
            if let Some([cached]) = ex.currencies_by_id_typed().records_by_id(id) {
                return cached.clone();
            }
        }
    }
    let code = match currency_id {
        Some(id) => ex.common_currency_code(Value::from(id.to_uppercase())).as_text().map(std::borrow::Cow::into_owned),
        None => None,
    };
    let mut m = indexmap::IndexMap::with_capacity(3);
    m.insert("id".to_string(), Value::from(currency_id));
    m.insert("code".to_string(), Value::from(code));
    m.insert("precision".to_string(), Value::Null);
    crate::types::Currency::from_value(Value::Dict(ex.safe_currency_structure(Value::Map(m))))
}

pub(crate) fn resolve_safe_market(
    ex: &impl crate::exchange_generated::ExchangeBase,
    market_id: Option<&str>,
    market: Option<&crate::types::Market>,
    optional_args: &[Value],
) -> crate::types::Market {
    let delimiter = crate::value::arg_ref(optional_args, 0);
    let market_type = crate::value::arg_ref(optional_args, 1);
    if let Some(id) = market_id {
        let mut in_by_id = false;
        if ex.markets_by_id.is_some() {
            let typed = ex.markets_by_id_typed();
            if let Some(records) = typed.records_by_id(id) {
                in_by_id = true;
                if let Some(found) = resolve_cached_market(ex, id, market, market_type, records) {
                    return found.clone();
                }
            }
        }
        if !in_by_id && !matches!(delimiter, Value::Null) && delimiter.as_str() != Some("") {
            let delim = value_to_text(delimiter);
            let mut init = indexmap::IndexMap::with_capacity(2);
            init.insert("symbol".to_string(), Value::from(id));
            init.insert("marketId".to_string(), Value::from(id));
            let mut result = ex.safe_market_structure(&[Value::Map(init)]);
            if let Some((base_id, quote_id)) = split_delimiter_pair(id, delim.as_ref()) {
                let base = ex.safe_currency_code(base_id.as_deref(), None);
                let quote = ex.safe_currency_code(quote_id.as_deref(), None);
                let map = Arc::make_mut(&mut result);
                map.insert("baseId".to_string(), Value::from(base_id));
                map.insert("quoteId".to_string(), Value::from(quote_id));
                if let Some(b) = &base {
                    map.insert("base".to_string(), Value::from(b.as_str()));
                }
                if let Some(q) = &quote {
                    map.insert("quote".to_string(), Value::from(q.as_str()));
                }
                if let (Some(b), Some(q)) = (&base, &quote) {
                    map.insert("symbol".to_string(), Value::from(format!("{b}/{q}")));
                }
            }
            return crate::types::Market::from_value(Value::Dict(result));
        }
    }
    if let Some(m) = market {
        return m.clone();
    }
    let mut init = indexmap::IndexMap::with_capacity(2);
    init.insert("symbol".to_string(), Value::from(market_id));
    init.insert("marketId".to_string(), Value::from(market_id));
    crate::types::Market::from_value(Value::Dict(ex.safe_market_structure(&[Value::Map(init)])))
}

pub(crate) fn resolve_safe_symbol(
    ex: &impl crate::exchange_generated::ExchangeBase,
    market_id: Option<&str>,
    market: Option<&crate::types::Market>,
    optional_args: &[Value],
) -> Value {
    if let Some(symbol) = ex.cached_single_symbol(market_id) {
        return symbol;
    }
    let delimiter = crate::value::arg_ref(optional_args, 0);
    let market_type = crate::value::arg_ref(optional_args, 1);
    if let Some(id) = market_id {
        let mut in_by_id = false;
        if ex.markets_by_id.is_some() {
            let typed = ex.markets_by_id_typed();
            if let Some(records) = typed.records_by_id(id) {
                in_by_id = true;
                if let Some(found) = resolve_cached_market(ex, id, market, market_type, records) {
                    return if found.symbol.is_empty() { Value::Null } else { Value::from(found.symbol.as_str()) };
                }
            }
        }
        if !in_by_id && !matches!(delimiter, Value::Null) && delimiter.as_str() != Some("") {
            let delim = value_to_text(delimiter);
            if let Some((base_id, quote_id)) = split_delimiter_pair(id, delim.as_ref()) {
                let base = ex.safe_currency_code(base_id.as_deref(), None);
                let quote = ex.safe_currency_code(quote_id.as_deref(), None);
                if let (Some(b), Some(q)) = (base, quote) {
                    return Value::from(format!("{b}/{q}"));
                }
            }
            return if id.is_empty() { Value::Null } else { Value::from(id) };
        }
    }
    if let Some(m) = market {
        return if m.symbol.is_empty() { Value::Null } else { Value::from(m.symbol.as_str()) };
    }
    match market_id {
        Some(id) if !id.is_empty() => Value::from(id),
        _ => Value::Null,
    }
}

#[cfg(test)]
mod batch_lookup_tests {
    use super::*;
    use crate::exchange::BaseCore;
    use crate::exchange_generated::ExchangeBase;
    use serde_json::json;

    #[test]
    fn cached_names_preserve_disambiguation_and_currency_aliases() {
        let mut ex = BaseCore::new(Exchange::default());
        let Value::Dict(markets) = Value::from(json!({
            "AB": [{"symbol":"A/B"}],
            "XY": [{"symbol":"X/Y","spot":true},{"symbol":"X/Y:Y","swap":true}]
        })) else { unreachable!() };
        ex.markets_by_id = Some(markets);
        let Value::Dict(currencies) = Value::from(json!({"XBT":{"code":"BTC"}})) else { unreachable!() };
        ex.currencies_by_id = Some(currencies);
        assert_eq!(ex.safe_currency_code(Some("XBT"), None).as_deref(), Some("BTC"));
        assert_eq!(ex.safe_symbol(Some("AB"), None, &[]).as_str(), Some("A/B"));
        assert_eq!(ex.safe_symbol(Some("XY"), None, &[Value::Null, Value::from("swap")]).as_str(), Some("X/Y:Y"));
        assert_eq!(ex.safe_symbol(Some("A:B"), None, &[Value::from(":")]).as_str(), Some("A/B"));

        let borrowed_market = crate::types::Market::from_value(Value::from(json!({"symbol":"BTC/USDT","type":"spot"})));
        assert_eq!(ex.safe_symbol(None, Some(&borrowed_market), &[]).as_str(), Some("BTC/USDT"));
        let empty_sym_market = crate::types::Market::default();
        assert_eq!(ex.safe_symbol(None, Some(&empty_sym_market), &[]), Value::Null);
        assert_eq!(ex.safe_symbol(None, None, &[]), Value::Null);

        let typed_currency = ex.safe_currency(Some("XBT"), &[]);
        assert_eq!(typed_currency.code.as_deref(), Some("BTC"));
        assert_eq!(ex.safe_currency_code(None, Some(&typed_currency)).as_deref(), Some("BTC"));

        let swap_market = ex.safe_market(Some("XY"), None, &[Value::Null, Value::from("swap")]);
        assert_eq!(swap_market.symbol, "X/Y:Y");
        assert!(swap_market.swap);
        let delim_market = ex.safe_market(Some("XBT:USDT"), None, &[Value::from(":")]);
        assert_eq!(delim_market.symbol, "BTC/USDT");
        assert_eq!(delim_market.base, "BTC");
        assert_eq!(delim_market.quote, "USDT");
    }

    #[test]
    fn full_limit_is_copy_on_write_and_shorter_limits_still_slice() {
        let ex = BaseCore::new(Exchange::default());
        let Value::Arr(rows) = Value::from(json!([{"timestamp":1},{"timestamp":2}])) else { unreachable!() };
        let mut result = ex.filter_by_limit(rows.clone(), &[Value::Int(2)]);
        assert!(Arc::ptr_eq(&rows, &result));
        Arc::make_mut(&mut result).clear();
        assert_eq!(rows.len(), 2);
        assert_eq!(ex.filter_by_limit(rows.clone(), &[Value::Int(1)])[0], rows[1]);
    }

    #[test]
    fn large_filters_keep_order_duplicates_and_numeric_matches() {
        let ex = BaseCore::new(Exchange::default());
        let values = Value::Array((0..64).map(|i| Value::from(i.to_string())).collect());
        let rows = Value::Array((0..128).map(|i| Value::from(json!({"k":(i%80).to_string()}))).collect());
        let key = Value::from("k");
        let typed = ex.filter_by_array_list(&rows, key.clone(), values.clone());
        let filtered = ex.filter_by_array(rows, key.clone(), values.clone(), &[Value::Bool(false)]);
        let matched = filtered.as_array().unwrap();
        assert_eq!(matched.len(), 112);
        assert_eq!(typed.as_ref(), matched);
        assert_eq!(matched[64].at("k").as_str(), Some("0"));
        let mixed = Value::Array(vec![Value::from(json!({"k":1})); 128]);
        let filtered = ex.filter_by_array(mixed, key, values, &[Value::Bool(false)]);
        assert!(filtered.as_array().unwrap().is_empty());
    }
}

#[cfg(test)]
mod extend_copy_tests {
    use super::*;

    #[test]
    fn empty_merge_reuses_storage_but_nonempty_merge_is_isolated() {
        let ex = Exchange::default();
        let original = Value::from(serde_json::json!({"id": 7}));
        let Value::Dict(ref map) = original else { panic!() };
        let empty = Value::Map(indexmap::IndexMap::new());
        let mut copy = ex.extend_t(original.clone(), &[&empty]);
        assert!(Arc::ptr_eq(map, &copy));
        Arc::make_mut(&mut copy).clear();
        let extra = Value::from(serde_json::json!({"id": 8, "__ws_subs_url": "hidden"}));
        let merged = ex.extend_t(&original, &[&extra]);
        assert_eq!(merged["id"], Value::Int(8));
        assert_eq!(merged.len(), 1);
        assert_eq!(map["id"], Value::Int(7));
    }

    #[test]
    fn static_keys_match_dynamic_keys_and_defaults() {
        let ex = Exchange::default();
        let row = Value::from(serde_json::json!({"a": null, "b": "invalid", "c": 42}));
        let keys = Value::from(serde_json::json!(["a", "b", "c"]));
        assert_eq!(ex.safe_integer_n(&row, ["a", "b", "c"], &[]), ex.safe_integer_n(&row, keys.clone(), &[]));
        assert_eq!(ex.safe_string_n_opt(&row, ["a", "b", "c"], &[]), ex.safe_string_n_opt(&row, keys, &[]));
        assert_eq!(ex.safe_value_n(&row, ["missing"], &[Value::Int(7)]), Value::Int(7));
    }

    // A copy of a ws subscription entry lists the entry's own keys only.
    #[test]
    fn extend_leaves_ws_tags_behind() {
        let ex = Exchange::default();
        let mut m = indexmap::IndexMap::new();
        m.insert("a".to_string(), Value::Int(1));
        m.insert("__ws_sub_ref".to_string(), Value::Str("u\u{1}h".into()));
        let tagged = Value::Dict(Arc::new(m));
        let copy = ex.extend_t(Value::Map(indexmap::IndexMap::new()), &[&tagged]);
        assert_eq!(copy.keys().map(String::as_str).collect::<Vec<&str>>(), vec!["a"]);
        let empty = Value::Map(Default::default());
        let parsed = ex.extend_parsed(tagged.clone(), &empty);
        assert_eq!(parsed, copy);
        let head = ex.extend_t(&tagged, &[Value::Null]);
        assert_eq!(head.keys().map(String::as_str).collect::<Vec<&str>>(), vec!["a"]);
    }
}

#[cfg(test)]
mod spawn_queue_tests {
    use super::*;

    // `delay(ms, method, …)` schedules a coroutine on a real deadline —
    // binance's `keepAliveListenKey` re-arms itself every 20 min this way.
    // Regression cover for the original stub, which elided `ms` entirely and
    // ran the coroutine on the next inbound frame instead.
    #[test]
    fn delayed_spawns_wait_for_their_deadline() {
        // Not yet due: held back, and reported as the next deadline.
        enqueue_spawn_after("keep_alive_listen_key", vec![], 10_000);
        assert!(drain_spawn_queue().is_empty(), "not due yet");
        let due_in = next_spawn_due().expect("a deadline is pending");
        assert!(due_in > std::time::Duration::from_secs(9));

        // An undelayed spawn still runs on the next drain, and does not
        // disturb the queued deadline.
        enqueue_spawn("handle_order_book_snapshot", vec![]);
        let batch = drain_spawn_queue();
        assert_eq!(batch.len(), 1);
        assert_eq!(batch[0].0, "handle_order_book_snapshot");
        assert!(
            next_spawn_due().is_some(),
            "the delayed item is still queued"
        );
    }

    #[test]
    fn spawns_run_once_their_deadline_passes() {
        enqueue_spawn_after("keep_alive_listen_key", vec![], 1);
        std::thread::sleep(std::time::Duration::from_millis(5));
        assert_eq!(next_spawn_due(), Some(std::time::Duration::ZERO));
        let batch = drain_spawn_queue();
        assert_eq!(batch.len(), 1);
        assert_eq!(batch[0].0, "keep_alive_listen_key");
        assert!(next_spawn_due().is_none(), "queue drained");
    }
}

#[cfg(test)]
mod eth_encode_structured_data_bytes_tests {
    // ral-44e: `eth_encode_structured_data` returns the typed `Bytes` handle; boxing it gives exactly the
    // `Value::Arr` of byte ints the old `-> Value` stub returned, and the same 0x1901-prefixed preimage.
    use super::*;

    fn entry(name: &'static str, ty: &'static str) -> Value {
        let mut m = HashMap::new();
        m.insert("name".to_string(), Value::Str(name.into()));
        m.insert("type".to_string(), Value::Str(ty.into()));
        Value::Dict(Arc::new(m))
    }

    fn inputs() -> (Value, Value, Value) {
        let mut domain = HashMap::new();
        domain.insert("name".to_string(), Value::Str("ccxt".into()));
        domain.insert("chainId".to_string(), Value::Int(1));
        let mut types = HashMap::new();
        types.insert("Mail".to_string(), Value::Array(vec![entry("contents", "string"), entry("nonce", "uint256")]));
        let mut message = HashMap::new();
        message.insert("contents".to_string(), Value::Str("hello".into()));
        message.insert("nonce".to_string(), Value::Int(7));
        (Value::Dict(Arc::new(domain)), Value::Dict(Arc::new(types)), Value::Dict(Arc::new(message)))
    }

    #[test]
    fn bytes_box_to_the_old_value_list() {
        let ex = Exchange::default();
        let (d, t, m) = inputs();
        let raw = crate::exchange::eip712_encode(&d, &t, &m);
        let old = Value::Array(raw.iter().map(|b| Value::Int(*b as i64)).collect());
        let (d, t, m) = inputs();
        let typed: crate::value::Bytes = ex.eth_encode_structured_data(d, t, m);
        assert_eq!(typed.0.len(), 66);
        assert_eq!(typed.0[0], Value::Int(0x19));
        assert_eq!(typed.0[1], Value::Int(0x01));
        assert_eq!(Value::from(&typed), old);
        assert_eq!(Value::from(typed), old);
    }
}

#[cfg(test)]
mod cased_reader_opt_twin_tests {
    // ral-65o: every `safe_string_{lower,upper}{,2,_n}_opt` twin equals its boxed reader followed by
    // `.as_str().map(str::to_owned)` (the long form it replaces in generated Rust), over found strings,
    // numbers, booleans, missing keys, string / non-string / mixed-case defaults.
    use super::*;

    fn row() -> Value {
        let mut m = HashMap::new();
        m.insert("s".to_string(), Value::Str("MiXed".into()));
        m.insert("n".to_string(), Value::Int(42));
        m.insert("f".to_string(), Value::Float(1.5));
        m.insert("b".to_string(), Value::Bool(true));
        m.insert("e".to_string(), Value::Str("".into()));
        Value::Dict(Arc::new(m))
    }

    const KEYS: [&'static str; 6] = ["s", "n", "f", "b", "e", "missing"];

    fn key(k: &'static str) -> Value {
        Value::Str(k.into())
    }

    fn keys() -> Vec<Value> {
        let mut out = Vec::new();
        for k in KEYS {
            out.push(key(k));
        }
        out
    }

    fn three(a: &'static str, b: &'static str) -> Value {
        Value::Array(vec![key(a), key(b), key("s")])
    }

    fn defaults() -> Vec<Vec<Value>> {
        vec![vec![], vec![Value::Null], vec![Value::Str("DefAult".into())], vec![Value::Int(7)]]
    }

    fn long(v: Value) -> Option<String> {
        v.as_str().map(str::to_owned)
    }

    #[test]
    fn string_readers_reuse_the_owned_lookup_buffer() {
        #[derive(Clone)]
        struct Reader<'a>(&'a std::cell::Cell<usize>);
        impl crate::value::KeyRead for Reader<'_> {
            fn key_read(&self, _: &str) -> Value {
                let text = String::from("BTC/USDT");
                self.0.set(text.as_ptr() as usize);
                Value::from(text)
            }

            fn read(&self, _: &Value) -> Value { self.key_read("symbol") }
        }

        let ex = Exchange::default();
        let buffer = std::cell::Cell::new(0);
        let literal = ex.safe_string_k_opt(Reader(&buffer), "symbol", &[]).unwrap();
        assert_eq!(literal.as_ptr() as usize, buffer.get());
        let dynamic = ex.safe_string_opt(Reader(&buffer), key("symbol"), &[]).unwrap();
        assert_eq!(dynamic.as_ptr() as usize, buffer.get());
    }

    #[test]
    fn one_key_twins_match_the_long_form() {
        let ex = Exchange::default();
        for k in KEYS {
            for d in defaults() {
                assert_eq!(ex.safe_string_lower_opt(row(), key(k), &d), long(ex.safe_string_lower(row(), key(k), &d)));
                assert_eq!(ex.safe_string_upper_opt(row(), key(k), &d), long(ex.safe_string_upper(row(), key(k), &d)));
                assert_eq!(ex.safe_string_lower_k_opt(row(), k, &d), long(ex.safe_string_lower_k(row(), k, &d)));
                assert_eq!(ex.safe_string_upper_k_opt(row(), k, &d), long(ex.safe_string_upper_k(row(), k, &d)));
            }
        }
        assert_eq!(ex.safe_string_lower_opt(row(), Value::Str("s".into()), &[]), Some("mixed".to_string()));
        assert_eq!(ex.safe_string_upper_opt(row(), Value::Str("missing".into()), &[Value::Str("DefAult".into())]), Some("DefAult".to_string()));
    }

    #[test]
    fn two_key_and_n_key_twins_match_the_long_form() {
        let ex = Exchange::default();
        for a in KEYS {
            for b in KEYS {
                for d in defaults() {
                    assert_eq!(ex.safe_string_lower2_opt(row(), key(a), key(b), &d), long(ex.safe_string_lower2(row(), key(a), key(b), &d)));
                    assert_eq!(ex.safe_string_upper2_opt(row(), key(a), key(b), &d), long(ex.safe_string_upper2(row(), key(a), key(b), &d)));
                    assert_eq!(ex.safe_string_lower_n_opt(row(), three(a, b), &d), long(ex.safe_string_lower_n(row(), three(a, b), &d)));
                    assert_eq!(ex.safe_string_upper_n_opt(row(), three(a, b), &d), long(ex.safe_string_upper_n(row(), three(a, b), &d)));
                }
            }
        }
        assert_eq!(ex.safe_string_upper2_opt(row(), Value::Str("missing".into()), Value::Str("n".into()), &[]), Some("42".to_string()));
        assert_eq!(ex.safe_string_lower_n_opt(Value::Null, Value::Array(keys()), &[Value::Int(1)]), None);
    }
}

#[cfg(test)]
mod packb_tests {
    use crate::exchange::Exchange;
    use crate::Value;
    use sha2::{Digest, Sha256};

    fn packb_bytes(v: Value) -> Vec<u8> {
        Exchange::new(None).packb(v, &[]).0.iter().map(|b| b.as_i64().expect("non-int byte") as u8).collect()
    }
    fn hex(b: &[u8]) -> String { b.iter().map(|x| format!("{:02x}", x)).collect() }
    fn pack_json(j: &str) -> String { hex(&packb_bytes(Value::from(serde_json::from_str::<serde_json::Value>(j).unwrap()))) }

    // (json input, expected hex): the shared TS vectors, all byte-identical in Rust.
    const VECTORS: &[(&str, &str)] = &[
        ("null", "c0"),
        ("true", "c3"),
        ("false", "c2"),
        ("0", "00"),
        ("1", "01"),
        ("127", "7f"),
        ("128", "cc80"),
        ("255", "ccff"),
        ("256", "cd0100"),
        ("65535", "cdffff"),
        ("65536", "ce00010000"),
        ("4294967295", "ceffffffff"),
        ("4294967296", "cf0000000100000000"),
        ("1700000000000", "cf0000018bcfe56800"),
        ("9007199254740991", "cf001fffffffffffff"),
        ("-1", "ff"),
        ("-32", "e0"),
        ("-33", "d0df"),
        ("-128", "d080"),
        ("-129", "d1ff7f"),
        ("-32768", "d18000"),
        ("-32769", "d2ffff7fff"),
        ("-2147483648", "d280000000"),
        ("-2147483649", "d3ffffffff7fffffff"),
        ("-1700000000000", "d3fffffe74301a9800"),
        ("1.5", "cb3ff8000000000000"),
        ("0.1", "cb3fb999999999999a"),
        ("-2.25", "cbc002000000000000"),
        ("\"\"", "a0"),
        ("\"a\"", "a161"),
        ("\"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\"", "bf61616161616161616161616161616161616161616161616161616161616161"),
        ("\"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\"", "d9206161616161616161616161616161616161616161616161616161616161616161"),
        (
            concat!(
                "\"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
                "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
                "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
                "aaaaaaaaaaaaaaaaa\"",
            ),
            concat!(
                "d9ff6161616161616161616161616161616161616161616161616161616161616161616161616161",
                "61616161616161616161616161616161616161616161616161616161616161616161616161616161",
                "61616161616161616161616161616161616161616161616161616161616161616161616161616161",
                "61616161616161616161616161616161616161616161616161616161616161616161616161616161",
                "61616161616161616161616161616161616161616161616161616161616161616161616161616161",
                "61616161616161616161616161616161616161616161616161616161616161616161616161616161",
                "6161616161616161616161616161616161",
            ),
        ),
        (
            concat!(
                "\"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
                "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
                "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
                "aaaaaaaaaaaaaaaaaa\"",
            ),
            concat!(
                "da010061616161616161616161616161616161616161616161616161616161616161616161616161",
                "61616161616161616161616161616161616161616161616161616161616161616161616161616161",
                "61616161616161616161616161616161616161616161616161616161616161616161616161616161",
                "61616161616161616161616161616161616161616161616161616161616161616161616161616161",
                "61616161616161616161616161616161616161616161616161616161616161616161616161616161",
                "61616161616161616161616161616161616161616161616161616161616161616161616161616161",
                "61616161616161616161616161616161616161",
            ),
        ),
        ("\"héllo €𝄞\"", "ae68c3a96c6c6f20e282acf09d849e"),
        ("[]", "90"),
        ("[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14]", "9f000102030405060708090a0b0c0d0e"),
        ("[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15]", "dc0010000102030405060708090a0b0c0d0e0f"),
        ("{}", "80"),
        ("{\"k0\":0,\"k1\":1,\"k2\":2,\"k3\":3,\"k4\":4,\"k5\":5,\"k6\":6,\"k7\":7,\"k8\":8,\"k9\":9,\"k10\":10,\"k11\":11,\"k12\":12,\"k13\":13,\"k14\":14}", "8fa26b3000a26b3101a26b3202a26b3303a26b3404a26b3505a26b3606a26b3707a26b3808a26b3909a36b31300aa36b31310ba36b31320ca36b31330da36b31340e"),
        ("{\"k0\":0,\"k1\":1,\"k2\":2,\"k3\":3,\"k4\":4,\"k5\":5,\"k6\":6,\"k7\":7,\"k8\":8,\"k9\":9,\"k10\":10,\"k11\":11,\"k12\":12,\"k13\":13,\"k14\":14,\"k15\":15}", "de0010a26b3000a26b3101a26b3202a26b3303a26b3404a26b3505a26b3606a26b3707a26b3808a26b3909a36b31300aa36b31310ba36b31320ca36b31330da36b31340ea36b31350f"),
        ("{\"a\":[1,{\"b\":null,\"c\":[true,\"x\"]}],\"d\":{}}", "82a161920182a162c0a16392c3a178a16480"),
        (
            concat!(
                "{\"type\":\"order\",\"orders\":[{\"a\":4,\"b\":true,\"p\":\"1100.5\",\"s\":\"0.2",
                "\",\"r\":false,\"t\":{\"limit\":{\"tif\":\"Gtc\"}},\"c\":\"0x1234567890abcdef123",
                "4567890abcdef\"}],\"grouping\":\"na\",\"builder\":{\"b\":\"0x6530512a6c89c7cfceb",
                "c3ba7fcd9ada5f30827a6\",\"f\":10}}",
            ),
            concat!(
                "84a474797065a56f72646572a66f72646572739187a16104a162c3a170a6313130302e35a173a330",
                "2e32a172c2a17481a56c696d697481a3746966a3477463a163d92230783132333435363738393061",
                "626364656631323334353637383930616263646566a867726f7570696e67a26e61a76275696c6465",
                "7282a162d92a30783635333035313261366338396337636663656263336261376663643961646135",
                "6633303832376136a1660a",
            ),
        ),
        (
            concat!(
                "{\"type\":\"order\",\"orders\":[{\"a\":10005,\"b\":false,\"p\":\"0\",\"s\":\"1\"",
                ",\"r\":true,\"t\":{\"trigger\":{\"isMarket\":true,\"triggerPx\":\"1900\",\"tpsl",
                "\":\"sl\"}}}],\"grouping\":\"normalTpsl\"}",
            ),
            concat!(
                "83a474797065a56f72646572a66f72646572739186a161cd2715a162c2a170a130a173a131a172c3",
                "a17481a77472696767657283a869734d61726b6574c3a9747269676765725078a431393030a47470",
                "736ca2736ca867726f7570696e67aa6e6f726d616c5470736c",
            ),
        ),
        ("{\"type\":\"cancel\",\"cancels\":[{\"a\":0,\"o\":123456789012}]}", "82a474797065a663616e63656ca763616e63656c739182a16100a16fcf0000001cbe991a14"),
        ("{\"type\":\"cancelByCloid\",\"cancels\":[{\"asset\":3,\"cloid\":\"0x1234567890abcdef1234567890abcdef\"}]}", "82a474797065ad63616e63656c4279436c6f6964a763616e63656c739182a5617373657403a5636c6f6964d92230783132333435363738393061626364656631323334353637383930616263646566"),
        ("{\"type\":\"batchModify\",\"modifies\":[{\"oid\":70000,\"order\":{\"a\":1,\"b\":true,\"p\":\"2000\",\"s\":\"0.01\",\"r\":false,\"t\":{\"limit\":{\"tif\":\"Alo\"}}}}]}", "82a474797065ab62617463684d6f64696679a86d6f6469666965739182a36f6964ce00011170a56f7264657286a16101a162c3a170a432303030a173a4302e3031a172c2a17481a56c696d697481a3746966a3416c6f"),
        ("{\"type\":\"updateLeverage\",\"asset\":1,\"isCross\":true,\"leverage\":20}", "84a474797065ae7570646174654c65766572616765a5617373657401a7697343726f7373c3a86c6576657261676514"),
        ("{\"type\":\"updateIsolatedMargin\",\"asset\":1,\"isBuy\":true,\"ntli\":-5000000}", "84a474797065b475706461746549736f6c617465644d617267696ea5617373657401a56973427579c3a46e746c69d2ffb3b4c0"),
        ("{\"type\":\"vaultTransfer\",\"vaultAddress\":\"0xdfc24b077bc1425ad1dea75bcb6f8158e10df303\",\"isDeposit\":true,\"usd\":5000000}", "84a474797065ad7661756c745472616e73666572ac7661756c7441646472657373d92a307864666332346230373762633134323561643164656137356263623666383135386531306466333033a969734465706f736974c3a3757364ce004c4b40"),
        ("{\"type\":\"scheduleCancel\",\"time\":1700000000000}", "82a474797065ae7363686564756c6543616e63656ca474696d65cf0000018bcfe56800"),
        ("{\"type\":\"twapOrder\",\"twap\":{\"a\":0,\"b\":true,\"s\":\"1\",\"r\":false,\"m\":30,\"t\":false}}", "82a474797065a9747761704f72646572a47477617086a16100a162c3a173a131a172c2a16d1ea174c2"),
        ("[\"op\",1,\"0xabc\",[1700000000000,\"x\"],null,false]", "96a26f7001a5307861626392cf0000018bcfe56800a178c0c2"),
    ];

    #[test]
    fn packb_matches_vectors() {
        for (j, h) in VECTORS {
            assert_eq!(pack_json(j), *h, "input {}", j);
        }
    }

    #[test]
    fn packb_long_str_and_array() {
        for (kind, n, len, head, sha) in [
        ("str", 65535, 65538, "daffff616161", "ae606c3d6aaca8b43b24feb4aae3e5ab4088edb6d99d254d366f00e08f287c3d"),
        ("str", 65536, 65541, "db0001000061", "5f97d047d40a13f57389f8c7817f5afd69fe1e7739a305850eb23c5adb54674a"),
        ("array", 65535, 196224, "dcffff000102", "8c336eb0f76e5433623ce52adf0fa4704a7410cacd206d5442c835b7bd294f04"),
        ("array", 65536, 196229, "dd0001000000", "659da62605120aecab3feb7ceb9f912947719200e22ea46c7705c99cb10cacfa"),
        ] {
            let v = if kind == "str" { Value::Str("a".repeat(n).into()) } else { Value::Array((0..n as i64).map(Value::Int).collect()) };
            let b = packb_bytes(v);
            assert_eq!((b.len(), &hex(&b)[..12]), (len, head), "{} {}", kind, n);
            assert_eq!(hex(&Sha256::digest(&b)), sha, "{} {}", kind, n);
        }
    }

    #[test]
    fn packb_edges_beyond_vectors() {
        let one = |v: Value| hex(&packb_bytes(v));
        assert_eq!(one(Value::Int(i64::MAX)), "cf7fffffffffffffff");
        assert_eq!(one(Value::Int(i64::MIN)), "d38000000000000000");
        assert_eq!(one(Value::Int(2147483647)), "ce7fffffff");
        assert_eq!(one(Value::Int(-31)), "e1");
        assert_eq!(one(Value::Float(-0.0)), "cb8000000000000000");
        assert_eq!(one(Value::Float(3.0)), "cb4008000000000000");
        assert_eq!(one(Value::Str("\u{e9}".repeat(16).into())), format!("d920{}", "c3a9".repeat(16)));
        assert_eq!(&one(Value::Str("\u{20ac}".repeat(85).into()))[..4], "d9ff");
        assert_eq!(&one(Value::Str("\u{e9}".repeat(128).into()))[..6], "da0100");
        let m16: Value = Value::from(serde_json::from_str::<serde_json::Value>(&format!("{{{}}}", (0..65536).map(|i| format!("\"{}\":0", i)).collect::<Vec<_>>().join(","))).unwrap());
        assert_eq!(&one(m16)[..10], "df00010000");
    }
}

/// Minimal protobuf wire-format reader for mexc's `PushDataV3ApiWrapper` frames.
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
    fn read_tag(&mut self) -> (u64, u8) {
        let t = self.read_varint();
        (t >> 3, (t & 7) as u8)
    }
    fn read_bytes(&mut self) -> &'a [u8] {
        let len = self.read_varint() as usize;
        let end = self.pos.saturating_add(len).min(self.buf.len());
        let s = &self.buf[self.pos..end];
        self.pos = end;
        s
    }
    fn skip(&mut self, wire: u8) {
        match wire {
            0 => { self.read_varint(); }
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

enum PbField {
    Str(&'static str),
    Int32(&'static str),
    Int64(&'static str),
    Bool(&'static str),
}

// MEXC's scalar messages use consecutive field numbers starting at 1.
fn pb_decode_fields(b: &[u8], fields: &[PbField]) -> Value {
    let mut r = PbReader::new(b);
    let mut m = HashMap::new();
    while !r.eof() {
        let (tag, wire) = r.read_tag();
        if tag == 0 || tag > fields.len() as u64 {
            r.skip(wire);
            continue;
        }
        let (name, value) = match (&fields[(tag - 1) as usize], wire) {
            (PbField::Str(name), 2) => (name, pb_string(r.read_bytes())),
            (PbField::Int32(name), 0) => (name, Value::Int(r.read_varint() as i32 as i64)),
            (PbField::Int64(name), 0) => (name, Value::Int(r.read_varint() as i64)),
            (PbField::Bool(name), 0) => (name, Value::Bool(r.read_varint() != 0)),
            _ => {
                r.skip(wire);
                continue;
            }
        };
        m.insert(name.to_string(), value);
    }
    Value::Map(m)
}

fn pb_decode_private_orders(b: &[u8]) -> Value {
    use PbField::*;
    pb_decode_fields(b, &[
        Str("id"), Str("clientId"), Str("price"), Str("quantity"), Str("amount"), Str("avgPrice"),
        Int32("orderType"), Int32("tradeType"), Bool("isMaker"), Str("remainAmount"),
        Str("remainQuantity"), Str("lastDealQuantity"), Str("cumulativeQuantity"), Str("cumulativeAmount"),
        Int32("status"), Int64("createTime"), Str("market"), Int32("triggerType"), Str("triggerPrice"),
        Int32("state"), Str("ocoId"), Str("routeFactor"), Str("symbolId"), Str("marketId"),
        Str("marketCurrencyId"), Str("currencyId"),
    ])
}

fn pb_decode_private_deals(b: &[u8]) -> Value {
    use PbField::*;
    pb_decode_fields(b, &[
        Str("price"), Str("quantity"), Str("amount"), Int32("tradeType"), Bool("isMaker"),
        Bool("isSelfTrade"), Str("tradeId"), Str("clientOrderId"), Str("orderId"), Str("feeAmount"),
        Str("feeCurrency"), Int64("time"),
    ])
}

fn pb_decode_private_account(b: &[u8]) -> Value {
    use PbField::*;
    pb_decode_fields(b, &[
        Str("vcoinName"), Str("coinId"), Str("balanceAmount"), Str("balanceAmountChange"),
        Str("frozenAmount"), Str("frozenAmountChange"), Str("type"), Int64("time"),
    ])
}

fn pb_decode_mini_ticker(b: &[u8]) -> Value {
    use PbField::Str;
    pb_decode_fields(b, &[
        Str("symbol"), Str("price"), Str("rate"), Str("zonedRate"), Str("high"), Str("low"),
        Str("volume"), Str("quantity"), Str("lastCloseRate"), Str("lastCloseZonedRate"),
        Str("lastCloseHigh"), Str("lastCloseLow"),
    ])
}

fn pb_decode_book_ticker(b: &[u8]) -> Value {
    use PbField::Str;
    pb_decode_fields(b, &[Str("bidPrice"), Str("bidQuantity"), Str("askPrice"), Str("askQuantity")])
}

fn pb_decode_spot_kline(b: &[u8]) -> Value {
    use PbField::*;
    pb_decode_fields(b, &[
        Str("interval"), Int64("windowStart"), Str("openingPrice"), Str("closingPrice"),
        Str("highestPrice"), Str("lowestPrice"), Str("volume"), Str("amount"), Int64("windowEnd"),
    ])
}

fn pb_decode_depth_item(b: &[u8]) -> Value {
    use PbField::Str;
    pb_decode_fields(b, &[Str("price"), Str("quantity")])
}

fn pb_decode_depths(b: &[u8], aggregated: bool) -> Value {
    let mut r = PbReader::new(b);
    let mut asks: Vec<Value> = Vec::new();
    let mut bids: Vec<Value> = Vec::new();
    let mut m: HashMap<String, Value> = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => asks.push(pb_decode_depth_item(r.read_bytes())),
            (2, 2) => bids.push(pb_decode_depth_item(r.read_bytes())),
            (3, 2) => { m.insert("eventType".to_string(), pb_string(r.read_bytes())); }
            (4, 2) if aggregated => { m.insert("fromVersion".to_string(), pb_string(r.read_bytes())); }
            (5, 2) if aggregated => { m.insert("toVersion".to_string(), pb_string(r.read_bytes())); }
            (4, 2) => { m.insert("version".to_string(), pb_string(r.read_bytes())); }
            (_, wire) => r.skip(wire),
        }
    }
    m.insert("asks".to_string(), Value::from(asks));
    m.insert("bids".to_string(), Value::from(bids));
    Value::Map(m)
}

fn pb_decode_list(b: &[u8], key: &str, has_event_type: bool, decode_item: fn(&[u8]) -> Value) -> Value {
    let mut r = PbReader::new(b);
    let mut items = Vec::new();
    let mut m = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => items.push(decode_item(r.read_bytes())),
            (2, 2) if has_event_type => { m.insert("eventType".to_string(), pb_string(r.read_bytes())); }
            (_, wire) => r.skip(wire),
        }
    }
    m.insert(key.to_string(), Value::from(items));
    Value::Map(m)
}

fn pb_decode_deals(b: &[u8]) -> Value {
    use PbField::*;
    pb_decode_list(b, "deals", true, |item| {
        pb_decode_fields(item, &[Str("price"), Str("quantity"), Int32("tradeType"), Int64("time")])
    })
}

fn decode_mexc_proto(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut m = HashMap::new();
    while !r.eof() {
        let (name, value) = match r.read_tag() {
            (1, 2) => ("channel", pb_string(r.read_bytes())),
            (3, 2) => ("symbol", pb_string(r.read_bytes())),
            (4, 2) => ("symbolId", pb_string(r.read_bytes())),
            (5, 0) => ("createTime", Value::Int(r.read_varint() as i64)),
            (6, 0) => ("sendTime", Value::Int(r.read_varint() as i64)),
            (301, 2) => ("publicDeals", pb_decode_deals(r.read_bytes())),
            (302, 2) => ("publicIncreaseDepths", pb_decode_depths(r.read_bytes(), false)),
            (303, 2) => ("publicLimitDepths", pb_decode_depths(r.read_bytes(), false)),
            (304, 2) => ("privateOrders", pb_decode_private_orders(r.read_bytes())),
            (305, 2) => ("publicBookTicker", pb_decode_book_ticker(r.read_bytes())),
            (306, 2) => ("privateDeals", pb_decode_private_deals(r.read_bytes())),
            (307, 2) => ("privateAccount", pb_decode_private_account(r.read_bytes())),
            (308, 2) => ("publicSpotKline", pb_decode_spot_kline(r.read_bytes())),
            (309, 2) => ("publicMiniTicker", pb_decode_mini_ticker(r.read_bytes())),
            (310, 2) => ("publicMiniTickers", pb_decode_list(r.read_bytes(), "items", false, pb_decode_mini_ticker)),
            (311, 2) => ("publicBookTickerBatch", pb_decode_list(r.read_bytes(), "items", false, pb_decode_book_ticker)),
            (312, 2) => ("publicIncreaseDepthsBatch", pb_decode_list(r.read_bytes(), "items", true, |item| pb_decode_depths(item, false))),
            (313, 2) => ("publicAggreDepths", pb_decode_depths(r.read_bytes(), true)),
            (314, 2) => ("publicAggreDeals", pb_decode_deals(r.read_bytes())),
            (315, 2) => ("publicAggreBookTicker", pb_decode_book_ticker(r.read_bytes())),
            (_, wire) => {
                r.skip(wire);
                continue;
            }
        };
        m.insert(name.to_string(), value);
    }
    Value::Map(m)
}

#[cfg(test)]
mod mexc_proto_tests {
    use super::{decode_mexc_proto, Value};
    use serde_json::json;

    #[test]
    fn decode_mexc_proto_private_and_batch_streams() {
        // Independent PushDataV3ApiWrapper frames encoded by the JS protobuf binding.
        let cases: &[(&[u8], serde_json::Value)] = &[
            (&[130, 19, 29, 10, 1, 65, 56, 2, 72, 1, 120, 3, 128, 1, 128, 208, 149, 255, 188, 49, 154, 1, 3, 49, 46, 53, 210, 1, 3, 66, 84, 67],
             json!({"privateOrders": {"id": "A", "orderType": 2, "isMaker": true, "status": 3,
                     "createTime": 1700000000000_i64, "triggerPrice": "1.5", "currencyId": "BTC"}})),
            (&[146, 19, 18, 18, 3, 49, 46, 48, 32, 2, 40, 0, 48, 1, 90, 2, 77, 88, 96, 150, 1],
             json!({"privateDeals": {"quantity": "1.0", "tradeType": 2, "isMaker": false,
                     "isSelfTrade": true, "feeCurrency": "MX", "time": 150}})),
            (&[154, 19, 11, 10, 3, 66, 84, 67, 26, 1, 50, 64, 150, 1],
             json!({"privateAccount": {"vcoinName": "BTC", "balanceAmount": "2", "time": 150}})),
            (&[170, 19, 9, 10, 1, 65, 18, 1, 51, 98, 1, 49],
             json!({"publicMiniTicker": {"symbol": "A", "price": "3", "lastCloseLow": "1"}})),
            (&[178, 19, 10, 10, 3, 10, 1, 65, 10, 3, 10, 1, 66],
             json!({"publicMiniTickers": {"items": [{"symbol": "A"}, {"symbol": "B"}]}})),
            (&[186, 19, 8, 10, 6, 10, 1, 50, 26, 1, 51],
             json!({"publicBookTickerBatch": {"items": [{"bidPrice": "2", "askPrice": "3"}]}})),
            (&[194, 19, 16, 10, 11, 10, 6, 10, 1, 51, 18, 1, 50, 34, 1, 53, 18, 1, 68],
             json!({"publicIncreaseDepthsBatch": {"items": [{"asks": [{"price": "3", "quantity": "2"}],
                     "bids": [], "version": "5"}], "eventType": "D"}})),
            (&[202, 19, 6, 34, 1, 54, 42, 1, 55],
             json!({"publicAggreDepths": {"asks": [], "bids": [], "fromVersion": "6", "toVersion": "7"}})),
        ];
        for (frame, expected) in cases {
            assert_eq!(decode_mexc_proto(frame), Value::from(expected));
        }
    }
}

/// Mirrors TS `hasUnsafeInteger`: true when a number in the document is beyond
/// `Number.MAX_SAFE_INTEGER` (2^53 - 1) in magnitude.
fn has_unsafe_integer(v: &serde_json::Value) -> bool {
    const MAX_SAFE: f64 = 9_007_199_254_740_991.0;
    match v {
        serde_json::Value::Number(n) => {
            if let Some(i) = n.as_i64() {
                i.unsigned_abs() > MAX_SAFE as u64
            } else if n.is_u64() {
                true
            } else {
                n.as_f64().map(|f| f.abs() > MAX_SAFE).unwrap_or(false)
            }
        }
        serde_json::Value::Array(a) => a.iter().any(has_unsafe_integer),
        serde_json::Value::Object(m) => m.values().any(has_unsafe_integer),
        _ => false,
    }
}

/// Wrap JSON object number values in quotes before parsing so big integer ids
/// and high-precision decimals survive as strings (matches TS `onJsonResponse`).
fn quote_json_numbers(s: &str) -> String {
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

#[cfg(test)]
mod random_tests {
    use super::*;

    #[test]
    fn random_bytes_is_lowercase_hex_of_requested_length() {
        let ex = Exchange::new(None);
        let a = ex.random_bytes(Value::Int(32));
        let b = ex.random_bytes(Value::Int(32));
        assert_eq!(a.len(), 64);
        assert!(a.bytes().all(|c| matches!(c, b'0'..=b'9' | b'a'..=b'f')), "{a}");
        assert_ne!(a, b, "two calls differ");
        assert_eq!(ex.random_bytes(Value::Int(0)), "");
    }

    #[test]
    fn rand_number_has_requested_digit_count() {
        let ex = Exchange::new(None);
        let mut seen = std::collections::HashSet::new();
        for _ in 0..20 {
            let v = ex.rand_number(Value::Int(12));
            assert!((0..1_000_000_000_000).contains(&v), "{v}");
            seen.insert(v);
        }
        assert!(seen.len() > 1, "two calls differ");
        assert_eq!(ex.rand_number(Value::Int(0)), 0);
    }

    #[test]
    fn parse_json_value_quotes_object_numbers_and_keeps_array_numbers() {
        let ex = Exchange::new(None);
        let parsed = ex.parse_json_value(Value::from(r#"{"orderId":12345678901234567890,"price":0.00010,"arr":[1,2]}"#));
        assert_eq!(parsed.at("orderId").as_str(), Some("12345678901234567890"));
        assert_eq!(parsed.at("price").as_str(), Some("0.00010"));
        assert_eq!(parsed.at("arr").as_array().map(|a| a.len()), Some(2));
        assert_eq!(parsed.at("arr").as_array().and_then(|a| a.first()).and_then(Value::as_i64), Some(1));
    }

    #[test]
    fn parse_json_value_keeps_safe_numbers_and_escaped_json_strings() {
        let ex = Exchange::new(None);
        let parsed = ex.parse_json_value(Value::from(r#"{"orderId":1656146426,"ClosingPrices":"{\"Daily\":61651.27}"}"#));
        assert_eq!(parsed.at("orderId").as_i64(), Some(1656146426));
        assert_eq!(parsed.at("ClosingPrices").as_str(), Some(r#"{"Daily":61651.27}"#));
    }
}
