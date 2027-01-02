// Deep value equality helper consumed by transpiled WS base tests (`rust/tests/base_ws/`).
use ccxt::Value;
use serde_json::Value as JVal;

const IGNORED_KEYS: &[&str] = &[
    "__bookKind", "__sideKind", "__book_id", "__side_id", "_depth", "_isBid",
    "__cacheKind", "maxSize", "_hashmap", "_data", "_entries",
    "_newUpdatesBySymbol", "_clearUpdatesBySymbol", "_allNewUpdates", "_clearAllUpdates",
    "_sizeTracker", "_newUpdates", "_clearUpdates", "hashmap", "cache",
];

fn unwrap_cache(mut v: &JVal) -> &JVal {
    while let JVal::Object(m) = v {
        match m.get("_data").filter(|_| m.contains_key("__cacheKind")) {
            Some(d) => v = d,
            None => break,
        }
    }
    v
}

pub fn ws_deep_equal(a: &Value, b: &Value) -> bool {
    ws_json_equal(&JVal::from(a), &JVal::from(b))
}

fn ws_json_equal(a: &JVal, b: &JVal) -> bool {
    let (a, b) = (unwrap_cache(a), unwrap_cache(b));
    match (a, b) {
        (JVal::Object(am), JVal::Object(bm)) => am.keys().chain(bm.keys())
            .map(String::as_str)
            .filter(|&k| !IGNORED_KEYS.contains(&k))
            .collect::<std::collections::BTreeSet<_>>()
            .into_iter()
            .all(|k| ws_json_equal(am.get(k).unwrap_or(&JVal::Null), bm.get(k).unwrap_or(&JVal::Null))),
        (JVal::Array(av), JVal::Array(bv)) => av.len() == bv.len() && av.iter().zip(bv).all(|(x, y)| ws_json_equal(x, y)),
        (JVal::Number(x), JVal::Number(y)) => match (x.as_i64(), y.as_i64()) {
            (Some(xi), Some(yi)) => xi == yi,
            _ => x.as_f64() == y.as_f64(),
        },
        _ => a == b,
    }
}
