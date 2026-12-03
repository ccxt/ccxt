// The hand-written WebSocket infra (cache / order_book / ws_client) lives here
// because the base crate (`exchange.rs`, `value.rs`) depends on it. The
// transpiled per-venue WS exchanges were split into the sibling `ccxt-pro`
// crate to keep each `rustc` invocation under the CI runner's memory ceiling.

pub mod cache;
pub mod order_book;
pub mod ws_client;
pub(crate) mod deferred;
pub mod future;

pub use cache::{
    ArrayCache, ArrayCacheByTimestamp, ArrayCacheBySymbolById, ArrayCacheBySymbolBySide,
    ArrayCacheByOutcomeById,
    KIND_ARRAY_CACHE, KIND_ARRAY_CACHE_BY_TIMESTAMP,
    KIND_ARRAY_CACHE_BY_SYMBOL_ID, KIND_ARRAY_CACHE_BY_SYMBOL_SIDE,
};
pub use order_book::{
    OrderBook, IndexedOrderBook, CountedOrderBook,
    Bids, Asks,
    BOOK_PLAIN, BOOK_INDEXED, BOOK_COUNTED,
    SIDE_PLAIN, SIDE_INDEXED, SIDE_COUNTED,
};
