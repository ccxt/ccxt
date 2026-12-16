using System.Net.WebSockets;
using System.Text;
using ccxt;

namespace Tests;

public partial class BaseTest
{
    private static Task sendWsSequence(WebSocket socket, int seq)
    {
        var bytes = Encoding.UTF8.GetBytes($"{{\"seq\":{seq}}}");
        return socket.SendAsync(new ArraySegment<byte>(bytes), WebSocketMessageType.Text, true, CancellationToken.None);
    }

    public async Task testWsClientDrainsInboundBurstBeforeSettling()
    {
        using var server = new BackoffProbeServer();
        var timeout = TimeSpan.FromSeconds(5);
        var frame0Entered = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        var drained = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        using var releaseFrame0 = new ManualResetEventSlim();
        using var consumerWoke = new ManualResetEventSlim();
        var seen = new List<int>();
        int latest = 0;
        var client = new BaseExchange.WebSocketClient(server.url, null, (c, message) =>
        {
            int seq = Convert.ToInt32(((Dictionary<string, object>)message)["seq"]);
            seen.Add(seq);
            if (seq == 0)
            {
                frame0Entered.TrySetResult(true);
                if (!releaseFrame0.Wait(timeout))
                {
                    drained.TrySetException(new TimeoutException("Timed out waiting to release frame 0"));
                }
                return;
            }
            Volatile.Write(ref latest, seq);
            c.resolve(seq, "book");
            if (seq == 2)
            {
                // Give a prematurely woken consumer time to observe the partial burst.
                consumerWoke.Wait(50);
            }
            if (seq == 50)
            {
                drained.TrySetResult(true);
            }
        });
        client.keepAlive = null;

        async Task<int> observeBook()
        {
            await client.future("book");
            int observedLatest = Volatile.Read(ref latest);
            consumerWoke.Set();
            return observedLatest;
        }

        try
        {
            await client.connect().WaitAsync(timeout);
            var socket = await server.Accepted.WaitAsync(timeout);
            var consumer = observeBook();
            await sendWsSequence(socket, 0);
            // Hold the first handler so the entire burst queues behind it.
            await frame0Entered.Task.WaitAsync(timeout);
            for (int seq = 1; seq <= 50; seq++)
            {
                await sendWsSequence(socket, seq);
            }
            await Task.Delay(50);
            releaseFrame0.Set();
            await drained.Task.WaitAsync(timeout);
            int observedLatest = await consumer.WaitAsync(timeout);
            Assert(seen.SequenceEqual(Enumerable.Range(0, 51)), "WebSocket frames must be dispatched in arrival order from 0 to 50");
            Assert(observedLatest == 50, $"WebSocket backlog must drain before settling: expected latest 50, observed {observedLatest}");
        }
        finally
        {
            releaseFrame0.Set();
            await client.Close();
            client.webSocket.Dispose();
        }
    }

    public async Task testWsFutureDoesNotHijackReceivingThread()
    {
        using var server = new BackoffProbeServer();
        var timeout = TimeSpan.FromSeconds(5);
        var consumerStarted = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        using var frame2Handled = new ManualResetEventSlim();
        var client = new BaseExchange.WebSocketClient(server.url, null, (c, message) =>
        {
            int seq = Convert.ToInt32(((Dictionary<string, object>)message)["seq"]);
            if (seq == 1)
            {
                c.resolve(seq, "tick");
            }
            else if (seq == 2)
            {
                frame2Handled.Set();
            }
        });
        client.keepAlive = null;

        async Task<bool> consumeTick()
        {
            await client.future("tick");
            consumerStarted.TrySetResult(true);
            return frame2Handled.Wait(150);
        }

        try
        {
            await client.connect().WaitAsync(timeout);
            var socket = await server.Accepted.WaitAsync(timeout);
            var consumer = consumeTick();
            await sendWsSequence(socket, 1);
            await consumerStarted.Task.WaitAsync(timeout);
            await sendWsSequence(socket, 2);
            Assert(await consumer.WaitAsync(timeout), "A blocking watch continuation must not stall dispatch of frame 2");
        }
        finally
        {
            await client.Close();
            client.webSocket.Dispose();
        }
    }

    public async Task testWsClientLatestWinsDeferredResolveInBurst()
    {
        using var server = new BackoffProbeServer();
        var timeout = TimeSpan.FromSeconds(5);
        var frame0Entered = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        var drained = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        using var releaseFrame0 = new ManualResetEventSlim();
        var seen = new List<int>();
        var client = new BaseExchange.WebSocketClient(server.url, null, (c, message) =>
        {
            int seq = Convert.ToInt32(((Dictionary<string, object>)message)["seq"]);
            seen.Add(seq);
            if (seq == 0)
            {
                frame0Entered.TrySetResult(true);
                if (!releaseFrame0.Wait(timeout))
                {
                    drained.TrySetException(new TimeoutException("Timed out waiting to release frame 0"));
                }
                return;
            }
            // Fresh object per frame (like watchTicker / watchBidAsk), resolved under the same hash.
            var freshTicker = new Dictionary<string, object> { ["seq"] = seq };
            c.resolve(freshTicker, "ticker");
            if (seq == 20)
            {
                drained.TrySetResult(true);
            }
        });
        client.keepAlive = null;

        try
        {
            await client.connect().WaitAsync(timeout);
            var socket = await server.Accepted.WaitAsync(timeout);
            var pending = client.future("ticker");
            await sendWsSequence(socket, 0);
            await frame0Entered.Task.WaitAsync(timeout);
            for (int seq = 1; seq <= 20; seq++)
            {
                await sendWsSequence(socket, seq);
            }
            await Task.Delay(50);
            releaseFrame0.Set();
            await drained.Task.WaitAsync(timeout);
            var resolved = (Dictionary<string, object>)await pending.task.WaitAsync(timeout);
            int resolvedSeq = Convert.ToInt32(resolved["seq"]);
            Assert(seen.SequenceEqual(Enumerable.Range(0, 21)), "Burst frames must be dispatched in arrival order 0..20");
            Assert(resolvedSeq == 20, $"Per-batch latest-wins resolve must wake consumer with final fresh object (seq 20), got seq {resolvedSeq}");
        }
        finally
        {
            releaseFrame0.Set();
            await client.Close();
            client.webSocket.Dispose();
        }
    }

    public async Task testWsClientRejectPreservesWriteOnceSemanticsInBatch()
    {
        var timeout = TimeSpan.FromSeconds(5);
        var lateErr = new NetworkError("late rejection after resolve");
        var firstErr = new NetworkError("first rejection before resolve");
        var client = new BaseExchange.WebSocketClient("ws://localhost:1234/write-once", null, (c, message) =>
        {
            // 1. Resolve then update then reject on same hash: resolve wins with latest payload, reject records in rejections.
            c.resolve("v1", "resolve-then-reject");
            c.resolve("v2", "resolve-then-reject");
            c.reject(lateErr, "resolve-then-reject");

            // 2. Reject then resolve on same hash: rejection stays write-once and is not clobbered.
            c.reject(firstErr, "reject-then-resolve");
            c.resolve("should-not-clobber", "reject-then-resolve");

            // 3. Distinct hashes preserve FIFO settlement order even when earlier hash is updated later.
            c.resolve("a1", "fifo-a");
            c.resolve("b1", "fifo-b");
            c.resolve("a2", "fifo-a");
        });
        client.keepAlive = null;

        var fResolveFirst = client.future("resolve-then-reject");
        var fRejectFirst = client.future("reject-then-resolve");
        var fA = client.future("fifo-a");
        var fB = client.future("fifo-b");

        client.dispatchMessage("batch");

        var resolvedVal = (string)await fResolveFirst.task.WaitAsync(timeout);
        Assert(resolvedVal == "v2", $"Later reject in same batch must not clobber deferred resolve: expected v2, got {resolvedVal}");
        Assert(client.rejections.ContainsKey("resolve-then-reject"), "Later reject after deferred resolve must be recorded in rejections");
        var nextWaiter = client.future("resolve-then-reject");
        Assert(nextWaiter.task.IsFaulted && ReferenceEquals(nextWaiter.task.Exception?.InnerException, lateErr), "Next waiter must receive the recorded rejection");

        Assert(fRejectFirst.task.IsFaulted && ReferenceEquals(fRejectFirst.task.Exception?.InnerException, firstErr), "Later resolve in same batch must not clobber deferred reject");

        Assert((string)await fA.task.WaitAsync(timeout) == "a2", "Updated hash fifo-a must settle with latest value a2");
        Assert((string)await fB.task.WaitAsync(timeout) == "b1", "Sibling hash fifo-b must settle with b1");
    }

    public async Task testWsClientDecodesLargeAndFragmentedFramesOver64KiB()
    {
        // Verify single >64 KiB text frame, multi-chunk fragmented >64 KiB text frame, small follow-up frame,
        // and >64 KiB raw binary frame all decode accurately with the 64 KiB pooled receive buffer.
        using var server = new BackoffProbeServer();
        var timeout = TimeSpan.FromSeconds(5);
        var received = new List<object>();
        var allDone = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        var client = new BaseExchange.WebSocketClient(server.url, null, (c, message) =>
        {
            received.Add(message);
            if (received.Count == 3)
            {
                allDone.TrySetResult(true);
            }
        });
        client.keepAlive = null;

        // Frame 1: ~140 KiB single WebSocket text frame with multi-byte UTF-8 chars straddling the 64 KiB chunk boundary.
        var largePayload = new string('A', 65500) + "€€€€" + new string('B', 75000);
        var largeJson = Encoding.UTF8.GetBytes($"{{\"kind\":\"large\",\"data\":\"{largePayload}\"}}");
        // Frame 2: ~135 KiB explicitly fragmented across 3 WebSocket chunks.
        var fragPayload = new string('X', 45000) + "ΩΩΩ" + new string('Y', 90000);
        var fragJson = Encoding.UTF8.GetBytes($"{{\"kind\":\"frag\",\"data\":\"{fragPayload}\"}}");
        // Frame 3: small single-chunk frame after MemoryStream spill to verify buffer/stream reuse.
        var smallJson = Encoding.UTF8.GetBytes("{\"kind\":\"small\",\"data\":\"ok\"}");

        try
        {
            await client.connect().WaitAsync(timeout);
            var socket = await server.Accepted.WaitAsync(timeout);
            await socket.SendAsync(new ArraySegment<byte>(largeJson), WebSocketMessageType.Text, true, CancellationToken.None);
            int c1 = 50000;
            int c2 = 50000;
            await socket.SendAsync(new ArraySegment<byte>(fragJson, 0, c1), WebSocketMessageType.Text, false, CancellationToken.None);
            await socket.SendAsync(new ArraySegment<byte>(fragJson, c1, c2), WebSocketMessageType.Text, false, CancellationToken.None);
            await socket.SendAsync(new ArraySegment<byte>(fragJson, c1 + c2, fragJson.Length - c1 - c2), WebSocketMessageType.Text, true, CancellationToken.None);
            await socket.SendAsync(new ArraySegment<byte>(smallJson), WebSocketMessageType.Text, true, CancellationToken.None);
            await allDone.Task.WaitAsync(timeout);

            var m1 = (Dictionary<string, object>)received[0];
            var m2 = (Dictionary<string, object>)received[1];
            var m3 = (Dictionary<string, object>)received[2];
            Assert((string)m1["kind"] == "large" && (string)m1["data"] == largePayload, "Single >64 KiB text frame must decode intact across 64 KiB receive chunks");
            Assert((string)m2["kind"] == "frag" && (string)m2["data"] == fragPayload, "Multi-chunk >64 KiB fragmented text frame must decode intact via reused MemoryStream");
            Assert((string)m3["kind"] == "small" && (string)m3["data"] == "ok", "Small single-chunk frame after >64 KiB spill must decode intact");
        }
        finally
        {
            await client.Close();
            client.webSocket.Dispose();
        }

        // Also verify >64 KiB raw binary frame (!decompressBinary) is not truncated to the final chunk.
        using var binServer = new BackoffProbeServer();
        var binReceived = new TaskCompletionSource<byte[]>(TaskCreationOptions.RunContinuationsAsynchronously);
        var binClient = new BaseExchange.WebSocketClient(binServer.url, null, (c, message) =>
        {
            binReceived.TrySetResult((byte[])message);
        }, null, null, null, false, 30000, decompressBinary: false);
        binClient.keepAlive = null;
        var expectedBin = new byte[140000];
        for (int i = 0; i < expectedBin.Length; i++)
        {
            expectedBin[i] = (byte)(i % 251);
        }
        try
        {
            await binClient.connect().WaitAsync(timeout);
            var socket = await binServer.Accepted.WaitAsync(timeout);
            await socket.SendAsync(new ArraySegment<byte>(expectedBin), WebSocketMessageType.Binary, true, CancellationToken.None);
            var actualBin = await binReceived.Task.WaitAsync(timeout);
            Assert(actualBin.Length == expectedBin.Length && actualBin.SequenceEqual(expectedBin), $">64 KiB raw binary frame must not truncate: expected {expectedBin.Length} bytes, got {actualBin.Length}");
        }
        finally
        {
            await binClient.Close();
            binClient.webSocket.Dispose();
        }
    }
}
