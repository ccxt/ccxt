// CCXT-pro Cache types — Value-shaped facades.
//
// Reflects the TS classes (`ArrayCache`, `ArrayCacheByTimestamp`,
// `ArrayCacheBySymbolById`, `ArrayCacheBySymbolBySide`) into Rust as
// unit-struct factories that return `Value::Dict` "marker maps". The
// marker carries a `__cacheKind` tag, an optional `maxSize` cap, an
// ordered `_data` Vec for the rolling buffer, plus per-class
// bookkeeping fields (`_hashmap`, `_new_updates_by_symbol`, …).
//
// All append/clear/getLimit/length/indexing logic lives in
// `Value::*` methods (see `value.rs` and `runtime.rs`) — the
// transpiled tests in `rust/tests/base_ws/test.cache.rs` call those
// methods directly on the Value-typed locals the transpiler emits
// (`cache.append(...)`, `cache.get_limit(...)`, `cache.clear()`,
// `cache[i]`, `get_array_length(&cache)`).

use crate::Value;
use indexmap::IndexMap;

/// Cache kind tag stored at `__cacheKind` inside the marker map.
/// Drives the dispatch in `Value::append`.
pub const KIND_ARRAY_CACHE:              &str = "ArrayCache";
pub const KIND_ARRAY_CACHE_BY_TIMESTAMP: &str = "ArrayCacheByTimestamp";
pub const KIND_ARRAY_CACHE_BY_SYMBOL_ID: &str = "ArrayCacheBySymbolById";
pub const KIND_ARRAY_CACHE_BY_SYMBOL_SIDE: &str = "ArrayCacheBySymbolBySide";
// Prediction-market cache: like BySymbolById but keys the outer bucket on
// `outcome` (several outcomes of one market can share an order id), so it needs
// a distinct tag or the append dispatch merges two outcomes into one row.
pub const KIND_ARRAY_CACHE_BY_OUTCOME_ID: &str = "ArrayCacheByOutcomeById";

/// Builds the marker `Value::Dict` backed by a typed `CacheCell` in `WsStateStore`.
fn new_marker(kind: &'static str, max_size: Value) -> Value {
    let cap = match &max_size {
        Value::Int(n) if *n > 0 => Some(*n as usize),
        _ => None,
    };
    let id = crate::value::alloc_cache_id(kind, cap);
    let mut m = IndexMap::with_capacity(3);
    m.insert("__cacheKind".to_string(), Value::Str(kind.into()));
    m.insert("__cache_id".to_string(), Value::Int(id));
    m.insert("maxSize".to_string(), max_size);
    Value::Map(m)
}

// ─── typed handle ─────────────────────────────────────────────────────────

/// A ws cache built by one of the factories below. It always holds a marker dict
/// (`__cacheKind` + `__cache_id`); clones share the rolling buffer through the id.
#[derive(Debug, Clone, PartialEq)]
pub struct Cache(Value);

impl Cache {
    pub fn from_ref(v: &Value) -> Option<Cache> { if crate::value::cache_kind_of(v) { Some(Cache(v.clone())) } else { None } }
    pub fn append(&mut self, item: impl Into<Value>) { crate::value::cache_append(&mut self.0, item.into()) }
    pub fn get_limit(&mut self, symbol: Option<&str>, limit: Option<i64>) -> Option<i64> { crate::value::cache_get_limit(&mut self.0, symbol, limit) }
    pub fn clear(&mut self) { crate::value::cache_clear(&mut self.0) }
    /// The bucket index snapshot: always a map.
    pub fn hashmap(&self) -> crate::value::Dict { crate::value::cache_hashmap(&self.0) }
    /// `cache.hashmap[symbol][key] = item`: persist an updated row back into the shared cache store.
    pub fn put_hashmap(&self, symbol: Option<&str>, key: Option<&str>, item: impl Into<Value>) {
        if let (Some(sym), Some(k)) = (symbol, key) { crate::value::cache_hashmap_put(&self.0, sym, k, item.into()); }
    }
    /// `cache.length`: the rolling buffer's size (`Value::len` unwraps the marker).
    pub fn size(&self) -> i64 { self.0.len() as i64 }
    /// `cache[i]`: the i-th row of the rolling buffer; a negative or out-of-range index reads `Null`.
    pub fn row(&self, i: i64) -> Value { if i < 0 { Value::Null } else { crate::value::cache_row(&self.0, i as usize) } }
    /// `safeDict(cache, key)`: dict entry on the cache marker by string key (`None` if absent or non-dict).
    pub fn dict_at(&self, key: &str) -> Option<crate::value::Dict> { crate::value::cache_dict_at(&self.0, key) }
}

impl From<Cache> for Value { fn from(c: Cache) -> Value { c.0 } }
/// The shared marker (an Arc bump, as `From<&List>` lends a list); a `Cache` always holds a `Dict`.
impl From<&Cache> for Value { fn from(c: &Cache) -> Value { if let Value::Dict(d) = &c.0 { Value::Dict(std::sync::Arc::clone(d)) } else { Value::Null } } }
impl From<Option<Cache>> for Value { fn from(c: Option<Cache>) -> Value { c.map_or(Value::Null, |c| c.0) } }
/// A resolved watch value: a cache marker is that cache, anything else is no cache (`Value::get_limit` answered
/// `limit` and the `Rows` readers took it as rows, exactly as `CacheSlot` / `Rows` do for `None`).
impl From<Value> for Option<Cache> {
    fn from(v: Value) -> Option<Cache> { if crate::value::cache_kind_of(&v) { Some(Cache(v)) } else { None } }
}
impl From<&Option<Cache>> for Value { fn from(c: &Option<Cache>) -> Value { c.as_ref().map_or(Value::Null, Value::from) } }

/// What an OHLCV handler resolves: `[symbol, timeframe, stored]`, typed.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct OhlcvTick {
    pub symbol: Option<String>,
    pub timeframe: Option<String>,
    pub stored: Option<Cache>,
}

impl crate::value::Rows for &Cache {
    fn rows(self) -> Value { Value::from(self) }
    fn absent(&self) -> bool { false }
}
impl crate::value::Rows for &Option<Cache> {
    fn rows(self) -> Value { Value::from(self) }
    fn absent(&self) -> bool { self.is_none() }
}

/// The cache operations on an optional cache slot; an absent cache ignores them, as a `Value::Null` receiver did.
pub trait CacheSlot {
    fn append(&mut self, item: impl Into<Value>);
    fn get_limit(&mut self, symbol: Option<&str>, limit: Option<i64>) -> Option<i64>;
    fn clear(&mut self);
    fn hashmap(&self) -> crate::value::Dict;
    fn put_hashmap(&self, symbol: Option<&str>, key: Option<&str>, item: impl Into<Value>);
    fn size(&self) -> i64;
    fn row(&self, i: i64) -> Value;
    fn dict_at(&self, key: &str) -> Option<crate::value::Dict>;
}

impl CacheSlot for Option<Cache> {
    fn append(&mut self, item: impl Into<Value>) { if let Some(c) = self { c.append(item) } }
    fn get_limit(&mut self, symbol: Option<&str>, limit: Option<i64>) -> Option<i64> {
        match self { Some(c) => c.get_limit(symbol, limit), None => limit }
    }
    fn clear(&mut self) { if let Some(c) = self { c.clear() } }
    fn hashmap(&self) -> crate::value::Dict { self.as_ref().map(Cache::hashmap).unwrap_or_default() }
    fn put_hashmap(&self, symbol: Option<&str>, key: Option<&str>, item: impl Into<Value>) { if let Some(c) = self { c.put_hashmap(symbol, key, item) } }
    /// An absent cache has length 0, as `get_array_length(&Value::Null)` did.
    fn size(&self) -> i64 { self.as_ref().map_or(0, Cache::size) }
    /// An absent cache has no rows.
    fn row(&self, i: i64) -> Value { self.as_ref().map_or(Value::Null, |c| c.row(i)) }
    fn dict_at(&self, key: &str) -> Option<crate::value::Dict> { self.as_ref().and_then(|c| c.dict_at(key)) }
}

/// A dictionary of caches keyed by symbol (`Exchange::trades`). Entries are only ever
/// written from a `Cache`, so every element read is a `Cache` or absent.
pub type CacheMap = IndexMap<String, Cache>;

/// A map key as the transpiled code holds it. `strict` is the key only when it is a
/// string (what `in`, `m[k]` and `delete` match on); `text` is the stringified key the
/// `safe_*` readers and the dict insert use (`Null` becomes `"null"`).
pub trait CacheKey {
    fn strict(&self) -> Option<&str>;
    fn text(&self) -> std::borrow::Cow<'_, str>;
}
impl CacheKey for Value {
    fn strict(&self) -> Option<&str> { self.as_str() }
    fn text(&self) -> std::borrow::Cow<'_, str> {
        match self.as_str() { Some(s) => s.into(), None => self.to_string().into() }
    }
}
impl CacheKey for String {
    fn strict(&self) -> Option<&str> { Some(self.as_str()) }
    fn text(&self) -> std::borrow::Cow<'_, str> { self.as_str().into() }
}
impl CacheKey for Option<String> {
    fn strict(&self) -> Option<&str> { self.as_deref() }
    fn text(&self) -> std::borrow::Cow<'_, str> { self.as_deref().unwrap_or("null").into() }
}
impl CacheKey for &str {
    fn strict(&self) -> Option<&str> { Some(self) }
    fn text(&self) -> std::borrow::Cow<'_, str> { (*self).into() }
}
impl CacheKey for Option<&str> {
    fn strict(&self) -> Option<&str> { *self }
    fn text(&self) -> std::borrow::Cow<'_, str> { self.unwrap_or("null").into() }
}

/// Accepts owned or borrowed cache/book handles (and their `Option` slots) for `CacheStore::put` / `CacheShelves::put2`.
pub trait IntoCacheEntry<T> {
    fn into_cache_entry(self) -> Option<T>;
}
impl IntoCacheEntry<Cache> for Cache {
    fn into_cache_entry(self) -> Option<Cache> { Some(self) }
}
impl IntoCacheEntry<Cache> for Option<Cache> {
    fn into_cache_entry(self) -> Option<Cache> { self }
}
impl IntoCacheEntry<Cache> for &Option<Cache> {
    fn into_cache_entry(self) -> Option<Cache> { self.as_ref().cloned() }
}
impl IntoCacheEntry<Cache> for &Cache {
    fn into_cache_entry(self) -> Option<Cache> { Some(Clone::clone(self)) }
}

/// Keyed access to a map of ws handles (`CacheMap`, `BookMap`), with the semantics the untyped
/// dict had for the same key: `has` / `at` / `forget` match string keys only, `lookup` / `put` stringify.
pub trait CacheStore {
    type Entry;
    fn has<K: CacheKey + ?Sized>(&self, key: &K) -> bool;
    fn at<K: CacheKey + ?Sized>(&self, key: &K) -> Option<Self::Entry>;
    fn lookup<K: CacheKey + ?Sized>(&self, key: &K) -> Option<Self::Entry>;
    fn put<K: CacheKey + ?Sized>(&mut self, key: &K, entry: impl IntoCacheEntry<Self::Entry>);
    fn forget<K: CacheKey + ?Sized>(&mut self, key: &K);
    /// `safeValue (m, k, dflt)`: the stringified-key entry, else the (already built) default.
    fn lookup_or<K: CacheKey + ?Sized>(&self, key: &K, dflt: Self::Entry) -> Self::Entry { self.lookup(key).unwrap_or(dflt) }
}

impl CacheStore for CacheMap {
    type Entry = Cache;
    fn has<K: CacheKey + ?Sized>(&self, key: &K) -> bool { key.strict().is_some_and(|k| self.contains_key(k)) }
    fn at<K: CacheKey + ?Sized>(&self, key: &K) -> Option<Cache> { key.strict().and_then(|k| self.get(k)).cloned() }
    fn lookup<K: CacheKey + ?Sized>(&self, key: &K) -> Option<Cache> { self.get(key.text().as_ref()).cloned() }
    /// Writing an absent cache leaves the map as it is (the untyped dict stored a `Null` entry there).
    fn put<K: CacheKey + ?Sized>(&mut self, key: &K, cache: impl IntoCacheEntry<Cache>) {
        if let Some(c) = cache.into_cache_entry() { self.insert(key.text().into_owned(), c); }
    }
    fn forget<K: CacheKey + ?Sized>(&mut self, key: &K) { if let Some(k) = key.strict() { self.shift_remove(k); } }
}

/// The map as a plain dict of cache markers (the `to_value` snapshot): each key is copied, each marker an Arc bump.
impl From<&CacheMap> for Value {
    fn from(m: &CacheMap) -> Value { Value::Map(m.iter().map(|(k, c)| (String::from(k.as_str()), Value::from(c))).collect()) }
}

/// Cache maps keyed by symbol, each keyed by timeframe (`Exchange::ohlcvs`).
pub type CacheShelf = IndexMap<String, CacheMap>;

static NO_CACHES: std::sync::OnceLock<CacheMap> = std::sync::OnceLock::new();

/// Keyed access to a `CacheShelf`, with the untyped dict's key rules: `has` / `shelf` /
/// `forget` match string keys only, `shelf_text` / `ensure` / `reset` / `put2` stringify.
/// A missing inner map reads as an empty one, as a `Value::Null` entry did.
pub trait CacheShelves {
    fn has<K: CacheKey + ?Sized>(&self, key: &K) -> bool;
    fn shelf<K: CacheKey + ?Sized>(&self, key: &K) -> &CacheMap;
    fn shelf_text<K: CacheKey + ?Sized>(&self, key: &K) -> &CacheMap;
    fn ensure<K: CacheKey + ?Sized>(&mut self, key: &K);
    fn reset<K: CacheKey + ?Sized>(&mut self, key: &K);
    fn put2<K: CacheKey + ?Sized, J: CacheKey + ?Sized>(&mut self, key: &K, inner: &J, cache: impl IntoCacheEntry<Cache>);
    fn forget<K: CacheKey + ?Sized>(&mut self, key: &K);
    fn forget2<K: CacheKey + ?Sized, J: CacheKey + ?Sized>(&mut self, key: &K, inner: &J);
}

impl CacheShelves for CacheShelf {
    fn has<K: CacheKey + ?Sized>(&self, key: &K) -> bool { key.strict().is_some_and(|k| self.contains_key(k)) }
    fn shelf<K: CacheKey + ?Sized>(&self, key: &K) -> &CacheMap {
        key.strict().and_then(|k| self.get(k)).unwrap_or_else(|| NO_CACHES.get_or_init(CacheMap::new))
    }
    fn shelf_text<K: CacheKey + ?Sized>(&self, key: &K) -> &CacheMap {
        self.get(key.text().as_ref()).unwrap_or_else(|| NO_CACHES.get_or_init(CacheMap::new))
    }
    fn ensure<K: CacheKey + ?Sized>(&mut self, key: &K) { self.entry(key.text().into_owned()).or_default(); }
    fn reset<K: CacheKey + ?Sized>(&mut self, key: &K) { self.insert(key.text().into_owned(), CacheMap::new()); }
    /// Writing into a missing inner map is a no-op (the untyped write reached a `Null` entry).
    fn put2<K: CacheKey + ?Sized, J: CacheKey + ?Sized>(&mut self, key: &K, inner: &J, cache: impl IntoCacheEntry<Cache>) {
        if let Some(m) = self.get_mut(key.text().as_ref()) { m.put(inner, cache) }
    }
    fn forget<K: CacheKey + ?Sized>(&mut self, key: &K) { if let Some(k) = key.strict() { self.shift_remove(k); } }
    fn forget2<K: CacheKey + ?Sized, J: CacheKey + ?Sized>(&mut self, key: &K, inner: &J) {
        if let Some(m) = key.strict().and_then(|k| self.get_mut(k)) { m.forget(inner) }
    }
}

/// The nested maps as plain dicts of cache markers (the `to_value` snapshot).
impl From<&CacheShelf> for Value {
    fn from(m: &CacheShelf) -> Value { Value::Map(m.iter().map(|(k, c)| (String::from(k.as_str()), Value::from(c))).collect()) }
}

// ─── public factories ─────────────────────────────────────────────────────

pub struct ArrayCache;
impl ArrayCache {
    /// `new ArrayCache(maxSize?)` → marker map. `maxSize` is held as a
    /// `Value::Int` or `Value::Null` (matches the JS `undefined` semantics).
    pub fn new(max_size: impl Into<Value>) -> Cache {
        Cache(new_marker(KIND_ARRAY_CACHE, max_size.into()))
    }
}

pub struct ArrayCacheByTimestamp;
impl ArrayCacheByTimestamp {
    pub fn new(max_size: impl Into<Value>) -> Cache {
        Cache(new_marker(KIND_ARRAY_CACHE_BY_TIMESTAMP, max_size.into()))
    }
}

pub struct ArrayCacheBySymbolById;
impl ArrayCacheBySymbolById {
    pub fn new(max_size: impl Into<Value>) -> Cache {
        Cache(new_marker(KIND_ARRAY_CACHE_BY_SYMBOL_ID, max_size.into()))
    }
}

pub struct ArrayCacheBySymbolBySide;
impl ArrayCacheBySymbolBySide {
    pub fn new(max_size: impl Into<Value>) -> Cache {
        Cache(new_marker(KIND_ARRAY_CACHE_BY_SYMBOL_SIDE, max_size.into()))
    }
}

/// Prediction-market analogue of `ArrayCacheBySymbolById`, keyed by outcome id
/// instead of symbol id. Behaviourally identical for the cache marker, so it
/// reuses the same kind.
pub struct ArrayCacheByOutcomeById;
impl ArrayCacheByOutcomeById {
    pub fn new(max_size: impl Into<Value>) -> Cache {
        Cache(new_marker(KIND_ARRAY_CACHE_BY_OUTCOME_ID, max_size.into()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn order(symbol: &str, id: &str, status: &str, extra: Option<i64>) -> Value {
        let mut m = IndexMap::new();
        m.insert("symbol".to_string(), Value::from(symbol));
        m.insert("id".to_string(), Value::from(id));
        m.insert("status".to_string(), Value::from(status));
        if let Some(v) = extra {
            m.insert("amount".to_string(), Value::Int(v));
        }
        Value::Map(m)
    }

    fn ids(cache: &Cache) -> Vec<String> {
        let rows = crate::value::cache_entries(&Value::from(cache)).unwrap_or_default();
        rows.iter()
            .map(|r| {
                r.at("id")
                    .as_text()
                    .map(std::borrow::Cow::into_owned)
                    .unwrap_or_default()
            })
            .collect()
    }

    #[test]
    fn by_symbol_by_id_tail_middle_oldest_and_non_eviction_at_cap() {
        // maxSize = 1: tail-most update is also oldest and must never evict itself.
        let mut c1 = ArrayCacheBySymbolById::new(1i64);
        c1.append(order("BTC/USDT", "a", "open", Some(10)));
        c1.append(order("BTC/USDT", "a", "closed", None));
        assert_eq!(c1.size(), 1);
        assert_eq!(c1.row(0).at("status").as_str(), Some("closed"));
        assert_eq!(c1.row(0).at("amount").as_i64(), Some(10));
        assert_eq!(c1.get_limit(Some("BTC/USDT"), None), Some(1));
        assert_eq!(c1.get_limit(None, None), Some(1));

        // maxSize = 4: newest, middle, and oldest updates preserve order without evicting.
        let mut c4 = ArrayCacheBySymbolById::new(4i64);
        for (id, amt) in [("1", 1), ("2", 2), ("3", 3), ("4", 4)] {
            c4.append(order("BTC/USDT", id, "open", Some(amt)));
        }
        // Tail-most update leaves order unchanged and merges fields.
        c4.append(order("BTC/USDT", "4", "partial", None));
        assert_eq!(ids(&c4), ["1", "2", "3", "4"]);
        assert_eq!(c4.row(3).at("status").as_str(), Some("partial"));
        assert_eq!(c4.row(3).at("amount").as_i64(), Some(4));
        // Middle update moves only that row to tail.
        c4.append(order("BTC/USDT", "2", "closed", None));
        assert_eq!(ids(&c4), ["1", "3", "4", "2"]);
        assert_eq!(c4.row(3).at("amount").as_i64(), Some(2));
        // Oldest (index 0) update moves to tail without evicting.
        c4.append(order("BTC/USDT", "1", "canceled", None));
        assert_eq!(ids(&c4), ["3", "4", "2", "1"]);
        assert_eq!(c4.size(), 4);
        assert_eq!(c4.row(3).at("amount").as_i64(), Some(1));
        assert_eq!(c4.get_limit(Some("BTC/USDT"), None), Some(4));
    }

    #[test]
    fn by_symbol_by_id_eviction_bucket_cleanup_and_two_scopes() {
        let mut c = ArrayCacheBySymbolById::new(3i64);
        c.append(order("BTC/USDT", "1", "open", Some(1)));
        c.append(order("ETH/USDT", "2", "open", Some(2)));
        c.append(order("ETH/USDT", "3", "open", Some(3)));
        // Poll only global scope; symbol scopes stay uncleared.
        assert_eq!(c.get_limit(None, Some(10)), Some(3));
        // Insert 4th evicts (BTC/USDT, 1): drops emptied BTC/USDT bucket and decrements symbol scope.
        c.append(order("SOL/USDT", "4", "open", Some(4)));
        assert_eq!(ids(&c), ["2", "3", "4"]);
        assert!(!c.hashmap().contains_key("BTC/USDT"));
        assert_eq!(c.hashmap().len(), 2);
        assert_eq!(c.get_limit(Some("BTC/USDT"), Some(10)), Some(0));
        assert_eq!(c.get_limit(None, Some(10)), Some(1));
        // Evicting one of two ETH/USDT orders keeps ETH/USDT bucket alive and decrements its count.
        c.append(order("XRP/USDT", "5", "open", Some(5)));
        assert_eq!(ids(&c), ["3", "4", "5"]);
        assert!(c.hashmap().contains_key("ETH/USDT"));
        assert_eq!(c.get_limit(Some("ETH/USDT"), Some(10)), Some(1));
        // Re-inserting evicted (BTC/USDT, 1) does not inherit stale fields.
        c.append(order("BTC/USDT", "1", "new", None));
        assert_eq!(ids(&c), ["4", "5", "1"]);
        assert_eq!(c.row(2).at("amount"), &Value::Null);
        assert!(!c.hashmap().contains_key("ETH/USDT"));
    }

    #[test]
    fn shared_ids_across_symbols_outcomes_and_numeric_ids() {
        // Shared order id across symbols stays independent.
        let mut sym_cache = ArrayCacheBySymbolById::new(3i64);
        sym_cache.append(order("BTC/USDT", "same", "open", Some(1)));
        sym_cache.append(order("ETH/USDT", "same", "open", Some(2)));
        sym_cache.append(order("SOL/USDT", "same", "open", Some(3)));
        sym_cache.append(order("BTC/USDT", "same", "closed", None));
        assert_eq!(sym_cache.size(), 3);
        assert_eq!(sym_cache.row(0).at("symbol").as_str(), Some("ETH/USDT"));
        assert_eq!(sym_cache.row(1).at("symbol").as_str(), Some("SOL/USDT"));
        assert_eq!(sym_cache.row(2).at("symbol").as_str(), Some("BTC/USDT"));
        assert_eq!(sym_cache.row(2).at("amount").as_i64(), Some(1));

        // ArrayCacheByOutcomeById keys outer bucket on outcome even when symbol and id match.
        let mut out = ArrayCacheByOutcomeById::new(2i64);
        let mk_out = |outcome: &str, id: &str, i: i64| {
            Value::Map(IndexMap::from([
                ("symbol".to_string(), Value::from("MKT")),
                ("outcome".to_string(), Value::from(outcome)),
                ("id".to_string(), Value::from(id)),
                ("i".to_string(), Value::Int(i)),
            ]))
        };
        out.append(mk_out("yes", "o1", 1));
        out.append(mk_out("no", "o1", 2));
        out.append(mk_out("yes", "o1", 3));
        assert_eq!(out.size(), 2);
        assert_eq!(out.row(0).at("outcome").as_str(), Some("no"));
        assert_eq!(out.row(1).at("outcome").as_str(), Some("yes"));
        assert_eq!(out.row(1).at("i").as_i64(), Some(3));
        out.append(mk_out("maybe", "o1", 4));
        assert_eq!(out.size(), 2);
        assert!(!out.hashmap().contains_key("no"));
        assert_eq!(out.get_limit(Some("yes"), None), Some(1));
        assert_eq!(out.get_limit(Some("no"), None), Some(0));

        // Numeric Int ids (including negative and i64::MIN) dedupe with their string form.
        let mut num = ArrayCacheBySymbolById::new(Value::Null);
        for raw_id in [0i64, 42, -7, i64::MIN] {
            num.append(Value::Map(IndexMap::from([
                ("symbol".to_string(), Value::from("BTC/USDT")),
                ("id".to_string(), Value::Int(raw_id)),
                ("amount".to_string(), Value::Int(9)),
            ])));
            num.append(order("BTC/USDT", &raw_id.to_string(), "closed", None));
        }
        assert_eq!(num.size(), 4);
        assert_eq!(num.row(3).at("amount").as_i64(), Some(9));
        assert_eq!(num.row(3).at("status").as_str(), Some("closed"));
    }

    #[test]
    fn by_symbol_by_side_updates_clear_and_unbounded() {
        // ArrayCacheBySymbolBySide is unbounded even if a numeric max_size is passed.
        let mut c = ArrayCacheBySymbolBySide::new(2i64);
        let mk_pos = |sym: &str, side: &str, contracts: i64| {
            Value::Map(IndexMap::from([
                ("symbol".to_string(), Value::from(sym)),
                ("side".to_string(), Value::from(side)),
                ("contracts".to_string(), Value::Int(contracts)),
            ]))
        };
        c.append(mk_pos("BTC/USDT", "long", 1));
        c.append(mk_pos("BTC/USDT", "short", 2));
        c.append(mk_pos("ETH/USDT", "long", 3));
        assert_eq!(c.size(), 3);
        // Update oldest row: moves to tail and merges.
        c.append(mk_pos("BTC/USDT", "long", 10));
        assert_eq!(c.size(), 3);
        assert_eq!(c.row(2).at("symbol").as_str(), Some("BTC/USDT"));
        assert_eq!(c.row(2).at("contracts").as_i64(), Some(10));
        assert_eq!(c.get_limit(Some("BTC/USDT"), None), Some(2));
        assert_eq!(c.get_limit(None, None), Some(3));
        c.clear();
        assert_eq!(c.size(), 0);
        assert!(c.hashmap().is_empty());
        assert_eq!(c.get_limit(None, Some(10)), Some(0));
        assert_eq!(c.get_limit(Some("BTC/USDT"), Some(10)), Some(10));
    }

    #[test]
    fn snapshot_isolation_clone_sharing_put_hashmap_and_stale_entry() {
        let mut c = ArrayCacheBySymbolById::new(2i64);
        let mut shared_handle = c.clone();
        c.append(order("BTC/USDT", "1", "open", Some(5)));
        shared_handle.append(order("ETH/USDT", "2", "open", Some(6)));
        assert_eq!(c.size(), 2);

        // Snapshots captured before an update remain immutable when COW merges run.
        let entries_before = crate::value::cache_entries(&Value::from(&c)).unwrap();
        let hm_before = c.hashmap();
        c.append(order("ETH/USDT", "2", "closed", None));
        assert_eq!(entries_before[1].at("status").as_str(), Some("open"));
        assert_eq!(
            hm_before
                .get("ETH/USDT")
                .unwrap()
                .at("2")
                .at("status")
                .as_str(),
            Some("open"),
        );
        assert_eq!(c.row(1).at("status").as_str(), Some("closed"));
        assert_eq!(c.row(1).at("amount").as_i64(), Some(6));

        // put_hashmap updates existing row in place without moving it to the tail.
        c.put_hashmap(
            Some("BTC/USDT"),
            Some("1"),
            order("BTC/USDT", "1", "patched", Some(55)),
        );
        assert_eq!(ids(&c), ["1", "2"]);
        assert_eq!(c.row(0).at("status").as_str(), Some("patched"));
        assert_eq!(c.row(0).at("amount").as_i64(), Some(55));

        // Stale hashmap entry with no matching row merges gracefully and honors maxSize.
        c.put_hashmap(
            Some("SOL/USDT"),
            Some("ghost"),
            order("SOL/USDT", "ghost", "open", Some(99)),
        );
        assert_eq!(c.size(), 2);
        c.append(order("SOL/USDT", "ghost", "filled", None));
        assert_eq!(ids(&c), ["2", "ghost"]);
        assert_eq!(c.row(1).at("status").as_str(), Some("filled"));
        assert_eq!(c.row(1).at("amount").as_i64(), Some(99));
    }

    #[test]
    fn bounded_sequence_gaps_and_repeated_unseen_get_limit() {
        let mut c = ArrayCacheBySymbolById::new(64i64);
        // Repeated get_limit on an unseen symbol must keep returning caller limit.
        assert_eq!(c.get_limit(Some("BTC/USDT"), Some(25)), Some(25));
        assert_eq!(c.get_limit(Some("BTC/USDT"), Some(25)), Some(25));
        for i in 0..100i64 {
            let sym = if i % 2 == 0 { "BTC/USDT" } else { "ETH/USDT" };
            c.append(order(sym, &i.to_string(), "open", Some(i)));
        }
        assert_eq!(c.size(), 64);
        assert_eq!(c.row(0).at("id").as_str(), Some("36"));
        assert_eq!(c.row(63).at("id").as_str(), Some("99"));
        // Update oldest, middle, near-head, near-tail, and newest to introduce sequence gaps.
        for (sym, id, status) in [
            ("BTC/USDT", "36", "closed"),
            ("BTC/USDT", "68", "partial"),
            ("ETH/USDT", "37", "canceled"),
            ("ETH/USDT", "97", "partial"),
            ("ETH/USDT", "97", "closed"),
        ] {
            c.append(order(sym, id, status, None));
        }
        assert_eq!(c.size(), 64);
        assert_eq!(c.row(0).at("id").as_str(), Some("38"));
        assert_eq!(c.row(60).at("id").as_str(), Some("36"));
        assert_eq!(c.row(61).at("id").as_str(), Some("68"));
        assert_eq!(c.row(62).at("id").as_str(), Some("37"));
        assert_eq!(c.row(63).at("id").as_str(), Some("97"));
        assert_eq!(c.row(63).at("status").as_str(), Some("closed"));
        assert_eq!(c.row(63).at("amount").as_i64(), Some(97));
        c.clear();
        assert_eq!(c.size(), 0);
        assert_eq!(c.get_limit(Some("BTC/USDT"), Some(25)), Some(25));
        assert_eq!(c.get_limit(Some("BTC/USDT"), Some(25)), Some(25));
        assert_eq!(c.get_limit(None, Some(25)), Some(0));
    }
}
