using System.Net;
using System.Net.WebSockets;
using ccxt;

namespace Tests;

// native cs test, hand-written - pins the teardown half of the base keepalive:
// when WebSocketClient.PingLoop decides the peer is dead (lastPong older than
// keepAlive * maxPingPongMisses) it must not only raise RequestTimeout and
// leave the loop, it must close the socket. before this test the timeout left
// the ClientWebSocket OPEN: onError rejected the futures and the exchange
// dropped the client from its registry, the next watch call dialed a
// replacement, and the abandoned socket's Receiving task kept pulling frames
// and dispatching them into the shared caches next to the new one.
// ts/src/base/ws/Client.ts got the same fix in ccxt/ccxt#30293 and flagged
// this client (hand-written, not transpiled) as carrying the same gap.
//
// a local HttpListener websocket server stands in for the venue so the test is
// offline; keepAlive is small so the loop ticks within the test. Setup is
// protected from that deadline; after readiness and future registration,
// lastPong is pinned in the past so the next tick trips the timeout.

public partial class BaseTest
{
    async public Task testWsClientConnectPublishesReadyState()
    {
        var client = new BaseExchange.WebSocketClient("ws://localhost:1234", null, (c, m) => { });
        client.keepAlive = null;
        // connect() returns this task. Capture state in an inline continuation:
        // inspecting it only after onOpen returns would miss premature publication.
        var observed = client.connected.Task.ContinueWith(
            _ => (client.isConnected, client.connectionEstablished),
            CancellationToken.None, TaskContinuationOptions.ExecuteSynchronously, TaskScheduler.Default);
        try
        {
            client.onOpen();
            var (connected, established) = await observed;
            Assert(connected, "connect completion must publish isConnected before running continuations");
            Assert(established != null, "connect completion must publish connectionEstablished before running continuations");
        }
        finally
        {
            client.isConnected = false;
            client.webSocket.Dispose();
        }
    }

    // one-connection websocket server: accepts the upgrade, then sits in a
    // receive loop so it observes the client's close handshake (if any)
    private sealed class KeepAliveProbeServer : IDisposable
    {
        public readonly string url;
        public volatile WebSocket? serverSide;
        public volatile bool sawClose = false;
        public volatile int framesSentAfterTimeout = 0;
        private readonly HttpListener listener = new HttpListener();
        private readonly CancellationTokenSource cts = new CancellationTokenSource();
        public volatile bool streamAfterTimeout = false;

        public KeepAliveProbeServer()
        {
            var port = FreePort();
            this.url = "ws://127.0.0.1:" + port + "/";
            this.listener.Prefixes.Add("http://127.0.0.1:" + port + "/");
            this.listener.Start();
            _ = Task.Run(this.Serve);
        }

        private static int FreePort()
        {
            var probe = new System.Net.Sockets.TcpListener(IPAddress.Loopback, 0);
            probe.Start();
            var port = ((IPEndPoint)probe.LocalEndpoint).Port;
            probe.Stop();
            return port;
        }

        private async Task Serve()
        {
            try
            {
                var context = await this.listener.GetContextAsync();
                if (!context.Request.IsWebSocketRequest)
                {
                    context.Response.StatusCode = 400;
                    context.Response.Close();
                    return;
                }
                var wsContext = await context.AcceptWebSocketAsync(null);
                this.serverSide = wsContext.WebSocket;
                var buffer = new byte[4096];
                // a venue keeps streaming whether or not the client thinks the
                // connection is dead: after the timeout is armed, push frames
                // and count how many the client's Receiving task still takes
                _ = Task.Run(async () =>
                {
                    while (!this.cts.IsCancellationRequested)
                    {
                        await Task.Delay(10);
                        if (this.streamAfterTimeout && this.serverSide.State == WebSocketState.Open)
                        {
                            try
                            {
                                await this.serverSide.SendAsync(System.Text.Encoding.UTF8.GetBytes("{\"tick\":1}"), WebSocketMessageType.Text, true, this.cts.Token);
                                this.framesSentAfterTimeout++;
                            }
                            catch (Exception) { }
                        }
                    }
                });
                while (this.serverSide.State == WebSocketState.Open || this.serverSide.State == WebSocketState.CloseReceived)
                {
                    var result = await this.serverSide.ReceiveAsync(new ArraySegment<byte>(buffer), this.cts.Token);
                    if (result.MessageType == WebSocketMessageType.Close)
                    {
                        this.sawClose = true;
                        await this.serverSide.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, string.Empty, CancellationToken.None);
                        break;
                    }
                }
            }
            catch (Exception) { }
        }

        public void Dispose()
        {
            this.cts.Cancel();
            try { this.serverSide?.Abort(); } catch (Exception) { }
            try { this.listener.Stop(); } catch (Exception) { }
        }
    }

    private static async Task WaitUntil(Func<bool> condition, int timeoutMs, string what)
    {
        var deadline = DateTime.UtcNow.AddMilliseconds(timeoutMs);
        while (!condition())
        {
            if (DateTime.UtcNow > deadline)
            {
                throw new Exception("timed out waiting for: " + what);
            }
            await Task.Delay(20);
        }
    }

    async public Task testWsClientKeepAliveTimeoutClosesTheSocket()
    {
        using var server = new KeepAliveProbeServer();
        var errors = new System.Collections.Concurrent.ConcurrentQueue<object>();
        var closes = 0;
        var handled = 0;
        var setupTicks = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        var ticks = 0;
        // the error delegate mirrors what the exchange bridge does on onError
        // (Exchange.WsBridge.CleanupClients -> rejectFutures): reject every
        // pending future with the error
        var client = new BaseExchange.WebSocketClient(server.url, null, (c, m) => { Interlocked.Increment(ref handled); }, (c) =>
        {
            if (Interlocked.Increment(ref ticks) >= 5) setupTicks.TrySetResult(true);
            return null;
        }, (c, e) => { Interlocked.Increment(ref closes); }, (c, e) => { errors.Enqueue(e); c.reject(e); }, false, 50);
        var timeoutMisses = client.maxPingPongMisses;
        // Do not arm the short deadline until both ends and the pending future
        // are ready. Let setup span five real ticks (longer than the normal
        // three-miss window), so scheduler delays cannot kill the precondition.
        client.maxPingPongMisses = int.MaxValue;
        var pending = client.future("probe");
        await client.connect().WaitAsync(TimeSpan.FromSeconds(3));
        await WaitUntil(() => server.serverSide != null && server.serverSide.State == WebSocketState.Open, 3000, "the server to accept the socket");
        await setupTicks.Task.WaitAsync(TimeSpan.FromSeconds(3));
        Assert(client.webSocket.State == WebSocketState.Open, "precondition: the client socket must be open");
        Assert(client.isConnected, "precondition: the client must report connected");
        // pin liveness in the past so the next keepalive tick trips the timeout
        client.lastPong = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() - 50 * timeoutMisses - 1000;
        client.maxPingPongMisses = timeoutMisses;
        await WaitUntil(() => errors.Count > 0, 3000, "the keepalive timeout to fire");
        Assert(errors.TryPeek(out var first), "the keepalive timeout must report an error");
        Assert(first is RequestTimeout, "the keepalive death must be a RequestTimeout, got " + (first?.GetType()?.Name ?? "null"));
        await WaitUntil(() => pending.task.IsCompleted, 1000, "the pending future to settle");
        Assert(pending.task.IsFaulted, "the pending future must be rejected by the timeout");
        Assert(pending.task.Exception?.InnerException is RequestTimeout, "the pending future must retain the RequestTimeout cause");
        // the socket must not stay open after the timeout
        await WaitUntil(() => client.webSocket.State != WebSocketState.Open, 3000, "the client socket to leave the OPEN state (still " + client.webSocket.State + ")");
        await WaitUntil(() => server.sawClose, 3000, "the server to receive the client's close frame");
        Assert(server.sawClose, "the server side must see the close");
        // and a venue that keeps streaming must not reach the exchange through
        // the torn-down client: no frame dispatched after the timeout
        var handledAtTimeout = handled;
        server.streamAfterTimeout = true;
        await Task.Delay(300);
        Assert(handled == handledAtTimeout, "a torn-down client must not dispatch frames into handleMessage, saw " + (handled - handledAtTimeout) + " after the timeout");
        Assert(server.framesSentAfterTimeout == 0, "the venue must not be able to push frames into a closed socket, sent " + server.framesSentAfterTimeout);
    }

    async public Task testWsClientKeepAliveHealthyPeerKeepsTheSocket()
    {
        // the guard: a socket whose frames keep flowing must not be closed by
        // the same tick
        using var server = new KeepAliveProbeServer();
        object? captured = null;
        var client = new BaseExchange.WebSocketClient(server.url, null, (c, m) => { }, null, (c, e) => { }, (c, e) => { captured = e; }, false, 50);
        await client.connect().WaitAsync(TimeSpan.FromSeconds(3));
        await WaitUntil(() => server.serverSide != null && server.serverSide.State == WebSocketState.Open, 3000, "the server to accept the socket");
        server.streamAfterTimeout = true; // frames every 10 ms, well inside the 100 ms kill window (keepAlive 50 x 2 misses)
        client.maxPingPongMisses = 2;
        await Task.Delay(500);
        Assert(captured == null, "a socket with inbound frames must never be killed by the keepalive, got " + (captured?.GetType()?.Name ?? "null"));
        Assert(client.webSocket.State == WebSocketState.Open, "a healthy socket must stay OPEN across several keepalive ticks, got " + client.webSocket.State);
        Assert(!server.sawClose, "no close frame may be sent to a healthy peer");
        await client.Close();
    }

    private sealed class ThrowingOnErrorExchange : ccxt.pro.binance
    {
        public bool callBase;
        public int calls;
        public override void onError(WebSocketClient client, object error = null)
        {
            Interlocked.Increment(ref this.calls);
            if (this.callBase) base.onError(client, error);
            throw new Exception("onError override threw");
        }
    }

    async Task testWsClientPingLoopErrors()
    {
        // Direct client.onError and PingLoop failures must contain throwing overrides and still unregister the client (#29412).
        foreach (var callBase in new[] { false, true })
        {
            var exchange = new ThrowingOnErrorExchange { callBase = callBase };
            var direct = exchange.client("wss://test.ccxt.com/29412-direct");
            direct.subscriptions["orders"] = true;
            var directPending = direct.future("orders::BTC/USDT");
            direct.onError(new NetworkError("receive failed"));
            Assert(directPending.task.IsFaulted && directPending.task.Exception?.InnerException is NetworkError, "direct onError must reject pending future");
            Assert(direct.subscriptions.Count == 0 && direct.error is NetworkError, "direct onError must clear subscriptions and keep error");
            Assert(!exchange.clients.Values.Contains(direct), "direct onError must unregister dead client");
            var nextDirect = exchange.client(direct.url);
            Assert(!ReferenceEquals(nextDirect, direct) && nextDirect.error == null, "next watch must get a fresh client");

            var pingClient = exchange.client("wss://test.ccxt.com/29412-ping");
            var pingPending = pingClient.future("trade::BTC/USDT");
            pingClient.keepAlive = 50;
            pingClient.ping = (c) => throw new NetworkError("ping send failed");
            pingClient.isConnected = true;
            await pingClient.PingLoop().WaitAsync(TimeSpan.FromSeconds(5));
            Assert(pingPending.task.IsFaulted && pingPending.task.Exception?.InnerException is NetworkError, "PingLoop error must reject pending future");
            Assert(pingClient.error is NetworkError && !pingClient.isConnected, "PingLoop error must retire and disconnect client");
            Assert(!exchange.clients.Values.Contains(pingClient), "PingLoop error must unregister dead client");
            var nextPing = exchange.client(pingClient.url);
            Assert(!ReferenceEquals(nextPing, pingClient) && nextPing.error == null, "next watch after PingLoop error must get a fresh client");
            Assert(exchange.calls == 2, "onError override must run once per client, ran " + exchange.calls);
        }

        // Keepalive timeout with a throwing callback must still close the socket.
        using var server = new KeepAliveProbeServer();
        var callbacks = 0;
        var client = new BaseExchange.WebSocketClient(server.url, null, (c, m) => { }, (c) => null, (c, e) => { }, (c, e) => { Interlocked.Increment(ref callbacks); throw new Exception("onError callback threw"); }, false, 50);
        var timeoutMisses = client.maxPingPongMisses;
        client.maxPingPongMisses = int.MaxValue;
        var pending = client.future("probe");
        await client.connect().WaitAsync(TimeSpan.FromSeconds(3));
        await WaitUntil(() => server.serverSide != null && server.serverSide.State == WebSocketState.Open, 3000, "the server to accept the socket");
        client.lastPong = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() - 50 * timeoutMisses - 1000;
        client.maxPingPongMisses = timeoutMisses;
        await WaitUntil(() => pending.task.IsCompleted, 3000, "the keepalive timeout to reject the pending future");
        Assert(pending.task.Exception?.InnerException is RequestTimeout, "keepalive timeout must reject with RequestTimeout");
        await WaitUntil(() => server.sawClose, 3000, "the server to receive the client's close frame");
        Assert(callbacks == 1, "onError callback must run once, ran " + callbacks);
    }

    async public Task testWsClientKeepAliveTimeout()
    {
        await testWsClientConnectPublishesReadyState();
        await testWsClientKeepAliveTimeoutClosesTheSocket();
        await testWsClientKeepAliveHealthyPeerKeepsTheSocket();
        await testWsClientPingLoopErrors();
    }
}
