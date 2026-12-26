// Native Rust – hand-written domain types.
//
// These mirror the unified structures in wiki/Manual.md.
// Exchange code accesses fields via `Value` maps at runtime; these structs
// are used for the typed wrapper layer (analogous to Go's typed wrappers).

use indexmap::IndexMap as HashMap;
use crate::Value;
use crate::value::safe_string_static as safe_string;

fn value_f64(v: &Value) -> Option<f64> {
    match v {
        Value::Float(f) => Some(*f),
        Value::Int(n)   => Some(*n as f64),
        Value::Str(s)   => s.parse::<f64>().ok(),
        _               => None,
    }
}

fn value_i64(v: &Value) -> Option<i64> {
    match v {
        Value::Int(n)   => Some(*n),
        Value::Float(f) => Some(*f as i64),
        Value::Str(s)   => s.parse::<i64>().ok(),
        _               => None,
    }
}

/// A `{ min, max }` bound from a market's `limits` block. Either side may be
/// absent when the venue does not declare it.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct MinMax {
    pub min: Option<f64>,
    pub max: Option<f64>,
}

impl MinMax {
    fn from_value(v: &Value) -> Self {
        MinMax { min: value_f64(v.at("min")), max: value_f64(v.at("max")) }
    }
    /// `true` when `amount` is within the bound (an absent side never fails).
    pub fn contains(&self, amount: f64) -> bool {
        self.min.map_or(true, |m| amount >= m) && self.max.map_or(true, |m| amount <= m)
    }
}

/// A market's declared order limits. Check these before sending an order —
/// it costs no request and no rate-limit weight.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct MarketLimits {
    pub amount:   MinMax,
    pub price:    MinMax,
    pub cost:     MinMax,
    pub leverage: MinMax,
}

/// A market's tick/step sizes.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct MarketPrecision {
    pub amount: Option<f64>,
    pub price:  Option<f64>,
    pub cost:   Option<f64>,
    pub base:   Option<f64>,
    pub quote:  Option<f64>,
}

/// A unified market / symbol descriptor.
#[derive(Debug, Clone, Default)]
pub struct Market {
    pub id:       Option<String>,
    pub symbol:   String,
    pub base:     String,
    pub quote:    String,
    pub settle:   Option<String>,
    pub base_id:  Option<String>,
    pub quote_id: Option<String>,
    pub market_type: String,   // "spot" | "swap" | "future" | "option"
    pub spot:     bool,
    pub margin:   Option<bool>,
    pub swap:     bool,
    pub future:   bool,
    pub option:   bool,
    pub cfd:      Option<bool>,
    pub tokenized:Option<bool>,
    pub active:   Option<bool>,
    pub contract: bool,
    pub linear:   Option<bool>,
    pub inverse:  Option<bool>,
    pub settle_id: Option<String>,
    pub sub_type: Option<String>,
    pub index:    Option<bool>,
    pub stock:    Option<bool>,
    pub prediction: Option<bool>,
    pub quanto:   Option<bool>,
    pub contract_size: Option<f64>,
    pub expiry:   Option<i64>,
    pub expiry_datetime: Option<String>,
    pub strike:   Option<f64>,
    pub option_type: Option<String>,
    pub product:  Option<String>,
    pub created:  Option<i64>,
    pub taker:    Option<f64>,
    pub maker:    Option<f64>,
    /// Declared order bounds — amount / price / cost / leverage.
    pub limits:   MarketLimits,
    /// Declared tick and step sizes.
    pub precision: MarketPrecision,
    pub raw:      Value,
}

impl Market {
    pub fn from_value(v: Value) -> Self {
        let mut m = Market::default();
        m.id      = safe_string(&v, "id",     None);
        m.symbol  = safe_string(&v, "symbol", None).unwrap_or_default();
        m.base    = safe_string(&v, "base",   None).unwrap_or_default();
        m.quote   = safe_string(&v, "quote",  None).unwrap_or_default();
        m.settle  = safe_string(&v, "settle",  None);
        m.base_id  = safe_string(&v, "baseId",  None);
        m.quote_id = safe_string(&v, "quoteId", None);
        m.market_type = safe_string(&v, "type", None).unwrap_or_else(|| "spot".to_owned());
        m.spot    = v.at("spot").as_bool().unwrap_or(false);
        m.margin  = v.at("margin").as_bool();
        m.swap    = v.at("swap").as_bool().unwrap_or(false);
        m.cfd     = v.at("cfd").as_bool();
        m.tokenized = v.at("tokenized").as_bool();
        m.future  = v.at("future").as_bool().unwrap_or(false);
        m.option  = v.at("option").as_bool().unwrap_or(false);
        m.contract = v.at("contract").as_bool().unwrap_or(false);
        m.linear  = v.at("linear").as_bool();
        m.inverse = v.at("inverse").as_bool();
        m.active  = v.at("active").as_bool();
        m.settle_id = safe_string(&v, "settleId", None);
        m.sub_type = safe_string(&v, "subType", None);
        m.index   = v.at("index").as_bool();
        m.stock   = v.at("stock").as_bool();
        m.prediction = v.at("prediction").as_bool();
        m.quanto  = v.at("quanto").as_bool();
        m.contract_size = value_f64(v.at("contractSize"));
        m.expiry  = value_i64(v.at("expiry"));
        m.expiry_datetime = safe_string(&v, "expiryDatetime", None);
        m.strike  = value_f64(v.at("strike"));
        m.option_type = safe_string(&v, "optionType", None);
        m.product = safe_string(&v, "product", None);
        m.created = value_i64(v.at("created"));
        m.taker   = value_f64(v.at("taker"));
        m.maker   = value_f64(v.at("maker"));
        let limits = v.at("limits");
        m.limits = MarketLimits {
            amount:   MinMax::from_value(limits.at("amount")),
            price:    MinMax::from_value(limits.at("price")),
            cost:     MinMax::from_value(limits.at("cost")),
            leverage: MinMax::from_value(limits.at("leverage")),
        };
        let precision = v.at("precision");
        m.precision = MarketPrecision {
            amount: value_f64(precision.at("amount")),
            price:  value_f64(precision.at("price")),
            cost:   value_f64(precision.at("cost")),
            base:   value_f64(precision.at("base")),
            quote:  value_f64(precision.at("quote")),
        };
        m.raw     = v;
        m
    }
}

/// A unified ticker. Mirrors the TS `Ticker` interface (`ts/src/base/types.ts`).
#[derive(Debug, Clone, Default)]
pub struct Ticker {
    pub symbol:         String,
    pub timestamp:      Option<i64>,
    pub datetime:       Option<String>,
    pub high:           Option<f64>,
    pub low:            Option<f64>,
    pub bid:            Option<f64>,
    pub bid_volume:     Option<f64>,
    pub ask:            Option<f64>,
    pub ask_volume:     Option<f64>,
    pub vwap:           Option<f64>,
    pub open:           Option<f64>,
    pub close:          Option<f64>,
    pub last:           Option<f64>,
    pub previous_close: Option<f64>,
    pub change:         Option<f64>,
    pub percentage:     Option<f64>,
    pub average:        Option<f64>,
    pub base_volume:    Option<f64>,
    pub quote_volume:   Option<f64>,
    pub index_price:    Option<f64>,
    pub mark_price:     Option<f64>,
    pub raw:            Value,
}

impl Ticker {
    pub fn from_value(v: Value) -> Self {
        let mut t = Ticker::default();
        t.symbol         = safe_string(&v, "symbol",      None).unwrap_or_default();
        t.timestamp      = value_i64(v.at("timestamp"));
        t.datetime       = safe_string(&v, "datetime",    None);
        t.high           = value_f64(v.at("high"));
        t.low            = value_f64(v.at("low"));
        t.bid            = value_f64(v.at("bid"));
        t.bid_volume     = value_f64(v.at("bidVolume"));
        t.ask            = value_f64(v.at("ask"));
        t.ask_volume     = value_f64(v.at("askVolume"));
        t.vwap           = value_f64(v.at("vwap"));
        t.open           = value_f64(v.at("open"));
        t.close          = value_f64(v.at("close"));
        t.last           = value_f64(v.at("last"));
        t.previous_close = value_f64(v.at("previousClose"));
        t.change         = value_f64(v.at("change"));
        t.percentage     = value_f64(v.at("percentage"));
        t.average        = value_f64(v.at("average"));
        t.base_volume    = value_f64(v.at("baseVolume"));
        t.quote_volume   = value_f64(v.at("quoteVolume"));
        t.index_price    = value_f64(v.at("indexPrice"));
        t.mark_price     = value_f64(v.at("markPrice"));
        t.raw = v;
        t
    }
}

/// A unified trade record. Mirrors the TS `Trade` interface.
#[derive(Debug, Clone, Default)]
pub struct Trade {
    pub id:             Option<String>,
    pub order:          Option<String>,
    pub symbol:         String,
    pub timestamp:      Option<i64>,
    pub datetime:       Option<String>,
    pub trade_type:     Option<String>,   // "limit" | "market"
    pub side:           Option<String>,
    pub taker_or_maker: Option<String>,   // "taker" | "maker"
    pub price:          Option<f64>,
    pub amount:         Option<f64>,
    pub cost:           Option<f64>,
    pub fee:            Option<Fee>,
    pub raw:            Value,
}

impl Trade {
    pub fn from_value(v: Value) -> Self {
        let mut t = Trade::default();
        t.id             = safe_string(&v, "id",        None);
        t.order          = safe_string(&v, "order",     None);
        t.symbol         = safe_string(&v, "symbol",    None).unwrap_or_default();
        t.timestamp      = value_i64(v.at("timestamp"));
        t.datetime       = safe_string(&v, "datetime",  None);
        t.trade_type     = safe_string(&v, "type",      None);
        t.side           = safe_string(&v, "side",      None);
        t.taker_or_maker = safe_string(&v, "takerOrMaker", None);
        t.price          = value_f64(v.at("price"));
        t.amount         = value_f64(v.at("amount"));
        t.cost           = value_f64(v.at("cost"));
        t.fee            = match v.at("fee").to_owned() {
            fee @ Value::Dict(_) => Some(Fee::from_value(fee)),
            _ => None,
        };
        t.raw = v;
        t
    }
}

/// A unified order. Mirrors the TS `Order` interface.
#[derive(Debug, Clone, Default)]
pub struct Order {
    pub id:        Option<String>,
    pub client_order_id: Option<String>,
    pub symbol:    String,
    pub timestamp: Option<i64>,
    pub datetime:  Option<String>,
    pub last_trade_timestamp:  Option<i64>,
    pub last_update_timestamp: Option<i64>,
    pub status:    Option<String>,   // "open" | "closed" | "canceled" | "expired"
    pub order_type:Option<String>,   // "limit" | "market"
    pub time_in_force: Option<String>, // "GTC" | "IOC" | "FOK" | "PO"
    pub side:      Option<String>,   // "buy" | "sell"
    pub price:     Option<f64>,
    pub average:   Option<f64>,
    pub amount:    Option<f64>,
    pub filled:    Option<f64>,
    pub remaining: Option<f64>,
    pub cost:      Option<f64>,
    pub trigger_price:     Option<f64>,
    pub stop_price:        Option<f64>,   // deprecated alias of `trigger_price`
    pub take_profit_price: Option<f64>,
    pub stop_loss_price:   Option<f64>,
    pub post_only:   Option<bool>,
    pub reduce_only: Option<bool>,
    pub trades:    Vec<Trade>,
    pub fee:       Option<HashMap<String, Value>>,
    pub raw:       Value,
}

impl Order {
    pub fn from_value(v: Value) -> Self {
        let mut o = Order::default();
        o.id              = safe_string(&v, "id",            None);
        o.client_order_id = safe_string(&v, "clientOrderId", None);
        o.symbol          = safe_string(&v, "symbol",        None).unwrap_or_default();
        o.timestamp       = value_i64(v.at("timestamp"));
        o.datetime        = safe_string(&v, "datetime",      None);
        o.last_trade_timestamp  = value_i64(v.at("lastTradeTimestamp"));
        o.last_update_timestamp = value_i64(v.at("lastUpdateTimestamp"));
        o.status          = safe_string(&v, "status",        None);
        o.order_type      = safe_string(&v, "type",          None);
        o.time_in_force   = safe_string(&v, "timeInForce",   None);
        o.side            = safe_string(&v, "side",          None);
        o.price           = value_f64(v.at("price"));
        o.average         = value_f64(v.at("average"));
        o.amount          = value_f64(v.at("amount"));
        o.filled          = value_f64(v.at("filled"));
        o.remaining       = value_f64(v.at("remaining"));
        o.cost            = value_f64(v.at("cost"));
        o.trigger_price     = value_f64(v.at("triggerPrice"));
        o.stop_price        = value_f64(v.at("stopPrice"));
        o.take_profit_price = value_f64(v.at("takeProfitPrice"));
        o.stop_loss_price   = value_f64(v.at("stopLossPrice"));
        o.post_only       = v.at("postOnly").as_bool();
        o.reduce_only     = v.at("reduceOnly").as_bool();
        o.trades          = vec_from_value(v.at("trades"), Trade::from_value);
        o.fee             = match v.at("fee") {
            Value::Dict(m) => Some((**m).clone()),
            _ => None,
        };
        o.raw = v;
        o
    }
}

/// A unified order-book snapshot.
#[derive(Debug, Clone, Default)]
pub struct OrderBook {
    pub symbol:    Option<String>,
    pub timestamp: Option<i64>,
    pub datetime:  Option<String>,
    pub bids:      Vec<[f64; 2]>,
    pub asks:      Vec<[f64; 2]>,
    pub nonce:     Option<i64>,
    pub raw:       Value,
}

impl OrderBook {
    pub fn from_value(v: Value) -> Self {
        let mut ob = OrderBook::default();
        ob.symbol    = safe_string(&v, "symbol",    None);
        ob.timestamp = value_i64(&crate::value::KeyRead::key_read(&v, "timestamp"));
        ob.datetime  = safe_string(&v, "datetime",  None);
        ob.nonce     = value_i64(&crate::value::KeyRead::key_read(&v, "nonce"));
        // `bids`/`asks` are arrays of `[price, amount]` pairs. Walk the
        // outer `Value::Arr` and pull the first two numeric entries of each
        // inner row. A row that isn't a 2+ element array of parseable numbers
        // is DROPPED rather than emitted as `[NaN, NaN]` — a NaN level is not a
        // valid book entry and would corrupt best-bid/ask and depth math
        // downstream (review #7).
        let extract_side = |key: &str| -> Vec<[f64; 2]> {
            let side = v.at(key);
            // A resolved WS book keeps its sides as shared markers (entries in
            // the side store), not inline arrays — read those levels straight
            // from the store as `[price, amount]` pairs (no intermediate Value
            // clone). Without this the match below misses and the typed book
            // comes back empty. Falls through to plain-array parsing otherwise.
            if let Some(pairs) = crate::value::side_price_amounts(side) {
                return pairs;
            }
            match side {
                Value::Arr(rows) => rows.iter().filter_map(|row| {
                    let num = |cell: Option<&Value>| -> f64 {
                        match cell {
                            Some(Value::Float(f)) => *f,
                            Some(Value::Int(n))   => *n as f64,
                            Some(Value::Str(s))   => s.parse().unwrap_or(f64::NAN),
                            _ => f64::NAN,
                        }
                    };
                    let (price, amt) = match row {
                        Value::Arr(r) => (num(r.first()), num(r.get(1))),
                        _ => (f64::NAN, f64::NAN),
                    };
                    if price.is_nan() || amt.is_nan() { None } else { Some([price, amt]) }
                }).collect(),
                _ => Vec::new(),
            }
        };
        ob.bids = extract_side("bids");
        ob.asks = extract_side("asks");
        ob.raw  = v;
        ob
    }
}

/// One level-3 (per-order) book entry: `[price, amount, orderId]`.
#[derive(Debug, Clone, Default)]
pub struct OrderBookL3Entry {
    pub price:    f64,
    pub amount:   f64,
    pub order_id: Option<String>,
}

/// A unified level-3 (per-order, non-aggregated) order-book snapshot.
#[derive(Debug, Clone, Default)]
pub struct OrderBookL3 {
    pub symbol:    Option<String>,
    pub timestamp: Option<i64>,
    pub datetime:  Option<String>,
    pub bids:      Vec<OrderBookL3Entry>,
    pub asks:      Vec<OrderBookL3Entry>,
    pub nonce:     Option<i64>,
    pub raw:       Value,
}

impl OrderBookL3 {
    pub fn from_value(v: Value) -> Self {
        let mut ob = OrderBookL3::default();
        ob.symbol    = safe_string(&v, "symbol",    None);
        ob.timestamp = value_i64(&crate::value::KeyRead::key_read(&v, "timestamp"));
        ob.datetime  = safe_string(&v, "datetime",  None);
        ob.nonce     = value_i64(&crate::value::KeyRead::key_read(&v, "nonce"));
        // Rows are `[price, amount, orderId]`. Rows whose price/amount are not
        // parseable numbers are dropped (same policy as `OrderBook`).
        let extract_side = |key: &str| -> Vec<OrderBookL3Entry> {
            let side = v.at(key);
            match side {
                Value::Arr(rows) => rows.iter().filter_map(|row| {
                    let num = |cell: Option<&Value>| -> f64 {
                        match cell {
                            Some(Value::Float(f)) => *f,
                            Some(Value::Int(n))   => *n as f64,
                            Some(Value::Str(s))   => s.parse().unwrap_or(f64::NAN),
                            _ => f64::NAN,
                        }
                    };
                    let r = match row {
                        Value::Arr(r) => r,
                        _ => return None,
                    };
                    let price  = num(r.first());
                    let amount = num(r.get(1));
                    if price.is_nan() || amount.is_nan() {
                        return None;
                    }
                    let order_id = match r.get(2) {
                        Some(Value::Str(s))   => Some(s.to_string()),
                        Some(Value::Int(n))   => Some(n.to_string()),
                        Some(Value::Float(f)) => Some(f.to_string()),
                        _ => None,
                    };
                    Some(OrderBookL3Entry { price, amount, order_id })
                }).collect(),
                _ => Vec::new(),
            }
        };
        ob.bids = extract_side("bids");
        ob.asks = extract_side("asks");
        ob.raw  = v;
        ob
    }
}

/// A unified OHLCV candle: [timestamp, open, high, low, close, volume].
pub type OHLCV = [f64; 6];

/// Unified balance / account info.
#[derive(Debug, Clone, Default)]
pub struct Balances {
    pub info:  Value,
    pub free:  HashMap<String, f64>,
    pub used:  HashMap<String, f64>,
    pub total: HashMap<String, f64>,
    /// The full unified balance dict this was decoded from.
    pub raw:   Value,
}

impl Balances {
    pub fn from_value(v: Value) -> Self {
        let mut b = Balances::default();
        b.info = v.at("info").to_owned();
        // The top-level `free`/`used`/`total` keys are dicts of
        // `<currency-code> → number`. Walk them and collect.
        let extract = |key: &str| -> HashMap<String, f64> {
            let m = v.at(key);
            match m {
                Value::Dict(d) => d.iter().filter_map(|(k, val)| {
                    let n = match val {
                        Value::Float(f) => Some(*f),
                        Value::Int(n)   => Some(*n as f64),
                        Value::Str(s)   => s.parse().ok(),
                        _ => None,
                    }?;
                    Some((k.clone(), n))
                }).collect(),
                _ => HashMap::new(),
            }
        };
        b.free  = extract("free");
        b.used  = extract("used");
        b.total = extract("total");
        b.raw = v;
        b
    }
}

/// Unified transaction (deposit / withdrawal). Mirrors the TS `Transaction` interface.
#[derive(Debug, Clone, Default)]
pub struct Transaction {
    pub id:           Option<String>,
    pub txid:         Option<String>,
    pub timestamp:    Option<i64>,
    pub datetime:     Option<String>,
    pub address:      Option<String>,
    pub address_from: Option<String>,
    pub address_to:   Option<String>,
    pub tag:          Option<String>,
    pub tag_from:     Option<String>,
    pub tag_to:       Option<String>,
    pub tx_type:      Option<String>,   // "deposit" | "withdrawal"
    pub amount:       Option<f64>,
    pub currency:     Option<String>,
    pub status:       Option<String>,   // "pending" | "ok" | "failed" | "canceled"
    pub updated:      Option<i64>,
    pub fee:          Option<Fee>,
    pub network:      Option<String>,
    pub comment:      Option<String>,
    pub internal:     Option<bool>,
    pub raw:          Value,
}

impl Transaction {
    pub fn from_value(v: Value) -> Self {
        let mut t = Transaction::default();
        t.id           = safe_string(&v, "id",          None);
        t.txid         = safe_string(&v, "txid",        None);
        t.timestamp    = value_i64(v.at("timestamp"));
        t.datetime     = safe_string(&v, "datetime",    None);
        t.address      = safe_string(&v, "address",     None);
        t.address_from = safe_string(&v, "addressFrom", None);
        t.address_to   = safe_string(&v, "addressTo",   None);
        t.tag          = safe_string(&v, "tag",         None);
        t.tag_from     = safe_string(&v, "tagFrom",     None);
        t.tag_to       = safe_string(&v, "tagTo",       None);
        t.tx_type      = safe_string(&v, "type",        None);
        t.amount       = value_f64(v.at("amount"));
        t.currency     = safe_string(&v, "currency",    None);
        t.status       = safe_string(&v, "status",      None);
        t.updated      = value_i64(v.at("updated"));
        t.fee          = match v.at("fee").to_owned() {
            fee @ Value::Dict(_) => Some(Fee::from_value(fee)),
            _ => None,
        };
        t.network      = safe_string(&v, "network",     None);
        t.comment      = safe_string(&v, "comment",     None);
        t.internal     = v.at("internal").as_bool();
        t.raw = v;
        t
    }
}

/// Unified currency descriptor.
#[derive(Debug, Clone, Default)]
pub struct Currency {
    pub id:        Option<String>,
    pub code:      Option<String>,
    pub name:      Option<String>,
    pub active:    Option<bool>,
    pub precision: Option<f64>,
    pub raw:       Value,
}

impl Currency {
    pub fn from_value(v: Value) -> Self {
        let mut c = Currency::default();
        c.id        = safe_string(&v, "id",   None);
        c.code      = safe_string(&v, "code", None);
        c.name      = safe_string(&v, "name", None);
        c.active    = v.at("active").as_bool();
        c.precision = value_f64(v.at("precision"));
        c.raw = v;
        c
    }
}

/// Unified position (derivatives). Mirrors the TS `Position` interface.
#[derive(Debug, Clone, Default)]
pub struct Position {
    pub id:               Option<String>,
    pub symbol:           String,
    pub timestamp:        Option<i64>,
    pub datetime:         Option<String>,
    pub side:             Option<String>,
    pub contracts:        Option<f64>,
    pub contract_size:    Option<f64>,
    pub notional:         Option<f64>,
    pub entry_price:      Option<f64>,
    pub mark_price:       Option<f64>,
    pub last_price:       Option<f64>,
    pub liquidation_price: Option<f64>,
    pub unrealized_pnl:   Option<f64>,
    pub realized_pnl:     Option<f64>,
    pub position_margin: Option<f64>,
    pub collateral:       Option<f64>,
    pub leverage:         Option<f64>,
    /// Unified `marginMode` ("cross" | "isolated").
    pub margin_mode:      Option<String>,
    /// Deprecated `marginType` key still emitted by a few venues; prefer `margin_mode`.
    pub margin_type:      Option<String>,
    pub hedged:           Option<bool>,
    pub maintenance_margin:            Option<f64>,
    pub maintenance_margin_percentage: Option<f64>,
    pub initial_margin:                Option<f64>,
    pub initial_margin_percentage:     Option<f64>,
    pub margin_ratio:     Option<f64>,
    pub percentage:       Option<f64>,
    pub last_update_timestamp: Option<i64>,
    pub stop_loss_price:   Option<f64>,
    pub take_profit_price: Option<f64>,
    pub raw:              Value,
}

impl Position {
    pub fn from_value(v: Value) -> Self {
        let mut p = Position::default();
        p.id             = safe_string(&v, "id",     None);
        p.symbol         = safe_string(&v, "symbol", None).unwrap_or_default();
        p.timestamp      = value_i64(v.at("timestamp"));
        p.datetime       = safe_string(&v, "datetime",   None);
        p.side           = safe_string(&v, "side",   None);
        p.contracts      = value_f64(v.at("contracts"));
        p.contract_size  = value_f64(v.at("contractSize"));
        p.notional       = value_f64(v.at("notional"));
        p.entry_price    = value_f64(v.at("entryPrice"));
        p.mark_price     = value_f64(v.at("markPrice"));
        p.last_price     = value_f64(v.at("lastPrice"));
        p.liquidation_price = value_f64(v.at("liquidationPrice"));
        p.unrealized_pnl = value_f64(v.at("unrealizedPnl"));
        p.realized_pnl   = value_f64(v.at("realizedPnl"));
        p.position_margin = value_f64(v.at("positionMargin"));
        p.collateral     = value_f64(v.at("collateral"));
        p.leverage       = value_f64(v.at("leverage"));
        p.margin_mode    = safe_string(&v, "marginMode",   None);
        p.margin_type    = safe_string(&v, "marginType",   None);
        p.hedged         = v.at("hedged").as_bool();
        p.maintenance_margin            = value_f64(v.at("maintenanceMargin"));
        p.maintenance_margin_percentage = value_f64(v.at("maintenanceMarginPercentage"));
        p.initial_margin                = value_f64(v.at("initialMargin"));
        p.initial_margin_percentage     = value_f64(v.at("initialMarginPercentage"));
        p.margin_ratio   = value_f64(v.at("marginRatio"));
        p.percentage     = value_f64(v.at("percentage"));
        p.last_update_timestamp = value_i64(v.at("lastUpdateTimestamp"));
        p.stop_loss_price   = value_f64(v.at("stopLossPrice"));
        p.take_profit_price = value_f64(v.at("takeProfitPrice"));
        p.raw = v;
        p
    }
}

/// Unified transfer record.
#[derive(Debug, Clone, Default)]
pub struct Transfer {
    pub id:        Option<String>,
    pub timestamp: Option<i64>,
    pub datetime:  Option<String>,
    pub currency:  Option<String>,
    pub amount:    Option<f64>,
    pub from_account: Option<String>,
    pub to_account:   Option<String>,
    pub status:    Option<String>,
    pub raw:       Value,
}

impl Transfer {
    pub fn from_value(v: Value) -> Self {
        let mut t = Transfer::default();
        t.id           = safe_string(&v, "id",        None);
        t.timestamp    = value_i64(v.at("timestamp"));
        t.datetime     = safe_string(&v, "datetime",  None);
        t.currency     = safe_string(&v, "currency",  None);
        t.amount       = value_f64(v.at("amount"));
        t.from_account = safe_string(&v, "fromAccount", None);
        t.to_account   = safe_string(&v, "toAccount",   None);
        t.status       = safe_string(&v, "status",   None);
        t.raw = v;
        t
    }
}

/// Unified ledger entry. Mirrors the TS `LedgerEntry` interface.
#[derive(Debug, Clone, Default)]
pub struct LedgerEntry {
    pub id:        Option<String>,
    pub timestamp: Option<i64>,
    pub datetime:  Option<String>,
    pub direction: Option<String>,   // "in" | "out"
    pub account:   Option<String>,
    pub reference_id:      Option<String>,
    pub reference_account: Option<String>,
    pub entry_type: Option<String>,  // "trade" | "transaction" | "fee" | …
    pub amount:    Option<f64>,
    pub currency:  Option<String>,
    pub before:    Option<f64>,
    pub after:     Option<f64>,
    pub status:    Option<String>,
    pub fee:       Option<Fee>,
    pub raw:       Value,
}

impl LedgerEntry {
    pub fn from_value(v: Value) -> Self {
        let mut l = LedgerEntry::default();
        l.id        = safe_string(&v, "id",        None);
        l.timestamp = value_i64(v.at("timestamp"));
        l.datetime  = safe_string(&v, "datetime",  None);
        l.direction = safe_string(&v, "direction", None);
        l.account   = safe_string(&v, "account",   None);
        l.reference_id      = safe_string(&v, "referenceId",      None);
        l.reference_account = safe_string(&v, "referenceAccount", None);
        l.entry_type = safe_string(&v, "type",     None);
        l.amount    = value_f64(v.at("amount"));
        l.currency  = safe_string(&v, "currency",  None);
        l.before    = value_f64(v.at("before"));
        l.after     = value_f64(v.at("after"));
        l.status    = safe_string(&v, "status",    None);
        l.fee       = match v.at("fee").to_owned() {
            fee @ Value::Dict(_) => Some(Fee::from_value(fee)),
            _ => None,
        };
        l.raw = v;
        l
    }
}

/// Unified funding rate. Mirrors the TS `FundingRate` interface.
#[derive(Debug, Clone, Default)]
pub struct FundingRate {
    pub symbol:        String,
    pub funding_rate:  Option<f64>,
    pub timestamp:     Option<i64>,
    pub datetime:      Option<String>,
    pub mark_price:    Option<f64>,
    pub index_price:   Option<f64>,
    pub interest_rate: Option<f64>,
    pub estimated_settle_price: Option<f64>,
    pub funding_timestamp: Option<i64>,
    pub funding_datetime:  Option<String>,
    pub next_funding_timestamp: Option<i64>,
    pub next_funding_datetime:  Option<String>,
    pub next_funding_rate:      Option<f64>,
    pub previous_funding_timestamp: Option<i64>,
    pub previous_funding_datetime:  Option<String>,
    pub previous_funding_rate:      Option<f64>,
    pub interval:      Option<String>,
    pub raw:           Value,
}

impl FundingRate {
    pub fn from_value(v: Value) -> Self {
        let mut f = FundingRate::default();
        f.symbol       = safe_string(&v, "symbol", None).unwrap_or_default();
        f.funding_rate = value_f64(v.at("fundingRate"));
        f.timestamp    = value_i64(v.at("timestamp"));
        f.datetime     = safe_string(&v, "datetime", None);
        f.mark_price    = value_f64(v.at("markPrice"));
        f.index_price   = value_f64(v.at("indexPrice"));
        f.interest_rate = value_f64(v.at("interestRate"));
        f.estimated_settle_price = value_f64(v.at("estimatedSettlePrice"));
        f.funding_timestamp = value_i64(v.at("fundingTimestamp"));
        f.funding_datetime  = safe_string(&v, "fundingDatetime",   None);
        f.next_funding_timestamp = value_i64(v.at("nextFundingTimestamp"));
        f.next_funding_datetime  = safe_string(&v, "nextFundingDatetime",   None);
        f.next_funding_rate      = value_f64(v.at("nextFundingRate"));
        f.previous_funding_timestamp = value_i64(v.at("previousFundingTimestamp"));
        f.previous_funding_datetime  = safe_string(&v, "previousFundingDatetime",   None);
        f.previous_funding_rate      = value_f64(v.at("previousFundingRate"));
        f.interval     = safe_string(&v, "interval", None);
        f.raw = v;
        f
    }
}

/// Unified greeks (options). Mirrors the TS `Greeks` interface.
#[derive(Debug, Clone, Default)]
pub struct Greeks {
    pub symbol:    String,
    pub timestamp: Option<i64>,
    pub datetime:  Option<String>,
    pub delta:     Option<f64>,
    pub gamma:     Option<f64>,
    pub theta:     Option<f64>,
    pub vega:      Option<f64>,
    pub rho:       Option<f64>,
    pub vanna:     Option<f64>,
    pub volga:     Option<f64>,
    pub charm:     Option<f64>,
    pub bid_size:  Option<f64>,
    pub ask_size:  Option<f64>,
    pub bid_implied_volatility:  Option<f64>,
    pub ask_implied_volatility:  Option<f64>,
    pub mark_implied_volatility: Option<f64>,
    pub bid_price:  Option<f64>,
    pub ask_price:  Option<f64>,
    pub mark_price: Option<f64>,
    pub last_price: Option<f64>,
    pub underlying_price: Option<f64>,
    pub raw:       Value,
}

impl Greeks {
    pub fn from_value(v: Value) -> Self {
        let mut g = Greeks::default();
        g.symbol    = safe_string(&v, "symbol", None).unwrap_or_default();
        g.timestamp = value_i64(v.at("timestamp"));
        g.datetime  = safe_string(&v, "datetime",  None);
        g.delta  = value_f64(v.at("delta"));
        g.gamma  = value_f64(v.at("gamma"));
        g.theta  = value_f64(v.at("theta"));
        g.vega   = value_f64(v.at("vega"));
        g.rho    = value_f64(v.at("rho"));
        g.vanna  = value_f64(v.at("vanna"));
        g.volga  = value_f64(v.at("volga"));
        g.charm  = value_f64(v.at("charm"));
        g.bid_size = value_f64(v.at("bidSize"));
        g.ask_size = value_f64(v.at("askSize"));
        g.bid_implied_volatility  = value_f64(v.at("bidImpliedVolatility"));
        g.ask_implied_volatility  = value_f64(v.at("askImpliedVolatility"));
        g.mark_implied_volatility = value_f64(v.at("markImpliedVolatility"));
        g.bid_price  = value_f64(v.at("bidPrice"));
        g.ask_price  = value_f64(v.at("askPrice"));
        g.mark_price = value_f64(v.at("markPrice"));
        g.last_price = value_f64(v.at("lastPrice"));
        g.underlying_price = value_f64(v.at("underlyingPrice"));
        g.raw = v;
        g
    }
}

/// A single trading-fee descriptor (per currency or per side).
#[derive(Debug, Clone, Default)]
pub struct Fee {
    pub currency: Option<String>,
    pub cost:     Option<f64>,
    pub rate:     Option<f64>,
    pub raw:      Value,
}

impl Fee {
    pub fn from_value(v: Value) -> Self {
        let mut f = Fee::default();
        f.currency = safe_string(&v, "currency", None);
        f.cost     = value_f64(v.at("cost"));
        f.rate     = value_f64(v.at("rate"));
        f.raw = v;
        f
    }
}

/// Unified trading-fee descriptor (per-symbol maker / taker).
#[derive(Debug, Clone, Default)]
pub struct TradingFee {
    pub symbol:     Option<String>,
    pub maker:      Option<f64>,
    pub taker:      Option<f64>,
    pub percentage: Option<bool>,
    pub tier_based: Option<bool>,
    pub raw:        Value,
}

impl TradingFee {
    pub fn from_value(v: Value) -> Self {
        let mut t = TradingFee::default();
        t.symbol     = safe_string(&v, "symbol", None);
        t.maker      = value_f64(v.at("maker"));
        t.taker      = value_f64(v.at("taker"));
        t.percentage = v.at("percentage").as_bool();
        t.tier_based = v.at("tierBased").as_bool();
        t.raw = v;
        t
    }
}

/// Unified liquidation record.
#[derive(Debug, Clone, Default)]
pub struct Liquidation {
    pub symbol:    String,
    pub timestamp: Option<i64>,
    pub datetime:  Option<String>,
    pub price:     Option<f64>,
    pub base_value:  Option<f64>,
    pub quote_value: Option<f64>,
    pub contracts:     Option<f64>,
    pub contract_size: Option<f64>,
    pub side:      Option<String>,   // "buy" | "sell"
    pub raw:       Value,
}

impl Liquidation {
    pub fn from_value(v: Value) -> Self {
        let mut l = Liquidation::default();
        l.symbol      = safe_string(&v, "symbol", None).unwrap_or_default();
        l.timestamp   = value_i64(v.at("timestamp"));
        l.datetime    = safe_string(&v, "datetime", None);
        l.price       = value_f64(v.at("price"));
        l.base_value  = value_f64(v.at("baseValue"));
        l.quote_value = value_f64(v.at("quoteValue"));
        l.contracts     = value_f64(v.at("contracts"));
        l.contract_size = value_f64(v.at("contractSize"));
        l.side        = safe_string(&v, "side", None);
        l.raw = v;
        l
    }
}

/// Unified open-interest snapshot.
#[derive(Debug, Clone, Default)]
pub struct OpenInterest {
    pub symbol:    String,
    pub timestamp: Option<i64>,
    pub datetime:  Option<String>,
    pub open_interest_amount: Option<f64>,
    pub open_interest_value:  Option<f64>,
    pub base_volume:  Option<f64>,
    pub quote_volume: Option<f64>,
    pub raw:       Value,
}

impl OpenInterest {
    pub fn from_value(v: Value) -> Self {
        let mut o = OpenInterest::default();
        o.symbol    = safe_string(&v, "symbol", None).unwrap_or_default();
        o.timestamp = value_i64(v.at("timestamp"));
        o.datetime  = safe_string(&v, "datetime",  None);
        o.open_interest_amount = value_f64(v.at("openInterestAmount"));
        o.open_interest_value  = value_f64(v.at("openInterestValue"));
        o.base_volume  = value_f64(v.at("baseVolume"));
        o.quote_volume = value_f64(v.at("quoteVolume"));
        o.raw = v;
        o
    }
}

/// Exchange-wide status snapshot.
#[derive(Debug, Clone, Default)]
pub struct Status {
    pub status:    Option<String>,
    pub updated:   Option<i64>,
    pub eta:       Option<i64>,
    pub url:       Option<String>,
    pub raw:       Value,
}

impl Status {
    pub fn from_value(v: Value) -> Self {
        let mut s = Status::default();
        s.status  = safe_string(&v, "status", None);
        s.updated = value_i64(v.at("updated"));
        s.eta     = value_i64(v.at("eta"));
        s.url     = safe_string(&v, "url",     None);
        s.raw = v;
        s
    }
}

/// Unified margin mode per symbol.
#[derive(Debug, Clone, Default)]
pub struct MarginMode {
    pub symbol:      Option<String>,
    pub margin_mode: Option<String>,
    pub raw:         Value,
}

impl MarginMode {
    pub fn from_value(v: Value) -> Self {
        let mut m = MarginMode::default();
        m.symbol      = safe_string(&v, "symbol", None);
        m.margin_mode = safe_string(&v, "marginMode", None);
        m.raw = v;
        m
    }
}

/// Unified leverage per symbol.
#[derive(Debug, Clone, Default)]
pub struct Leverage {
    pub symbol:        Option<String>,
    pub margin_mode:   Option<String>,
    pub long_leverage: Option<f64>,
    pub short_leverage: Option<f64>,
    pub raw:           Value,
}

impl Leverage {
    pub fn from_value(v: Value) -> Self {
        let mut l = Leverage::default();
        l.symbol         = safe_string(&v, "symbol", None);
        l.margin_mode    = safe_string(&v, "marginMode", None);
        l.long_leverage  = value_f64(v.at("longLeverage"));
        l.short_leverage = value_f64(v.at("shortLeverage"));
        l.raw = v;
        l
    }
}

/// One bracket in a leverage-tier ladder.
#[derive(Debug, Clone, Default)]
pub struct LeverageTier {
    pub tier:           Option<f64>,
    pub symbol:         Option<String>,
    pub currency:       Option<String>,
    pub min_notional:   Option<f64>,
    pub max_notional:   Option<f64>,
    pub maintenance_margin_rate: Option<f64>,
    pub max_leverage:   Option<f64>,
    pub raw:            Value,
}

impl LeverageTier {
    pub fn from_value(v: Value) -> Self {
        let mut t = LeverageTier::default();
        t.tier           = value_f64(v.at("tier"));
        t.symbol         = safe_string(&v, "symbol", None);
        t.currency       = safe_string(&v, "currency", None);
        t.min_notional   = value_f64(v.at("minNotional"));
        t.max_notional   = value_f64(v.at("maxNotional"));
        t.maintenance_margin_rate = value_f64(v.at("maintenanceMarginRate"));
        t.max_leverage   = value_f64(v.at("maxLeverage"));
        t.raw = v;
        t
    }
}

/// Unified borrow / lending rate.
#[derive(Debug, Clone, Default)]
pub struct BorrowRate {
    pub currency:  Option<String>,
    pub rate:      Option<f64>,
    pub period:    Option<i64>,
    pub timestamp: Option<i64>,
    pub datetime:  Option<String>,
    pub raw:       Value,
}

impl BorrowRate {
    pub fn from_value(v: Value) -> Self {
        let mut r = BorrowRate::default();
        r.currency  = safe_string(&v, "currency", None);
        r.rate      = value_f64(v.at("rate"));
        r.period    = value_i64(v.at("period"));
        r.timestamp = value_i64(v.at("timestamp"));
        r.datetime  = safe_string(&v, "datetime", None);
        r.raw = v;
        r
    }
}

/// Unified borrow-interest record (margin interest accrued on a borrow).
/// Distinct from `BorrowRate` — it carries accrued interest and the borrowed
/// amount, not a periodic rate (review #7: `fetchBorrowInterest` was wrongly
/// mapped to `BorrowRate`).
#[derive(Debug, Clone, Default)]
pub struct BorrowInterest {
    pub symbol:          Option<String>,
    pub currency:        Option<String>,
    pub interest:        Option<f64>,
    pub interest_rate:   Option<f64>,
    pub amount_borrowed: Option<f64>,
    pub margin_mode:     Option<String>,
    pub timestamp:       Option<i64>,
    pub datetime:        Option<String>,
    pub raw:             Value,
}

impl BorrowInterest {
    pub fn from_value(v: Value) -> Self {
        let mut r = BorrowInterest::default();
        r.symbol          = safe_string(&v, "symbol", None);
        r.currency        = safe_string(&v, "currency", None);
        r.interest        = value_f64(v.at("interest"));
        r.interest_rate   = value_f64(v.at("interestRate"));
        r.amount_borrowed = value_f64(v.at("amountBorrowed"));
        r.margin_mode     = safe_string(&v, "marginMode", None);
        r.timestamp       = value_i64(v.at("timestamp"));
        r.datetime        = safe_string(&v, "datetime", None);
        r.raw = v;
        r
    }
}

/// Unified deposit address.
#[derive(Debug, Clone, Default)]
pub struct DepositAddress {
    pub currency: Option<String>,
    pub address:  Option<String>,
    pub tag:      Option<String>,
    pub network:  Option<String>,
    pub raw:      Value,
}

impl DepositAddress {
    pub fn from_value(v: Value) -> Self {
        let mut d = DepositAddress::default();
        d.currency = safe_string(&v, "currency", None);
        d.address  = safe_string(&v, "address", None);
        d.tag      = safe_string(&v, "tag", None);
        d.network  = safe_string(&v, "network", None);
        d.raw = v;
        d
    }
}

/// Unified margin modification — the result of `addMargin` / `reduceMargin` /
/// `setMargin`, and each row of `fetchMarginAdjustmentHistory`. Mirrors the TS
/// `MarginModification` interface (`ts/src/base/types.ts`).
#[derive(Debug, Clone, Default)]
pub struct MarginModification {
    pub symbol:      Option<String>,
    pub mod_type:    Option<String>,   // "add" | "reduce" | "set"
    pub margin_mode: Option<String>,   // "cross" | "isolated"
    pub amount:      Option<f64>,
    pub total:       Option<f64>,
    pub code:        Option<String>,
    pub status:      Option<String>,
    pub timestamp:   Option<i64>,
    pub datetime:    Option<String>,
    pub raw:         Value,
}

impl MarginModification {
    pub fn from_value(v: Value) -> Self {
        let mut m = MarginModification::default();
        m.symbol      = safe_string(&v, "symbol",     None);
        m.mod_type    = safe_string(&v, "type",       None);
        m.margin_mode = safe_string(&v, "marginMode", None);
        m.amount      = value_f64(v.at("amount"));
        m.total       = value_f64(v.at("total"));
        m.code        = safe_string(&v, "code",       None);
        m.status      = safe_string(&v, "status",     None);
        m.timestamp   = value_i64(v.at("timestamp"));
        m.datetime    = safe_string(&v, "datetime",   None);
        m.raw = v;
        m
    }
}

/// Unified margin borrow/repay receipt returned by `borrowCrossMargin`,
/// `borrowIsolatedMargin`, `repayCrossMargin` and `repayIsolatedMargin`.
/// Mirrors the TS `MarginLoan` interface (`ts/src/base/types.ts`): every
/// venue's `parseMarginLoan` emits exactly `id`/`currency`/`amount`/`symbol`/
/// `timestamp`/`datetime` (+ `info`).
#[derive(Debug, Clone, Default)]
pub struct MarginLoan {
    pub id:        Option<String>,
    pub currency:  Option<String>,
    pub amount:    Option<f64>,
    pub symbol:    Option<String>,
    pub timestamp: Option<i64>,
    pub datetime:  Option<String>,
    pub raw:       Value,
}

impl MarginLoan {
    pub fn from_value(v: Value) -> Self {
        let mut m = MarginLoan::default();
        m.id        = safe_string(&v, "id",        None);
        m.currency  = safe_string(&v, "currency",  None);
        m.amount    = value_f64(v.at("amount"));
        m.symbol    = safe_string(&v, "symbol",    None);
        m.timestamp = value_i64(v.at("timestamp"));
        m.datetime  = safe_string(&v, "datetime",  None);
        m.raw = v;
        m
    }
}

/// Unified currency-conversion record (`fetchConvertQuote`, `createConvertTrade`,
/// `fetchConvertTrade`, and each row of `fetchConvertTradeHistory`). Mirrors the
/// TS `Conversion` interface.
#[derive(Debug, Clone, Default)]
pub struct Conversion {
    pub id:            Option<String>,
    pub timestamp:     Option<i64>,
    pub datetime:      Option<String>,
    pub from_currency: Option<String>,
    pub from_amount:   Option<f64>,
    pub to_currency:   Option<String>,
    pub to_amount:     Option<f64>,
    pub price:         Option<f64>,
    pub fee:           Option<f64>,
    pub raw:           Value,
}

impl Conversion {
    pub fn from_value(v: Value) -> Self {
        let mut c = Conversion::default();
        c.id            = safe_string(&v, "id",           None);
        c.timestamp     = value_i64(v.at("timestamp"));
        c.datetime      = safe_string(&v, "datetime",     None);
        c.from_currency = safe_string(&v, "fromCurrency", None);
        c.from_amount   = value_f64(v.at("fromAmount"));
        c.to_currency   = safe_string(&v, "toCurrency",   None);
        c.to_amount     = value_f64(v.at("toAmount"));
        c.price         = value_f64(v.at("price"));
        c.fee           = value_f64(v.at("fee"));
        c.raw = v;
        c
    }
}

/// Unified auto-deleveraging rank (`fetchADLRank`, `fetchPositionADLRank`,
/// and each row of `fetchPositionsADLRank`). Mirrors the TS `ADL` interface.
#[derive(Debug, Clone, Default)]
pub struct ADL {
    pub symbol:     Option<String>,
    pub side:       Option<String>,
    pub position_id: Option<String>,
    pub rank:       Option<i64>,
    pub rating:     Option<String>,
    pub percentage: Option<f64>,
    pub timestamp:  Option<i64>,
    pub datetime:   Option<String>,
    pub raw:        Value,
}

impl ADL {
    pub fn from_value(v: Value) -> Self {
        let mut a = ADL::default();
        a.symbol     = safe_string(&v, "symbol",     None);
        a.side       = safe_string(&v, "side",       None);
        a.position_id = safe_string(&v, "positionId", None);
        a.rank       = value_i64(v.at("rank"));
        a.rating     = safe_string(&v, "rating",     None);
        a.percentage = value_f64(v.at("percentage"));
        a.timestamp  = value_i64(v.at("timestamp"));
        a.datetime   = safe_string(&v, "datetime",   None);
        a.raw = v;
        a
    }
}

/// Unified auto-deleveraging event, warning, or telemetry snapshot.
#[derive(Debug, Clone, Default)]
pub struct ADLEvent {
    pub id:        Option<String>,
    pub event_type: Option<String>,
    pub symbol:    Option<String>,
    pub timestamp: Option<i64>,
    pub datetime:  Option<String>,
    pub side:      Option<String>,
    pub price:     Option<f64>,
    pub amount:    Option<f64>,
    pub rating:    Option<String>,
    pub raw:       Value,
}

impl ADLEvent {
    pub fn from_value(v: Value) -> Self {
        let mut a = ADLEvent::default();
        a.id        = safe_string(&v, "id", None);
        a.event_type = safe_string(&v, "type", None);
        a.symbol    = safe_string(&v, "symbol", None);
        a.timestamp = value_i64(v.at("timestamp"));
        a.datetime  = safe_string(&v, "datetime", None);
        a.side      = safe_string(&v, "side", None);
        a.price     = value_f64(v.at("price"));
        a.amount    = value_f64(v.at("amount"));
        a.rating    = safe_string(&v, "rating", None);
        a.raw = v;
        a
    }
}

/// Unified long/short ratio (`fetchLongShortRatio`, and each row of
/// `fetchLongShortRatioHistory`). Mirrors the TS `LongShortRatio` interface.
#[derive(Debug, Clone, Default)]
pub struct LongShortRatio {
    pub symbol:           Option<String>,
    pub timestamp:        Option<i64>,
    pub datetime:         Option<String>,
    pub timeframe:        Option<String>,
    pub long_short_ratio: Option<f64>,
    pub raw:              Value,
}

impl LongShortRatio {
    pub fn from_value(v: Value) -> Self {
        let mut r = LongShortRatio::default();
        r.symbol           = safe_string(&v, "symbol",         None);
        r.timestamp        = value_i64(v.at("timestamp"));
        r.datetime         = safe_string(&v, "datetime",       None);
        r.timeframe        = safe_string(&v, "timeframe",      None);
        r.long_short_ratio = value_f64(v.at("longShortRatio"));
        r.raw = v;
        r
    }
}

/// One historical funding-rate sample (each row of `fetchFundingRateHistory`).
/// Mirrors the TS `FundingRateHistory` interface. Distinct from
/// [`FundingRate`], which is the live snapshot with next/previous rates.
#[derive(Debug, Clone, Default)]
pub struct FundingRateHistory {
    pub symbol:       Option<String>,
    pub funding_rate: Option<f64>,
    pub timestamp:    Option<i64>,
    pub datetime:     Option<String>,
    pub raw:          Value,
}

impl FundingRateHistory {
    pub fn from_value(v: Value) -> Self {
        let mut f = FundingRateHistory::default();
        f.symbol       = safe_string(&v, "symbol",      None);
        f.funding_rate = value_f64(v.at("fundingRate"));
        f.timestamp    = value_i64(v.at("timestamp"));
        f.datetime     = safe_string(&v, "datetime",    None);
        f.raw = v;
        f
    }
}

/// One funding payment made or received (each row of `fetchFundingHistory`).
/// Mirrors the TS `FundingHistory` interface.
#[derive(Debug, Clone, Default)]
pub struct FundingHistory {
    pub id:        Option<String>,
    pub symbol:    Option<String>,
    pub code:      Option<String>,
    pub timestamp: Option<i64>,
    pub datetime:  Option<String>,
    pub amount:    Option<f64>,
    pub raw:       Value,
}

impl FundingHistory {
    pub fn from_value(v: Value) -> Self {
        let mut f = FundingHistory::default();
        f.id        = safe_string(&v, "id",         None);
        f.symbol    = safe_string(&v, "symbol",     None);
        f.code      = safe_string(&v, "code",       None);
        f.timestamp = value_i64(v.at("timestamp"));
        f.datetime  = safe_string(&v, "datetime",   None);
        f.amount    = value_f64(v.at("amount"));
        f.raw = v;
        f
    }
}

/// One sub-account / wallet entry (each row of `fetchAccounts`). Mirrors the
/// TS `Account` interface.
#[derive(Debug, Clone, Default)]
pub struct Account {
    pub id:           Option<String>,
    pub account_type: Option<String>,
    pub code:         Option<String>,
    pub raw:          Value,
}

impl Account {
    pub fn from_value(v: Value) -> Self {
        let mut a = Account::default();
        a.id           = safe_string(&v, "id",   None);
        a.account_type = safe_string(&v, "type", None);
        a.code         = safe_string(&v, "code", None);
        a.raw = v;
        a
    }
}

/// Position-mode flag (`fetchPositionMode`). Mirrors the TS `PositionModeInfo`
/// interface: `hedged` is `true` for hedge (dual-side) mode, `false` for one-way.
#[derive(Debug, Clone, Default)]
pub struct PositionModeInfo {
    pub hedged: Option<bool>,
    pub raw:    Value,
}

impl PositionModeInfo {
    pub fn from_value(v: Value) -> Self {
        let mut p = PositionModeInfo::default();
        p.hedged = v.at("hedged").as_bool();
        p.raw = v;
        p
    }
}

/// Unified option-contract snapshot (`fetchOption`, and each value of
/// `fetchOptionChain`). Named `OptionContract` because `Option` collides with
/// `core::option::Option`. Mirrors the TS `Option` interface.
#[derive(Debug, Clone, Default)]
pub struct OptionContract {
    pub currency:           Option<String>,
    pub symbol:             Option<String>,
    pub timestamp:          Option<i64>,
    pub datetime:           Option<String>,
    pub implied_volatility: Option<f64>,
    pub open_interest:      Option<f64>,
    pub bid_price:          Option<f64>,
    pub ask_price:          Option<f64>,
    pub mid_price:          Option<f64>,
    pub mark_price:         Option<f64>,
    pub last_price:         Option<f64>,
    pub underlying_price:   Option<f64>,
    pub change:             Option<f64>,
    pub percentage:         Option<f64>,
    pub base_volume:        Option<f64>,
    pub quote_volume:       Option<f64>,
    pub raw:                Value,
}

impl OptionContract {
    pub fn from_value(v: Value) -> Self {
        let mut o = OptionContract::default();
        o.currency           = safe_string(&v, "currency",          None);
        o.symbol             = safe_string(&v, "symbol",            None);
        o.timestamp          = value_i64(v.at("timestamp"));
        o.datetime           = safe_string(&v, "datetime",          None);
        o.implied_volatility = value_f64(v.at("impliedVolatility"));
        o.open_interest      = value_f64(v.at("openInterest"));
        o.bid_price          = value_f64(v.at("bidPrice"));
        o.ask_price          = value_f64(v.at("askPrice"));
        o.mid_price          = value_f64(v.at("midPrice"));
        o.mark_price         = value_f64(v.at("markPrice"));
        o.last_price         = value_f64(v.at("lastPrice"));
        o.underlying_price   = value_f64(v.at("underlyingPrice"));
        o.change             = value_f64(v.at("change"));
        o.percentage         = value_f64(v.at("percentage"));
        o.base_volume        = value_f64(v.at("baseVolume"));
        o.quote_volume       = value_f64(v.at("quoteVolume"));
        o.raw = v;
        o
    }
}

/// Last traded price per symbol (each value of `fetchLastPrices`). Mirrors the
/// TS `LastPrice` interface.
#[derive(Debug, Clone, Default)]
pub struct LastPrice {
    pub symbol:    Option<String>,
    pub timestamp: Option<i64>,
    pub datetime:  Option<String>,
    pub price:     Option<f64>,
    pub side:      Option<String>,   // "buy" | "sell"
    pub raw:       Value,
}

impl LastPrice {
    pub fn from_value(v: Value) -> Self {
        let mut p = LastPrice::default();
        p.symbol    = safe_string(&v, "symbol",    None);
        p.timestamp = value_i64(v.at("timestamp"));
        p.datetime  = safe_string(&v, "datetime",  None);
        p.price     = value_f64(v.at("price"));
        p.side      = safe_string(&v, "side",      None);
        p.raw = v;
        p
    }
}

/// Unified isolated-margin borrow rate — one entry per symbol with a rate for
/// each leg (`fetchIsolatedBorrowRate`, and each value of
/// `fetchIsolatedBorrowRates`). Mirrors the TS `IsolatedBorrowRate` interface.
/// Distinct from [`BorrowRate`] (cross-margin, single `currency`/`rate`), whose
/// decoder would leave every field of an isolated rate `None`.
#[derive(Debug, Clone, Default)]
pub struct IsolatedBorrowRate {
    pub symbol:     Option<String>,
    pub base:       Option<String>,
    pub base_rate:  Option<f64>,
    pub quote:      Option<String>,
    pub quote_rate: Option<f64>,
    pub period:     Option<i64>,
    pub timestamp:  Option<i64>,
    pub datetime:   Option<String>,
    pub raw:        Value,
}

impl IsolatedBorrowRate {
    pub fn from_value(v: Value) -> Self {
        let mut r = IsolatedBorrowRate::default();
        r.symbol     = safe_string(&v, "symbol",    None);
        r.base       = safe_string(&v, "base",      None);
        r.base_rate  = value_f64(v.at("baseRate"));
        r.quote      = safe_string(&v, "quote",     None);
        r.quote_rate = value_f64(v.at("quoteRate"));
        r.period     = value_i64(v.at("period"));
        r.timestamp  = value_i64(v.at("timestamp"));
        r.datetime   = safe_string(&v, "datetime",  None);
        r.raw = v;
        r
    }
}

/// One leg of a [`DepositWithdrawFee`] — the fee for a deposit or a withdrawal,
/// and whether it is a percentage of the amount (vs. a flat fee). Mirrors the
/// TS `DepositWithdrawFeeNetwork` interface.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct DepositWithdrawFeeLeg {
    pub fee:        Option<f64>,
    pub percentage: Option<bool>,
}

impl DepositWithdrawFeeLeg {
    fn from_value(v: &Value) -> Self {
        DepositWithdrawFeeLeg { fee: value_f64(v.at("fee")), percentage: v.at("percentage").as_bool() }
    }
}

/// Unified deposit/withdraw fee for one currency (`fetchDepositWithdrawFee`,
/// and each value of `fetchDepositWithdrawFees`). Mirrors the TS
/// `DepositWithdrawFee` interface: a currency-level `withdraw`/`deposit` pair
/// plus the same pair per network under `networks`.
#[derive(Debug, Clone, Default)]
pub struct DepositWithdrawFee {
    pub withdraw: DepositWithdrawFeeLeg,
    pub deposit:  DepositWithdrawFeeLeg,
    pub networks: HashMap<String, DepositWithdrawFeeNetwork>,
    pub raw:      Value,
}

/// Per-network `withdraw`/`deposit` legs inside [`DepositWithdrawFee::networks`].
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct DepositWithdrawFeeNetwork {
    pub withdraw: DepositWithdrawFeeLeg,
    pub deposit:  DepositWithdrawFeeLeg,
}

impl DepositWithdrawFee {
    pub fn from_value(v: Value) -> Self {
        let mut d = DepositWithdrawFee::default();
        d.withdraw = DepositWithdrawFeeLeg::from_value(v.at("withdraw"));
        d.deposit  = DepositWithdrawFeeLeg::from_value(v.at("deposit"));
        if let Value::Dict(networks) = v.at("networks") {
            for (id, net) in networks.iter() {
                d.networks.insert(id.clone(), DepositWithdrawFeeNetwork {
                    withdraw: DepositWithdrawFeeLeg::from_value(net.at("withdraw")),
                    deposit:  DepositWithdrawFeeLeg::from_value(net.at("deposit")),
                });
            }
        }
        d.raw = v;
        d
    }
}

// -----------------------------------------------------------------------------
// Collection aliases (mirror the plural names used in Go's exchange_types.go)
// -----------------------------------------------------------------------------

pub type Currencies    = HashMap<String, Currency>;
pub type Tickers       = HashMap<String, Ticker>;
pub type OrderBooks    = HashMap<String, OrderBook>;
pub type FundingRates  = HashMap<String, FundingRate>;
pub type OpenInterests = HashMap<String, OpenInterest>;
pub type Leverages     = HashMap<String, Leverage>;
pub type MarginModes   = HashMap<String, MarginMode>;
pub type TradingFees   = HashMap<String, TradingFee>;
/// `fetchCrossBorrowRates` — currency code → [`BorrowRate`].
pub type CrossBorrowRates    = HashMap<String, BorrowRate>;
/// `fetchIsolatedBorrowRates` — symbol → [`IsolatedBorrowRate`].
pub type IsolatedBorrowRates = HashMap<String, IsolatedBorrowRate>;
/// `fetchLastPrices` — symbol → [`LastPrice`].
pub type LastPrices          = HashMap<String, LastPrice>;
/// `fetchOptionChain` — symbol → [`OptionContract`].
pub type OptionChain         = HashMap<String, OptionContract>;
/// `fetchLeverageTiers` — symbol → its ladder of [`LeverageTier`]s.
pub type LeverageTiers       = HashMap<String, Vec<LeverageTier>>;
/// `fetchDepositWithdrawFees` — currency code → [`DepositWithdrawFee`].
pub type DepositWithdrawFees = HashMap<String, DepositWithdrawFee>;
/// `fetchAllGreeks` — symbol → [`Greeks`].
pub type AllGreeks           = HashMap<String, Greeks>;
/// `fetchDepositAddresses` — currency code → [`DepositAddress`].
pub type DepositAddresses    = HashMap<String, DepositAddress>;
/// `watchOHLCVForSymbols` — symbol → timeframe → candles.
pub type OHLCVsBySymbol      = HashMap<String, HashMap<String, Vec<OHLCV>>>;

/// A prediction-market event: a group of markets (`fetchEvents` / `fetchEvent`).
#[derive(Debug, Clone, Default)]
pub struct PredictionEvent {
    pub id:          String,
    pub event:       String,
    pub title:       Option<String>,
    pub description: Option<String>,
    pub slug:        Option<String>,
    pub category:    Option<String>,
    pub active:      Option<bool>,
    pub resolved:    Option<bool>,
    pub volume:      Option<f64>,
    pub liquidity:   Option<f64>,
    pub end:         Option<i64>,
    pub url:         Option<String>,
    pub raw:         Value,
}

impl PredictionEvent {
    pub fn from_value(v: Value) -> Self {
        PredictionEvent {
            id:          safe_string(&v, "id", None).unwrap_or_default(),
            event:       safe_string(&v, "event", None).unwrap_or_default(),
            title:       safe_string(&v, "title", None),
            description: safe_string(&v, "description", None),
            slug:        safe_string(&v, "slug", None),
            category:    safe_string(&v, "category", None),
            active:      v.at("active").as_bool(),
            resolved:    v.at("resolved").as_bool(),
            volume:      value_f64(v.at("volume")),
            liquidity:   value_f64(v.at("liquidity")),
            end:         value_i64(v.at("end")),
            url:         safe_string(&v, "url", None),
            raw:         v,
        }
    }
}

/// A settled prediction position (`fetchSettlements`).
#[derive(Debug, Clone, Default)]
pub struct PredictionSettlement {
    pub id:        Option<String>,
    pub timestamp: Option<i64>,
    pub datetime:  Option<String>,
    pub outcome:   Option<String>,
    pub market:    Option<String>,
    pub result:    Option<String>,
    pub won:       Option<bool>,
    pub amount:    Option<f64>,
    pub price:     Option<f64>,
    pub cost:      Option<f64>,
    pub payout:    Option<f64>,
    pub pnl:       Option<f64>,
    pub raw:       Value,
}

impl PredictionSettlement {
    pub fn from_value(v: Value) -> Self {
        PredictionSettlement {
            id:        safe_string(&v, "id", None),
            timestamp: value_i64(v.at("timestamp")),
            datetime:  safe_string(&v, "datetime", None),
            outcome:   safe_string(&v, "outcome", None),
            market:    safe_string(&v, "market", None),
            result:    safe_string(&v, "result", None),
            won:       v.at("won").as_bool(),
            amount:    value_f64(v.at("amount")),
            price:     value_f64(v.at("price")),
            cost:      value_f64(v.at("cost")),
            payout:    value_f64(v.at("payout")),
            pnl:       value_f64(v.at("pnl")),
            raw:       v,
        }
    }
}

/// Walk a `Value::Dict` of `<key> → Value` and decode each value with
/// the supplied `from_value` constructor. Returns an empty map on a
/// non-dict input — matches the lenient fallback semantics of the
/// individual `from_value` impls.
pub fn dict_from_value<T>(v: &Value, decode: fn(Value) -> T) -> HashMap<String, T> {
    match v {
        Value::Dict(d) => d.iter()
            .map(|(k, val)| (k.clone(), decode(val.clone())))
            .collect(),
        _ => HashMap::new(),
    }
}

/// Walk a `Value::Arr` and decode each element with the supplied
/// `from_value` constructor.
pub fn vec_from_value<T>(v: &Value, decode: fn(Value) -> T) -> Vec<T> {
    match v {
        Value::Arr(rows) => rows.iter().map(|row| decode(row.clone())).collect(),
        _ => Vec::new(),
    }
}

macro_rules! string_enum {
    ($(#[$m:meta])* $name:ident { $($v:ident => $s:literal),+ $(,)? }) => {
        $(#[$m])*
        #[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
        pub enum $name { $($v),+ }
        impl $name {
            pub fn as_str(&self) -> &'static str { match self { $(Self::$v => $s),+ } }
        }
        impl std::fmt::Display for $name {
            fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result { f.write_str(self.as_str()) }
        }
        impl std::str::FromStr for $name {
            type Err = String;
            fn from_str(s: &str) -> Result<Self, String> {
                match s { $($s => Ok(Self::$v),)+ _ => Err(format!("invalid {}: {}", stringify!($name), s)) }
            }
        }
    };
}

string_enum!(
    /// TS `DefaultType` — `options.defaultType`.
    DefaultType { Spot => "spot", Margin => "margin", Option => "option", Swap => "swap", Future => "future" }
);
string_enum!(
    /// TS `DefaultSubType` — `options.defaultSubType`.
    DefaultSubType { Linear => "linear", Inverse => "inverse" }
);

#[cfg(test)]
mod record_elem_tests {
    use super::{Position, Order};
    use crate::Value;
    use crate::value::{HashMap, KeyRead};

    // ral-tg: the record element handle `rows.get(i)` (`Option<&T>`) must read and hand on exactly what the boxed
    // element `rows.get(i).map(Value::from).unwrap_or_default()` did: in range, out of range, a Null row (a record
    // decoded from Null) and a wrong-kind row (decoded from an Int / a list).
    fn rows() -> Vec<Position> {
        let mut m = HashMap::new();
        m.insert("contracts".to_string(), Value::Float(2.5));
        m.insert("symbol".to_string(), Value::Str("BTC/USDT".into()));
        vec![Position::from_value(Value::Map(m)), Position::from_value(Value::Null), Position::from_value(Value::Int(7)),
            Position::from_value(Value::Array(vec![Value::Int(1)]))]
    }

    #[test]
    fn record_elem_reads_match_the_boxed_element() {
        let rows = rows();
        let keys = [Value::Str("contracts".into()), Value::Str("symbol".into()), Value::Str("missing".into()), Value::Int(0), Value::Null];
        for i in [0usize, 1, 2, 3, 4, 99] {
            let boxed: Value = rows.get(i).map(Value::from).unwrap_or_default();
            let handle: Option<&Position> = rows.get(i);
            for k in ["contracts", "symbol", "missing", "0"] {
                assert_eq!(KeyRead::key_read(&&handle, k), KeyRead::key_read(&boxed, k), "key_read row {} key {}", i, k);
            }
            for k in &keys {
                assert_eq!(KeyRead::read(&&handle, k), KeyRead::read(&boxed, k), "read row {} key {:?}", i, k);
            }
            assert_eq!(Value::from(handle), boxed, "hand-off row {}", i);
        }
    }

    #[test]
    fn record_elem_hand_off_shares_the_row() {
        let rows = rows();
        let a = Value::from(rows.get(0));
        let b: Value = rows.get(0).map(Value::from).unwrap_or_default();
        match (&a, &b, &rows[0].raw) {
            (Value::Dict(x), Value::Dict(y), Value::Dict(z)) => { assert!(std::sync::Arc::ptr_eq(x, z) && std::sync::Arc::ptr_eq(y, z)); }
            _ => panic!("row 0 is a map"),
        }
        let orders: Vec<Order> = vec![];
        assert_eq!(Value::from(orders.get(0)), Value::Null);
    }
}

#[cfg(test)]
mod from_value_tests {
    use super::{ADL, ADLEvent, Market, Order, OrderBook, MarginModification, Conversion, IsolatedBorrowRate, BorrowRate, PositionModeInfo, LastPrice, LeverageTier, DepositWithdrawFee, MarginLoan, Ticker, Trade, Position, Transaction, LedgerEntry, FundingRate, TradingFee, OpenInterest, Liquidation, Greeks};
    use crate::Value;
    use crate::value::HashMap;

    fn dict(pairs: &[(&str, Value)]) -> Value {
        let mut m = HashMap::new();
        for (k, v) in pairs { m.insert(k.to_string(), v.clone()); }
        Value::Map(m)
    }

    #[test]
    fn adl_rows_preserve_event_and_position_fields() {
        use super::{FromRaw, IntoRaw};
        let row = dict(&[
            ("id", Value::from("a1")), ("type", Value::from("telemetry")),
            ("symbol", Value::from("BTC/USDT:USDT")), ("timestamp", Value::Int(123)),
            ("price", Value::Float(12.5)), ("amount", Value::Float(2.0)),
        ]);
        let event = ADLEvent::from_raw(row.clone());
        assert_eq!(event.id.as_deref(), Some("a1"));
        assert_eq!(event.event_type.as_deref(), Some("telemetry"));
        assert_eq!(event.symbol.as_deref(), Some("BTC/USDT:USDT"));
        assert_eq!(event.timestamp, Some(123));
        assert_eq!(event.price, Some(12.5));
        assert_eq!(event.amount, Some(2.0));
        assert_eq!(event.into_raw(), row);
        let rank = ADL::from_value(dict(&[
            ("side", Value::from("long")), ("positionId", Value::from("p1")),
        ]));
        assert_eq!(rank.side.as_deref(), Some("long"));
        assert_eq!(rank.position_id.as_deref(), Some("p1"));
    }

    #[test]
    fn typed_rows_preserve_raw_data_for_shared_and_owned_lists() {
        use super::FromRaw;
        let row = dict(&[("id", Value::Int(7)), ("symbol", Value::from("BTC/USDT")),
                         ("price", Value::from("1.25")), ("side", Value::Bool(true))]);
        let input = Value::Array(vec![row.clone()]);
        let shared = Vec::<Trade>::from_raw(input.clone());
        let owned = Vec::<Trade>::from_raw(input);
        for trades in [shared, owned] {
            assert_eq!(trades[0].id.as_deref(), Some("7"));
            assert_eq!(trades[0].symbol, "BTC/USDT");
            assert_eq!(trades[0].price, Some(1.25));
            assert_eq!(trades[0].side, None);
            assert_eq!(trades[0].raw, row);
        }
    }

    // Malformed order-book rows (non-array, too short, unparseable) must be
    // dropped, not emitted as [NaN, NaN] (review #7).
    #[test]
    fn order_book_drops_malformed_rows() {
        let row = |a: Value, b: Value| Value::Array(vec![a, b]);
        let bids = Value::Array(vec![
            row(Value::Str("100.5".into()), Value::Str("2".into())), // ok
            Value::Array(vec![Value::Str("bad".into()), Value::Int(1)]), // NaN price → drop
            Value::Array(vec![Value::Int(99)]),                          // missing amount → drop
            Value::Str("notarow".into()),                               // not an array → drop
            row(Value::Int(99), Value::Float(3.0)),                     // ok
        ]);
        let ob = OrderBook::from_value(dict(&[("bids", bids)]));
        assert_eq!(ob.bids.len(), 2, "malformed rows were not dropped: {:?}", ob.bids);
        assert_eq!(ob.bids[0], [100.5, 2.0]);
        assert_eq!(ob.bids[1], [99.0, 3.0]);
        assert!(ob.bids.iter().all(|r| !r[0].is_nan() && !r[1].is_nan()));
    }

    #[test]
    fn order_book_reads_shared_ws_book_meta() {
        let snap = dict(&[
            ("symbol", Value::Str("BTC/USDT".into())),
            ("timestamp", Value::Int(1_700_000_000_123)),
            ("nonce", Value::Int(42)),
            ("bids", Value::Array(vec![Value::Array(vec![Value::Float(100.0), Value::Float(1.5)])])),
            ("asks", Value::Array(vec![])),
        ]);
        let ws_book = crate::pro::order_book::OrderBook::new(snap, Value::Int(10));
        let ob = OrderBook::from_value(ws_book);
        assert_eq!(ob.symbol.as_deref(), Some("BTC/USDT"));
        assert_eq!(ob.timestamp, Some(1_700_000_000_123));
        assert_eq!(ob.nonce, Some(42));
        assert_eq!(ob.bids, vec![[100.0, 1.5]]);
    }

    #[test]
    fn market_assigns_declared_fields() {
        let v = dict(&[
            ("id", Value::Str("BTCUSDT".into())), ("symbol", Value::Str("BTC/USDT:USDT".into())),
            ("settle", Value::Str("USDT".into())), ("baseId", Value::Str("BTC".into())),
            ("quoteId", Value::Str("USDT".into())), ("margin", Value::Bool(true)),
            ("contract", Value::Bool(true)), ("linear", Value::Bool(true)), ("inverse", Value::Bool(false)),
        ]);
        let m = Market::from_value(v);
        assert_eq!(m.settle.as_deref(), Some("USDT"));
        assert_eq!(m.base_id.as_deref(), Some("BTC"));
        assert_eq!(m.quote_id.as_deref(), Some("USDT"));
        assert!(m.margin == Some(true) && m.contract);
        assert_eq!(m.linear, Some(true));
        assert_eq!(m.inverse, Some(false));
    }

    #[test]
    fn order_assigns_fee() {
        let v = dict(&[
            ("id", Value::Str("1".into())),
            ("fee", dict(&[("currency", Value::Str("USDT".into())), ("cost", Value::Float(0.1))])),
        ]);
        let o = Order::from_value(v);
        let fee = o.fee.expect("fee should be assigned");
        assert_eq!(fee.get("currency"), Some(&Value::Str("USDT".into())));
    }

    // The unified structs added for the typed-wrapper coverage push must
    // actually read the camelCase keys the TS parsers emit — a decoder that
    // reads the wrong key compiles green and silently yields all-`None`.
    #[test]
    fn margin_modification_reads_unified_keys() {
        let v = dict(&[
            ("symbol", Value::Str("BTC/USDT:USDT".into())),
            ("type", Value::Str("add".into())),
            ("marginMode", Value::Str("isolated".into())),
            ("amount", Value::Float(0.001)),
            ("code", Value::Str("USDT".into())),
            ("status", Value::Str("ok".into())),
            ("timestamp", Value::Int(1_700_000_000_000)),
        ]);
        let m = MarginModification::from_value(v);
        assert_eq!(m.symbol.as_deref(), Some("BTC/USDT:USDT"));
        assert_eq!(m.mod_type.as_deref(), Some("add"));
        assert_eq!(m.margin_mode.as_deref(), Some("isolated"));
        assert_eq!(m.amount, Some(0.001));
        assert_eq!(m.code.as_deref(), Some("USDT"));
        assert_eq!(m.status.as_deref(), Some("ok"));
        assert_eq!(m.timestamp, Some(1_700_000_000_000));
        assert_eq!(m.total, None);
    }

    #[test]
    fn conversion_reads_unified_keys() {
        let v = dict(&[
            ("id", Value::Str("q1".into())),
            ("fromCurrency", Value::Str("BTC".into())),
            ("fromAmount", Value::Str("0.5".into())),
            ("toCurrency", Value::Str("USDT".into())),
            ("toAmount", Value::Float(20000.0)),
            ("price", Value::Int(40000)),
        ]);
        let c = Conversion::from_value(v);
        assert_eq!(c.id.as_deref(), Some("q1"));
        assert_eq!(c.from_currency.as_deref(), Some("BTC"));
        assert_eq!(c.from_amount, Some(0.5));
        assert_eq!(c.to_currency.as_deref(), Some("USDT"));
        assert_eq!(c.to_amount, Some(20000.0));
        assert_eq!(c.price, Some(40000.0));
        assert_eq!(c.fee, None);
    }

    #[test]
    fn isolated_borrow_rate_is_not_the_cross_shape() {
        let v = dict(&[
            ("symbol", Value::Str("BTC/USDT".into())),
            ("base", Value::Str("BTC".into())),
            ("baseRate", Value::Float(0.0001)),
            ("quote", Value::Str("USDT".into())),
            ("quoteRate", Value::Float(0.0002)),
        ]);
        let r = IsolatedBorrowRate::from_value(v.clone());
        assert_eq!(r.symbol.as_deref(), Some("BTC/USDT"));
        assert_eq!(r.base_rate, Some(0.0001));
        assert_eq!(r.quote_rate, Some(0.0002));
        // The previous mapping (`IsolatedBorrowRate` → `BorrowRate`) lost every field.
        let wrong = BorrowRate::from_value(v);
        assert_eq!(wrong.currency, None);
        assert_eq!(wrong.rate, None);
    }

    #[test]
    fn leverage_tiers_map_of_vec_and_deposit_withdraw_fee_nesting() {
        let tier = |n: f64| dict(&[("tier", Value::Float(n)), ("maxLeverage", Value::Int(20))]);
        let tiers = dict(&[("BTC/USDT:USDT", Value::Array(vec![tier(1.0), tier(2.0)]))]);
        let decoded = super::dict_from_value(&tiers, |row| super::vec_from_value(&row, LeverageTier::from_value));
        assert_eq!(decoded["BTC/USDT:USDT"].len(), 2);
        assert_eq!(decoded["BTC/USDT:USDT"][1].tier, Some(2.0));
        assert_eq!(decoded["BTC/USDT:USDT"][1].max_leverage, Some(20.0));
        let fee = DepositWithdrawFee::from_value(dict(&[
            ("withdraw", dict(&[("fee", Value::Float(0.0005)), ("percentage", Value::Bool(false))])),
            ("deposit", dict(&[("fee", Value::Null), ("percentage", Value::Null)])),
            ("networks", dict(&[("BTC", dict(&[
                ("withdraw", dict(&[("fee", Value::Str("0.0004".into())), ("percentage", Value::Bool(false))])),
                ("deposit", dict(&[("fee", Value::Int(0)), ("percentage", Value::Null)])),
            ]))])),
        ]));
        assert_eq!(fee.withdraw.fee, Some(0.0005));
        assert_eq!(fee.withdraw.percentage, Some(false));
        assert_eq!(fee.deposit.fee, None);
        assert_eq!(fee.networks["BTC"].withdraw.fee, Some(0.0004));
        assert_eq!(fee.networks["BTC"].deposit.fee, Some(0.0));
    }

    #[test]
    fn position_mode_and_last_price_read_unified_keys() {
        let p = PositionModeInfo::from_value(dict(&[("hedged", Value::Bool(true))]));
        assert_eq!(p.hedged, Some(true));
        let lp = LastPrice::from_value(dict(&[
            ("symbol", Value::Str("ETH/USDT".into())),
            ("price", Value::Str("3000.5".into())),
            ("side", Value::Str("buy".into())),
        ]));
        assert_eq!(lp.symbol.as_deref(), Some("ETH/USDT"));
        assert_eq!(lp.price, Some(3000.5));
        assert_eq!(lp.side.as_deref(), Some("buy"));
    }

    // Mirrors binance `parseMarginLoan`: `id` from `tranId`, `currency` from the
    // unified code, `symbol` undefined for cross margin. A decoder keyed on the
    // raw exchange fields (`tranId`/`asset`) would silently read all-`None`.
    #[test]
    fn margin_loan_reads_unified_keys() {
        let m = MarginLoan::from_value(dict(&[
            ("id", Value::Str("108988250265".into())),
            ("currency", Value::Str("USDC".into())),
            ("amount", Value::Int(10)),
            ("symbol", Value::Null),
            ("timestamp", Value::Int(1_727_170_761_267)),
            ("datetime", Value::Str("2024-09-24T09:39:21.267Z".into())),
            ("info", dict(&[("tranId", Value::Int(108988250265)), ("asset", Value::Str("USDC".into()))])),
        ]));
        assert_eq!(m.id.as_deref(), Some("108988250265"));
        assert_eq!(m.currency.as_deref(), Some("USDC"));
        assert_eq!(m.amount, Some(10.0));
        assert_eq!(m.symbol, None);
        assert_eq!(m.timestamp, Some(1_727_170_761_267));
        assert_eq!(m.datetime.as_deref(), Some("2024-09-24T09:39:21.267Z"));
        assert!(matches!(m.raw, Value::Dict(_)));
    }

    // The core structs were narrower than their TS interfaces (Ticker lacked
    // `open`/`close`/`percentage`…, Trade lacked `fee`/`order`/`takerOrMaker`,
    // Position lacked `marginMode`/`liquidationPrice`…). Pin the widened
    // decoders to the unified camelCase keys the TS parsers emit.
    #[test]
    fn widened_core_structs_read_unified_keys() {
        let fee = dict(&[("currency", Value::Str("USDT".into())), ("cost", Value::Float(0.12)), ("rate", Value::Float(0.001))]);
        let t = Ticker::from_value(dict(&[
            ("symbol", Value::Str("BTC/USDT".into())),
            ("open", Value::Float(100.0)), ("close", Value::Float(110.0)),
            ("bidVolume", Value::Int(3)), ("askVolume", Value::Str("4.5".into())),
            ("vwap", Value::Float(105.0)), ("previousClose", Value::Float(99.0)),
            ("change", Value::Float(10.0)), ("percentage", Value::Float(10.0)),
            ("average", Value::Float(105.0)), ("indexPrice", Value::Float(109.0)), ("markPrice", Value::Float(109.5)),
        ]));
        assert_eq!(t.open, Some(100.0));
        assert_eq!(t.close, Some(110.0));
        assert_eq!(t.bid_volume, Some(3.0));
        assert_eq!(t.ask_volume, Some(4.5));
        assert_eq!(t.vwap, Some(105.0));
        assert_eq!(t.previous_close, Some(99.0));
        assert_eq!(t.change, Some(10.0));
        assert_eq!(t.percentage, Some(10.0));
        assert_eq!(t.average, Some(105.0));
        assert_eq!(t.index_price, Some(109.0));
        assert_eq!(t.mark_price, Some(109.5));

        let tr = Trade::from_value(dict(&[
            ("id", Value::Str("t1".into())), ("order", Value::Str("o1".into())),
            ("type", Value::Str("limit".into())), ("takerOrMaker", Value::Str("maker".into())),
            ("fee", fee.clone()),
        ]));
        assert_eq!(tr.order.as_deref(), Some("o1"));
        assert_eq!(tr.trade_type.as_deref(), Some("limit"));
        assert_eq!(tr.taker_or_maker.as_deref(), Some("maker"));
        assert_eq!(tr.fee.as_ref().and_then(|f| f.cost), Some(0.12));
        assert_eq!(tr.fee.as_ref().and_then(|f| f.currency.clone()).as_deref(), Some("USDT"));

        let o = Order::from_value(dict(&[
            ("id", Value::Str("o1".into())),
            ("timeInForce", Value::Str("GTC".into())),
            ("postOnly", Value::Bool(true)), ("reduceOnly", Value::Bool(false)),
            ("average", Value::Float(101.0)), ("triggerPrice", Value::Float(95.0)),
            ("stopLossPrice", Value::Float(90.0)), ("takeProfitPrice", Value::Float(120.0)),
            ("lastTradeTimestamp", Value::Int(1_700_000_000_001)),
            ("lastUpdateTimestamp", Value::Int(1_700_000_000_002)),
            ("trades", Value::Arr(std::sync::Arc::new(vec![dict(&[("id", Value::Str("t1".into())), ("amount", Value::Float(0.5))])]))),
        ]));
        assert_eq!(o.time_in_force.as_deref(), Some("GTC"));
        assert_eq!(o.post_only, Some(true));
        assert_eq!(o.reduce_only, Some(false));
        assert_eq!(o.average, Some(101.0));
        assert_eq!(o.trigger_price, Some(95.0));
        assert_eq!(o.stop_loss_price, Some(90.0));
        assert_eq!(o.take_profit_price, Some(120.0));
        assert_eq!(o.last_trade_timestamp, Some(1_700_000_000_001));
        assert_eq!(o.last_update_timestamp, Some(1_700_000_000_002));
        assert_eq!(o.trades.len(), 1);
        assert_eq!(o.trades[0].id.as_deref(), Some("t1"));
        assert_eq!(o.trades[0].amount, Some(0.5));
        // A missing `trades` key decodes to an empty Vec, not a panic.
        assert!(Order::from_value(dict(&[])).trades.is_empty());

        let p = Position::from_value(dict(&[
            ("symbol", Value::Str("BTC/USDT:USDT".into())),
            ("marginMode", Value::Str("cross".into())), ("hedged", Value::Bool(false)),
            ("liquidationPrice", Value::Float(50000.0)), ("notional", Value::Float(1000.0)),
            ("collateral", Value::Float(100.0)), ("realizedPnl", Value::Float(1.5)),
            ("maintenanceMargin", Value::Float(5.0)), ("initialMargin", Value::Float(50.0)),
            ("marginRatio", Value::Float(0.05)), ("percentage", Value::Float(1.2)),
            ("lastUpdateTimestamp", Value::Int(1_700_000_000_003)),
        ]));
        assert_eq!(p.margin_mode.as_deref(), Some("cross"));
        assert_eq!(p.margin_type, None);
        assert_eq!(p.hedged, Some(false));
        assert_eq!(p.liquidation_price, Some(50000.0));
        assert_eq!(p.notional, Some(1000.0));
        assert_eq!(p.collateral, Some(100.0));
        assert_eq!(p.realized_pnl, Some(1.5));
        assert_eq!(p.maintenance_margin, Some(5.0));
        assert_eq!(p.initial_margin, Some(50.0));
        assert_eq!(p.margin_ratio, Some(0.05));
        assert_eq!(p.percentage, Some(1.2));
        assert_eq!(p.last_update_timestamp, Some(1_700_000_000_003));

        let tx = Transaction::from_value(dict(&[
            ("type", Value::Str("withdrawal".into())), ("network", Value::Str("TRC20".into())),
            ("tag", Value::Str("memo".into())), ("addressTo", Value::Str("Txyz".into())),
            ("updated", Value::Int(1_700_000_000_004)), ("internal", Value::Bool(true)),
            ("comment", Value::Str("c".into())), ("fee", fee.clone()),
        ]));
        assert_eq!(tx.tx_type.as_deref(), Some("withdrawal"));
        assert_eq!(tx.network.as_deref(), Some("TRC20"));
        assert_eq!(tx.tag.as_deref(), Some("memo"));
        assert_eq!(tx.address_to.as_deref(), Some("Txyz"));
        assert_eq!(tx.updated, Some(1_700_000_000_004));
        assert_eq!(tx.internal, Some(true));
        assert_eq!(tx.comment.as_deref(), Some("c"));
        assert_eq!(tx.fee.as_ref().and_then(|f| f.rate), Some(0.001));

        let le = LedgerEntry::from_value(dict(&[
            ("type", Value::Str("trade".into())), ("referenceId", Value::Str("r1".into())),
            ("before", Value::Float(10.0)), ("after", Value::Float(9.5)), ("status", Value::Str("ok".into())),
            ("fee", fee),
        ]));
        assert_eq!(le.entry_type.as_deref(), Some("trade"));
        assert_eq!(le.reference_id.as_deref(), Some("r1"));
        assert_eq!(le.before, Some(10.0));
        assert_eq!(le.after, Some(9.5));
        assert_eq!(le.status.as_deref(), Some("ok"));
        assert!(le.fee.is_some());

        let fr = FundingRate::from_value(dict(&[
            ("fundingRate", Value::Float(0.0001)), ("markPrice", Value::Float(1.0)),
            ("nextFundingTimestamp", Value::Int(1_700_000_000_005)), ("interval", Value::Str("8h".into())),
            ("previousFundingRate", Value::Float(0.00005)),
        ]));
        assert_eq!(fr.mark_price, Some(1.0));
        assert_eq!(fr.next_funding_timestamp, Some(1_700_000_000_005));
        assert_eq!(fr.interval.as_deref(), Some("8h"));
        assert_eq!(fr.previous_funding_rate, Some(0.00005));

        let tf = TradingFee::from_value(dict(&[("maker", Value::Float(0.001)), ("percentage", Value::Bool(true)), ("tierBased", Value::Bool(false))]));
        assert_eq!(tf.percentage, Some(true));
        assert_eq!(tf.tier_based, Some(false));

        let oi = OpenInterest::from_value(dict(&[("baseVolume", Value::Float(12.0)), ("quoteVolume", Value::Float(1200.0))]));
        assert_eq!(oi.base_volume, Some(12.0));
        assert_eq!(oi.quote_volume, Some(1200.0));

        let lq = Liquidation::from_value(dict(&[("contracts", Value::Float(2.0)), ("contractSize", Value::Float(0.01)), ("side", Value::Str("sell".into()))]));
        assert_eq!(lq.contracts, Some(2.0));
        assert_eq!(lq.contract_size, Some(0.01));
        assert_eq!(lq.side.as_deref(), Some("sell"));

        let g = Greeks::from_value(dict(&[("bidImpliedVolatility", Value::Float(0.6)), ("underlyingPrice", Value::Float(60000.0)), ("charm", Value::Float(-0.01))]));
        assert_eq!(g.bid_implied_volatility, Some(0.6));
        assert_eq!(g.underlying_price, Some(60000.0));
        assert_eq!(g.charm, Some(-0.01));

        assert_eq!(LeverageTier::from_value(dict(&[("symbol", Value::Str("ETH/USDT:USDT".into()))])).symbol.as_deref(), Some("ETH/USDT:USDT"));
    }
}

/// Decodes a transpiled body's `Value` result into a typed unified return.
/// `S` is the body's result: a `Value`, or a typed parser's `Option<Dict>` (`None` decodes as `Null` did).
pub trait FromRaw<S = Value> { fn from_raw(v: S) -> Self; }
/// Lowers a typed unified return back to the `Value` the transpiled bodies and dispatch carry.
pub trait IntoRaw { fn into_raw(self) -> Value; }

macro_rules! raw_struct {
    ($($t:ident),*) => { $(
        impl FromRaw for $t { fn from_raw(v: Value) -> Self { $t::from_value(v) } }
        impl FromRaw<Option<crate::value::Dict>> for $t {
            fn from_raw(v: Option<crate::value::Dict>) -> Self { $t::from_value(v.map_or(Value::Null, Value::Dict)) }
        }
        impl IntoRaw for $t { fn into_raw(self) -> Value { self.raw } }
        /// A record read out of a typed result, handed to a `Value` slot: its decoded row (a shared handle, no re-encode).
        impl From<&$t> for Value { fn from(x: &$t) -> Value { Value::clone(&x.raw) } }
    )* };
}
raw_struct!(Ticker, Trade, OrderBook, Order, Balances, Market, Currency, Position,
    Transaction, DepositAddress, Transfer, LedgerEntry, TradingFee, DepositWithdrawFee);
raw_struct!(FundingRate, FundingRateHistory, FundingHistory, Leverage, MarginMode, MarginModification, OpenInterest,
    Liquidation, LeverageTier, Greeks, OptionContract, LastPrice, Status);
raw_struct!(PredictionEvent, PredictionSettlement);
raw_struct!(Account, BorrowRate, IsolatedBorrowRate, MarginLoan, Conversion, ADL, ADLEvent, LongShortRatio, BorrowInterest,
    PositionModeInfo, OrderBookL3);

/// ral-tg: a record element handle (`Option<&T>`, a row borrowed out of a typed `Vec<T>` result, `None` when out of range).
/// Its key reads read the row's own map and its hand-off is the row's shared handle, exactly as the boxed element
/// (`rows.get(i).map(Value::from).unwrap_or_default()`) read and moved: no re-encode, no copy.
macro_rules! record_elem {
    ($($t:ident),*) => { $(
        impl crate::value::KeyRead for &Option<&$t> {
            fn key_read(&self, key: &str) -> Value { self.map_or(Value::Null, |r| crate::value::KeyRead::key_read(&r.raw, key)) }
            fn read(&self, key: &Value) -> Value { self.map_or(Value::Null, |r| crate::value::KeyRead::read(&r.raw, key)) }
        }
        impl From<Option<&$t>> for Value { fn from(r: Option<&$t>) -> Value { r.map(Value::from).unwrap_or_default() } }
    )* };
}
record_elem!(Ticker, Trade, Order, Position, Transaction, DepositAddress, Transfer, LedgerEntry, TradingFee, DepositWithdrawFee,
    FundingRate, FundingRateHistory, FundingHistory, Leverage, MarginMode, MarginModification, OpenInterest, Liquidation,
    LeverageTier, Greeks, OptionContract, LastPrice, PredictionEvent, PredictionSettlement, Account, BorrowRate,
    IsolatedBorrowRate, MarginLoan, Conversion, ADL, ADLEvent, LongShortRatio, BorrowInterest);

/// A typed record map's row read by key text (`None` reads "null"): the row's decoded map as a shared handle,
/// `None` for a missing key or a non-map row, as `safe_dict_o` answered on the boxed map.
pub trait RecordRows { fn row_dict(&self, key: impl crate::value::ScalarArg) -> Option<crate::value::Dict>; }
macro_rules! record_rows {
    ($($t:ident),*) => { $(
        impl RecordRows for HashMap<String, $t> {
            fn row_dict(&self, key: impl crate::value::ScalarArg) -> Option<crate::value::Dict> {
                let row = match key.scalar() {
                    crate::value::ScalarRef::Str(k) => self.get(k),
                    crate::value::ScalarRef::Null => self.get("null"),
                    crate::value::ScalarRef::Num(v) => self.get(v.to_string().as_str()),
                    crate::value::ScalarRef::Other(v) => self.get(v.to_string().as_str()),
                };
                match row.map(|r| &r.raw) { Some(Value::Dict(m)) => Some(std::sync::Arc::clone(m)), _ => None }
            }
        }
    )* };
}
record_rows!(Ticker, FundingRate, OpenInterest, Leverage, MarginMode, TradingFee, BorrowRate, IsolatedBorrowRate, Currency,
    OrderBook, LastPrice, DepositWithdrawFee, Greeks, OptionContract, DepositAddress);

/// A keyed read on a typed `Tickers` result: the ticker's decoded row, as the boxed map read answered it.
impl crate::value::KeyRead for &Tickers {
    fn key_read(&self, key: &str) -> Value { self.get(key).map(Value::from).unwrap_or_default() }
    fn read(&self, key: &Value) -> Value { key.as_str().map_or(Value::Null, |k| self.key_read(k)) }
}

/// A keyed read on a typed `OHLCVsBySymbol` result: the symbol's timeframe map boxed, as the boxed map read answered it.
impl crate::value::KeyRead for &OHLCVsBySymbol {
    fn key_read(&self, key: &str) -> Value { self.get(key).cloned().map(IntoRaw::into_raw).unwrap_or_default() }
    fn read(&self, key: &Value) -> Value { key.as_str().map_or(Value::Null, |k| self.key_read(k)) }
}

#[cfg(test)]
mod ohlcvs_by_symbol_key_read_tests {
    use super::{IntoRaw, OHLCVsBySymbol};
    use crate::value::KeyRead;
    use crate::Value;
    use indexmap::IndexMap as HashMap;

    // ral-46h: `r[s][tf]` on the typed result reads exactly what the boxed result read
    #[test]
    fn key_read_matches_the_boxed_read() {
        let make = || {
            let mut tf = HashMap::new();
            tf.insert("1m".to_string(), vec![[1.0, 2.0, 3.0, 4.0, 5.0, 6.0]]);
            let mut r: OHLCVsBySymbol = HashMap::new();
            r.insert("BTC/USDT".to_string(), tf);
            r
        };
        let r = make();
        let boxed = make().into_raw();
        let sym = Value::Str("BTC/USDT".into());
        let Value::Dict(boxed_map) = &boxed else { panic!("the boxed result is a dict") };
        let boxed_sym = boxed_map.get("BTC/USDT").cloned().unwrap_or_default();
        let Value::Dict(boxed_tfs) = &boxed_sym else { panic!("the boxed symbol row is a dict") };
        let read_sym = (&r).read(&sym);
        let Value::Dict(read_tfs) = &read_sym else { panic!("the typed symbol read is a dict") };
        assert!(boxed_tfs.contains_key("1m"));
        assert_eq!(read_tfs.get("1m"), boxed_tfs.get("1m"));
        assert_eq!(read_sym, boxed_sym);
        assert_eq!((&r).read(&Value::Str("ETH/USDT".into())), Value::Null);
        assert_eq!((&r).read(&Value::Null), Value::Null);
    }
}

#[cfg(test)]
mod prediction_outcome_record_tests {
    use super::{FromRaw, IntoRaw, Market};
    use crate::value::KeyRead;
    use crate::Value;

    fn outcome_token() -> Value {
        let mut m = indexmap::IndexMap::new();
        m.insert("symbol".to_string(), Value::Str("FED:YES".into()));
        m.insert("outcome".to_string(), Value::Str("FED:YES".into()));
        m.insert("outcomeId".to_string(), Value::Str("123".into()));
        m.insert("market".to_string(), Value::Null);
        Value::Map(m)
    }

    // ral-48c / ral-49c: `loadOutcome` hands back `Option<Market>`; the outcome identity keys the
    // venue bodies read stay on the record, and the by-name arm boxes back exactly the cached token
    #[test]
    fn outcome_record_keeps_its_identity_keys() {
        let token: Option<Market> = FromRaw::from_raw(outcome_token());
        assert_eq!((&token).key_read("outcome"), Value::Str("FED:YES".into()));
        assert_eq!((&token).key_read("outcomeId"), Value::Str("123".into()));
        assert_eq!((&token).key_read("market"), Value::Null);
        assert_eq!(token.as_ref().map(|m| m.symbol.as_str()), Some("FED:YES"));
        assert_eq!(token.into_raw(), outcome_token());
    }

    // a cache miss (`safeValue` answers Null) is `None` and boxes back to Null, as the `-> Value` method answered
    #[test]
    fn missing_outcome_is_none() {
        let miss: Option<Market> = FromRaw::from_raw(Value::Null);
        assert!(miss.is_none());
        assert_eq!((&miss).key_read("outcome"), Value::Null);
        assert_eq!(KeyRead::key_read(&miss.into_raw(), "outcome"), Value::Null);
    }
}

/// An untyped unified return (`setLeverage`, `setMarginMode`, unsubscribe acks) passes the payload through.
impl FromRaw for Value { fn from_raw(v: Value) -> Self { v } }
impl IntoRaw for Value { fn into_raw(self) -> Value { self } }
/// The loaded markets keyed by unified symbol (`load_markets`). Holds the exchange's
/// market dict as is; a `Market` decodes when read, so passing it around costs nothing.
#[derive(Debug, Clone, Default)]
pub struct Markets {
    pub raw: Value,
}

impl Markets {
    pub fn len(&self) -> usize { self.raw.as_map().map_or(0, |m| m.len()) }
    pub fn is_empty(&self) -> bool { self.len() == 0 }
    pub fn contains(&self, symbol: &str) -> bool { self.raw.as_map().is_some_and(|m| m.contains_key(symbol)) }
    /// One market by unified symbol.
    pub fn get(&self, symbol: &str) -> Option<Market> { self.raw.as_map()?.get(symbol).cloned().map(Market::from_value) }
    /// The unified symbols, in load order.
    pub fn symbols(&self) -> Vec<String> { self.raw.as_map().map_or_else(Vec::new, |m| m.keys().cloned().collect()) }
    /// Every market with its symbol, decoded in load order.
    pub fn iter(&self) -> impl Iterator<Item = (&str, Market)> + '_ {
        self.raw.as_map().into_iter().flat_map(|m| m.iter()).map(|(k, v)| (k.as_str(), Market::from_value(v.clone())))
    }
}

impl FromRaw for Markets { fn from_raw(v: Value) -> Self { Markets { raw: v } } }
impl IntoRaw for Markets { fn into_raw(self) -> Value { self.raw } }

/// A unit return (`setSandboxMode`): the body's trailing `Null` carries nothing.
impl FromRaw for () { fn from_raw(_v: Value) -> Self {} }
impl IntoRaw for () { fn into_raw(self) -> Value { Value::Null } }
/// An integral scalar return (`fetchTime`); any other shape reads `None`.
impl FromRaw for Option<i64> { fn from_raw(v: Value) -> Self { v.as_i64() } }
impl IntoRaw for Option<i64> { fn into_raw(self) -> Value { Value::from(self) } }
/// A string scalar return (`fetchOrderStatus`); any other shape reads `None`.
impl FromRaw for Option<String> { fn from_raw(v: Value) -> Self { v.as_str().map(String::from) } }
/// An optional market argument: `Null` is `None`, any other value decodes the record once.
impl IntoRaw for Option<Market> { fn into_raw(self) -> Value { if let Some(m) = self { m.raw } else { Value::Null } } }
impl FromRaw for Option<Market> { fn from_raw(v: Value) -> Self { if matches!(v, Value::Null) { None } else { Some(Market::from_value(v)) } } }
/// An optional currency argument: `Null` is `None`, any other value decodes the record once.
impl FromRaw for Option<Currency> { fn from_raw(v: Value) -> Self { if matches!(v, Value::Null) { None } else { Some(Currency::from_value(v)) } } }
impl IntoRaw for Option<String> { fn into_raw(self) -> Value { self.map(Value::from).unwrap_or_default() } }
/// A dict return (`cancelAllOrdersAfter`): any other shape reads `None`, which boxes back as `Null`.
impl FromRaw for Option<crate::value::Dict> { fn from_raw(v: Value) -> Self { if let Value::Dict(m) = v { Some(m) } else { None } } }
impl IntoRaw for Option<crate::value::Dict> { fn into_raw(self) -> Value { self.map_or(Value::Null, Value::Dict) } }

/// One entry of a `cancel_orders_for_symbols` batch (TS `CancellationRequest`); `raw` keeps any other key.
#[derive(Debug, Clone, Default)]
pub struct CancellationRequest {
    pub id:              Option<String>,
    pub client_order_id: Option<String>,
    pub symbol:          Option<String>,
    pub raw:             Value,
}

impl CancellationRequest {
    pub fn new(id: &str, symbol: &str) -> Self {
        CancellationRequest { id: Some(id.into()), symbol: Some(symbol.into()), ..Default::default() }
    }
}

impl FromRaw for CancellationRequest {
    fn from_raw(v: Value) -> Self {
        CancellationRequest {
            id: safe_string(&v, "id", None), client_order_id: safe_string(&v, "clientOrderId", None),
            symbol: safe_string(&v, "symbol", None), raw: v,
        }
    }
}

/// Keys whose field still decodes from `raw` keep the raw entry (and its position), so a decoded request lowers back unchanged.
impl IntoRaw for CancellationRequest {
    fn into_raw(self) -> Value {
        let same = Self::from_raw(self.raw.clone());
        let mut m = match &self.raw { Value::Dict(d) => (**d).clone(), _ => HashMap::new() };
        let mut put = |k: &str, v: Option<String>| { match v { Some(v) => { m.insert(k.to_string(), Value::from(v)); } None => { m.shift_remove(k); } } };
        if self.id != same.id { put("id", self.id); }
        if self.client_order_id != same.client_order_id { put("clientOrderId", self.client_order_id); }
        if self.symbol != same.symbol { put("symbol", self.symbol); }
        Value::Dict(std::sync::Arc::new(m))
    }
}

/// One order of a `create_orders` / `edit_orders` batch. Mirrors the TS `OrderRequest`
/// (`id` for edits, `outcome` for prediction venues); `raw` keeps any other key.
#[derive(Debug, Clone, Default)]
pub struct OrderRequest {
    pub id:         Option<String>,
    pub symbol:     Option<String>,
    pub outcome:    Option<String>,
    pub order_type: Option<String>,
    pub side:       Option<String>,
    pub amount:     Option<f64>,
    pub price:      Option<f64>,
    pub params:     Option<crate::Params>,
    pub raw:        Value,
}

impl OrderRequest {
    pub fn new(symbol: &str, order_type: &str, side: &str, amount: f64, price: Option<f64>) -> Self {
        OrderRequest { symbol: Some(symbol.into()), order_type: Some(order_type.into()), side: Some(side.into()), amount: Some(amount), price, ..Default::default() }
    }
}

impl FromRaw for OrderRequest {
    fn from_raw(v: Value) -> Self {
        let params = match v.at("params").to_owned() { Value::Dict(d) => Some(crate::Params::from(Value::Dict(d))), _ => None };
        OrderRequest {
            id: safe_string(&v, "id", None), symbol: safe_string(&v, "symbol", None), outcome: safe_string(&v, "outcome", None),
            order_type: safe_string(&v, "type", None), side: safe_string(&v, "side", None),
            amount: value_f64(v.at("amount")), price: value_f64(v.at("price")), params, raw: v,
        }
    }
}

/// Keys whose field still decodes from `raw` keep the raw entry (and its position), so a decoded request lowers back unchanged.
impl IntoRaw for OrderRequest {
    fn into_raw(self) -> Value {
        let same = Self::from_raw(self.raw.clone());
        let mut m = match &self.raw { Value::Dict(d) => (**d).clone(), _ => HashMap::new() };
        let mut put = |k: &str, v: Option<Value>| { match v { Some(v) => { m.insert(k.to_string(), v); } None => { m.shift_remove(k); } } };
        if self.id != same.id { put("id", self.id.map(Value::from)); }
        if self.symbol != same.symbol { put("symbol", self.symbol.map(Value::from)); }
        if self.outcome != same.outcome { put("outcome", self.outcome.map(Value::from)); }
        if self.order_type != same.order_type { put("type", self.order_type.map(Value::from)); }
        if self.side != same.side { put("side", self.side.map(Value::from)); }
        if self.amount != same.amount { put("amount", self.amount.map(Value::Float)); }
        if self.price != same.price { put("price", self.price.map(Value::Float)); }
        if self.params != same.params { put("params", self.params.map(crate::Params::into_value_object)); }
        Value::Dict(std::sync::Arc::new(m))
    }
}

/// A candle row `[timestamp, open, high, low, close, volume]`; a missing or non-numeric field reads `0.0`.
impl FromRaw for OHLCV {
    fn from_raw(v: Value) -> Self {
        let mut out = [0.0f64; 6];
        if let Value::Arr(fields) = v {
            for (slot, f) in out.iter_mut().zip(fields.iter()) { *slot = f.as_f64().unwrap_or(0.0); }
        }
        out
    }
}
/// Integral fields (the timestamp, whole-number prices) lower to `Value::Int`, as the transpiled bodies build them.
impl IntoRaw for OHLCV {
    fn into_raw(self) -> Value {
        Value::from(self.iter().map(|&f| if f.fract() == 0.0 && f.abs() < 9.0e15 { Value::Int(f as i64) } else { Value::Float(f) }).collect::<Vec<Value>>())
    }
}

impl<T: FromRaw> FromRaw for Vec<T> {
    fn from_raw(v: Value) -> Self {
        // a ws cache (ArrayCache*) resolves as its marker dict; its rows live in the cache store
        let v = crate::value::cache_entries(&v).map(Value::Arr).unwrap_or(v);
        let Value::Arr(rows) = v else { return Vec::new() };
        match std::sync::Arc::try_unwrap(rows) {
            Ok(owned) => owned.into_iter().map(T::from_raw).collect(),
            Err(shared) => shared.iter().cloned().map(T::from_raw).collect(),
        }
    }
}
impl<T: IntoRaw> IntoRaw for Vec<T> {
    fn into_raw(self) -> Value { Value::from(self.into_iter().map(IntoRaw::into_raw).collect::<Vec<Value>>()) }
}
impl<T: FromRaw> FromRaw for HashMap<String, T> {
    fn from_raw(v: Value) -> Self {
        v.as_map().map(|d| d.iter().map(|(k, x)| (k.clone(), T::from_raw(x.clone()))).collect()).unwrap_or_default()
    }
}
impl<T: IntoRaw> IntoRaw for HashMap<String, T> {
    fn into_raw(self) -> Value { Value::Dict(std::sync::Arc::new(self.into_iter().map(|(k, x)| (k, x.into_raw())).collect())) }
}
/// An `Err` re-raises as the `panic!("[Kind] message")` the untyped call raised.
impl<T: IntoRaw> IntoRaw for crate::Result<T> {
    fn into_raw(self) -> Value {
        match self { Ok(t) => t.into_raw(), Err(e) => panic!("{}", e) }
    }
}

#[cfg(test)]
mod typed_body_from_raw_tests {
    use super::{FromRaw, IntoRaw, Order};
    use crate::value::Dict;
    use crate::Value;

    // a typed parser's `Option<Dict>` decodes exactly as its boxed `map_or(Value::Null, Value::Dict)` did
    #[test]
    fn option_dict_decodes_as_the_boxed_result() {
        let mut m = indexmap::IndexMap::new();
        m.insert("id".to_string(), Value::Str("o1".into()));
        m.insert("amount".to_string(), Value::Float(2.5));
        let d: Dict = std::sync::Arc::new(m);
        let typed: Order = FromRaw::from_raw(Some(std::sync::Arc::clone(&d)));
        let raw = Value::Dict(std::sync::Arc::clone(&d));
        let boxed: Order = FromRaw::from_raw(Value::Dict(d));
        assert_eq!(typed.id, boxed.id);
        assert_eq!(typed.amount, Some(2.5));
        assert_eq!(typed.into_raw(), raw);
        let none: Order = FromRaw::from_raw(None::<Dict>);
        let null: Order = FromRaw::from_raw(Value::Null);
        assert_eq!((none.id, none.symbol, none.raw), (null.id, null.symbol, null.raw));
    }
}
