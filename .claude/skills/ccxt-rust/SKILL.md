---
name: ccxt-rust
description: CCXT cryptocurrency exchange library for Rust developers. Covers both REST API (standard) and WebSocket API (real-time). Helps install CCXT, connect to exchanges, fetch market data, place orders, stream live tickers/orderbooks, handle authentication, and manage errors in Rust projects. Use when working with crypto exchanges in Rust applications, trading bots, or low-latency services. Async (tokio), typed unified methods that return a Result with an ExchangeError on failure.
---

# CCXT for Rust

A comprehensive guide to using CCXT in Rust projects for cryptocurrency exchange integration.

Every exchange is a single struct (`ccxt::Binance`, `ccxt::Kraken`, …) exposing the unified
CCXT API with native Rust return types — `Ticker`, `Order`, `OrderBook`, `Market` — instead of a
dynamic value. All methods are `async` and return `Result<T, ExchangeError>`.

## Installation

### REST API

```bash
cargo add ccxt tokio --features tokio/full
```

### WebSocket API (ccxt.pro)

```bash
cargo add ccxt-pro
```

### Prediction markets

```bash
cargo add ccxt-prediction
```

### Cargo.toml

```toml
[dependencies]
ccxt = "4.6.0"                 # REST exchanges (typed) — required
ccxt-pro = "4.6.0"             # WebSocket (watch*) exchanges — only if you stream
ccxt-prediction = "4.6.0"      # prediction markets — only if you trade them
tokio = { version = "1", features = ["full"] }
```

### Requirements

- Rust **stable**, edition 2021 or later.
- A **tokio** runtime — every unified method is `async`. There is no sync API.
- `ccxt` alone is enough for REST. Add `ccxt-pro` only when you need `watch_*`; it is a separate
  crate so a REST-only build does not compile the whole WebSocket surface.

## Quick Start

### REST API

```rust
use ccxt::{Binance, Params, ExchangeBase, ExchangeRuntime};

#[tokio::main]
async fn main() -> Result<(), ccxt::ExchangeError> {
    let mut exchange = Binance::new(None);
    exchange.load_markets(false, ()).await?;

    let ticker = exchange.fetch_ticker("BTC/USDT", Params::none()).await?;
    println!("{} last={:?} bid={:?} ask={:?}", ticker.symbol, ticker.last, ticker.bid, ticker.ask);
    Ok(())
}
```

### WebSocket API — real-time updates

```rust
use ccxt::Params;
use ccxt_pro::{Binance, ExchangeBase, ExchangeRuntime};

#[tokio::main]
async fn main() -> Result<(), ccxt::ExchangeError> {
    let mut exchange = Binance::new(None);
    exchange.load_markets(false, ()).await?;

    loop {
        let ticker = exchange.watch_ticker("BTC/USDT", Params::none()).await?;
        println!("{:?}", ticker.last); // live updates
    }
}
```

Each `watch_*` call resolves to **one** decoded update, so consuming a stream is just calling it in
a loop.

## Crate layout

| Crate | Contains | Use when |
|---|---|---|
| `ccxt` | REST exchanges (`ccxt::Binance`, …), `Params`, `Config`, `types::*`, `TypedExchange`. Re-exports the whole engine at its root. | Always |
| `ccxt-pro` | WebSocket exchanges (`ccxt_pro::Binance`, …) with `watch_*` plus the REST methods | Streaming |
| `ccxt-prediction` | Prediction-market exchanges (`ccxt_prediction::Kalshi`, …) | Prediction markets |
| `ccxt-base` | The transpiled exchange structs, on top of the `ccxt-common` runtime (`Value`, HTTP, crypto, rate limiter, WS infra) | Rarely direct — `ccxt` re-exports it |

`ccxt` re-exports `ccxt-base` at its root, so `ccxt::Value`, `ccxt::runtime::…` resolve there too.
`ccxt::Binance` and `ccxt::exchanges::binance::Binance` are the same type — there is no separate
wrapper around the transpiled exchange.

Coverage today: **105** REST venues, **76** WebSocket venues, **7** prediction venues.

## REST vs WebSocket

| Feature | REST API | WebSocket API |
|---------|----------|---------------|
| **Use for** | One-time queries, placing orders | Real-time monitoring, live price feeds |
| **Crate** | `ccxt` | `ccxt-pro` |
| **Import** | `use ccxt::Binance;` | `use ccxt_pro::Binance;` |
| **Methods** | `fetch_*` (`fetch_ticker`, `fetch_order_book`) | `watch_*` (`watch_ticker`, `watch_order_book`) |
| **Speed** | Slower (HTTP request/response) | Faster (persistent connection) |
| **Rate limits** | Strict (1–2 req/sec) | More lenient (continuous stream) |
| **Best for** | Trading, account management | Price monitoring, arbitrage detection |

Both crates expose a type named `Binance`. When you use both in one file, alias one of them:

```rust
use ccxt::Binance as BinanceRest;
use ccxt_pro::Binance as BinanceWs;
```

## Runtime setup

Two settings matter in real programs and are easy to miss:

```rust
fn main() {
    // 1. The transpiled exchange code signals errors by panicking across an
    //    internal catch_unwind; each unified method turns that back into `Result`. Silencing
    //    the default hook stops caught panics from printing to stderr.
    //    Set CCXT_SHOW_PANICS=1 to see them while debugging.
    if std::env::var("CCXT_SHOW_PANICS").is_err() {
        std::panic::set_hook(Box::new(|_| {}));
    }

    // 2. The generated exchange code is deeply nested — give worker threads a
    //    large stack. The default 2 MB can overflow on some venues.
    let rt = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .thread_stack_size(64 * 1024 * 1024)
        .enable_all()
        .build()
        .unwrap();

    rt.block_on(run());
}
```

`#[tokio::main]` is fine for short examples and scripts; use the explicit builder for anything
long-running.

## Creating an Exchange Instance

### Public (no authentication)

```rust
use ccxt::Binance;

let mut exchange = Binance::new(None);
```

### Private (with credentials), via the `Config` builder

```rust
use ccxt::{Binance, Config, Params};

let mut exchange = Binance::with_config(
    Config::new()
        .api_key("YOUR_API_KEY")
        .secret("YOUR_SECRET")
        .enable_rate_limit(true)       // on by default
        .timeout_ms(10_000)
        .option_str("defaultType", "swap")
        .option("fetchMarkets", Params::new().with_strs("types", &["spot", "linear"])),
);
```

`Config` covers every credential (`api_key`, `secret`, `password`, `uid`, `wallet_address`,
`private_key`, `token`), plus `sandbox`, `verbose`, `enable_rate_limit`, `rate_limit_ms`,
`timeout_ms`, and arbitrary properties via `set_str` / `set_int` / `set_float` / `set_bool`.
`options` nests exactly as in the other bindings: `option_str`/`option_int`/`option_bool`/
`option_strs` for a flat key, `option(key, Params)` for a nested object, `options(Params)` for a
whole block. Repeated calls deep-merge rather than replace.

### Settings after construction

The exchange's fields (reached through `Deref` to the base `Exchange`) are dynamic `Value`s, so
`exchange.verbose = true` does not compile. Use the setters — they chain:

```rust
let mut exchange = Binance::new(None);
exchange.set_api_key("YOUR_API_KEY");
exchange.set_secret("YOUR_SECRET");
exchange.set_verbose(true).set_timeout_ms(10_000);
exchange.set_enable_rate_limit(true);
exchange.set_options(Params::new().with_str("defaultType", "spot"));

println!("{} {} {}", exchange.id(), exchange.is_verbose(), exchange.is_sandbox_mode_enabled());
```

### Sandbox / testnet

```rust
// at construction
let mut a = Binance::with_config(Config::new().sandbox(true));

// or afterwards — returns Err(NotSupported) when the venue has no testnet
let mut b = Binance::new(None);
b.set_sandbox_mode(true)?;
```

### Choosing an exchange at runtime

`exchanges::with_exchange` / `with_exchange_config` build the compiled-in venue named by an id
and pass the concrete type to an `ExchangeVisitor` (no boxing, no venue enum); the unified
methods keep their typed returns. `None` means the id is not compiled in.

```rust
use ccxt::{Config, ExchangeVisitor, Params, Result, TypedExchange};

struct Last;

impl ExchangeVisitor for Last {
    type Output = Result<Option<f64>>;
    async fn visit<E: TypedExchange + 'static>(self, mut exchange: E) -> Result<Option<f64>> {
        exchange.load_markets(false, ()).await?;
        Ok(exchange.fetch_ticker("BTC/USDT", Params::none()).await?.last)
    }
}

for id in ["binance", "bybit", "okx"] {
    let cfg = Config::new().enable_rate_limit(true);
    if let Some(last) = ccxt::exchanges::with_exchange_config(id, cfg, Last).await {
        println!("{id} {:?}", last?);
    }
}
```

`TypedExchange` is blanket-implemented for every exchange: it is `ExchangeBase + ExchangeRuntime`
(`load_markets`, `market`, `set_sandbox_mode`, `fetch_ticker`, …) plus `call::<R>(name, args)`
for by-name dispatch. Generic code takes a type parameter:

```rust
async fn best_bid<E: TypedExchange>(ex: &mut E) -> Result<Option<f64>, ccxt::ExchangeError> {
    Ok(ex.fetch_ticker("BTC/USDT", Params::none()).await?.bid)
}
```

`ccxt_pro` and `ccxt_prediction` re-export the same `TypedExchange`.

## The `params` argument

Every unified method ends with `params` — the venue-specific knobs. That is a
`Params` builder over Rust primitives, never a dynamic value:

```rust
use ccxt::Params;

// nothing extra — these three are equivalent
exchange.fetch_ticker("BTC/USDT", Params::none()).await?;
exchange.fetch_ticker("BTC/USDT", ()).await?;
exchange.fetch_ticker("BTC/USDT", [("recvWindow", "5000")]).await?;

// venue-specific extras
exchange.create_order(
    "BTC/USDT", "limit", "buy", 0.001, Some(50_000.0),
    Params::new()
        .with_str("clientOrderId", "my-order-1")
        .with_bool("postOnly", true)
        .with_str("timeInForce", "GTC")
        .with_float("triggerPrice", 49_000.0)
        .with_int("recvWindow", 5_000)
        .with_strs("clientOrderIds", &["a", "b"]),
).await?;
```

Builders: `with_str`, `with_int`, `with_float`, `with_bool`, `with_strs`, `with_json`,
`with_params` (nested object). Entries keep insertion order, which some signing routines depend on.
Unified params (`clientOrderId`, `postOnly`, `timeInForce`, `reduceOnly`, `triggerPrice`, …) mean
the same thing on every venue — CCXT translates them into whatever the exchange wants on the wire.

## Common REST Operations

### Loading markets

```rust
// keyed by unified symbol; a `Market` decodes when read
let markets: ccxt::types::Markets = exchange.load_markets(false, ()).await?;
let btc = markets.get("BTC/USDT");
```

Loading markets is required before any call that resolves a unified symbol.

### Market metadata

Trading rules can be checked locally, before sending an order and without an extra request:

```rust
let market = exchange.market("BTC/USDT")?;          // Err(BadSymbol) when not listed
println!("{} {} active={}", market.symbol, market.market_type, market.active);
println!("min amount {:?}  min cost {:?}", market.limits.amount.min, market.limits.cost.min);
println!("amount step {:?}  price tick {:?}", market.precision.amount, market.precision.price);

let swaps: Vec<_> = exchange.markets().into_iter().filter(|m| m.swap && m.active).collect();
let symbols: Vec<String> = exchange.symbols();
let currencies = exchange.currencies();
```

Round an amount or a price to the market's rules before sending an order:

```rust
// Err(InvalidOrder) when the amount is below the amount step, Err(BadSymbol) for an unknown symbol
let amount: String = exchange.checked_amount_to_precision("BTC/USDT", 0.00123456789)?; // "0.001234" (truncates)
let price: String = exchange.checked_price_to_precision("BTC/USDT", 45_000.123456)?;   // "45000.12" (rounds)
```

Use the `checked_*` forms (`checked_amount_to_precision`, `checked_price_to_precision`,
`checked_cost_to_precision`, from `ExchangeRuntime`) in your own code. The plain
`amount_to_precision(Some(symbol), amount)` returns `Option<String>` and **panics** on a value the
market cannot represent, because it follows the transpiled error convention without the
`Result` wrapper the async methods have.

`Market` fields: `id`, `symbol`, `base`, `quote`, `settle`, `base_id`, `quote_id`, `market_type`,
`spot`, `margin`, `swap`, `future`, `option`, `active`, `contract`, `linear`, `inverse`, `taker`,
`maker`, `limits`, `precision`, `raw`.

### Fetching a ticker

```rust
let ticker = exchange.fetch_ticker("BTC/USDT", Params::none()).await?;
println!("{:?}", ticker.last);           // last price
println!("{:?}", ticker.bid);            // best bid
println!("{:?}", ticker.ask);            // best ask
println!("{:?}", ticker.base_volume);    // 24h volume
println!("{:?}", ticker.timestamp);

// Multiple tickers (if supported) -> HashMap<String, Ticker>
let tickers = exchange
    .fetch_tickers(Some(vec!["BTC/USDT".into(), "ETH/USDT".into()]), Params::none())
    .await?;
for (symbol, t) in &tickers {
    println!("{symbol} {:?}", t.last);
}
```

Numeric fields are `Option<f64>` — a venue that does not publish a field yields `None`, not `0.0`.

### Fetching an order book

```rust
let book = exchange.fetch_order_book("BTC/USDT", Some(5), Params::none()).await?;
if let Some(bid) = book.bids.first() {
    println!("top bid price={} amount={}", bid[0], bid[1]);
}
if let Some(ask) = book.asks.first() {
    println!("top ask price={} amount={}", ask[0], ask[1]);
}
```

`bids` / `asks` are `Vec<[f64; 2]>` — `[price, amount]`, best first. Pass `None` for full depth.

### Fetching OHLCV (candlesticks)

```rust
use ccxt::types::OHLCV;   // = [f64; 6]

let candles: Vec<OHLCV> = exchange
    .fetch_ohlcv("BTC/USDT", Some("1h"), None, Some(100), Params::none())
    .await?;

for c in &candles {
    println!("ts={} o={} h={} l={} c={} v={}", c[0], c[1], c[2], c[3], c[4], c[5]);
}
```

For long history, let CCXT page through it (rate-limited) instead of looping on `since` yourself:

```rust
let history = exchange
    .fetch_ohlcv("BTC/USDT", Some("1d"), Some(1_704_067_200_000), None,
        Params::new().with_bool("paginate", true).with_int("paginationCalls", 20))
    .await?;
```

### Fetching trades

```rust
// Recent public trades
let trades = exchange.fetch_trades("BTC/USDT", None, Some(50), Params::none()).await?;

// Your trades (requires authentication)
let my_trades = exchange.fetch_my_trades(Some("BTC/USDT"), None, Some(50), Params::none()).await?;
```

### Fetching balance

```rust
let balance = exchange.fetch_balance(()).await?;
println!("{:?}", balance.free.get("USDT"));    // available
println!("{:?}", balance.used.get("USDT"));    // held in orders
println!("{:?}", balance.total.get("USDT"));   // free + used
```

`free` / `used` / `total` are `HashMap<String, f64>` keyed by currency code; `balance.info` holds
the raw venue payload.

### Creating orders

```rust
// Generic
let order = exchange
    .create_order("BTC/USDT", "limit", "buy", 0.001, Some(50_000.0), Params::none())
    .await?;
println!("{:?} {:?} {:?}", order.id, order.status, order.filled);

// Market orders take `None` for price
let order = exchange
    .create_order("BTC/USDT", "market", "sell", 0.001, None, Params::none())
    .await?;

// Convenience constructors
let o = exchange.create_limit_buy_order("BTC/USDT", 0.001, 50_000.0, Params::none()).await?;
let o = exchange.create_limit_sell_order("BTC/USDT", 0.001, 60_000.0, Params::none()).await?;
let o = exchange.create_market_buy_order("BTC/USDT", 0.001, Params::none()).await?;
let o = exchange.create_market_sell_order("BTC/USDT", 0.001, Params::none()).await?;
let o = exchange.create_market_buy_order_with_cost("BTC/USDT", 100.0, Params::none()).await?;

// Trigger / conditional
//                                       symbol      side    amount  price     trigger
let o = exchange.create_stop_limit_order("BTC/USDT", "sell", 0.001, 47_900.0, 48_000.0, Params::none()).await?;
//                                        symbol      side    amount  trigger
let o = exchange.create_stop_market_order("BTC/USDT", "sell", 0.001, 48_000.0, Params::none()).await?;
//                                    symbol      type     side    amount  price           trigger
let o = exchange.create_trigger_order("BTC/USDT", "limit", "sell", 0.001, Some(47_900.0), Some(48_000.0), Params::none()).await?;
```

### Managing orders

```rust
let open = exchange.fetch_open_orders(Some("BTC/USDT"), None, None, Params::none()).await?;
let closed = exchange.fetch_closed_orders(Some("BTC/USDT"), None, None, Params::none()).await?;
let all = exchange.fetch_orders(Some("BTC/USDT"), None, None, Params::none()).await?;
let one = exchange.fetch_order("12345", Some("BTC/USDT"), Params::none()).await?;

let edited = exchange
    .edit_order("12345", "BTC/USDT", "limit", "buy", Some(0.002), Some(49_000.0), Params::none())
    .await?;

let canceled = exchange.cancel_order("12345", Some("BTC/USDT"), Params::none()).await?;
let batch = exchange.cancel_orders(vec!["1".into(), "2".into()], Some("BTC/USDT"), Params::none()).await?;
let everything = exchange.cancel_all_orders(Some("BTC/USDT"), Params::none()).await?;
```

`Order` fields: `id`, `client_order_id`, `symbol`, `timestamp`, `datetime`, `status`
(`"open" | "closed" | "canceled" | "expired"`), `order_type`, `side`, `price`, `amount`, `filled`,
`remaining`, `cost`, `fee`, `raw`. Note `order_type` — `type` is a Rust keyword.

### Positions (derivatives)

```rust
let positions = exchange.fetch_positions(None, Params::none()).await?;
for p in &positions {
    println!("{} {:?} contracts={:?} entry={:?} upnl={:?}",
        p.symbol, p.side, p.contracts, p.entry_price, p.unrealized_pnl);
}

let one = exchange.fetch_position("BTC/USDT:USDT", Params::none()).await?;
let closed = exchange.close_position("BTC/USDT:USDT", Some("long"), Params::none()).await?;
```

## WebSocket Operations (Real-time)

All examples use `ccxt_pro`. Load markets once before watching.

### Watching a ticker

```rust
use ccxt::Params;
use ccxt_pro::{Binance, ExchangeBase, ExchangeRuntime};

let mut exchange = Binance::new(None);
exchange.load_markets(false, ()).await?;

loop {
    match exchange.watch_ticker("BTC/USDT", Params::none()).await {
        Ok(t) => println!("{:?} {:?}", t.last, t.timestamp),
        Err(e) => { eprintln!("[{}] {}", e.kind, e.message); break; }
    }
}
```

### Watching an order book

```rust
loop {
    let book = exchange.watch_order_book("BTC/USDT", Some(20), Params::none()).await?;
    println!("{:?} {:?}", book.bids.first(), book.asks.first());
}
```

`limit` is best-effort — some venues only publish a full book, so expect more levels than requested.

### Watching trades

```rust
loop {
    let trades = exchange.watch_trades("BTC/USDT", None, Some(50), Params::none()).await?;
    for t in &trades {
        println!("{:?} {:?} {:?} {:?}", t.datetime, t.side, t.price, t.amount);
    }
}
```

One update carries the batch of trades the venue published, not a single trade.

### Watching OHLCV

```rust
loop {
    let candles = exchange.watch_ohlcv("BTC/USDT", Some("1m"), None, None, Params::none()).await?;
    if let Some(c) = candles.last() {
        println!("close={} volume={}", c[4], c[5]);
    }
}
```

### Watching multiple symbols on one connection

```rust
let symbols = vec!["BTC/USDT".to_string(), "ETH/USDT".to_string()];

let trades = exchange.watch_trades_for_symbols(symbols.clone(), None, None, Params::none()).await?;
let book = exchange.watch_order_book_for_symbols(symbols, Some(10), Params::none()).await?;
let tickers = exchange.watch_tickers(Some(vec!["BTC/USDT".into()]), Params::none()).await?;
```

These multiplex over a single WebSocket connection instead of opening one per symbol.

### Watching your orders / trades / balance / positions (auth required)

```rust
use ccxt::{Config, Params};
use ccxt_pro::{Binance, ExchangeBase, ExchangeRuntime};

let mut exchange = Binance::with_config(Config::new().api_key("KEY").secret("SECRET"));
exchange.load_markets(false, ()).await?;

loop {
    let orders = exchange.watch_orders(Some("BTC/USDT"), None, None, Params::none()).await?;
    for o in &orders {
        println!("{:?} {:?} {:?}", o.id, o.status, o.filled);
    }
}
```

```rust
let my_trades = exchange.watch_my_trades(Some("BTC/USDT"), None, None, Params::none()).await?;
let balance = exchange.watch_balance(Params::none()).await?;
let positions = exchange.watch_positions(None, None, None, Params::none()).await?;
```

`watch_orders` and `watch_my_trades` share one user-data stream and one authentication, so
subscribing to both costs a single connection.

### Concurrent subscriptions

A `watch_*` call needs `&mut self`, so two streams from the *same* instance cannot be awaited
concurrently. Either interleave them in one loop, or give each stream its own instance:

```rust
let mut a = ccxt_pro::Binance::new(None);
let mut b = ccxt_pro::Binance::new(None);
a.load_markets(false, ()).await?;
b.load_markets(false, ()).await?;

let (btc, eth) = tokio::join!(
    a.watch_ticker("BTC/USDT", Params::none()),
    b.watch_ticker("ETH/USDT", Params::none()),
);
```

For many symbols on one venue, prefer the `*_for_symbols` variants above — one connection, one task.

### Closing connections

There is **no typed `close()` and no typed `un_watch_*` yet**. WebSocket clients live in a global
registry keyed by URL, so dropping the exchange value does not by itself disconnect. To force a
disconnect, drop the client for that URL:

```rust
ccxt::pro::ws_client::drop_client("wss://stream.binance.com:9443/ws");
```

For a process that streams until exit, doing nothing is fine.

## Complete Method Reference

Rust method names are the `snake_case` form of the unified CCXT names — `fetchOHLCV` is
`fetch_ohlcv`, `createOrder` is `create_order`, `watchOrderBook` is `watch_order_book`.

Each unified method a venue implements is an inherent method on its struct with a typed
signature; `ccxt-pro` structs add the `watch_*` methods. Anything without a typed signature
(exchange-specific helpers, implicit endpoints) is still reachable untyped — see
[Untyped escape hatch](#untyped-escape-hatch).

### Market data

- `fetch_markets(params)` — all markets
- `fetch_currencies(params)` — all currencies
- `fetch_ticker(symbol, params)` / `fetch_tickers(symbols, params)`
- `fetch_spot_tickers(symbols, params)` / `fetch_contract_tickers(symbols, params)`
- `fetch_bids_asks(symbols, params)` — best bid/ask for many symbols
- `fetch_mark_price(symbol, params)` / `fetch_mark_prices(symbols, params)`
- `fetch_order_book(symbol, limit, params)` / `fetch_order_books(symbols, limit, params)`
- `fetch_l3_order_book(symbol, limit, params)`
- `fetch_trades(symbol, since, limit, params)`
- `fetch_ohlcv(symbol, timeframe, since, limit, params)`
- `fetch_spot_ohlcv` / `fetch_contract_ohlcv` / `fetch_index_ohlcv` / `fetch_mark_ohlcv` / `fetch_premium_index_ohlcv`
- `fetch_time(params)` — server time
- `fetch_status(params)` — exchange status

### Account & balance

- `fetch_balance(params)` 🔒
- `fetch_free_balance` / `fetch_used_balance` / `fetch_total_balance` / `fetch_partial_balance` 🔒
- `fetch_ledger(code, since, limit, params)` / `fetch_ledger_entry(id, code, params)` 🔒
- `fetch_deposits` / `fetch_withdrawals` / `fetch_deposits_withdrawals` 🔒
- `fetch_borrow_interest(code, symbol, since, limit, params)` 🔒
- `fetch_cross_borrow_rate(code, params)` / `fetch_isolated_borrow_rate(symbol, params)`

### Trading

Creating:

- `create_order(symbol, type, side, amount, price, params)` 🔒
- `create_limit_order` / `create_market_order` 🔒
- `create_limit_buy_order` / `create_limit_sell_order` 🔒
- `create_market_buy_order` / `create_market_sell_order` 🔒
- `create_market_order_with_cost` / `create_market_buy_order_with_cost` / `create_market_sell_order_with_cost` 🔒
- `create_stop_order` / `create_stop_limit_order` / `create_stop_market_order` 🔒
- `create_stop_loss_order` / `create_take_profit_order` / `create_trigger_order` 🔒
- `create_trailing_amount_order` / `create_trailing_percent_order` 🔒
- `create_post_only_order` / `create_reduce_only_order` / `create_twap_order` 🔒
- `create_order_with_take_profit_and_stop_loss(...)` 🔒
- `create_orders(orders, params)` — batch 🔒

Managing:

- `fetch_order(id, symbol, params)` / `fetch_order_with_client_order_id` 🔒
- `fetch_orders` / `fetch_open_orders` / `fetch_closed_orders` / `fetch_canceled_orders` /
  `fetch_canceled_and_closed_orders` 🔒
- `fetch_order_status(id, symbol, params)` / `fetch_order_trades(id, symbol, since, limit, params)` 🔒
- `fetch_my_trades(symbol, since, limit, params)` 🔒
- `edit_order(id, symbol, type, side, amount, price, params)` / `edit_orders` /
  `edit_order_with_client_order_id` / `edit_limit_order` / `edit_limit_buy_order` / `edit_limit_sell_order` 🔒
- `cancel_order(id, symbol, params)` / `cancel_orders(ids, symbol, params)` /
  `cancel_all_orders(symbol, params)` / `cancel_orders_for_symbols(orders, params)` /
  `cancel_order_with_client_order_id` / `cancel_orders_with_client_order_ids` 🔒

### Derivatives & futures

- `fetch_position(symbol, params)` / `fetch_positions(symbols, params)` /
  `fetch_positions_for_symbol` / `fetch_positions_risk` 🔒
- `fetch_position_history` / `fetch_positions_history` 🔒
- `close_position(symbol, side, params)` / `close_all_positions(params)` 🔒
- `fetch_leverage(symbol, params)` / `fetch_leverages(symbols, params)` /
  `fetch_market_leverage_tiers(symbol, params)`
- `fetch_margin_mode(symbol, params)` / `fetch_margin_modes(symbols, params)`
- `fetch_funding_rate(symbol, params)` / `fetch_funding_rates(symbols, params)` /
  `fetch_funding_interval` / `fetch_funding_intervals`
- `fetch_open_interest(symbol, params)` / `fetch_open_interests` / `fetch_open_interest_history`
- `fetch_liquidations(symbol, since, limit, params)` / `fetch_my_liquidations` 🔒
- `fetch_greeks(symbol, params)` / `fetch_all_greeks(symbols, params)` — options

### Fees, deposits, withdrawals, transfers

- `fetch_trading_fee(symbol, params)` / `fetch_trading_fees(params)` 🔒
- `fetch_deposit_address(code, params)` / `fetch_deposit_addresses(codes, params)` /
  `fetch_deposit_addresses_by_network(code, params)` / `create_deposit_address(code, params)` 🔒
- `withdraw(code, amount, address, params)` 🔒 (memo/tag and network go in params: `tag`, `network`)
- `transfer(code, amount, from_account, to_account, params)` / `fetch_transfer` / `fetch_transfers` 🔒
- `fetch_convert_currencies(params)`

### WebSocket (`ccxt-pro`)

Public:

- `watch_ticker(symbol, params)` / `watch_tickers(symbols, params)`
- `watch_bids_asks(symbols, params)`
- `watch_mark_price(symbol, params)` / `watch_mark_prices(symbols, params)`
- `watch_order_book(symbol, limit, params)` / `watch_order_book_for_symbols(symbols, limit, params)`
- `watch_trades(symbol, since, limit, params)` / `watch_trades_for_symbols(symbols, since, limit, params)`
- `watch_ohlcv(symbol, timeframe, since, limit, params)`
- `watch_funding_rate(symbol, params)` / `watch_funding_rates(symbols, params)` / `watch_funding_rates_for_symbols`
- `watch_liquidations(symbol, since, limit, params)` / `watch_liquidations_for_symbols`

Private 🔒:

- `watch_balance(params)`
- `watch_orders(symbol, since, limit, params)` / `watch_orders_for_symbols`
- `watch_my_trades(symbol, since, limit, params)` / `watch_my_trades_for_symbols`
- `watch_positions(symbols, since, limit, params)` / `watch_position` / `watch_position_for_symbols`
- `watch_positions_adl_rank(symbols, params)` / `watch_position_adl_rank(symbol, params)` — private position ADL updates; the single method requires a selector (`positionId` on BloFin/OKX)
- `watch_adl_rank(symbol, params)` - Public ADL risk states on Gate and OKX (instrument-family scoped); no numeric rank or normal-risk inference from silence
- `watch_adl_events(symbol, since, limit, params)` / `watch_adl_event(symbol, params)` - Fresh public ADL warning/execution/telemetry batches or first event; Bybit telemetry is not a confirmed warning
- `watch_my_adl_events(symbol, since, limit, params)` / `watch_my_adl_event(symbol, params)` - Fresh account ADL execution/notification batches or first event; check `has` and authentication requirements
- The Rust `ADL` wrapper currently exposes `side` and `positionId` through `raw`, not dedicated fields.
- `watch_my_liquidations(symbol, since, limit, params)` / `watch_my_liquidations_for_symbols`

🔒 = requires API credentials.

### Optional parameters

Optional scalars are `Option<T>` and nullable string arguments are `Option<&str>`:

```rust
exchange.fetch_ohlcv("BTC/USDT", Some("1h"), None, Some(100), Params::none()).await?;
//                                timeframe  since  limit

exchange.fetch_open_orders(None, None, None, Params::none()).await?;  // all symbols
```

Symbol lists are `Option<Vec<String>>` — `None` means "all":

```rust
exchange.fetch_tickers(None, Params::none()).await?;
exchange.fetch_positions(Some(vec!["BTC/USDT:USDT".into()]), Params::none()).await?;
```

### Checking method availability

Not every exchange implements every method. `has` is reachable through `Deref` to the base `Exchange`:

```rust
if exchange.has.get("fetchOHLCV") == Some(&ccxt::Value::Bool(true)) {
    let candles = exchange.fetch_ohlcv("BTC/USDT", Some("1h"), None, Some(100), Params::none()).await?;
}
```

The keys are the **camelCase** unified names (`fetchOHLCV`, `createOrder`), matching every other
CCXT binding. A `ccxt_pro` instance carries the `watch*` and `*Ws` keys (`watchOrderBook`,
`createOrderWs`) on its own `has`; a REST instance does not. Calling a method the venue does not
implement returns `Err(NotSupported)`, so checking first is an optimisation, not a requirement.

## Authentication

### Setting API keys

```rust
use ccxt::{Binance, Config};

let mut exchange = Binance::with_config(
    Config::new()
        .api_key("YOUR_API_KEY")
        .secret("YOUR_SECRET"),
);
```

Other credentials, when a venue needs them:

```rust
Config::new()
    .api_key("...")
    .secret("...")
    .password("passphrase")      // okx, kucoin, …
    .uid("...")                  // kraken, …
    .wallet_address("0x...")     // hyperliquid, …
    .private_key("0x...")        // hyperliquid, dydx, …
    .token("...");
```

Never hard-code credentials — read them from the environment or a secrets store.

### Testing authentication

```rust
match exchange.fetch_balance(()).await {
    Ok(b) => println!("authenticated, {} currencies", b.total.len()),
    Err(e) if e.is("AuthenticationError") => println!("invalid credentials: {}", e.message),
    Err(e) => println!("[{}] {}", e.kind, e.message),
}
```

## Error Handling

Every typed method returns `Result<T, ExchangeError>`. `ExchangeError` carries a `kind` (the leaf
class name) and a `message`, plus `is()` / `is_a()`, which walk the unified CCXT class hierarchy —
so one handler covers a whole family.

### Hierarchy

```
BaseError
├─ ExchangeError                 (non-recoverable — the request or account state is wrong)
│  ├─ AuthenticationError
│  │  ├─ PermissionDenied → AccountNotEnabled
│  │  └─ AccountSuspended
│  ├─ ArgumentsRequired
│  ├─ BadRequest → BadSymbol
│  ├─ OperationRejected          (NoChange, MarginModeAlreadySet, MarketClosed, …)
│  ├─ InsufficientFunds
│  ├─ InvalidAddress → AddressPending
│  ├─ InvalidOrder
│  │  ├─ OrderNotFound
│  │  ├─ DuplicateOrderId
│  │  ├─ OrderNotFillable / OrderImmediatelyFillable
│  │  └─ ContractUnavailable
│  └─ NotSupported
└─ OperationFailed               (transient — retry)
   ├─ NetworkError
   │  ├─ RequestTimeout
   │  ├─ RateLimitExceeded
   │  ├─ DDoSProtection
   │  ├─ ExchangeNotAvailable → OnMaintenance
   │  └─ InvalidNonce → ChecksumError
   ├─ BadResponse → NullResponse
   └─ CancelPending
```

### Matching on the hierarchy

```rust
match exchange.create_order("BTC/USDT", "limit", "buy", 0.001, Some(50_000.0), Params::none()).await {
    Ok(order) => println!("{:?}", order.id),
    Err(e) if e.is("InsufficientFunds")     => println!("not enough balance"),
    Err(e) if e.is("OrderNotFound")         => println!("already filled or cancelled"),
    Err(e) if e.is("InvalidOrder")          => println!("bad parameters: {}", e.message),
    Err(e) if e.is("AuthenticationError")   => println!("check credentials"),
    Err(e) if e.is("RateLimitExceeded")     => println!("back off"),
    Err(e) if e.is("NetworkError")          => println!("transient: {}", e.kind),
    Err(e)                                  => println!("[{}] {}", e.kind, e.message),
}
```

**Order the arms most-specific first.** `OrderNotFound.is("InvalidOrder")` is true, so an
`InvalidOrder` arm placed above it swallows the more specific case.

Match on the hierarchy, **never on message text** — messages are venue-specific and change.

### Retry with backoff

Retry only the `OperationFailed` subtree. Everything under `ExchangeError` is a bug in the request
or the account state and will fail again.

```rust
use std::time::Duration;

async fn fetch_with_retry(ex: &mut ccxt::Binance, symbol: &str) -> Result<ccxt::types::Ticker, ccxt::ExchangeError> {
    let mut delay = Duration::from_millis(500);
    for attempt in 0..5 {
        match ex.fetch_ticker(symbol, Params::none()).await {
            Ok(t) => return Ok(t),
            Err(e) if e.is("NetworkError") && attempt < 4 => {
                eprintln!("retry {} after [{}]", attempt + 1, e.kind);
                tokio::time::sleep(delay).await;
                delay *= 2;
            }
            Err(e) => return Err(e),
        }
    }
    unreachable!()
}
```

### Errors from `load_markets`

`load_markets` returns `Result<Markets, ExchangeError>` — loading really can fail (a venue
outage, or a venue whose currency load is authenticated rejecting bad credentials).

```rust
if let Err(e) = exchange.load_markets(false, ()).await {
    eprintln!("cannot load markets: [{}] {}", e.kind, e.message);
    return;
}
```

## Rate Limiting

The built-in leaky-bucket limiter is **on by default** — requests are spaced by `rateLimit`
milliseconds, weighted per endpoint.

```rust
let mut exchange = Binance::with_config(Config::new().enable_rate_limit(true));

// or afterwards
exchange.set_enable_rate_limit(true);
exchange.set_rate_limit_ms(50);
```

Turn it off only if you throttle externally. Note that **each exchange instance has its own
limiter** — several instances hitting the same venue with the same API key can still trip a ban, so
share one instance per venue per key.

## Proxy Configuration

```rust
// at construction
let cfg = Config::new().set_str("httpsProxy", "http://127.0.0.1:8080");
let mut exchange = ccxt::Binance::with_config(cfg);

// or afterwards — set at most ONE of these; conflicting settings are rejected
exchange.set_http_proxy("http://user:pass@127.0.0.1:8080");
exchange.set_https_proxy("http://127.0.0.1:8080");
exchange.set_socks_proxy("socks5://127.0.0.1:1080");
```

WebSocket traffic uses a **separate** setting — the REST proxies do not apply to `watch_*`:

```rust
let mut ws = ccxt_pro::Binance::new(None);
ws.set_ws_proxy("http://127.0.0.1:8080");            // dialled with an HTTP CONNECT tunnel
// or: Config::new().set_str("wsProxy", "http://127.0.0.1:8080")
```

## Untyped escape hatch

Typed signatures cover the unified API. Three ways down to the dynamic `Value` layer when you need more:

**1. `raw` on any returned struct** — the full venue payload:

```rust
let ticker = exchange.fetch_ticker("BTC/USDT", Params::none()).await?;
let info = ticker.raw.at("info");            // `at` returns Value::Null for a missing key
let count = ccxt::safe_string(&info, "count", None);
```

Read a `Value` with `at(key)` (nested lookups chain: `raw.at("result").at("list")`), `as_str()`,
`as_f64()`, `as_array()` and `as_map()`. `ccxt::safe_string(&value, key, default)` is the one helper
re-exported at the crate root; `ccxt::runtime::json_stringify(&value)` prints a `Value` as JSON.

**2. `Deref` to the base `Exchange`** — read-only access to dynamic fields (`has`, `id`, `markets`, `urls`,
`options`, `rateLimit`, `timeout`, …):

```rust
let supports_ws_orders = exchange.has.get("createOrderWs") == Some(&ccxt::Value::Bool(true));
```

**3. `call`** — dispatch any method on the exchange by name, including ones with no typed
signature (exchange-specific implicit endpoints such as `public_get_ticker_price`). Names are
`snake_case`; `call::<Value>` returns the raw result:

```rust
use ccxt::{TypedExchange, Value};

let mut ex = ccxt::Binance::new(None);
let result: Value = ex
    .call("public_get_ticker_price", vec![Value::Null])
    .await?;
```

`call` comes from `TypedExchange`; a concrete `Binance` can also call its implicit endpoints directly
(`exchange.public_get_ticker_price(..)`).

## Prediction Markets

CCXT supports prediction-market venues (Polymarket, Kalshi, Limitless, Myriad, Opinion, and the
prediction flavours of Hyperliquid and Binance) in the `ccxt-prediction` crate. They use the same
unified API, but prices are quoted **0–1** (USDC per outcome share) and the tradeable unit is an
**outcome** (a market's YES/NO token), not a regular market symbol.

```rust
use ccxt::Params;
use ccxt_prediction::{Kalshi, Polymarket, ExchangeBase, ExchangeRuntime};

let mut ex = Polymarket::new(None);
ex.load_markets(false, ()).await?;   // outcomes load automatically

// An outcome handle looks like 'TRUMP_OUT_PRESIDENT_2027:YES'
let handle = "TRUMP_OUT_PRESIDENT_2027:YES";

let ticker = ex.fetch_ticker(handle, Params::none()).await?;
let book = ex.fetch_order_book(handle, Some(10), Params::none()).await?;

// limit buy 5 YES shares @ 0.40 USDC (price is 0..1 per share)
let order = ex.create_order(handle, "limit", "buy", 5.0, Some(0.40), Params::none()).await?;
if let Some(id) = order.id {
    ex.cancel_order(&id, Some(handle), Params::none()).await?;
}
```

- Price/trade methods (`fetch_ticker`, `fetch_order_book`, `fetch_ohlcv`, `fetch_trades`,
  `create_order`, `cancel_order`, …) take an **outcome handle** where a REST venue takes a symbol.
- Event discovery is typed too: `fetch_events(params) -> Vec<PredictionEvent>`,
  `fetch_event(id, params) -> PredictionEvent`. Methods still taking `Value` (e.g. `fetch_outcomes`)
  can also be reached via `call`.

- Venues are driven generically through `E: TypedExchange + PredictionBase`; by id,
  `ccxt_prediction::with_exchange(id, config, visitor)` takes a `PredictionVisitor`.

## Order Router

Two things, either usable without the other. **A client** for the CCXT order-router service, which
holds live books across many venues and answers "what is the cheapest way to turn asset A into
asset B right now?", including bridges (`SOL -> USDT -> BTC` when no `SOL/BTC` market exists). And
**an execution engine for plans you build yourself**, which needs no router service and no API key.
It is **not** an exchange: it does not implement `ExchangeBase`, has no unified methods, and is
constructed directly.

```rust
use ccxt_base::order_router::{OrderRouter, RouterVenue};
use ccxt_base::Value;

let router = OrderRouter::new(&Value::Map(config))?;
let route = router.fetch_route("USDT", "BTC", &Value::Map(params)).await?;   // exactly one of amountIn / amountOut
// execute takes the route directly: it builds the plan, loads each venue's markets and
// runs the safety check itself, refusing to place anything on a blocking violation
let report = router.execute(&route, &venues, &options).await?;
// want to see or change the plan first? the steps in between are public and PURE (no I/O):
// build_execution_plan(&route, ...) then check_execution_plan_safety(&plan, &markets, ...)
```

Rust differs from the other five ports in two places, both forced by the language:

- **Fallible methods return `Result<_, ExchangeError>`** where the others throw. The error's `kind`
  carries the same class name, so `err.is("NetworkError")` asks the question the other ports ask of
  an exception class.
- **`execute` takes `BTreeMap<String, Box<dyn RouterVenue>>`** rather than your exchange objects
  directly. `ExchangeBase`'s methods return `impl Future`, which is not object-safe, so a map of
  exchanges cannot exist. `RouterVenue` is that map's element type, narrowed to the operations the
  money path performs; implement it for whatever exchange type you hold.

`execute` defaults to `dry_run`, and **anything other than an explicit `live` flag forces
`dry_run`** — a call that looks live but forgot the flag places nothing.

### Executing your own plans

`execute` takes a **plan**, not a route, and never checks where the plan came from, so your own
strategy can supply its own trades and still get the notional cap, halt-and-reconcile between hops,
resting-order cleanup and the unwind plan. A step is one order on one venue; required fields are
`exchangeId`, `symbol`, `side`, `amount`, `base`, `quote`.

A live `execute` requires an identity and refuses without one — supply it as the plan's `requestId`
or as `options.idempotencyKey`. It keys an in-process ledger so a second `execute` of the same plan
is refused before any venue is contacted. The ledger is capped and evicts oldest-first, so the
guarantee is "recent duplicates are refused", not "duplicates are impossible", and it does not
survive a restart.

### The service, and what it costs

`https://docs.ccxt.com/router/api`. **Every endpoint is public**: there is no API key, no signup
and no login. The service rate-limits by client IP address instead.

The client still accepts an `apiKey` and still sends it as `x-api-key` when you pass one, so a
deployment that fronts the service with its own authentication keeps working. With no key the
header is omitted entirely rather than sent empty.

**The full contract is published as OpenAPI 3.1 at `https://docs.ccxt.com/router/openapi.yaml`.**
Download it and point codegen at it, import it into
Postman/Insomnia, or diff it between deploys. It is the authority on every field this client
reads; where the two disagree, the spec is right. Rendered prose version:
[/router/docs](https://docs.ccxt.com/router/docs) and
[/router/docs/api](https://docs.ccxt.com/router/docs/api).

**Free to use for now, up to the published rate limit** — not a permanent commitment, so expect a
paid tier eventually. Your existing key is how that would be billed; nothing in the client changes.
Read the limit off the response headers (`x-ratelimit-limit`, `x-ratelimit-remaining`,
`x-ratelimit-reset`) rather than hardcoding a number. A `429` raises `RateLimitExceeded` with the
retry interval folded into the message.

A router that has restarted is alive long before it can price anything. Asked to route in that
window it refuses with `503 cache_cold`, and the client raises **`ExchangeNotAvailable`** — a
retry, distinct from the `ExchangeError` that means something is actually wrong.

**Holdings are POSTed, never put in a URL.** `fetch_route` normally sends a `GET`, but when you pass
`balances` the client switches to `POST /route` and puts every parameter in the body: the service
scrubs holdings from its own logs, but a reverse proxy, an ALB, a CDN, browser history and a
`Referer` all see the full request line, and no in-process redaction reaches them.
`fetch_route_with_balances` does this for you.


**Two flags the client verifies for you**, because one silently lost in transit looks identical to
one never sent. `balances`: the service ignores them entirely if it predates the feature and
answers byte-identically, so `fetch_route` throws unless the router echoes `balancesApplied` (or
`balanceEntryCount`, which is how an *empty* wallet is confirmed) — pass `requireBalancesApplied:
false` to opt out. `requireFullFill`: the one flag that fails *open*, so the client stamps what you
asked for and the safety check makes `partial_fill` **blocking** when you asked for a full fill and
did not get one.

**An empty value is not an omitted one.** Omit `bridges` and you get the default bridge set; send
`bridges=` and you have asked for no bridging at all. Same for `exchanges=` (no venues) and
`balances=` (you hold nothing). The client forwards an empty value rather than dropping it.

**`requestId`** is sent as the `x-request-id` header, so your log and the router's decision log can
be joined; the service mints one when absent.

### Asking the service about itself

| Method | Endpoint | Key? | Answers |
|---|---|---|---|
| `fetch_health()` | `/health` | no | is the process alive — `200` from the first millisecond of boot |
| `fetch_readiness()` | `/ready` | no | can it route yet: book counts, and how many are fresh |
| `fetch_version()` | `/version` | yes | which commit is deployed |
| `fetch_symbols()` | `/symbols` | yes | the symbols it holds a book for |
| `fetch_exchanges_status()` | `/exchanges/status` | yes | per-venue connection health |
| `fetch_cached_order_book(exchange_id, symbol)` | `/orderbook/{exchange}/{symbol}` | yes | the exact book a route was ranked on |

Gate deploys on readiness, not health — `/health` is `200` before a single websocket has connected.
`fetch_readiness()` does **not** raise when the answer is no: the service replies `503` carrying the same
body it returns on `200`, and you need those counts to know why.

```rust
let readiness = router.fetch_readiness().await?;
if router.string_at(&readiness, "status", "") != "ready" {
    println!(
        "{} of {} books are fresh",
        router.number_at(&readiness, "freshCount", 0.0),
        router.number_at(&readiness, "bookCount", 0.0)
    );
}
```

`/metrics` (Prometheus) has no client method — it answers `text/plain` and this class parses every
response as JSON.

**Watching a route.** `watch_route` holds a WebSocket open and calls your hook with each RouteResult as
the books move; return `'stop'` to close cleanly and get the last route back. Every frame is
stamped exactly as `fetch_route` stamps its answer, so it can go straight into the plan builder. Three
endpoint rules differ from `fetch_route`: `balances` and `balanceMode` are **refused** (a socket outlives
the holdings it was opened with — refused client-side, before anything opens), `includeQuotes`
defaults to **false**, and refusals arrive as close codes rather than statuses — `1008` raises
`BadRequest` and `1013` raises `ExchangeNotAvailable`, the same classes the REST path uses. A hook
that throws stops the stream and reaches you, unlike execute's step hook.

### Watching a run, and stopping it — `set_on_step`

**This is where Rust's API diverges most.** The other five ports pass the hook in
`options['onStep']`; Rust installs it on the router. `Value` is a closed enum deriving `Debug`,
`Clone` and `PartialEq` and answering `to_json`, so it cannot carry a closure without redefining
what closure equality and serialisation mean at every `Value` site in the crate.

```rust
use std::sync::Arc;

router.set_on_step(Arc::new(|event: &Value| {
    // return "halt" to stop the route; anything else continues
    if router_str(event, "status") == "partial" { "halt".to_string() } else { String::new() }
}));
let report = router.execute(&plan, &venues, &options).await?;
router.clear_on_step();
```

`OnStepHook` is `Arc<dyn Fn(&Value) -> String + Send + Sync>`. The hook is called after each step
completes AND after its reconciliation, never mid-order, with an event carrying `planId`,
`stepIndex`, `hopIndex`, `status`, `filledAmount`, `outAmount`, `attempt`, `reconciliation`,
`haltReason`, `stepsRemaining` and more.

- **It can only narrow.** `"halt"` stops the route and sets `haltReason` to `halted_by_on_step`;
  nothing it returns resumes a route the reconciliation already halted.
- **Do no I/O in it** — it sits between orders on the money path.
- **A panicking hook cannot take the run down.** It is called inside `catch_unwind`, the failure is
  recorded as `on_step_hook_failed:panic`, and execution continues as if the hook had no opinion —
  losing the report would destroy the only account of orders already live. This does **not** hold
  under `panic = "abort"`, where no construct in any language would help.

`options.retryFailedSteps` (default 0, `retryDelayMs` default 1000) re-places a step the venue
**definitively rejected**. An `outcome_unknown` step is never retried at any setting: it may already
be a live position, and re-placing it is the double-fill this class exists to prevent. The winning
attempt is reported as `attempt`. The router sets no client order id of its own — venues disagree on
length and charset, so whatever you pass in `orderParams` travels untouched.

## Common Pitfalls

### Not loading markets first

```rust
// Wrong — symbol resolution fails
let mut ex = Binance::new(None);
let ticker = ex.fetch_ticker("BTC/USDT", Params::none()).await?;   // BadSymbol

// Correct
let mut ex = Binance::new(None);
ex.load_markets(false, ()).await?;
let ticker = ex.fetch_ticker("BTC/USDT", Params::none()).await?;
```

### Assigning to fields instead of using setters

```rust
// Wrong — the base fields are dynamic `Value`s, this does not compile
exchange.verbose = true;
exchange.apiKey = "...".into();

// Correct
exchange.set_verbose(true);
exchange.set_api_key("...");
```

### Ordering error arms from general to specific

```rust
// Wrong — InvalidOrder swallows OrderNotFound
Err(e) if e.is("InvalidOrder")  => ...,
Err(e) if e.is("OrderNotFound") => ...,   // unreachable

// Correct — specific first
Err(e) if e.is("OrderNotFound") => ...,
Err(e) if e.is("InvalidOrder")  => ...,
```

### Treating `Option<f64>` as a number

```rust
// Wrong — `last` is Option<f64>, not f64
let value = ticker.last * amount;

// Correct — decide what a missing price means
let Some(last) = ticker.last else { return Err(ccxt::ExchangeError::new("BadResponse", "ticker has no last price")) };
let value = last * amount;
```

### Rounding with the panicking precision helpers

```rust
// Wrong — panics when the amount is below the market's amount step
let amount = exchange.amount_to_precision(Some("BTC/USDT"), 0.0000001);

// Correct — the same rounding as a Result
match exchange.checked_amount_to_precision("BTC/USDT", 0.0000001) {
    Ok(amount) => println!("{amount}"),
    Err(e) if e.is("InvalidOrder") => println!("too small: {}", e.message),
    Err(e) => return Err(e),
}
```

### Polling REST for real-time data

```rust
// Wrong — burns rate limit, seconds of latency
loop {
    let t = exchange.fetch_ticker("BTC/USDT", Params::none()).await?;
    tokio::time::sleep(Duration::from_secs(1)).await;
}

// Correct — one connection, push updates
let mut ws = ccxt_pro::Binance::new(None);
ws.load_markets(false, ()).await?;
loop {
    let t = ws.watch_ticker("BTC/USDT", Params::none()).await?;
}
```

### Wrong symbol format

```rust
"BTCUSDT"        // wrong — no separator (that's the exchange-specific id)
"BTC-USDT"       // wrong — dash separator
"btc/usdt"       // wrong — lowercase

"BTC/USDT"       // correct — unified spot symbol
"BTC/USDT:USDT"  // correct — linear perpetual swap
"BTC/USD:BTC"    // correct — inverse swap
```

### Default thread stack size

A stack overflow inside a `fetch_*` call usually means the runtime's worker threads are on the
2 MB default. Build the runtime with `.thread_stack_size(64 * 1024 * 1024)` — see
[Runtime setup](#runtime-setup).

### Sharing one instance across tasks

Every unified method takes `&mut self`, so a single instance cannot be used from two tasks at once.
Wrap it in a `tokio::sync::Mutex` (which serialises the calls) or give each task its own instance.

## Troubleshooting

**`error: no matching package named 'ccxt-pro' found`**
`cargo add ccxt-pro` — the WebSocket venues are a separate crate from `ccxt`.

**`cannot borrow as mutable` on a `watch_*` call**
Two `watch_*` calls from the same instance cannot be awaited concurrently. Use `*_for_symbols`, or a
second instance.

**`no method named 'load_markets' found`**
On a concrete struct, bring the traits into scope: `use ccxt::{ExchangeBase, ExchangeRuntime};`
(`market`/`set_sandbox_mode`/`fetch_*` live on `ExchangeBase`, `load_markets` on
`ExchangeRuntime`). In generic code the bound `E: TypedExchange` brings both.

**`no method named 'fetch_ticker' found`**
The exchange was not compiled in (check the crate's `features`), or the venue does not implement
that method.

**`Err(BadSymbol)`**
Markets were not loaded, or the symbol is not listed. Check `exchange.symbols()`.

**`Err(NotSupported)`**
The venue does not implement that method, or the signer is not ported yet (see
[Known limitations](#known-limitations)). Check `exchange.has` first.

**`Err(AuthenticationError)`**
Verify the key and secret, the key's permissions on the exchange, any IP allowlist, and that the
system clock is synced.

**`Err(InvalidNonce)`**
Sync the system clock; use one exchange instance per API key.

**`Err(RateLimitExceeded)`**
Leave `enable_rate_limit` on, and don't run several instances against one key.

**Stack overflow**
Increase the worker-thread stack size — see [Runtime setup](#runtime-setup).

**A panic message printed but the call returned `Ok`/`Err` anyway**
Expected: transpiled exchange code signals errors by panicking across an internal `catch_unwind`. Install the
no-op panic hook shown in [Runtime setup](#runtime-setup); set `CCXT_SHOW_PANICS=1` to see them
while debugging.

**Long compile times**
The generated crates are large. Drop debug info in dev builds and keep `ccxt-pro` out of the
dependency list unless you stream:

```toml
[profile.dev]
debug = 0
```

### Debugging

```rust
exchange.set_verbose(true);   // logs every HTTP request and response to stderr
```

For a WebSocket venue, `set_verbose(true)` on the `ccxt_pro` instance logs the frames.

## Known limitations

The Rust port is newer than the other bindings. Current gaps:

- **Unimplemented signers** — a few exchange-specific signing schemes are not ported yet (StarkNet
  for `paradex`, `lighter` zk-proofs, `dydx` protobuf transactions, `apex` StarkEx, curve25519).
  They fail loudly with `NotSupported` rather than emitting an invalid signature, so those venues'
  private endpoints are unusable; **public endpoints work**.
- **No typed `un_watch_*` and no `close()`** — see
  [Closing connections](#closing-connections).
- **Not every method is typed** — unified methods have typed signatures; exchange-specific
  helpers and implicit endpoints go through `TypedExchange::call`.
- **Integer precision** — JSON integers above `u64::MAX` fall back to `f64`; values up to
  `u64::MAX` are preserved losslessly.

## Learn More

- [CCXT Manual](https://docs.ccxt.com/)
- [ccxt on crates.io](https://crates.io/crates/ccxt) · [docs.rs](https://docs.rs/ccxt)
- [ccxt-pro on crates.io](https://crates.io/crates/ccxt-pro) · [ccxt-prediction](https://crates.io/crates/ccxt-prediction)
- [Rust examples](https://github.com/ccxt/ccxt/tree/master/examples/rust) — runnable programs for
  every pattern in this guide
- [Supported Exchanges](https://github.com/ccxt/ccxt#supported-cryptocurrency-exchange-markets)
- [GitHub Repository](https://github.com/ccxt/ccxt)
