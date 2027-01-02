using System.Collections.Concurrent;
using System.Net;
using System.Net.WebSockets;
using System.Text;
using ccxt;

namespace Tests;

public partial class BaseTest
{
    private sealed class WsProbeServer : IDisposable
    {
        public readonly string url;
        public volatile WebSocket? serverSide;
        public volatile bool sawClose, streamAfterTimeout;
        public volatile int framesSentAfterTimeout;
        private readonly HttpListener listener = new();
        private readonly CancellationTokenSource cts = new();
        private readonly TaskCompletionSource<WebSocket> accepted = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private volatile bool disposed;
        public Task<WebSocket> Accepted => accepted.Task;

        public WsProbeServer(bool keepAliveLoop = false)
        {
            var port = FreePort();
            url = $"ws://127.0.0.1:{port}/";
            listener.Prefixes.Add($"http://127.0.0.1:{port}/");
            listener.Start();
            _ = Task.Run(() => Serve(keepAliveLoop));
        }

        private async Task Serve(bool keepAliveLoop)
        {
            try
            {
                var ctx = await listener.GetContextAsync();
                if (!ctx.Request.IsWebSocketRequest) { ctx.Response.StatusCode = 400; ctx.Response.Close(); return; }
                var ws = (await ctx.AcceptWebSocketAsync(null)).WebSocket;
                serverSide = ws;
                accepted.TrySetResult(ws);
                if (!keepAliveLoop) return;
                _ = Task.Run(async () =>
                {
                    while (!cts.IsCancellationRequested)
                    {
                        await Task.Delay(10);
                        if (streamAfterTimeout && ws.State == WebSocketState.Open)
                            try { await ws.SendAsync(Encoding.UTF8.GetBytes("{\"tick\":1}"), WebSocketMessageType.Text, true, cts.Token); framesSentAfterTimeout++; } catch { }
                    }
                });
                var buf = new byte[4096];
                while (ws.State is WebSocketState.Open or WebSocketState.CloseReceived)
                {
                    var res = await ws.ReceiveAsync(new ArraySegment<byte>(buf), cts.Token);
                    if (res.MessageType == WebSocketMessageType.Close)
                    {
                        sawClose = true;
                        await ws.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, string.Empty, CancellationToken.None);
                        break;
                    }
                }
            }
            catch (HttpListenerException) when (disposed) { accepted.TrySetCanceled(); }
            catch { }
        }

        public void Dispose()
        {
            disposed = true;
            cts.Cancel();
            try { serverSide?.Abort(); } catch { }
            try { listener.Stop(); } catch { }
        }
    }

    async public Task testWsClientConnectPublishesReadyState()
    {
        var client = new BaseExchange.WebSocketClient("ws://localhost:1234", null, (c, m) => { });
        client.keepAlive = null;
        var observed = client.connected.Task.ContinueWith(_ => (client.isConnected, client.connectionEstablished),
            CancellationToken.None, TaskContinuationOptions.ExecuteSynchronously, TaskScheduler.Default);
        try
        {
            client.onOpen();
            var (connected, established) = await observed;
            Assert(connected && established != null, "connect completion must publish isConnected and connectionEstablished before continuations");
        }
        finally { client.isConnected = false; client.webSocket.Dispose(); }
    }

    async public Task testWsClientKeepAliveTimeoutClosesTheSocket()
    {
        using var server = new WsProbeServer(true);
        var errors = new ConcurrentQueue<object>();
        int closes = 0, handled = 0, ticks = 0;
        var setupTicks = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        var client = new BaseExchange.WebSocketClient(server.url, null, (c, m) => Interlocked.Increment(ref handled),
            c => { if (Interlocked.Increment(ref ticks) >= 5) setupTicks.TrySetResult(true); return null; },
            (c, e) => Interlocked.Increment(ref closes), (c, e) => { errors.Enqueue(e); c.reject(e); }, false, 50);
        var timeoutMisses = client.maxPingPongMisses;
        client.maxPingPongMisses = int.MaxValue;
        var pending = client.future("probe");
        await client.connect().WaitAsync(TimeSpan.FromSeconds(3));
        await WaitUntil(() => server.serverSide?.State == WebSocketState.Open, 3000, "the server to accept the socket");
        await setupTicks.Task.WaitAsync(TimeSpan.FromSeconds(3));
        Assert(client.webSocket.State == WebSocketState.Open && client.isConnected, "precondition: client socket must be open and connected");
        client.lastPong = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() - 50 * timeoutMisses - 1000;
        client.maxPingPongMisses = timeoutMisses;
        await WaitUntil(() => errors.Count > 0, 3000, "the keepalive timeout to fire");
        Assert(errors.TryPeek(out var first) && first is RequestTimeout, "keepalive death must be RequestTimeout, got " + (first?.GetType()?.Name ?? "null"));
        await WaitUntil(() => pending.task.IsCompleted, 1000, "the pending future to settle");
        Assert(pending.task.IsFaulted && pending.task.Exception?.InnerException is RequestTimeout, "pending future must be rejected with RequestTimeout");
        await WaitUntil(() => client.webSocket.State != WebSocketState.Open, 3000, "client socket to leave OPEN state (still " + client.webSocket.State + ")");
        await WaitUntil(() => server.sawClose, 3000, "the server to receive the client's close frame");
        var handledAtTimeout = handled;
        server.streamAfterTimeout = true;
        await Task.Delay(300);
        Assert(handled == handledAtTimeout, "torn-down client must not dispatch frames, saw " + (handled - handledAtTimeout));
        Assert(server.framesSentAfterTimeout == 0, "venue must not push frames into closed socket, sent " + server.framesSentAfterTimeout);
    }

    async public Task testWsClientKeepAliveHealthyPeerKeepsTheSocket()
    {
        using var server = new WsProbeServer(true);
        object? captured = null;
        var client = new BaseExchange.WebSocketClient(server.url, null, (c, m) => { }, null, (c, e) => { }, (c, e) => { captured = e; }, false, 50);
        await client.connect().WaitAsync(TimeSpan.FromSeconds(3));
        await WaitUntil(() => server.serverSide?.State == WebSocketState.Open, 3000, "the server to accept the socket");
        server.streamAfterTimeout = true;
        client.maxPingPongMisses = 2;
        await Task.Delay(500);
        Assert(captured == null, "socket with inbound frames must never be killed, got " + (captured?.GetType()?.Name ?? "null"));
        Assert(client.webSocket.State == WebSocketState.Open && !server.sawClose, "healthy socket must stay OPEN with no close frame");
        await client.Close();
    }

    private sealed class ThrowingOnErrorExchange : ccxt.pro.binance
    {
        public bool callBase;
        public int calls;
        public override void onError(WebSocketClient client, object error = null)
        {
            Interlocked.Increment(ref calls);
            if (callBase) base.onError(client, error);
            throw new Exception("onError override threw");
        }
    }

    async Task testWsClientPingLoopErrors()
    {
        foreach (var callBase in new[] { false, true })
        {
            var exchange = new ThrowingOnErrorExchange { callBase = callBase };
            var direct = exchange.client("wss://test.ccxt.com/29412-direct");
            direct.subscriptions["orders"] = true;
            var directPending = direct.future("orders::BTC/USDT");
            direct.onError(new NetworkError("receive failed"));
            Assert(directPending.task.IsFaulted && directPending.task.Exception?.InnerException is NetworkError, "direct onError must reject pending future");
            Assert(direct.subscriptions.Count == 0 && direct.error is NetworkError && !exchange.clients.Values.Contains(direct), "direct onError must clear, mark error, and unregister");
            var nextDirect = exchange.client(direct.url);
            Assert(!ReferenceEquals(nextDirect, direct) && nextDirect.error == null, "next watch must get a fresh client");

            var pingClient = exchange.client("wss://test.ccxt.com/29412-ping");
            var pingPending = pingClient.future("trade::BTC/USDT");
            pingClient.keepAlive = 50;
            pingClient.ping = _ => throw new NetworkError("ping send failed");
            pingClient.isConnected = true;
            await pingClient.PingLoop().WaitAsync(TimeSpan.FromSeconds(5));
            Assert(pingPending.task.IsFaulted && pingPending.task.Exception?.InnerException is NetworkError, "PingLoop error must reject pending future");
            Assert(pingClient.error is NetworkError && !pingClient.isConnected && !exchange.clients.Values.Contains(pingClient), "PingLoop error must retire, disconnect, and unregister");
            var nextPing = exchange.client(pingClient.url);
            Assert(!ReferenceEquals(nextPing, pingClient) && nextPing.error == null, "next watch after PingLoop error must get a fresh client");
            Assert(exchange.calls == 2, "onError override must run once per client, ran " + exchange.calls);
        }

        using var server = new WsProbeServer(true);
        var callbacks = 0;
        var client = new BaseExchange.WebSocketClient(server.url, null, (c, m) => { }, c => null, (c, e) => { },
            (c, e) => { Interlocked.Increment(ref callbacks); throw new Exception("onError callback threw"); }, false, 50);
        var timeoutMisses = client.maxPingPongMisses;
        client.maxPingPongMisses = int.MaxValue;
        var pending = client.future("probe");
        await client.connect().WaitAsync(TimeSpan.FromSeconds(3));
        await WaitUntil(() => server.serverSide?.State == WebSocketState.Open, 3000, "the server to accept the socket");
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
