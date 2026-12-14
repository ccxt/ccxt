// Rust language-specific tests — mirror of Go's `test.languageSpecific.go`.
//
// These verify Rust-only properties of the public API surface that the
// transpiled cross-language tests don't cover:
//
//   * `test_types_rest`  — every unified domain type is defined in
//                          `ccxt::types` and reachable through the typed
//                          wrapper with the right return type, and alias/
//                          subclass exchanges inherit that typed surface
//                          (mirror + superset of `go/tests/base/test.types.rest.go`).
//
//   * `test_ws_initialization` — the live-test snapshot preserves WS defaults
//                          and configured options across loadMarkets.
//
// The futures returned by the typed methods are NEVER `.await`-ed —
// constructing them is the type-check; dropping them avoids any network
// traffic. Async fns in Rust are lazy, so an unpolled future is a no-op.

#![allow(unused_must_use, unused_variables, dead_code)]

use ccxt::Value;
use ccxt::{Binance, Bitget, Myokx, Binanceusdm};
use ccxt::types::*;
// The typed unified methods an alias venue inherits (binanceusdm `fetch_ticker`) live on this trait.
use ccxt::ExchangeBase;

/// Compile-time assertion that `f` resolves to `ccxt::Result<T>`. The future
/// is consumed and dropped without being polled — the call is a pure type
/// check and performs no I/O.
fn returns<T>(_f: impl std::future::Future<Output = ccxt::Result<T>>) {}


pub fn test_types_rest() -> Result<(), String> {
    let n = Value::Null;
    let mut b = Binance::new(None);

    // ── singular structs ──────────────────────────────────────────────
    returns::<Ticker>(b.fetch_ticker("BTC/USDT", n.clone()));
    returns::<OrderBook>(b.fetch_order_book("BTC/USDT", Some(5), n.clone()));
    returns::<Order>(b.create_order("BTC/USDT", "limit", "buy", 1.0, Some(20000.0), n.clone()));
    returns::<Balances>(b.fetch_balance(n.clone()));
    returns::<Position>(b.fetch_position("BTC/USDT", n.clone()));
    returns::<Transfer>(b.transfer("USDT", 1.0, "spot", "swap", n.clone()));
    returns::<Transaction>(b.withdraw("USDT", 1.0, "0x0", n.clone()));
    returns::<LedgerEntry>(b.fetch_ledger_entry("id", Some("USDT"), n.clone()));
    returns::<FundingRate>(b.fetch_funding_rate("BTC/USDT:USDT", n.clone()));
    returns::<Greeks>(b.fetch_greeks("BTC/USDT", n.clone()));
    returns::<OpenInterest>(b.fetch_open_interest("BTC/USDT:USDT", n.clone()));
    returns::<Leverage>(b.fetch_leverage("BTC/USDT:USDT", n.clone()));
    returns::<MarginMode>(b.fetch_margin_mode("BTC/USDT:USDT", n.clone()));
    returns::<TradingFee>(b.fetch_trading_fee("BTC/USDT", n.clone()));
    returns::<BorrowRate>(b.fetch_cross_borrow_rate("USDT", n.clone()));
    returns::<DepositAddress>(b.fetch_deposit_address("USDT", n.clone()));

    // ── list-returning methods ────────────────────────────────────────
    returns::<Vec<Market>>(b.fetch_markets(n.clone()));
    returns::<Vec<Trade>>(b.fetch_trades("BTC/USDT", None, Some(5), n.clone()));
    returns::<Vec<Order>>(b.create_orders(vec![OrderRequest::new("BTC/USDT", "limit", "buy", 1.0, Some(20000.0))], n.clone()));
    returns::<Vec<Order>>(b.cancel_orders(vec!["1".to_string()], Some("BTC/USDT"), n.clone()));
    returns::<Order>(b.create_limit_order("BTC/USDT", "buy", 1.0, 20000.0, n.clone()));
    returns::<Vec<Position>>(b.fetch_positions(None, n.clone()));
    returns::<Vec<Transaction>>(b.fetch_deposits_withdrawals(None, None, None, n.clone()));
    returns::<Vec<Transfer>>(b.fetch_transfers(None, None, None, n.clone()));
    returns::<Vec<LedgerEntry>>(b.fetch_ledger(None, None, None, n.clone()));
    returns::<Vec<BorrowInterest>>(b.fetch_borrow_interest(None, None, None, None, n.clone()));
    returns::<Vec<DepositAddress>>(b.fetch_deposit_addresses(None, n.clone()));
    returns::<Vec<LeverageTier>>(b.fetch_market_leverage_tiers("BTC/USDT:USDT", n.clone()));
    returns::<Vec<Liquidation>>(b.fetch_my_liquidations(None, None, None, n.clone()));
    returns::<AllGreeks>(b.fetch_all_greeks(None, n.clone()));
    returns::<DepositAddresses>(b.fetch_deposit_addresses_by_network("USDT", n.clone()));
    returns::<Vec<OpenInterest>>(b.fetch_open_interest_history("BTC/USDT:USDT", None, None, None, n.clone()));

    // ── keyed-map aliases (HashMap<String, T>) ────────────────────────
    returns::<Tickers>(b.fetch_tickers(None, n.clone()));
    returns::<OrderBooks>(b.fetch_order_books(None, None, n.clone()));
    returns::<Currencies>(b.fetch_currencies(n.clone()));
    returns::<FundingRates>(b.fetch_funding_rates(None, n.clone()));
    returns::<OpenInterests>(b.fetch_open_interests(None, n.clone()));
    returns::<Leverages>(b.fetch_leverages(None, n.clone()));
    returns::<MarginModes>(b.fetch_margin_modes(None, n.clone()));
    returns::<TradingFees>(b.fetch_trading_fees(n.clone()));

    // ── types without a dedicated typed method still must be defined ───
    // (OHLCV is a raw `[f64; 6]`; Status/Fee/Currency are reached through
    //  other structures — assert each name resolves to a real type.)
    let _ohlcv: Option<OHLCV> = None;
    let _status: Option<Status> = None;
    let _fee: Option<Fee> = None;
    let _currency: Option<Currency> = None;
    let _market: Option<Market> = None;

    // ── inheritance: alias + subclass reach the same typed surface ─────
    // Myokx is a thin override of Okx (`parent: Okx`); `fetch_order` is not
    // defined on Myokx but is reachable through the `ExchangeBase` trait.
    let mut myokx = Myokx::new(None);
    returns::<Order>(myokx.fetch_order("iddd", Some("BTC/USDT"), n.clone()));

    // Binanceusdm inherits its whole typed surface from Binance.
    let mut binusdm = Binanceusdm::new(None);
    returns::<Ticker>(binusdm.fetch_ticker("BTC/USDT:USDT", n.clone()));

    Ok(())
}


/// A sandbox config and a call through `ExchangeBase` must both reach the venue's own
/// `setSandboxMode`: binance sets `options.sandboxMode`, okx also sets the
/// `x-simulated-trading` header, and myokx inherits okx's override through its parent.
pub fn test_sandbox_mode_reaches_venue_override() -> Result<(), String> {
    use crate::assert_eq_msg;
    let sandbox_mode = |options: &ccxt::value::Dict| options.get("sandboxMode").cloned().unwrap_or(Value::Null);
    let simulated = |headers: &Value| headers.as_map().and_then(|h| h.get("x-simulated-trading")).cloned().unwrap_or(Value::Null);

    let binance = Binance::new(ccxt::Config::new().sandbox(true));
    assert_eq_msg!(sandbox_mode(&binance.options), Value::Bool(true), "binance: Config::sandbox must run binance's setSandboxMode");

    // bitget's override only sets the option; running only the base body broke urls.api (#31453).
    let bitget = Bitget::new(ccxt::Config::new().sandbox(true));
    assert_eq_msg!(sandbox_mode(&bitget.options), Value::Bool(true), "bitget: Config::sandbox must run bitget's setSandboxMode");
    assert_eq_msg!(bitget.urls.get("api").map(|api| api.as_map().is_some()), Some(true), "bitget: Config::sandbox must keep urls.api a dict");

    let mut myokx = Myokx::new(ccxt::Config::new().sandbox(true));
    assert_eq_msg!(sandbox_mode(&myokx.options), Value::Bool(true), "myokx: Config::sandbox must run okx's setSandboxMode");
    assert_eq_msg!(simulated(&myokx.headers), Value::from("1"), "myokx: Config::sandbox must set the simulated-trading header");
    ExchangeBase::set_sandbox_mode(&mut myokx, false).map_err(|e| e.to_string())?;
    assert_eq_msg!(sandbox_mode(&myokx.options), Value::Bool(false), "myokx: set_sandbox_mode(false) must clear the option");
    assert_eq_msg!(simulated(&myokx.headers), Value::Null, "myokx: set_sandbox_mode(false) must remove the header");
    Ok(())
}


pub fn run() -> Result<(), String> {
    test_types_rest()?;
    test_sandbox_mode_reaches_venue_override()?;
    Ok(())
}


pub async fn run_async() -> Result<(), String> {
    test_ws_initialization().await?;
    test_response_mock_reset().await?;
    test_integer_request_fields().await?;
    test_ws_matched_error()?;
    Ok(())
}

// Numeric fixture comparisons cannot distinguish an integer token from a JSON float.
async fn test_integer_request_fields() -> Result<(), String> {
    let symbol = "BTC/USDT:USDT";
    let mut ex = ccxt::Grvt::new(Value::from(serde_json::json!({
        "markets": [{"id": "BTC_USDT_Perp", "symbol": symbol, "base": "BTC", "quote": "USDT", "swap": true}]
    })));
    let check = |body: &Value, key: &str, expected: i64| -> Result<(), String> {
        let json: serde_json::Value = serde_json::from_str(body.as_str().unwrap_or_default()).map_err(|e| e.to_string())?;
        crate::assert_eq_msg!(json[key].as_i64(), Some(expected), format!("grvt: {key} in {body}"));
        Ok(())
    };
    ex.mock_response = Value::from(serde_json::json!({"result": {"instrument": "BTC_USDT_Perp", "bids": [], "asks": []}}));
    ex.fetch_order_book(symbol, None, Value::Null).await.map_err(|e| e.to_string())?;
    check(&ex.last_request_body, "depth", 100)?;
    ex.mock_response = Value::from(serde_json::json!({"result": []}));
    ex.fetch_trades(symbol, None, Some(12000), Value::Null).await.map_err(|e| e.to_string())?;
    check(&ex.last_request_body, "limit", 1000)?;
    ex.fetch_ohlcv(symbol, Some("1m"), None, Some(50), Value::Null).await.map_err(|e| e.to_string())?;
    check(&ex.last_request_body, "limit", 50)
}

fn test_ws_matched_error() -> Result<(), String> {
    use ccxt_pro::pro::ws_client;
    let ex = ccxt_pro::Kraken::new(None);
    let url = "wss://kraken-error.invalid";
    ws_client::mock_setup(url);
    let client = ws_client::ClientHandle::from_value(&ws_client::client_value(url));
    let message = [("req_id".into(), Value::Int(7)), ("error".into(), Value::from("Already subscribed"))];
    let success = ex.handle_error_message(client.clone(), std::sync::Arc::new(message.into_iter().collect()));
    let rejected = client.has_rejection("7");
    ws_client::drop_client(url);
    crate::assert_true!(!success && rejected, "kraken: matched errors must reject the request without unwinding the handler");
    Ok(())
}

/// Exercise the actual snapshot -> cached Core mock lifecycle without network I/O.
pub async fn test_response_mock_reset() -> Result<(), String> {
    use crate::{assert_eq_msg, assert_true};
    use crate::test_helpers::{initExchange, setFetchResponse};
    use futures::FutureExt;

    let config = Value::from(serde_json::json!({
        "httpProxy": "http://fake:8080", "httpsProxy": "http://fake:8080",
        "enableRateLimit": false,
    }));
    let mut exchange = initExchange(Value::from("binance"), &[config]);
    // Replacing the fixture must reach the same cached Core.
    for timestamp in [1700000000000_i64, 1700000001000_i64] {
        setFetchResponse(&mut exchange,
            Value::from(serde_json::json!({ "serverTime": timestamp })));
        let result = crate::live_dispatch::dispatch(&mut exchange, "fetchTime", vec![]).await;
        assert_eq_msg!(result, Value::Int(timestamp), "dispatch must use the current fixture");
    }
    // This is the same reset used after a static response fixture.
    setFetchResponse(&mut exchange, Value::Null);
    let result = std::panic::AssertUnwindSafe(
        crate::live_dispatch::dispatch(&mut exchange, "fetchTime", vec![]),
    ).catch_unwind().await;
    let error = match result {
        Err(payload) => crate::test_helpers::panic_to_value(payload),
        Ok(_) => return Err("cleared mock must not survive into the next dispatch".to_string()),
    };
    assert_true!(error.to_string().contains("InvalidProxySettings"),
        "cleared mock must reach the proxy guard before any network request");
    Ok(())
}

/// Exercise the same snapshot -> Core write-through used by live loadMarkets,
/// with preloaded markets so this regression test needs no network.
pub async fn test_ws_initialization() -> Result<(), String> {
    use crate::test_helpers::ExchangeOps;
    use crate::{assert_eq_msg, assert_true};

    let at = |value: &Value, keys: &[&str]| {
        keys.iter().fold(value.clone(), |v, key| {
            v.as_map().and_then(|m| m.get(*key)).cloned().unwrap_or(Value::Null)
        })
    };
    // Granular builds may omit either venue, but at least one case must run.
    let mut ws_ids = Vec::new();
    macro_rules! ws_id { ($name:ident, $core:ident) => { ws_ids.push(stringify!($name)); }; }
    crate::registry::for_each_ws_core!(ws_id);
    let mut tested_venues = 0;
    for (id, timeframe_path, expected, options) in [
        ("bingx", &["spot", "timeframes"][..], "1min",
            serde_json::json!({"spot": {"timeframes": {"1h": "custom"}}, "fixtureOnly": true})),
        ("bitget", &["timeframes"][..], "1m",
            serde_json::json!({"timeframes": {"1h": "custom"}, "fixtureOnly": true})),
    ] {
        if !ws_ids.contains(&id) {
            continue;
        }
        tested_venues += 1;
        let market_id = if id == "bingx" { "BTC-USDT" } else { "BTCUSDT" };
        for ws in [false, true] {
            let mut cfg = Value::from(serde_json::json!({
                "markets": {"BTC/USDT": {
                    "id": market_id, "symbol": "BTC/USDT",
                    "base": "BTC", "quote": "USDT", "type": "spot", "spot": true
                }},
            }));
            let pristine = crate::test_helpers::initExchange(
                Value::from(id), &[cfg.clone(), Value::Bool(ws)],
            );
            let default_options = pristine.options();
            if let Value::Dict(m) = &mut cfg { std::sync::Arc::make_mut(m).insert("options".into(), Value::from(&options)); }
            let mut exchange = crate::test_helpers::initExchange(
                Value::from(id), &[cfg, Value::Bool(ws)],
            );
            let expected_default = if ws { Value::from(expected) } else { Value::Null };
            let snapshot_options = exchange.options();
            assert_eq_msg!(
                at(&at(&snapshot_options, timeframe_path), &["1m"]),
                expected_default, format!("{id} ws={ws}: initial snapshot timeframe")
            );

            let markets = crate::live_dispatch::dispatch(
                &mut exchange, "load_markets", vec![Value::Bool(false)],
            ).await;
            assert_true!(
                matches!(at(&markets, &["BTC/USDT"]), Value::Dict(_)),
                "loadMarkets should return the preloaded market"
            );
            // dispatch syncs the Core's actual options back onto the snapshot.
            let core_options = exchange.options();
            let timeframes = at(&core_options, timeframe_path);
            assert_eq_msg!(at(&timeframes, &["1m"]), expected_default,
                format!("{id} ws={ws}: loadMarkets must preserve the default timeframe"));
            assert_eq_msg!(at(&timeframes, &["1h"]), Value::from("custom"),
                format!("{id} ws={ws}: loadMarkets must preserve the configured timeframe"));
            assert_eq_msg!(at(&core_options, &["fixtureOnly"]), Value::Bool(true),
                format!("{id} ws={ws}: fixture-only option must reach the Core"));

            // Reset to the pristine REST/WS snapshot, not an empty map: defaults
            // must return, and a merge must not retain fixture-only options.
            if let Value::Dict(m) = &mut exchange { std::sync::Arc::make_mut(m).insert("options".into(), default_options.clone()); }
            crate::live_dispatch::dispatch(
                &mut exchange, "load_markets", vec![Value::Bool(false)],
            ).await;
            let reset_options = exchange.options();
            let reset_timeframes = at(&reset_options, timeframe_path);
            assert_eq_msg!(at(&reset_timeframes, &["1m"]), expected_default,
                format!("{id} ws={ws}: reset must restore the default timeframe"));
            assert_eq_msg!(at(&reset_timeframes, &["1h"]),
                at(&at(&default_options, timeframe_path), &["1h"]),
                format!("{id} ws={ws}: reset must remove the configured timeframe"));
            assert_eq_msg!(at(&reset_options, &["fixtureOnly"]), Value::Null,
                format!("{id} ws={ws}: fixture-only option must not leak"));
        }
    }
    assert_true!(tested_venues > 0,
        "WS initialization: no cases ran; generate the BingX or Bitget WS core before running base tests");
    Ok(())
}
