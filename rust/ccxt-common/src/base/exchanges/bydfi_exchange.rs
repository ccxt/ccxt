#[path = "../../protobuf/bydfi.rs"]
mod bydfi;

use std::ops::{Deref, DerefMut};
use crate::exchange::Exchange;
use crate::Value;

#[derive(Clone)]
pub struct BydfiExchange {
    pub exchange: Exchange,
}

impl BydfiExchange {
    pub fn new(config: Option<Value>) -> Self {
        Self {
            exchange: Exchange::new(config),
        }
    }

    /// `decode_bydfi_spot(message)` — BYDFi spot protobuf frames.
    pub fn decode_bydfi_spot(&self, data: &Value) -> crate::value::Dict {
        bydfi::decode(&crate::exchange::value_to_bytes(data))
    }
    /// `decode_bydfi_contract(message)` — BYDFi swap protobuf frames.
    pub fn decode_bydfi_contract(&self, data: &Value) -> crate::value::Dict {
        bydfi::decode_contract(&crate::exchange::value_to_bytes(data))
    }
}

impl Deref for BydfiExchange {
    type Target = Exchange;
    fn deref(&self) -> &Self::Target {
        &self.exchange
    }
}

impl DerefMut for BydfiExchange {
    fn deref_mut(&mut self) -> &mut Self::Target {
        &mut self.exchange
    }
}

/// Companion trait giving `Bydfi` (and `pro::Bydfi`) static access to `BydfiExchange` methods.
pub trait BydfiExchangeBase {
    fn bydfi_exchange(&self) -> &BydfiExchange;
    fn bydfi_exchange_mut(&mut self) -> &mut BydfiExchange;

    fn decode_bydfi_spot(&self, data: Value) -> Value {
        Value::Dict(self.bydfi_exchange().decode_bydfi_spot(&data))
    }

    fn decode_bydfi_contract(&self, data: Value) -> Value {
        Value::Dict(self.bydfi_exchange().decode_bydfi_contract(&data))
    }
}

impl BydfiExchangeBase for BydfiExchange {
    fn bydfi_exchange(&self) -> &BydfiExchange {
        self
    }
    fn bydfi_exchange_mut(&mut self) -> &mut BydfiExchange {
        self
    }
}

#[cfg(test)]
mod tests {
    use super::{BydfiExchange, BydfiExchangeBase, Value};
    use crate::exchange_stubs::bytes_to_value;
    use serde_json::json;

    #[test]
    fn bydfi_decoders_dispatch_through_venue_trait() {
        let venue = BydfiExchange::new(None);
        let exchange: &dyn BydfiExchangeBase = &venue;
        let spot = bytes_to_value(&[10, 4, 115, 112, 111, 116]);
        let swap = bytes_to_value(&[18, 4, 115, 119, 97, 112]);
        assert_eq!(exchange.decode_bydfi_spot(spot), Value::from(json!({"channel": "spot"})));
        assert_eq!(exchange.decode_bydfi_contract(swap), Value::from(json!({"channel": "swap"})));
    }
}
