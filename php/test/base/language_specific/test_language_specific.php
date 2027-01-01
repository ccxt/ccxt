<?php
namespace ccxt;
include_once __DIR__ . '/test_option_types.php';
include_once __DIR__ . '/test_exchange_subclasses.php';

function test_language_specific() {
    return \React\Async\async(function () {
        test_option_types();
        test_proxy_callbacks();
        test_numeric_options();
        test_exchange_subclasses();
    })();
}
