<?php
namespace ccxt;

// Hand-written PHP-only test: verify exchange-specific base subclasses and method isolation.
function test_exchange_subclasses() {
    $moved_methods = [
        'load_dydx_protos', 'to_dydx_long', 'retrieve_dydx_credentials',
        'encode_dydx_tx_for_simulation', 'encode_dydx_tx_for_signing', 'encode_dydx_tx_raw',
        'decode_proto_msg', 'retrieve_stark_account', 'starknet_encode_structured_data', 'starknet_sign',
        'extended_starknet_sign', 'extended_starknet_get_selector_from_name', 'extended_starknet_compute_poseidon_hash_on_elements',
        'get_zk_contract_signature_obj', 'get_zk_transfer_signature_obj',
    ];
    foreach ([\ccxt\Exchange::class, \ccxt\async\Exchange::class] as $base_class) {
        foreach ($moved_methods as $method) {
            assert(!method_exists($base_class, $method), "$base_class should not define $method");
        }
    }
    foreach (['dydx' => 'DydxExchange', 'mexc' => 'MexcExchange', 'paradex' => 'StarknetExchange', 'extended' => 'StarknetExchange', 'apex' => 'ZklinkExchange'] as $id => $base) {
        $sync_base = 'ccxt\\base\\exchanges\\' . $base;
        $async_base = 'ccxt\\async\\base\\exchanges\\' . $base;
        assert(is_subclass_of($sync_base, \ccxt\Exchange::class), "$sync_base must extend ccxt\\Exchange");
        assert(is_subclass_of($async_base, \ccxt\async\Exchange::class), "$async_base must extend ccxt\\async\\Exchange");
        assert(is_subclass_of('ccxt\\' . $id, $sync_base), "ccxt\\$id must extend $sync_base");
        assert(is_subclass_of('ccxt\\async\\' . $id, $async_base), "ccxt\\async\\$id must extend $async_base");
        assert(is_subclass_of('ccxt\\pro\\' . $id, $async_base), "ccxt\\pro\\$id must extend $async_base");
    }
    $assert_throws = function ($fn, $cls, $msg) {
        $threw = false;
        try { $fn(); } catch (\Throwable $e) { $threw = $e instanceof $cls; }
        assert($threw, $msg);
    };
    $expected_proto = [
        'channel' => 'spot', 'symbol' => 'BTCUSDT', 'symbolId' => '1', 'createTime' => '-1', 'sendTime' => '1754737941062',
        'publicSpotKline' => ['interval' => 'Min1', 'windowStart' => '1754737920', 'windowEnd' => '1754737980'],
    ];
    foreach ([new \ccxt\base\exchanges\MexcExchange(), new \ccxt\async\base\exchanges\MexcExchange(), new \ccxt\pro\mexc()] as $mexc) {
        assert($mexc->decode_proto_msg(hex2bin('0a0473706f741a074254435553445422013128ffffffffffffffffff0130c6b4a0f48833a213120a044d696e311080dadcc40648bcdadcc406')) === $expected_proto, 'decode_proto_msg mismatch');
        $assert_throws(fn() => $mexc->decode_proto_msg(hex2bin('80')), \ccxt\BadResponse::class, 'decode_proto_msg should throw BadResponse on truncated varint');
    }
    foreach ([new \ccxt\base\exchanges\DydxExchange(), new \ccxt\async\base\exchanges\DydxExchange()] as $dydx) {
        $assert_throws(fn() => $dydx->load_dydx_protos(), \ccxt\NotSupported::class, 'DydxExchange::load_dydx_protos should throw NotSupported');
    }
    foreach ([new \ccxt\base\exchanges\ZklinkExchange(), new \ccxt\async\base\exchanges\ZklinkExchange()] as $zk) {
        $assert_throws(fn() => $zk->get_zk_contract_signature_obj('0x0', []), \ccxt\NotSupported::class, 'ZklinkExchange::get_zk_contract_signature_obj should throw NotSupported');
    }
    foreach ([new \ccxt\base\exchanges\StarknetExchange(), new \ccxt\async\base\exchanges\StarknetExchange()] as $stark) {
        $selector = $stark->extended_starknet_get_selector_from_name('initialize');
        assert(is_string($selector) && str_starts_with($selector, '0x'), 'extended_starknet_get_selector_from_name should return 0x-prefixed hex');
        $assert_throws(fn() => $stark->starknet_encode_structured_data([], ['A' => [], 'B' => []], [], '0x1'), \ccxt\NotSupported::class, 'starknet_encode_structured_data should throw NotSupported for multiple types');
    }
}
