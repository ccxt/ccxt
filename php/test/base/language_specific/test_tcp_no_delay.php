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
    $options = stream_context_get_options($connection->stream);
    $socket = function_exists('socket_import_stream') ? socket_import_stream($connection->stream) : null; // ext-sockets is optional
    $kernel = $socket ? socket_get_option($socket, SOL_TCP, TCP_NODELAY) : 1;
    $connection->close();
    assert(($options['socket']['tcp_nodelay'] ?? false) === true, $label . ' connection is opened without tcp_nodelay');
    assert($kernel !== 0, $label . ' socket does not have TCP_NODELAY');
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
    // options given by the caller win over the defaults
    $connection = await($exchange->create_connector(array('tcp' => array('bindto' => '127.0.0.1:0')))->connect($uri));
    $options = stream_context_get_options($connection->stream);
    $connection->close();
    assert($options['socket'] === array('bindto' => '127.0.0.1:0'), 'the tcp options of the caller are not kept');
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
            await($connector->connect($uri))->close(); // throws when the certificate is checked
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
    } finally {
        $tls_server->close();
        $server->close(); // a failed test must not keep the event loop alive
    }
}
