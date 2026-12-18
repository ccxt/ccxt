<?php
namespace ccxt;

// hand-written php-only test: a wrong-typed string option passes through unchanged in php
// (only the C#, Java and Go ports throw on it); a wrong bool throws
function test_option_types() {
    $exchange = new \ccxt\Exchange(array(
        'id' => 'sampleexchange',
        'options' => array(
            'fetchX' => array(
                'wrongBool' => 'yes',
                'wrongString' => 5,
            ),
        ),
    ));
    $caught = false;
    try {
        $exchange->handle_option_bool_and_params(array(), 'fetchX', 'wrongBool', false);
    } catch (\ccxt\BadRequest $e) {
        $caught = strpos($e->getMessage(), 'fetchX() option wrongBool must be a boolean') !== false;
    }
    assert($caught);
    list($value, $params) = $exchange->handle_option_string_and_params(array(), 'fetchX', 'wrongString', 'x');
    assert($value === 5);
    list($value, $params) = $exchange->handle_margin_mode_and_params('fetchX', array('marginMode' => false));
    assert($value === false);
    assert(!array_key_exists('marginMode', $params));
}

function test_proxy_callbacks() {
    $args = array('https://example.com', 'POST', array('X-Test' => '1'), 'body');
    $callback = function (...$received) use ($args) {
        assert($received === $args);
        return 'http://proxy.example';
    };
    foreach (array(new Exchange(), new \ccxt\async\Exchange()) as $exchange) {
        foreach (array('proxy', 'proxyUrlCallback', 'proxy_url_callback') as $key) {
            $exchange->$key = $callback;
            assert($exchange->check_proxy_url_settings(...$args) === 'http://proxy.example');
            $exchange->$key = null;
        }
        $exchange->proxy = 'http://static.example';
        assert($exchange->check_proxy_url_settings(...$args) === 'http://static.example');
        $exchange->proxy = null;
        foreach (array('http', 'https', 'socks') as $index => $protocol) {
            $expected = array(null, null, null);
            $expected[$index] = 'http://proxy.example';
            foreach (array('ProxyCallback', '_proxy_callback') as $suffix) {
                $key = $protocol . $suffix;
                $exchange->$key = $callback;
                assert($exchange->check_proxy_settings(...$args) === $expected);
                $exchange->$key = null;
            }
        }
    }
}

function test_numeric_options() {
    foreach (array(new Exchange(), new \ccxt\async\Exchange()) as $exchange) {
        $exchange->rateLimiterAlgorithm = 'rollingWindow';
        foreach (array(0.0, 0, '0', 60000) as $window) {
            $exchange->rollingWindowSize = $window;
            $exchange->tokenBucket = null;
            $exchange->init_rest_rate_limiter();
            $isZero = $window === 0 || $window === 0.0;
            assert($exchange->tokenBucket['algorithm'] === ($isZero ? 'leakyBucket' : 'rollingWindow'));
        }
        assert($exchange->timeframe_from_milliseconds(60000) === '1m');
    }
}
