// Hand-written Exchange subclass for Starknet venues (`ts/src/base/exchanges/StarknetExchange.ts`).
//
// Mirrors `PredictionExchange`: embeds `Exchange` and `Deref`s to it, while
// `StarknetExchangeBase` provides static dispatch from concrete venue cores
// (`Paradex`, `Extended`, and their `pro::*` wrappers, whose `Deref` target
// must stay `Exchange` for `ExchangeBase`).

use std::ops::{Deref, DerefMut};
use crate::exchange::Exchange;
use crate::Value;

#[derive(Clone)]
pub struct StarknetExchange {
    pub exchange: Exchange,
}

impl StarknetExchange {
    pub fn new(config: Option<Value>) -> Self {
        Self {
            exchange: Exchange::new(config),
        }
    }

    /// `retrieveStarkAccount(signature, accountClassHash, accountProxyClassHash)`.
    pub fn retrieve_stark_account(
        &self,
        _signature: Value,
        _class_hash: Value,
        _proxy_hash: Value,
    ) -> Value {
        Value::Null
    }

    /// `starknetEncodeStructuredData(domain, messageTypes, messageData, address)`.
    pub fn starknet_encode_structured_data(
        &self,
        _domain: Value,
        _types: Value,
        _data: Value,
        _address: Value,
    ) -> Value {
        Value::Null
    }

    /// `starknetSign(msgHash, pri)`.
    pub fn starknet_sign(&self, _msg_hash: Value, _pri: Value) -> Value {
        self.exchange.crypto_not_supported("starknetSign")
    }

    /// `extendedStarknetSign(msgHash, pri)` — starknet-curve signing for the
    /// `extended` exchange. Stub: starknet crypto (poseidon/stark-curve) is
    /// not ported to Rust yet, matching `starknet_sign` above.
    pub fn extended_starknet_sign(&self, _msg_hash: Value, _pri: Value) -> String {
        self.exchange.crypto_not_supported("extendedStarknetSign")
    }

    /// `extendedStarknetGetSelectorFromName(name)`.
    pub fn extended_starknet_get_selector_from_name(&self, _name: Value) -> Value {
        Value::Null
    }

    /// `extendedStarknetComputePoseidonHashOnElements(data)`.
    pub fn extended_starknet_compute_poseidon_hash_on_elements(&self, _data: Value) -> Value {
        Value::Null
    }
}

impl Deref for StarknetExchange {
    type Target = Exchange;
    fn deref(&self) -> &Self::Target {
        &self.exchange
    }
}

impl DerefMut for StarknetExchange {
    fn deref_mut(&mut self) -> &mut Self::Target {
        &mut self.exchange
    }
}

/// Companion trait giving `Paradex` / `Extended` (and their `pro::*` wrappers)
/// static access to `StarknetExchange` methods.
pub trait StarknetExchangeBase {
    fn starknet_exchange(&self) -> &StarknetExchange;
    fn starknet_exchange_mut(&mut self) -> &mut StarknetExchange;

    fn retrieve_stark_account(
        &self,
        signature: Value,
        class_hash: Value,
        proxy_hash: Value,
    ) -> Value {
        StarknetExchange::retrieve_stark_account(
            self.starknet_exchange(),
            signature,
            class_hash,
            proxy_hash,
        )
    }

    fn starknet_encode_structured_data(
        &self,
        domain: Value,
        types: Value,
        data: Value,
        address: Value,
    ) -> Value {
        StarknetExchange::starknet_encode_structured_data(
            self.starknet_exchange(),
            domain,
            types,
            data,
            address,
        )
    }

    fn starknet_sign(&self, msg_hash: Value, pri: Value) -> Value {
        StarknetExchange::starknet_sign(self.starknet_exchange(), msg_hash, pri)
    }

    fn extended_starknet_sign(&self, msg_hash: Value, pri: Value) -> String {
        StarknetExchange::extended_starknet_sign(self.starknet_exchange(), msg_hash, pri)
    }

    fn extended_starknet_get_selector_from_name(&self, name: Value) -> Value {
        StarknetExchange::extended_starknet_get_selector_from_name(self.starknet_exchange(), name)
    }

    fn extended_starknet_compute_poseidon_hash_on_elements(&self, data: Value) -> Value {
        StarknetExchange::extended_starknet_compute_poseidon_hash_on_elements(
            self.starknet_exchange(),
            data,
        )
    }
}

impl StarknetExchangeBase for StarknetExchange {
    fn starknet_exchange(&self) -> &StarknetExchange {
        self
    }
    fn starknet_exchange_mut(&mut self) -> &mut StarknetExchange {
        self
    }
}

#[cfg(test)]
mod tests {
    use super::StarknetExchange;
    use crate::Value;

    #[test]
    fn starknet_exchange_derefs_to_exchange_and_exposes_stubs() {
        let ex = StarknetExchange::new(None);
        assert_eq!(ex.retrieve_stark_account(Value::Null, Value::Null, Value::Null), Value::Null);
        assert_eq!(ex.starknet_encode_structured_data(Value::Null, Value::Null, Value::Null, Value::Null), Value::Null);
        assert_eq!(ex.extended_starknet_get_selector_from_name(Value::from("initialize")), Value::Null);
        assert_eq!(ex.extended_starknet_compute_poseidon_hash_on_elements(Value::Null), Value::Null);
    }
}
