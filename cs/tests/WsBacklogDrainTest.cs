using System.Net.WebSockets;
using System.Text;
using ccxt;
using dict = System.Collections.Generic.Dictionary<string, object>;

namespace Tests;

public partial class BaseTest
{
    private static readonly TimeSpan wsTimeout = TimeSpan.FromSeconds(5);
    private static TaskCompletionSource<T> newTcs<T>() => new(TaskCreationOptions.RunContinuationsAsynchronously);
    private static byte[] utf8(string s) => Encoding.UTF8.GetBytes(s);
    private static Task sendWs(WebSocket ws, byte[] data, int off, int len, bool end = true, WebSocketMessageType type = WebSocketMessageType.Text)
        => ws.SendAsync(new ArraySegment<byte>(data, off, len), type, end, CancellationToken.None);
    private static Task sendWs(WebSocket ws, byte[] data, WebSocketMessageType type = WebSocketMessageType.Text) => sendWs(ws, data, 0, data.Length, true, type);
    private static Task sendWsSeq(WebSocket ws, int seq) => sendWs(ws, utf8($"{{\"seq\":{seq}}}"));

    private static async Task withWsLoopback(BaseExchange.WebSocketClient.handleMessageDelegate onMsg, Func<BaseExchange.WebSocketClient, WebSocket, Task> run, bool decompressBinary = true)
    {
        using var server = new BackoffProbeServer();
        var client = new BaseExchange.WebSocketClient(server.url, null, onMsg, decompressBinary: decompressBinary) { keepAlive = null };
        try
        {
            await client.connect().WaitAsync(wsTimeout);
            await run(client, await server.Accepted.WaitAsync(wsTimeout));
        }
        finally { await client.Close(); client.webSocket.Dispose(); }
    }

    public async Task testWsBacklogDrain()
    {
        await testWsClientDrainsInboundBurstBeforeSettling();
        await testWsFutureDoesNotHijackReceivingThread();
        await testWsClientRejectPreservesWriteOnceSemanticsInBatch();
        await testWsClientDecodesLargeAndFragmentedFramesOver64KiB();
        await testWsClientResetAndLockFreeHelpers();
        Helper.Green(" [C#] WebSocketClient backlog drain tests passed");
    }

    private async Task testWsClientDrainsInboundBurstBeforeSettling()
    {
        TaskCompletionSource<bool> frame0 = newTcs<bool>(), drained = newTcs<bool>();
        using var release = new ManualResetEventSlim();
        using var woke = new ManualResetEventSlim();
        var seen = new List<int>();
        int latest = 0;
        await withWsLoopback((c, msg) =>
        {
            int seq = Convert.ToInt32(((dict)msg)["seq"]);
            seen.Add(seq);
            if (seq == 0) { frame0.TrySetResult(true); if (!release.Wait(wsTimeout)) drained.TrySetException(new TimeoutException()); return; }
            Volatile.Write(ref latest, seq);
            c.resolve(new dict { ["seq"] = seq }, "book");
            if (seq == 2) woke.Wait(50); // Give a prematurely woken consumer time to observe the partial burst.
            if (seq == 50) drained.TrySetResult(true);
        }, async (client, socket) =>
        {
            async Task<(int observed, int resolved)> consume()
            {
                var res = (dict)await client.future("book");
                int obs = Volatile.Read(ref latest);
                woke.Set();
                return (obs, Convert.ToInt32(res["seq"]));
            }
            try
            {
                var consumer = consume();
                await sendWsSeq(socket, 0);
                await frame0.Task.WaitAsync(wsTimeout);
                for (int i = 1; i <= 50; i++) await sendWsSeq(socket, i);
                await Task.Delay(50);
                release.Set();
                await drained.Task.WaitAsync(wsTimeout);
                var (observed, resolved) = await consumer.WaitAsync(wsTimeout);
                Assert(seen.SequenceEqual(Enumerable.Range(0, 51)), "frames must dispatch in order 0..50");
                Assert(observed == 50, $"backlog must drain before settling: expected 50, got {observed}");
                Assert(resolved == 50, $"latest-wins resolve must return final fresh object 50, got {resolved}");
            }
            finally { release.Set(); }
        });
    }

    private async Task testWsFutureDoesNotHijackReceivingThread()
    {
        var started = newTcs<bool>();
        using var frame2 = new ManualResetEventSlim();
        await withWsLoopback((c, msg) =>
        {
            int seq = Convert.ToInt32(((dict)msg)["seq"]);
            if (seq == 1) c.resolve(seq, "tick"); else if (seq == 2) frame2.Set();
        }, async (client, socket) =>
        {
            async Task<bool> consume() { await client.future("tick"); started.TrySetResult(true); return frame2.Wait(150); }
            var consumer = consume();
            await sendWsSeq(socket, 1);
            await started.Task.WaitAsync(wsTimeout);
            await sendWsSeq(socket, 2);
            Assert(await consumer.WaitAsync(wsTimeout), "blocking watch continuation must not stall frame 2");
        });
    }

    private async Task testWsClientRejectPreservesWriteOnceSemanticsInBatch()
    {
        NetworkError lateErr = new("late"), firstErr = new("first");
        var client = new BaseExchange.WebSocketClient("ws://localhost:1234/write-once", null, (c, _) =>
        {
            c.resolve("v1", "rtr"); c.resolve("v2", "rtr"); c.reject(lateErr, "rtr");
            c.reject(firstErr, "rjr"); c.resolve("clobber", "rjr");
            c.resolve("a1", "a"); c.resolve("b1", "b"); c.resolve("a2", "a");
        }) { keepAlive = null };
        BaseExchange.Future rtr = client.future("rtr"), rjr = client.future("rjr"), a = client.future("a"), b = client.future("b");
        client.dispatchMessage("batch");
        Assert((string)await rtr.task.WaitAsync(wsTimeout) == "v2", "later reject must not clobber deferred resolve");
        Assert(client.rejections.ContainsKey("rtr"), "later reject must be recorded in rejections");
        Assert(ReferenceEquals(client.future("rtr").task.Exception?.InnerException, lateErr), "next waiter must receive recorded rejection");
        Assert(ReferenceEquals(rjr.task.Exception?.InnerException, firstErr), "later resolve must not clobber deferred reject");
        Assert((string)await a.task.WaitAsync(wsTimeout) == "a2" && (string)await b.task.WaitAsync(wsTimeout) == "b1", "distinct hashes must settle with latest values");
    }

    private async Task testWsClientDecodesLargeAndFragmentedFramesOver64KiB()
    {
        var received = new List<dict>();
        var done = newTcs<bool>();
        string large = new string('A', 65500) + "€€€€" + new string('B', 75000);
        string frag = new string('X', 45000) + "ΩΩΩ" + new string('Y', 90000);
        await withWsLoopback((_, msg) => { received.Add((dict)msg); if (received.Count == 3) done.TrySetResult(true); }, async (_, ws) =>
        {
            await sendWs(ws, utf8($"{{\"kind\":\"large\",\"data\":\"{large}\"}}"));
            byte[] fb = utf8($"{{\"kind\":\"frag\",\"data\":\"{frag}\"}}");
            await sendWs(ws, fb, 0, 50000, false);
            await sendWs(ws, fb, 50000, 50000, false);
            await sendWs(ws, fb, 100000, fb.Length - 100000, true);
            await sendWs(ws, utf8("{\"kind\":\"small\",\"data\":\"ok\"}"));
            await done.Task.WaitAsync(wsTimeout);
            Assert((string)received[0]["kind"] == "large" && (string)received[0]["data"] == large, ">64 KiB text frame mismatch");
            Assert((string)received[1]["kind"] == "frag" && (string)received[1]["data"] == frag, "fragmented >64 KiB text frame mismatch");
            Assert((string)received[2]["kind"] == "small" && (string)received[2]["data"] == "ok", "small follow-up frame mismatch");
        });
        var binDone = newTcs<byte[]>();
        byte[] expectedBin = Enumerable.Range(0, 140000).Select(i => (byte)(i % 251)).ToArray();
        await withWsLoopback((_, msg) => binDone.TrySetResult((byte[])msg), async (_, ws) =>
        {
            await sendWs(ws, expectedBin, WebSocketMessageType.Binary);
            Assert((await binDone.Task.WaitAsync(wsTimeout)).SequenceEqual(expectedBin), ">64 KiB raw binary frame truncated");
        }, decompressBinary: false);
    }

    private async Task testWsClientResetAndLockFreeHelpers()
    {
        var client = new BaseExchange.WebSocketClient("ws://localhost:1234/lifecycle", null, (_, _) => { }) { keepAlive = null };
        Assert(client.maxPingPongMisses == 2, "default maxPingPongMisses must match TS/Python/Go (2)");
        var claims = await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => Task.Run(() => client.claimSubscriptions(new List<string> { "s1", "s2" }, "v"))));
        Assert(claims.Sum(w => w.Count) == 2 && (string)client.getSubscription("s1") == "v", "claimSubscriptions must elect one winner per key");
        var pending = client.future("h1");
        Assert(ReferenceEquals(client.getFuture("h1"), pending), "getFuture must return active future");
        var err = new NetworkError("desync");
        client.reset(err);
        Assert(ReferenceEquals(pending.task.Exception?.InnerException, err), "reset must reject pending futures");
        Assert((string)client.getSubscription("s1") == "v" && client.subscriptions.Count == 2, "reset must keep subscriptions like TS/Python");
        client.releaseSubscriptions(new List<string> { "s1" });
        Assert(client.getSubscription("s1") == null && client.getSubscription("s2") != null, "releaseSubscriptions must remove only listed keys");
        client.webSocket.Dispose();
    }
}
