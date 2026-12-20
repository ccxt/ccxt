// Decode HTTP responses and WebSocket frames directly into runtime values.
// Layout hints and shared lists live only for one JSON document.
use crate::value::Value;
use serde::de::{DeserializeSeed, Deserializer, MapAccess, SeqAccess, Visitor};
use std::{
    collections::HashMap,
    hash::{Hash, Hasher},
    sync::Arc,
};

pub(crate) fn decode(text: &str) -> serde_json::Result<Value> {
    let mut parser = serde_json::Deserializer::from_str(text);
    let mut decoder = Decoder {
        arrays: Some(ArrayCache::default()),
        ..Default::default()
    };
    let value = decoder.deserialize(&mut parser)?;
    parser.end()?;
    Ok(value)
}

// Compare decoded keys directly, including JSON escapes. Only allocate on a miss.
struct Expected<'a>(&'a str);
impl<'de> DeserializeSeed<'de> for Expected<'_> {
    type Value = Option<String>;
    fn deserialize<D: Deserializer<'de>>(self, d: D) -> Result<Self::Value, D::Error> {
        d.deserialize_str(self)
    }
}
impl<'de> Visitor<'de> for Expected<'_> {
    type Value = Option<String>;
    fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        f.write_str("object key")
    }
    fn visit_str<E>(self, s: &str) -> Result<Self::Value, E> {
        Ok((self.0 != s).then(|| s.to_owned()))
    }
}

// An empty-valued template shares its layout across rows during decoding.
// Cloning an IndexMap copies its built index and preserves the public Dict
// representation, including ordered iteration and Arc::make_mut semantics.
type Layout = Arc<indexmap::IndexMap<String, Value>>;
const POSITION_HINTS: usize = 16;
const MAX_FIELDS: usize = 128;

// Learn field names within one document. RawValue scans a value twice on a
// miss. Hits earn more probes, while consistently unique fields drop out.
#[derive(Default)]
struct ArrayCache<'de> {
    fields: Vec<(String, usize)>,
    values: HashMap<&'de str, Value>,
}

const MAX_ARRAY_FIELDS: usize = 8;
const INITIAL_PROBES: usize = 8;
const MAX_CACHED_ARRAYS: usize = 256;

fn large_array(value: &Value) -> bool {
    let Value::Arr(items) = value else {
        return false;
    };
    items.len() >= 16 || matches!(items.first(), Some(Value::Arr(inner)) if inner.len() >= 16)
}

#[derive(Default)]
struct Decoder<'de> {
    next: Option<Layout>,
    depth: usize,
    hints: Vec<Vec<Option<Layout>>>,
    #[cfg(test)]
    layout_hits: usize,
    arrays: Option<ArrayCache<'de>>,
    lists: HashMap<u64, Arc<Vec<Value>>>,
}

impl<'de> DeserializeSeed<'de> for &mut Decoder<'de> {
    type Value = Value;
    fn deserialize<D: Deserializer<'de>>(self, d: D) -> Result<Value, D::Error> {
        d.deserialize_any(self)
    }
}

impl<'de> Visitor<'de> for &mut Decoder<'de> {
    type Value = Value;
    fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        f.write_str("JSON value")
    }
    fn visit_unit<E>(self) -> Result<Value, E> {
        Ok(Value::Null)
    }
    fn visit_bool<E>(self, v: bool) -> Result<Value, E> {
        Ok(Value::Bool(v))
    }
    fn visit_i64<E>(self, v: i64) -> Result<Value, E> {
        Ok(Value::Int(v))
    }
    fn visit_u64<E>(self, v: u64) -> Result<Value, E> {
        Ok(i64::try_from(v)
            .map(Value::Int)
            .unwrap_or_else(|_| Value::from(v.to_string())))
    }
    fn visit_f64<E>(self, v: f64) -> Result<Value, E> {
        Ok(Value::Float(v))
    }
    fn visit_str<E>(self, v: &str) -> Result<Value, E> {
        Ok(Value::from(v.to_owned()))
    }
    fn visit_map<M: MapAccess<'de>>(self, mut map: M) -> Result<Value, M::Error> {
        let mut out = indexmap::IndexMap::new();
        if let Some(layout) = self.next.take() {
            for (i, key) in layout.keys().enumerate() {
                match map.next_key_seed(Expected(key))? {
                    Some(None) => {
                        if i == 0 {
                            out = (*layout).clone();
                        }
                        out[i] = self.field(key, &mut map)?;
                    }
                    Some(Some(other)) => {
                        // Keep the decoded prefix, including duplicate-key semantics.
                        out.truncate(i);
                        if i < layout.len() / 2 {
                            out.shrink_to_fit();
                        }
                        let value = self.field(&other, &mut map)?;
                        out.insert(other, value);
                        return self.finish_map(map, out);
                    }
                    None => {
                        out.truncate(i);
                        if i < layout.len() / 2 {
                            out.shrink_to_fit();
                        }
                        return Ok(Value::Map(out));
                    }
                }
            }
            if let Some(extra) = map.next_key::<String>()? {
                let v = self.field(&extra, &mut map)?;
                out.insert(extra, v);
            } else {
                #[cfg(test)]
                {
                    self.layout_hits += 1;
                }
                self.next = Some(layout);
                return Ok(Value::Map(out));
            }
        }
        self.finish_map(map, out)
    }

    fn visit_seq<S: SeqAccess<'de>>(self, mut seq: S) -> Result<Value, S::Error> {
        // Sibling arrays often repeat layouts by position (e.g. market filters).
        // Each hint is local to this response and every incoming key is checked.
        self.next = None;
        let level = self.depth;
        self.depth += 1;
        if self.hints.len() <= level {
            self.hints.push(Vec::new());
        }
        let mut first: Option<Layout> = None;
        let mut out = Vec::new();
        loop {
            let pos = out.len();
            self.next = self.hints[level]
                .get(pos)
                .and_then(Option::clone)
                .or_else(|| first.clone());
            let item = seq.next_element_seed(&mut *self)?;
            let matched = self.next.take();
            let Some(item) = item else { break };
            if let Value::Dict(row) = &item {
                if first.is_none() || pos < POSITION_HINTS {
                    let layout = matched.or_else(|| infer_layout(row));
                    if pos < POSITION_HINTS {
                        let slots = &mut self.hints[level];
                        if slots.len() <= pos {
                            slots.resize(pos + 1, None);
                        }
                        slots[pos] = layout.clone();
                    }
                    if first.is_none() {
                        first = layout;
                    }
                }
            }
            out.push(item);
        }
        self.depth -= 1;
        // Compare the actual strings on hits, including in case of hash collisions.
        if (16..=1024).contains(&out.len()) && out.iter().all(|v| matches!(v, Value::Str(_))) {
            let mut hash = std::collections::hash_map::DefaultHasher::new();
            for item in &out {
                item.as_str().unwrap().hash(&mut hash);
            }
            let key = hash.finish();
            if let Some(existing) = self.lists.get(&key) {
                if **existing == out {
                    return Ok(Value::Arr(existing.clone()));
                }
            } else if self.lists.len() < 256 {
                let shared = Arc::new(out);
                self.lists.insert(key, shared.clone());
                return Ok(Value::Arr(shared));
            }
        }
        Ok(Value::Array(out))
    }
}
// Avoid retaining large objects or arbitrary long field names as hints.
fn infer_layout(row: &indexmap::IndexMap<String, Value>) -> Option<Layout> {
    if !(1..=MAX_FIELDS).contains(&row.len()) || row.keys().any(|k| k.len() > 64) {
        return None;
    }
    Some(Arc::new(
        row.keys().cloned().map(|k| (k, Value::Null)).collect(),
    ))
}

impl<'de> Decoder<'de> {
    fn finish_map<M: MapAccess<'de>>(
        &mut self,
        mut map: M,
        mut out: indexmap::IndexMap<String, Value>,
    ) -> Result<Value, M::Error> {
        while let Some(key) = map.next_key::<String>()? {
            let v = self.field(&key, &mut map)?;
            out.insert(key, v);
        }
        Ok(Value::Map(out))
    }

    #[inline]
    fn field<M: MapAccess<'de>>(&mut self, key: &str, map: &mut M) -> Result<Value, M::Error> {
        let Some(cache) = &mut self.arrays else {
            return map.next_value_seed(self);
        };
        if let Some((_, probes)) = cache.fields.iter_mut().find(|(name, _)| name == key) {
            if *probes == 0 {
                return map.next_value_seed(self);
            }
            return Self::probe_array(map, probes, &mut cache.values, &mut self.lists);
        }
        let value = map.next_value_seed(&mut *self)?;
        if key.len() <= 64 && large_array(&value) {
            // Nested objects may already have registered this key.
            if let Some(cache) = &mut self.arrays {
                if cache.fields.len() < MAX_ARRAY_FIELDS
                    && !cache.fields.iter().any(|(name, _)| name == key)
                {
                    cache.fields.push((key.to_owned(), INITIAL_PROBES));
                }
            }
        }
        Ok(value)
    }

    fn probe_array<M: MapAccess<'de>>(
        map: &mut M,
        probes: &mut usize,
        values: &mut HashMap<&'de str, Value>,
        lists: &mut HashMap<u64, Arc<Vec<Value>>>,
    ) -> Result<Value, M::Error> {
        let raw = map.next_value::<&serde_json::value::RawValue>()?.get();
        if let Some(value) = values.get(raw) {
            *probes = (*probes + 1).min(64);
            return Ok(value.clone());
        }
        *probes -= 1;
        // Keep raw caching disabled inside the sub-parser, even for nested keys.
        let mut parser = serde_json::Deserializer::from_str(raw);
        let mut sub = Decoder {
            lists: std::mem::take(lists),
            ..Default::default()
        };
        let value = sub
            .deserialize(&mut parser)
            .map_err(serde::de::Error::custom)?;
        *lists = sub.lists;
        if values.len() < MAX_CACHED_ARRAYS && matches!(value, Value::Arr(_)) {
            values.insert(raw, value.clone());
        }
        Ok(value)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn matches_json_conversion() {
        let input = r#"{"z":[null,true,-12,1.25,18446744073709551615,"a\nb"],"a":1,"a":2}"#;
        let old = Value::from(serde_json::from_str::<serde_json::Value>(input).unwrap());
        assert_eq!(
            serde_json::Value::from(&decode(input).unwrap()).to_string(),
            serde_json::Value::from(&old).to_string()
        );
        assert!(decode("[] trailing").is_err());
    }

    #[test]
    fn repeated_lists_share_storage_until_mutated() {
        let row = serde_json::json!(vec!["permission"; 32]);
        let Value::Arr(rows) = decode(&format!("[{row},{row}]")).unwrap() else {
            panic!()
        };
        let (Value::Arr(a), Value::Arr(b)) = (&rows[0], &rows[1]) else {
            panic!()
        };
        assert!(Arc::ptr_eq(a, b));
        let mut edited = a.clone();
        Arc::make_mut(&mut edited).clear();
        assert_eq!(b.len(), 32);
    }

    #[test]
    fn learns_large_array_fields_and_shares_only_identical_bytes() {
        for key in ["levels", "arbitrary"] {
            let list = serde_json::json!([vec!["abcdefgh"; 32]]);
            let input = format!(
                r#"[{{"{key}":{list}}},{{"{key}":{list}}},{{"{key}":{list}}},{{"{key}":[ {list_inner} ]}},{{"{key}":null}}]"#,
                list_inner = list[0]
            );
            let result = decode(&input).unwrap();
            assert_eq!(
                serde_json::Value::from(&result),
                serde_json::from_str::<serde_json::Value>(&input).unwrap()
            );
            let Value::Arr(rows) = result else { panic!() };
            let array = |i: usize| {
                let Value::Dict(row) = &rows[i] else { panic!() };
                let Value::Arr(list) = &row[key] else {
                    panic!()
                };
                list.clone()
            };
            // First row teaches the field, second fills the raw cache.
            assert!(Arc::ptr_eq(&array(1), &array(2)));
            assert!(!Arc::ptr_eq(&array(2), &array(3)));
            let mut edited = array(1);
            Arc::make_mut(&mut edited).clear();
            assert_eq!(array(2).len(), 1);
        }
    }

    #[test]
    fn learned_fields_validate_misses_and_handle_type_changes() {
        let list = serde_json::json!(vec!["abcdefgh"; 32]);
        let input = format!(r#"[{{"a":{list}}},{{"a":[["bad\q"]]}}]"#);
        assert!(decode(&input).is_err());
        let input = format!(r#"[{{"a":{list}}},{{"a":{{"a":[18446744073709551615]}}}}]"#);
        let expected = Value::from(serde_json::from_str::<serde_json::Value>(&input).unwrap());
        assert_eq!(decode(&input).unwrap(), expected);
    }

    #[test]
    fn unique_arrays_exhaust_the_probe_budget() {
        let rows: Vec<_> = (0..100)
            .map(|i| serde_json::json!({"levels": vec![i; 32]}))
            .collect();
        let input = serde_json::to_string(&rows).unwrap();
        let mut decoder = Decoder {
            arrays: Some(ArrayCache::default()),
            ..Default::default()
        };
        let result = (&mut decoder)
            .deserialize(&mut serde_json::Deserializer::from_str(&input))
            .unwrap();
        assert_eq!(
            serde_json::Value::from(&result),
            serde_json::Value::Array(rows)
        );
        let cache = decoder.arrays.unwrap();
        assert_eq!(cache.values.len(), INITIAL_PROBES);
        assert_eq!(cache.fields[0].1, 0);
    }

    #[test]
    fn inferred_layouts_preserve_order_types_and_fallbacks() {
        for input in [
            r#"[{"a":1,"b":true},{"a":null,"b":"ok"},{"a":3},{"b":4,"a":5},{"a":6,"b":7,"c":8},{"a":1,"a":2},{"a":1,"b":2,"a":3},{}]"#,
            r#"[{"x":[{"y":0},{"z":1}]},{"x":[{"y":false},{"z":null}]},{"x":[{"u":1},{"v":2}]}]"#,
            r#"[null,{"a":"b"},[{"x":4},{"x":5}],{"\u0061":18446744073709551615},{}]"#,
            r#"[{"a":1,"b":2},{"a":3,"\u0062":4},{"a":5,"b":6}]"#,
        ] {
            let expected = Value::from(serde_json::from_str::<serde_json::Value>(input).unwrap());
            assert_eq!(
                serde_json::Value::from(&decode(input).unwrap()).to_string(),
                serde_json::Value::from(&expected).to_string()
            );
        }
        assert!(decode(r#"[{"a":0},{"a":}]"#).is_err());
    }

    #[test]
    fn layouts_reuse_positions_without_sharing_mutations() {
        let input = r#"[[{"a":1},{"b":2}],[{"a":3},{"b":4}],[{"a":5},{"b":6}]]"#;
        let mut decoder = Decoder::default();
        let Value::Arr(rows) = (&mut decoder)
            .deserialize(&mut serde_json::Deserializer::from_str(input))
            .unwrap()
        else {
            panic!()
        };
        assert!(decoder.layout_hits >= 4);
        let Value::Arr(first) = &rows[0] else {
            panic!()
        };
        let Value::Dict(row) = &first[0] else {
            panic!()
        };
        let mut edited = row.clone();
        Arc::make_mut(&mut edited).insert("a".into(), Value::Int(9));
        assert_eq!(row["a"], Value::Int(1));
    }

    #[test]
    fn short_rows_do_not_retain_wide_layouts() {
        let wide: serde_json::Value = (0..128)
            .map(|i| (format!("field{i}"), serde_json::Value::Null))
            .collect();
        let input = format!(r#"[{wide},{{"field0":true}},{{}},{{"unrelated":1}}]"#);
        let Value::Arr(rows) = decode(&input).unwrap() else {
            panic!()
        };
        for row in &rows[1..] {
            let Value::Dict(fields) = row else { panic!() };
            assert!(fields.capacity() < 16);
        }
    }
}
