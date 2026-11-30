#![cfg(feature = "binance")]

use ccxt_pro::{Binance, Params};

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
