// Hand-written Exchange subclass for dYdX (`ts/src/base/exchanges/DydxExchange.ts`).
//
// Mirrors `PredictionExchange`: embeds `Exchange` and `Deref`s to it, while
// `DydxExchangeBase` provides static dispatch from concrete venue cores (`Dydx`
// and `pro::Dydx`, whose `Deref` target must stay `Exchange` for `ExchangeBase`).

use std::ops::{Deref, DerefMut};
use crate::exchange::Exchange;
use crate::Value;

#[derive(Clone)]
pub struct DydxExchange {
    pub exchange: Exchange,
}

impl DydxExchange {
    pub fn new(config: Option<Value>) -> Self {
        Self {
            exchange: Exchange::new(config),
        }
    }

    /// `toDydxLong(numStr)`.
    pub fn to_dydx_long(&self, _num_str: Value) -> Value {
        Value::Null
    }

    /// `retrieveDydxCredentials(entropy)`.
    pub fn retrieve_dydx_credentials(&self, _entropy: Value) -> Value {
        Value::Null
    }

    /// `loadDydxProtos()`.
    pub async fn load_dydx_protos(&self) -> Value {
        Value::Null
    }

    /// `encodeDydxTxRaw(signDoc, signature)`.
    pub fn encode_dydx_tx_raw(&self, _sign_doc: Value, _signature: Value) -> Value {
        self.exchange.crypto_not_supported("encodeDydxTxRaw")
    }

    /// `encodeDydxTxForSimulation(message, memo, sequence, publicKey)`.
    pub fn encode_dydx_tx_for_simulation(
        &self,
        _message: Value,
        _memo: Value,
        _sequence: Value,
        _public_key: Value,
    ) -> Value {
        Value::Null
    }

    /// `encodeDydxTxForSigning(message, memo, chainId, account, authenticators, fee?)`.
    pub fn encode_dydx_tx_for_signing(
        &self,
        _message: Value,
        _memo: Value,
        _chain_id: Value,
        _account: Value,
        _authenticators: Value,
        _optional_args: &[Value],
    ) -> Value {
        Value::Null
    }
}

impl Deref for DydxExchange {
    type Target = Exchange;
    fn deref(&self) -> &Self::Target {
        &self.exchange
    }
}

impl DerefMut for DydxExchange {
    fn deref_mut(&mut self) -> &mut Self::Target {
        &mut self.exchange
    }
}

/// Companion trait giving `Dydx` (and `pro::Dydx`) static access to `DydxExchange` methods.
pub trait DydxExchangeBase {
    fn dydx_exchange(&self) -> &DydxExchange;
    fn dydx_exchange_mut(&mut self) -> &mut DydxExchange;

    fn to_dydx_long(&self, num_str: Value) -> Value {
        DydxExchange::to_dydx_long(self.dydx_exchange(), num_str)
    }

    fn retrieve_dydx_credentials(&self, entropy: Value) -> Value {
        DydxExchange::retrieve_dydx_credentials(self.dydx_exchange(), entropy)
    }

    fn load_dydx_protos(&self) -> impl ::std::future::Future<Output = Value> + Send {
        DydxExchange::load_dydx_protos(self.dydx_exchange())
    }

    fn encode_dydx_tx_raw(&self, sign_doc: Value, signature: Value) -> Value {
        DydxExchange::encode_dydx_tx_raw(self.dydx_exchange(), sign_doc, signature)
    }

    fn encode_dydx_tx_for_simulation(
        &self,
        message: Value,
        memo: Value,
        sequence: Value,
        public_key: Value,
    ) -> Value {
        DydxExchange::encode_dydx_tx_for_simulation(
            self.dydx_exchange(),
            message,
            memo,
            sequence,
            public_key,
        )
    }

    fn encode_dydx_tx_for_signing(
        &self,
        message: Value,
        memo: Value,
        chain_id: Value,
        account: Value,
        authenticators: Value,
        optional_args: &[Value],
    ) -> Value {
        DydxExchange::encode_dydx_tx_for_signing(
            self.dydx_exchange(),
            message,
            memo,
            chain_id,
            account,
            authenticators,
            optional_args,
        )
    }
}

impl DydxExchangeBase for DydxExchange {
    fn dydx_exchange(&self) -> &DydxExchange {
        self
    }
    fn dydx_exchange_mut(&mut self) -> &mut DydxExchange {
        self
    }
}

#[cfg(test)]
mod tests {
    use super::DydxExchange;
    use crate::Value;

    #[test]
    fn dydx_exchange_derefs_to_exchange_and_exposes_stubs() {
        let ex = DydxExchange::new(None);
        assert_eq!(ex.to_dydx_long(Value::from("1")), Value::Null);
        assert_eq!(ex.retrieve_dydx_credentials(Value::Null), Value::Null);
        assert_eq!(ex.encode_dydx_tx_for_simulation(Value::Null, Value::Null, Value::Null, Value::Null), Value::Null);
        assert_eq!(ex.encode_dydx_tx_for_signing(Value::Null, Value::Null, Value::Null, Value::Null, Value::Null, &[]), Value::Null);
    }
}
