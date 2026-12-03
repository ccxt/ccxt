#![cfg(feature = "binance")]

use ccxt_pro::{shared::Binance, ExchangeRuntime, Params};

// Type-check the AI-facing public example without polling it or using a socket.
async fn concurrent_public_streams() -> Result<(), ccxt_pro::ExchangeError> {
    let exchange = Binance::new(None);
    exchange.load_markets(false, Params::none()).await?;
    let (ticker, server_time) = tokio::join!(
        exchange.watch_ticker("BTC/USDT", Params::none()),
        exchange.fetch_time(Params::none()),
    );
    exchange.close().await;
    println!("{:?} {:?}", ticker?.last, server_time?);
    Ok(())
}

#[test]
fn public_shared_api_example_compiles_without_network() {
    fn accepts_future(_: impl std::future::Future<Output = Result<(), ccxt_pro::ExchangeError>>) {}
    accepts_future(concurrent_public_streams());
}

// Preserve the old root type, direct fields, setters and generic TypedExchange
// bound. Construct the future but never poll it, so no exchange I/O is possible.
async fn concrete_public_stream() -> Result<(), ccxt_pro::ExchangeError> {
    fn typed<E: ccxt_pro::TypedExchange>(_: &mut E) {}
    let mut exchange = ccxt_pro::Binance::new(None);
    let _: &ccxt_pro::pro::binance::Binance = &exchange;
    typed(&mut exchange);
    exchange.apiKey = ccxt_pro::Value::from("fixture-not-a-credential");
    exchange.set_ws_proxy("http://127.0.0.1:9");
    exchange.load_markets(false, Params::none()).await?;
    exchange.watch_ticker("BTC/USDT", Params::none()).await?;
    exchange.close().await;
    Ok(())
}

#[tokio::test]
async fn concrete_close_is_available_without_opening_a_connection() {
    let mut exchange = ccxt_pro::Binance::new(None);
    exchange.close().await;
}

#[test]
fn original_root_api_is_still_concrete_and_typed() {
    drop(concrete_public_stream());
}

#[cfg(feature = "binanceusdm")]
#[test]
fn original_usdm_root_is_still_concrete_and_typed() {
    fn typed<E: ccxt_pro::TypedExchange>(_: &mut E) {}
    let mut exchange = ccxt_pro::Binanceusdm::new(None);
    let _: &ccxt_pro::pro::binanceusdm::Binanceusdm = &exchange;
    typed(&mut exchange);
    exchange.set_ws_proxy("http://127.0.0.1:9");
}
