// Unit tests for Exchange runtime behaviors requiring a concrete venue (Binance).
use crate::exchange::{CallDynamicChecked, ExchangeRuntime};
use crate::exchange_generated::ExchangeBase;
use crate::exchanges::binance::Binance;
use crate::Value;

macro_rules! j { ($($tt:tt)+) => { Value::from(serde_json::json!($($tt)+)) }; }

fn signed_binance(mock: Value) -> Binance {
    let mut ex = Binance::new(Some(j!({ "apiKey": "fixture-key", "secret": "fixture-secret" })));
    ex.exchange.mock_response = mock;
    ex
}

async fn req(ex: &mut Binance, path: &str, api: &str, method: &str, params: Value) -> crate::Result<Value> {
    ex.request_typed(path, &[api.to_string()], method, params, Value::Int(1)).await
}

#[tokio::test]
async fn response_mock_serves_multiple_requests_until_reset() {
    let mut ex = Binance::new(Some(j!({
        "httpProxy": "http://fake:8080", "httpsProxy": "http://fake:8080", "enableRateLimit": false
    })));
    let resp = j!({ "price": "100" });
    ex.exchange.mock_response = resp.clone();
    for symbol in ["BTCUSDT", "ETHUSDT"] {
        let result = req(&mut ex, "ticker/price", "public", "GET", j!({ "symbol": symbol }))
            .await.expect("each request must use the same mock without network access");
        assert_eq!(result, resp);
        assert_eq!(ex.exchange.last_request_url, Value::Str(format!("https://api.binance.com/api/v3/ticker/price?symbol={symbol}").into()));
    }
    ex.exchange.mock_response = Value::Null;
    let err = req(&mut ex, "ticker/price", "public", "GET", Value::Null)
        .await.expect_err("reset must restore the normal transport path");
    assert!(err.to_string().contains("InvalidProxySettings"));
}

#[tokio::test]
async fn response_mock_preserves_public_request_url() {
    let mut ex = Binance::new(None);
    let resp = j!({ "price": "100" });
    ex.exchange.mock_response = resp.clone();
    let result = req(&mut ex, "ticker/price", "public", "GET", j!({ "symbol": "BTCUSDT" }))
        .await.expect("mock response must not require network access");
    assert_eq!(result, resp);
    assert_eq!(ex.exchange.last_request_url, Value::Str("https://api.binance.com/api/v3/ticker/price?symbol=BTCUSDT".into()));
    assert_eq!(ex.exchange.last_request_body, Value::Null);
}

#[tokio::test]
async fn response_mock_preserves_private_request_headers_and_body() {
    let resp = j!({ "orderId": 123 });
    let mut ex = signed_binance(resp.clone());
    let result = req(&mut ex, "order", "private", "POST", j!({ "symbol": "BTCUSDT", "side": "BUY", "type": "MARKET", "quantity": "1" }))
        .await.expect("signed mock response must not require network access");
    assert_eq!(result, resp);
    assert_eq!(ex.exchange.last_request_url, Value::Str("https://api.binance.com/api/v3/order".into()));
    assert_eq!(ex.exchange.last_request_headers.at("X-MBX-APIKEY"), &Value::Str("fixture-key".into()));
    let Value::Str(body) = &ex.exchange.last_request_body else { panic!("signed POST must retain its encoded body"); };
    assert!(body.contains("symbol=BTCUSDT") && body.contains("signature="));
}

#[test]
fn binance_init_applies_describe_rate_limit() {
    let b = Binance::new(None);
    assert_eq!(b.exchange.rateLimit, Value::Int(50), "init() dropped describe().rateLimit; got {:?}", b.exchange.rateLimit);
}

#[test]
fn config_rate_limit_overrides_describe() {
    let b = Binance::new(Some(j!({ "rateLimit": 123 })));
    assert_eq!(b.exchange.rateLimit, Value::Int(123), "config rateLimit was clobbered by describe()");
}

#[tokio::test]
async fn implicit_api_preserves_and_calculates_endpoint_cost() {
    let mut b = Binance::new(None);
    b.build_implicit_api();
    let config = b.exchange.internals.implicit_api.get("fapi_public_get_depth")
        .expect("Binance futures depth endpoint must be registered").3.clone();
    assert_eq!(config.at("cost"), &Value::Int(2), "the implicit API table dropped the endpoint's base cost");
    let cost = b.implicit_api_rate_limit_cost("fapi_public_get_depth", j!({ "limit": 100 }))
        .await.expect("registered endpoint must have a calculable cost");
    assert_eq!(cost, Value::Int(5), "Binance byLimit cost was not applied");
}

#[test]
fn binance_sandbox_swaps_api_url() {
    let mut b = Binance::new(None);
    let test_url = b.exchange.urls.get("test").cloned().unwrap_or(Value::Null);
    assert!(!matches!(test_url, Value::Null), "binance describe() has no test url");
    b.set_sandbox_mode(true).expect("binance has a sandbox url");
    assert_eq!(b.exchange.isSandboxModeEnabled, Value::Bool(true));
    assert_eq!(b.exchange.urls.get("api").cloned().unwrap_or(Value::Null), test_url, "sandbox mode did not switch urls['api'] to urls['test']");
}

#[tokio::test]
async fn unified_method_reaches_a_dispatch_arm_not_the_null_fallthrough() {
    let mut b = Binance::new(None);
    let snake = crate::exchange::method_name_to_snake_case(&Value::Str("fetchOHLCV".into()));
    assert_eq!(snake, "fetch_ohlcv");
    b.exchange.internals.dynamic_dispatch_miss = None;
    let _ = futures::FutureExt::catch_unwind(std::panic::AssertUnwindSafe(b.call_dynamic(&snake, &[]))).await;
    assert_eq!(b.exchange.internals.dynamic_dispatch_miss, None, "`{snake}` fell through to the `_ => Null` arm");
    let _ = b.call_dynamic("fetch_definitely_not_an_arm", &[]).await;
    assert_eq!(b.exchange.internals.dynamic_dispatch_miss.as_deref(), Some("fetch_definitely_not_an_arm"), "the miss probe is inert");
}

#[tokio::test]
async fn implicit_endpoint_is_still_reachable_and_is_not_a_miss() {
    let mut b = Binance::new(None);
    b.exchange.build_implicit_api();
    let snake = crate::exchange::method_name_to_snake_case(&Value::Str("publicGetTicker24hr".into()));
    assert!(b.exchange.internals.implicit_api.contains_key(&snake), "implicit api has no `{snake}` entry");
}

#[tokio::test]
#[should_panic(expected = "NotSupported")]
async fn unknown_dynamic_name_is_loud_not_null() {
    let mut b = Binance::new(None);
    let _ = b.call_dynamic_checked(Value::Str("fetchNoSuchThingAtAll".into()), vec![]).await;
}

#[tokio::test]
async fn bare_call_dynamic_still_returns_null_for_optional_probes() {
    let mut b = Binance::new(None);
    assert_eq!(b.call_dynamic("fetch_no_such_thing_at_all", &[]).await, Value::Null);
    assert_eq!(b.exchange.internals.dynamic_dispatch_miss.as_deref(), Some("fetch_no_such_thing_at_all"), "the `_` arm did not record the miss");
}

#[tokio::test]
async fn lifted_sign_reaches_the_venue_nonce_override() {
    let mut ex = signed_binance(j!({ "orderId": 1 }));
    let before_ms = ex.milliseconds();
    req(&mut ex, "order", "private", "POST", j!({ "symbol": "BTCUSDT", "side": "BUY", "type": "MARKET", "quantity": "1" }))
        .await.expect("signed mock response must not require network access");
    let Value::Str(body) = &ex.exchange.last_request_body else { panic!("signed POST must retain its encoded body") };
    let ts: i64 = body.split('&').find_map(|kv| kv.strip_prefix("timestamp=")?.parse().ok()).expect("numeric timestamp in the signed body");
    assert!(ts >= before_ms, "sign reached the base nonce (seconds) instead of binance's override (milliseconds): {ts} < {before_ms}");
}

#[cfg(feature = "binanceusdm")]
#[test]
fn subclass_reaches_the_parent_nonce_override() {
    let b = crate::exchanges::binanceusdm::Binanceusdm::new(None);
    let before_ms = b.milliseconds();
    let n: i64 = <crate::exchanges::binanceusdm::Binanceusdm as ExchangeBase>::nonce(&b);
    assert!(n >= before_ms, "binanceusdm reached the base nonce (seconds): {n} < {before_ms}");
}

#[tokio::test]
async fn handle_until_option_by_name_returns_the_two_maps() {
    let mut b = Binance::new(None);
    let out = b.call_dynamic("handle_until_option", &[Value::Str("endTime".into()), j!({ "symbol": "BTCUSDT" }), j!({ "until": 5, "x": 1 })]).await;
    assert_eq!(out, j!([{ "symbol": "BTCUSDT", "endTime": 5 }, { "x": 1 }]));
}
