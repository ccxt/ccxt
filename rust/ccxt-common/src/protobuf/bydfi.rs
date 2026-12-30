// Spot WebSocket messages from ts/src/protobuf/bydfi/bydfi.proto.
use indexmap::IndexMap as HashMap;
use crate::Value;

// Protobuf wire-format reader used only by the BYDFi decoders below.
// Wire types: 0 = varint, 1 = 64-bit, 2 = length-delimited, 5 = 32-bit.
struct PbReader<'a> {
    data: &'a [u8],
    offset: usize,
}

impl<'a> PbReader<'a> {
    fn new(data: &'a [u8]) -> Self {
        PbReader { data, offset: 0 }
    }

    fn eof(&self) -> bool {
        self.offset >= self.data.len()
    }

    fn read_varint(&mut self) -> u64 {
        let mut value: u64 = 0;
        for i in 0..10u32 {
            let Some(&byte) = self.data.get(self.offset) else { break };
            self.offset += 1;
            value |= u64::from(byte & 0x7f) << (7 * i);
            if byte < 0x80 {
                break;
            }
        }
        value
    }

    fn read_tag(&mut self) -> (u64, u8) {
        let key = self.read_varint();
        (key >> 3, (key & 0x07) as u8)
    }

    fn advance(&mut self, count: usize) -> &'a [u8] {
        let from = self.offset.min(self.data.len());
        let to = from.saturating_add(count).min(self.data.len());
        self.offset = to;
        &self.data[from..to]
    }

    fn read_bytes(&mut self) -> &'a [u8] {
        let length = self.read_varint() as usize;
        self.advance(length)
    }

    fn skip(&mut self, wire_type: u8) {
        match wire_type {
            0 => {
                self.read_varint();
            }
            1 => {
                self.advance(8);
            }
            2 => {
                self.read_bytes();
            }
            5 => {
                self.advance(4);
            }
            _ => self.offset = self.data.len(),
        }
    }
}

fn pb_string(raw: &[u8]) -> Value {
    Value::Str(String::from_utf8_lossy(raw).into_owned().into())
}

fn private_account_v3_api(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("vcoinName".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("coinId".to_string(), pb_string(r.read_bytes())); },
            (3, 2) => { fields.insert("balanceAmount".to_string(), pb_string(r.read_bytes())); },
            (4, 2) => { fields.insert("balanceAmountChange".to_string(), pb_string(r.read_bytes())); },
            (5, 2) => { fields.insert("frozenAmount".to_string(), pb_string(r.read_bytes())); },
            (6, 2) => { fields.insert("frozenAmountChange".to_string(), pb_string(r.read_bytes())); },
            (7, 2) => { fields.insert("type".to_string(), pb_string(r.read_bytes())); },
            (8, 0) => { fields.insert("time".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn private_deals_v3_api(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("price".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("quantity".to_string(), pb_string(r.read_bytes())); },
            (3, 2) => { fields.insert("amount".to_string(), pb_string(r.read_bytes())); },
            (4, 0) => { fields.insert("tradeType".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (5, 0) => { fields.insert("isMaker".to_string(), Value::Bool(r.read_varint() != 0)); },
            (6, 0) => { fields.insert("isSelfTrade".to_string(), Value::Bool(r.read_varint() != 0)); },
            (7, 2) => { fields.insert("tradeId".to_string(), pb_string(r.read_bytes())); },
            (8, 2) => { fields.insert("clientOrderId".to_string(), pb_string(r.read_bytes())); },
            (9, 2) => { fields.insert("orderId".to_string(), pb_string(r.read_bytes())); },
            (10, 2) => { fields.insert("feeAmount".to_string(), pb_string(r.read_bytes())); },
            (11, 2) => { fields.insert("feeCurrency".to_string(), pb_string(r.read_bytes())); },
            (12, 0) => { fields.insert("time".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn private_orders_v3_api(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("id".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("clientId".to_string(), pb_string(r.read_bytes())); },
            (3, 2) => { fields.insert("price".to_string(), pb_string(r.read_bytes())); },
            (4, 2) => { fields.insert("quantity".to_string(), pb_string(r.read_bytes())); },
            (5, 2) => { fields.insert("amount".to_string(), pb_string(r.read_bytes())); },
            (6, 2) => { fields.insert("avgPrice".to_string(), pb_string(r.read_bytes())); },
            (7, 0) => { fields.insert("orderType".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (8, 0) => { fields.insert("tradeType".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (9, 0) => { fields.insert("isMaker".to_string(), Value::Bool(r.read_varint() != 0)); },
            (10, 2) => { fields.insert("remainAmount".to_string(), pb_string(r.read_bytes())); },
            (11, 2) => { fields.insert("remainQuantity".to_string(), pb_string(r.read_bytes())); },
            (12, 2) => { fields.insert("lastDealQuantity".to_string(), pb_string(r.read_bytes())); },
            (13, 2) => { fields.insert("cumulativeQuantity".to_string(), pb_string(r.read_bytes())); },
            (14, 2) => { fields.insert("cumulativeAmount".to_string(), pb_string(r.read_bytes())); },
            (15, 0) => { fields.insert("status".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (16, 0) => { fields.insert("createTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (17, 2) => { fields.insert("market".to_string(), pb_string(r.read_bytes())); },
            (18, 0) => { fields.insert("triggerType".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (19, 2) => { fields.insert("triggerPrice".to_string(), pb_string(r.read_bytes())); },
            (20, 0) => { fields.insert("state".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (21, 2) => { fields.insert("ocoId".to_string(), pb_string(r.read_bytes())); },
            (22, 2) => { fields.insert("routeFactor".to_string(), pb_string(r.read_bytes())); },
            (23, 2) => { fields.insert("symbolId".to_string(), pb_string(r.read_bytes())); },
            (24, 2) => { fields.insert("marketId".to_string(), pb_string(r.read_bytes())); },
            (25, 2) => { fields.insert("marketCurrencyId".to_string(), pb_string(r.read_bytes())); },
            (26, 2) => { fields.insert("currencyId".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn public_aggre_book_ticker_v3_api(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("bidPrice".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("bidQuantity".to_string(), pb_string(r.read_bytes())); },
            (3, 2) => { fields.insert("askPrice".to_string(), pb_string(r.read_bytes())); },
            (4, 2) => { fields.insert("askQuantity".to_string(), pb_string(r.read_bytes())); },
            (5, 2) => { fields.insert("version".to_string(), pb_string(r.read_bytes())); },
            (6, 0) => { fields.insert("lastOrderCreateTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn public_aggre_deals_v3_api(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut deals = Vec::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => deals.push(public_aggre_deals_v3_api_item(r.read_bytes())),
            (2, 2) => { fields.insert("eventType".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    if !deals.is_empty() { fields.insert("deals".to_string(), Value::from(deals)); }
    Value::Map(fields)
}

fn public_aggre_deals_v3_api_item(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("price".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("quantity".to_string(), pb_string(r.read_bytes())); },
            (3, 0) => { fields.insert("tradeType".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (4, 0) => { fields.insert("time".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (5, 2) => { fields.insert("tradeId".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn public_aggre_depths_v3_api(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut asks = Vec::new();
    let mut bids = Vec::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => asks.push(public_aggre_depth_v3_api_item(r.read_bytes())),
            (2, 2) => bids.push(public_aggre_depth_v3_api_item(r.read_bytes())),
            (3, 2) => { fields.insert("eventType".to_string(), pb_string(r.read_bytes())); },
            (4, 2) => { fields.insert("fromVersion".to_string(), pb_string(r.read_bytes())); },
            (5, 2) => { fields.insert("toVersion".to_string(), pb_string(r.read_bytes())); },
            (6, 0) => { fields.insert("lastOrderCreateTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (_, wire) => r.skip(wire),
        }
    }
    if !asks.is_empty() { fields.insert("asks".to_string(), Value::from(asks)); }
    if !bids.is_empty() { fields.insert("bids".to_string(), Value::from(bids)); }
    Value::Map(fields)
}

fn public_aggre_depth_v3_api_item(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("price".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("quantity".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn public_book_ticker_batch_v3_api(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut items = Vec::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => items.push(public_book_ticker_v3_api(r.read_bytes())),
            (2, 2) => { fields.insert("version".to_string(), pb_string(r.read_bytes())); },
            (3, 0) => { fields.insert("lastOrderCreateTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (_, wire) => r.skip(wire),
        }
    }
    if !items.is_empty() { fields.insert("items".to_string(), Value::from(items)); }
    Value::Map(fields)
}

fn public_book_ticker_v3_api(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("bidPrice".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("bidQuantity".to_string(), pb_string(r.read_bytes())); },
            (3, 2) => { fields.insert("askPrice".to_string(), pb_string(r.read_bytes())); },
            (4, 2) => { fields.insert("askQuantity".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn public_deals_v3_api(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut deals = Vec::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => deals.push(public_deals_v3_api_item(r.read_bytes())),
            (2, 2) => { fields.insert("eventType".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    if !deals.is_empty() { fields.insert("deals".to_string(), Value::from(deals)); }
    Value::Map(fields)
}

fn public_deals_v3_api_item(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("price".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("quantity".to_string(), pb_string(r.read_bytes())); },
            (3, 0) => { fields.insert("tradeType".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (4, 0) => { fields.insert("time".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn public_increase_depths_batch_v3_api(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut items = Vec::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => items.push(public_increase_depths_v3_api(r.read_bytes())),
            (2, 2) => { fields.insert("eventType".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    if !items.is_empty() { fields.insert("items".to_string(), Value::from(items)); }
    Value::Map(fields)
}

fn public_increase_depths_v3_api(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut asks = Vec::new();
    let mut bids = Vec::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => asks.push(public_increase_depth_v3_api_item(r.read_bytes())),
            (2, 2) => bids.push(public_increase_depth_v3_api_item(r.read_bytes())),
            (3, 2) => { fields.insert("eventType".to_string(), pb_string(r.read_bytes())); },
            (4, 2) => { fields.insert("version".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    if !asks.is_empty() { fields.insert("asks".to_string(), Value::from(asks)); }
    if !bids.is_empty() { fields.insert("bids".to_string(), Value::from(bids)); }
    Value::Map(fields)
}

fn public_increase_depth_v3_api_item(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("price".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("quantity".to_string(), pb_string(r.read_bytes())); },
            (3, 0) => { fields.insert("time".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn public_limit_depths_v3_api(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut asks = Vec::new();
    let mut bids = Vec::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => asks.push(public_limit_depth_v3_api_item(r.read_bytes())),
            (2, 2) => bids.push(public_limit_depth_v3_api_item(r.read_bytes())),
            (3, 2) => { fields.insert("eventType".to_string(), pb_string(r.read_bytes())); },
            (4, 2) => { fields.insert("version".to_string(), pb_string(r.read_bytes())); },
            (5, 0) => { fields.insert("lastOrderCreateTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (_, wire) => r.skip(wire),
        }
    }
    if !asks.is_empty() { fields.insert("asks".to_string(), Value::from(asks)); }
    if !bids.is_empty() { fields.insert("bids".to_string(), Value::from(bids)); }
    Value::Map(fields)
}

fn public_limit_depth_v3_api_item(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("price".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("quantity".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn public_mini_ticker_v3_api(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("symbol".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("price".to_string(), pb_string(r.read_bytes())); },
            (3, 2) => { fields.insert("rate".to_string(), pb_string(r.read_bytes())); },
            (4, 2) => { fields.insert("zonedRate".to_string(), pb_string(r.read_bytes())); },
            (5, 2) => { fields.insert("high".to_string(), pb_string(r.read_bytes())); },
            (6, 2) => { fields.insert("low".to_string(), pb_string(r.read_bytes())); },
            (7, 2) => { fields.insert("volume".to_string(), pb_string(r.read_bytes())); },
            (8, 2) => { fields.insert("quantity".to_string(), pb_string(r.read_bytes())); },
            (9, 2) => { fields.insert("lastCloseRate".to_string(), pb_string(r.read_bytes())); },
            (10, 2) => { fields.insert("lastCloseZonedRate".to_string(), pb_string(r.read_bytes())); },
            (11, 2) => { fields.insert("lastCloseHigh".to_string(), pb_string(r.read_bytes())); },
            (12, 2) => { fields.insert("lastCloseLow".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn public_mini_tickers_v3_api(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut items = Vec::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => items.push(public_mini_ticker_v3_api(r.read_bytes())),
            (_, wire) => r.skip(wire),
        }
    }
    if !items.is_empty() { fields.insert("items".to_string(), Value::from(items)); }
    Value::Map(fields)
}

fn public_spot_kline_v3_api(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("interval".to_string(), pb_string(r.read_bytes())); },
            (2, 0) => { fields.insert("windowStart".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (3, 2) => { fields.insert("openingPrice".to_string(), pb_string(r.read_bytes())); },
            (4, 2) => { fields.insert("closingPrice".to_string(), pb_string(r.read_bytes())); },
            (5, 2) => { fields.insert("highestPrice".to_string(), pb_string(r.read_bytes())); },
            (6, 2) => { fields.insert("lowestPrice".to_string(), pb_string(r.read_bytes())); },
            (7, 2) => { fields.insert("volume".to_string(), pb_string(r.read_bytes())); },
            (8, 2) => { fields.insert("amount".to_string(), pb_string(r.read_bytes())); },
            (9, 0) => { fields.insert("windowEnd".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

pub(super) fn decode(bytes: &[u8]) -> crate::value::Dict {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut body = None;
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("channel".to_string(), pb_string(r.read_bytes())); },
            (301, 2) => body = Some(("publicDeals", public_deals_v3_api(r.read_bytes()))),
            (302, 2) => body = Some(("publicIncreaseDepths", public_increase_depths_v3_api(r.read_bytes()))),
            (303, 2) => body = Some(("publicLimitDepths", public_limit_depths_v3_api(r.read_bytes()))),
            (304, 2) => body = Some(("privateOrders", private_orders_v3_api(r.read_bytes()))),
            (305, 2) => body = Some(("publicBookTicker", public_book_ticker_v3_api(r.read_bytes()))),
            (306, 2) => body = Some(("privateDeals", private_deals_v3_api(r.read_bytes()))),
            (307, 2) => body = Some(("privateAccount", private_account_v3_api(r.read_bytes()))),
            (308, 2) => body = Some(("publicSpotKline", public_spot_kline_v3_api(r.read_bytes()))),
            (309, 2) => body = Some(("publicMiniTicker", public_mini_ticker_v3_api(r.read_bytes()))),
            (310, 2) => body = Some(("publicMiniTickers", public_mini_tickers_v3_api(r.read_bytes()))),
            (311, 2) => body = Some(("publicBookTickerBatch", public_book_ticker_batch_v3_api(r.read_bytes()))),
            (312, 2) => body = Some(("publicIncreaseDepthsBatch", public_increase_depths_batch_v3_api(r.read_bytes()))),
            (313, 2) => body = Some(("publicAggreDepths", public_aggre_depths_v3_api(r.read_bytes()))),
            (314, 2) => body = Some(("publicAggreDeals", public_aggre_deals_v3_api(r.read_bytes()))),
            (315, 2) => body = Some(("publicAggreBookTicker", public_aggre_book_ticker_v3_api(r.read_bytes()))),
            (3, 2) => { fields.insert("symbol".to_string(), pb_string(r.read_bytes())); },
            (4, 2) => { fields.insert("symbolId".to_string(), pb_string(r.read_bytes())); },
            (5, 0) => { fields.insert("createTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (6, 0) => { fields.insert("sendTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (_, wire) => r.skip(wire),
        }
    }
    if let Some((key, value)) = body { fields.insert(key.to_string(), value); }
    std::sync::Arc::new(fields)
}

// Futures WebSocket messages from ts/src/protobuf/bydfi/bydfi_contract.proto.
fn interval(value: i32) -> Value {
    match value {
        0 => Value::from("UNKNOWN"),
        1 => Value::from("Second1"),
        2 => Value::from("Min1"),
        3 => Value::from("Min5"),
        4 => Value::from("Min15"),
        5 => Value::from("Min30"),
        6 => Value::from("Min60"),
        7 => Value::from("Hour4"),
        8 => Value::from("Hour8"),
        9 => Value::from("Day1"),
        10 => Value::from("Week1"),
        11 => Value::from("Month1"),
        _ => Value::Int(value as i64),
    }
}

fn order_side(value: i32) -> Value {
    match value {
        0 => Value::from("ORDER_SIDE_UNKNOWN"),
        1 => Value::from("BID_OPEN_LONG"),
        2 => Value::from("BID_CLOSE_SHORT"),
        3 => Value::from("ASK_OPEN_SHORT"),
        4 => Value::from("ASK_CLOSE_LONG"),
        _ => Value::Int(value as i64),
    }
}

fn position_mode(value: i32) -> Value {
    match value {
        0 => Value::from("POSITION_MODE_UNKNOWN"),
        1 => Value::from("HEDGE_MODE"),
        2 => Value::from("ONE_WAY_MODE"),
        _ => Value::Int(value as i64),
    }
}

fn risk_limit_type(value: i32) -> Value {
    match value {
        0 => Value::from("RISKLIMIT_TYPE_UNKNOWN"),
        1 => Value::from("BY_VOLUME"),
        2 => Value::from("BY_VALUE"),
        _ => Value::Int(value as i64),
    }
}

fn risk_limit_mode(value: i32) -> Value {
    match value {
        0 => Value::from("RISK_LIMIT_MODE_UNKNOWN"),
        1 => Value::from("INCREASE"),
        2 => Value::from("CUSTOM"),
        _ => Value::Int(value as i64),
    }
}

fn read_all_tick_order_book(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut asks = Vec::new();
    let mut bids = Vec::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("s".to_string(), pb_string(r.read_bytes())); },
            (2, 0) => { fields.insert("q".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (3, 0) => { fields.insert("t".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (4, 2) => asks.push(read_external_depth(r.read_bytes())),
            (5, 2) => bids.push(read_external_depth(r.read_bytes())),
            (_, wire) => r.skip(wire),
        }
    }
    if !asks.is_empty() { fields.insert("asks".to_string(), Value::from(asks)); }
    if !bids.is_empty() { fields.insert("bids".to_string(), Value::from(bids)); }
    Value::Map(fields)
}

fn read_asset_change(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("currency".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("availableBalance".to_string(), pb_string(r.read_bytes())); },
            (3, 2) => { fields.insert("frozenBalance".to_string(), pb_string(r.read_bytes())); },
            (4, 2) => { fields.insert("positionMargin".to_string(), pb_string(r.read_bytes())); },
            (5, 2) => { fields.insert("bonus".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_bonus_notify(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("c".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("b".to_string(), pb_string(r.read_bytes())); },
            (3, 0) => { fields.insert("be".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (4, 0) => { fields.insert("g".to_string(), Value::Bool(r.read_varint() != 0)); },
            (5, 0) => { fields.insert("ret".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (6, 2) => { fields.insert("rea".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_chase_limit_order_notify(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("symbol".to_string(), pb_string(r.read_bytes())); },
            (2, 0) => { fields.insert("side".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (3, 0) => { fields.insert("notifyType".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (4, 0) => { fields.insert("errorCode".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (5, 0) => { fields.insert("orderId".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_common_config(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut config = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => {
                let mut entry = PbReader::new(r.read_bytes());
                let mut key = String::new();
                let mut value = Value::from("");
                while !entry.eof() {
                    match entry.read_tag() {
                        (1, 2) => key = String::from_utf8_lossy(entry.read_bytes()).into_owned(),
                        (2, 2) => value = pb_string(entry.read_bytes()),
                        (_, wire) => entry.skip(wire),
                    }
                }
                config.insert(key, value);
            },
            (_, wire) => r.skip(wire),
        }
    }
    if !config.is_empty() { fields.insert("config".to_string(), Value::Map(config)); }
    Value::Map(fields)
}

fn read_contract(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut index_origin = Vec::new();
    let mut concept_plate = Vec::new();
    let mut max_num_orders = Vec::new();
    let mut depth_step_list = Vec::new();
    let mut concept_plate_id = Vec::new();
    let mut risk_limit_custom = Vec::new();
    let mut leverage_fee_rates = Vec::new();
    let mut tiered_fee_rates = Vec::new();
    let mut tiered_contract_ids = Vec::new();
    let mut tag_id_list = Vec::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("symbol".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("displayName".to_string(), pb_string(r.read_bytes())); },
            (3, 2) => { fields.insert("displayNameEn".to_string(), pb_string(r.read_bytes())); },
            (4, 0) => { fields.insert("positionOpenType".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (5, 2) => { fields.insert("baseCoin".to_string(), pb_string(r.read_bytes())); },
            (6, 2) => { fields.insert("quoteCoin".to_string(), pb_string(r.read_bytes())); },
            (7, 2) => { fields.insert("baseCoinName".to_string(), pb_string(r.read_bytes())); },
            (8, 2) => { fields.insert("quoteCoinName".to_string(), pb_string(r.read_bytes())); },
            (9, 0) => { fields.insert("futureType".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (10, 2) => { fields.insert("settleCoin".to_string(), pb_string(r.read_bytes())); },
            (11, 2) => { fields.insert("contractSize".to_string(), pb_string(r.read_bytes())); },
            (12, 0) => { fields.insert("minLeverage".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (13, 0) => { fields.insert("maxLeverage".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (14, 0) => { fields.insert("priceScale".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (15, 0) => { fields.insert("volScale".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (16, 0) => { fields.insert("amountScale".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (17, 2) => { fields.insert("priceUnit".to_string(), pb_string(r.read_bytes())); },
            (18, 2) => { fields.insert("volUnit".to_string(), pb_string(r.read_bytes())); },
            (19, 2) => { fields.insert("minVol".to_string(), pb_string(r.read_bytes())); },
            (20, 2) => { fields.insert("maxVol".to_string(), pb_string(r.read_bytes())); },
            (21, 2) => { fields.insert("limitMaxVol".to_string(), pb_string(r.read_bytes())); },
            (22, 2) => { fields.insert("bidLimitPriceRate".to_string(), pb_string(r.read_bytes())); },
            (23, 2) => { fields.insert("askLimitPriceRate".to_string(), pb_string(r.read_bytes())); },
            (24, 2) => { fields.insert("takerFeeRate".to_string(), pb_string(r.read_bytes())); },
            (25, 2) => { fields.insert("makerFeeRate".to_string(), pb_string(r.read_bytes())); },
            (26, 2) => { fields.insert("maintenanceMarginRate".to_string(), pb_string(r.read_bytes())); },
            (27, 2) => { fields.insert("initialMarginRate".to_string(), pb_string(r.read_bytes())); },
            (28, 2) => { fields.insert("riskBaseVol".to_string(), pb_string(r.read_bytes())); },
            (29, 2) => { fields.insert("riskIncrVol".to_string(), pb_string(r.read_bytes())); },
            (30, 2) => { fields.insert("riskIncrMmr".to_string(), pb_string(r.read_bytes())); },
            (31, 2) => { fields.insert("riskIncrImr".to_string(), pb_string(r.read_bytes())); },
            (32, 0) => { fields.insert("riskLevelLimit".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (33, 2) => { fields.insert("priceCoefficientVariation".to_string(), pb_string(r.read_bytes())); },
            (34, 2) => index_origin.push(pb_string(r.read_bytes())),
            (35, 0) => { fields.insert("state".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (36, 0) => { fields.insert("isNew".to_string(), Value::Bool(r.read_varint() != 0)); },
            (37, 0) => { fields.insert("isHot".to_string(), Value::Bool(r.read_varint() != 0)); },
            (38, 0) => { fields.insert("isHidden".to_string(), Value::Bool(r.read_varint() != 0)); },
            (39, 2) => concept_plate.push(pb_string(r.read_bytes())),
            (40, 0) => { fields.insert("riskLimitType".to_string(), risk_limit_type(r.read_varint() as i32)); },
            (41, 2) => { fields.insert("triggerProtect".to_string(), pb_string(r.read_bytes())); },
            (42, 2) => {
                let mut packed = PbReader::new(r.read_bytes());
                while !packed.eof() { max_num_orders.push(Value::Int(packed.read_varint() as i32 as i64)); }
            },
            (42, 0) => max_num_orders.push(Value::Int(r.read_varint() as i32 as i64)),
            (43, 2) => depth_step_list.push(pb_string(r.read_bytes())),
            (44, 0) => { fields.insert("riskLongShortSwitch".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (45, 2) => { fields.insert("riskBaseVolLong".to_string(), pb_string(r.read_bytes())); },
            (46, 2) => { fields.insert("riskIncrVolLong".to_string(), pb_string(r.read_bytes())); },
            (47, 2) => { fields.insert("riskBaseVolShort".to_string(), pb_string(r.read_bytes())); },
            (48, 2) => { fields.insert("riskIncrVolShort".to_string(), pb_string(r.read_bytes())); },
            (49, 0) => { fields.insert("openingTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (50, 0) => { fields.insert("openingCountdownOption".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (51, 2) => {
                let mut packed = PbReader::new(r.read_bytes());
                while !packed.eof() { concept_plate_id.push(Value::Int(packed.read_varint() as i32 as i64)); }
            },
            (51, 0) => concept_plate_id.push(Value::Int(r.read_varint() as i32 as i64)),
            (52, 0) => { fields.insert("riskLimitMode".to_string(), risk_limit_mode(r.read_varint() as i32)); },
            (53, 2) => risk_limit_custom.push(read_risk_limit(r.read_bytes())),
            (54, 2) => { fields.insert("liquidationFeeRate".to_string(), pb_string(r.read_bytes())); },
            (55, 0) => { fields.insert("feeRateMode".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (56, 2) => leverage_fee_rates.push(read_contract_fee_rate(r.read_bytes())),
            (57, 2) => tiered_fee_rates.push(read_contract_fee_rate(r.read_bytes())),
            (58, 2) => { fields.insert("tieredDealAmount".to_string(), pb_string(r.read_bytes())); },
            (59, 0) => { fields.insert("tieredEffectiveDay".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (60, 0) => { fields.insert("tieredExcludeZeroFee".to_string(), Value::Bool(r.read_varint() != 0)); },
            (61, 0) => { fields.insert("tieredAppointContract".to_string(), Value::Bool(r.read_varint() != 0)); },
            (62, 0) => { fields.insert("tieredExcludeContractId".to_string(), Value::Bool(r.read_varint() != 0)); },
            (63, 2) => {
                let mut packed = PbReader::new(r.read_bytes());
                while !packed.eof() { tiered_contract_ids.push(Value::Int(packed.read_varint() as i32 as i64)); }
            },
            (63, 0) => tiered_contract_ids.push(Value::Int(r.read_varint() as i32 as i64)),
            (64, 2) => {
                let mut packed = PbReader::new(r.read_bytes());
                while !packed.eof() { tag_id_list.push(Value::from((packed.read_varint() as i64).to_string())); }
            },
            (64, 0) => tag_id_list.push(Value::from((r.read_varint() as i64).to_string())),
            (_, wire) => r.skip(wire),
        }
    }
    if !index_origin.is_empty() { fields.insert("indexOrigin".to_string(), Value::from(index_origin)); }
    if !concept_plate.is_empty() { fields.insert("conceptPlate".to_string(), Value::from(concept_plate)); }
    if !max_num_orders.is_empty() { fields.insert("maxNumOrders".to_string(), Value::from(max_num_orders)); }
    if !depth_step_list.is_empty() { fields.insert("depthStepList".to_string(), Value::from(depth_step_list)); }
    if !concept_plate_id.is_empty() { fields.insert("conceptPlateId".to_string(), Value::from(concept_plate_id)); }
    if !risk_limit_custom.is_empty() { fields.insert("riskLimitCustom".to_string(), Value::from(risk_limit_custom)); }
    if !leverage_fee_rates.is_empty() { fields.insert("leverageFeeRates".to_string(), Value::from(leverage_fee_rates)); }
    if !tiered_fee_rates.is_empty() { fields.insert("tieredFeeRates".to_string(), Value::from(tiered_fee_rates)); }
    if !tiered_contract_ids.is_empty() { fields.insert("tieredContractIds".to_string(), Value::from(tiered_contract_ids)); }
    if !tag_id_list.is_empty() { fields.insert("tagIdList".to_string(), Value::from(tag_id_list)); }
    Value::Map(fields)
}

fn read_contract_black_white(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("configType".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("listType".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_contract_extra(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("symbol".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("triggerProtect".to_string(), pb_string(r.read_bytes())); },
            (3, 0) => { fields.insert("appraisal".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (4, 0) => { fields.insert("showAppraisalCountdown".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (5, 0) => { fields.insert("appraisalEndTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (6, 0) => { fields.insert("automaticDelivery".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (7, 0) => { fields.insert("deliveryTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (8, 0) => { fields.insert("deliveryPriceTrend".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (9, 0) => { fields.insert("type".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (10, 0) => { fields.insert("stopOnlyFair".to_string(), Value::Bool(r.read_varint() != 0)); },
            (11, 0) => { fields.insert("preMarket".to_string(), Value::Bool(r.read_varint() != 0)); },
            (12, 0) => { fields.insert("typeLabel".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (13, 2) => { fields.insert("riskLimitRate".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_contract_fee_rate(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 0) => { fields.insert("minLeverage".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (2, 0) => { fields.insert("maxLeverage".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (3, 2) => { fields.insert("takerFeeRate".to_string(), pb_string(r.read_bytes())); },
            (4, 2) => { fields.insert("makerFeeRate".to_string(), pb_string(r.read_bytes())); },
            (5, 2) => { fields.insert("minTieredDealAmount".to_string(), pb_string(r.read_bytes())); },
            (6, 2) => { fields.insert("maxTieredDealAmount".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_contract_plan_order(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("id".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("symbol".to_string(), pb_string(r.read_bytes())); },
            (3, 0) => { fields.insert("leverage".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (4, 0) => { fields.insert("side".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (5, 2) => { fields.insert("triggerPrice".to_string(), pb_string(r.read_bytes())); },
            (6, 2) => { fields.insert("price".to_string(), pb_string(r.read_bytes())); },
            (7, 2) => { fields.insert("vol".to_string(), pb_string(r.read_bytes())); },
            (8, 0) => { fields.insert("openType".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (9, 0) => { fields.insert("triggerType".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (10, 0) => { fields.insert("state".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (11, 0) => { fields.insert("executeCycle".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (12, 0) => { fields.insert("trend".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (13, 0) => { fields.insert("orderType".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (14, 2) => { fields.insert("orderId".to_string(), pb_string(r.read_bytes())); },
            (15, 0) => { fields.insert("errorCode".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (16, 0) => { fields.insert("marketOrderLevel".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (17, 0) => { fields.insert("createTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (18, 0) => { fields.insert("updateTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (19, 0) => { fields.insert("positionMode".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (20, 0) => { fields.insert("lossTrend".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (21, 0) => { fields.insert("profitTrend".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (22, 2) => { fields.insert("stopLossPrice".to_string(), pb_string(r.read_bytes())); },
            (23, 2) => { fields.insert("takeProfitPrice".to_string(), pb_string(r.read_bytes())); },
            (24, 0) => { fields.insert("reduceOnly".to_string(), Value::Bool(r.read_varint() != 0)); },
            (25, 0) => { fields.insert("ensureStopLoss".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (26, 2) => { fields.insert("extraTakerFeeRate".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_contract_stop_order(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("symbol".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("orderId".to_string(), pb_string(r.read_bytes())); },
            (3, 0) => { fields.insert("lossTrend".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (4, 0) => { fields.insert("profitTrend".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (5, 2) => { fields.insert("stopLossPrice".to_string(), pb_string(r.read_bytes())); },
            (6, 2) => { fields.insert("takeProfitPrice".to_string(), pb_string(r.read_bytes())); },
            (7, 0) => { fields.insert("ensureStopLoss".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (8, 2) => { fields.insert("extraTakerFeeRate".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_contract_stop_plan_order(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 0) => { fields.insert("id".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (2, 2) => { fields.insert("orderId".to_string(), pb_string(r.read_bytes())); },
            (3, 2) => { fields.insert("symbol".to_string(), pb_string(r.read_bytes())); },
            (4, 2) => { fields.insert("positionId".to_string(), pb_string(r.read_bytes())); },
            (5, 0) => { fields.insert("lossTrend".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (6, 0) => { fields.insert("profitTrend".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (7, 2) => { fields.insert("stopLossPrice".to_string(), pb_string(r.read_bytes())); },
            (8, 2) => { fields.insert("takeProfitPrice".to_string(), pb_string(r.read_bytes())); },
            (9, 0) => { fields.insert("state".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (10, 0) => { fields.insert("triggerSide".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (11, 0) => { fields.insert("positionType".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (12, 2) => { fields.insert("vol".to_string(), pb_string(r.read_bytes())); },
            (13, 2) => { fields.insert("realityVol".to_string(), pb_string(r.read_bytes())); },
            (14, 2) => { fields.insert("placeOrderId".to_string(), pb_string(r.read_bytes())); },
            (15, 0) => { fields.insert("errorCode".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (16, 0) => { fields.insert("version".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (17, 0) => { fields.insert("isFinished".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (18, 2) => { fields.insert("profitLossVolType".to_string(), pb_string(r.read_bytes())); },
            (19, 2) => { fields.insert("takeProfitVol".to_string(), pb_string(r.read_bytes())); },
            (20, 2) => { fields.insert("stopLossVol".to_string(), pb_string(r.read_bytes())); },
            (21, 0) => { fields.insert("createTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (22, 0) => { fields.insert("updateTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (23, 0) => { fields.insert("volType".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (24, 0) => { fields.insert("takeProfitReverse".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (25, 0) => { fields.insert("stopLossReverse".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (26, 0) => { fields.insert("closeTryTimes".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (27, 0) => { fields.insert("reverseTryTimes".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (28, 0) => { fields.insert("reverseErrorCode".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (29, 0) => { fields.insert("stopLossType".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (30, 2) => { fields.insert("stopLossOrderPrice".to_string(), pb_string(r.read_bytes())); },
            (31, 0) => { fields.insert("ensureStopLoss".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (32, 2) => { fields.insert("extraTakerFeeRate".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_contract_track_order(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("id".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("symbol".to_string(), pb_string(r.read_bytes())); },
            (3, 0) => { fields.insert("leverage".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (4, 0) => { fields.insert("side".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (5, 2) => { fields.insert("vol".to_string(), pb_string(r.read_bytes())); },
            (6, 0) => { fields.insert("openType".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (7, 0) => { fields.insert("trend".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (8, 2) => { fields.insert("activePrice".to_string(), pb_string(r.read_bytes())); },
            (9, 2) => { fields.insert("markPrice".to_string(), pb_string(r.read_bytes())); },
            (10, 0) => { fields.insert("backType".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (11, 2) => { fields.insert("backValue".to_string(), pb_string(r.read_bytes())); },
            (12, 2) => { fields.insert("triggerPrice".to_string(), pb_string(r.read_bytes())); },
            (13, 0) => { fields.insert("triggerType".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (14, 0) => { fields.insert("orderId".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (15, 0) => { fields.insert("errorCode".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (16, 0) => { fields.insert("state".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (17, 0) => { fields.insert("createTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (18, 0) => { fields.insert("updateTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (19, 0) => { fields.insert("positionMode".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (20, 0) => { fields.insert("reduceOnly".to_string(), Value::Bool(r.read_varint() != 0)); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_contract_user_risk_limit(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 0) => { fields.insert("level".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (2, 2) => { fields.insert("maxVol".to_string(), pb_string(r.read_bytes())); },
            (3, 2) => { fields.insert("mmr".to_string(), pb_string(r.read_bytes())); },
            (4, 2) => { fields.insert("imr".to_string(), pb_string(r.read_bytes())); },
            (5, 0) => { fields.insert("maxLeverage".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (6, 2) => { fields.insert("symbol".to_string(), pb_string(r.read_bytes())); },
            (7, 0) => { fields.insert("positionType".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (8, 0) => { fields.insert("riskSource".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (9, 0) => { fields.insert("leverage".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (10, 0) => { fields.insert("openType".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (11, 0) => { fields.insert("limitBySys".to_string(), Value::Bool(r.read_varint() != 0)); },
            (12, 2) => { fields.insert("maxVolView".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

pub(super) fn decode_contract(bytes: &[u8]) -> crate::value::Dict {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut body = None;
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("symbol".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("channel".to_string(), pb_string(r.read_bytes())); },
            (3, 0) => { fields.insert("ts".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (1001, 2) => body = Some(("orderChange", read_order_change(r.read_bytes()))),
            (1002, 2) => body = Some(("assetChange", read_asset_change(r.read_bytes()))),
            (1003, 2) => body = Some(("bonusNotify", read_bonus_notify(r.read_bytes()))),
            (1004, 2) => body = Some(("leverageMode", read_leverage_mode(r.read_bytes()))),
            (1005, 2) => body = Some(("notifyGeneric", read_notify_generic(r.read_bytes()))),
            (1006, 2) => body = Some(("liquidateRiskChange", read_liquidate_risk_change(r.read_bytes()))),
            (1007, 2) => body = Some(("marketOrderDeal", read_market_order_deal(r.read_bytes()))),
            (1008, 2) => body = Some(("orderDealDetail", read_order_deal_detail(r.read_bytes()))),
            (1009, 2) => body = Some(("contractPlanOrder", read_contract_plan_order(r.read_bytes()))),
            (1010, 2) => body = Some(("positionModeResult", read_position_mode_result(r.read_bytes()))),
            (1011, 2) => body = Some(("positionChange", read_position_change(r.read_bytes()))),
            (1012, 2) => body = Some(("positionReverseChange", read_position_reverse_change(r.read_bytes()))),
            (1013, 2) => body = Some(("userPreference", read_user_preference(r.read_bytes()))),
            (1014, 2) => body = Some(("contractStopOrder", read_contract_stop_order(r.read_bytes()))),
            (1015, 2) => body = Some(("contractUserRiskLimit", read_contract_user_risk_limit(r.read_bytes()))),
            (1016, 2) => body = Some(("contractStopPlanOrder", read_contract_stop_plan_order(r.read_bytes()))),
            (1017, 2) => body = Some(("contractTrackOrder", read_contract_track_order(r.read_bytes()))),
            (1018, 2) => body = Some(("orderChase", read_order_chase(r.read_bytes()))),
            (1019, 2) => body = Some(("eventContractPositionChange", read_event_contract_position_change(r.read_bytes()))),
            (1020, 2) => body = Some(("gridAssetTransferResult", read_grid_asset_transfer_result(r.read_bytes()))),
            (1021, 2) => body = Some(("gridContractRobot", read_grid_contract_robot(r.read_bytes()))),
            (1022, 2) => body = Some(("ucenterFaceAuthNotify", read_ucenter_face_auth_notify(r.read_bytes()))),
            (1023, 2) => body = Some(("openMultiAssetsResult", read_open_multi_assets_result(r.read_bytes()))),
            (1024, 2) => body = Some(("contractBlackWhite", read_contract_black_white(r.read_bytes()))),
            (1025, 2) => body = Some(("userTradeDeposit", read_user_trade_deposit(r.read_bytes()))),
            (1026, 2) => body = Some(("mdayPush", read_mday_push(r.read_bytes()))),
            (1027, 2) => body = Some(("chaseLimitOrderNotify", read_chase_limit_order_notify(r.read_bytes()))),
            (1028, 2) => body = Some(("spotEarnAssetAddMargin", read_spot_earn_asset_add_margin(r.read_bytes()))),
            (1029, 2) => body = Some(("spotEarnAssetCreateOrder", read_spot_earn_asset_create_order(r.read_bytes()))),
            (1030, 2) => body = Some(("coupon", read_coupon(r.read_bytes()))),
            (1031, 2) => body = Some(("eighthAnniversaryPush", read_eighth_anniversary_push(r.read_bytes()))),
            (2001, 2) => body = Some(("indexPrice", read_index_price(r.read_bytes()))),
            (2002, 2) => body = Some(("commonConfig", read_common_config(r.read_bytes()))),
            (2003, 2) => body = Some(("contractExtra", read_contract_extra(r.read_bytes()))),
            (2004, 2) => body = Some(("contract", read_contract(r.read_bytes()))),
            (2005, 2) => body = Some(("deal", read_deal(r.read_bytes()))),
            (2006, 2) => body = Some(("deals", read_deals(r.read_bytes()))),
            (2007, 2) => body = Some(("eventContract", read_event_contract(r.read_bytes()))),
            (2008, 2) => body = Some(("gridContract", read_grid_contract(r.read_bytes()))),
            (2009, 2) => body = Some(("gridContractInvestMultiplier", read_grid_contract_invest_multiplier(r.read_bytes()))),
            (2010, 2) => body = Some(("usStocksContractTradeTimeChange", read_us_stocks_contract_trade_time_change(r.read_bytes()))),
            (2100, 2) => body = Some(("marketOrderSetting", read_market_order_setting(r.read_bytes()))),
            (2101, 2) => body = Some(("wsKline", read_ws_kline(r.read_bytes()))),
            (2102, 2) => body = Some(("fundingRate", read_funding_rate(r.read_bytes()))),
            (2013, 2) => body = Some(("fairPrice", read_fair_price(r.read_bytes()))),
            (2014, 2) => body = Some(("depthStepInfo", read_depth_step_info(r.read_bytes()))),
            (2015, 2) => body = Some(("depthInfo", read_depth_info(r.read_bytes()))),
            (2016, 2) => body = Some(("depthMerge", read_depth_merge(r.read_bytes()))),
            (2017, 2) => body = Some(("tickerDetail", read_ticker_detail(r.read_bytes()))),
            (2018, 2) => body = Some(("tickerList", read_ticker_list(r.read_bytes()))),
            (2019, 2) => body = Some(("tickList", read_tick_list(r.read_bytes()))),
            (2020, 2) => body = Some(("tickIncrementList", read_tick_increment_list(r.read_bytes()))),
            (2021, 2) => body = Some(("allTickOrderBook", read_all_tick_order_book(r.read_bytes()))),
            (2022, 2) => body = Some(("polygonLULD", read_polygon_luld(r.read_bytes()))),
            (2023, 2) => body = Some(("polygonQuotes", read_polygon_quotes(r.read_bytes()))),
            (_, wire) => r.skip(wire),
        }
    }
    if let Some((key, value)) = body { fields.insert(key.to_string(), value); }
    std::sync::Arc::new(fields)
}

fn read_coupon(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("couponId".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("couponInnerName".to_string(), pb_string(r.read_bytes())); },
            (3, 2) => { fields.insert("bizType".to_string(), pb_string(r.read_bytes())); },
            (4, 2) => { fields.insert("couponType".to_string(), pb_string(r.read_bytes())); },
            (5, 2) => { fields.insert("state".to_string(), pb_string(r.read_bytes())); },
            (6, 2) => { fields.insert("awardType".to_string(), pb_string(r.read_bytes())); },
            (7, 2) => { fields.insert("couponAmount".to_string(), pb_string(r.read_bytes())); },
            (8, 2) => { fields.insert("settleAmount".to_string(), pb_string(r.read_bytes())); },
            (9, 2) => { fields.insert("currency".to_string(), pb_string(r.read_bytes())); },
            (10, 0) => { fields.insert("grantTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (11, 0) => { fields.insert("beginTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (12, 0) => { fields.insert("settleTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (13, 0) => { fields.insert("expireTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (14, 0) => { fields.insert("kycLevel".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (15, 2) => { fields.insert("orderId".to_string(), pb_string(r.read_bytes())); },
            (16, 2) => { fields.insert("positionId".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_cycle_config(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 0) => { fields.insert("val".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (2, 2) => { fields.insert("upPayRate".to_string(), pb_string(r.read_bytes())); },
            (3, 2) => { fields.insert("downPayRate".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_cycle_config_list(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut cycle_configs = Vec::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => cycle_configs.push(read_cycle_config(r.read_bytes())),
            (_, wire) => r.skip(wire),
        }
    }
    if !cycle_configs.is_empty() { fields.insert("cycleConfigs".to_string(), Value::from(cycle_configs)); }
    Value::Map(fields)
}

fn read_deal(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("p".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("v".to_string(), pb_string(r.read_bytes())); },
            (3, 0) => { fields.insert("t".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (4, 0) => { fields.insert("o".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (5, 0) => { fields.insert("m".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (6, 0) => { fields.insert("ts".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (7, 0) => { fields.insert("i".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (8, 0) => { fields.insert("cts".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_deals(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut deals = Vec::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => deals.push(read_deal(r.read_bytes())),
            (_, wire) => r.skip(wire),
        }
    }
    if !deals.is_empty() { fields.insert("deals".to_string(), Value::from(deals)); }
    Value::Map(fields)
}

fn read_depth_info(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut asks = Vec::new();
    let mut bids = Vec::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => asks.push(read_depth_item(r.read_bytes())),
            (2, 2) => bids.push(read_depth_item(r.read_bytes())),
            (3, 0) => { fields.insert("version".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (4, 0) => { fields.insert("cts".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (_, wire) => r.skip(wire),
        }
    }
    if !asks.is_empty() { fields.insert("asks".to_string(), Value::from(asks)); }
    if !bids.is_empty() { fields.insert("bids".to_string(), Value::from(bids)); }
    Value::Map(fields)
}

fn read_depth_item(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("price".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("vol".to_string(), pb_string(r.read_bytes())); },
            (3, 0) => { fields.insert("count".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_depth_merge(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut asks = Vec::new();
    let mut bids = Vec::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => asks.push(read_depth_item(r.read_bytes())),
            (2, 2) => bids.push(read_depth_item(r.read_bytes())),
            (3, 0) => { fields.insert("beginVersion".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (4, 0) => { fields.insert("endVersion".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (5, 0) => { fields.insert("timestamp".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (6, 0) => { fields.insert("cts".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (_, wire) => r.skip(wire),
        }
    }
    if !asks.is_empty() { fields.insert("asks".to_string(), Value::from(asks)); }
    if !bids.is_empty() { fields.insert("bids".to_string(), Value::from(bids)); }
    Value::Map(fields)
}

fn read_depth_step_info(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut asks = Vec::new();
    let mut bids = Vec::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => asks.push(read_depth_item(r.read_bytes())),
            (2, 2) => bids.push(read_depth_item(r.read_bytes())),
            (3, 0) => { fields.insert("version".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (6, 2) => { fields.insert("bidMarketLevelPrice".to_string(), pb_string(r.read_bytes())); },
            (7, 2) => { fields.insert("askMarketLevelPrice".to_string(), pb_string(r.read_bytes())); },
            (8, 0) => { fields.insert("ct".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (_, wire) => r.skip(wire),
        }
    }
    if !asks.is_empty() { fields.insert("asks".to_string(), Value::from(asks)); }
    if !bids.is_empty() { fields.insert("bids".to_string(), Value::from(bids)); }
    Value::Map(fields)
}

fn read_eighth_anniversary_push(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut task_list = Vec::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 0) => { fields.insert("contractUid".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (2, 2) => task_list.push(read_eighth_anniversary_task(r.read_bytes())),
            (_, wire) => r.skip(wire),
        }
    }
    if !task_list.is_empty() { fields.insert("taskList".to_string(), Value::from(task_list)); }
    Value::Map(fields)
}

fn read_eighth_anniversary_task(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut profits = Vec::new();
    let mut rules = Vec::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 0) => { fields.insert("taskId".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (2, 0) => { fields.insert("parTaskId".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (3, 2) => { fields.insert("name".to_string(), pb_string(r.read_bytes())); },
            (4, 0) => { fields.insert("taskState".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (5, 2) => profits.push(read_eighth_anniversary_profit(r.read_bytes())),
            (6, 2) => rules.push(read_eighth_anniversary_rule(r.read_bytes())),
            (7, 0) => { fields.insert("startTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (8, 0) => { fields.insert("endTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (_, wire) => r.skip(wire),
        }
    }
    if !profits.is_empty() { fields.insert("profits".to_string(), Value::from(profits)); }
    if !rules.is_empty() { fields.insert("rules".to_string(), Value::from(rules)); }
    Value::Map(fields)
}

fn read_eighth_anniversary_profit(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("singleProfit".to_string(), read_eighth_anniversary_profit_config(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_eighth_anniversary_rule(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut currency_names = Vec::new();
    let mut currency_ids = Vec::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("target".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("ruleCurrentProgress".to_string(), pb_string(r.read_bytes())); },
            (3, 2) => { fields.insert("calculationMethod".to_string(), pb_string(r.read_bytes())); },
            (4, 2) => currency_names.push(pb_string(r.read_bytes())),
            (5, 2) => currency_ids.push(pb_string(r.read_bytes())),
            (_, wire) => r.skip(wire),
        }
    }
    if !currency_names.is_empty() { fields.insert("currencyNames".to_string(), Value::from(currency_names)); }
    if !currency_ids.is_empty() { fields.insert("currencyIds".to_string(), Value::from(currency_ids)); }
    Value::Map(fields)
}

fn read_eighth_anniversary_profit_config(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut detail = Vec::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => detail.push(read_eighth_anniversary_profit_config_detail(r.read_bytes())),
            (_, wire) => r.skip(wire),
        }
    }
    if !detail.is_empty() { fields.insert("detail".to_string(), Value::from(detail)); }
    Value::Map(fields)
}

fn read_eighth_anniversary_profit_config_detail(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("num".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_event_contract(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut cycle_config_map = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 0) => { fields.insert("contractId".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (2, 2) => { fields.insert("symbol".to_string(), pb_string(r.read_bytes())); },
            (3, 2) => { fields.insert("baseCoin".to_string(), pb_string(r.read_bytes())); },
            (4, 2) => { fields.insert("quoteCoin".to_string(), pb_string(r.read_bytes())); },
            (5, 2) => { fields.insert("baseCoinName".to_string(), pb_string(r.read_bytes())); },
            (6, 2) => { fields.insert("quoteCoinName".to_string(), pb_string(r.read_bytes())); },
            (7, 2) => { fields.insert("settleCoin".to_string(), pb_string(r.read_bytes())); },
            (8, 2) => { fields.insert("baseCoinIconUrl".to_string(), pb_string(r.read_bytes())); },
            (9, 2) => { fields.insert("investMinAmount".to_string(), pb_string(r.read_bytes())); },
            (10, 2) => { fields.insert("investMaxAmount".to_string(), pb_string(r.read_bytes())); },
            (11, 0) => { fields.insert("sort".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (12, 2) => {
                let mut entry = PbReader::new(r.read_bytes());
                let mut key = String::new();
                let mut value = Value::Map(HashMap::new());
                while !entry.eof() {
                    match entry.read_tag() {
                        (1, 2) => key = String::from_utf8_lossy(entry.read_bytes()).into_owned(),
                        (2, 2) => value = read_cycle_config_list(entry.read_bytes()),
                        (_, wire) => entry.skip(wire),
                    }
                }
                cycle_config_map.insert(key, value);
            },
            (13, 2) => { fields.insert("state".to_string(), pb_string(r.read_bytes())); },
            (14, 0) => { fields.insert("amountScale".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (15, 0) => { fields.insert("payRateScale".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (16, 0) => { fields.insert("indexPriceScale".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (17, 0) => { fields.insert("availableScale".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (18, 0) => { fields.insert("type".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (_, wire) => r.skip(wire),
        }
    }
    if !cycle_config_map.is_empty() { fields.insert("cycleConfigMap".to_string(), Value::Map(cycle_config_map)); }
    Value::Map(fields)
}

fn read_event_contract_position_change(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 0) => { fields.insert("positionId".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (2, 2) => { fields.insert("symbol".to_string(), pb_string(r.read_bytes())); },
            (3, 2) => { fields.insert("side".to_string(), pb_string(r.read_bytes())); },
            (4, 2) => { fields.insert("payRate".to_string(), pb_string(r.read_bytes())); },
            (5, 2) => { fields.insert("amount".to_string(), pb_string(r.read_bytes())); },
            (6, 2) => { fields.insert("openPrice".to_string(), pb_string(r.read_bytes())); },
            (7, 2) => { fields.insert("closePrice".to_string(), pb_string(r.read_bytes())); },
            (8, 2) => { fields.insert("rewardAmount".to_string(), pb_string(r.read_bytes())); },
            (9, 2) => { fields.insert("rewardAmountUsdt".to_string(), pb_string(r.read_bytes())); },
            (10, 2) => { fields.insert("state".to_string(), pb_string(r.read_bytes())); },
            (11, 2) => { fields.insert("closeResult".to_string(), pb_string(r.read_bytes())); },
            (12, 0) => { fields.insert("createTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (13, 0) => { fields.insert("closeTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (14, 2) => { fields.insert("pnlAmount".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_external_depth(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("price".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("vol".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_fair_price(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("symbol".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("price".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_funding_rate(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("symbol".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("rate".to_string(), pb_string(r.read_bytes())); },
            (3, 0) => { fields.insert("nextSettleTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (4, 0) => { fields.insert("fundingType".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_grid_contract_risk_info(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("longRiskInfo".to_string(), read_risk_limit(r.read_bytes())); },
            (2, 2) => { fields.insert("shortRiskInfo".to_string(), read_risk_limit(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_grid_asset_transfer_result(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 0) => { fields.insert("robotId".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (2, 0) => { fields.insert("status".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (3, 0) => { fields.insert("type".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (4, 2) => { fields.insert("amount".to_string(), pb_string(r.read_bytes())); },
            (5, 2) => { fields.insert("currency".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_grid_contract(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut leverage_fee_rates = Vec::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("symbol".to_string(), pb_string(r.read_bytes())); },
            (2, 0) => { fields.insert("maxLeverage".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (3, 0) => { fields.insert("gridQuantityLimit".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (4, 2) => { fields.insert("priceBottomPercentage".to_string(), pb_string(r.read_bytes())); },
            (5, 2) => { fields.insert("priceTopPercentage".to_string(), pb_string(r.read_bytes())); },
            (6, 2) => { fields.insert("minProfitSpread".to_string(), pb_string(r.read_bytes())); },
            (7, 0) => { fields.insert("amountScale".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (8, 2) => { fields.insert("baseCoin".to_string(), pb_string(r.read_bytes())); },
            (9, 2) => { fields.insert("baseCoinName".to_string(), pb_string(r.read_bytes())); },
            (10, 2) => { fields.insert("baseCoinIconUrl".to_string(), pb_string(r.read_bytes())); },
            (11, 2) => { fields.insert("quoteCoin".to_string(), pb_string(r.read_bytes())); },
            (12, 2) => { fields.insert("quoteCoinName".to_string(), pb_string(r.read_bytes())); },
            (13, 2) => { fields.insert("settleCoin".to_string(), pb_string(r.read_bytes())); },
            (14, 0) => { fields.insert("state".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (15, 0) => { fields.insert("isReverse".to_string(), Value::Bool(r.read_varint() != 0)); },
            (16, 2) => { fields.insert("contractSize".to_string(), pb_string(r.read_bytes())); },
            (17, 2) => { fields.insert("takerFeeRate".to_string(), pb_string(r.read_bytes())); },
            (18, 2) => { fields.insert("maintenanceMarginRate".to_string(), pb_string(r.read_bytes())); },
            (19, 0) => { fields.insert("priceScale".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (20, 2) => { fields.insert("minVol".to_string(), pb_string(r.read_bytes())); },
            (21, 2) => { fields.insert("volUnit".to_string(), pb_string(r.read_bytes())); },
            (22, 2) => { fields.insert("priceUnit".to_string(), pb_string(r.read_bytes())); },
            (23, 2) => { fields.insert("riskInfo".to_string(), read_grid_contract_risk_info(r.read_bytes())); },
            (24, 0) => { fields.insert("isDelete".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (25, 2) => { fields.insert("liquidationFeeRate".to_string(), pb_string(r.read_bytes())); },
            (26, 0) => { fields.insert("feeRateMode".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (27, 2) => leverage_fee_rates.push(read_contract_fee_rate(r.read_bytes())),
            (28, 0) => { fields.insert("contractId".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (_, wire) => r.skip(wire),
        }
    }
    if !leverage_fee_rates.is_empty() { fields.insert("leverageFeeRates".to_string(), Value::from(leverage_fee_rates)); }
    Value::Map(fields)
}

fn read_grid_contract_robot(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 0) => { fields.insert("robotId".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (2, 2) => { fields.insert("symbol".to_string(), pb_string(r.read_bytes())); },
            (3, 0) => { fields.insert("side".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (4, 2) => { fields.insert("priceRangeMin".to_string(), pb_string(r.read_bytes())); },
            (5, 2) => { fields.insert("priceRangeMax".to_string(), pb_string(r.read_bytes())); },
            (6, 0) => { fields.insert("gridQuantity".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (7, 0) => { fields.insert("leverage".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (8, 2) => { fields.insert("initialInvestment".to_string(), pb_string(r.read_bytes())); },
            (9, 2) => { fields.insert("stopTopPrice".to_string(), pb_string(r.read_bytes())); },
            (10, 2) => { fields.insert("stopBottomPrice".to_string(), pb_string(r.read_bytes())); },
            (11, 0) => { fields.insert("state".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (12, 0) => { fields.insert("startTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (13, 0) => { fields.insert("createTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (14, 0) => { fields.insert("stopTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (15, 0) => { fields.insert("matchedTrades".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (16, 2) => { fields.insert("totalInvestment".to_string(), pb_string(r.read_bytes())); },
            (17, 2) => { fields.insert("totalProfit".to_string(), pb_string(r.read_bytes())); },
            (18, 0) => { fields.insert("gridMode".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (19, 0) => { fields.insert("stopCase".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (20, 2) => { fields.insert("startPrice".to_string(), pb_string(r.read_bytes())); },
            (21, 2) => { fields.insert("matchedProfit".to_string(), pb_string(r.read_bytes())); },
            (22, 2) => { fields.insert("unmatchedPnL".to_string(), pb_string(r.read_bytes())); },
            (23, 2) => { fields.insert("totalWithdraw".to_string(), pb_string(r.read_bytes())); },
            (24, 2) => { fields.insert("totalFee".to_string(), pb_string(r.read_bytes())); },
            (25, 2) => { fields.insert("totalFundingFee".to_string(), pb_string(r.read_bytes())); },
            (26, 2) => { fields.insert("equity".to_string(), pb_string(r.read_bytes())); },
            (27, 2) => { fields.insert("availableBalance".to_string(), pb_string(r.read_bytes())); },
            (28, 2) => { fields.insert("cashBalance".to_string(), pb_string(r.read_bytes())); },
            (29, 2) => { fields.insert("takeProfitAmount".to_string(), pb_string(r.read_bytes())); },
            (30, 2) => { fields.insert("stopLossAmount".to_string(), pb_string(r.read_bytes())); },
            (31, 2) => { fields.insert("robotTpStopType".to_string(), pb_string(r.read_bytes())); },
            (32, 2) => { fields.insert("robotSlStopType".to_string(), pb_string(r.read_bytes())); },
            (33, 0) => { fields.insert("insufficientBalance".to_string(), Value::Bool(r.read_varint() != 0)); },
            (34, 0) => { fields.insert("isAiCreate".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (35, 0) => { fields.insert("activityId".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (36, 0) => { fields.insert("combineStopParam".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (37, 0) => { fields.insert("pauseType".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (38, 0) => { fields.insert("resumeTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_grid_contract_invest_multiplier(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("investMultiplier".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_index_price(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("symbol".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("price".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_leverage_mode(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 0) => { fields.insert("lm".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_liquidate(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 0) => { fields.insert("notifyType".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (2, 0) => { fields.insert("openType".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (3, 2) => { fields.insert("dn".to_string(), pb_string(r.read_bytes())); },
            (4, 2) => { fields.insert("dne".to_string(), pb_string(r.read_bytes())); },
            (5, 0) => { fields.insert("multiAssets".to_string(), Value::Bool(r.read_varint() != 0)); },
            (6, 2) => { fields.insert("marginRate".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_liquidate_risk_change(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("symbol".to_string(), pb_string(r.read_bytes())); },
            (2, 0) => { fields.insert("positionId".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (3, 2) => { fields.insert("liquidatePrice".to_string(), pb_string(r.read_bytes())); },
            (4, 2) => { fields.insert("marginRatio".to_string(), pb_string(r.read_bytes())); },
            (5, 0) => { fields.insert("adlLevel".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_market_order_deal(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 0) => { fields.insert("id".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (2, 2) => { fields.insert("s".to_string(), pb_string(r.read_bytes())); },
            (3, 0) => { fields.insert("uid".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (4, 0) => { fields.insert("oid".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (5, 0) => { fields.insert("pid".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (6, 0) => { fields.insert("ouid".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (7, 0) => { fields.insert("ooid".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (8, 0) => { fields.insert("os".to_string(), order_side(r.read_varint() as i32)); },
            (9, 2) => { fields.insert("p".to_string(), pb_string(r.read_bytes())); },
            (10, 2) => { fields.insert("v".to_string(), pb_string(r.read_bytes())); },
            (11, 2) => { fields.insert("fc".to_string(), pb_string(r.read_bytes())); },
            (12, 2) => { fields.insert("f".to_string(), pb_string(r.read_bytes())); },
            (13, 2) => { fields.insert("pf".to_string(), pb_string(r.read_bytes())); },
            (14, 0) => { fields.insert("it".to_string(), Value::Bool(r.read_varint() != 0)); },
            (15, 0) => { fields.insert("m".to_string(), Value::Bool(r.read_varint() != 0)); },
            (16, 0) => { fields.insert("t".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (17, 0) => { fields.insert("pm".to_string(), position_mode(r.read_varint() as i32)); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_market_order_setting(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("symbol".to_string(), pb_string(r.read_bytes())); },
            (2, 0) => { fields.insert("level".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (3, 0) => { fields.insert("maxLevel".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (4, 2) => { fields.insert("priceLimitRate1".to_string(), pb_string(r.read_bytes())); },
            (5, 2) => { fields.insert("priceLimitRate2".to_string(), pb_string(r.read_bytes())); },
            (6, 0) => { fields.insert("threshold".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_mday_push(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut reward_list = Vec::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("activityType".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("activityId".to_string(), pb_string(r.read_bytes())); },
            (3, 2) => { fields.insert("eventType".to_string(), pb_string(r.read_bytes())); },
            (4, 2) => { fields.insert("futureTradeAmount".to_string(), pb_string(r.read_bytes())); },
            (5, 0) => { fields.insert("nextLevelDrawCount".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (6, 2) => { fields.insert("nextLevelTotalAmount".to_string(), pb_string(r.read_bytes())); },
            (7, 0) => { fields.insert("maxDrawCount".to_string(), Value::Bool(r.read_varint() != 0)); },
            (8, 2) => reward_list.push(read_mday_reward(r.read_bytes())),
            (_, wire) => r.skip(wire),
        }
    }
    if !reward_list.is_empty() { fields.insert("rewardList".to_string(), Value::from(reward_list)); }
    Value::Map(fields)
}

fn read_mday_reward(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("rewardQuantity".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("rewardCurrency".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_notify_generic(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 0) => { fields.insert("type".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (2, 2) => { fields.insert("param".to_string(), read_liquidate(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_open_multi_assets_result(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 0) => { fields.insert("openMultiAssets".to_string(), Value::Bool(r.read_varint() != 0)); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_order_change(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("orderId".to_string(), pb_string(r.read_bytes())); },
            (2, 0) => { fields.insert("positionId".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (3, 0) => { fields.insert("openType".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (4, 0) => { fields.insert("side".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (5, 2) => { fields.insert("price".to_string(), pb_string(r.read_bytes())); },
            (6, 2) => { fields.insert("vol".to_string(), pb_string(r.read_bytes())); },
            (7, 2) => { fields.insert("remainVol".to_string(), pb_string(r.read_bytes())); },
            (8, 2) => { fields.insert("dealAvgPrice".to_string(), pb_string(r.read_bytes())); },
            (9, 2) => { fields.insert("dealVol".to_string(), pb_string(r.read_bytes())); },
            (10, 0) => { fields.insert("state".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (11, 0) => { fields.insert("version".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (12, 0) => { fields.insert("category".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (13, 0) => { fields.insert("orderType".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (14, 2) => { fields.insert("symbol".to_string(), pb_string(r.read_bytes())); },
            (15, 2) => { fields.insert("orderMargin".to_string(), pb_string(r.read_bytes())); },
            (16, 2) => { fields.insert("takerFee".to_string(), pb_string(r.read_bytes())); },
            (17, 2) => { fields.insert("makerFee".to_string(), pb_string(r.read_bytes())); },
            (18, 2) => { fields.insert("profit".to_string(), pb_string(r.read_bytes())); },
            (19, 2) => { fields.insert("feeCurrency".to_string(), pb_string(r.read_bytes())); },
            (20, 2) => { fields.insert("usedMargin".to_string(), pb_string(r.read_bytes())); },
            (21, 0) => { fields.insert("leverage".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (22, 0) => { fields.insert("errorCode".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (23, 2) => { fields.insert("externalOid".to_string(), pb_string(r.read_bytes())); },
            (24, 0) => { fields.insert("marketOrderLevel".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (25, 0) => { fields.insert("positionMode".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (26, 0) => { fields.insert("reduceOnly".to_string(), Value::Bool(r.read_varint() != 0)); },
            (27, 0) => { fields.insert("createTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (28, 0) => { fields.insert("updateTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (29, 0) => { fields.insert("bboTypeNum".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (30, 2) => { fields.insert("makerFeeRate".to_string(), pb_string(r.read_bytes())); },
            (31, 2) => { fields.insert("takerFeeRate".to_string(), pb_string(r.read_bytes())); },
            (32, 0) => { fields.insert("bizSource".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (33, 2) => { fields.insert("sideType".to_string(), pb_string(r.read_bytes())); },
            (34, 2) => { fields.insert("positionType".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_order_chase(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 0) => { fields.insert("ec".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (2, 2) => { fields.insert("s".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_order_deal_detail(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("id".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("symbol".to_string(), pb_string(r.read_bytes())); },
            (3, 0) => { fields.insert("side".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (4, 2) => { fields.insert("vol".to_string(), pb_string(r.read_bytes())); },
            (5, 2) => { fields.insert("price".to_string(), pb_string(r.read_bytes())); },
            (6, 2) => { fields.insert("feeCurrency".to_string(), pb_string(r.read_bytes())); },
            (7, 2) => { fields.insert("fee".to_string(), pb_string(r.read_bytes())); },
            (8, 0) => { fields.insert("timestamp".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (9, 2) => { fields.insert("profit".to_string(), pb_string(r.read_bytes())); },
            (10, 0) => { fields.insert("taker".to_string(), Value::Bool(r.read_varint() != 0)); },
            (11, 0) => { fields.insert("category".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (12, 2) => { fields.insert("orderId".to_string(), pb_string(r.read_bytes())); },
            (13, 0) => { fields.insert("isSelf".to_string(), Value::Bool(r.read_varint() != 0)); },
            (14, 2) => { fields.insert("externalOid".to_string(), pb_string(r.read_bytes())); },
            (15, 0) => { fields.insert("positionMode".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (16, 0) => { fields.insert("reduceOnly".to_string(), Value::Bool(r.read_varint() != 0)); },
            (17, 0) => { fields.insert("opponentUid".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_polygon_luld(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut i = Vec::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("sym".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("h".to_string(), pb_string(r.read_bytes())); },
            (3, 2) => { fields.insert("l".to_string(), pb_string(r.read_bytes())); },
            (4, 2) => {
                let mut packed = PbReader::new(r.read_bytes());
                while !packed.eof() { i.push(Value::Int(packed.read_varint() as i32 as i64)); }
            },
            (4, 0) => i.push(Value::Int(r.read_varint() as i32 as i64)),
            (5, 0) => { fields.insert("t".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (6, 0) => { fields.insert("q".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (7, 0) => { fields.insert("z".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (_, wire) => r.skip(wire),
        }
    }
    if !i.is_empty() { fields.insert("i".to_string(), Value::from(i)); }
    Value::Map(fields)
}

fn read_polygon_quotes(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut i = Vec::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("sym".to_string(), pb_string(r.read_bytes())); },
            (2, 0) => { fields.insert("bx".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (3, 2) => { fields.insert("bp".to_string(), pb_string(r.read_bytes())); },
            (4, 0) => { fields.insert("bs".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (5, 0) => { fields.insert("ax".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (6, 2) => { fields.insert("ap".to_string(), pb_string(r.read_bytes())); },
            (7, 0) => { fields.insert("as".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (8, 0) => { fields.insert("c".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (9, 2) => {
                let mut packed = PbReader::new(r.read_bytes());
                while !packed.eof() { i.push(Value::Int(packed.read_varint() as i32 as i64)); }
            },
            (9, 0) => i.push(Value::Int(r.read_varint() as i32 as i64)),
            (10, 0) => { fields.insert("t".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (11, 0) => { fields.insert("q".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (12, 0) => { fields.insert("z".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (_, wire) => r.skip(wire),
        }
    }
    if !i.is_empty() { fields.insert("i".to_string(), Value::from(i)); }
    Value::Map(fields)
}

fn read_position_change(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut deduct_fee_list = Vec::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 0) => { fields.insert("positionId".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (2, 2) => { fields.insert("symbol".to_string(), pb_string(r.read_bytes())); },
            (3, 0) => { fields.insert("state".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (4, 2) => { fields.insert("holdVol".to_string(), pb_string(r.read_bytes())); },
            (5, 2) => { fields.insert("frozenVol".to_string(), pb_string(r.read_bytes())); },
            (6, 2) => { fields.insert("closeVol".to_string(), pb_string(r.read_bytes())); },
            (7, 2) => { fields.insert("holdAvgPrice".to_string(), pb_string(r.read_bytes())); },
            (8, 2) => { fields.insert("holdAvgPriceFullyScale".to_string(), pb_string(r.read_bytes())); },
            (9, 2) => { fields.insert("openAvgPrice".to_string(), pb_string(r.read_bytes())); },
            (10, 2) => { fields.insert("openAvgPriceFullyScale".to_string(), pb_string(r.read_bytes())); },
            (11, 2) => { fields.insert("closeAvgPrice".to_string(), pb_string(r.read_bytes())); },
            (12, 2) => { fields.insert("liquidatePrice".to_string(), pb_string(r.read_bytes())); },
            (13, 2) => { fields.insert("oim".to_string(), pb_string(r.read_bytes())); },
            (14, 2) => { fields.insert("im".to_string(), pb_string(r.read_bytes())); },
            (15, 2) => { fields.insert("mm".to_string(), pb_string(r.read_bytes())); },
            (16, 2) => { fields.insert("holdFee".to_string(), pb_string(r.read_bytes())); },
            (17, 2) => { fields.insert("realised".to_string(), pb_string(r.read_bytes())); },
            (18, 0) => { fields.insert("adlLevel".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (19, 0) => { fields.insert("positionType".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (20, 0) => { fields.insert("openType".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (21, 0) => { fields.insert("leverage".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (22, 0) => { fields.insert("autoAddIm".to_string(), Value::Bool(r.read_varint() != 0)); },
            (23, 2) => { fields.insert("pnl".to_string(), pb_string(r.read_bytes())); },
            (24, 2) => { fields.insert("marginRatio".to_string(), pb_string(r.read_bytes())); },
            (25, 0) => { fields.insert("createTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (26, 0) => { fields.insert("updateTime".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (27, 0) => { fields.insert("version".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (28, 2) => { fields.insert("newOpenAvgPrice".to_string(), pb_string(r.read_bytes())); },
            (29, 2) => { fields.insert("newCloseAvgPrice".to_string(), pb_string(r.read_bytes())); },
            (30, 2) => { fields.insert("closeProfitLoss".to_string(), pb_string(r.read_bytes())); },
            (31, 2) => { fields.insert("fee".to_string(), pb_string(r.read_bytes())); },
            (32, 2) => deduct_fee_list.push(read_position_deduct_fee(r.read_bytes())),
            (33, 2) => { fields.insert("makerFeeRate".to_string(), pb_string(r.read_bytes())); },
            (34, 2) => { fields.insert("takerFeeRate".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    if !deduct_fee_list.is_empty() { fields.insert("deductFeeList".to_string(), Value::from(deduct_fee_list)); }
    Value::Map(fields)
}

fn read_position_deduct_fee(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("currency".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("deductFee".to_string(), pb_string(r.read_bytes())); },
            (3, 2) => { fields.insert("convertSettleFee".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_position_mode_result(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 0) => { fields.insert("positionMode".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_position_reverse_change(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut extend = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 0) => { fields.insert("contractId".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (2, 0) => { fields.insert("positionId".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (3, 0) => { fields.insert("state".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (4, 0) => { fields.insert("errorCode".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (5, 2) => {
                let mut entry = PbReader::new(r.read_bytes());
                let mut key = String::new();
                let mut value = Value::from("");
                while !entry.eof() {
                    match entry.read_tag() {
                        (1, 2) => key = String::from_utf8_lossy(entry.read_bytes()).into_owned(),
                        (2, 2) => value = pb_string(entry.read_bytes()),
                        (_, wire) => entry.skip(wire),
                    }
                }
                extend.insert(key, value);
            },
            (_, wire) => r.skip(wire),
        }
    }
    if !extend.is_empty() { fields.insert("extend".to_string(), Value::Map(extend)); }
    Value::Map(fields)
}

fn read_risk_limit(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 0) => { fields.insert("level".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (2, 2) => { fields.insert("maxVol".to_string(), pb_string(r.read_bytes())); },
            (3, 2) => { fields.insert("mmr".to_string(), pb_string(r.read_bytes())); },
            (4, 2) => { fields.insert("imr".to_string(), pb_string(r.read_bytes())); },
            (5, 0) => { fields.insert("maxLeverage".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_spot_earn_asset_add_margin(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("titleCode".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("textCode".to_string(), pb_string(r.read_bytes())); },
            (3, 2) => { fields.insert("symbol".to_string(), pb_string(r.read_bytes())); },
            (4, 0) => { fields.insert("side".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (5, 0) => { fields.insert("type".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_spot_earn_asset_create_order(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("titleCode".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("textCode".to_string(), pb_string(r.read_bytes())); },
            (3, 2) => { fields.insert("symbol".to_string(), pb_string(r.read_bytes())); },
            (4, 0) => { fields.insert("side".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (5, 0) => { fields.insert("type".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_tick(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("symbol".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("lp".to_string(), pb_string(r.read_bytes())); },
            (3, 2) => { fields.insert("rfr".to_string(), pb_string(r.read_bytes())); },
            (4, 2) => { fields.insert("fp".to_string(), pb_string(r.read_bytes())); },
            (5, 2) => { fields.insert("ip".to_string(), pb_string(r.read_bytes())); },
            (6, 2) => { fields.insert("v24".to_string(), pb_string(r.read_bytes())); },
            (7, 2) => { fields.insert("a24".to_string(), pb_string(r.read_bytes())); },
            (8, 2) => { fields.insert("maxB".to_string(), pb_string(r.read_bytes())); },
            (9, 2) => { fields.insert("minA".to_string(), pb_string(r.read_bytes())); },
            (10, 2) => { fields.insert("lp24".to_string(), pb_string(r.read_bytes())); },
            (11, 2) => { fields.insert("hp24".to_string(), pb_string(r.read_bytes())); },
            (12, 0) => { fields.insert("ts".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_tick_increment(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("symbol".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("lp".to_string(), pb_string(r.read_bytes())); },
            (3, 2) => { fields.insert("rfr".to_string(), pb_string(r.read_bytes())); },
            (4, 2) => { fields.insert("fp".to_string(), pb_string(r.read_bytes())); },
            (5, 2) => { fields.insert("ip".to_string(), pb_string(r.read_bytes())); },
            (6, 2) => { fields.insert("v24".to_string(), pb_string(r.read_bytes())); },
            (7, 2) => { fields.insert("a24".to_string(), pb_string(r.read_bytes())); },
            (8, 2) => { fields.insert("maxB".to_string(), pb_string(r.read_bytes())); },
            (9, 2) => { fields.insert("minA".to_string(), pb_string(r.read_bytes())); },
            (10, 2) => { fields.insert("lp24".to_string(), pb_string(r.read_bytes())); },
            (11, 2) => { fields.insert("hp24".to_string(), pb_string(r.read_bytes())); },
            (12, 0) => { fields.insert("ts".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (13, 0) => { fields.insert("cid".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_tick_increment_list(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut tick_increment = Vec::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => tick_increment.push(read_tick_increment(r.read_bytes())),
            (_, wire) => r.skip(wire),
        }
    }
    if !tick_increment.is_empty() { fields.insert("tickIncrement".to_string(), Value::from(tick_increment)); }
    Value::Map(fields)
}

fn read_tick_list(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut tick = Vec::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => tick.push(read_tick(r.read_bytes())),
            (_, wire) => r.skip(wire),
        }
    }
    if !tick.is_empty() { fields.insert("tick".to_string(), Value::from(tick)); }
    Value::Map(fields)
}

fn read_ticker(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("symbol".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("lastPrice".to_string(), pb_string(r.read_bytes())); },
            (3, 2) => { fields.insert("riseFallRate".to_string(), pb_string(r.read_bytes())); },
            (4, 2) => { fields.insert("fairPrice".to_string(), pb_string(r.read_bytes())); },
            (5, 2) => { fields.insert("indexPrice".to_string(), pb_string(r.read_bytes())); },
            (6, 2) => { fields.insert("volume24".to_string(), pb_string(r.read_bytes())); },
            (7, 2) => { fields.insert("amount24".to_string(), pb_string(r.read_bytes())); },
            (8, 2) => { fields.insert("maxBidPrice".to_string(), pb_string(r.read_bytes())); },
            (9, 2) => { fields.insert("minAskPrice".to_string(), pb_string(r.read_bytes())); },
            (10, 2) => { fields.insert("lower24Price".to_string(), pb_string(r.read_bytes())); },
            (11, 2) => { fields.insert("high24Price".to_string(), pb_string(r.read_bytes())); },
            (12, 0) => { fields.insert("timestamp".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_ticker_detail(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut rise_fall_rates = Vec::new();
    let mut rise_fall_rates_of_timezone = Vec::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("symbol".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("lastPrice".to_string(), pb_string(r.read_bytes())); },
            (3, 2) => { fields.insert("riseFallRate".to_string(), pb_string(r.read_bytes())); },
            (4, 2) => { fields.insert("fairPrice".to_string(), pb_string(r.read_bytes())); },
            (5, 2) => { fields.insert("indexPrice".to_string(), pb_string(r.read_bytes())); },
            (6, 2) => { fields.insert("volume24".to_string(), pb_string(r.read_bytes())); },
            (7, 2) => { fields.insert("amount24".to_string(), pb_string(r.read_bytes())); },
            (8, 2) => { fields.insert("maxBidPrice".to_string(), pb_string(r.read_bytes())); },
            (9, 2) => { fields.insert("minAskPrice".to_string(), pb_string(r.read_bytes())); },
            (10, 2) => { fields.insert("lower24Price".to_string(), pb_string(r.read_bytes())); },
            (11, 2) => { fields.insert("high24Price".to_string(), pb_string(r.read_bytes())); },
            (12, 0) => { fields.insert("timestamp".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (13, 2) => { fields.insert("bid1".to_string(), pb_string(r.read_bytes())); },
            (14, 2) => { fields.insert("ask1".to_string(), pb_string(r.read_bytes())); },
            (15, 2) => { fields.insert("holdVol".to_string(), pb_string(r.read_bytes())); },
            (16, 2) => { fields.insert("riseFallValue".to_string(), pb_string(r.read_bytes())); },
            (17, 2) => { fields.insert("fundingRate".to_string(), pb_string(r.read_bytes())); },
            (18, 2) => { fields.insert("zone".to_string(), pb_string(r.read_bytes())); },
            (19, 2) => rise_fall_rates.push(pb_string(r.read_bytes())),
            (20, 2) => rise_fall_rates_of_timezone.push(pb_string(r.read_bytes())),
            (_, wire) => r.skip(wire),
        }
    }
    if !rise_fall_rates.is_empty() { fields.insert("riseFallRates".to_string(), Value::from(rise_fall_rates)); }
    if !rise_fall_rates_of_timezone.is_empty() { fields.insert("riseFallRatesOfTimezone".to_string(), Value::from(rise_fall_rates_of_timezone)); }
    Value::Map(fields)
}

fn read_ticker_list(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut ticker = Vec::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => ticker.push(read_ticker(r.read_bytes())),
            (_, wire) => r.skip(wire),
        }
    }
    if !ticker.is_empty() { fields.insert("ticker".to_string(), Value::from(ticker)); }
    Value::Map(fields)
}

fn read_ucenter_face_auth_notify(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 0) => { fields.insert("status".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_us_stocks_contract_trade_time_change(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    let mut contract_ids = Vec::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => {
                let mut packed = PbReader::new(r.read_bytes());
                while !packed.eof() { contract_ids.push(Value::Int(packed.read_varint() as i32 as i64)); }
            },
            (1, 0) => contract_ids.push(Value::Int(r.read_varint() as i32 as i64)),
            (_, wire) => r.skip(wire),
        }
    }
    if !contract_ids.is_empty() { fields.insert("contractIds".to_string(), Value::from(contract_ids)); }
    Value::Map(fields)
}

fn read_user_preference(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("key".to_string(), pb_string(r.read_bytes())); },
            (2, 2) => { fields.insert("value".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_user_trade_deposit(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("tp".to_string(), pb_string(r.read_bytes())); },
            (2, 0) => { fields.insert("rid".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (3, 2) => { fields.insert("tamt".to_string(), pb_string(r.read_bytes())); },
            (4, 2) => { fields.insert("damt".to_string(), pb_string(r.read_bytes())); },
            (5, 2) => { fields.insert("st".to_string(), pb_string(r.read_bytes())); },
            (6, 0) => { fields.insert("ts".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (7, 0) => { fields.insert("pc".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (8, 0) => { fields.insert("cuf".to_string(), Value::Int(r.read_varint() as i32 as i64)); },
            (9, 2) => { fields.insert("cfcf".to_string(), pb_string(r.read_bytes())); },
            (10, 2) => { fields.insert("cfda".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}

fn read_ws_kline(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut fields = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => { fields.insert("symbol".to_string(), pb_string(r.read_bytes())); },
            (2, 0) => { fields.insert("interval".to_string(), interval(r.read_varint() as i32)); },
            (3, 0) => { fields.insert("t".to_string(), Value::from((r.read_varint() as i64).to_string())); },
            (4, 2) => { fields.insert("o".to_string(), pb_string(r.read_bytes())); },
            (5, 2) => { fields.insert("c".to_string(), pb_string(r.read_bytes())); },
            (6, 2) => { fields.insert("h".to_string(), pb_string(r.read_bytes())); },
            (7, 2) => { fields.insert("l".to_string(), pb_string(r.read_bytes())); },
            (8, 2) => { fields.insert("a".to_string(), pb_string(r.read_bytes())); },
            (9, 2) => { fields.insert("q".to_string(), pb_string(r.read_bytes())); },
            (10, 2) => { fields.insert("ro".to_string(), pb_string(r.read_bytes())); },
            (11, 2) => { fields.insert("rc".to_string(), pb_string(r.read_bytes())); },
            (12, 2) => { fields.insert("rh".to_string(), pb_string(r.read_bytes())); },
            (13, 2) => { fields.insert("rl".to_string(), pb_string(r.read_bytes())); },
            (_, wire) => r.skip(wire),
        }
    }
    Value::Map(fields)
}
