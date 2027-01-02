<?php
namespace ccxt;

// Exchange-specific helpers belong on the sync and async subclasses only.
function test_exchange_subclasses() {
    $moved_methods = array(
        'load_lighter_library',
        'load_lighter_library_helper',
        'lighter_create_client',
        'check_lighter_signer_error',
        'lighter_sign_create_grouped_orders',
        'lighter_sign_create_order',
        'lighter_sign_cancel_order',
        'lighter_sign_withdraw',
        'lighter_sign_create_sub_account',
        'lighter_sign_cancel_all_orders',
        'lighter_sign_modify_order',
        'lighter_sign_transfer',
        'lighter_sign_update_leverage',
        'lighter_create_auth_token',
        'lighter_sign_update_margin',
        'lighter_sign_approve_integrator',
        'lighter_generate_api_key',
        'lighter_sign_change_pubkey',
        'load_dydx_protos',
        'to_dydx_long',
        'retrieve_dydx_credentials',
        'encode_dydx_tx_for_simulation',
        'encode_dydx_tx_for_signing',
        'encode_dydx_tx_raw',
        'decode_proto_msg',
        'retrieve_stark_account',
        'starknet_encode_structured_data',
        'starknet_sign',
        'extended_starknet_sign',
        'extended_starknet_get_selector_from_name',
        'extended_starknet_compute_poseidon_hash_on_elements',
        'get_zk_contract_signature_obj',
        'get_zk_transfer_signature_obj',
    );
    foreach (array(\ccxt\Exchange::class, \ccxt\async\Exchange::class) as $base_class) {
        foreach ($moved_methods as $method) {
            assert(!method_exists($base_class, $method), $base_class . ' should not define ' . $method);
        }
    }

    $subclass_map = array(
        'dydx' => 'DydxExchange',
        'lighter' => 'LighterExchange',
        'mexc' => 'MexcExchange',
        'paradex' => 'StarknetExchange',
        'extended' => 'StarknetExchange',
        'apex' => 'ZklinkExchange',
    );
    foreach ($subclass_map as $id => $base) {
        $sync_base = 'ccxt\\base\\exchanges\\' . $base;
        $async_base = 'ccxt\\async\\base\\exchanges\\' . $base;
        $sync_class = 'ccxt\\' . $id;
        $async_class = 'ccxt\\async\\' . $id;
        $pro_class = 'ccxt\\pro\\' . $id;
        assert(is_subclass_of($sync_base, \ccxt\Exchange::class), $sync_base . ' must extend ccxt\\Exchange');
        assert(is_subclass_of($async_base, \ccxt\async\Exchange::class), $async_base . ' must extend ccxt\\async\\Exchange');
        assert(is_subclass_of($sync_class, $sync_base), $sync_class . ' must extend ' . $sync_base);
        assert(is_subclass_of($async_class, $async_base), $async_class . ' must extend ' . $async_base);
        assert(is_subclass_of($pro_class, $async_base), $pro_class . ' must extend ' . $async_base);
    }

    foreach (array(new \ccxt\base\exchanges\MexcExchange(), new \ccxt\async\base\exchanges\MexcExchange(), new \ccxt\pro\mexc()) as $mexc) {
        $decoded = $mexc->decode_proto_msg(hex2bin('0a0473706f741a074254435553445422013128ffffffffffffffffff0130c6b4a0f48833a213120a044d696e311080dadcc40648bcdadcc406'));
        assert($decoded === array(
            'channel' => 'spot',
            'symbol' => 'BTCUSDT',
            'symbolId' => '1',
            'createTime' => '-1',
            'sendTime' => '1754737941062',
            'publicSpotKline' => array(
                'interval' => 'Min1',
                'windowStart' => '1754737920',
                'windowEnd' => '1754737980',
            ),
        ), 'decode_proto_msg mismatch');
        $threw = false;
        try {
            $mexc->decode_proto_msg(hex2bin('80'));
        } catch (\ccxt\BadResponse $e) {
            $threw = true;
        }
        assert($threw, 'decode_proto_msg should throw BadResponse on truncated varint');
    }

    foreach (array(new \ccxt\base\exchanges\DydxExchange(), new \ccxt\async\base\exchanges\DydxExchange()) as $dydx) {
        $threw = false;
        try {
            $dydx->load_dydx_protos();
        } catch (\ccxt\NotSupported $e) {
            $threw = true;
        }
        assert($threw, 'DydxExchange::load_dydx_protos should throw NotSupported');
    }

    foreach (array(new \ccxt\base\exchanges\LighterExchange(), new \ccxt\async\base\exchanges\LighterExchange()) as $lighter) {
        $result = null;
        $threw = false;
        try {
            $result = $lighter->load_lighter_library(null, 0, '', 0, 0);
            if ($result instanceof \React\Promise\PromiseInterface) {
                \React\Async\await($result);
            }
        } catch (\ccxt\ExchangeError $e) {
            $threw = str_contains($e->getMessage(), 'load_lighter_library() requires a path');
        }
        assert(($result instanceof \React\Promise\PromiseInterface) === ($lighter instanceof \ccxt\async\Exchange), 'only async load_lighter_library should return a promise');
        assert($threw, 'LighterExchange::load_lighter_library should reject a missing path');
    }

    foreach (array(new \ccxt\base\exchanges\ZklinkExchange(), new \ccxt\async\base\exchanges\ZklinkExchange()) as $zk) {
        $threw = false;
        try {
            $zk->get_zk_contract_signature_obj('0x0', array());
        } catch (\ccxt\NotSupported $e) {
            $threw = true;
        }
        assert($threw, 'ZklinkExchange::get_zk_contract_signature_obj should throw NotSupported');
    }

    foreach (array(new \ccxt\base\exchanges\StarknetExchange(), new \ccxt\async\base\exchanges\StarknetExchange()) as $stark) {
        $selector = $stark->extended_starknet_get_selector_from_name('initialize');
        assert(is_string($selector) && str_starts_with($selector, '0x'), 'extended_starknet_get_selector_from_name should return 0x-prefixed hex');
        $threw = false;
        try {
            $stark->starknet_encode_structured_data(array(), array('A' => array(), 'B' => array()), array(), '0x1');
        } catch (\ccxt\NotSupported $e) {
            $threw = true;
        }
        assert($threw, 'starknet_encode_structured_data should throw NotSupported for multiple types');
    }
}
