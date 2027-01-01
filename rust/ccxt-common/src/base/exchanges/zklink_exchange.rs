// Hand-written Exchange subclass for zkLink / Apex (`ts/src/base/exchanges/ZklinkExchange.ts`).
//
// Mirrors `PredictionExchange`: embeds `Exchange` and `Deref`s to it, while
// `ZklinkExchangeBase` provides static dispatch from concrete venue cores (`Apex`
// and `pro::Apex`, whose `Deref` target must stay `Exchange` for `ExchangeBase`).

use std::ops::{Deref, DerefMut};
use crate::exchange::Exchange;
use crate::Value;

#[derive(Clone)]
pub struct ZklinkExchange {
    pub exchange: Exchange,
}

impl ZklinkExchange {
    pub fn new(config: Option<Value>) -> Self {
        Self {
            exchange: Exchange::new(config),
        }
    }

    /// `getZKTransferSignatureObj(seeds, order)` — apex StarkEx signing.
    pub async fn get_zk_transfer_signature_obj(
        &self,
        _seeds: Value,
        _optional_args: &[Value],
    ) -> Value {
        self.exchange.crypto_not_supported("getZKTransferSignatureObj")
    }

    /// `getZKContractSignatureObj(seeds, order)` — apex StarkEx signing.
    pub async fn get_zk_contract_signature_obj(
        &self,
        _seeds: Value,
        _optional_args: &[Value],
    ) -> Value {
        self.exchange.crypto_not_supported("getZKContractSignatureObj")
    }
}

impl Deref for ZklinkExchange {
    type Target = Exchange;
    fn deref(&self) -> &Self::Target {
        &self.exchange
    }
}

impl DerefMut for ZklinkExchange {
    fn deref_mut(&mut self) -> &mut Self::Target {
        &mut self.exchange
    }
}

/// Companion trait giving `Apex` (and `pro::Apex`) static access to `ZklinkExchange` methods.
pub trait ZklinkExchangeBase {
    fn zklink_exchange(&self) -> &ZklinkExchange;
    fn zklink_exchange_mut(&mut self) -> &mut ZklinkExchange;

    fn get_zk_transfer_signature_obj(
        &self,
        seeds: Value,
        optional_args: &[Value],
    ) -> impl ::std::future::Future<Output = Value> + Send {
        ZklinkExchange::get_zk_transfer_signature_obj(self.zklink_exchange(), seeds, optional_args)
    }

    fn get_zk_contract_signature_obj(
        &self,
        seeds: Value,
        optional_args: &[Value],
    ) -> impl ::std::future::Future<Output = Value> + Send {
        ZklinkExchange::get_zk_contract_signature_obj(self.zklink_exchange(), seeds, optional_args)
    }
}

impl ZklinkExchangeBase for ZklinkExchange {
    fn zklink_exchange(&self) -> &ZklinkExchange {
        self
    }
    fn zklink_exchange_mut(&mut self) -> &mut ZklinkExchange {
        self
    }
}

#[cfg(test)]
mod tests {
    use super::ZklinkExchange;
    use crate::Value;

    #[test]
    fn zklink_exchange_derefs_to_exchange() {
        let ex = ZklinkExchange::new(None);
        assert!(ex.markets.is_none());
    }

    #[tokio::test]
    #[should_panic(expected = "NotSupported")]
    async fn zklink_transfer_signature_fails_loudly() {
        let ex = ZklinkExchange::new(None);
        let _ = ex.get_zk_transfer_signature_obj(Value::Null, &[]).await;
    }

    #[tokio::test]
    #[should_panic(expected = "NotSupported")]
    async fn zklink_contract_signature_fails_loudly() {
        let ex = ZklinkExchange::new(None);
        let _ = ex.get_zk_contract_signature_obj(Value::Null, &[]).await;
    }
}
