<?php
namespace ccxt;

// hand-written php-only test: verify exchange-specific base subclasses
// (DydxExchange, MexcExchange, StarknetExchange, ZklinkExchange) and that
// their 15 methods are isolated out of base Exchange / async\Exchange.
function test_exchange_subclasses() {
    $moved_methods = array(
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
