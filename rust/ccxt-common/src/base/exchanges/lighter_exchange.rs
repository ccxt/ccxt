// Hand-written Exchange subclass for Lighter (`ts/src/base/exchanges/LighterExchange.ts`).

use crate::exchange::Exchange;
use crate::Value;
use std::ops::{Deref, DerefMut};

#[derive(Clone)]
pub struct LighterExchange {
    pub exchange: Exchange,
}

impl LighterExchange {
    pub fn new(config: Option<Value>) -> Self {
        Self {
            exchange: Exchange::new(config),
        }
    }

    /// `loadLighterLibrary(libraryPath, chainId, privateKey, apiKeyIndex, accountIndex, createClient?)`.
    pub async fn load_lighter_library(
        &self,
        _library_path: Value,
        _chain_id: Value,
        _private_key: Value,
        _api_key_index: Value,
        _account_index: Value,
        _optional_args: &[Value],
    ) -> Value {
        Value::Null
    }

    /// `lighterCreateClient(signer, chainId, privateKey, apiKeyIndex, accountIndex)`.
    pub fn lighter_create_client(
        &self,
        _signer: Value,
        _chain_id: Value,
        _private_key: Value,
        _api_key_index: Value,
        _account_index: Value,
    ) -> Value {
        Value::Null
    }

    /// `lighterGenerateApiKey(signer)`.
    pub fn lighter_generate_api_key(&self, _signer: Value) -> Value {
        self.exchange.crypto_not_supported("lighterGenerateApiKey")
    }

    /// `lighterSign*(signer, request)` — lighter zk-proof signing helpers.
    pub fn lighter_sign_create_order(&self, _signer: Value, _request: Value) -> Value {
        self.exchange.crypto_not_supported("lighterSignCreateOrder")
    }

    pub fn lighter_sign_create_grouped_orders(&self, _signer: Value, _request: Value) -> Value {
        self.exchange
            .crypto_not_supported("lighterSignCreateGroupedOrders")
    }

    pub fn lighter_sign_cancel_order(&self, _signer: Value, _request: Value) -> Value {
        self.exchange.crypto_not_supported("lighterSignCancelOrder")
    }

    pub fn lighter_sign_cancel_all_orders(&self, _signer: Value, _request: Value) -> Value {
        self.exchange
            .crypto_not_supported("lighterSignCancelAllOrders")
    }

    pub fn lighter_sign_withdraw(&self, _signer: Value, _request: Value) -> Value {
        self.exchange.crypto_not_supported("lighterSignWithdraw")
    }

    pub fn lighter_sign_create_sub_account(&self, _signer: Value, _request: Value) -> Value {
        self.exchange
            .crypto_not_supported("lighterSignCreateSubAccount")
    }

    pub fn lighter_sign_modify_order(&self, _signer: Value, _request: Value) -> Value {
        self.exchange.crypto_not_supported("lighterSignModifyOrder")
    }

    pub fn lighter_sign_transfer(&self, _signer: Value, _request: Value) -> Value {
        self.exchange.crypto_not_supported("lighterSignTransfer")
    }

    pub fn lighter_sign_update_leverage(&self, _signer: Value, _request: Value) -> Value {
        self.exchange
            .crypto_not_supported("lighterSignUpdateLeverage")
    }

    pub fn lighter_sign_update_margin(&self, _signer: Value, _request: Value) -> Value {
        self.exchange
            .crypto_not_supported("lighterSignUpdateMargin")
    }

    pub fn lighter_sign_approve_integrator(&self, _signer: Value, _request: Value) -> Value {
        self.exchange
            .crypto_not_supported("lighterSignApproveIntegrator")
    }

    pub fn lighter_sign_change_pubkey(&self, _signer: Value, _request: Value) -> Value {
        self.exchange
            .crypto_not_supported("lighterSignChangePubkey")
    }

    pub fn lighter_create_auth_token(&self, _signer: Value, _request: Value) -> Value {
        self.exchange.crypto_not_supported("lighterCreateAuthToken")
    }
}

impl Deref for LighterExchange {
    type Target = Exchange;
    fn deref(&self) -> &Self::Target {
        &self.exchange
    }
}

impl DerefMut for LighterExchange {
    fn deref_mut(&mut self) -> &mut Self::Target {
        &mut self.exchange
    }
}

/// Companion trait giving `Lighter` and `pro::Lighter` static access to `LighterExchange` methods.
pub trait LighterExchangeBase {
    fn lighter_exchange(&self) -> &LighterExchange;
    fn lighter_exchange_mut(&mut self) -> &mut LighterExchange;

    fn load_lighter_library(
        &self,
        library_path: Value,
        chain_id: Value,
        private_key: Value,
        api_key_index: Value,
        account_index: Value,
        optional_args: &[Value],
    ) -> impl ::std::future::Future<Output = Value> + Send {
        LighterExchange::load_lighter_library(
            self.lighter_exchange(),
            library_path,
            chain_id,
            private_key,
            api_key_index,
            account_index,
            optional_args,
        )
    }

    fn lighter_create_client(
        &self,
        signer: Value,
        chain_id: Value,
        private_key: Value,
        api_key_index: Value,
        account_index: Value,
    ) -> Value {
        LighterExchange::lighter_create_client(
            self.lighter_exchange(),
            signer,
            chain_id,
            private_key,
            api_key_index,
            account_index,
        )
    }

    fn lighter_generate_api_key(&self, signer: Value) -> Value {
        LighterExchange::lighter_generate_api_key(self.lighter_exchange(), signer)
    }

    fn lighter_sign_create_order(&self, signer: Value, request: Value) -> Value {
        LighterExchange::lighter_sign_create_order(self.lighter_exchange(), signer, request)
    }

    fn lighter_sign_create_grouped_orders(&self, signer: Value, request: Value) -> Value {
        LighterExchange::lighter_sign_create_grouped_orders(
            self.lighter_exchange(),
            signer,
            request,
        )
    }

    fn lighter_sign_cancel_order(&self, signer: Value, request: Value) -> Value {
        LighterExchange::lighter_sign_cancel_order(self.lighter_exchange(), signer, request)
    }

    fn lighter_sign_cancel_all_orders(&self, signer: Value, request: Value) -> Value {
        LighterExchange::lighter_sign_cancel_all_orders(self.lighter_exchange(), signer, request)
    }

    fn lighter_sign_withdraw(&self, signer: Value, request: Value) -> Value {
        LighterExchange::lighter_sign_withdraw(self.lighter_exchange(), signer, request)
    }

    fn lighter_sign_create_sub_account(&self, signer: Value, request: Value) -> Value {
        LighterExchange::lighter_sign_create_sub_account(self.lighter_exchange(), signer, request)
    }

    fn lighter_sign_modify_order(&self, signer: Value, request: Value) -> Value {
        LighterExchange::lighter_sign_modify_order(self.lighter_exchange(), signer, request)
    }

    fn lighter_sign_transfer(&self, signer: Value, request: Value) -> Value {
        LighterExchange::lighter_sign_transfer(self.lighter_exchange(), signer, request)
    }

    fn lighter_sign_update_leverage(&self, signer: Value, request: Value) -> Value {
        LighterExchange::lighter_sign_update_leverage(self.lighter_exchange(), signer, request)
    }

    fn lighter_sign_update_margin(&self, signer: Value, request: Value) -> Value {
        LighterExchange::lighter_sign_update_margin(self.lighter_exchange(), signer, request)
    }

    fn lighter_sign_approve_integrator(&self, signer: Value, request: Value) -> Value {
        LighterExchange::lighter_sign_approve_integrator(self.lighter_exchange(), signer, request)
    }

    fn lighter_sign_change_pubkey(&self, signer: Value, request: Value) -> Value {
        LighterExchange::lighter_sign_change_pubkey(self.lighter_exchange(), signer, request)
    }

    fn lighter_create_auth_token(&self, signer: Value, request: Value) -> Value {
        LighterExchange::lighter_create_auth_token(self.lighter_exchange(), signer, request)
    }
}

impl LighterExchangeBase for LighterExchange {
    fn lighter_exchange(&self) -> &LighterExchange {
        self
    }
    fn lighter_exchange_mut(&mut self) -> &mut LighterExchange {
        self
    }
}

#[cfg(test)]
mod tests {
    use super::{LighterExchange, LighterExchangeBase};
    use crate::Value;

    #[tokio::test]
    async fn lighter_setup_returns_null() {
        let ex = LighterExchange::new(None);
        let signer = LighterExchangeBase::load_lighter_library(
            &ex,
            Value::Null,
            Value::Null,
            Value::Null,
            Value::Null,
            Value::Null,
            &[Value::Bool(true)],
        )
        .await;
        assert_eq!(signer, Value::Null);
        assert_eq!(
            ex.lighter_create_client(signer, Value::Null, Value::Null, Value::Null, Value::Null),
            Value::Null
        );
    }

    #[test]
    #[should_panic(expected = "NotSupported")]
    fn lighter_sign_create_order_fails_loudly() {
        let ex = LighterExchange::new(None);
        LighterExchangeBase::lighter_sign_create_order(&ex, Value::Null, Value::Null);
    }
}
