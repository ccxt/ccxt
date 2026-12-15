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
}
