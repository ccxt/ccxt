// Native Rust – hand-written Value type.
//
// The ast-transpiler emits `Value::Map(...)`, `Value::Str(...)`, etc.
// This module defines those variants so generated code compiles without
// requiring serde_json macros in every file.
//
// At the HTTP boundary (exchange.rs) we convert between Value and
// serde_json::Value for serialisation / deserialisation.

// Value::Map uses `IndexMap` (re-exported here as `HashMap` so the rest
// of the codebase — including transpiler-emitted `std::collections::
// HashMap::new()` calls swapped to `indexmap::IndexMap::new()` by a
// post-pass — keeps building literals via the same API). Insertion
// order matters for JSON / URL-encoded payloads: exchanges like bingx /
// digifinex / mexc reject (and the static request fixtures assert)
// specific key orders such as `{symbol,type,side,quantity,price}`.
pub use indexmap::IndexMap as HashMap;
use std::borrow::Cow;
use std::sync::Arc;
#[cfg(feature = "engine")]
use crate::exchange_generated::ExchangeBase;

/// A dynamic value type that mirrors the CCXT JavaScript Value semantics.
///
/// `Dict`/`Arr` hold their containers behind an `Arc` so that `clone()` is
/// an O(1) refcount bump instead of a deep copy — the transpiled parsers
/// and the static-test assertions clone Values pervasively (every
/// `safeString`/`safeNumber`, every recursion level), which dominated
/// runtime. Mutation goes through `Arc::make_mut` (copy-on-write): it
/// only deep-copies when the container is actually shared.
///
/// NOTE: the variants are named `Dict`/`Arr`, but construction uses the
/// associated functions `Value::Map(..)` / `Value::Array(..)` (which wrap
/// the `Arc`) or `Value::from(vec![..])`.
/// Pattern matches use `Value::Dict(..)` / `Value::Arr(..)`.
/// `Str` holds a `Cow<'static, str>`: transpiler-emitted string literals
/// borrow their `&'static str` (`Value::Str("lit".into())`, zero allocation)
/// while runtime-built strings stay owned. `clone()` on a borrowed literal
/// is a pointer copy.
#[derive(Debug, Clone)]
pub enum Value {
    Null,
    Bool(bool),
    Int(i64),
    Float(f64),
    Str(Cow<'static, str>),
    Dict(Arc<HashMap<String, Value>>),
    Arr(Arc<Vec<Value>>),
}

/// Strict JS `===` on `Value`: `Int` and `Float` are the same JS `number` type.
impl PartialEq for Value {
    fn eq(&self, other: &Self) -> bool {
        match (self, other) {
            (Value::Null, Value::Null) => true,
            (Value::Bool(a), Value::Bool(b)) => a == b,
            (Value::Int(a), Value::Int(b)) => a == b,
            (Value::Float(a), Value::Float(b)) => a == b,
            (Value::Int(a), Value::Float(b)) | (Value::Float(b), Value::Int(a)) => (*a as f64) == *b,
            (Value::Str(a), Value::Str(b)) => a == b,
            (Value::Dict(a), Value::Dict(b)) => a == b,
            (Value::Arr(a), Value::Arr(b)) => a == b,
            _ => false,
        }
    }
}

impl Default for Value {
    fn default() -> Self {
        Value::Null
    }
}

impl Value {

    /// Construction shim — the transpiler emits `Value::Map({..IndexMap..})`
    /// in ~18k places; this wraps the map in the `Arc` the `Dict` variant
    /// now holds. (An associated fn, not a variant — patterns use `Dict`.)
    #[allow(non_snake_case)]
    pub fn Map(m: HashMap<String, Value>) -> Value {
        Value::Dict(Arc::new(m))
    }

    /// Construction shim for `Value::Array(vec)` call sites.
    #[allow(non_snake_case)]
    pub fn Array(a: Vec<Value>) -> Value {
        Value::Arr(Arc::new(a))
    }

    // ── type checks ───────────────────────────────────────────────────────────

    // ── accessors ─────────────────────────────────────────────────────────────

    pub fn as_str(&self)   -> Option<&str>  { if let Value::Str(s) = self { Some(s.as_ref()) } else { None } }
    pub fn as_i64(&self)   -> Option<i64>   { if let Value::Int(n) = self { Some(*n) } else { None } }
    /// A string slot read from a JSON string or number: TS hands a numeric id on unchanged, so its decimal text is the
    /// string the typed `&str` parameter expects (binance prediction `fetchEvent (12345678)`). Other kinds read as absent.
    pub fn as_text(&self) -> Option<Cow<'_, str>> {
        match self {
            Value::Str(s) => Some(Cow::Borrowed(s.as_ref())),
            Value::Int(n) => Some(Cow::Owned(n.to_string())),
            Value::Float(f) if f.is_finite() && f.fract() == 0.0 && f.abs() < 1e15 => Some(Cow::Owned((*f as i64).to_string())),
            Value::Float(f) if f.is_finite() => Some(Cow::Owned(f.to_string())),
            _ => None,
        }
    }
    pub fn as_f64(&self)   -> Option<f64> {
        match self {
            Value::Float(f) => Some(*f),
            Value::Int(n)   => Some(*n as f64),
            _               => None,
        }
    }
    pub fn as_bool(&self)  -> Option<bool>  { if let Value::Bool(b) = self { Some(*b) } else { None } }
    pub fn as_map(&self)   -> Option<&HashMap<String, Value>> {
        if let Value::Dict(m) = self { Some(&**m) } else { None }
    }
    pub fn as_dict(&self) -> Option<&Dict> {
        if let Value::Dict(m) = self { Some(m) } else { None }
    }
    /// The value under `key` of a dict, borrowed; `NULL` for a missing key or a non-dict.
    pub fn at(&self, key: &str) -> &Value {
        self.as_map().and_then(|m| m.get(key)).unwrap_or(&NULL)
    }
    /// The element at `idx` of an array, borrowed; `NULL` for negative, out-of-bounds, or a non-array.
    pub fn at_idx(&self, idx: i64) -> &Value {
        usize::try_from(idx).ok().and_then(|i| self.as_array()?.get(i)).unwrap_or(&NULL)
    }
    pub fn as_array(&self) -> Option<&Vec<Value>> {
        if let Value::Arr(a) = self { Some(&**a) } else { None }
    }
    pub fn as_list(&self) -> Option<&List> {
        if let Value::Arr(a) = self { Some(a) } else { None }
    }
    /// `None` for `Null`, else display text of each array element (empty for a non-array).
    pub fn to_opt_str_vec(&self) -> Option<Vec<String>> {
        match self {
            Value::Null => None,
            Value::Arr(a) => Some(a.iter().map(Value::to_string).collect()),
            _ => Some(Vec::new()),
        }
    }

    /// Length of array, map, or string; 0 for everything else.
    /// String length counts Unicode chars (matches TS `String#length`
    /// closely enough for ASCII-only API addresses/identifiers).
    pub fn len(&self) -> usize {
        match self {
            Value::Arr(a)   => a.len(),
            // Cache handles (a book's `cache`, ArrayCache markers) and order-book
            // side markers carry their elements in the shared WS store.
            Value::Dict(m)  => book_cache_len_of(m)
                .or_else(|| cache_len_of_marker(m))
                .or_else(|| if m.contains_key("__sideKind") { Some(side_entries_len(m)) } else { None })
                .unwrap_or(m.len()),
            Value::Str(s)   => s.chars().count(),
            _               => 0,
        }
    }

    pub fn is_empty(&self) -> bool { self.len() == 0 }

    // ── duck-typed method stubs that transpiled code calls on a Value ────
}

impl std::fmt::Display for Value {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Value::Null        => write!(f, "null"),
            Value::Bool(b)     => write!(f, "{b}"),
            Value::Int(n)      => write!(f, "{n}"),
            Value::Float(fl)   => write!(f, "{fl}"),
            Value::Str(s)      => write!(f, "{s}"),
            Value::Arr(a)      => write!(f, "[{} items]", a.len()),
            Value::Dict(m)     => write!(f, "{{{}  keys}}", m.len()),
        }
    }
}

// ── From / Into conversions ───────────────────────────────────────────────────


/// A scalar argument of `number_to_string` / `parse_number` / a `safe_string_opt` key, lent as is: a `Value`
/// or a typed local (`Option<String>`, `&str`, `f64`, ...). `None` reads as the `Value::Null` it would box to.
pub enum ScalarRef<'a> { Null, Num(Value), Str(&'a str), Other(&'a Value) }
pub trait ScalarArg { fn scalar(&self) -> ScalarRef<'_>; }
impl ScalarArg for Value {
    fn scalar(&self) -> ScalarRef<'_> {
        match self { Value::Null => ScalarRef::Null, Value::Int(n) => ScalarRef::Num(Value::Int(*n)), Value::Float(f) => ScalarRef::Num(Value::Float(*f)), Value::Str(s) => ScalarRef::Str(&**s), v => ScalarRef::Other(v) }
    }
}
impl ScalarArg for str { fn scalar(&self) -> ScalarRef<'_> { ScalarRef::Str(self) } }
impl ScalarArg for String { fn scalar(&self) -> ScalarRef<'_> { ScalarRef::Str(self.as_str()) } }
impl ScalarArg for f64 { fn scalar(&self) -> ScalarRef<'_> { ScalarRef::Num(Value::Float(*self)) } }
impl ScalarArg for i64 { fn scalar(&self) -> ScalarRef<'_> { ScalarRef::Num(Value::Int(*self)) } }
impl<T: ScalarArg + ?Sized> ScalarArg for Option<&T> { fn scalar(&self) -> ScalarRef<'_> { self.map_or(ScalarRef::Null, |v| v.scalar()) } }
impl ScalarArg for Option<String> { fn scalar(&self) -> ScalarRef<'_> { self.as_deref().map_or(ScalarRef::Null, ScalarRef::Str) } }
impl ScalarArg for Option<f64> { fn scalar(&self) -> ScalarRef<'_> { self.map_or(ScalarRef::Null, |f| ScalarRef::Num(Value::Float(f))) } }
impl ScalarArg for Option<i64> { fn scalar(&self) -> ScalarRef<'_> { self.map_or(ScalarRef::Null, |n| ScalarRef::Num(Value::Int(n))) } }
impl<T: ScalarArg + ?Sized> ScalarArg for &T { fn scalar(&self) -> ScalarRef<'_> { (**self).scalar() } }
impl From<ScalarRef<'_>> for Value {
    fn from(r: ScalarRef<'_>) -> Self { match r { ScalarRef::Null => Value::Null, ScalarRef::Num(v) => v, ScalarRef::Str(s) => Value::from(s), ScalarRef::Other(v) => v.clone() } }
}


impl From<&str>    for Value { fn from(s: &str)   -> Self { Value::Str(Cow::Owned(s.to_owned())) } }
impl From<String>  for Value { fn from(s: String) -> Self { Value::Str(Cow::Owned(s)) } }
impl From<i64>     for Value { fn from(n: i64)    -> Self { Value::Int(n) } }
impl From<f64>     for Value { fn from(f: f64)    -> Self { Value::Float(f) } }
impl From<bool>    for Value { fn from(b: bool)   -> Self { Value::Bool(b) } }
impl From<Option<i64>> for Value { fn from(n: Option<i64>) -> Self { n.map_or(Value::Null, Value::Int) } }
impl From<Option<f64>> for Value { fn from(n: Option<f64>) -> Self { n.map_or(Value::Null, Value::Float) } }
impl From<Option<bool>> for Value { fn from(b: Option<bool>) -> Self { b.map_or(Value::Null, Value::Bool) } }
impl From<Option<&str>> for Value { fn from(s: Option<&str>) -> Self { s.map_or(Value::Null, Value::from) } }
impl From<Option<String>> for Value { fn from(s: Option<String>) -> Self { s.map_or(Value::Null, Value::from) } }
impl From<&Option<String>> for Value { fn from(s: &Option<String>) -> Self { s.as_deref().map_or(Value::Null, Value::from) } }
impl From<Option<Vec<String>>> for Value {
    fn from(l: Option<Vec<String>>) -> Self { l.map_or(Value::Null, |l| Value::from(l.into_iter().map(Value::from).collect::<Vec<Value>>())) }
}
impl From<Option<Vec<Vec<String>>>> for Value {
    fn from(l: Option<Vec<Vec<String>>>) -> Self { l.map_or(Value::Null, |l| Value::from(l.into_iter().map(|r| Value::from(Some(r))).collect::<Vec<Value>>())) }
}
/// `From<ExchangeError>` makes `error.clone()` flow into `&[Value]`
/// slices without an explicit conversion — surfaces the typed error
/// as a `[Kind] message`-shaped string Value, matching how
/// `CaughtError::to_exchange_error` round-trips it back into a typed
/// `ExchangeError` for the caller.
impl From<crate::ExchangeError> for Value {
    fn from(e: crate::ExchangeError) -> Self {
        Value::Str(format!("[{}] {}", e.kind, e.message).into())
    }
}
impl From<HashMap<String, Value>> for Value {
    fn from(m: HashMap<String, Value>) -> Self { Value::Map(m) }
}
impl From<HashMap<String, HashMap<String, Value>>> for Value {
    fn from(m: HashMap<String, HashMap<String, Value>>) -> Self {
        let mut out = HashMap::with_capacity(m.len());
        for (k, v) in m {
            out.insert(k, Value::Map(v));
        }
        Value::Map(out)
    }
}
impl From<Vec<Value>> for Value {
    fn from(a: Vec<Value>) -> Self { Value::Arr(Arc::new(a)) }
}
impl From<serde_json::Value> for Value {
    fn from(v: serde_json::Value) -> Self {
        match v {
            serde_json::Value::Null      => Value::Null,
            serde_json::Value::Bool(b)   => Value::Bool(b),
            serde_json::Value::Number(n) => {
                if let Some(i) = n.as_i64() {
                    Value::Int(i)
                } else if n.is_u64() {
                    // Preserve >i64::MAX integer ids as exact strings.
                    Value::Str(n.to_string().into())
                } else if let Some(f) = n.as_f64() {
                    Value::Float(f)
                } else {
                    Value::Null
                }
            }
            serde_json::Value::String(s) => Value::Str(s.into()),
            serde_json::Value::Array(a)  => Value::Array(a.into_iter().map(Value::from).collect()),
            serde_json::Value::Object(m) => Value::Map(
                m.into_iter().map(|(k, v)| (k, Value::from(v))).collect()
            ),
        }
    }
}
impl From<&serde_json::Value> for Value {
    fn from(v: &serde_json::Value) -> Self {
        match v {
            serde_json::Value::Null      => Value::Null,
            serde_json::Value::Bool(b)   => Value::Bool(*b),
            serde_json::Value::Number(n) => {
                if let Some(i) = n.as_i64() {
                    Value::Int(i)
                } else if n.is_u64() {
                    Value::Str(n.to_string().into())
                } else if let Some(f) = n.as_f64() {
                    Value::Float(f)
                } else {
                    Value::Null
                }
            }
            serde_json::Value::String(s) => Value::Str(s.clone().into()),
            serde_json::Value::Array(a)  => Value::Array(a.iter().map(Value::from).collect()),
            serde_json::Value::Object(m) => Value::Map(
                m.iter().map(|(k, v)| (k.clone(), Value::from(v))).collect()
            ),
        }
    }
}
impl From<&Value> for serde_json::Value {
    fn from(v: &Value) -> serde_json::Value {
        match v {
            Value::Null        => serde_json::Value::Null,
            Value::Bool(b)     => serde_json::Value::Bool(*b),
            Value::Int(n)      => serde_json::json!(*n),
            Value::Float(f)    => serde_json::json!(*f),
            Value::Str(s)      => serde_json::Value::String(s.to_string()),
            Value::Arr(a)      => serde_json::Value::Array(a.iter().map(serde_json::Value::from).collect()),
            Value::Dict(m)     => {
                if m.contains_key("__side_id") || m.contains_key("__sideKind") {
                    let entries = side_entries_view(m);
                    return serde_json::Value::Array(entries.iter().map(serde_json::Value::from).collect());
                }
                let is_book = m.contains_key("__book_id") || m.contains_key("__bookKind");
                let mut obj = serde_json::Map::new();
                for (k, val) in m.iter() {
                    if is_book && matches!(k.as_str(), "__bookKind" | "__book_id" | "_depth") {
                        continue;
                    }
                    obj.insert(k.clone(), serde_json::Value::from(val));
                }
                if let Some(Value::Int(id)) = m.get("__book_id") {
                    for (k, val) in book_meta_snapshot(*id) { obj.insert(k, serde_json::Value::from(&val)); }
                }
                if m.contains_key("__cacheKind") {
                    let data = cache_data_snapshot(m);
                    obj.insert("_data".to_string(),
                        serde_json::Value::Array(data.iter().map(serde_json::Value::from).collect()));
                }
                serde_json::Value::Object(obj)
            }
        }
    }
}
impl From<Value> for serde_json::Value {
    fn from(v: Value) -> serde_json::Value { serde_json::Value::from(&v) }
}

/// Clear a typed cache marker's rolling buffer and bookkeeping.
pub(crate) fn cache_clear(v: &mut Value) {
    match v {
        Value::Arr(a) => Arc::make_mut(a).clear(),
        Value::Dict(m) if m.contains_key("__cacheKind") => {
            if let Some(id) = cache_id_of_m(m) {
                with_cache_cell(id, |c| {
                    if let Some(Value::Arr(data)) = c.get_mut("_data") { Arc::make_mut(data).clear(); }
                    cache_reset_bookkeeping(c);
                });
            } else {
                let m = Arc::make_mut(m);
                if let Some(Value::Arr(data)) = m.get_mut("_data") {
                    Arc::make_mut(data).clear();
                }
                cache_reset_bookkeeping(m);
            }
        }
        _ => {}
    }
}

/// Snapshot a typed cache marker's bucket hashmap.
pub(crate) fn cache_hashmap(v: &Value) -> Dict {
    let raw = if let Value::Dict(d) = v {
        if let Some(id) = cache_id_of(v) {
            with_cache_cell(id, |m| m.get("hashmap").cloned().unwrap_or(Value::Null))
        } else if let Some(h) = d.get("hashmap") {
            h.clone()
        } else {
            Value::Null
        }
    } else {
        Value::Null
    };
    if let Value::Dict(m) = raw { m } else { Default::default() }
}

// ── Helper free-functions (generated code calls these) ────────────────────────

/// Optional live-snapshot accessor. Installed by `ccxt_tests::live_dispatch`
/// so reads of the heavy fields (`markets`, `markets_by_id`, `symbols`, …)
/// on the test-runner's snapshot don't deep-clone the entire ~4k-entry
/// markets Map on every helper invocation. When `get_value` sees a Map
/// carrying `__live_id`, it consults this callback to resolve the key
/// directly from the cached real `<Id>Core`. Production / non-test code
/// leaves the callback unset and falls through to the normal map lookup.
type LiveLookupFn = fn(id: &str, key: &str) -> Option<Value>;
// Write-once registry: the test harness installs it from `main` before any
// worker thread runs and nothing replaces it. One-shot cell, so every read is a
// plain fn-pointer load with no lock and no atomic at the use site.
static LIVE_LOOKUP: std::sync::OnceLock<LiveLookupFn> = std::sync::OnceLock::new();

pub fn set_live_lookup(f: LiveLookupFn) {
    let _ = LIVE_LOOKUP.set(f);
}

fn live_lookup_get() -> Option<LiveLookupFn> {
    LIVE_LOOKUP.get().copied()
}

/// Keys the live-test harness drops from a `__live_id` snapshot so their reads
/// resolve through `LIVE_LOOKUP` off the Core. `get_value` consults the lookup
/// only for a missing or null snapshot key, so a field the Core holds as a typed
/// container (`symbols` is a `List`, empty rather than null before `loadMarkets`)
/// must not be copied into the snapshot, or the empty copy shadows the live value.
pub const LIVE_SNAPSHOT_STRIPPED_KEYS: &[&str] = &[
    "api", "urls", "fees", "timeframes", "exceptions",
    "features", "precision", "limits", "has", "symbols",
];

/// The shared map a dict-typed local holds; a non-dict value reads like an empty map.
pub type Dict = Arc<HashMap<String, Value>>;
/// The shared list a list-typed local holds; a non-list value reads like an empty list.
pub type List = Arc<Vec<Value>>;
/// A list read as rows of maps, converted once: a non-map element is the empty map in its slot (what `safe_dict_t` answers).
pub fn dict_rows(list: List) -> Vec<Dict> {
    list.iter().map(|v| if let Value::Dict(m) = v { Arc::clone(m) } else { Dict::default() }).collect()
}
/// Declared shape of an implicit-endpoint body (`Dict` or `List`).
pub trait EndpointBody: Sized + Send { fn from_body(v: Value) -> Option<Self>; }
impl EndpointBody for Dict { fn from_body(v: Value) -> Option<Self> { if let Value::Dict(m) = v { Some(m) } else { None } } }
impl EndpointBody for List { fn from_body(v: Value) -> Option<Self> { if let Value::Arr(a) = v { Some(a) } else { None } } }

/// A byte buffer (TS `Uint8Array`): the port's existing binary form, a list of `Value::Int` bytes,
/// behind a typed handle. Boxing it (`Value::from`) moves or shares the same list; nothing is copied.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Bytes(pub List);

impl Bytes {
    pub(crate) fn of(bytes: &[u8]) -> Bytes { Bytes(Arc::new(bytes.iter().map(|b| Value::Int(*b as i64)).collect())) }
}
impl From<Bytes> for Value { fn from(b: Bytes) -> Self { Value::Arr(b.0) } }
impl From<&Bytes> for Value { fn from(b: &Bytes) -> Self { Value::Arr(Arc::clone(&b.0)) } }
impl From<Option<Bytes>> for Value { fn from(b: Option<Bytes>) -> Self { b.map_or(Value::Null, Value::from) } }
impl From<&Option<Bytes>> for Value { fn from(b: &Option<Bytes>) -> Self { b.as_ref().map_or(Value::Null, Value::from) } }

/// The rows argument of the base `filter_by_*` helpers: any `Value` by value, or a shared list / ws cache
/// handle by reference (an Arc bump of the same list or marker, read by `to_array` as before).
/// `absent` is the `=== undefined` test of the argument (a `Null` value, a missing list or cache).
pub trait Rows: Clone {
    fn rows(self) -> Value;
    fn absent(&self) -> bool;
}
impl Rows for Value {
    fn rows(self) -> Value { self }
    fn absent(&self) -> bool { matches!(self, Value::Null) }
}
impl Rows for &Value {
    fn rows(self) -> Value { self.clone() }
    fn absent(&self) -> bool { matches!(self, Value::Null) }
}
impl Rows for List {
    fn rows(self) -> Value { Value::Arr(self) }
    fn absent(&self) -> bool { false }
}
impl Rows for &List {
    fn rows(self) -> Value { Value::from(self) }
    fn absent(&self) -> bool { false }
}
impl Rows for Vec<Value> {
    fn rows(self) -> Value { Value::Array(self) }
    fn absent(&self) -> bool { false }
}
impl Rows for &Vec<Value> {
    fn rows(self) -> Value { Value::Array(self.clone()) }
    fn absent(&self) -> bool { false }
}
impl Rows for Dict {
    fn rows(self) -> Value { Value::Dict(self) }
    fn absent(&self) -> bool { false }
}
impl Rows for &Dict {
    fn rows(self) -> Value { Value::from(self) }
    fn absent(&self) -> bool { false }
}
impl Rows for &HashMap<String, Value> {
    fn rows(self) -> Value { Value::Map(self.clone()) }
    fn absent(&self) -> bool { false }
}
impl Rows for Option<Dict> {
    fn rows(self) -> Value { self.map_or(Value::Null, Value::Dict) }
    fn absent(&self) -> bool { self.is_none() }
}
impl Rows for &Option<Dict> {
    fn rows(self) -> Value { Value::from(self) }
    fn absent(&self) -> bool { self.is_none() }
}
impl Rows for Option<&Dict> {
    fn rows(self) -> Value { Value::from(self) }
    fn absent(&self) -> bool { self.is_none() }
}
impl Rows for &Option<&Dict> {
    fn rows(self) -> Value { Value::from(*self) }
    fn absent(&self) -> bool { self.is_none() }
}
impl Rows for Option<List> {
    fn rows(self) -> Value { self.map_or(Value::Null, Value::Arr) }
    fn absent(&self) -> bool { self.is_none() }
}
impl Rows for &Option<List> {
    fn rows(self) -> Value { Value::from(self) }
    fn absent(&self) -> bool { self.is_none() }
}
impl Rows for Option<&List> {
    fn rows(self) -> Value { Value::from(self) }
    fn absent(&self) -> bool { self.is_none() }
}
impl Rows for &Option<&List> {
    fn rows(self) -> Value { Value::from(*self) }
    fn absent(&self) -> bool { self.is_none() }
}

/// A container the `safe_*` readers accept: a `Value` by value, a map or list by reference.
/// `key_read` takes a literal key, `read` any key (a string key on a list reads nothing, as `get_value` does).
pub trait KeyRead: Clone {
    fn key_read(&self, key: &str) -> Value;
    fn read(&self, key: &Value) -> Value;
}
impl KeyRead for Value {
    fn key_read(&self, key: &str) -> Value {
        if let Value::Dict(m) = self { <&HashMap<String, Value> as KeyRead>::key_read(&m.as_ref(), key) } else { Value::Null }
    }
    fn read(&self, key: &Value) -> Value { get_value_boxed(self, key) }
}
/// A lent reader container reads what it borrows: `&obj` on an `impl KeyRead` parameter needs no copy.
impl<T: KeyRead> KeyRead for &T {
    fn key_read(&self, key: &str) -> Value { (**self).key_read(key) }
    fn read(&self, key: &Value) -> Value { (**self).read(key) }
}
impl KeyRead for &Dict {
    fn key_read(&self, key: &str) -> Value { <&HashMap<String, Value> as KeyRead>::key_read(&(*self).as_ref(), key) }
    fn read(&self, key: &Value) -> Value { <&HashMap<String, Value> as KeyRead>::read(&(*self).as_ref(), key) }
}
impl KeyRead for &HashMap<String, Value> {
    fn key_read(&self, key: &str) -> Value {
        let m: &HashMap<String, Value> = self;
        // A shared order book keeps its scalar meta (nonce/timestamp/…) in the
        // book store; route those through it so the safe_* helpers see the shared value.
        if is_book_meta_key(key) {
            if let Some(id) = book_id_of(m) { return book_meta_get(id, key); }
        }
        if key == "cache" {
            if let Some(id) = book_id_of(m) { return book_cache_handle(id); }
        }
        if key == "hashmap" && m.contains_key("__cacheKind") {
            if let Some(id) = cache_id_of_m(m) {
                return with_cache_cell(id, |c| c.get("hashmap").cloned().unwrap_or(Value::Null));
            }
        }
        if let Some(v) = m.get(key) {
            if !matches!(v, Value::Null) {
                return v.clone();
            }
        }
        if let Some(id_val) = m.get("__live_id") {
            if let (Value::Str(id), Some(cb)) = (id_val, live_lookup_get()) {
                if let Some(v) = cb(id, key) { return v; }
            }
        }
        Value::Null
    }
    fn read(&self, key: &Value) -> Value {
        let m: &HashMap<String, Value> = self;
        // Cache / order-book / side markers expose numeric indexing as if they were arrays.
        let idx = match key {
            Value::Int(i) if *i >= 0 => Some(*i as usize),
            Value::Str(s) => s.parse::<usize>().ok(),
            _ => None,
        };
        if let Some(i) = idx {
            if let Some(id) = book_cache_id_of(m) {
                return book_cache_at(id, i);
            }
            if m.contains_key("__cacheKind") {
                return cache_at(m, i);
            }
            if m.contains_key("__sideKind") {
                return side_entry_at(m, i);
            }
        }
        match key {
            Value::Str(k) => {
                if is_book_meta_key(k) {
                    if let Some(id) = book_id_of(m) { return book_meta_get(id, k); }
                }
                if k == "cache" {
                    if let Some(id) = book_id_of(m) { return book_cache_handle(id); }
                }
                if k == "hashmap" && m.contains_key("__cacheKind") {
                    if let Some(id) = cache_id_of_m(m) {
                        return with_cache_cell(id, |c| c.get("hashmap").cloned().unwrap_or(Value::Null));
                    }
                    return m.get("hashmap").cloned().unwrap_or(Value::Null);
                }
                if (k == "subscriptions" || k == "futures")
                    && m.contains_key("subscriptions") && m.contains_key("futures")
                {
                    if let Some(Value::Str(url)) = m.get("url") {
                        return crate::pro::ws_client::client_field_live(url, k);
                    }
                }
                if let Some(v) = m.get(k.as_ref()) {
                    if !matches!(v, Value::Null) {
                        return v.clone();
                    }
                }
                if let Some(id_val) = m.get("__live_id") {
                    if let (Value::Str(id), Some(cb)) = (id_val, live_lookup_get()) {
                        if let Some(v) = cb(id, k) { return v; }
                    }
                }
                Value::Null
            }
            _ => Value::Null,
        }
    }
}
impl KeyRead for &Vec<Value> {
    fn key_read(&self, _key: &str) -> Value { Value::Null }
    fn read(&self, key: &Value) -> Value { <&[Value] as KeyRead>::read(&self.as_slice(), key) }
}
impl KeyRead for &List {
    fn key_read(&self, _key: &str) -> Value { Value::Null }
    fn read(&self, key: &Value) -> Value { <&[Value] as KeyRead>::read(&self.as_slice(), key) }
}
impl KeyRead for &[Value] {
    fn key_read(&self, _key: &str) -> Value { Value::Null }
    fn read(&self, key: &Value) -> Value {
        match key {
            Value::Int(i) => self.get(*i as usize).cloned().unwrap_or(Value::Null),
            Value::Str(k) => {
                if let Ok(i) = k.parse::<usize>() {
                    self.get(i).cloned().unwrap_or(Value::Null)
                } else {
                    Value::Null
                }
            }
            _ => Value::Null,
        }
    }
}
impl KeyRead for &Option<Dict> {
    fn key_read(&self, key: &str) -> Value { self.as_ref().map_or(Value::Null, |m| <&HashMap<String, Value> as KeyRead>::key_read(&m.as_ref(), key)) }
    fn read(&self, key: &Value) -> Value { self.as_ref().map_or(Value::Null, |m| <&HashMap<String, Value> as KeyRead>::read(&m.as_ref(), key)) }
}
impl KeyRead for &Option<List> {
    fn key_read(&self, _key: &str) -> Value { Value::Null }
    fn read(&self, key: &Value) -> Value { self.as_ref().map_or(Value::Null, |a| <&[Value] as KeyRead>::read(&a.as_slice(), key)) }
}
impl KeyRead for Option<&List> {
    fn key_read(&self, _key: &str) -> Value { Value::Null }
    fn read(&self, key: &Value) -> Value { self.map_or(Value::Null, |a| <&[Value] as KeyRead>::read(&a.as_slice(), key)) }
}
/// A market reads its own map, as the boxed record did.
impl KeyRead for &crate::types::Market {
    fn key_read(&self, key: &str) -> Value { <Value as KeyRead>::key_read(&self.raw, key) }
    fn read(&self, key: &Value) -> Value { get_value_boxed(&self.raw, key) }
}
/// A borrowed optional row reads its map, as `Value::from(row)` did (Null when absent).
impl KeyRead for Option<&Dict> {
    fn key_read(&self, key: &str) -> Value { self.map_or(Value::Null, |m| <&HashMap<String, Value> as KeyRead>::key_read(&m.as_ref(), key)) }
    fn read(&self, key: &Value) -> Value { self.map_or(Value::Null, |m| <&HashMap<String, Value> as KeyRead>::read(&m.as_ref(), key)) }
}
/// An optional market argument reads its own map (Null when absent).
impl KeyRead for Option<&crate::types::Market> {
    fn key_read(&self, key: &str) -> Value { if let Some(m) = self { <Value as KeyRead>::key_read(&m.raw, key) } else { Value::Null } }
    fn read(&self, key: &Value) -> Value { if let Some(m) = self { get_value_boxed(&m.raw, key) } else { Value::Null } }
}
/// An optional market reads its own map, as the boxed local did (Null when empty).
impl KeyRead for &Option<crate::types::Market> {
    fn key_read(&self, key: &str) -> Value { if let Some(m) = self { <Value as KeyRead>::key_read(&m.raw, key) } else { Value::Null } }
    fn read(&self, key: &Value) -> Value { if let Some(m) = self { get_value_boxed(&m.raw, key) } else { Value::Null } }
}

/// A lent optional market handed to a `Value` slot: its stored record (a shared handle, no copy).
impl From<Option<&crate::types::Market>> for Value {
    fn from(m: Option<&crate::types::Market>) -> Self { if let Some(m) = m { m.raw.clone() } else { Value::Null } }
}

/// A typed currency reads its own map, as the boxed record did.
impl KeyRead for &crate::types::Currency {
    fn key_read(&self, key: &str) -> Value { <Value as KeyRead>::key_read(&self.raw, key) }
    fn read(&self, key: &Value) -> Value { get_value_boxed(&self.raw, key) }
}
/// An optional typed currency reads its own map (Null when empty).
impl KeyRead for &Option<crate::types::Currency> {
    fn key_read(&self, key: &str) -> Value { if let Some(c) = self { <Value as KeyRead>::key_read(&c.raw, key) } else { Value::Null } }
    fn read(&self, key: &Value) -> Value { if let Some(c) = self { get_value_boxed(&c.raw, key) } else { Value::Null } }
}
/// An optional currency argument reads its own map (Null when absent).
impl KeyRead for Option<&crate::types::Currency> {
    fn key_read(&self, key: &str) -> Value { if let Some(c) = self { <Value as KeyRead>::key_read(&c.raw, key) } else { Value::Null } }
    fn read(&self, key: &Value) -> Value { if let Some(c) = self { get_value_boxed(&c.raw, key) } else { Value::Null } }
}

/// A lent optional currency handed to a `Value` slot: its stored record (one shared-handle copy, as `get_arg` made).
impl From<Option<&crate::types::Currency>> for Value {
    fn from(c: Option<&crate::types::Currency>) -> Self { c.map(|c| &c.raw).cloned().unwrap_or_default() }
}

/// Extra operands of map merge methods: a `Value` slice, or a dict local lent by reference.
pub trait MergeOperands {
    fn for_each_map(self, f: impl FnMut(&HashMap<String, Value>));
    fn for_each_operand(self, f: impl FnMut(Value));
}
impl MergeOperands for &[Value] {
    fn for_each_map(self, mut f: impl FnMut(&HashMap<String, Value>)) { for v in self { if let Value::Dict(m) = v { f(m) } } }
    fn for_each_operand(self, mut f: impl FnMut(Value)) { for v in self { f(v.clone()) } }
}
impl<const N: usize> MergeOperands for &[Value; N] {
    fn for_each_map(self, f: impl FnMut(&HashMap<String, Value>)) { (&self[..]).for_each_map(f) }
    fn for_each_operand(self, f: impl FnMut(Value)) { (&self[..]).for_each_operand(f) }
}
impl MergeOperands for &[&Dict; 1] {
    fn for_each_map(self, mut f: impl FnMut(&HashMap<String, Value>)) { f(self[0]) }
    fn for_each_operand(self, mut f: impl FnMut(Value)) { f(Value::Dict(Arc::clone(self[0]))) }
}
impl MergeOperands for &[Dict; 1] {
    fn for_each_map(self, mut f: impl FnMut(&HashMap<String, Value>)) { f(&self[0]) }
    fn for_each_operand(self, mut f: impl FnMut(Value)) { f(Value::Dict(Arc::clone(&self[0]))) }
}
/// An optional dict local lent to `extend`: `Some` merges its map, `None` merges nothing (as the boxed `Null` did).
/// A boxed local lent as the sole extra operand: merges as the cloned box did.
impl MergeOperands for &[&Value; 1] {
    fn for_each_map(self, mut f: impl FnMut(&HashMap<String, Value>)) { if let Value::Dict(m) = self[0] { f(m) } }
    fn for_each_operand(self, mut f: impl FnMut(Value)) { f(self[0].clone()) }
}
impl MergeOperands for &[&HashMap<String, Value>; 1] {
    fn for_each_map(self, mut f: impl FnMut(&HashMap<String, Value>)) { f(self[0]) }
    fn for_each_operand(self, mut f: impl FnMut(Value)) { f(Value::Map(self[0].clone())) }
}
impl MergeOperands for &[&Option<Dict>; 1] {
    fn for_each_map(self, mut f: impl FnMut(&HashMap<String, Value>)) { if let Some(m) = self[0] { f(m) } }
    fn for_each_operand(self, mut f: impl FnMut(Value)) { f(Value::from(self[0])) }
}
impl MergeOperands for &[Option<&Dict>; 1] {
    fn for_each_map(self, mut f: impl FnMut(&HashMap<String, Value>)) { if let Some(m) = self[0] { f(m) } }
    fn for_each_operand(self, mut f: impl FnMut(Value)) { f(Value::from(self[0])) }
}
impl MergeOperands for &[&Option<&Dict>; 1] {
    fn for_each_map(self, mut f: impl FnMut(&HashMap<String, Value>)) { if let Some(m) = self[0] { f(m) } }
    fn for_each_operand(self, mut f: impl FnMut(Value)) { f(Value::from(*self[0])) }
}

/// Apply normalized fields in order, preserving unknown keys and detaching
/// shared inputs. Reuse existing key storage when overwriting a field.
pub fn with_fields<const N: usize>(fields: [(&str, Value); N], input: impl ExtendHead) -> Dict {
    let mut result = input.into_dict_head();
    let map = Arc::make_mut(&mut result);
    for (key, value) in fields {
        if let Some(slot) = map.get_mut(key) {
            *slot = value;
        } else {
            map.insert(key.to_owned(), value);
        }
    }
    map.shift_remove("__ws_sub_ref");
    map.shift_remove("__ws_subs_url");
    result
}

#[cfg(test)]
#[test]
fn normalized_fields_preserve_order_and_detach_shared_input() {
    let input = Value::from(serde_json::json!({"extra": 1, "last": 2, "__ws_sub_ref": "x"}));
    let fields = [("last", Value::Int(3)), ("open", Value::Int(4))];
    let updated = with_fields(fields, &input);
    assert_eq!(updated.keys().map(String::as_str).collect::<Vec<_>>(), ["extra", "last", "open"]);
    assert_eq!(updated["last"], Value::Int(3));
    assert_eq!(input.at("last"), &Value::Int(2));
    assert!(input.as_map().unwrap().contains_key("__ws_sub_ref"));
}

/// Static key lists borrow their strings and never allocate a Vec or Arc.
/// Runtime key lists can also contain numeric indices and other boxed keys.
pub trait LookupKeys {
    fn lookup_keys(&self) -> impl Iterator<Item = Value> + '_;
}
impl LookupKeys for Value {
    fn lookup_keys(&self) -> impl Iterator<Item = Value> + '_ {
        self.as_array().into_iter().flatten().cloned()
    }
}
impl<const N: usize> LookupKeys for [&'static str; N] {
    fn lookup_keys(&self) -> impl Iterator<Item = Value> + '_ {
        self.iter().map(|&s| Value::Str(s.into()))
    }
}

/// The first operand of `extend`: a `Value` or a dict local (owned or lent); the map is copied only when shared.
pub trait ExtendHead {
    fn into_head(self) -> HashMap<String, Value>;
    fn into_dict_head(self) -> Dict where Self: Sized { Arc::new(self.into_head()) }
}
impl ExtendHead for Value {
    fn into_head(self) -> HashMap<String, Value> { if let Value::Dict(m) = self { Arc::try_unwrap(m).unwrap_or_else(|x| (*x).clone()) } else { HashMap::new() } }
    fn into_dict_head(self) -> Dict { if let Value::Dict(m) = self { m } else { Dict::default() } }
}
impl ExtendHead for &Value {
    fn into_head(self) -> HashMap<String, Value> { if let Value::Dict(m) = self { (**m).clone() } else { HashMap::new() } }
    fn into_dict_head(self) -> Dict { if let Value::Dict(m) = self { Arc::clone(m) } else { Dict::default() } }
}
impl ExtendHead for Dict {
    fn into_head(self) -> HashMap<String, Value> { Arc::try_unwrap(self).unwrap_or_else(|x| (*x).clone()) }
    fn into_dict_head(self) -> Dict { self }
}
impl ExtendHead for &Dict {
    fn into_head(self) -> HashMap<String, Value> { (**self).clone() }
    fn into_dict_head(self) -> Dict { Arc::clone(self) }
}
/// ral-43c: an optional map (`safeDict` with no default, a nil-declared endpoint answer): `None` merges onto an empty map,
/// exactly as the boxed `Value::Null` head did.
impl ExtendHead for Option<Dict> {
    fn into_head(self) -> HashMap<String, Value> { self.map(ExtendHead::into_head).unwrap_or_default() }
    fn into_dict_head(self) -> Dict { self.unwrap_or_default() }
}
impl ExtendHead for &Option<Dict> {
    fn into_head(self) -> HashMap<String, Value> { self.as_ref().map(ExtendHead::into_head).unwrap_or_default() }
    fn into_dict_head(self) -> Dict { self.as_ref().map_or_else(Dict::default, Arc::clone) }
}
impl ExtendHead for Option<&Dict> {
    fn into_head(self) -> HashMap<String, Value> { self.map(|m| (**m).clone()).unwrap_or_default() }
    fn into_dict_head(self) -> Dict { self.map_or_else(Dict::default, Arc::clone) }
}
impl ExtendHead for &Option<&Dict> {
    fn into_head(self) -> HashMap<String, Value> { (*self).into_head() }
    fn into_dict_head(self) -> Dict { (*self).into_dict_head() }
}
impl ExtendHead for HashMap<String, Value> {
    fn into_head(self) -> HashMap<String, Value> { self }
    fn into_dict_head(self) -> Dict { Arc::new(self) }
}
/// A map local lent as the head: copied here, exactly as the boxed `Value::Map(x.clone())` head was.
impl ExtendHead for &HashMap<String, Value> { fn into_head(self) -> HashMap<String, Value> { self.clone() } }
impl ExtendHead for &&mut HashMap<String, Value> { fn into_head(self) -> HashMap<String, Value> { (**self).clone() } }

/// ral-43c: the key of the runtime `get_value`: a boxed `&Value`, or a typed string local (`&str`, `Option<&str>`) that is
/// boxed here to the same `Str` / `Null` key the boxed read used, so the lookup is unchanged.
pub trait ValueKey { fn with_key<R>(self, f: impl FnOnce(&Value) -> R) -> R; }
impl ValueKey for &Value { fn with_key<R>(self, f: impl FnOnce(&Value) -> R) -> R { f(self) } }
impl ValueKey for &&Value { fn with_key<R>(self, f: impl FnOnce(&Value) -> R) -> R { f(self) } }
impl ValueKey for &str { fn with_key<R>(self, f: impl FnOnce(&Value) -> R) -> R { f(&Value::from(self)) } }
impl ValueKey for Option<&str> { fn with_key<R>(self, f: impl FnOnce(&Value) -> R) -> R { match self { Some(s) => f(&Value::from(s)), None => f(&Value::Null) } } }

/// The object a URL / JSON encoder reads: anything boxed into a `Value` as before, or a boxed local lent by reference.
pub trait EncodeOperand { fn with_operand<R>(self, f: impl FnOnce(&Value) -> R) -> R; }
impl<T: Into<Value>> EncodeOperand for T { fn with_operand<R>(self, f: impl FnOnce(&Value) -> R) -> R { f(&self.into()) } }
impl EncodeOperand for &Value { fn with_operand<R>(self, f: impl FnOnce(&Value) -> R) -> R { f(self) } }

/// The object `omit` drops keys from: a `Value` by value, or a dict local lent by reference (shares the map).
pub trait OmitSource { fn into_operand(self) -> Value; }
impl OmitSource for Value { fn into_operand(self) -> Value { self } }
impl OmitSource for &Value { fn into_operand(self) -> Value { self.clone() } }
impl OmitSource for &Dict { fn into_operand(self) -> Value { Value::Dict(Arc::clone(self)) } }
impl OmitSource for Dict { fn into_operand(self) -> Value { Value::Dict(self) } }
/// ral-48d: an optional map local (`safeDict` with no default, a nil-declared map rewritten by its own omit): `None`
/// answers `Value::Null` exactly as the boxed Null passed through `omit`; `Some(m)` drops keys from the shared map.
impl OmitSource for Option<Dict> { fn into_operand(self) -> Value { self.map(Value::Dict).unwrap_or(Value::Null) } }
impl OmitSource for &Option<Dict> { fn into_operand(self) -> Value { self.as_ref().map(|m| Value::Dict(Arc::clone(m))).unwrap_or(Value::Null) } }
impl OmitSource for Option<&Dict> { fn into_operand(self) -> Value { Value::from(self) } }
impl OmitSource for &Option<&Dict> { fn into_operand(self) -> Value { Value::from(*self) } }
impl OmitSource for HashMap<String, Value> { fn into_operand(self) -> Value { Value::Map(self) } }
impl OmitSource for &HashMap<String, Value> { fn into_operand(self) -> Value { Value::Map(self.clone()) } }
/// The keys `omit` drops: a `Value` (one string, or a list whose string items are keys; anything else drops nothing),
/// or a literal key list printed as `&["a", "b"]`.
pub trait OmitKeys { fn for_each_key(self, f: impl FnMut(&str)); }
impl OmitKeys for Value {
    fn for_each_key(self, mut f: impl FnMut(&str)) {
        match self {
            Value::Arr(ks) => { for k in ks.iter() { if let Value::Str(s) = k { f(s.as_ref()); } } }
            Value::Str(s) => f(s.as_ref()),
            _ => {}
        }
    }
}
impl<const N: usize> OmitKeys for &[&str; N] { fn for_each_key(self, mut f: impl FnMut(&str)) { for k in self.iter() { f(k); } } }
impl OmitKeys for &[&str] { fn for_each_key(self, mut f: impl FnMut(&str)) { for k in self.iter() { f(k); } } }
/// A dict local lent to a `params: impl Into<Value>` parameter: the shared map, not a copy.
impl From<&Dict> for Value { fn from(m: &Dict) -> Self { Value::Dict(Arc::clone(m)) } }
impl From<&List> for Value { fn from(a: &List) -> Self { Value::Arr(Arc::clone(a)) } }
/// A dict local moved into a `Value` parameter: the map itself, no copy.
impl From<Dict> for Value { fn from(m: Dict) -> Self { Value::Dict(m) } }
/// A `(request, params)` map pair boxed as the two-element list its `Value` callers index.
impl From<(Dict, Dict)> for Value { fn from(p: (Dict, Dict)) -> Self { Value::Arr(Arc::new(vec![Value::Dict(p.0), Value::Dict(p.1)])) } }
impl From<&Option<List>> for Value { fn from(a: &Option<List>) -> Self { match a { Some(l) => Value::Arr(Arc::clone(l)), None => Value::Null } } }
/// An optional dict local lent to an `impl Into<Value>` parameter: the shared map for `Some`, `Value::Null` for `None`.
impl From<&Option<Dict>> for Value { fn from(m: &Option<Dict>) -> Self { match m { Some(d) => Value::Dict(Arc::clone(d)), None => Value::Null } } }
/// An optional borrowed row slot: the shared map for `Some`, `Value::Null` for a missing row.
impl From<Option<&Dict>> for Value { fn from(m: Option<&Dict>) -> Self { m.map_or(Value::Null, |d| Value::Dict(Arc::clone(d))) } }
impl From<&Option<&Dict>> for Value { fn from(m: &Option<&Dict>) -> Self { Value::from(*m) } }
impl From<Option<&List>> for Value { fn from(a: Option<&List>) -> Self { a.map_or(Value::Null, |l| Value::Arr(Arc::clone(l))) } }
impl From<&Option<&List>> for Value { fn from(a: &Option<&List>) -> Self { Value::from(*a) } }
impl From<&HashMap<String, Value>> for Value { fn from(m: &HashMap<String, Value>) -> Self { Value::Map(m.clone()) } }
impl From<&Vec<Value>> for Value { fn from(a: &Vec<Value>) -> Self { Value::Array(a.clone()) } }
/// A ws hash or key slot reads a `Value` key as its string (any other variant is no key).
impl<'a> From<&'a Value> for Option<&'a str> { fn from(v: &'a Value) -> Self { v.as_str() } }

/// The shared `Null` a borrowed read answers for a missing key.
pub static NULL: Value = Value::Null;

// ── Dynamic argument extraction helpers (`call_dynamic` / `dispatch_ws_handler`) ──

#[inline]
pub fn arg_ref(args: &[Value], idx: usize) -> &Value {
    args.get(idx).unwrap_or(&NULL)
}

#[inline]
pub fn arg_ref_ref<'a>(args: &[&'a Value], idx: usize) -> &'a Value {
    args.get(idx).copied().unwrap_or(&NULL)
}

#[inline]
pub fn arg_val(args: &[Value], idx: usize) -> Value {
    args.get(idx).cloned().unwrap_or(Value::Null)
}

#[inline]
pub fn arg_val_ref(args: &[&Value], idx: usize) -> Value {
    args.get(idx).copied().cloned().unwrap_or(Value::Null)
}

#[inline]
pub fn empty_dict() -> &'static Dict {
    static EMPTY: std::sync::LazyLock<Dict> = std::sync::LazyLock::new(Dict::default);
    &EMPTY
}

#[inline]
pub fn empty_list() -> &'static List {
    static EMPTY: std::sync::LazyLock<List> = std::sync::LazyLock::new(List::default);
    &EMPTY
}

#[inline]
pub fn arg_opt_dict_borrow(args: &[Value], idx: usize) -> Option<&Dict> {
    if let Some(Value::Dict(d)) = args.get(idx) { Some(d) } else { None }
}

#[inline]
pub fn arg_opt_dict_borrow_ref<'a>(args: &[&'a Value], idx: usize) -> Option<&'a Dict> {
    if let Some(Value::Dict(d)) = args.get(idx).copied() { Some(d) } else { None }
}

#[inline]
pub fn arg_dict_borrow(args: &[Value], idx: usize) -> &Dict {
    arg_opt_dict_borrow(args, idx).unwrap_or_else(|| empty_dict())
}

#[inline]
pub fn arg_dict_borrow_ref<'a>(args: &[&'a Value], idx: usize) -> &'a Dict {
    arg_opt_dict_borrow_ref(args, idx).unwrap_or_else(|| empty_dict())
}

#[inline]
pub fn arg_opt_list_borrow(args: &[Value], idx: usize) -> Option<&List> {
    if let Some(Value::Arr(a)) = args.get(idx) { Some(a) } else { None }
}

#[inline]
pub fn arg_opt_list_borrow_ref<'a>(args: &[&'a Value], idx: usize) -> Option<&'a List> {
    if let Some(Value::Arr(a)) = args.get(idx).copied() { Some(a) } else { None }
}

#[inline]
pub fn arg_list_borrow(args: &[Value], idx: usize) -> &List {
    arg_opt_list_borrow(args, idx).unwrap_or_else(|| empty_list())
}

#[inline]
pub fn arg_list_borrow_ref<'a>(args: &[&'a Value], idx: usize) -> &'a List {
    arg_opt_list_borrow_ref(args, idx).unwrap_or_else(|| empty_list())
}

#[inline]
pub fn arg_opt_dict(args: &[Value], idx: usize) -> Option<Dict> {
    if let Some(Value::Dict(d)) = args.get(idx) { Some(Arc::clone(d)) } else { None }
}

#[inline]
pub fn arg_opt_dict_ref(args: &[&Value], idx: usize) -> Option<Dict> {
    if let Some(Value::Dict(d)) = args.get(idx).copied() { Some(Arc::clone(d)) } else { None }
}

#[inline]
pub fn arg_dict(args: &[Value], idx: usize) -> Dict {
    arg_opt_dict(args, idx).unwrap_or_default()
}

#[inline]
pub fn arg_dict_ref(args: &[&Value], idx: usize) -> Dict {
    arg_opt_dict_ref(args, idx).unwrap_or_default()
}

#[inline]
pub fn arg_opt_list(args: &[Value], idx: usize) -> Option<List> {
    if let Some(Value::Arr(a)) = args.get(idx) { Some(Arc::clone(a)) } else { None }
}

#[inline]
pub fn arg_opt_list_ref(args: &[&Value], idx: usize) -> Option<List> {
    if let Some(Value::Arr(a)) = args.get(idx).copied() { Some(Arc::clone(a)) } else { None }
}

#[inline]
pub fn arg_list(args: &[Value], idx: usize) -> List {
    arg_opt_list(args, idx).unwrap_or_default()
}

#[inline]
pub fn arg_list_ref(args: &[&Value], idx: usize) -> List {
    arg_opt_list_ref(args, idx).unwrap_or_default()
}

#[inline]
pub fn arg_opt_bytes(args: &[Value], idx: usize) -> Option<Bytes> {
    arg_opt_list(args, idx).map(Bytes)
}

#[inline]
pub fn arg_opt_bytes_ref(args: &[&Value], idx: usize) -> Option<Bytes> {
    arg_opt_list_ref(args, idx).map(Bytes)
}

#[inline]
pub fn arg_bytes(args: &[Value], idx: usize) -> Bytes {
    arg_opt_bytes(args, idx).unwrap_or_default()
}

#[inline]
pub fn arg_bytes_ref(args: &[&Value], idx: usize) -> Bytes {
    arg_opt_bytes_ref(args, idx).unwrap_or_default()
}

impl crate::Params {
    #[inline]
    pub fn from_arg(args: &[Value], idx: usize) -> Self {
        match args.get(idx) {
            Some(v @ Value::Dict(d)) if !d.is_empty() => Self::from(v.clone()),
            _ => Self::none(),
        }
    }
}

/// Access a value in a map by string key, or array by integer key encoded as
/// a `Value::Str` / `Value::Int`. Returns `Value::Null` on miss.
fn get_value_boxed(obj: &Value, key: &Value) -> Value {
    match (obj, key) {
        (Value::Dict(m), _) => <&HashMap<String, Value> as KeyRead>::read(&m.as_ref(), key),
        (Value::Arr(a), _) => <&[Value] as KeyRead>::read(&a.as_slice(), key),
        // JS string indexing: `s[i]` returns the i-th character as a
        // 1-char string (e.g. bitfinex `amountString[0] === '-'` to detect
        // a negative). Char-based so multi-byte UTF-8 is handled.
        (Value::Str(s), Value::Int(i)) => {
            if *i < 0 {
                return Value::Null;
            }
            match s.chars().nth(*i as usize) {
                Some(c) => Value::Str(c.to_string().into()),
                None    => Value::Null,
            }
        }
        _ => Value::Null,
    }
}


// ── safeXxx helpers (mirrors Exchange.ts safe helpers) ─────────────────────

pub fn safe_string(obj: &Value, key: &str, default: Option<&str>) -> Option<String> {
    string_or_default(get_value_boxed(obj, &Value::Str(key.to_owned().into())), default)
}

// Typed structures use literal field names. Keep the same cache/live lookup
// semantics without allocating the key or copying an already owned string.
pub(crate) fn safe_string_static(obj: &Value, key: &'static str, default: Option<&str>) -> Option<String> {
    string_or_default(get_value_boxed(obj, &Value::Str(key.into())), default)
}

fn string_or_default(v: Value, default: Option<&str>) -> Option<String> {
    match v {
        Value::Str(s)  => Some(s.into_owned()),
        Value::Int(n)  => Some(n.to_string()),
        Value::Float(f)=> Some(f.to_string()),
        // Booleans are not strings/finite numbers → TS `safeString` returns the
        // default for them (not "true"/"false"), same as lists/dicts.
        Value::Null    => default.map(str::to_owned),
        _              => default.map(str::to_owned),
    }
}


// ────────────────────────────────────────────────────────────────────────────
// WS cache helpers — operate on the `Value::Dict` marker maps produced by
// `crate::pro::cache`. Logic mirrors `ts/src/base/ws/Cache.ts`.
// ────────────────────────────────────────────────────────────────────────────

fn cache_str_field(item: &Value, key: &str) -> Option<String> {
    match item {
        Value::Dict(d) => match d.get(key) {
            // Coerce to the string the TS uses as an object key: exchanges send
            // integer order ids, and JS `byId[1]` / `byId["1"]` are the same slot,
            // so a numeric id must dedupe like its string form (else the bucket
            // lookup and the _data removal disagree and a duplicate row leaks).
            Some(Value::Str(s)) => Some(s.to_string()),
            Some(Value::Int(n)) => Some(n.to_string()),
            Some(Value::Float(f)) => Some(f.to_string()),
            Some(Value::Bool(b)) => Some(b.to_string()),
            _ => None,
        },
        _ => None,
    }
}

/// Tag every symbol bucket of a cache hashmap copy with a `__cache_backref`
/// Persist `cache.hashmap[sym][key] = item` into the shared store and update the matching `_data` row.
pub(crate) fn cache_hashmap_put(cache: &Value, sym: &str, key: &str, item: Value) {
    let Some(id) = cache_id_of(cache) else { return; };
    let sym = sym.to_string();
    let key = key.to_string();
    with_cache_cell(id, move |m| {
        {
            let hm = cache_dict_field_mut(m, "hashmap");
            let b = hm.entry(sym.clone()).or_insert_with(|| Value::Map(HashMap::new()));
            if let Value::Dict(bd) = b {
                Arc::make_mut(bd).insert(key.clone(), item.clone());
            }
        }
        let data = cache_data_mut(m);
        for x in data.iter_mut() {
            if cache_str_field(x, "symbol").as_deref() == Some(sym.as_str())
                && (cache_str_field(x, "id").as_deref() == Some(key.as_str())
                    || cache_str_field(x, "side").as_deref() == Some(key.as_str()))
            {
                *x = item.clone();
                break;
            }
        }
    });
}

pub(crate) fn cache_kind_of(v: &Value) -> bool { cache_kind(v).is_some() }

fn cache_kind(v: &Value) -> Option<String> {
    match v {
        Value::Dict(d) => match d.get("__cacheKind") {
            Some(Value::Str(s)) => Some(s.to_string()),
            _ => None,
        },
        _ => None,
    }
}

fn cache_max_size(v: &Value) -> Option<usize> {
    match v {
        Value::Dict(d) => match d.get("maxSize") {
            Some(Value::Int(n)) if *n > 0 => Some(*n as usize),
            _ => None,
        },
        _ => None,
    }
}

/// `_data` is the rolling buffer Vec for every cache kind. Returns a
/// mutable handle to the inner Vec by going through `Arc::make_mut`.
fn cache_data_mut(m: &mut HashMap<String, Value>) -> &mut Vec<Value> {
    let entry = m.entry("_data".to_string()).or_insert_with(|| Value::Array(Vec::new()));
    if let Value::Arr(a) = entry {
        return Arc::make_mut(a);
    }
    *entry = Value::Array(Vec::new());
    if let Value::Arr(a) = entry {
        return Arc::make_mut(a);
    }
    unreachable!()
}

fn cache_dict_field_mut<'a>(m: &'a mut HashMap<String, Value>, key: &str) -> &'a mut HashMap<String, Value> {
    let entry = m.entry(key.to_string()).or_insert_with(|| Value::Map(HashMap::new()));
    if let Value::Dict(d) = entry {
        return Arc::make_mut(d);
    }
    *entry = Value::Map(HashMap::new());
    if let Value::Dict(d) = entry {
        return Arc::make_mut(d);
    }
    unreachable!()
}

fn cache_int_field(m: &HashMap<String, Value>, key: &str) -> i64 {
    match m.get(key) { Some(Value::Int(n)) => *n, _ => 0 }
}

fn cache_set_int(m: &mut HashMap<String, Value>, key: &str, value: i64) {
    m.insert(key.to_string(), Value::Int(value));
}

fn cache_bool_field(m: &HashMap<String, Value>, key: &str) -> bool {
    matches!(m.get(key), Some(Value::Bool(true)))
}

fn cache_set_bool(m: &mut HashMap<String, Value>, key: &str, value: bool) {
    m.insert(key.to_string(), Value::Bool(value));
}

// Reset the per-kind bookkeeping that a `clear()` must drop, mirroring the TS
// `ArrayCache` / `ArrayCacheByTimestamp` `clear()` overrides (base/ws/Cache.ts):
// the keyed caches find rows through the hashmap and report new-update counts,
// so a `clear()` that only truncates `_data` leaves the hashmap + counters
// claiming rows that are gone — `getLimit()` then keeps reporting phantom
// updates and the next `append` merges into an orphaned reference. Only fields
// already present are reset (guards the bare-marker fallback path). The caller
// truncates `_data` separately.
fn cache_reset_bookkeeping(state: &mut HashMap<String, Value>) {
    for k in ["hashmap", "_newUpdatesBySymbol", "_seenUpdatesBySymbol", "_seenUpdatesAll",
              "_clearUpdatesBySymbol", "_sizeTracker"] {
        if state.contains_key(k) {
            state.insert(k.to_string(), Value::Map(HashMap::new()));
        }
    }
    if state.contains_key("_allNewUpdates") { cache_set_int(state, "_allNewUpdates", 0); }
    if state.contains_key("_newUpdates") { cache_set_int(state, "_newUpdates", 0); }
    if state.contains_key("_clearAllUpdates") { cache_set_bool(state, "_clearAllUpdates", false); }
    if state.contains_key("_clearUpdates") { cache_set_bool(state, "_clearUpdates", false); }
}

// ── ArrayCache update-counter scopes ────────────────────────────────────────
// The keyed caches (BySymbolById / ByOutcomeById / BySymbolBySide) count the
// distinct second-level keys (id / side) seen since the last poll, kept in TWO
// independent scopes so a symbol-scoped poll and a global poll clear each other
// without interfering (mirrors `seenUpdatesBySymbol` / `seenUpdatesAll` in
// base/ws/Cache.ts). A "set" is a `Map<key2, Bool>` nested under `field[key1]`.

// Apply a pending global-scope clear at the top of `append` (TS `clearAllUpdates`).
fn cache_apply_clear_all(m: &mut HashMap<String, Value>) {
    if cache_bool_field(m, "_clearAllUpdates") {
        cache_set_bool(m, "_clearAllUpdates", false);
        cache_set_int(m, "_allNewUpdates", 0);
        cache_dict_field_mut(m, "_seenUpdatesAll").clear();
    }
}

// Take (and reset) the pending symbol-scoped clear flag for `key1`.
fn cache_take_symbol_clear(m: &mut HashMap<String, Value>, key1: &str) -> bool {
    let cs = cache_dict_field_mut(m, "_clearUpdatesBySymbol");
    if matches!(cs.get(key1), Some(Value::Bool(true))) {
        cs.insert(key1.to_string(), Value::Bool(false));
        true
    } else {
        false
    }
}

// Add `key2` to the seen-set `field[key1]`; returns the resulting set size.
fn cache_seen_add(m: &mut HashMap<String, Value>, field: &str, key1: &str, key2: &str) -> i64 {
    let outer = cache_dict_field_mut(m, field);
    let set = outer.entry(key1.to_string()).or_insert_with(|| Value::Map(HashMap::new()));
    if let Value::Dict(sd) = set {
        let sd = Arc::make_mut(sd);
        sd.insert(key2.to_string(), Value::Bool(true));
        sd.len() as i64
    } else {
        0
    }
}

// Size of the seen-set `field[key1]` (0 if absent).
fn cache_seen_size(m: &mut HashMap<String, Value>, field: &str, key1: &str) -> i64 {
    match cache_dict_field_mut(m, field).get(key1) {
        Some(Value::Dict(sd)) => sd.len() as i64,
        _ => 0,
    }
}

// Empty the seen-set `field[key1]` (leaves the bucket in place).
fn cache_seen_clear(m: &mut HashMap<String, Value>, field: &str, key1: &str) {
    if let Some(Value::Dict(sd)) = cache_dict_field_mut(m, field).get_mut(key1) {
        Arc::make_mut(sd).clear();
    }
}

// Remove `key2` from the seen-set `field[key1]`; returns whether it was present.
// Drops the outer bucket once its set is empty (TS eviction cleanup).
fn cache_seen_remove(m: &mut HashMap<String, Value>, field: &str, key1: &str, key2: &str) -> bool {
    let outer = cache_dict_field_mut(m, field);
    let (removed, empty) = if let Some(Value::Dict(sd)) = outer.get_mut(key1) {
        let sd = Arc::make_mut(sd);
        let removed = sd.shift_remove(key2).is_some();
        (removed, sd.is_empty())
    } else {
        (false, false)
    };
    if empty { outer.shift_remove(key1); }
    removed
}

// ── Shared cache backing store ──────────────────────────────────────────────
// ArrayCache & friends must survive COW clones the way order-book sides do: a
// handler creates a cache, stores a *clone* in `self.ohlcvs[sym][tf]`, appends
// to the local, then re-reads the stored clone to resolve (gate watchOHLCV).
// With the rolling buffer + hashmap + counters kept in the Dict, the clone and
// the local diverge on the first append (Arc::make_mut) and the re-read is
// empty. So hold the whole mutable cache state (`_data`, `hashmap`, counters)
// in a registry keyed by a stable `__cache_id`; every COW clone shares it.
// ── Ws state store: one mutex, whole jobs under it ──────────────────────────
// Every shared WS cell (cache, book, side) lives in one `WsStateStore`. The
// cells must outlive COW clones and task migration, so they cannot be thread
// local. The mutex is reachable only through `store_op`, which runs one
// synchronous job under it on the calling thread: no use site can hold the lock
// across an await, and no cell can be read half-applied. Most jobs are far shorter
// than the two thread switches of handing them to an owner thread.
struct BookCell {
    meta: HashMap<String, Value>,
    cache: Vec<Value>,
}

impl Default for BookCell {
    fn default() -> Self {
        BookCell { meta: HashMap::new(), cache: Vec::new() }
    }
}

#[derive(Default)]
struct WsStateStore {
    caches: HashMap<i64, HashMap<String, Value>>,
    books: HashMap<i64, BookCell>,
    sides: HashMap<i64, SideCell>,
    last_cache_id: i64,
    last_book_id: i64,
    last_side_id: i64,
}

// parking_lot hands the lock to its oldest waiter about every 0.5 ms; the std mutex
// lets one busy feed keep every other caller out for tens of milliseconds.
static WS_STATE_STORE: std::sync::LazyLock<parking_lot::Mutex<WsStateStore>> = std::sync::LazyLock::new(Default::default);

// Marks the thread that is running a job: a job that calls back into the store
// would wait on its own lock forever, so `store_op` turns that into a panic
// instead of a hang.
thread_local! {
    static IN_STORE_JOB: std::cell::Cell<bool> = std::cell::Cell::new(false);
}

struct InStoreJob;

impl InStoreJob {
    fn enter() -> Self {
        IN_STORE_JOB.with(|f| f.set(true));
        InStoreJob
    }
}

impl Drop for InStoreJob {
    fn drop(&mut self) { IN_STORE_JOB.with(|f| f.set(false)); }
}

/// Run `f` on the store under its lock and return its result. A panic in `f`
/// reaches the caller and the store stays usable, with whatever `f` had written.
fn store_op<R>(f: impl FnOnce(&mut WsStateStore) -> R) -> R {
    if IN_STORE_JOB.with(|flag| flag.get()) {
        panic!("ccxt: WS state store job called back into the store (would deadlock)");
    }
    let mut store = WS_STATE_STORE.lock();
    let _in_job = InStoreJob::enter();
    f(&mut store)
}

// ── Owner thread: one writer, channel hand-off ──────────────────────────────
// State several tasks must reach but that no lock may guard at a use site: one
// plain thread owns it, callers hand it a job and wait for the reply. Nothing is
// shared, so there is no lock to nest, poison or forget, and no reader can see
// the state half-applied.
type OwnerJob<S> = Box<dyn FnOnce(&mut S) + Send + 'static>;

pub(crate) struct OwnerThread<S> {
    tx: tokio::sync::mpsc::UnboundedSender<OwnerJob<S>>,
    owner: std::sync::OnceLock<std::thread::ThreadId>,
}

impl<S: Send + 'static> OwnerThread<S> {
    pub(crate) fn spawn(name: &str, init: S) -> Self {
        let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel::<OwnerJob<S>>();
        let handle = std::thread::Builder::new()
            .name(name.to_string())
            .spawn(move || {
                let mut state = init;
                while let Some(job) = rx.blocking_recv() { job(&mut state); }
            })
            .expect("ccxt: cannot start an owner thread");
        let owner = std::sync::OnceLock::new();
        let _ = owner.set(handle.thread().id());
        OwnerThread { tx, owner }
    }

    /// Runs `f` on the owner and returns its result. A job that calls back into
    /// its own owner would wait on itself, so that panics instead of hanging.
    pub(crate) fn run<R, F>(&self, f: F) -> R
    where R: Send + 'static, F: FnOnce(&mut S) -> R + Send + 'static {
        if self.owner.get() == Some(&std::thread::current().id()) {
            panic!("ccxt: owner-thread job called back into its own state (would deadlock)");
        }
        let (tx, rx) = std::sync::mpsc::sync_channel::<std::thread::Result<R>>(1);
        self.tx.send(Box::new(move |state: &mut S| {
            let _ = tx.send(std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| f(state))));
        })).unwrap_or_else(|_| panic!("ccxt: owner thread is gone"));
        match rx.recv() {
            Ok(Ok(v)) => v,
            Ok(Err(payload)) => std::panic::resume_unwind(payload),
            Err(_) => panic!("ccxt: owner thread dropped the reply"),
        }
    }

    /// Hands `f` over without waiting; a no-op once the owner is gone.
    pub(crate) fn post<F>(&self, f: F)
    where F: FnOnce(&mut S) + Send + 'static {
        let _ = self.tx.send(Box::new(f));
    }
}

/// Register a cache's initial mutable state, returning its shared id.
pub(crate) fn alloc_cache_id(initial: HashMap<String, Value>) -> i64 {
    store_op(move |s| {
        s.last_cache_id += 1;
        let id = s.last_cache_id;
        s.caches.insert(id, initial);
        id
    })
}

fn cache_id_of(v: &Value) -> Option<i64> {
    match v {
        Value::Dict(d) => match d.get("__cache_id") { Some(Value::Int(n)) => Some(*n), _ => None },
        _ => None,
    }
}
fn cache_id_of_m(m: &HashMap<String, Value>) -> Option<i64> {
    match m.get("__cache_id") { Some(Value::Int(n)) => Some(*n), _ => None }
}

fn with_cache_cell<R>(id: i64, f: impl FnOnce(&mut HashMap<String, Value>) -> R) -> R {
    store_op(move |s| f(s.caches.entry(id).or_default()))
}

/// Snapshot a cache marker's rolling buffer (from the shared cell if it carries
/// a `__cache_id`, else the inline `_data` field for legacy markers).
fn cache_data_snapshot(m: &HashMap<String, Value>) -> Vec<Value> {
    if let Some(id) = cache_id_of_m(m) {
        return with_cache_cell(id, |c| match c.get("_data") {
            Some(Value::Arr(a)) => (**a).clone(),
            _ => Vec::new(),
        });
    }
    match m.get("_data") { Some(Value::Arr(a)) => (**a).clone(), _ => Vec::new() }
}

fn cache_len_of(m: &HashMap<String, Value>) -> usize {
    if let Some(id) = cache_id_of_m(m) {
        return with_cache_cell(id, |c| match c.get("_data") { Some(Value::Arr(a)) => a.len(), _ => 0 });
    }
    match m.get("_data") { Some(Value::Arr(a)) => a.len(), _ => 0 }
}

fn cache_at(m: &HashMap<String, Value>, i: usize) -> Value {
    if let Some(id) = cache_id_of_m(m) {
        return with_cache_cell(id, move |c| match c.get("_data") {
            Some(Value::Arr(a)) => a.get(i).cloned().unwrap_or(Value::Null),
            _ => Value::Null,
        });
    }
    match m.get("_data") { Some(Value::Arr(a)) => a.get(i).cloned().unwrap_or(Value::Null), _ => Value::Null }
}

/// The i-th row of a cache marker's rolling buffer (`Null` for anything else or past the end).
pub(crate) fn cache_row(v: &Value, i: usize) -> Value {
    match v { Value::Dict(m) if m.contains_key("__cacheKind") => cache_at(m, i), _ => Value::Null }
}

/// Cache buffer length, or None when `m` isn't a cache marker.
fn cache_len_of_marker(m: &HashMap<String, Value>) -> Option<usize> {
    if m.contains_key("__cacheKind") { Some(cache_len_of(m)) } else { None }
}

pub(crate) fn cache_append(target: &mut Value, item: Value) {
    let kind = cache_kind(target).unwrap_or_default();
    let cap = cache_max_size(target);
    if let Some(id) = cache_id_of(target) {
        with_cache_cell(id, move |m| cache_append_inner(m, &kind, cap, item));
    } else if let Value::Dict(m_arc) = target {
        let m = Arc::make_mut(m_arc);
        cache_append_inner(m, &kind, cap, item);
    }
}

fn cache_append_inner(m: &mut HashMap<String, Value>, kind: &str, cap: Option<usize>, item: Value) {
    {
        match kind {
            "ArrayCache" => {
                let data = cache_data_mut(m);
                if let Some(cap) = cap { if data.len() == cap { data.remove(0); } }
                data.push(item.clone());
                // Base ArrayCache counts every append (not distinct ids), per scope.
                cache_apply_clear_all(m);
                let sym = cache_str_field(&item, "symbol").unwrap_or_default();
                if cache_take_symbol_clear(m, &sym) {
                    cache_dict_field_mut(m, "_newUpdatesBySymbol").insert(sym.clone(), Value::Int(0));
                }
                {
                    let nubs = cache_dict_field_mut(m, "_newUpdatesBySymbol");
                    let cur = match nubs.get(&sym) { Some(Value::Int(n)) => *n, _ => 0 };
                    nubs.insert(sym, Value::Int(cur + 1));
                }
                let all = cache_int_field(m, "_allNewUpdates");
                cache_set_int(m, "_allNewUpdates", all + 1);
            }
            "ArrayCacheByTimestamp" => {
                let ts_key = match item {
                    Value::Arr(ref a) => match a.first() {
                        Some(Value::Int(n))   => n.to_string(),
                        Some(Value::Float(f)) => f.to_string(),
                        Some(Value::Str(s))   => s.to_string(),
                        _ => String::new(),
                    },
                    _ => String::new(),
                };
                let existing_idx = {
                    let hm = cache_dict_field_mut(m, "hashmap");
                    match hm.get(&ts_key) { Some(Value::Int(n)) => Some(*n as usize), _ => None }
                };
                if let Some(idx) = existing_idx {
                    let data = cache_data_mut(m);
                    if idx < data.len() && data[idx] != item { data[idx] = item.clone(); }
                } else {
                    // Evict if at cap; shift hashmap indices down.
                    let evicting = match cap { Some(c) => {
                        let data_len = cache_data_mut(m).len();
                        data_len == c
                    }, None => false };
                    if evicting {
                        let removed = {
                            let data = cache_data_mut(m);
                            if data.is_empty() { Value::Null } else { data.remove(0) }
                        };
                        let removed_key = match &removed {
                            Value::Arr(a) => match a.first() {
                                Some(Value::Int(n))   => n.to_string(),
                                Some(Value::Float(f)) => f.to_string(),
                                Some(Value::Str(s))   => s.to_string(),
                                _ => String::new(),
                            },
                            _ => String::new(),
                        };
                        let hm = cache_dict_field_mut(m, "hashmap");
                        hm.shift_remove(&removed_key);
                        for v in hm.values_mut() {
                            if let Value::Int(n) = v { *n = n.saturating_sub(1); }
                        }
                    }
                    let new_idx = {
                        let data = cache_data_mut(m);
                        let i = data.len();
                        data.push(item);
                        i
                    };
                    let hm = cache_dict_field_mut(m, "hashmap");
                    hm.insert(ts_key.clone(), Value::Int(new_idx as i64));
                }
                // size tracker / new updates
                if cache_bool_field(m, "_clearUpdates") {
                    cache_set_bool(m, "_clearUpdates", false);
                    let st = cache_dict_field_mut(m, "_sizeTracker");
                    st.clear();
                }
                {
                    let st = cache_dict_field_mut(m, "_sizeTracker");
                    st.insert(ts_key, Value::Bool(true));
                }
                let st_len = match m.get("_sizeTracker") {
                    Some(Value::Dict(d)) => d.len() as i64,
                    _ => 0,
                };
                cache_set_int(m, "_newUpdates", st_len);
            }
            "ArrayCacheBySymbolById" | "ArrayCacheBySymbolBySide" | "ArrayCacheByOutcomeById" => {
                // ArrayCacheByOutcomeById keys the outer bucket on `outcome` — prediction
                // markets stream several outcomes of one market that can share an order id,
                // so a symbol-keyed lookup would merge two distinct outcomes into one row.
                // The others key on `symbol`. Second level is `id` except BySymbolBySide.
                let key1_name = if kind == "ArrayCacheByOutcomeById" { "outcome" } else { "symbol" };
                let symbol = cache_str_field(&item, key1_name).unwrap_or_default();
                let key2_name = if kind == "ArrayCacheBySymbolBySide" { "side" } else { "id" };
                let key2 = cache_str_field(&item, key2_name).unwrap_or_default();
                let was_duplicate = {
                    let hm = cache_dict_field_mut(m, "hashmap");
                    let bucket = hm.entry(symbol.clone())
                        .or_insert_with(|| Value::Map(HashMap::new()));
                    if let Value::Dict(bd) = bucket {
                        Arc::make_mut(bd);
                    }
                    if let Some(Value::Dict(bd)) = hm.get(&symbol) {
                        bd.contains_key(&key2)
                    } else { false }
                };
                let item_to_store = if was_duplicate {
                    let merged = {
                        let hm = cache_dict_field_mut(m, "hashmap");
                        let bucket = hm.get(&symbol).cloned();
                        let existing = match bucket {
                            Some(Value::Dict(bd)) => bd.get(&key2).cloned(),
                            _ => None,
                        };
                        match (existing, item.clone()) {
                            (Some(Value::Dict(old)), Value::Dict(new_)) => {
                                let mut merged = (*old).clone();
                                for (k, v) in new_.iter() { merged.insert(k.clone(), v.clone()); }
                                Value::Dict(Arc::new(merged))
                            }
                            (_, new_) => new_,
                        }
                    };
                    {
                        let hm = cache_dict_field_mut(m, "hashmap");
                        let bucket = hm.entry(symbol.clone())
                            .or_insert_with(|| Value::Map(HashMap::new()));
                        if let Value::Dict(bd) = bucket {
                            Arc::make_mut(bd).insert(key2.clone(), merged.clone());
                        }
                    }
                    // Remove the existing slot from _data.
                    {
                        let data = cache_data_mut(m);
                        if let Some(pos) = data.iter().position(|x| {
                            cache_str_field(x, key2_name).as_deref() == Some(&key2)
                                && cache_str_field(x, key1_name).as_deref() == Some(&symbol)
                        }) { data.remove(pos); }
                    }
                    merged
                } else {
                    let hm = cache_dict_field_mut(m, "hashmap");
                    let bucket = hm.entry(symbol.clone())
                        .or_insert_with(|| Value::Map(HashMap::new()));
                    if let Value::Dict(bd) = bucket {
                        Arc::make_mut(bd).insert(key2.clone(), item.clone());
                    }
                    item.clone()
                };
                // Evict from front if at cap.
                let evicting = match cap { Some(c) => {
                    cache_data_mut(m).len() == c
                }, None => false };
                if evicting {
                    let removed = {
                        let data = cache_data_mut(m);
                        if data.is_empty() { Value::Null } else { data.remove(0) }
                    };
                    let r_sym = cache_str_field(&removed, key1_name).unwrap_or_default();
                    let r_key2 = cache_str_field(&removed, key2_name).unwrap_or_default();
                    {
                        let hm = cache_dict_field_mut(m, "hashmap");
                        let now_empty = if let Some(Value::Dict(bd)) = hm.get_mut(&r_sym) {
                            let bd = Arc::make_mut(bd);
                            bd.shift_remove(&r_key2);
                            bd.is_empty()
                        } else { false };
                        // Drop the emptied outer bucket, else a stream of short-lived
                        // keys leaks one empty object per key forever (mirrors TS
                        // `delete this.hashmap[deleteKey]` when its last id is gone).
                        if now_empty { hm.shift_remove(&r_sym); }
                    }
                    // The evicted key2 leaves both update scopes; a single-scope
                    // poller never fires the other scope's clear, so decrement the
                    // counts here or they would report the evicted id forever.
                    if cache_seen_remove(m, "_seenUpdatesBySymbol", &r_sym, &r_key2) {
                        let nubs = cache_dict_field_mut(m, "_newUpdatesBySymbol");
                        if let Some(Value::Int(n)) = nubs.get(&r_sym).cloned() {
                            nubs.insert(r_sym.clone(), Value::Int(n - 1));
                        }
                    }
                    if cache_seen_remove(m, "_seenUpdatesAll", &r_sym, &r_key2) {
                        let all = cache_int_field(m, "_allNewUpdates");
                        cache_set_int(m, "_allNewUpdates", all - 1);
                    }
                }
                cache_data_mut(m).push(item_to_store);

                // Keyed caches count the distinct second-level keys (id / side)
                // seen per scope. Mirror ArrayCacheBySymbolById/BySymbolBySide
                // .append (base/ws/Cache.ts): symbol scope and global scope keep
                // independent seen-sets, each cleared only by its own poll.
                cache_apply_clear_all(m);
                if cache_take_symbol_clear(m, &symbol) {
                    cache_seen_clear(m, "_seenUpdatesBySymbol", &symbol);
                }
                let sz = cache_seen_add(m, "_seenUpdatesBySymbol", &symbol, &key2);
                cache_dict_field_mut(m, "_newUpdatesBySymbol").insert(symbol.clone(), Value::Int(sz));
                let before = cache_seen_size(m, "_seenUpdatesAll", &symbol);
                let after = cache_seen_add(m, "_seenUpdatesAll", &symbol, &key2);
                let all = cache_int_field(m, "_allNewUpdates");
                cache_set_int(m, "_allNewUpdates", all + (after - before));
            }
            _ => {}
        }
    }
}


pub(crate) fn cache_get_limit(target: &mut Value, symbol: Option<&str>, limit: Option<i64>) -> Option<i64> {
    let kind = cache_kind(target).unwrap_or_default();
    let symbol: Option<String> = symbol.map(String::from);
    if let Some(id) = cache_id_of(target) {
        return with_cache_cell(id, move |m| cache_get_limit_inner(m, &kind, symbol, limit));
    }
    if let Value::Dict(m_arc) = target {
        let m = Arc::make_mut(m_arc);
        cache_get_limit_inner(m, &kind, symbol, limit)
    } else {
        limit
    }
}

// Mirrors `ArrayCache.getLimit` (base/ws/Cache.ts). A `symbol` arg polls the
// symbol scope and arms its clear; `undefined` (Null) polls the global scope.
// The count is `undefined` only when the key was never seen — then the caller's
// `limit` passes through unclamped.
fn cache_get_limit_inner(m: &mut HashMap<String, Value>, kind: &str, symbol: Option<String>, limit: Option<i64>) -> Option<i64> {
    // `ArrayCacheByTimestamp` doesn't track per-symbol updates: both scopes
    // return `this.newUpdates` and arm a single global `clearUpdates` flag.
    if kind == "ArrayCacheByTimestamp" {
        let v = cache_int_field(m, "_newUpdates");
        cache_set_bool(m, "_clearUpdates", true);
        return Some(match limit { Some(l) => v.min(l), None => v });
    }
    let new_updates_value: Option<i64> = match &symbol {
        None => {
            cache_set_bool(m, "_clearAllUpdates", true);
            Some(cache_int_field(m, "_allNewUpdates"))
        }
        Some(sym) => {
            let v = match cache_dict_field_mut(m, "_newUpdatesBySymbol").get(sym.as_str()) {
                Some(Value::Int(n)) => Some(*n),
                _ => None,
            };
            cache_dict_field_mut(m, "_clearUpdatesBySymbol")
                .insert(sym.clone(), Value::Bool(true));
            v
        }
    };
    match (new_updates_value, limit) {
        (None,    _)       => limit,
        (Some(v), Some(l)) => Some(v.min(l)),
        (Some(v), None)    => Some(v),
    }
}

// ────────────────────────────────────────────────────────────────────────────
// WS order-book helpers — operate on the `Value::Dict` markers from
// `crate::pro::order_book`. Tag layout:
//   * `__bookKind`  ∈ {OrderBook, IndexedOrderBook, CountedOrderBook}
//   * `__sideKind`  ∈ {OrderBookSide, IndexedOrderBookSide,
//                      CountedOrderBookSide}  (carried under `bids`/`asks`)
// ────────────────────────────────────────────────────────────────────────────

fn as_f64(v: &Value) -> f64 {
    match v {
        Value::Float(f) => *f,
        Value::Int(n)   => *n as f64,
        Value::Str(s)   => s.parse().unwrap_or(0.0),
        _ => 0.0,
    }
}

/// Whether `v` is an order-book marker (carries `__bookKind`).
pub(crate) fn book_kind_of(v: &Value) -> bool { book_kind(v).is_some() }

fn book_kind(v: &Value) -> Option<String> {
    match v { Value::Dict(d) => match d.get("__bookKind") {
        Some(Value::Str(s)) => Some(s.to_string()), _ => None,
    }, _ => None }
}

// ────────────────────────────────────────────────────────────────────────────
// Shared book scalar-metadata store.
//
// Like side entries, an OrderBook's scalar fields must be shared across clones:
// WS handlers mutate a book pulled out of `self.orderbooks` (a COW clone) and
// expect the write visible on the next message — okx's per-message seqId nonce
// check reads the book's `nonce`, written inside `handle_order_book_message` on
// a clone. These fields live in a store keyed by a stable `__book_id`; bids/asks
// stay in the Dict (their entries are already shared via `__side_id`).

/// Scalar book fields that live in the shared meta store (not the Dict).
fn is_book_meta_key(k: &str) -> bool {
    matches!(k, "timestamp" | "datetime" | "nonce" | "symbol" | "checksum")
}

pub(crate) fn alloc_book_id() -> i64 {
    store_op(|s| {
        s.last_book_id += 1;
        let id = s.last_book_id;
        s.books.entry(id).or_default();
        id
    })
}

fn book_id_of(m: &HashMap<String, Value>) -> Option<i64> {
    match m.get("__book_id") { Some(Value::Int(n)) => Some(*n), _ => None }
}

fn book_meta_get(id: i64, k: &str) -> Value {
    let k = k.to_string();
    store_op(move |s| {
        s.books.get(&id).and_then(|b| b.meta.get(&k).cloned()).unwrap_or(Value::Null)
    })
}

pub(crate) fn book_meta_set(id: i64, k: &str, v: Value) {
    let k = k.to_string();
    store_op(move |s| { s.books.entry(id).or_default().meta.insert(k, v); });
}

fn book_meta_snapshot(id: i64) -> Vec<(String, Value)> {
    store_op(move |s| {
        s.books.get(&id)
            .map(|b| b.meta.iter().map(|(k, v)| (k.clone(), v.clone())).collect())
            .unwrap_or_default()
    })
}

// A JS `OrderBook` also carries a mutable `cache` array — venues that fetch a
// REST/`req` snapshot buffer live deltas into `orderbook.cache` while the
// snapshot is in flight (binance, htx, …). Like the sides/meta, the cache must
// be shared across clones: `orderbook.cache.push(msg)` transpiles to
// `append_to_array(get_value(&book, "cache"), msg)`, and get_value returns a COW
// clone. So `get_value(book, "cache")` returns a lightweight handle carrying
// `__book_cache_id`, and length/index/append/clear route through this store.

/// Build a cache handle for a book id (returned by `get_value(book, "cache")`).
fn book_cache_handle(id: i64) -> Value {
    let mut h = HashMap::new();
    h.insert("__book_cache_id".to_string(), Value::Int(id));
    Value::Dict(Arc::new(h))
}

fn book_cache_id_of(m: &HashMap<String, Value>) -> Option<i64> {
    match m.get("__book_cache_id") { Some(Value::Int(n)) => Some(*n), _ => None }
}

fn book_cache_push(id: i64, v: Value) {
    store_op(move |s| { s.books.entry(id).or_default().cache.push(v); });
}

fn book_cache_len(id: i64) -> usize {
    store_op(move |s| s.books.get(&id).map(|b| b.cache.len()).unwrap_or(0))
}

/// Length of a cache handle Dict's backing store, or None if `m` isn't a handle.
fn book_cache_len_of(m: &HashMap<String, Value>) -> Option<usize> {
    book_cache_id_of(m).map(book_cache_len)
}

/// If `m` is a tagged live-subscriptions snapshot, apply `client.subscriptions
/// [key] = val` to the live WS client and return true.
pub(crate) fn try_ws_subs_write(m: &HashMap<String, Value>, key: &str, val: &Value) -> bool {
    if key == "__ws_subs_url" { return false; }
    if let Some(Value::Str(url)) = m.get("__ws_subs_url") {
        crate::pro::ws_client::value_subs_insert(url, key, val.clone());
        return true;
    }
    false
}

/// If `m` is a tagged subscription dict (`__ws_sub_ref`), persist a field write
/// `subscription[key] = val` to the live WS client and return true.
fn try_ws_sub_field_write(m: &HashMap<String, Value>, key: &str, val: &Value) -> bool {
    if key == "__ws_sub_ref" { return false; }
    if let Some(Value::Str(subref)) = m.get("__ws_sub_ref") {
        crate::pro::ws_client::value_sub_field_write(subref, key, val.clone());
        return true;
    }
    false
}

/// Persist `sub[key] = val` on a tagged subscription dict to the live WS client and update `sub`.
pub(crate) fn ws_sub_field_insert(sub: &mut Value, key: &Value, val: Value) {
    if let Value::Dict(m) = sub {
        match key {
            Value::Str(k) => {
                try_ws_sub_field_write(m, k, &val);
                Arc::make_mut(m).insert(k.to_string(), val);
            }
            other => { Arc::make_mut(m).insert(other.to_string(), val); }
        }
    }
}

/// If `m` is a tagged live-subscriptions snapshot, apply `delete
/// client.subscriptions[key]` to the live WS client and return true.
pub(crate) fn try_ws_subs_remove(m: &HashMap<String, Value>, key: &str) -> bool {
    if let Some(Value::Str(url)) = m.get("__ws_subs_url") {
        crate::pro::ws_client::value_subs_remove(url, key);
        return true;
    }
    false
}

/// If `obj` is a cache handle, push `v` into its store and return true.
pub(crate) fn try_book_cache_push(obj: &Value, v: &Value) -> bool {
    if let Value::Dict(m) = obj {
        if let Some(id) = book_cache_id_of(m) { book_cache_push(id, v.clone()); return true; }
    }
    false
}

fn book_cache_at(id: i64, i: usize) -> Value {
    store_op(move |s| s.books.get(&id).and_then(|b| b.cache.get(i).cloned()).unwrap_or(Value::Null))
}

/// Replace a book's cache contents (from `book.cache = [...]`, usually to clear).
fn book_cache_set(id: i64, items: Vec<Value>) {
    store_op(move |s| { s.books.entry(id).or_default().cache = items; });
}

/// `safeDict(cache, key)`: dict entry on a cache marker by string key (`None` if absent or non-dict).
pub(crate) fn cache_dict_at(v: &Value, key: &str) -> Option<Dict> {
    if let Value::Dict(m) = v {
        if let Value::Dict(d) = <&HashMap<String, Value> as KeyRead>::read(&m.as_ref(), &Value::Str(key.to_owned().into())) { Some(d) } else { None }
    } else {
        None
    }
}
/// The entries of a ws cache handle as the list itself (`None` when `v` isn't a cache).
pub(crate) fn cache_entries(v: &Value) -> Option<List> {
    if let Value::Dict(m) = v {
        if let Some(id) = book_cache_id_of(m) {
            let items: Vec<Value> = store_op(move |s| s.books.get(&id).map(|b| b.cache.clone()).unwrap_or_default());
            return Some(Arc::new(items));
        }
        if m.contains_key("__cacheKind") {
            let items: Vec<Value> = cache_data_snapshot(m);
            return Some(Arc::new(items));
        }
    }
    None
}

/// If `m` is a shared book and `k` a meta key, write `v` to the book store and
/// return true (the caller should skip its own Dict insert); else false.
pub fn try_book_meta_write(m: &HashMap<String, Value>, k: &str, v: &Value) -> bool {
    if is_book_meta_key(k) {
        if let Some(id) = book_id_of(m) { book_meta_set(id, k, v.clone()); return true; }
    }
    // `book.cache = [...]` — replace the shared cache store (usually a clear).
    if k == "cache" {
        if let Some(id) = book_id_of(m) {
            let items = match v { Value::Arr(a) => a.as_ref().clone(), _ => Vec::new() };
            book_cache_set(id, items);
            return true;
        }
    }
    false
}

// ────────────────────────────────────────────────────────────────────────────
// Shared side backing store.
//
// In JS an `OrderBookSide` is a mutable object; the WS handlers routinely do
// `const bookside = book['asks']; storeDeltas(bookside, deltas)` where the
// helper mutates `bookside` in place and the change is visible through `book`.
// Our `Value` is copy-on-write (Arc), so cloning the side Dict and mutating the
// clone (the transpiled `handle_deltas(side.clone(), …)` shape) would lose the
// writes. To restore shared mutability we keep the side's `_entries` (and the
// indexed-side `hashmap`) OUTSIDE the Dict, in a global store keyed by a stable
// `__side_id` that survives cloning. All reads and writes go through the store,
// so every clone of a side Dict points at the same buffer — matching JS.
/// One order-book level. The price sort-key is stored inline so the bisect
/// reads it straight from the contiguous `entries` Vec instead of chasing a
/// per-level `Arc<Vec<Value>>` (the scattered-allocation cache cost L1nkus
/// flagged). `entry` keeps the full original level Value (extra columns, string
/// forms) so reads, checksums and serialization stay byte-identical.
struct Level {
    price: f64,   // raw price; the sort key (bids sort on -price)
    entry: Value, // the full [price, amount, …] level as delivered
}
#[derive(Default)]
struct SideCell {
    entries: Vec<Level>,
    hashmap: HashMap<String, Value>,
}


/// Allocate a fresh, empty side cell and return its id.
fn alloc_side_id() -> i64 {
    store_op(|s| {
        s.last_side_id += 1;
        let id = s.last_side_id;
        s.sides.insert(id, SideCell::default());
        id
    })
}

fn side_id_of(m: &HashMap<String, Value>) -> Option<i64> {
    match m.get("__side_id") { Some(Value::Int(n)) => Some(*n), _ => None }
}

/// Snapshot a side's entries (clone) — for read paths (indexing, length, JSON).
fn side_entries_view(m: &HashMap<String, Value>) -> Vec<Value> {
    match side_id_of(m) {
        Some(id) => store_op(move |s| s.sides.get(&id)
            .map(|c| c.entries.iter().map(|l| l.entry.clone()).collect()).unwrap_or_default()),
        // Legacy fallback: a side Dict that still carries an inline `_entries`.
        None => match m.get("_entries") { Some(Value::Arr(a)) => a.as_ref().clone(), _ => Vec::new() },
    }
}

pub(crate) fn side_entry_at(m: &HashMap<String, Value>, i: usize) -> Value {
    match side_id_of(m) {
        Some(id) => store_op(move |s| s.sides.get(&id)
            .and_then(|c| c.entries.get(i).map(|l| l.entry.clone())).unwrap_or(Value::Null)),
        None => match m.get("_entries") {
            Some(Value::Arr(a)) => a.get(i).cloned().unwrap_or(Value::Null), _ => Value::Null },
    }
}

fn side_entries_len(m: &HashMap<String, Value>) -> usize {
    match side_id_of(m) {
        Some(id) => store_op(move |s| s.sides.get(&id).map(|c| c.entries.len()).unwrap_or(0)),
        None => match m.get("_entries") { Some(Value::Arr(a)) => a.len(), _ => 0 },
    }
}

/// Hand `f` the side's cell in one store job. No-op if the side carries no
/// `__side_id`.
fn with_side_cell<R>(m: &HashMap<String, Value>, f: impl FnOnce(&mut SideCell) -> R) -> Option<R> {
    let id = side_id_of(m)?;
    Some(store_op(move |s| f(s.sides.entry(id).or_default())))
}

/// Snapshot a side marker's entries as a `Value` array, or `None` when
/// `v` is not a side marker (entries live in the shared side store).
pub(crate) fn side_entries_as_value(v: &Value) -> Option<Value> {
    match v {
        Value::Dict(d) if d.contains_key("__sideKind") => Some(Value::from(side_entries_view(d))),
        _ => None,
    }
}

/// `[price, amount]` for one level row (`Value::Arr`), coercing Str/Int/Float.
/// Returns `None` for a short/non-numeric row so it can be dropped.
fn row_price_amount(row: &Value) -> Option<[f64; 2]> {
    let r = match row { Value::Arr(a) => a, _ => return None };
    let num = |cell: Option<&Value>| -> f64 {
        match cell {
            Some(Value::Float(f)) => *f,
            Some(Value::Int(n)) => *n as f64,
            Some(Value::Str(s)) => s.parse().unwrap_or(f64::NAN),
            _ => f64::NAN,
        }
    };
    let p = num(r.first());
    let a = num(r.get(1));
    if p.is_nan() || a.is_nan() { None } else { Some([p, a]) }
}

/// Read a side marker's levels as `[price, amount]` pairs straight from the
/// shared side store — no intermediate `Value` list is materialised, so the
/// typed `OrderBook::from_value` decode reads the book without cloning every
/// level. Returns `None` when `v` is not a side marker (the caller then reads a
/// plain `Value::Arr`). NaN/short rows are dropped (not valid book levels).
pub(crate) fn side_price_amounts(v: &Value) -> Option<Vec<[f64; 2]>> {
    let d = match v {
        Value::Dict(d) if d.contains_key("__sideKind") => d,
        _ => return None,
    };
    let out = match side_id_of(d) {
        Some(id) => store_op(move |s| match s.sides.get(&id) {
            Some(cell) => cell.entries.iter().filter_map(|l| row_price_amount(&l.entry)).collect(),
            None => Vec::new(),
        }),
        None => match d.get("_entries") {
            Some(Value::Arr(a)) => a.iter().filter_map(row_price_amount).collect(),
            _ => Vec::new(),
        },
    };
    Some(out)
}

/// Build a fresh side marker Dict backed by a new (empty) shared cell.
pub(crate) fn make_side_marker(side_kind: &str, is_bid: bool, depth: i64) -> Value {
    let sid = alloc_side_id();
    let mut m = HashMap::new();
    m.insert("__sideKind".to_string(), Value::Str(side_kind.to_string().into()));
    m.insert("_isBid".to_string(),     Value::Bool(is_bid));
    m.insert("_depth".to_string(),     Value::Int(depth));
    m.insert("__side_id".to_string(),  Value::Int(sid));
    Value::Dict(Arc::new(m))
}

fn side_kind(v: &Value) -> Option<String> {
    match v { Value::Dict(d) => match d.get("__sideKind") {
        Some(Value::Str(s)) => Some(s.to_string()), _ => None,
    }, _ => None }
}

fn side_is_bid(m: &HashMap<String, Value>) -> bool {
    matches!(m.get("_isBid"), Some(Value::Bool(true)))
}

fn side_depth(m: &HashMap<String, Value>) -> usize {
    match m.get("_depth") {
        Some(Value::Int(n)) if *n > 0 => *n as usize,
        _ => usize::MAX / 2,
    }
}

fn level_price(entries: &[Level]) -> impl Fn(usize) -> f64 + '_ {
    move |i: usize| entries[i].price
}

fn bisect_left_by(len: usize, target: f64, is_bid: bool, get_price: impl Fn(usize) -> f64) -> usize {
    let mut lo = 0usize;
    let mut hi = len;
    while lo < hi {
        let mid = (lo + hi) / 2;
        let p = get_price(mid);
        let ip = if is_bid { -p } else { p };
        if ip < target { lo = mid + 1; } else { hi = mid; }
    }
    lo
}

fn delta_field<T>(d: &Value, idx: usize, parse: impl Fn(&Value) -> T, default: T) -> T {
    match d {
        Value::Arr(a) => match a.get(idx) { Some(v) => parse(v), None => default },
        _ => default,
    }
}

fn entry_id(entries: &[Level], i: usize) -> String {
    if let Value::Arr(a) = &entries[i].entry {
        if let Some(v) = a.get(2) {
            return match v {
                Value::Str(s) => s.to_string(),
                Value::Int(n) => n.to_string(),
                _ => String::new(),
            };
        }
    }
    String::new()
}

fn side_store_array(side: &Value, delta: Value) {
    let kind = side_kind(side).unwrap_or_default();
    let m = match side { Value::Dict(d) => d.as_ref(), _ => return };
    let is_bid = side_is_bid(m);
    with_side_cell(m, move |cell| cell_store_array(cell, &kind, is_bid, delta));
}

/// Replace the levels of `side` with the list rows of `deltas`, stored in order,
/// as one store job: a reader sees the old side or the new one, and the store lock
/// is not taken once per level. Without a list the side ends up empty.
pub(crate) fn side_load(side: &Value, deltas: &Value) {
    let m = match side { Value::Dict(d) => d.as_ref(), _ => return };
    let rows: &[Value] = match deltas { Value::Arr(a) => a, _ => &[] };
    let kind = side_kind(side).unwrap_or_default();
    let is_bid = side_is_bid(m);
    with_side_cell(m, move |cell| {
        cell.entries.clear();
        cell.hashmap.clear();
        for row in rows.iter() {
            if let Value::Arr(_) = row { cell_store_array(cell, &kind, is_bid, row.clone()); }
        }
    });
}

fn cell_store_array(cell: &mut SideCell, kind: &str, is_bid: bool, delta: Value) {
    match kind {
        "OrderBookSide" => {
            let price = delta_field(&delta, 0, as_f64, 0.0);
            let size  = delta_field(&delta, 1, as_f64, 0.0);
            let target = if is_bid { -price } else { price };
            let entries = &mut cell.entries;
            let idx = bisect_left_by(entries.len(), target, is_bid, level_price(entries));
            let matches_here = idx < entries.len()
                && (if is_bid { -entries[idx].price } else { entries[idx].price }) == target;
            if size != 0.0 {
                if matches_here {
                    entries[idx] = Level { price, entry: delta };
                } else {
                    entries.insert(idx, Level { price, entry: delta });
                }
            } else if matches_here {
                entries.remove(idx);
            }
        }
        "CountedOrderBookSide" => {
            let price = delta_field(&delta, 0, as_f64, 0.0);
            let size  = delta_field(&delta, 1, as_f64, 0.0);
            let count = delta_field(&delta, 2, as_f64, 0.0);
            // JS gates a counted store on `size && count`, but some venues drive
            // a counted book with no numeric count in slot 2 — bitget stores
            // `[price, size, [rawPrice, rawSize]]` (the raw pair, for checksums).
            // Only treat slot 2 as a count when it's actually a number; otherwise
            // gate on size alone so the entry stores.
            let has_count = matches!(&delta,
                Value::Arr(a) if matches!(a.get(2), Some(Value::Int(_)) | Some(Value::Float(_))));
            let store_it = if has_count { size != 0.0 && count != 0.0 } else { size != 0.0 };
            let target = if is_bid { -price } else { price };
            let entries = &mut cell.entries;
            let idx = bisect_left_by(entries.len(), target, is_bid, level_price(entries));
            let matches_here = idx < entries.len()
                && (if is_bid { -entries[idx].price } else { entries[idx].price }) == target;
            if store_it {
                if matches_here {
                    entries[idx] = Level { price, entry: delta };
                } else {
                    entries.insert(idx, Level { price, entry: delta });
                }
            } else if matches_here {
                entries.remove(idx);
            }
        }
        "IndexedOrderBookSide" => {
            let price_opt = match &delta {
                Value::Arr(a) => a.first().and_then(|v| match v {
                    Value::Float(f) => Some(*f),
                    Value::Int(n)   => Some(*n as f64),
                    _ => None,
                }),
                _ => None,
            };
            let size = delta_field(&delta, 1, as_f64, 0.0);
            let id = match &delta {
                Value::Arr(a) => match a.get(2) {
                    Some(Value::Str(s)) => s.to_string(),
                    Some(Value::Int(n)) => n.to_string(),
                    _ => String::new(),
                },
                _ => String::new(),
            };
            let mut index_price = price_opt.map(|p| if is_bid { -p } else { p });
            let old_price_opt = {
                match cell.hashmap.get(&id) {
                    Some(Value::Float(f)) => Some(*f),
                    Some(Value::Int(n))   => Some(*n as f64),
                    _ => None,
                }
            };
            if size != 0.0 {
                if let Some(old_price) = old_price_opt {
                    index_price = index_price.or(Some(old_price));
                    if Some(old_price) == index_price {
                        // Find slot by walking from bisect_left
                        let target = old_price;
                        let raw = if is_bid { -old_price } else { old_price };
                        let entries = &mut cell.entries;
                        let mut idx = bisect_left_by(entries.len(), target, is_bid, level_price(entries));
                        while idx < entries.len() && entry_id(entries, idx) != id { idx += 1; }
                        if idx < entries.len() { entries[idx] = Level { price: raw, entry: delta }; }
                        return;
                    }
                    // Different price — remove old slot
                    let target = old_price;
                    let entries = &mut cell.entries;
                    let mut old_idx = bisect_left_by(entries.len(), target, is_bid, level_price(entries));
                    while old_idx < entries.len() && entry_id(entries, old_idx) != id { old_idx += 1; }
                    if old_idx < entries.len() { entries.remove(old_idx); }
                }
                let target = match index_price { Some(p) => p, None => return };
                let raw = if is_bid { -target } else { target };
                // Insert sorted with secondary id tiebreaker
                let entries = &mut cell.entries;
                let mut idx = bisect_left_by(entries.len(), target, is_bid, level_price(entries));
                while idx < entries.len() {
                    let ip = if is_bid { -entries[idx].price } else { entries[idx].price };
                    if ip != target { break; }
                    if entry_id(entries, idx) >= id { break; }
                    idx += 1;
                }
                entries.insert(idx, Level { price: raw, entry: delta });
                cell.hashmap.insert(id, Value::Float(target));
            } else if let Some(old_price) = old_price_opt {
                // Delete by id
                let target = old_price;
                let entries = &mut cell.entries;
                let mut idx = bisect_left_by(entries.len(), target, is_bid, level_price(entries));
                while idx < entries.len() && entry_id(entries, idx) != id { idx += 1; }
                if idx < entries.len() { entries.remove(idx); }
                cell.hashmap.shift_remove(&id);
            }
        }
        _ => {}
    }
}

pub(crate) fn try_side_store_array(side: &Value, delta: Value) {
    if side_kind(side).is_some() { side_store_array(side, delta); }
}

pub(crate) fn side_clear(side: &Value) {
    let m = match side {
        Value::Dict(d) => d.as_ref(),
        _ => return,
    };
    if let Some(id) = side_id_of(m) {
        clear_side_cell(id);
    }
}

fn side_limit(side: &Value) {
    let m = match side { Value::Dict(d) => d.as_ref(), _ => return };
    let depth = side_depth(m);
    with_side_cell(m, move |cell| {
        if cell.entries.len() > depth { cell.entries.truncate(depth); }
    });
}

fn book_reseed_sides(book: &mut Value, snapshot: &Value) {
    let kind = book_kind(book).unwrap_or_default();
    let side_kind_str = match kind.as_str() {
        "IndexedOrderBook" => "IndexedOrderBookSide",
        "CountedOrderBook" => "CountedOrderBookSide",
        _                  => "OrderBookSide",
    };
    let bids_deltas = get_value_boxed(snapshot, &Value::Str("bids".into()));
    let asks_deltas = get_value_boxed(snapshot, &Value::Str("asks".into()));
    if let Value::Dict(book_arc) = book {
        let book_m = Arc::make_mut(book_arc);
        let depth = match book_m.get("_depth") {
            Some(Value::Int(n)) => *n,
            _ => i64::MAX / 2,
        };
        // Rebuild bids/asks. Reuse the existing side's `__side_id` (`side_load`
        // clears its cell) so repeated resets don't leak a fresh cell each time.
        for (side_key, deltas, is_bid) in [
            ("bids", &bids_deltas, true),
            ("asks", &asks_deltas, false),
        ] {
            let sid = match book_m.get(side_key) {
                Some(Value::Dict(d)) => match d.get("__side_id") {
                    Some(Value::Int(n)) => *n,
                    _ => alloc_side_id(),
                },
                _ => alloc_side_id(),
            };
            let mut m = HashMap::new();
            m.insert("__sideKind".to_string(),  Value::Str(side_kind_str.to_string().into()));
            m.insert("_isBid".to_string(),      Value::Bool(is_bid));
            m.insert("_depth".to_string(),      Value::Int(depth));
            m.insert("__side_id".to_string(),   Value::Int(sid));
            let side = Value::Map(m);
            side_load(&side, deltas);
            book_m.insert(side_key.to_string(), side);
        }
    }
}

pub(crate) fn book_limit(book: &mut Value) -> Value {
    if book_kind(book).is_none() { return book.clone(); }
    if let Value::Dict(arc) = book {
        let m = Arc::make_mut(arc);
        if let Some(side) = m.get_mut("bids") { side_limit(side); }
        if let Some(side) = m.get_mut("asks") { side_limit(side); }
    }
    book.clone()
}

pub(crate) fn book_reset(book: &mut Value, snapshot: Value) {
    if book_kind(book).is_none() { return; }
    book_reseed_sides(book, &snapshot);
    let id = match book { Value::Dict(d) => book_id_of(d), _ => None };
    if let Some(id) = id {
        let ts = match get_value_boxed(&snapshot, &Value::Str("timestamp".into())) {
            Value::Int(n)   => Some(n),
            Value::Float(f) => Some(f as i64),
            _ => None,
        };
        let dt = ts.and_then(|n| chrono::DateTime::<chrono::Utc>::from_timestamp_millis(n)
            .map(|t| t.to_rfc3339_opts(chrono::SecondsFormat::Millis, true)));
        book_meta_set(id, "timestamp", ts.map(Value::Int).unwrap_or(Value::Null));
        book_meta_set(id, "datetime",  dt.map(|s| Value::Str(s.into())).unwrap_or(Value::Null));
        book_meta_set(id, "nonce",     get_value_boxed(&snapshot, &Value::Str("nonce".into())));
        book_meta_set(id, "symbol",    get_value_boxed(&snapshot, &Value::Str("symbol".into())));
    }
}


pub(crate) fn book_set_meta(target: &mut Value, k: &str, v: Value) {
    if let Value::Dict(m) = &*target {
        if try_book_meta_write(m, k, &v) { return; }
    }
    if let Value::Dict(m) = target {
        Arc::make_mut(m).insert(k.to_string(), v);
    }
}

#[cfg(test)]
mod as_text_tests {
    use super::*;
    #[test]
    fn string_slot_reads_strings_and_numbers_as_text() {
        let table: [(Value, Option<&str>); 6] = [
            (Value::from("abc"), Some("abc")),
            (Value::Int(12345678), Some("12345678")),
            (Value::Float(7.0), Some("7")),
            (Value::Float(1.5), Some("1.5")),
            (Value::Null, None),
            (Value::Bool(true), None),
        ];
        for (v, want) in table.iter() { assert_eq!(v.as_text().as_deref(), *want); }
    }
}

#[cfg(test)]
mod json_int_precision_tests {
    use super::{Value, get_value_boxed};

    #[test]
    fn preserves_large_u64_ids_losslessly() {
        // 12345678901234567890 > i64::MAX but ≤ u64::MAX — must not round.
        let v: serde_json::Value = serde_json::from_str(r#"{"id": 12345678901234567890}"#).unwrap();
        let parsed = Value::from(v);
        let id = get_value_boxed(&parsed, &Value::Str("id".into()));
        assert_eq!(id, Value::Str("12345678901234567890".into()));
    }

    #[test]
    fn small_ints_stay_ints_floats_stay_floats() {
        let v: serde_json::Value = serde_json::from_str(r#"{"a": 42, "b": -7, "c": 1.5}"#).unwrap();
        let p = Value::from(v);
        assert_eq!(get_value_boxed(&p, &Value::Str("a".into())), Value::Int(42));
        assert_eq!(get_value_boxed(&p, &Value::Str("b".into())), Value::Int(-7));
        assert_eq!(get_value_boxed(&p, &Value::Str("c".into())), Value::Float(1.5));
    }
}

#[cfg(test)]
mod value_len_tests {
    use super::*;

    #[test]
    fn len_of_book_cache_handle_reports_backing_store() {
        // `typedBook.cache.length` lowers to `Value::len()` on the handle dict;
        // it must report the registry-backed store, not the handle's one key.
        let id = -424242; // private id, never handed out to a registered book
        let handle = book_cache_handle(id);
        assert_eq!(handle.len(), 0);
        book_cache_push(id, Value::Int(1));
        book_cache_push(id, Value::Int(2));
        assert_eq!(handle.len(), 2);
    }

    #[test]
    fn len_of_plain_dict_still_counts_keys() {
        let mut m = HashMap::new();
        m.insert("a".to_string(), Value::Int(1));
        m.insert("b".to_string(), Value::Int(2));
        assert_eq!(Value::Dict(Arc::new(m)).len(), 2);
    }

    #[test]
    fn store_serves_concurrent_writers() {
        // Every mutation is a job under the store's lock; concurrent callers
        // must neither lose a write nor deadlock on each other.
        let id = alloc_book_id();
        let mut hs = Vec::new();
        for _ in 0..4 {
            hs.push(std::thread::spawn(move || {
                for i in 0..64i64 { book_cache_push(id, Value::Int(i)); }
            }));
        }
        for h in hs { h.join().unwrap(); }
        assert_eq!(book_cache_len(id), 256);
    }

    #[test]
    fn store_panic_reaches_the_caller_and_leaves_the_store_usable() {
        let hit = std::panic::catch_unwind(|| {
            let _: () = store_op(|_s: &mut WsStateStore| panic!("boom"));
        })
        .is_err();
        assert!(hit);
        // The panic releases the lock; the store must keep serving.
        let id = alloc_book_id();
        book_cache_push(id, Value::Int(1));
        assert_eq!(book_cache_len(id), 1);
    }

    #[test]
    fn nested_store_op_panics_instead_of_deadlocking() {
        // A job must not re-enter the store: it would wait on its own lock.
        let hit = std::panic::catch_unwind(|| {
            store_op(|_s: &mut WsStateStore| { let _ = alloc_book_id(); });
        })
        .is_err();
        assert!(hit);
        // The store survives the rejected nesting and keeps serving.
        let id = alloc_book_id();
        book_cache_push(id, Value::Int(7));
        assert_eq!(book_cache_len(id), 1);
    }

    // Tasks that migrate between workers at every await, with panicking and
    // nested jobs among them: no write is lost, each task's writes stay in its
    // order, and a job's writes are seen together or not at all.
    #[test]
    fn store_keeps_order_and_whole_jobs_across_tokio_workers() {
        const TASKS: i64 = 8;
        const ROUNDS: i64 = 200;
        let shared = alloc_book_id();
        let pair = move |v: i64| move |s: &mut WsStateStore| {
            let meta = &mut s.books.entry(shared).or_default().meta;
            meta.insert("nonce".to_string(), Value::Int(v));
            meta.insert("checksum".to_string(), Value::Int(v));
        };
        store_op(pair(-1));
        let rt = tokio::runtime::Builder::new_multi_thread().worker_threads(4).build().unwrap();
        rt.block_on(async {
            let tasks: Vec<_> = (0..TASKS).map(|t| tokio::spawn(async move {
                let own = alloc_book_id();
                for i in 0..ROUNDS {
                    book_cache_push(own, Value::Int(i));
                    book_cache_push(shared, Value::Int(t * ROUNDS + i));
                    tokio::task::yield_now().await;
                    store_op(pair(t * ROUNDS + i));
                    if i % 50 == t {
                        assert!(std::panic::catch_unwind(|| store_op(|_s: &mut WsStateStore| -> () { panic!("boom") })).is_err());
                        assert!(std::panic::catch_unwind(|| store_op(|_s: &mut WsStateStore| alloc_book_id())).is_err());
                    }
                    let meta: HashMap<String, Value> = book_meta_snapshot(shared).into_iter().collect();
                    assert_eq!(meta["nonce"], meta["checksum"]);
                    assert_eq!(book_cache_len(own) as i64, i + 1);
                }
            })).collect();
            for t in tasks { t.await.unwrap(); }
        });
        let seen: Vec<i64> = store_op(move |s| s.books[&shared].cache.iter().filter_map(Value::as_i64).collect());
        assert_eq!(seen.len() as i64, TASKS * ROUNDS);
        for t in 0..TASKS {
            let own: Vec<i64> = seen.iter().copied().filter(|v| v / ROUNDS == t).collect();
            assert_eq!(own, (t * ROUNDS..(t + 1) * ROUNDS).collect::<Vec<i64>>());
        }
    }

    #[test]
    fn a_busy_feed_does_not_starve_other_callers() {
        use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering::Relaxed};
        const CALLS: usize = 20;
        static JOBS: AtomicUsize = AtomicUsize::new(0);
        static DONE: AtomicBool = AtomicBool::new(false);
        // Back-to-back jobs, bounded so that a starved caller fails instead of hanging.
        let feed = std::thread::spawn(|| while !DONE.load(Relaxed) && JOBS.load(Relaxed) < CALLS * 20 {
            store_op(|_s: &mut WsStateStore| std::thread::sleep(std::time::Duration::from_millis(1)));
            JOBS.fetch_add(1, Relaxed);
        });
        while JOBS.load(Relaxed) == 0 { std::thread::yield_now(); }
        for _ in 0..CALLS { alloc_book_id(); }
        let jobs = JOBS.load(Relaxed);
        DONE.store(true, Relaxed);
        feed.join().unwrap();
        assert!(jobs < CALLS * 10, "{jobs} jobs ran ahead of {CALLS} calls");
    }

    #[test]
    fn a_job_that_panics_keeps_its_earlier_writes() {
        let id = alloc_book_id();
        let hit = std::panic::catch_unwind(|| store_op(move |s: &mut WsStateStore| {
            s.books.entry(id).or_default().cache.push(Value::Int(1));
            if id > 0 { panic!("boom"); }
        }));
        assert_eq!(hit.unwrap_err().downcast_ref::<&str>(), Some(&"boom"));
        // Another thread takes the lock after the panic.
        assert_eq!(std::thread::spawn(move || book_cache_len(id)).join().unwrap(), 1);
    }
}

#[cfg(test)]
mod side_load_tests {
    use super::*;

    const KINDS: [&str; 3] = ["OrderBookSide", "CountedOrderBookSide", "IndexedOrderBookSide"];

    fn cell(n: u64) -> Value {
        match n % 11 {
            0 => Value::Null,
            1 => Value::Int(0),
            2 => Value::Float(0.0),
            3 => Value::from("NaN"),
            4 => Value::from("3"),
            5 => Value::from("x"),
            6 => Value::Float(2.5),
            k => Value::Int(k as i64 - 6),
        }
    }

    // Few distinct cells, so prices and ids repeat and sizes are often zero; short and non-list rows included.
    fn row(next: &mut impl FnMut() -> u64) -> Value {
        match next() % 12 {
            0 => Value::Null,
            1 => Value::Int(1),
            n => Value::from((0..n.min(3)).map(|_| cell(next())).collect::<Vec<Value>>()),
        }
    }

    // Entries with their sort keys, and the id index.
    fn state(side: &Value) -> String {
        let Value::Dict(m) = side else { panic!("not a side") };
        with_side_cell(m, |c| {
            let levels: Vec<String> = c.entries.iter().map(|l| format!("{:?} {:?}", l.price, l.entry)).collect();
            format!("{levels:?} {:?}", c.hashmap)
        }).unwrap()
    }

    #[test]
    fn one_job_load_matches_a_store_per_row() {
        let mut seed = 7u64;
        let mut next = || { seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407); seed >> 33 };
        for round in 0..120 {
            let rows: Vec<Value> = (0..round % 40).map(|_| row(&mut next)).collect();
            let later: Vec<Value> = (0..10).map(|_| row(&mut next)).collect();
            for kind in KINDS {
                for is_bid in [true, false] {
                    let loaded = make_side_marker(kind, is_bid, 100);
                    let stored = make_side_marker(kind, is_bid, 100);
                    side_load(&loaded, &Value::from(rows.clone()));
                    for r in rows.iter().filter(|r| matches!(r, Value::Arr(_))) { try_side_store_array(&stored, r.clone()); }
                    assert_eq!(state(&loaded), state(&stored), "{kind} bid={is_bid} {rows:?}");
                    // Deltas after the load find the same slots.
                    for r in &later { try_side_store_array(&loaded, r.clone()); try_side_store_array(&stored, r.clone()); }
                    assert_eq!(state(&loaded), state(&stored), "{kind} bid={is_bid} {rows:?} then {later:?}");
                }
            }
        }
    }

    #[test]
    fn load_accepts_a_missing_side_or_list() {
        let side = make_side_marker(KINDS[0], true, 100);
        for deltas in [Value::Null, Value::Int(1), Value::Map(HashMap::new()), Value::from(Vec::<Value>::new())] { side_load(&side, &deltas); }
        assert_eq!(side.len(), 0);
        // A reset without a list empties the side.
        side_load(&side, &Value::from(vec![Value::from(vec![Value::Int(1), Value::Int(1)])]));
        assert_eq!(side.len(), 1);
        side_load(&side, &Value::Null);
        assert_eq!(side.len(), 0);
        side_load(&Value::Null, &Value::from(vec![Value::from(vec![Value::Int(1), Value::Int(1)])]));
    }

    #[test]
    fn a_reset_replaces_both_sides() {
        let list = |prices: [i64; 2], size: i64| Value::from(prices.map(|p| Value::from(vec![Value::Int(p), Value::Int(size), Value::Int(p)])).to_vec());
        let snapshot = |bids: Value, asks: Value| Value::Map(HashMap::from_iter([("bids".to_string(), bids), ("asks".to_string(), asks)]));
        for kind in ["OrderBook", "CountedOrderBook", "IndexedOrderBook"] {
            let mut book = crate::pro::order_book::new_book(kind, snapshot(list([8, 7], 1), list([9, 10], 1)), Value::Null);
            // One old price stays with a new size, the others go.
            book.reset(snapshot(list([7, 6], 2), list([10, 11], 3)));
            for (key, prices, size) in [("bids", [7, 6], 2), ("asks", [10, 11], 3)] {
                assert_eq!(book.book_field(key).len(), 2, "{kind} {key}");
                let side = crate::pro::order_book::Side::of(book.book_field(key));
                for (i, p) in prices.into_iter().enumerate() {
                    let level = side.level(&Value::Int(i as i64));
                    assert_eq!((level.at_idx(0).as_f64(), level.at_idx(1).as_f64()), (Some(p as f64), Some(size as f64)), "{kind} {key}");
                }
            }
        }
    }

    #[test]
    fn a_reset_is_never_read_half_loaded() {
        let levels = |from: i64| Value::from((0..50).map(|i| Value::from(vec![Value::Int(from + i), Value::Int(1)])).collect::<Vec<Value>>());
        let mut snapshot = HashMap::new();
        snapshot.insert("bids".to_string(), levels(100));
        snapshot.insert("asks".to_string(), levels(200));
        let snapshot = Value::Map(snapshot);
        let mut book = crate::pro::order_book::new_book("OrderBook", snapshot.clone(), Value::Null);
        let sides = [book.book_field("bids"), book.book_field("asks")];
        let writer = std::thread::spawn(move || for _ in 0..200 { book.reset(snapshot.clone()); });
        while !writer.is_finished() {
            for side in &sides { assert_eq!(side.len(), 50, "half-loaded side"); }
        }
        writer.join().unwrap();
        for side in &sides { assert_eq!(side.len(), 50); }
    }
}

#[cfg(test)]
mod list_alias_parity_tests {
    // Typed list-alias forms (ral-tf / ral-uf printers) against the `Value` forms they replace; each source is built twice.
    use super::*;

    fn rows() -> Vec<Value> { vec![Value::Int(1), Value::Str("a".into()), Value::Null] }
    fn opt(k: u8) -> Option<List> { match k { 0 => Some(Arc::new(rows())), 1 => Some(Arc::new(Vec::new())), _ => None } }
    fn same(typed: &List, boxed: &Value) {
        assert_eq!(&Value::Arr(Arc::new(typed.to_vec())), boxed);
        assert_eq!(typed.len(), boxed.len());
        for i in 0..4 { assert_eq!(typed.read(&Value::Int(i)), boxed.read(&Value::Int(i))); }
    }

    #[test]
    fn opt_list_guarded_move_matches_value_alias() {
        for k in 0..3u8 {
            let mut boxed: Value = Value::from(vec![]);
            if opt(k).is_some() { boxed = opt(k).map_or(Value::Null, Value::Arr); }
            let mut typed: List = Arc::new(Vec::new());
            if opt(k).is_some() { typed = opt(k).unwrap_or_default(); }
            same(&typed, &boxed);
        }
    }

    #[test]
    fn opt_list_none_boxes_to_exactly_null() {
        assert!(matches!(opt(2).map_or(Value::Null, Value::Arr), Value::Null));
        assert_eq!(opt(0).map_or(Value::Null, Value::Arr), Value::from(rows()));
    }
}

#[cfg(test)]
mod self_write_read_parity_tests {
    // ral-wf: the native read of a literal map at a proven-string key (`m.get(k).cloned()`) against the runtime read.
    use super::*;
    use super::get_value_boxed as boxed_read;

    fn boxed_write(obj: &mut Value, key: &Value, val: Value) {
        if let (Value::Dict(m), Value::Str(k)) = (obj, key) {
            Arc::make_mut(m).insert(k.to_string(), val);
        }
    }

    fn literal() -> HashMap<String, Value> {
        let mut m = HashMap::new();
        m.insert("info".to_string(), Value::Null);
        m.insert("BTC".to_string(), Value::Str("x".into()));
        m.insert("n".to_string(), Value::Int(3));
        m
    }

    #[test]
    fn native_get_matches_runtime_read_for_present_missing_and_wrong_kind() {
        for key in ["BTC", "n", "info", "ETH", ""] {
            let k = Value::Str(key.into());
            let typed = literal();
            let boxed = Value::Dict(Arc::new(literal()));
            let native = typed.get(k.as_str().unwrap_or("")).cloned().unwrap_or(Value::Null);
            assert_eq!(native, boxed_read(&boxed, &k));
        }
    }

    #[test]
    fn native_insert_after_read_matches_runtime_write() {
        let k = Value::Str("BTC".into());
        let mut typed = literal();
        let mut boxed = Value::Dict(Arc::new(literal()));
        let read = typed.get(k.as_str().unwrap_or("")).cloned().unwrap_or(Value::Null);
        typed.insert("BTC".to_string(), read);
        let again = boxed_read(&boxed, &k);
        boxed_write(&mut boxed, &k, again);
        assert_eq!(Value::Dict(Arc::new(typed)), boxed);
    }

    // ral-xf: `let e = m.get(k..)..; <push on e>; if let Some(__k) = k.as_str() { m.insert(__k.to_string(), e) }` (the
    // write-back of a typed literal map) against boxed read + insert write-back, for a present list, a missing
    // key, a wrong-kind value and Null / Int keys.
    #[test]
    fn typed_write_back_matches_dict_insert() {
        let keys = [Value::Str("BTC".into()), Value::Str("ETH".into()), Value::Str("n".into()), Value::Null, Value::Int(1)];
        for k in keys {
            let mut typed = literal();
            typed.insert("BTC".to_string(), Value::from(vec![Value::Int(1)]));
            let mut boxed = Value::Dict(Arc::new(literal()));
            boxed_write(&mut boxed, &Value::Str("BTC".into()), Value::from(vec![Value::Int(1)]));
            let mut e = typed.get(k.as_str().unwrap_or("")).cloned().unwrap_or(Value::Null);
            if let Value::Arr(__a) = &mut e { Arc::make_mut(__a).push(Value::Int(2)); }
            if let Some(__k) = k.as_str() { typed.insert(__k.to_string(), e); }
            let mut b = boxed_read(&boxed, &k);
            if let Value::Arr(__a) = &mut b { Arc::make_mut(__a).push(Value::Int(2)); }
            boxed_write(&mut boxed, &k, b);
            assert_eq!(Value::Dict(Arc::new(typed)), boxed);
        }
    }

    // ral-xf: `m[k].push(v)` on a literal map (`if let Some(__k) = k.as_str() { if let Value::Arr(__a) =
    // m.entry(..).or_insert_with(empty) { push } }`) and a `symbol` key read against get_value
    // (no __book_id in a literal), for a present list, a missing key, a wrong-kind (Int) value and Null / Int keys.
    #[test]
    fn typed_entry_push_and_symbol_key_match_runtime() {
        let keys = [Value::Str("BTC".into()), Value::Str("ETH".into()), Value::Str("n".into()), Value::Str("symbol".into()), Value::Null, Value::Int(1)];
        for k in keys {
            let mut baseline = literal();
            baseline.insert("BTC".to_string(), Value::from(vec![Value::Int(1)]));
            let mut typed = baseline.clone();
            if let Some(__k) = k.as_str() { if let Value::Arr(__a) = typed.entry(__k.to_string()).or_insert_with(|| Value::Array(Vec::new())) { Arc::make_mut(__a).push(Value::Int(2)); } }
            let boxed = Value::Dict(Arc::new(typed.clone()));
            assert_eq!(typed.get(k.as_str().unwrap_or("")).cloned().unwrap_or(Value::Null), boxed_read(&boxed, &k));
            match k.as_str() {
                Some("BTC") => assert_eq!(typed.get("BTC"), Some(&Value::from(vec![Value::Int(1), Value::Int(2)]))),
                Some("ETH") | Some("symbol") => assert_eq!(typed.get(k.as_str().unwrap()), Some(&Value::from(vec![Value::Int(2)]))),
                _ => assert_eq!(typed, baseline),
            }
        }
    }
}

#[cfg(test)]
mod typed_counter_write_back_tests {
    // ral-zf: an `i64` loop counter keys the bind and the ccxt write-back as `&Value::Int(i)`; the `Value` counter held
    // that same `Int`. Same helpers, same key: identical for in-range, out-of-range and negative indexes.
    use super::*;

    fn boxed_write(obj: &mut Value, key: &Value, val: Value) {
        match (obj, key) {
            (Value::Dict(m), Value::Str(k)) => { Arc::make_mut(m).insert(k.to_string(), val); }
            (Value::Arr(a), Value::Int(i)) => {
                let idx = *i as usize;
                let a = Arc::make_mut(a);
                if idx < a.len() { a[idx] = val; }
            }
            _ => {}
        }
    }

    fn rows() -> Value {
        let mut m = HashMap::new();
        m.insert("id".to_string(), Value::Int(1));
        Value::from(vec![Value::Dict(Arc::new(m)), Value::Int(7), Value::Null])
    }

    fn tag(rows: &mut Value, key: &Value) {
        let mut entry = get_value_boxed(rows, key);
        boxed_write(&mut entry, &Value::Str("page".into()), Value::Int(1));
        boxed_write(rows, key, entry);
    }

    #[test]
    fn typed_counter_key_matches_value_counter() {
        for n in [0i64, 1, 2, 3, 99, -1, i64::MIN] {
            let counter = Value::Int(n);
            let mut boxed = rows();
            tag(&mut boxed, &counter);
            let mut typed = rows();
            tag(&mut typed, &Value::Int(n));
            assert_eq!(typed, boxed);
        }
    }
}

#[cfg(test)]
mod nested_slot_insert_tests {
    // ral-40f: `p['params']['k'] = v` on a typed params slot takes the first hop in place on the `Dict`
    // (`entry(..).or_insert(Value::Null)`), the write stays `add_element_to_object`; the `Value` local printed
    // `add_element_to_object(get_value_mut(&mut p, "params"), "k", v)`. Same map for a missing inner key, a `Null`
    // inner, a wrong-kind inner and a map inner.
    use super::*;

    fn boxed_write(obj: &mut Value, key: &Value, val: Value) {
        if let (Value::Dict(m), Value::Str(k)) = (obj, key) {
            Arc::make_mut(m).insert(k.to_string(), val);
        }
    }

    fn boxed_hop<'a>(obj: &'a mut Value, key: &Value) -> &'a mut Value {
        match (obj, key) {
            (Value::Dict(m), Value::Str(k)) => Arc::make_mut(m).entry(k.to_string()).or_insert(Value::Null),
            (other, _) => other,
        }
    }

    fn slot(inner: Option<Value>) -> Dict {
        let mut m = HashMap::new();
        m.insert("a".to_string(), Value::Int(1));
        if let Some(v) = inner { m.insert("params".to_string(), v); }
        Arc::new(m)
    }

    fn typed(mut p: Dict, v: Value) -> Dict {
        boxed_write(std::sync::Arc::make_mut(&mut p).entry("params".to_string()).or_insert(Value::Null), &Value::Str("k".into()), v);
        p
    }

    fn boxed(p: Dict, v: Value) -> Value {
        let mut b = Value::Dict(p);
        boxed_write(boxed_hop(&mut b, &Value::Str("params".into())), &Value::Str("k".into()), v);
        b
    }

    fn inner(n: usize) -> Option<Value> {
        match n { 0 => None, 1 => Some(Value::Null), 2 => Some(Value::Int(5)), 3 => Some(Value::Str("s".into())), 4 => Some(Value::from(vec![Value::Int(1)])), _ => Some(Value::Dict(slot(None))) }
    }

    #[test]
    fn typed_nested_insert_matches_helper_chain() {
        for n in 0..6 {
            assert_eq!(Value::Dict(typed(slot(inner(n)), Value::Str("v".into()))), boxed(slot(inner(n)), Value::Str("v".into())));
        }
    }
}

#[cfg(test)]
mod live_snapshot_symbols_tests {
    // ral-40j: a live-test snapshot must read `symbols` off the Core after
    // `set_markets`; the empty typed list copied by `to_value()` shadowed it
    // (89 venues failed loadMarkets `symbolsLength > 0` on PR 31136).
    use super::*;
    use crate::exchange::{BaseCore, Exchange};

    thread_local! {
        static CORE_SYMBOLS: std::cell::RefCell<List> = std::cell::RefCell::new(Arc::new(Vec::new()));
    }
    fn lookup(_id: &str, key: &str) -> Option<Value> {
        if key == "symbols" { Some(CORE_SYMBOLS.with(|c| Value::Arr(Arc::clone(&c.borrow())))) } else { None }
    }
    fn market(symbol: &str, id: &str) -> Value {
        let (base, quote) = symbol.split_once('/').unwrap();
        let mut m = HashMap::new();
        for (k, v) in [("id", id), ("symbol", symbol), ("base", base), ("quote", quote), ("baseId", base), ("quoteId", quote), ("type", "spot")] {
            m.insert(k.to_string(), Value::Str(v.to_string().into()));
        }
        m.insert("spot".to_string(), Value::Bool(true));
        Value::Map(m)
    }
    // the harness snapshot of a Core: `__live_id`, minus `strip`
    fn snapshot(core: &BaseCore, strip: &[&str]) -> Value {
        let mut snap = core.to_value();
        if let Value::Dict(m) = &mut snap {
            let m = Arc::make_mut(m);
            for k in strip { m.shift_remove(*k); }
            m.insert("__live_id".to_string(), Value::Str("venue".into()));
        }
        snap
    }

    #[test]
    fn symbols_non_empty_after_set_markets_and_readable_through_live_snapshot() {
        use crate::exchange_generated::ExchangeBase;
        set_live_lookup(lookup);
        let mut core = BaseCore::new(Exchange::new(None));
        let live = snapshot(&core, LIVE_SNAPSHOT_STRIPPED_KEYS);
        // the pre-load copy: the typed field is an empty list, not null
        let stale = snapshot(&core, &[]);
        assert!(matches!(get_value_boxed(&stale, &Value::Str("symbols".into())), Value::Arr(ref a) if a.is_empty()));
        core.set_markets(Value::from(vec![market("BTC/USDT", "btcusdt"), market("ETH/USDT", "ethusdt")]), &[]);
        assert_eq!(core.symbols.len(), 2, "set_markets fills the typed symbols list");
        CORE_SYMBOLS.with(|c| *c.borrow_mut() = Arc::clone(&core.symbols));
        assert_eq!(get_value_boxed(&live, &Value::Str("symbols".into())).len(), 2, "the live snapshot reads the Core's symbols");
        // a snapshot that kept the pre-load copy still answers the empty list
        assert_eq!(get_value_boxed(&stale, &Value::Str("symbols".into())).len(), 0);
    }
}

#[cfg(test)]
mod opt_dict_merge_operand_tests {
    use super::*;

    // the optional dict local `x` (None / Some(map)) beside the boxed operand the Value local held for it
    fn map(k: u8) -> HashMap<String, Value> {
        let mut m = HashMap::new();
        if k >= 1 { m.insert("a".to_string(), Value::Int(1)); }
        if k >= 2 { m.insert("b".to_string(), Value::Null); }
        m
    }
    fn head(k: u8) -> Value {
        match k { 0 => Value::Null, 1 => Value::Map(HashMap::new()), 2 => Value::Map(map(2)), _ => Value::from(vec![Value::Int(1)]) }
    }
    fn merged(op: impl MergeOperands) -> Vec<(String, Value)> {
        let mut out = Vec::new();
        op.for_each_map(|m| for (k, v) in m.iter() { out.push((k.to_string(), v.to_owned())) });
        out
    }

    #[test]
    fn none_merges_as_null_and_some_as_its_map() {
        // None vs Null; Some(empty) / Some(map) vs the boxed map
        for k in 0..=2u8 {
            let typed: Option<Dict> = if k == 0 { None } else { Some(Arc::new(map(k - 1))) };
            let boxed: Value = if k == 0 { Value::Null } else { Value::Map(map(k - 1)) };
            assert_eq!(merged(&[&typed]), merged(&[boxed]), "case {}", k);
        }
    }

    #[test]
    fn extend_result_is_unchanged_for_every_head() {
        // wrong-kind peers (Null / list heads) and map heads: `extend` answers the same map either way
        let ex = |h: Value, op: &[Value]| { let mut out = h.into_head(); op.for_each_map(|m| for (k, v) in m.iter() { out.insert(k.to_string(), v.to_owned()); }); Value::Map(out) };
        let ex_opt = |h: Value, op: &Option<Dict>| { let mut out = h.into_head(); (&[op]).for_each_map(|m| for (k, v) in m.iter() { out.insert(k.to_string(), v.to_owned()); }); Value::Map(out) };
        for h in 0..=3u8 {
            for k in 0..=2u8 {
                let typed: Option<Dict> = if k == 0 { None } else { Some(Arc::new(map(k))) };
                let boxed: Value = if k == 0 { Value::Null } else { Value::Map(map(k)) };
                assert_eq!(ex_opt(head(h), &typed), ex(head(h), &[boxed]), "head {} operand {}", h, k);
            }
        }
    }

    #[test]
    fn some_is_lent_without_a_copy() {
        let d: Dict = Arc::new(map(2));
        let x: Option<Dict> = Some(Arc::clone(&d));
        let mut seen = std::ptr::null();
        (&[&x]).for_each_map(|m| seen = m as *const _);
        assert_eq!(seen, Arc::as_ptr(&d));
        let mut ops = Vec::new();
        (&[&x]).for_each_operand(|v| ops.push(v));
        assert_eq!(ops, vec![Value::Dict(d)]);
        let none: Option<Dict> = None;
        let mut nops = Vec::new();
        (&[&none]).for_each_operand(|v| nops.push(v));
        assert_eq!(nops, vec![Value::Null]);
    }
}

#[cfg(test)]
mod reader_default_split_tests {
    // ral-41d: a reader whose default is another reader (or an `i64` / `String` expression) prints that default into a
    // typed temp first and hands it on as `Value::from(tmp)`. The nested reader answers `Str|Null` (`Int|Null`), so the
    // native read and the box give back the very `Value` the nested reader handed the outer one before.
    use super::*;

    fn nested(k: u8) -> Value {
        match k {
            0 => Value::Null, 1 => Value::Str("".into()), 2 => Value::Str("l2Vault".into()),
            3 => Value::Str(Cow::Owned("0xabc".to_string())), 4 => Value::Int(0), 5 => Value::Int(-7), _ => Value::Int(i64::MAX),
        }
    }

    #[test]
    fn typed_temp_boxes_back_to_the_nested_value() {
        for k in 0..=6u8 {
            let held = nested(k);
            let typed = if k < 4 { Value::from(nested(k).as_str().map(str::to_owned)) } else { Value::from(nested(k).as_i64()) };
            assert_eq!(typed, held, "{:?}", held);
        }
    }

    #[test]
    fn ral43c_value_key_typed_keys_read_like_the_boxed_key() {
        let mut m = HashMap::new();
        m.insert("a".to_string(), Value::Int(1));
        m.insert("2".to_string(), Value::Int(7));
        let d = Value::Dict(Arc::new(m));
        let l = Value::Arr(Arc::new(vec![Value::Int(10), Value::Int(11), Value::Int(12)]));
        fn read_key(obj: &Value, key: impl ValueKey) -> Value { key.with_key(|kv| get_value_boxed(obj, kv)) }
        for (obj, k) in [(&d, "a"), (&d, "zz"), (&d, "2"), (&l, "1"), (&l, "x")] {
            let boxed = get_value_boxed(obj, &Value::Str(k.into()));
            assert_eq!(read_key(obj, k), boxed);
            assert_eq!(read_key(obj, Some(k)), boxed);
        }
        // a None key reads exactly as the boxed Null key
        assert_eq!(read_key(&d, None::<&str>), get_value_boxed(&d, &Value::Null));
        assert_eq!(read_key(&l, None::<&str>), get_value_boxed(&l, &Value::Null));
        let s: Option<String> = Some("a".into());
        assert_eq!(read_key(&d, s.as_deref()), Value::Int(1));
    }

    #[test]
    fn ral43c_extend_head_option_dict() {
        let mut m = HashMap::new();
        m.insert("a".to_string(), Value::Int(1));
        let d: Dict = Arc::new(m);
        let some: Option<Dict> = Some(Arc::clone(&d));
        // lent: the shared map is copied, the local keeps it
        let h = ExtendHead::into_head(&some);
        assert_eq!(h.get("a"), Some(&Value::Int(1)));
        assert!(some.is_some());
        // owned: same keys as the boxed head
        let boxed = ExtendHead::into_head(Value::Dict(Arc::clone(&d)));
        assert_eq!(ExtendHead::into_head(some), boxed);
        // None merges nothing, exactly as the boxed Null head
        let none: Option<Dict> = None;
        assert!(ExtendHead::into_head(&none).is_empty());
        assert!(ExtendHead::into_head(none).is_empty());
        assert_eq!(ExtendHead::into_head(Value::Null), HashMap::new());
    }

    #[test]
    fn i64_expression_default_boxes_to_the_int_the_helper_added() {
        for (a, b) in [(0i64, 7776000i64), (1_700_000_000, 7776000), (-5, 5)] {
            let helper = match (&Value::Int(a), &Value::Int(b)) { (Value::Int(x), Value::Int(y)) => Value::Int(x + y), _ => Value::Null };
            assert_eq!(Value::from(a + b), helper);
        }
    }
}

#[cfg(test)]
mod omit_opt_dict_source_tests {
    use super::*;
    fn omit(obj: impl OmitSource, keys: impl OmitKeys) -> Value {
        match obj.into_operand() {
            Value::Dict(mut m) => { let mm = Arc::make_mut(&mut m); keys.for_each_key(|k| { mm.shift_remove(k); }); Value::Dict(m) }
            other => other,
        }
    }
    #[test]
    fn none_passes_null_through() {
        let p: Option<Dict> = None;
        assert!(matches!(omit(&p, &["a"]), Value::Null));
        assert!(!matches!(omit(p, &["a"]), Value::Dict(_)));
    }
    #[test]
    fn some_drops_keys_and_keeps_the_lent_map() {
        let mut m = HashMap::new();
        m.insert("a".to_string(), Value::Int(1));
        m.insert("b".to_string(), Value::Int(2));
        let p: Option<Dict> = Some(Arc::new(m));
        let Value::Dict(out) = omit(&p, &["a"]) else { panic!("map") };
        assert!(out.get("a").is_none());
        assert!(matches!(out.get("b"), Some(Value::Int(2))));
        assert!(matches!(p.as_ref().and_then(|x| x.get("a")), Some(Value::Int(1))));
        let Value::Dict(moved) = omit(p, Value::Str("b".into())) else { panic!("map") };
        assert!(moved.get("b").is_none() && moved.get("a").is_some());
    }
}

#[cfg(test)]
mod zero_clone_arg_and_container_tests {
    use super::*;

    #[test]
    fn at_idx_handles_bounds_negative_and_non_arrays() {
        let arr = Value::from(vec![Value::Int(10), Value::Str("ok".into())]);
        assert_eq!(arr.at_idx(0), &Value::Int(10));
        assert_eq!(arr.at_idx(1), &Value::Str("ok".into()));
        assert_eq!(arr.at_idx(-1), &NULL);
        assert_eq!(arr.at_idx(2), &NULL);
        assert_eq!(Value::Int(5).at_idx(0), &NULL);
    }

    #[test]
    fn container_traits_cover_borrowed_and_owned_maps_and_lists() {
        let list: List = Arc::new(vec![Value::Int(7)]);
        let opt_list_ref: Option<&List> = Some(&list);
        let none_list_ref: Option<&List> = None;
        assert_eq!(Value::from(opt_list_ref), Value::Arr(Arc::clone(&list)));
        assert_eq!(Value::from(none_list_ref), Value::Null);
        assert_eq!(KeyRead::read(&opt_list_ref, &Value::Int(0)), Value::Int(7));
        assert_eq!(KeyRead::read(&none_list_ref, &Value::Int(0)), Value::Null);
        assert!(!Rows::absent(&opt_list_ref));
        assert!(Rows::absent(&none_list_ref));

        let mut map = HashMap::new();
        map.insert("k".to_string(), Value::Int(1));
        assert!(!Rows::absent(&(&map)));
        assert_eq!(OmitSource::into_operand(&map), Value::from(serde_json::json!({"k": 1})));
        let dict_head = ExtendHead::into_dict_head(map);
        assert_eq!(dict_head.get("k"), Some(&Value::Int(1)));

        let vec_rows = vec![Value::Int(1), Value::Int(2)];
        assert!(!Rows::absent(&(&vec_rows)));
        assert_eq!(Rows::rows(vec_rows).len(), 2);
    }

    #[test]
    fn arg_extraction_helpers_and_params_from_arg() {
        let mut m = HashMap::new();
        m.insert("a".to_string(), Value::Int(1));
        let d: Dict = Arc::new(m);
        let l: List = Arc::new(vec![Value::Int(65)]);
        let empty_d: Dict = Dict::default();
        let args = [Value::Dict(Arc::clone(&d)), Value::Arr(Arc::clone(&l)), Value::Dict(empty_d), Value::Null];
        let refs: Vec<&Value> = args.iter().collect();

        assert_eq!(arg_ref(&args, 0).at("a"), &Value::Int(1));
        assert_eq!(arg_ref(&args, 9), &NULL);
        assert_eq!(arg_ref_ref(&refs, 0).at("a"), &Value::Int(1));
        assert_eq!(arg_val(&args, 9), Value::Null);
        assert_eq!(arg_val_ref(&refs, 1), Value::Arr(Arc::clone(&l)));
        assert!(Arc::ptr_eq(&arg_dict(&args, 0), &d));
        assert!(Arc::ptr_eq(&arg_dict_ref(&refs, 0), &d));
        assert!(arg_opt_dict(&args, 1).is_none());
        assert!(arg_opt_dict_ref(&refs, 3).is_none());
        assert!(Arc::ptr_eq(&arg_list(&args, 1), &l));
        assert!(Arc::ptr_eq(&arg_list_ref(&refs, 1), &l));
        assert!(arg_opt_list(&args, 0).is_none());
        assert_eq!(arg_bytes(&args, 1), Bytes(Arc::clone(&l)));
        assert_eq!(arg_bytes_ref(&refs, 1), Bytes(Arc::clone(&l)));
        assert!(arg_opt_bytes(&args, 0).is_none());
        assert!(arg_opt_bytes_ref(&refs, 9).is_none());

        let p0 = crate::Params::from_arg(&args, 0);
        assert_eq!(p0.len(), 1);
        assert!(crate::Params::from_arg(&args, 2).is_empty());
        assert!(crate::Params::from_arg(&args, 3).is_empty());
        assert!(crate::Params::from_arg(&args, 9).is_empty());
    }
}
