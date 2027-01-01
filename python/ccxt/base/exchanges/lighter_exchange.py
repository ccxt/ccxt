# -*- coding: utf-8 -*-

import os

from ccxt.base.errors import NotSupported
from ccxt.base.exchange import Exchange

__all__ = [
    'LighterExchange',
]


class LighterExchange(Exchange):
    def load_lighter_library(self, path, chainId, privateKey, apiKeyIndex, accountIndex, createClient):
        return self.load_lighter_library_helper(path, chainId, privateKey, apiKeyIndex, accountIndex, createClient)

    def load_lighter_library_helper(self, path, chainId, privateKey, apiKeyIndex, accountIndex, createClient):
        from ccxt.static_dependencies.lighter_client.signer import load_lighter_library
        if path is None:
            raise NotSupported(self.id + ' load_lighter_library() requires a path to the lighter library. The binaries this version of ccxt is built against are in the ccxt repository under "ts/src/test/static/binaries", they can also be downloaded here https://github.com/elliottech/lighter-python/tree/main/lighter/signers. Please download the appropriate library for your system and provide the path to it, the binary has to match your ccxt version.\nExample: exchange.options["libraryPath"] = "path/to/lighter-signer-linux-arm64.so"')
        if not os.path.isfile(path):
            raise NotSupported(self.id + ' the library path does not exist')

        lighterSigner = load_lighter_library(path)
        if createClient:
            self.lighter_create_client(lighterSigner, chainId, privateKey, apiKeyIndex, accountIndex)
        return lighterSigner

    def raise_lighter_signer_error(self, method, error, request=None):
        message = method + '() failed with error: ' + str(error)
        # The signer keeps one client per (apiKeyIndex, accountIndex) pair.
        # Different indices in the error indicate a signer ABI mismatch.
        if str(error).find('client is not created for') >= 0:
            from ccxt.static_dependencies.lighter_client.signer import SIGNER_ABI_HINT
            passed = ''
            if request is not None:
                passed = ' ccxt signed this request with apiKeyIndex: ' + str(self.safe_string(request, 'api_key_index')) + ' accountIndex: ' + str(self.safe_string(request, 'account_index')) + '.'
            message += '.' + passed + ' If those indices are not the ones reported above then the signer library set in options["libraryPath"] is not the one this version of ccxt binds against. ' + SIGNER_ABI_HINT
        raise Exception(message)

    def lighter_create_client(self, lighterSigner, chainId, privateKey, apiKeyIndex, accountIndex):
        from ccxt.static_dependencies.lighter_client.signer import decode_and_free
        url = self.implode_hostname(self.urls['api']['public'])
        res = lighterSigner.CreateClient(
            url.encode('utf-8'),
            privateKey.encode('utf-8'),
            chainId,
            apiKeyIndex,
            accountIndex,
        )
        # CreateClient returns a null pointer on success and an error string otherwise
        error = decode_and_free(res)
        if error is not None:
            self.raise_lighter_signer_error('lighter_create_client', error, {'api_key_index': apiKeyIndex, 'account_index': accountIndex})
        return lighterSigner

    def lighter_sign_create_grouped_orders(self, signer, request):
        from ccxt.static_dependencies.lighter_client.signer import decode_tx_info
        orders = request['orders']
        from ccxt.static_dependencies.lighter_client.signer import CreateOrderTxReq
        arr_type = CreateOrderTxReq * len(orders)
        orders_arr = []
        for order in orders:
            orders_arr.append(CreateOrderTxReq(
                MarketIndex=int(order['market_index']),
                ClientOrderIndex=order['client_order_index'],
                BaseAmount=order['base_amount'],
                Price=order['avg_execution_price'],
                IsAsk=order['is_ask'],
                Type=order['order_type'],
                TimeInForce=order['time_in_force'],
                ReduceOnly=order['reduce_only'],
                TriggerPrice=order['trigger_price'],
                OrderExpiry=order['order_expiry'],
            ))
        orders_carr = arr_type(*orders_arr)
        tx_type, tx_info, tx_hash, message_to_sign, error = decode_tx_info(signer.SignCreateGroupedOrders(
            request['grouping_type'],
            orders_carr,
            len(orders),
            self.safe_integer(request, 'integrator_account_index', 0),
            self.safe_integer(request, 'integrator_taker_fee', 0),
            self.safe_integer(request, 'integrator_maker_fee', 0),
            self.safe_integer(request, 'self_trade_behavior_mode', 0),  # SelfTradeBehaviorExpireMaker
            self.safe_integer(request, 'self_trade_equality_mode', 0),  # SelfTradeEqualityAccountIndex
            True,  # skip nonce
            request['nonce'],
            request['api_key_index'],
            request['account_index']
        ))
        if error:
            self.raise_lighter_signer_error('lighter_sign_create_grouped_orders', error, request)
        return [tx_type, tx_info]

    def lighter_sign_create_order(self, signer, request):
        from ccxt.static_dependencies.lighter_client.signer import decode_tx_info
        tx_type, tx_info, tx_hash, message_to_sign, error = decode_tx_info(signer.SignCreateOrder(
            int(request['market_index']),
            request['client_order_index'],
            request['base_amount'],
            request['avg_execution_price'],
            request['is_ask'],
            request['order_type'],
            request['time_in_force'],
            request['reduce_only'],
            request['trigger_price'],
            request['order_expiry'],
            self.safe_integer(request, 'integrator_account_index', 0),
            self.safe_integer(request, 'integrator_taker_fee', 0),
            self.safe_integer(request, 'integrator_maker_fee', 0),
            self.safe_integer(request, 'self_trade_behavior_mode', 0),  # SelfTradeBehaviorExpireMaker
            self.safe_integer(request, 'self_trade_equality_mode', 0),  # SelfTradeEqualityAccountIndex
            True,  # skip nonce
            request['nonce'],
            request['api_key_index'],
            request['account_index'],
        ))
        if error:
            self.raise_lighter_signer_error('lighter_sign_create_order', error, request)
        return [tx_type, tx_info]

    def lighter_sign_cancel_order(self, signer, request):
        from ccxt.static_dependencies.lighter_client.signer import decode_tx_info
        tx_type, tx_info, tx_hash, message_to_sign, error = decode_tx_info(signer.SignCancelOrder(
            request['market_index'],
            request['order_index'],
            True,
            request['nonce'],
            request['api_key_index'],
            request['account_index'],
        ))
        if error:
            self.raise_lighter_signer_error('lighter_sign_cancel_order', error, request)
        return [tx_type, tx_info]

    def lighter_sign_withdraw(self, signer, request):
        from ccxt.static_dependencies.lighter_client.signer import decode_tx_info
        tx_type, tx_info, tx_hash, message_to_sign, error = decode_tx_info(signer.SignWithdraw(
            request['asset_index'],
            request['route_type'],
            request['amount'],
            True,
            request['nonce'],
            request['api_key_index'],
            request['account_index'],
        ))
        if error:
            self.raise_lighter_signer_error('lighter_sign_withdraw', error, request)
        return [tx_type, tx_info]

    def lighter_sign_create_sub_account(self, signer, request):
        from ccxt.static_dependencies.lighter_client.signer import decode_tx_info
        tx_type, tx_info, tx_hash, message_to_sign, error = decode_tx_info(signer.SignCreateSubAccount(
            True,
            request['nonce'],
            request['api_key_index'],
            request['account_index'],
        ))
        if error:
            self.raise_lighter_signer_error('lighter_sign_create_sub_account', error, request)
        return [tx_type, tx_info]

    def lighter_sign_cancel_all_orders(self, signer, request):
        from ccxt.static_dependencies.lighter_client.signer import decode_tx_info
        tx_type, tx_info, tx_hash, message_to_sign, error = decode_tx_info(signer.SignCancelAllOrders(
            request['time_in_force'],
            request['time'],
            self.safe_integer(request, 'cancel_all_market_index', 255),  # NilMarketIndex, every market
            True,  # skip nonce
            request['nonce'],
            request['api_key_index'],
            request['account_index'],
        ))
        if error:
            self.raise_lighter_signer_error('lighter_sign_cancel_all_orders', error, request)
        return [tx_type, tx_info]

    def lighter_sign_modify_order(self, signer, request):
        from ccxt.static_dependencies.lighter_client.signer import decode_tx_info
        tx_type, tx_info, tx_hash, message_to_sign, error = decode_tx_info(signer.SignModifyOrder(
            request['market_index'],
            request['index'],
            request['base_amount'],
            request['price'],
            request['trigger_price'],
            self.safe_integer(request, 'integrator_account_index', 0),
            self.safe_integer(request, 'integrator_taker_fee', 0),
            self.safe_integer(request, 'integrator_maker_fee', 0),
            self.safe_integer(request, 'self_trade_behavior_mode', 0),  # SelfTradeBehaviorExpireMaker
            self.safe_integer(request, 'self_trade_equality_mode', 0),  # SelfTradeEqualityAccountIndex
            True,  # skip nonce
            request['nonce'],
            self.safe_integer(request, 'order_version', 0),  # NilOrderVersion
            request['api_key_index'],
            request['account_index'],
        ))
        if error:
            self.raise_lighter_signer_error('lighter_sign_modify_order', error, request)
        return [tx_type, tx_info]

    def lighter_sign_transfer(self, signer, request):
        from ccxt.static_dependencies.lighter_client.signer import decode_tx_info
        tx_type, tx_info, tx_hash, message_to_sign, error = decode_tx_info(signer.SignTransfer(
            request['to_account_index'],
            request['asset_index'],
            request['from_route_type'],
            request['to_route_type'],
            request['amount'],
            request['usdc_fee'],
            # the signer takes the memo as a char*, ctypes rejects a str for it
            request['memo'] if isinstance(request['memo'], bytes) else self.encode(request['memo']),
            True,
            request['nonce'],
            request['api_key_index'],
            request['account_index'],
        ))
        if error:
            self.raise_lighter_signer_error('lighter_sign_transfer', error, request)
        return [tx_type, tx_info]

    def lighter_sign_update_leverage(self, signer, request):
        from ccxt.static_dependencies.lighter_client.signer import decode_tx_info
        tx_type, tx_info, tx_hash, message_to_sign, error = decode_tx_info(signer.SignUpdateLeverage(
            request['market_index'],
            request['initial_margin_fraction'],
            request['margin_mode'],
            True,
            request['nonce'],
            request['api_key_index'],
            request['account_index'],
        ))
        if error:
            self.raise_lighter_signer_error('lighter_sign_update_leverage', error, request)
        return [tx_type, tx_info]

    def lighter_create_auth_token(self, signer, request):
        from ccxt.static_dependencies.lighter_client.signer import decode_auth
        auth, error = decode_auth(signer.CreateAuthToken(
            request['deadline'],
            request['api_key_index'],
            request['account_index'],
        ))
        if error:
            self.raise_lighter_signer_error('lighter_create_auth_token', error, request)
        return auth

    def lighter_sign_update_margin(self, signer, request):
        from ccxt.static_dependencies.lighter_client.signer import decode_tx_info
        tx_type, tx_info, tx_hash, message_to_sign, error = decode_tx_info(signer.SignUpdateMargin(
            request['market_index'],
            request['usdc_amount'],
            request['direction'],
            True,
            request['nonce'],
            request['api_key_index'],
            request['account_index'],
        ))
        if error:
            self.raise_lighter_signer_error('lighter_sign_update_margin', error, request)
        return [tx_type, tx_info]

    def lighter_sign_approve_integrator(self, signer, request):
        from ccxt.static_dependencies.lighter_client.signer import decode_tx_info
        tx_type, tx_info, tx_hash, message_to_sign, error = decode_tx_info(signer.SignApproveIntegrator(
            int(request['integrator_account_index']),
            int(request['integrator_taker_fee']),
            int(request['integrator_maker_fee']),
            int(request['integrator_taker_fee']),
            int(request['integrator_maker_fee']),
            request['approval_expiry'],
            True,
            request['nonce'],
            request['api_key_index'],
            request['account_index'],
        ))
        if error:
            self.raise_lighter_signer_error('lighter_sign_approve_integrator', error, request)
        return [tx_type, tx_info, message_to_sign]

    def lighter_generate_api_key(self, signer):
        from ccxt.static_dependencies.lighter_client.signer import decode_api_key
        privateKey, publicKey, error = decode_api_key(signer.GenerateAPIKey())
        if error:
            self.raise_lighter_signer_error('lighter_generate_api_key', error, None)
        return [privateKey, publicKey]

    def lighter_sign_change_pubkey(self, signer, request):
        from ccxt.static_dependencies.lighter_client.signer import decode_tx_info
        tx_type, tx_info, tx_hash, message_to_sign, error = decode_tx_info(signer.SignChangePubKey(
            request['pubkey'],
            True,
            request['nonce'],
            request['api_key_index'],
            request['account_index'],
        ))
        if error:
            self.raise_lighter_signer_error('lighter_sign_change_pubkey', error, request)
        return [tx_type, tx_info, message_to_sign]
