<?php
namespace ccxt;

// Hand-written PHP-only test: wrong-typed string option passes through; wrong bool throws.
function test_option_types() {
    $exchange = new \ccxt\Exchange(['id' => 'sampleexchange', 'options' => ['fetchX' => ['wrongBool' => 'yes', 'wrongString' => 5]]]);
    $caught = false;
    try {
        $exchange->handle_option_bool_and_params([], 'fetchX', 'wrongBool', false);
    } catch (\ccxt\BadRequest $e) {
        $caught = str_contains($e->getMessage(), 'fetchX() option wrongBool must be a boolean');
    }
    assert($caught);
    [$value, $params] = $exchange->handle_option_string_and_params([], 'fetchX', 'wrongString', 'x');
    assert($value === 5);
    [$value, $params] = $exchange->handle_margin_mode_and_params('fetchX', ['marginMode' => false]);
    assert($value === false && !array_key_exists('marginMode', $params));
}

function test_proxy_callbacks() {
    $args = ['https://example.com', 'POST', ['X-Test' => '1'], 'body'];
    $cb = function (...$received) use ($args) { assert($received === $args); return 'http://proxy.example'; };
    foreach ([new Exchange(), new \ccxt\async\Exchange()] as $exchange) {
        foreach (['proxy', 'proxyUrlCallback', 'proxy_url_callback'] as $key) {
            $exchange->$key = $cb;
            assert($exchange->check_proxy_url_settings(...$args) === 'http://proxy.example');
            $exchange->$key = null;
        }
        $exchange->proxy = 'http://static.example';
        assert($exchange->check_proxy_url_settings(...$args) === 'http://static.example');
        $exchange->proxy = null;
        foreach (['http', 'https', 'socks'] as $i => $proto) {
            $expected = [null, null, null];
            $expected[$i] = 'http://proxy.example';
            foreach (['ProxyCallback', '_proxy_callback'] as $suffix) {
                $key = $proto . $suffix;
                $exchange->$key = $cb;
                assert($exchange->check_proxy_settings(...$args) === $expected);
                $exchange->$key = null;
            }
        }
    }
}

function test_numeric_options() {
    foreach ([new Exchange(), new \ccxt\async\Exchange()] as $exchange) {
        $exchange->rateLimiterAlgorithm = 'rollingWindow';
        foreach ([0.0, 0, '0', 60000] as $window) {
            $exchange->rollingWindowSize = $window;
            $exchange->tokenBucket = null;
            $exchange->init_rest_rate_limiter();
            assert($exchange->tokenBucket['algorithm'] === (($window === 0 || $window === 0.0) ? 'leakyBucket' : 'rollingWindow'));
        }
        assert($exchange->timeframe_from_milliseconds(60000) === '1m');
    }
}
