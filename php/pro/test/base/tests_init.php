<?php
namespace ccxt\pro;
include_once __DIR__ . '/../../../../ccxt.php';
foreach (['test_order_book', 'test_order_book_native', 'test_cache', 'test_cache_native', 'test_client_keepalive_timeout'] as $f) {
    include_once __DIR__ . '/' . $f . '.php';
}
// todo: test_close.php

function base_tests_init_ws() {
    return \React\Async\async(function () {
        test_ws_order_book();
        test_ws_order_book_php();
        test_ws_cache();
        test_ws_cache_php();
        test_ws_client_keepalive_timeout();
    })();
}
