<?php
namespace ccxt;

use React\Socket\{ConnectionInterface, SocketServer};
use Ratchet\Client\Connector as WebSocketConnector;
use function React\Async\await;

// Verify async exchange connections set tcp_nodelay (avoids Nagle delay after TLS 1.3).
function probe_tcp_connection($connector, $uri, $read_kernel = false, $label = '') {
    $conn = await($connector->connect($uri));
    try {
        $options = stream_context_get_options($conn->stream);
        $kernel = null;
        if ($read_kernel && function_exists('socket_import_stream') && defined('SOL_TCP') && defined('TCP_NODELAY')) {
            $socket = socket_import_stream($conn->stream);
            assert($socket !== false, $label . ' socket_import_stream failed');
            $kernel = socket_get_option($socket, \SOL_TCP, \TCP_NODELAY);
        }
        return [$options, $kernel];
    } finally {
        $conn->close();
    }
}

function assert_tcp_no_delay($connector, $uri, $label) {
    [$options, $kernel] = probe_tcp_connection($connector, $uri, true, $label);
    assert(($options['socket']['tcp_nodelay'] ?? false) === true, $label . ' connection is opened without tcp_nodelay');
    if ($kernel !== null) {
        assert(is_int($kernel) && $kernel !== 0, $label . ' socket does not have TCP_NODELAY');
    }
}

function check_exchange_tcp_no_delay($exchange, $uri) {
    $proxy = str_replace('tcp://', 'http://', $uri);
    $target = 'tcp://example.com:80';
    assert_tcp_no_delay($exchange->default_connector, $uri, 'http');
    assert_tcp_no_delay($exchange->setProxyAgents($proxy, null, null), $target, 'httpProxy');
    assert_tcp_no_delay($exchange->setProxyAgents(null, $proxy . '/', null), $target, 'httpsProxy');
    $inner = new \ReflectionProperty(WebSocketConnector::class, '_connector');
    foreach ([[null, null, 'ws://127.0.0.1/direct', $uri, 'websocket'], ['wsProxy', $proxy, 'ws://127.0.0.1/proxy', $target, 'wsProxy'], ['wssProxy', $proxy . '/wss', 'wss://127.0.0.1/wssproxy', $target, 'wssProxy']] as [$prop, $val, $wsUrl, $dest, $label]) {
        if ($prop !== null) { $exchange->$prop = $val; }
        assert_tcp_no_delay($inner->getValue($exchange->client($wsUrl)->connector), $dest, $label);
        if ($prop !== null) { $exchange->$prop = null; }
    }
    [$options] = probe_tcp_connection($exchange->create_connector(['tcp' => ['bindto' => '127.0.0.1:0']]), $uri);
    assert($options['socket'] === ['tcp_nodelay' => true, 'bindto' => '127.0.0.1:0'], 'the tcp options of the caller are not kept alongside tcp_nodelay');
    [$optout_options, $optout_kernel] = probe_tcp_connection($exchange->create_connector(['tcp' => ['tcp_nodelay' => false]]), $uri, true, 'opt-out');
    assert(($optout_options['socket']['tcp_nodelay'] ?? null) === false, 'caller tcp_nodelay => false override was not respected');
    if ($optout_kernel !== null) {
        assert($optout_kernel === 0, 'caller tcp_nodelay => false socket still has TCP_NODELAY enabled');
    }
}

function check_exchange_tls_options($exchange, $uri) {
    $inner = new \ReflectionProperty(WebSocketConnector::class, '_connector');
    $connectors = ['https' => $exchange->default_connector, 'secure websocket' => $inner->getValue($exchange->client('wss://127.0.0.1/tls')->connector)];
    foreach ($connectors as $label => $connector) {
        if (!$exchange->validateServerSsl) {
            [$options] = probe_tcp_connection($connector, $uri);
            assert(($options['socket']['tcp_nodelay'] ?? false) === true, $label . ' connection lost tcp_nodelay');
            continue;
        }
        $error = null;
        try {
            await($connector->connect($uri))->close();
        } catch (\RuntimeException $e) {
            $error = $e->getMessage();
        }
        assert($error !== null && str_contains($error, 'certificate verify failed'), $label . ' connection must reject a self-signed certificate, got: ' . ($error ?? 'a connection'));
    }
}

function test_tcp_no_delay() {
    $certs = __DIR__ . '/../../../../ts/src/test/static/ssl-server/';
    $tls_server = new SocketServer('tls://127.0.0.1:0', ['tls' => ['local_cert' => $certs . 'cert.pem', 'local_pk' => $certs . 'key.pem']]);
    $server = new SocketServer('127.0.0.1:0');
    $server->on('connection', fn(ConnectionInterface $c) => $c->on('data', fn() => $c->write("HTTP/1.1 200 OK\r\n\r\n")));
    try {
        foreach ([true, false] as $validate) {
            $exchange = new async\Exchange(['id' => 'sampleexchange', 'validateServerSsl' => $validate]);
            check_exchange_tls_options($exchange, $tls_server->getAddress());
            check_exchange_tcp_no_delay($exchange, $server->getAddress());
            $exchange->close();
        }
        $flipped = new async\Exchange(['id' => 'sampleexchange', 'validateServerSsl' => true]);
        $flipped->validateServerSsl = false;
        $rebuilt = $flipped->ensure_default_connector();
        assert_tcp_no_delay($rebuilt, $server->getAddress(), 'rebuilt http');
        [$tls_opts] = probe_tcp_connection($rebuilt, $tls_server->getAddress());
        assert(($tls_opts['socket']['tcp_nodelay'] ?? false) === true, 'rebuilt https connection lost tcp_nodelay');
        $flipped->close();
    } finally {
        $tls_server->close();
        $server->close();
    }
}
