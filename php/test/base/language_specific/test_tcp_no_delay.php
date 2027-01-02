<?php
namespace ccxt;

use React\Socket\ConnectionInterface;
use React\Socket\SocketServer;
use Ratchet\Client\Connector as WebSocketConnector;
use function React\Async\await;

// the connections of the async exchange must have Nagle's algorithm off, with it on the first request
// after a TLS 1.3 handshake is held until the server has acknowledged the handshake (one round trip).
// The option is read back, no time is measured.

function assert_tcp_no_delay($connector, $uri, $label) {
    $connection = await($connector->connect($uri));
    try {
        $options = stream_context_get_options($connection->stream);
        $kernel = null;
        if (function_exists('socket_import_stream') && defined('SOL_TCP') && defined('TCP_NODELAY')) { // ext-sockets is optional
            $socket = socket_import_stream($connection->stream);
            assert($socket !== false, $label . ' socket_import_stream failed');
            $kernel = socket_get_option($socket, \SOL_TCP, \TCP_NODELAY);
        }
    } finally {
        $connection->close();
    }
    assert(($options['socket']['tcp_nodelay'] ?? false) === true, $label . ' connection is opened without tcp_nodelay');
    if ($kernel !== null) {
        assert(is_int($kernel) && $kernel !== 0, $label . ' socket does not have TCP_NODELAY');
    }
}

function check_exchange_tcp_no_delay($exchange, $uri) {
    $proxy = str_replace('tcp://', 'http://', $uri);
    $target = 'tcp://example.com:80'; // only named to the proxy
    assert_tcp_no_delay($exchange->default_connector, $uri, 'http');
    assert_tcp_no_delay($exchange->setProxyAgents($proxy, null, null), $target, 'httpProxy');
    assert_tcp_no_delay($exchange->setProxyAgents(null, $proxy . '/', null), $target, 'httpsProxy'); // the slash: connectors are cached by url
    $inner = new \ReflectionProperty(WebSocketConnector::class, '_connector');
    assert_tcp_no_delay($inner->getValue($exchange->client('ws://127.0.0.1/direct')->connector), $uri, 'websocket');
    $exchange->wsProxy = $proxy;
    assert_tcp_no_delay($inner->getValue($exchange->client('ws://127.0.0.1/proxy')->connector), $target, 'wsProxy');
    $exchange->wsProxy = null;
    $exchange->wssProxy = $proxy . '/wss';
    assert_tcp_no_delay($inner->getValue($exchange->client('wss://127.0.0.1/wssproxy')->connector), $target, 'wssProxy');
    $exchange->wssProxy = null;
    // caller tcp options merge with the tcp_nodelay default; explicit false disables it (negative control)
    $connection = await($exchange->create_connector(array('tcp' => array('bindto' => '127.0.0.1:0')))->connect($uri));
    try {
        $options = stream_context_get_options($connection->stream);
    } finally {
        $connection->close();
    }
    assert($options['socket'] === array('tcp_nodelay' => true, 'bindto' => '127.0.0.1:0'), 'the tcp options of the caller are not kept alongside tcp_nodelay');
    $optout = await($exchange->create_connector(array('tcp' => array('tcp_nodelay' => false)))->connect($uri));
    try {
        $optout_options = stream_context_get_options($optout->stream);
        $optout_kernel = null;
        if (function_exists('socket_import_stream') && defined('SOL_TCP') && defined('TCP_NODELAY')) {
            $optout_socket = socket_import_stream($optout->stream);
            assert($optout_socket !== false, 'opt-out socket_import_stream failed');
            $optout_kernel = socket_get_option($optout_socket, \SOL_TCP, \TCP_NODELAY);
        }
    } finally {
        $optout->close();
    }
    assert(($optout_options['socket']['tcp_nodelay'] ?? null) === false, 'caller tcp_nodelay => false override was not respected');
    if ($optout_kernel !== null) {
        assert($optout_kernel === 0, 'caller tcp_nodelay => false socket still has TCP_NODELAY enabled');
    }
}

// the tls options are merged next to the tcp ones and must not get lost: the self-signed certificate
// of the local server is accepted only with validateServerSsl = false
function check_exchange_tls_options($exchange, $uri) {
    $inner = new \ReflectionProperty(WebSocketConnector::class, '_connector');
    $connectors = array(
        'https' => $exchange->default_connector,
        'secure websocket' => $inner->getValue($exchange->client('wss://127.0.0.1/tls')->connector),
    );
    foreach ($connectors as $label => $connector) {
        if (!$exchange->validateServerSsl) {
            $connection = await($connector->connect($uri)); // throws when the certificate is checked
            try {
                $options = stream_context_get_options($connection->stream);
            } finally {
                $connection->close();
            }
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
    $certificates = __DIR__ . '/../../../../ts/src/test/static/ssl-server/';
    $tls_server = new SocketServer('tls://127.0.0.1:0', array('tls' => array(
        'local_cert' => $certificates . 'cert.pem',
        'local_pk' => $certificates . 'key.pem',
    )));
    $server = new SocketServer('127.0.0.1:0');
    $server->on('connection', function (ConnectionInterface $connection) {
        // only a proxy client sends something here
        $connection->on('data', function () use ($connection) {
            $connection->write("HTTP/1.1 200 OK\r\n\r\n");
        });
    });
    try {
        foreach (array(true, false) as $validate) {
            $exchange = new async\Exchange(array('id' => 'sampleexchange', 'validateServerSsl' => $validate));
            check_exchange_tls_options($exchange, $tls_server->getAddress());
            check_exchange_tcp_no_delay($exchange, $server->getAddress());
            $exchange->close();
        }
        // flipping validateServerSsl after construction rebuilds default_connector with both tls and tcp_nodelay
        $flipped = new async\Exchange(array('id' => 'sampleexchange', 'validateServerSsl' => true));
        $flipped->validateServerSsl = false;
        $rebuilt = $flipped->ensure_default_connector();
        assert_tcp_no_delay($rebuilt, $server->getAddress(), 'rebuilt http');
        $tls_conn = await($rebuilt->connect($tls_server->getAddress()));
        try {
            $tls_opts = stream_context_get_options($tls_conn->stream);
        } finally {
            $tls_conn->close();
        }
        assert(($tls_opts['socket']['tcp_nodelay'] ?? false) === true, 'rebuilt https connection lost tcp_nodelay');
        $flipped->close();
    } finally {
        $tls_server->close();
        $server->close(); // a failed test must not keep the event loop alive
    }
}
