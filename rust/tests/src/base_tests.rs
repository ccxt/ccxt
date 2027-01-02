// Hand-written base unit tests exercising Precise, Value, safe helpers, deep_extend, and JSON round-trip.
use ccxt::precise::Precise;
use ccxt::value::{safe_string, Value};
use crate::{assert_eq_msg, assert_true};

pub fn run(ws: bool) -> Result<(), String> {
    if ws { return Ok(()); }
    test_precise()?;
    test_value_and_accessors()?;
    test_safe_and_extend()?;
    Ok(())
}

fn test_precise() -> Result<(), String> {
    for (label, got, exp) in [
        ("stringAdd", Precise::string_add("1.5", "2.25"), "3.75"),
        ("stringSub", Precise::string_sub("10", "0.1"), "9.9"),
        ("stringMul", Precise::string_mul("2.5", "4"), "10"),
        ("stringDiv", Precise::string_div("10", "4"), "2.5"),
        ("stringAbs", Precise::string_abs("-3.14"), "3.14"),
        ("stringNeg", Precise::string_neg("3.14"), "-3.14"),
    ] {
        assert_eq_msg!(got.unwrap(), exp, label);
    }
    assert_true!(Precise::string_div("1", "0").is_none(), "div-by-zero");
    for (label, got) in [
        ("eq", Precise::string_eq("1.0", "1")), ("gt", Precise::string_gt("2.0", "1")),
        ("ge", Precise::string_ge("1.0", "1")), ("lt", Precise::string_lt("0.5", "1")),
        ("le", Precise::string_le("1.0", "1")),
    ] {
        assert_true!(got.unwrap(), label);
    }
    for (input, mode, exp, label) in [
        ("1.23456", 0, "1.23", "truncate"), ("1.235", 2, "1.24", "round-half-up"),
        ("1.231", 3, "1.24", "round-up"), ("1.239", 4, "1.23", "round-down"),
    ] {
        assert_eq_msg!(Precise::string_to_precision(input, 2, mode).unwrap(), exp, label);
    }
    Ok(())
}

fn test_value_and_accessors() -> Result<(), String> {
    let (s, i, f, b, n) = (Value::from("hi"), Value::Int(42), Value::Float(1.5), Value::Bool(true), Value::Null);
    assert_true!(matches!(s, Value::Str(_)) && s.as_str() == Some("hi"), "Value::Str");
    assert_true!(matches!(i, Value::Int(_)) && i.as_i64() == Some(42), "Value::Int");
    assert_true!(matches!(f, Value::Float(_)) && f.as_f64() == Some(1.5), "Value::Float");
    assert_true!(matches!(b, Value::Bool(_)) && b.as_bool() == Some(true), "Value::Bool");
    assert_true!(matches!(n, Value::Null), "Value::Null");
    for (v, exp, label) in [
        (s, true, "non-empty str truthy"), (Value::from(""), false, "empty str falsy"),
        (Value::Int(0), false, "zero int falsy"), (Value::Null, false, "null falsy"),
    ] {
        assert_eq_msg!(crate::test_helpers::Truthy::truthy(&v), exp, label);
    }
    let mut v = Value::from(serde_json::json!({"a": 1}));
    let map_get = |m: &Value, k: &str| m.as_map().and_then(|d| d.get(k)).cloned().unwrap_or(Value::Null);
    assert_true!(map_get(&v, "a") == Value::Int(1), "dict map hit");
    if let Value::Dict(d) = &mut v { std::sync::Arc::make_mut(d).insert("b".into(), Value::Int(2)); }
    assert_true!(map_get(&v, "b") == Value::Int(2), "dict map insert");
    assert_true!(matches!(map_get(&v, "missing"), Value::Null), "dict miss is Null");
    let arr = Value::Array(vec![Value::Int(10), Value::Int(20), Value::Int(30)]);
    assert_true!(arr.as_array().and_then(|a| a.get(1)).cloned().unwrap_or(Value::Null) == Value::Int(20), "array index hit");
    let src = serde_json::json!({"id": "btc", "price": 42.5, "active": true, "qty": null, "levels": [1, 2, 3]});
    assert_true!(serde_json::Value::from(&Value::from(&src)) == src, "JSON round-trip");
    Ok(())
}

fn test_safe_and_extend() -> Result<(), String> {
    let v = Value::from(serde_json::json!({"name": "BTC/USDT", "price": "65000.5", "count": 7, "flag": true, "nested": 123}));
    let ex = ccxt::exchange::Exchange::new(None);
    assert_eq_msg!(safe_string(&v, "name", None).unwrap(), "BTC/USDT", "safe_string hit");
    assert_eq_msg!(safe_string(&v, "missing", Some("d")).unwrap(), "d", "safe_string default");
    assert_eq_msg!(ex.safe_number_k(&v, "price", &[]).as_f64().unwrap(), 65000.5, "safe_number_k from string");
    assert_eq_msg!(ex.safe_integer_k(&v, "count", &[]).as_i64().unwrap(), 7i64, "safe_integer_k");
    assert_eq_msg!(v.at("flag").as_bool().unwrap(), true, "at().as_bool()");
    assert_eq_msg!(ex.safe_integer_k(&v, "nested", &[]).as_i64().unwrap(), 123i64, "safe_integer_k from int");
    assert_true!(safe_string(&Value::Null, "x", None).is_none(), "safe_string on null");
    let out = ex.deep_extend(
        Value::from(serde_json::json!({"x": 1, "y": {"nested": 10}})),
        &[Value::from(serde_json::json!({"x": 2, "y": {"added": 99}}))],
    );
    let out_map = out.as_map().ok_or("deep_extend should be map")?;
    assert_true!(out_map.get("x") == Some(&Value::Int(2)), "deep_extend override");
    let y = out_map.get("y").and_then(Value::as_map).ok_or("y should be map")?;
    assert_true!(y.get("nested") == Some(&Value::Int(10)), "deep_extend keeps nested");
    assert_true!(y.get("added") == Some(&Value::Int(99)), "deep_extend merges nested");
    Ok(())
}
