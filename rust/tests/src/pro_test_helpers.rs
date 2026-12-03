// Hand-written runtime helpers consumed by the transpiled WS base tests
// in `rust/tests/base_ws/`. The transpiler injects a call to
// `ws_deep_equal` in place of every test's `equals(a, b)` body
// (the original `for…in` recursive walk doesn't transpile to Rust).

use ccxt::Value;

/// Keys we strip from both sides before recursing — these are the
/// internal bookkeeping fields baked into our `Value::Dict` marker
/// maps (see `crate::pro::cache` / `crate::pro::order_book`). The TS
/// `equals` helper does the equivalent: it has a hand-coded
/// `if (prop === 'hashmap') continue;` plus `'cache'` exclusion in
/// the order-book test.
const IGNORED_KEYS: &[&str] = &[
    // book bookkeeping
    "__bookKind", "__sideKind", "__book_id", "__side_id", "_depth", "_isBid",
    // cache bookkeeping
    "__cacheKind", "maxSize",
    "_hashmap", "_data", "_entries",
    "_newUpdatesBySymbol", "_clearUpdatesBySymbol",
    "_allNewUpdates", "_clearAllUpdates",
    "_sizeTracker", "_newUpdates", "_clearUpdates",
    "_depth", "_isBid",
    // user-facing fields the TS tests' `equals` also skips
    "hashmap", "cache",
];

fn is_ignored(k: &str) -> bool { IGNORED_KEYS.iter().any(|x| *x == k) }

/// Deep value comparison used by every WS base test.
///
/// Behaves like the TS test's local `equals(a, b)`:
///   * length-mismatch on arrays returns false.
///   * skips a fixed allow-list of internal marker fields.
///   * recurses through dicts and arrays.
///   * scalars compare via float-tolerant equality (`Int(5)` == `Float(5.0)`).
///
/// **Crucially**, when comparing a cache marker map (carries a
/// `__cacheKind` key) against the array literal the TS test passes in,
/// we compare the cache's `_data` rolling buffer to the literal. Same
/// for order-book side markers (`__sideKind` → `_entries`) and books
/// (the visible `bids`/`asks` fields, plus timestamp/datetime/nonce).
pub fn ws_deep_equal(a: &Value, b: &Value) -> bool {
    // `serde_json::Value::from(&Value)` expands book meta fields, strips book markers,
    // unwraps order-book sides to arrays, and populates `_data` on caches.
    ws_json_equal(&serde_json::Value::from(a), &serde_json::Value::from(b))
}

fn ws_json_equal(a: &serde_json::Value, b: &serde_json::Value) -> bool {
    if let serde_json::Value::Object(m) = a {
        if m.contains_key("__cacheKind") {
            if let Some(data) = m.get("_data") {
                return ws_json_equal(data, b);
            }
        }
    }
    if let serde_json::Value::Object(m) = b {
        if m.contains_key("__cacheKind") {
            if let Some(data) = m.get("_data") {
                return ws_json_equal(a, data);
            }
        }
    }
    match (a, b) {
        (serde_json::Value::Object(am), serde_json::Value::Object(bm)) => {
            let keys: std::collections::BTreeSet<&str> = am.keys()
                .chain(bm.keys())
                .map(String::as_str)
                .filter(|k| !is_ignored(k))
                .collect();
            for k in keys {
                let av = am.get(k).unwrap_or(&serde_json::Value::Null);
                let bv = bm.get(k).unwrap_or(&serde_json::Value::Null);
                if !ws_json_equal(av, bv) { return false; }
            }
            true
        }
        (serde_json::Value::Array(av), serde_json::Value::Array(bv)) => {
            if av.len() != bv.len() { return false; }
            av.iter().zip(bv.iter()).all(|(x, y)| ws_json_equal(x, y))
        }
        (serde_json::Value::Number(x), serde_json::Value::Number(y)) => {
            match (x.as_i64(), y.as_i64()) {
                (Some(xi), Some(yi)) => xi == yi,
                _ => x.as_f64() == y.as_f64(),
            }
        }
        _ => a == b,
    }
}
