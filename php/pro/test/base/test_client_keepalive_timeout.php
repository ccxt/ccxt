<?php
namespace ccxt\pro;

// Hand-written PHP regression test for Client::on_ping_interval socket teardown.
include_once __DIR__ . '/../../../../ccxt.php';

use React\EventLoop\Loop;
use React\Socket\{SocketServer, ConnectionInterface};
use Ratchet\RFC6455\Handshake\{ServerNegotiator, RequestVerifier};
use Ratchet\RFC6455\Messaging\{MessageBuffer, CloseFrameChecker, Frame};
use GuzzleHttp\Psr7\{Message as Psr7Message, HttpFactory};
use ccxt\RequestTimeout;

function keepalive_check($condition, $message) {
    if (!$condition) {
        throw new \Exception('php Client keepalive timeout regression FAILED: ' . $message);
    }
}

class KeepAliveProbeServer {
    public $socket, $url, $connection = null;
    public $handshakes = 0, $pings = 0, $closeFrames = 0, $streamClosed = 0;

    public function __construct() {
        $this->socket = new SocketServer('127.0.0.1:0');
        $this->url = 'ws://' . substr($this->socket->getAddress(), strlen('tcp://'));
        $this->socket->on('connection', function (ConnectionInterface $conn) {
            $this->connection = $conn;
            $negotiator = new ServerNegotiator(new RequestVerifier(), new HttpFactory());
            $buffer = '';
            $handshaken = false;
            $streamer = null;
            $conn->on('data', function ($data) use ($conn, $negotiator, &$buffer, &$handshaken, &$streamer) {
                if ($handshaken) { $streamer->onData($data); return; }
                $buffer .= $data;
                if (!str_contains($buffer, "\r\n\r\n")) { return; }
                $conn->write(Psr7Message::toString($negotiator->handshake(Psr7Message::parseRequest($buffer))));
                $handshaken = true;
                $this->handshakes++;
                $streamer = new MessageBuffer(new CloseFrameChecker(), fn($m) => null, function ($frame) use ($conn) {
                    if ($frame->getOpcode() === Frame::OP_PING) {
                        $this->pings++;
                        $conn->write((new Frame($frame->getPayload(), true, Frame::OP_PONG))->getContents());
                    } elseif ($frame->getOpcode() === Frame::OP_CLOSE) {
                        $this->closeFrames++;
                        $conn->end((new Frame($frame->getPayload(), true, Frame::OP_CLOSE))->getContents());
                    }
                }, true);
            });
            $conn->on('close', function () { $this->streamClosed++; });
        });
    }
    public function stop() {
        if ($this->connection !== null) { $this->connection->close(); }
        $this->socket->close();
    }
}

function run_loop_for($seconds) {
    $done = false;
    Loop::addTimer($seconds, function () use (&$done) { $done = true; });
    while (!$done) {
        Loop::futureTick(fn() => Loop::stop());
        Loop::run();
    }
}

function make_keepalive_probe(&$errors, &$closes) {
    $server = new KeepAliveProbeServer();
    $noop = fn() => null;
    $client = new Client(
        $server->url, $noop,
        function ($c, $e) use (&$errors) { $errors[] = $e; },
        function ($c, $m) use (&$closes) { $closes[] = $m; },
        $noop, ['keepAlive' => 50, 'maxPingPongMisses' => 2, 'connectionTimeout' => 5000]
    );
    $client->set_ws_connector();
    return [$server, $client];
}

function test_ws_client_keepalive_timeout_closes_the_socket() {
    $errors = $closes = [];
    [$server, $client] = make_keepalive_probe($errors, $closes);
    $connected = false;
    $client->connect()->then(function () use (&$connected) { $connected = true; });
    run_loop_for(0.5);
    keepalive_check($connected, 'precondition: the client must connect to the local server');
    keepalive_check($server->handshakes === 1, 'precondition: one handshake');
    keepalive_check($client->connection !== null, 'precondition: client holds connection');
    keepalive_check(count($errors) === 0, 'precondition: no errors on healthy pings, got ' . count($errors));
    keepalive_check($server->pings > 0, 'precondition: client pinged and server answered');
    $client->lastPong = $client->milliseconds() - $client->keepAlive * $client->maxPingPongMisses - 1000;
    $rejectedWith = null;
    $client->future('probe')->then(null, function ($e) use (&$rejectedWith) { $rejectedWith = $e; });
    run_loop_for(0.5);
    keepalive_check($rejectedWith instanceof RequestTimeout, 'pending future rejected with RequestTimeout, got ' . (is_object($rejectedWith) ? get_class($rejectedWith) : var_export($rejectedWith, true)));
    keepalive_check(count($errors) === 1 && $errors[0] instanceof RequestTimeout, 'on_error raised once with RequestTimeout, got ' . count($errors));
    keepalive_check($server->closeFrames === 1, 'server received one close frame, got ' . $server->closeFrames);
    keepalive_check($server->streamClosed === 1, 'server saw connection end, got ' . $server->streamClosed);
    $pingsAtTeardown = $server->pings;
    run_loop_for(0.3);
    keepalive_check($server->pings === $pingsAtTeardown, 'keepalive scheduler cleared on teardown');
    keepalive_check(count($errors) === 1, 'no further error after teardown, got ' . count($errors));
    $server->stop();
}

function test_ws_client_keepalive_healthy_pong_keeps_the_socket() {
    $errors = $closes = [];
    [$server, $client] = make_keepalive_probe($errors, $closes);
    $client->connect();
    run_loop_for(0.3);
    keepalive_check($server->handshakes === 1, 'precondition: one handshake');
    run_loop_for(0.5);
    keepalive_check($server->pings >= 5, 'client keeps pinging, got ' . $server->pings);
    keepalive_check(count($errors) === 0, 'healthy socket stays open, got ' . count($errors) . ' error(s)');
    keepalive_check($server->closeFrames === 0, 'no close frame sent to healthy peer, got ' . $server->closeFrames);
    keepalive_check($client->error === null, 'no error recorded on healthy socket');
    $client->close();
    run_loop_for(0.2);
    $server->stop();
}

function test_ws_client_keepalive_timeout() {
    test_ws_client_keepalive_timeout_closes_the_socket();
    test_ws_client_keepalive_healthy_pong_keeps_the_socket();
}
