// Hand-written Exchange subclass for MEXC (`ts/src/base/exchanges/MexcExchange.ts`).
//
// Mirrors `PredictionExchange`: embeds `Exchange` and `Deref`s to it, while
// `MexcExchangeBase` provides static dispatch from concrete venue cores (`Mexc`
// and `pro::Mexc`, whose `Deref` target must stay `Exchange` for `ExchangeBase`).

use std::ops::{Deref, DerefMut};
use indexmap::IndexMap as HashMap;
use crate::exchange::Exchange;
use crate::exchange_stubs::is_byte_array;
use crate::Value;

#[derive(Clone)]
pub struct MexcExchange {
    pub exchange: Exchange,
}

impl MexcExchange {
    pub fn new(config: Option<Value>) -> Self {
        Self {
            exchange: Exchange::new(config),
        }
    }

    /// `decode_proto_msg(message)` — exchange-specific protobuf decoder for mexc binary frames.
    pub fn decode_proto_msg(&self, args: &[Value]) -> Value {
        match args.get(0) {
            Some(v) if is_byte_array(v) => {
                let bytes = crate::exchange::value_to_bytes(v);
                decode_mexc_proto(&bytes)
            }
            Some(v) => v.clone(),
            None => Value::Null,
        }
    }
}

impl Deref for MexcExchange {
    type Target = Exchange;
    fn deref(&self) -> &Self::Target {
        &self.exchange
    }
}

impl DerefMut for MexcExchange {
    fn deref_mut(&mut self) -> &mut Self::Target {
        &mut self.exchange
    }
}

/// Companion trait giving `Mexc` (and `pro::Mexc`) static access to `MexcExchange` methods.
pub trait MexcExchangeBase {
    fn mexc_exchange(&self) -> &MexcExchange;
    fn mexc_exchange_mut(&mut self) -> &mut MexcExchange;

    fn decode_proto_msg(&self, args: &[Value]) -> Value {
        MexcExchange::decode_proto_msg(self.mexc_exchange(), args)
    }
}

impl MexcExchangeBase for MexcExchange {
    fn mexc_exchange(&self) -> &MexcExchange {
        self
    }
    fn mexc_exchange_mut(&mut self) -> &mut MexcExchange {
        self
    }
}

/// Minimal protobuf wire-format reader for mexc's `PushDataV3ApiWrapper` frames.
struct PbReader<'a> {
    buf: &'a [u8],
    pos: usize,
}

impl<'a> PbReader<'a> {
    fn new(buf: &'a [u8]) -> Self {
        Self { buf, pos: 0 }
    }
    fn eof(&self) -> bool {
        self.pos >= self.buf.len()
    }
    fn read_varint(&mut self) -> u64 {
        let mut result: u64 = 0;
        let mut shift = 0u32;
        while self.pos < self.buf.len() && shift < 64 {
            let b = self.buf[self.pos];
            self.pos += 1;
            result |= ((b & 0x7f) as u64) << shift;
            if b & 0x80 == 0 {
                break;
            }
            shift += 7;
        }
        result
    }
    fn read_tag(&mut self) -> (u64, u8) {
        let t = self.read_varint();
        (t >> 3, (t & 7) as u8)
    }
    fn read_bytes(&mut self) -> &'a [u8] {
        let len = self.read_varint() as usize;
        let end = self.pos.saturating_add(len).min(self.buf.len());
        let s = &self.buf[self.pos..end];
        self.pos = end;
        s
    }
    fn skip(&mut self, wire: u8) {
        match wire {
            0 => { self.read_varint(); }
            1 => self.pos = self.pos.saturating_add(8).min(self.buf.len()),
            2 => {
                let len = self.read_varint() as usize;
                self.pos = self.pos.saturating_add(len).min(self.buf.len());
            }
            5 => self.pos = self.pos.saturating_add(4).min(self.buf.len()),
            _ => self.pos = self.buf.len(),
        }
    }
}

fn pb_string(b: &[u8]) -> Value {
    Value::Str(String::from_utf8_lossy(b).into_owned().into())
}

enum PbField {
    Str(&'static str),
    Int32(&'static str),
    Int64(&'static str),
    Bool(&'static str),
}

// MEXC's scalar messages use consecutive field numbers starting at 1.
fn pb_decode_fields(b: &[u8], fields: &[PbField]) -> Value {
    let mut r = PbReader::new(b);
    let mut m = HashMap::new();
    while !r.eof() {
        let (tag, wire) = r.read_tag();
        if tag == 0 || tag > fields.len() as u64 {
            r.skip(wire);
            continue;
        }
        let (name, value) = match (&fields[(tag - 1) as usize], wire) {
            (PbField::Str(name), 2) => (name, pb_string(r.read_bytes())),
            (PbField::Int32(name), 0) => (name, Value::Int(r.read_varint() as i32 as i64)),
            (PbField::Int64(name), 0) => (name, Value::Int(r.read_varint() as i64)),
            (PbField::Bool(name), 0) => (name, Value::Bool(r.read_varint() != 0)),
            _ => {
                r.skip(wire);
                continue;
            }
        };
        m.insert(name.to_string(), value);
    }
    Value::Map(m)
}

fn pb_decode_private_orders(b: &[u8]) -> Value {
    use PbField::*;
    pb_decode_fields(b, &[
        Str("id"), Str("clientId"), Str("price"), Str("quantity"), Str("amount"), Str("avgPrice"),
        Int32("orderType"), Int32("tradeType"), Bool("isMaker"), Str("remainAmount"),
        Str("remainQuantity"), Str("lastDealQuantity"), Str("cumulativeQuantity"), Str("cumulativeAmount"),
        Int32("status"), Int64("createTime"), Str("market"), Int32("triggerType"), Str("triggerPrice"),
        Int32("state"), Str("ocoId"), Str("routeFactor"), Str("symbolId"), Str("marketId"),
        Str("marketCurrencyId"), Str("currencyId"),
    ])
}

fn pb_decode_private_deals(b: &[u8]) -> Value {
    use PbField::*;
    pb_decode_fields(b, &[
        Str("price"), Str("quantity"), Str("amount"), Int32("tradeType"), Bool("isMaker"),
        Bool("isSelfTrade"), Str("tradeId"), Str("clientOrderId"), Str("orderId"), Str("feeAmount"),
        Str("feeCurrency"), Int64("time"),
    ])
}

fn pb_decode_private_account(b: &[u8]) -> Value {
    use PbField::*;
    pb_decode_fields(b, &[
        Str("vcoinName"), Str("coinId"), Str("balanceAmount"), Str("balanceAmountChange"),
        Str("frozenAmount"), Str("frozenAmountChange"), Str("type"), Int64("time"),
    ])
}

fn pb_decode_mini_ticker(b: &[u8]) -> Value {
    use PbField::Str;
    pb_decode_fields(b, &[
        Str("symbol"), Str("price"), Str("rate"), Str("zonedRate"), Str("high"), Str("low"),
        Str("volume"), Str("quantity"), Str("lastCloseRate"), Str("lastCloseZonedRate"),
        Str("lastCloseHigh"), Str("lastCloseLow"),
    ])
}

fn pb_decode_book_ticker(b: &[u8]) -> Value {
    use PbField::Str;
    pb_decode_fields(b, &[Str("bidPrice"), Str("bidQuantity"), Str("askPrice"), Str("askQuantity")])
}

fn pb_decode_spot_kline(b: &[u8]) -> Value {
    use PbField::*;
    pb_decode_fields(b, &[
        Str("interval"), Int64("windowStart"), Str("openingPrice"), Str("closingPrice"),
        Str("highestPrice"), Str("lowestPrice"), Str("volume"), Str("amount"), Int64("windowEnd"),
    ])
}

fn pb_decode_depth_item(b: &[u8]) -> Value {
    use PbField::Str;
    pb_decode_fields(b, &[Str("price"), Str("quantity")])
}

fn pb_decode_depths(b: &[u8], aggregated: bool) -> Value {
    let mut r = PbReader::new(b);
    let mut asks: Vec<Value> = Vec::new();
    let mut bids: Vec<Value> = Vec::new();
    let mut m: HashMap<String, Value> = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => asks.push(pb_decode_depth_item(r.read_bytes())),
            (2, 2) => bids.push(pb_decode_depth_item(r.read_bytes())),
            (3, 2) => { m.insert("eventType".to_string(), pb_string(r.read_bytes())); }
            (4, 2) if aggregated => { m.insert("fromVersion".to_string(), pb_string(r.read_bytes())); }
            (5, 2) if aggregated => { m.insert("toVersion".to_string(), pb_string(r.read_bytes())); }
            (4, 2) => { m.insert("version".to_string(), pb_string(r.read_bytes())); }
            (_, wire) => r.skip(wire),
        }
    }
    m.insert("asks".to_string(), Value::from(asks));
    m.insert("bids".to_string(), Value::from(bids));
    Value::Map(m)
}

fn pb_decode_list(b: &[u8], key: &str, has_event_type: bool, decode_item: fn(&[u8]) -> Value) -> Value {
    let mut r = PbReader::new(b);
    let mut items = Vec::new();
    let mut m = HashMap::new();
    while !r.eof() {
        match r.read_tag() {
            (1, 2) => items.push(decode_item(r.read_bytes())),
            (2, 2) if has_event_type => { m.insert("eventType".to_string(), pb_string(r.read_bytes())); }
            (_, wire) => r.skip(wire),
        }
    }
    m.insert(key.to_string(), Value::from(items));
    Value::Map(m)
}

fn pb_decode_deals(b: &[u8]) -> Value {
    use PbField::*;
    pb_decode_list(b, "deals", true, |item| {
        pb_decode_fields(item, &[Str("price"), Str("quantity"), Int32("tradeType"), Int64("time")])
    })
}

fn decode_mexc_proto(bytes: &[u8]) -> Value {
    let mut r = PbReader::new(bytes);
    let mut m = HashMap::new();
    while !r.eof() {
        let (name, value) = match r.read_tag() {
            (1, 2) => ("channel", pb_string(r.read_bytes())),
            (3, 2) => ("symbol", pb_string(r.read_bytes())),
            (4, 2) => ("symbolId", pb_string(r.read_bytes())),
            (5, 0) => ("createTime", Value::Int(r.read_varint() as i64)),
            (6, 0) => ("sendTime", Value::Int(r.read_varint() as i64)),
            (301, 2) => ("publicDeals", pb_decode_deals(r.read_bytes())),
            (302, 2) => ("publicIncreaseDepths", pb_decode_depths(r.read_bytes(), false)),
            (303, 2) => ("publicLimitDepths", pb_decode_depths(r.read_bytes(), false)),
            (304, 2) => ("privateOrders", pb_decode_private_orders(r.read_bytes())),
            (305, 2) => ("publicBookTicker", pb_decode_book_ticker(r.read_bytes())),
            (306, 2) => ("privateDeals", pb_decode_private_deals(r.read_bytes())),
            (307, 2) => ("privateAccount", pb_decode_private_account(r.read_bytes())),
            (308, 2) => ("publicSpotKline", pb_decode_spot_kline(r.read_bytes())),
            (309, 2) => ("publicMiniTicker", pb_decode_mini_ticker(r.read_bytes())),
            (310, 2) => ("publicMiniTickers", pb_decode_list(r.read_bytes(), "items", false, pb_decode_mini_ticker)),
            (311, 2) => ("publicBookTickerBatch", pb_decode_list(r.read_bytes(), "items", false, pb_decode_book_ticker)),
            (312, 2) => ("publicIncreaseDepthsBatch", pb_decode_list(r.read_bytes(), "items", true, |item| pb_decode_depths(item, false))),
            (313, 2) => ("publicAggreDepths", pb_decode_depths(r.read_bytes(), true)),
            (314, 2) => ("publicAggreDeals", pb_decode_deals(r.read_bytes())),
            (315, 2) => ("publicAggreBookTicker", pb_decode_book_ticker(r.read_bytes())),
            (_, wire) => {
                r.skip(wire);
                continue;
            }
        };
        m.insert(name.to_string(), value);
    }
    Value::Map(m)
}

#[cfg(test)]
mod mexc_proto_tests {
    use super::{decode_mexc_proto, MexcExchange, Value};
    use serde_json::json;

    #[test]
    fn decode_mexc_proto_private_and_batch_streams() {
        // Independent PushDataV3ApiWrapper frames encoded by the JS protobuf binding.
        let cases: &[(&[u8], serde_json::Value)] = &[
            (&[130, 19, 29, 10, 1, 65, 56, 2, 72, 1, 120, 3, 128, 1, 128, 208, 149, 255, 188, 49, 154, 1, 3, 49, 46, 53, 210, 1, 3, 66, 84, 67],
             json!({"privateOrders": {"id": "A", "orderType": 2, "isMaker": true, "status": 3,
                     "createTime": 1700000000000_i64, "triggerPrice": "1.5", "currencyId": "BTC"}})),
            (&[146, 19, 18, 18, 3, 49, 46, 48, 32, 2, 40, 0, 48, 1, 90, 2, 77, 88, 96, 150, 1],
             json!({"privateDeals": {"quantity": "1.0", "tradeType": 2, "isMaker": false,
                     "isSelfTrade": true, "feeCurrency": "MX", "time": 150}})),
            (&[154, 19, 11, 10, 3, 66, 84, 67, 26, 1, 50, 64, 150, 1],
             json!({"privateAccount": {"vcoinName": "BTC", "balanceAmount": "2", "time": 150}})),
            (&[170, 19, 9, 10, 1, 65, 18, 1, 51, 98, 1, 49],
             json!({"publicMiniTicker": {"symbol": "A", "price": "3", "lastCloseLow": "1"}})),
            (&[178, 19, 10, 10, 3, 10, 1, 65, 10, 3, 10, 1, 66],
             json!({"publicMiniTickers": {"items": [{"symbol": "A"}, {"symbol": "B"}]}})),
            (&[186, 19, 8, 10, 6, 10, 1, 50, 26, 1, 51],
             json!({"publicBookTickerBatch": {"items": [{"bidPrice": "2", "askPrice": "3"}]}})),
            (&[194, 19, 16, 10, 11, 10, 6, 10, 1, 51, 18, 1, 50, 34, 1, 53, 18, 1, 68],
             json!({"publicIncreaseDepthsBatch": {"items": [{"asks": [{"price": "3", "quantity": "2"}],
                     "bids": [], "version": "5"}], "eventType": "D"}})),
            (&[202, 19, 6, 34, 1, 54, 42, 1, 55],
             json!({"publicAggreDepths": {"asks": [], "bids": [], "fromVersion": "6", "toVersion": "7"}})),
        ];
        let mexc = MexcExchange::new(None);
        for (frame, expected) in cases {
            assert_eq!(decode_mexc_proto(frame), Value::from(expected));
            let byte_arr = crate::exchange_stubs::bytes_to_value(frame);
            assert_eq!(mexc.decode_proto_msg(&[byte_arr]), Value::from(expected));
        }
        assert_eq!(mexc.decode_proto_msg(&[Value::from("passthrough")]), Value::from("passthrough"));
        assert_eq!(mexc.decode_proto_msg(&[]), Value::Null);
    }
}
