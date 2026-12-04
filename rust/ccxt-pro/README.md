# ccxt-pro

WebSocket (`watch*`) support for [CCXT](https://github.com/ccxt/ccxt) in Rust.

Each exchange struct carries both the streaming surface and the REST surface, so one
instance can subscribe and trade:

```rust
use ccxt_pro::{shared::Binance, Params};

let exchange = Binance::new(None);
exchange.load_markets(false, ()).await?;

let book = exchange.watch_order_book("BTC/USDT", Some(10), Params::none()).await?;
let ticker = exchange.fetch_ticker("BTC/USDT", Params::none()).await?;
```

Requires a Tokio runtime. For the REST-only surface see
[`ccxt`](https://crates.io/crates/ccxt).

## Runtime ownership and concurrency

WebSocket connections, subscriptions, authentication futures, and scheduled
callbacks belong to an exchange instance. Two instances using the same endpoint
do not share their private sessions. Both concrete and shared APIs support
explicit close: concrete types delegate to `Exchange::close(&mut self)`, while
shared handles expose `Shared::close(&self)`. Explicit close cancels pending
futures and waits for socket tasks to stop; another instance is unaffected.
Concrete instance Drop queues cleanup but cannot await completion.

`ccxt_pro::shared::Binance` and `ccxt_pro::shared::Binanceusdm` expose shared `&self` methods.
Cloning either handle shares the same canonical exchange state, connections,
caches, authentication flights, request IDs, HTTP pool, and rate limiter. It
does not create another exchange instance. Pending network operations do not
hold the state lock. A dedicated parser per socket keeps receiving when no
consumer is currently awaiting a watch call.

```rust
let (ticker, balance, orders, server_time) = tokio::join!(
    exchange.watch_ticker("BTC/USDT", Params::none()),
    exchange.watch_balance(Params::none()),
    exchange.watch_orders(None, None, None, Params::none()),
    exchange.fetch_time(Params::none()),
);
exchange.close().await;
```

As in Python, cancelling a direct `watch` cancels its shared flight, whereas
cancelling a `watch_multiple` race only detaches that consumer.
`close()` closes all clones; dropping the last public handle also stops its
transports and scheduled jobs. Reopening a closed session requires a new
instance. Configure through `new`/`with_config`; the synchronous `with_core`
hook exists for low-level configuration and inspection, not asynchronous work.
Shared handles do not expose direct fields or implement the single-owner
`TypedExchange` trait. The existing crate-root `ccxt_pro::Binance` and
`ccxt_pro::Binanceusdm` remain concrete, mutable APIs with their original fields,
setters and `TypedExchange` support. Choose the `shared` namespace explicitly
when concurrent operations on one session are required.

Other venues and the low-level `ccxt_pro::pro::<venue>` structs still use the
single-owner generated API. The `pro::with_exchange` visitor also remains a
single-owner API. Do not wrap an entire watch call in a mutex to emulate a
concurrent session, or assume every venue has been migrated.

The shared workflows are derived from the transpiled Rust cores by
`rust/ccxt-async-gen`, invoked after normal `--ws` regeneration. Protocol,
authentication, signing, and parsers remain sourced from CCXT. This change
does not implement decimal/string-number parity with Python or establish
complete cross-language equivalence.

## Offline runtime tests

For a source-only contribution, run the normal generation steps first:
`npm run export-exchanges`, `npm run emitAPI`, and `npm run transpileRust`.
Generated Rust outputs are local build artifacts, not files to include in a PR.

From the repository root, these use local fixtures, not exchange credentials:

```bash
cargo test --manifest-path rust/Cargo.toml -p ccxt-common --locked
cargo test --manifest-path rust/Cargo.toml -p ccxt-pro --no-default-features --features binance,binanceusdm --test ws_instance_isolation --locked
cargo test --manifest-path rust/Cargo.toml -p ccxt-async-gen --locked
```

The transport tests bind loopback sockets. They cover connection isolation,
shared future generations and cancellation, reconnect/close lifecycle, and
public/private Binance parsing through local HTTP and WebSocket servers.
They also exercise a multi-thread Tokio runtime, same-object simultaneous
OHLCV/balance/orders/REST calls, REST/WS blocking in both directions, shared
authentication, consumer cancellation, last-owner cleanup, and recovery after
a generated business error. No real-account trading validation is implied.

Every venue is behind a cargo feature named after its id; the default `all` compiles every
one. To keep build time and memory down, disable the defaults and list what you use — the
same feature names work on every ccxt crate, so keep the lists in sync:

```toml
ccxt-pro = { version = "4", default-features = false, features = ["binance"] }
```

Documentation: <https://docs.ccxt.com> · Manual: <https://github.com/ccxt/ccxt/wiki>
