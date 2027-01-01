<?php

namespace ccxt\base\exchanges;

use ccxt\ExchangeError;
use Lighter\Signer;

trait LighterExchangeTrait {

    public function load_lighter_library_helper($path, $chainId, $privateKey, $apiKeyIndex, $accountIndex, $createClient = false) {
        if ($path == null || $path == '') {
            throw new ExchangeError($this->id . ' load_lighter_library() requires a path to the lighter library. The binaries this version of ccxt is built against are in the ccxt repository under "ts/src/test/static/binaries", they can also be downloaded here https://github.com/elliottech/lighter-python/tree/main/lighter/signers. Please download the appropriate library for your system and provide the path to it, the binary has to match your ccxt version.\nExample: exchange.options["libraryPath"] = "path/to/lighter-signer-linux-arm64.so"');
        }
        $lighterSigner = Signer::getInstance($path);

        if ($createClient) {
            $this->lighter_create_client(
                $lighterSigner,
                $chainId,
                $privateKey,
                $apiKeyIndex,
                $accountIndex
            );
        }
        return $lighterSigner;
    }

    public function lighter_create_client($signer, $chainId, $privateKey, $apiKeyIndex, $accountIndex) {
        $url = $this->implode_hostname($this->urls['api']['public']);
        $error = $signer->createClient(
            $url,
            $privateKey,
            $chainId,
            $apiKeyIndex,
            $accountIndex
        );
        $this->check_lighter_signer_error('lighter_create_client', array( 'err' => $error ), array(
            'api_key_index' => $apiKeyIndex,
            'account_index' => $accountIndex,
        ));
        return $signer;
    }

    public function check_lighter_signer_error($method, $result, $request = null) {
        $error = (is_array($result) && array_key_exists('err', $result)) ? $result['err'] : null;
        if (($error === null) || ($error === '')) {
            return;
        }
        $message = $method . '() failed with error: ' . $error;
        // The signer keeps one client per (apiKeyIndex, accountIndex) pair.
        // Different indices in the error indicate a signer ABI mismatch.
        if (mb_strpos($error, 'client is not created for') !== false) {
            $passed = '';
            if ($request !== null) {
                $passed = ' ccxt signed this request with apiKeyIndex: ' . $this->safe_string($request, 'api_key_index') . ' accountIndex: ' . $this->safe_string($request, 'account_index') . '.';
            }
            $message .= '.' . $passed . ' If those indices are not the ones reported above then the signer library set in options["libraryPath"] is not the one this version of ccxt binds against. The signer has to match this version of ccxt: use the binaries ccxt is tested against, in the ccxt repository under "ts/src/test/static/binaries", or upgrade ccxt if your binary is newer than it.';
        }
        throw new ExchangeError($message);
    }

    public function lighter_sign_create_grouped_orders($signer, $request) {
        $orders = $request['orders'];
        $orders_arr = array();
        foreach ($orders as $order) {
            $orders_arr[] = array(
                'MarketIndex' => $order['market_index'],
                'ClientOrderIndex' => $order['client_order_index'],
                'BaseAmount' => $order['base_amount'],
                'Price' => $order['avg_execution_price'],
                'IsAsk' => $order['is_ask'],
                'Type' => $order['order_type'],
                'TimeInForce' => $order['time_in_force'],
                'ReduceOnly' => $order['reduce_only'],
                'TriggerPrice' => $order['trigger_price'],
                'OrderExpiry' => $order['order_expiry'],
            );
        }
        $result = $signer->signCreateGroupedOrders(
            $request['grouping_type'],
            $orders_arr,
            $this->safe_integer($request, 'integrator_account_index', 0),
            $this->safe_integer($request, 'integrator_taker_fee', 0),
            $this->safe_integer($request, 'integrator_maker_fee', 0),
            $this->safe_integer($request, 'self_trade_behavior_mode', 0), // SelfTradeBehaviorExpireMaker
            $this->safe_integer($request, 'self_trade_equality_mode', 0), // SelfTradeEqualityAccountIndex
            true, // skip nonce
            $request['nonce'],
            $request['api_key_index'],
            $request['account_index']
        );
        $this->check_lighter_signer_error('lighter_sign_create_grouped_orders', $result, $request);
        return [$result['txType'], $result['txInfo']];
    }

    public function lighter_sign_create_order($signer, $request) {
        $result = $signer->signCreateOrder(
            $request['market_index'],
            $request['client_order_index'],
            $request['base_amount'],
            $request['avg_execution_price'],
            $request['is_ask'],
            $request['order_type'],
            $request['time_in_force'],
            $request['reduce_only'],
            $request['trigger_price'],
            $request['order_expiry'],
            $this->safe_integer($request, 'integrator_account_index', 0),
            $this->safe_integer($request, 'integrator_taker_fee', 0),
            $this->safe_integer($request, 'integrator_maker_fee', 0),
            $this->safe_integer($request, 'self_trade_behavior_mode', 0), // SelfTradeBehaviorExpireMaker
            $this->safe_integer($request, 'self_trade_equality_mode', 0), // SelfTradeEqualityAccountIndex
            true, // skip nonce
            $request['nonce'],
            $request['api_key_index'],
            $request['account_index']
        );
        $this->check_lighter_signer_error('lighter_sign_create_order', $result, $request);
        return [$result['txType'], $result['txInfo']];
    }

    public function lighter_sign_cancel_order($signer, $request) {
        $result = $signer->signCancelOrder(
            $request['market_index'],
            $request['order_index'],
            true, // skip nonce
            $request['nonce'],
            $request['api_key_index'],
            $request['account_index']
        );
        $this->check_lighter_signer_error('lighter_sign_cancel_order', $result, $request);
        return [$result['txType'], $result['txInfo']];
    }

    public function lighter_sign_withdraw($signer, $request) {
        $result = $signer->signWithdraw(
            $request['asset_index'],
            $request['route_type'],
            $request['amount'],
            true, // skip nonce
            $request['nonce'],
            $request['api_key_index'],
            $request['account_index']
        );
        $this->check_lighter_signer_error('lighter_sign_withdraw', $result, $request);
        return [$result['txType'], $result['txInfo']];
    }

    public function lighter_sign_create_sub_account($signer, $request) {
        $result = $signer->signCreateSubAccount(
            true, // skip nonce
            $request['nonce'],
            $request['api_key_index'],
            $request['account_index']
        );
        $this->check_lighter_signer_error('lighter_sign_create_sub_account', $result, $request);
        return [$result['txType'], $result['txInfo']];
    }

    public function lighter_sign_cancel_all_orders($signer, $request) {
        $result = $signer->signCancelAllOrders(
            $request['time_in_force'],
            $request['time'],
            $this->safe_integer($request, 'cancel_all_market_index', 255), // NilMarketIndex, every market
            true, // skip nonce
            $request['nonce'],
            $request['api_key_index'],
            $request['account_index']
        );
        $this->check_lighter_signer_error('lighter_sign_cancel_all_orders', $result, $request);
        return [$result['txType'], $result['txInfo']];
    }

    public function lighter_sign_modify_order($signer, $request) {
        $result = $signer->signModifyOrder(
            $request['market_index'],
            $request['index'],
            $request['base_amount'],
            $request['price'],
            $request['trigger_price'],
            $this->safe_integer($request, 'integrator_account_index', 0),
            $this->safe_integer($request, 'integrator_taker_fee', 0),
            $this->safe_integer($request, 'integrator_maker_fee', 0),
            $this->safe_integer($request, 'self_trade_behavior_mode', 0), // SelfTradeBehaviorExpireMaker
            $this->safe_integer($request, 'self_trade_equality_mode', 0), // SelfTradeEqualityAccountIndex
            true, // skip nonce
            $request['nonce'],
            $this->safe_integer($request, 'order_version', 0), // NilOrderVersion
            $request['api_key_index'],
            $request['account_index']
        );
        $this->check_lighter_signer_error('lighter_sign_modify_order', $result, $request);
        return [$result['txType'], $result['txInfo']];
    }

    public function lighter_sign_transfer($signer, $request) {
        $result = $signer->signTransfer(
            $request['to_account_index'],
            $request['asset_index'],
            $request['from_route_type'],
            $request['to_route_type'],
            $request['amount'],
            $request['usdc_fee'],
            $request['memo'],
            true, // skip nonce
            $request['nonce'],
            $request['api_key_index'],
            $request['account_index']
        );
        $this->check_lighter_signer_error('lighter_sign_transfer', $result, $request);
        return [$result['txType'], $result['txInfo']];
    }

    public function lighter_sign_update_leverage($signer, $request) {
        $result = $signer->signUpdateLeverage(
            $request['market_index'],
            $request['initial_margin_fraction'],
            $request['margin_mode'],
            true, // skip nonce
            $request['nonce'],
            $request['api_key_index'],
            $request['account_index']
        );
        $this->check_lighter_signer_error('lighter_sign_update_leverage', $result, $request);
        return [$result['txType'], $result['txInfo']];
    }

    public function lighter_create_auth_token($signer, $request) {
        $result = $signer->createAuthToken(
            $request['deadline'],
            $request['api_key_index'],
            $request['account_index']
        );
        $this->check_lighter_signer_error('lighter_create_auth_token', $result, $request);
        // createAuthToken() returns array( 'str' => token, 'err' => error ), callers expect the token
        return $result['str'];
    }

    public function lighter_sign_update_margin($signer, $request) {
        $result = $signer->signUpdateMargin(
            $request['market_index'],
            $request['usdc_amount'],
            $request['direction'],
            true, // skip nonce
            $request['nonce'],
            $request['api_key_index'],
            $request['account_index']
        );
        $this->check_lighter_signer_error('lighter_sign_update_margin', $result, $request);
        return [$result['txType'], $result['txInfo']];
    }

    public function lighter_sign_approve_integrator($signer, $request) {
        $result = $signer->signApproveIntegrator(
            $request['integrator_account_index'],
            $request['integrator_taker_fee'],
            $request['integrator_maker_fee'],
            $request['integrator_taker_fee'],
            $request['integrator_maker_fee'],
            $request['approval_expiry'],
            True, # skip nonce
            $request['nonce'],
            $request['api_key_index'],
            $request['account_index'],
        );
        $this->check_lighter_signer_error('lighter_sign_approve_integrator', $result, $request);
        return [$result['txType'], $result['txInfo'], $result['messageToSign']];
    }

    public function lighter_generate_api_key($signer) {
        $result = $signer->generateAPIKey();
        $this->check_lighter_signer_error('lighter_generate_api_key', $result, null);
        return [$result['privateKey'], $result['publicKey']];
    }

    public function lighter_sign_change_pubkey($signer, $request) {
        $result = $signer->signChangePubKey(
            $request['pubkey'],
            True, # skip nonce
            $request['nonce'],
            $request['api_key_index'],
            $request['account_index'],
        );
        $this->check_lighter_signer_error('lighter_sign_change_pubkey', $result, $request);
        return [$result['txType'], $result['txInfo'], $result['messageToSign']];
    }
}
