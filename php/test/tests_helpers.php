<?php

namespace ccxt\pro;
function equals($a, $b) { return json_encode($a) === json_encode($b); }

namespace ccxt;
function equals($a, $b) { return json_encode($a) === json_encode($b); }

use Exception;

error_reporting(E_ALL);
date_default_timezone_set('UTC');
ini_set('memory_limit', '2048M');

define('rootDir', __DIR__ . '/../../');
$vendor_path = rootDir . '/vendor/autoload.php';
include_once file_exists($vendor_path) ? $vendor_path : rootDir . '/ccxt.php';

set_exception_handler(function (\Throwable $e) {
    dump('[TEST_FAILURE]', exception_message($e));
    exit_script(1);
});

$zend_assert_value = ini_get('zend.assertions');
if ($zend_assert_value !== '1') {
    throw new Exception('CCXT tests can not be conducted, please set zend.assertions=1 in your php.ini file (current value:' . $zend_assert_value);
}

array_shift($argv);
function filter_argvs($argsArray, $needle, $include = true) {
    return array_values(array_filter($argsArray, fn($x) => $include ? str_contains($x, $needle) : !str_contains($x, $needle)));
}
function select_argv($argsArray, $needle) {
    $found = array_values(array_filter($argsArray, fn($x) => str_contains($x, $needle)));
    return $found[0] ?? null;
}
$argvs_filtered = filter_argvs($argv, '--', false);
$argvExchange = $argvs_filtered[0] ?? null;
$argvSymbol = select_argv($argv, '/');
$argvMethod = select_argv($argv, '()');

function get_cli_arg_value($arg) { return in_array($arg, $GLOBALS['argv']); }

define('EXT', 'php');
define('LANG', 'PHP');
define('IS_SYNCHRONOUS', get_cli_arg_value('--sync'));
define('PROXY_TEST_FILE_NAME', 'proxies');
define('ROOT_DIR', rootDir);
define('ENV_VARS', $_ENV);
define('NEW_LINE', "\n");
define('LOG_CHARS_LENGTH', 10000);
define('MAX_TRACE_FRAMES', 12);

function dump(...$s) {
    echo implode(' ', array_map(fn($a) => (is_array($a) || is_object($a)) ? json_encode($a) : $a, $s)) . "\n";
}
function convert_ascii($s) { return $s; }
function json_parse($s) { return json_decode($s, true); }
function json_stringify($s) { return json_encode($s); }
function convert_to_snake_case($input) {
    return str_replace('o_h_l_c_v', 'ohlcv', strtolower(preg_replace('/(?<!^)(?=[A-Z])/', '_', $input)));
}
function get_test_name($methodName) { return 'test_' . convert_to_snake_case($methodName); }
function io_file_exists($path) { return file_exists($path); }
function io_file_read($path, $decode = true) {
    $content = file_get_contents($path);
    return $decode ? json_decode($content, true) : $content;
}
function io_dir_read($path) { return array_values(array_diff(scandir($path), ['.', '..'])); }
function call_method_sync($testFiles, $methodName, $exchange, $skippedProperties, $args) {
    return call_user_func('\\ccxt\\' . $testFiles[$methodName], $exchange, $skippedProperties, ...$args);
}
function call_method($testFiles, $methodName, $exchange, $skippedProperties, $args) {
    return call_method_sync($testFiles, $methodName, $exchange, $skippedProperties, $args);
}
function call_overriden_method($exchange, $methodName, $args) { return $exchange->call_method($methodName, ...$args); }
function call_exchange_method_dynamically($exchange, $methodName, $args) { return $exchange->{$methodName}(...$args); }
function call_exchange_method_dynamically_sync($exchange, $methodName, $args) { return $exchange->{$methodName}(...$args); }

function is_vendor_trace_file($file) {
    $normalized = str_replace('\\', '/', $file);
    return str_contains($normalized, '/vendor/') || str_contains($normalized, '/node_modules/');
}
function format_trace_item($item) {
    return $item['file']
        . (array_key_exists('line', $item) ? ':' . $item['line'] : '')
        . (array_key_exists('class', $item) ? ' ::: ' . $item['class'] : '')
        . (array_key_exists('function', $item) ? ' > ' . $item['function'] : '');
}
function filter_trace_frames($frames) {
    $file_frames = array_values(array_filter($frames, fn($item) => array_key_exists('file', $item)));
    $kept = array_slice(array_values(array_filter($file_frames, fn($item) => !is_vendor_trace_file($item['file']))), 0, MAX_TRACE_FRAMES);
    if (!$kept) {
        $kept = array_slice($file_frames, 0, MAX_TRACE_FRAMES);
    }
    $lines = array_map('ccxt\\format_trace_item', $kept);
    $omitted = count($file_frames) - count($kept);
    if ($omitted > 0) {
        $lines[] = '... ' . $omitted . ' more frame(s) omitted (library internals) ...';
    }
    return $lines;
}
function exception_message($exc) {
    $lines = filter_trace_frames($exc->getTrace());
    $output = $lines ? implode("\n", $lines) . "\n" : '';
    try {
        $origin = $exc->getMessage() . "\n" . $exc->getFile() . ':' . $exc->getLine();
    } catch (\Throwable $e) {
        $origin = '';
    }
    return substr('[' . get_class($exc) . '] ' . $origin . "\n" . $output, 0, LOG_CHARS_LENGTH);
}
function get_root_exception($exc) { return $exc; }
function exit_script($code = 0) { exit($code); }
function get_exchange_prop($exchange, $prop, $defaultValue = null) { return property_exists($exchange, $prop) ? $exchange->{$prop} : $defaultValue; }
function set_exchange_prop($exchange, $prop, $value) {
    $exchange->{$prop} = $value;
    $exchange->{convert_to_snake_case($prop)} = $value;
}

function create_dynamic_class($exchangeId, $originalClass, $args) {
    $async_suffix = IS_SYNCHRONOUS ? '_async' : '_sync';
    $filePath = sys_get_temp_dir() . '/temp_dynamic_class_' . $exchangeId . $async_suffix . '_' . getmypid() . '.php';
    $newClassName = $exchangeId . '_mock' . $async_suffix;
    $content = strtr(<<<'PHP'
<?php
__HEADER__if (!class_exists('__CLASS__')) {
#[\AllowDynamicProperties]
class __CLASS__ extends __ORIG__ {
    public $fetch_result = null; public $fetch_result_by_url = null;
    protected function mock_body_for_url($url) { foreach ($this->fetch_result_by_url as $f => $b) { if (strpos($url, $f) !== false) { return $b; } } return reset($this->fetch_result_by_url); }
__ASYNC__    __FETCH__($url, $method = "GET", $headers = null, $body = null) { if ($this->fetch_result_by_url !== null) { return $this->mock_body_for_url($url); } if ($this->fetch_result !== null) { return $this->fetch_result; } return parent::__PARENT__($url, $method, $headers, $body); }
}}
PHP, [
        '__HEADER__' => IS_SYNCHRONOUS ? '' : "use React\\Async;\n",
        '__CLASS__' => $newClassName,
        '__ORIG__' => $originalClass,
        '__ASYNC__' => IS_SYNCHRONOUS ? '' : '    public function fetch($url, $method = "GET", $headers = null, $body = null) { return Async\\async(function() use ($url, $method, $headers, $body) { return $this->do_fetch($url, $method, $headers, $body); })(); }' . "\n",
        '__FETCH__' => IS_SYNCHRONOUS ? 'public function fetch' : 'protected function do_fetch',
        '__PARENT__' => IS_SYNCHRONOUS ? 'fetch' : 'do_fetch',
    ]);
    file_put_contents($filePath, $content);
    include_once $filePath;
    unlink($filePath);
    return new $newClassName($args);
}

function init_exchange($exchangeId, $args, $is_ws = false) {
    $regular = '\\ccxt\\' . (IS_SYNCHRONOUS ? '' : 'async\\') . $exchangeId;
    $prediction = '\\ccxt\\prediction\\' . $exchangeId;
    if (class_exists($prediction) && (get_cli_arg_value('--prediction') || !class_exists($regular))) {
        $cls = $prediction;
    } else {
        $cls = $is_ws ? '\\ccxt\\pro\\' . $exchangeId : $regular;
    }
    return create_dynamic_class($exchangeId, $cls, $args);
}

function run_sync_or_async($fn) {
    return IS_SYNCHRONOUS ? $fn() : \React\Async\async($fn)();
}
function get_test_files_sync($properties, $ws = false) {
    return run_sync_or_async(function () use ($properties, $ws) {
        $tests = [];
        $dir = $ws ? dirname(__DIR__) . '/pro/test/Exchange/' : __DIR__ . '/exchange/' . (IS_SYNCHRONOUS ? 'sync' : 'async') . '/';
        foreach (array_merge($properties, [PROXY_TEST_FILE_NAME, 'features']) as $methodName) {
            $test_method = 'test_' . convert_to_snake_case($methodName);
            $test_file = $dir . $test_method . '.' . EXT;
            if (io_file_exists($test_file)) {
                include_once $test_file;
                $tests[$methodName] = $test_method;
            }
        }
        return $tests;
    });
}
function get_test_files($properties, $ws = false) { return get_test_files_sync($properties, $ws); }
function is_null_value($value) { return $value === null; }
function close($exchange) {
    return run_sync_or_async(fn() => method_exists($exchange, 'close') ? $exchange->close() : true);
}
function is_sync() { return IS_SYNCHRONOUS; }
function get_root_dir() { return ROOT_DIR; }
function get_lang() { return LANG; }
function get_ext() { return EXT; }
function get_env_vars() { return ENV_VARS; }
function is_windows(): bool { return defined('PHP_OS_FAMILY') ? PHP_OS_FAMILY === 'Windows' : strtoupper(substr(PHP_OS, 0, 3)) === 'WIN'; }
function is_linux(): bool { return defined('PHP_OS_FAMILY') ? PHP_OS_FAMILY === 'Linux' : stripos(PHP_OS, 'Linux') !== false; }
function is_amd64(): bool { return in_array(php_uname('m'), ['x86_64', 'amd64', 'AMD64'], true); }
function set_fetch_response($exchange, $data) {
    $exchange->fetch_result = $data;
    $exchange->fetch_result_by_url = null;
    return $exchange;
}
function set_fetch_response_by_url($exchange, $responses_by_url) {
    $exchange->fetch_result_by_url = $responses_by_url;
    return $exchange;
}

class FakeWsConnection {
    public $sent_messages = [];
    public function send($message) {
        $decoded = json_decode($message, true);
        $this->sent_messages[] = (json_last_error() === JSON_ERROR_NONE) ? $decoded : $message;
        return null;
    }
    public function close($code = 1000, $reason = '') { return null; }
    public function on($event, $listener) { return null; }
    public function removeListener($event, $listener) { return null; }
}

function setup_ws_mock_transport($exchange, $url) {
    $client = $exchange->client($url);
    $client->connecting = true;
    $client->connection = new FakeWsConnection();
    $client->connected->resolve($url);
    return $exchange;
}
function inject_ws_message($exchange, $url, $message) { $exchange->route_message($exchange->client($url), $message); }
function get_ws_sent_messages($exchange, $url) { return $exchange->client($url)->connection->sent_messages; }
function ws_client_has_pending_futures($exchange, $url) { return count($exchange->client($url)->futures) > 0; }

$ws_completed_tests = [];
function mark_ws_test_completed($exchange, $url) {
    global $ws_completed_tests;
    $ws_completed_tests[spl_object_id($exchange->client($url))] = true;
}
function is_ws_test_completed($exchange, $url) {
    global $ws_completed_tests;
    return isset($ws_completed_tests[spl_object_id($exchange->client($url))]);
}
function reject_pending_ws_futures($exchange, $url) {
    $client = $exchange->client($url);
    foreach (array_keys($client->futures) as $message_hash) {
        $client->reject(new \ccxt\ExchangeError('static ws test: the injected messages did not resolve the watch future'), $message_hash);
    }
}
