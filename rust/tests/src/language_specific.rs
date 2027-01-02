// Rust language-specific tests (mirror of Go's test.languageSpecific.go).
// Keep exchange-specific imports on their own `use ccxt::{...};` line and calls on their own
// lines in `run`/`run_async` so `build/granular-rust-build.ts` can strip them in scoped builds.
#![allow(unused_must_use, unused_variables, dead_code)]

use ccxt::{ExchangeBase, Value};
use ccxt::{Binance, Bitget, Myokx, Binanceusdm};
use ccxt::types::*;

fn returns<T>(_f: impl std::future::Future<Output = ccxt::Result<T>>) {}

pub fn test_types_rest() -> Result<(), String> {
    let n = Value::Null;
    let mut b = Binance::new(None);
    macro_rules! chk { ($($t:ty => $e:expr;)+) => { $(returns::<$t>($e);)+ }; }
    chk!(
        Ticker => b.fetch_ticker("BTC/USDT", n.clone());
        OrderBook => b.fetch_order_book("BTC/USDT", Some(5), n.clone());
        Order => b.create_order("BTC/USDT", "limit", "buy", 1.0, Some(20000.0), n.clone());
        Balances => b.fetch_balance(n.clone());
        Position => b.fetch_position("BTC/USDT", n.clone());
        Transfer => b.transfer("USDT", 1.0, "spot", "swap", n.clone());
        Transaction => b.withdraw("USDT", 1.0, "0x0", n.clone());
        LedgerEntry => b.fetch_ledger_entry("id", Some("USDT"), n.clone());
        FundingRate => b.fetch_funding_rate("BTC/USDT:USDT", n.clone());
        Greeks => b.fetch_greeks("BTC/USDT", n.clone());
        OpenInterest => b.fetch_open_interest("BTC/USDT:USDT", n.clone());
        Leverage => b.fetch_leverage("BTC/USDT:USDT", n.clone());
        MarginMode => b.fetch_margin_mode("BTC/USDT:USDT", n.clone());
        TradingFee => b.fetch_trading_fee("BTC/USDT", n.clone());
        BorrowRate => b.fetch_cross_borrow_rate("USDT", n.clone());
        DepositAddress => b.fetch_deposit_address("USDT", n.clone());
        Vec<Market> => b.fetch_markets(n.clone());
        Vec<Trade> => b.fetch_trades("BTC/USDT", None, Some(5), n.clone());
        Vec<Order> => b.create_orders(vec![OrderRequest::new("BTC/USDT", "limit", "buy", 1.0, Some(20000.0))], n.clone());
        Vec<Order> => b.cancel_orders(vec!["1".to_string()], Some("BTC/USDT"), n.clone());
        Order => b.create_limit_order("BTC/USDT", "buy", 1.0, 20000.0, n.clone());
        Vec<Position> => b.fetch_positions(None, n.clone());
        Vec<Transaction> => b.fetch_deposits_withdrawals(None, None, None, n.clone());
        Vec<Transfer> => b.fetch_transfers(None, None, None, n.clone());
        Vec<LedgerEntry> => b.fetch_ledger(None, None, None, n.clone());
        Vec<BorrowInterest> => b.fetch_borrow_interest(None, None, None, None, n.clone());
        Vec<DepositAddress> => b.fetch_deposit_addresses(None, n.clone());
        Vec<LeverageTier> => b.fetch_market_leverage_tiers("BTC/USDT:USDT", n.clone());
        Vec<Liquidation> => b.fetch_my_liquidations(None, None, None, n.clone());
        AllGreeks => b.fetch_all_greeks(None, n.clone());
        DepositAddresses => b.fetch_deposit_addresses_by_network("USDT", n.clone());
        Vec<OpenInterest> => b.fetch_open_interest_history("BTC/USDT:USDT", None, None, None, n.clone());
        Tickers => b.fetch_tickers(None, n.clone());
        OrderBooks => b.fetch_order_books(None, None, n.clone());
        Currencies => b.fetch_currencies(n.clone());
        FundingRates => b.fetch_funding_rates(None, n.clone());
        OpenInterests => b.fetch_open_interests(None, n.clone());
        Leverages => b.fetch_leverages(None, n.clone());
        MarginModes => b.fetch_margin_modes(None, n.clone());
        TradingFees => b.fetch_trading_fees(n.clone());
    );
    let _: (Option<OHLCV>, Option<Status>, Option<Fee>, Option<Currency>, Option<Market>) = Default::default();
    let mut myokx = Myokx::new(None);
    returns::<Order>(myokx.fetch_order("iddd", Some("BTC/USDT"), n.clone()));
    let mut binusdm = Binanceusdm::new(None);
    returns::<Ticker>(binusdm.fetch_ticker("BTC/USDT:USDT", n));
    Ok(())
}

pub fn test_sandbox_mode_reaches_venue_override() -> Result<(), String> {
    use crate::assert_eq_msg;
    let sandbox = |opts: &ccxt::value::Dict| opts.get("sandboxMode").cloned().unwrap_or(Value::Null);
    let sim = |hdrs: &Value| hdrs.as_map().and_then(|h| h.get("x-simulated-trading")).cloned().unwrap_or(Value::Null);
    let cfg = || ccxt::Config::new().sandbox(true);
    let binance = Binance::new(cfg());
    assert_eq_msg!(sandbox(&binance.options), Value::Bool(true), "binance: Config::sandbox must run binance's setSandboxMode");
    let bitget = Bitget::new(cfg());
    assert_eq_msg!(sandbox(&bitget.options), Value::Bool(true), "bitget: Config::sandbox must run bitget's setSandboxMode");
    assert_eq_msg!(bitget.urls.get("api").map(|api| api.as_map().is_some()), Some(true), "bitget: Config::sandbox must keep urls.api a dict");
    let mut myokx = Myokx::new(cfg());
    assert_eq_msg!(sandbox(&myokx.options), Value::Bool(true), "myokx: Config::sandbox must run okx's setSandboxMode");
    assert_eq_msg!(sim(&myokx.headers), Value::from("1"), "myokx: Config::sandbox must set the simulated-trading header");
    ExchangeBase::set_sandbox_mode(&mut myokx, false).map_err(|e| e.to_string())?;
    assert_eq_msg!(sandbox(&myokx.options), Value::Bool(false), "myokx: set_sandbox_mode(false) must clear the option");
    assert_eq_msg!(sim(&myokx.headers), Value::Null, "myokx: set_sandbox_mode(false) must remove the header");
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
    let success = ex.handle_error_message(&client, &std::sync::Arc::new(message.into_iter().collect()));
    let rejected = client.has_rejection("7");
    ws_client::drop_client(url);
    crate::assert_true!(!success && rejected, "kraken: matched errors must reject the request without unwinding the handler");
    Ok(())
}

pub async fn test_response_mock_reset() -> Result<(), String> {
    use crate::{assert_eq_msg, assert_true, test_helpers::{initExchange, setFetchResponse}};
    use futures::FutureExt;
    let cfg = Value::from(serde_json::json!({"httpProxy": "http://fake:8080", "httpsProxy": "http://fake:8080", "enableRateLimit": false}));
    let mut exchange = initExchange(Value::from("binance"), &[cfg]);
    for ts in [1700000000000_i64, 1700000001000_i64] {
        setFetchResponse(&mut exchange, Value::from(serde_json::json!({ "serverTime": ts })));
        let result = crate::live_dispatch::dispatch(&mut exchange, "fetchTime", vec![]).await;
        assert_eq_msg!(result, Value::Int(ts), "dispatch must use the current fixture");
    }
    setFetchResponse(&mut exchange, Value::Null);
    let Err(payload) = std::panic::AssertUnwindSafe(crate::live_dispatch::dispatch(&mut exchange, "fetchTime", vec![])).catch_unwind().await else {
        return Err("cleared mock must not survive into the next dispatch".to_string());
    };
    assert_true!(crate::test_helpers::panic_to_value(payload).to_string().contains("InvalidProxySettings"),
        "cleared mock must reach the proxy guard before any network request");
    Ok(())
}

pub async fn test_ws_initialization() -> Result<(), String> {
    use crate::{assert_eq_msg, assert_true, test_helpers::{initExchange, ExchangeOps}};
    let at = |v: &Value, keys: &[&str]| keys.iter().fold(v.clone(), |v, k| v.as_map().and_then(|m| m.get(*k)).cloned().unwrap_or(Value::Null));
    let mut ws_ids = Vec::new();
    macro_rules! ws_id { ($name:ident, $core:ident) => { ws_ids.push(stringify!($name)); }; }
    crate::registry::for_each_ws_core!(ws_id);
    let mut tested_venues = 0;
    for (id, market_id, tf_path, expected, options) in [
        ("bingx", "BTC-USDT", &["spot", "timeframes"][..], "1min", serde_json::json!({"spot": {"timeframes": {"1h": "custom"}}, "fixtureOnly": true})),
        ("bitget", "BTCUSDT", &["timeframes"][..], "1m", serde_json::json!({"timeframes": {"1h": "custom"}, "fixtureOnly": true})),
    ] {
        if !ws_ids.contains(&id) { continue; }
        tested_venues += 1;
        for ws in [false, true] {
            let mut cfg = Value::from(serde_json::json!({"markets": {"BTC/USDT": {"id": market_id, "symbol": "BTC/USDT", "base": "BTC", "quote": "USDT", "type": "spot", "spot": true}}}));
            let default_options = initExchange(Value::from(id), &[cfg.clone(), Value::Bool(ws)]).options();
            if let Value::Dict(m) = &mut cfg { std::sync::Arc::make_mut(m).insert("options".into(), Value::from(&options)); }
            let mut exchange = initExchange(Value::from(id), &[cfg, Value::Bool(ws)]);
            let expected_default = if ws { Value::from(expected) } else { Value::Null };
            assert_eq_msg!(at(&at(&exchange.options(), tf_path), &["1m"]), expected_default, format!("{id} ws={ws}: initial snapshot timeframe"));
            let markets = crate::live_dispatch::dispatch(&mut exchange, "load_markets", vec![Value::Bool(false)]).await;
            assert_true!(matches!(at(&markets, &["BTC/USDT"]), Value::Dict(_)), "loadMarkets should return the preloaded market");
            let (core_opts, tfs) = (exchange.options(), at(&exchange.options(), tf_path));
            assert_eq_msg!(at(&tfs, &["1m"]), expected_default, format!("{id} ws={ws}: loadMarkets must preserve the default timeframe"));
            assert_eq_msg!(at(&tfs, &["1h"]), Value::from("custom"), format!("{id} ws={ws}: loadMarkets must preserve the configured timeframe"));
            assert_eq_msg!(at(&core_opts, &["fixtureOnly"]), Value::Bool(true), format!("{id} ws={ws}: fixture-only option must reach the Core"));
            if let Value::Dict(m) = &mut exchange { std::sync::Arc::make_mut(m).insert("options".into(), default_options.clone()); }
            crate::live_dispatch::dispatch(&mut exchange, "load_markets", vec![Value::Bool(false)]).await;
            let (reset_opts, reset_tfs) = (exchange.options(), at(&exchange.options(), tf_path));
            assert_eq_msg!(at(&reset_tfs, &["1m"]), expected_default, format!("{id} ws={ws}: reset must restore the default timeframe"));
            assert_eq_msg!(at(&reset_tfs, &["1h"]), at(&at(&default_options, tf_path), &["1h"]), format!("{id} ws={ws}: reset must remove the configured timeframe"));
            assert_eq_msg!(at(&reset_opts, &["fixtureOnly"]), Value::Null, format!("{id} ws={ws}: fixture-only option must not leak"));
        }
    }
    assert_true!(tested_venues > 0, "WS initialization: no cases ran; generate the BingX or Bitget WS core before running base tests");
    Ok(())
}
