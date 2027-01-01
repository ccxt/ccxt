// CCXT Core – engine runtime library root
//
// Encapsulates the hand-written engine (runtime, Value, HTTP, crypto, Precise,
// OrderRouter, and WS primitives).

#![allow(non_snake_case, dead_code, unused_variables, unused_imports)]
#![allow(clippy::style, clippy::complexity, clippy::perf)]
#![allow(async_fn_in_trait)]

pub mod error;
pub mod value;
mod json_decoder;
pub mod types;
pub mod params;
pub mod exchange;
pub mod precise;
pub mod runtime;

pub mod exchange_errors;
pub mod exchange_stubs;
pub mod order_router;
pub mod order_router_selftest;

pub mod base;
pub mod exchange_generated;
pub mod prediction_exchange;
pub mod prediction_exchange_generated;

pub mod pro;

// ── top-level re-exports ──────────────────────────────────────────────────────

pub use error::{ExchangeError, CaughtError};
pub use params::{Config, Params};
pub use value::{Value, safe_string};
pub use exchange::{Exchange, TypedExchange, ExchangeVisitor};
pub use base::exchanges::{
    DydxExchange, DydxExchangeBase,
    LighterExchange, LighterExchangeBase,
    MexcExchange, MexcExchangeBase,
    StarknetExchange, StarknetExchangeBase,
    ZklinkExchange, ZklinkExchangeBase,
};
pub use order_router::{OrderRouter, RouterVenue, RouterResult};
pub use serde_json;

/// Convenience Result alias used throughout the crate.
pub type Result<T> = std::result::Result<T, ExchangeError>;
