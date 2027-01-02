using ccxt;

namespace Tests;

public partial class BaseTest
{
    async public Task testWsClientKeepAliveLiveness()
    {
        var client = new BaseExchange.WebSocketClient("ws://localhost:1234", null, (c, m) => { });
        Assert(client.lastPong == null, "lastPong must start unset");
        client.TryHandleMessage("{\"any\":\"frame\"}");
        Assert(client.lastPong != null, "an inbound frame must refresh lastPong");
        var first = Convert.ToInt64(client.lastPong);
        await Task.Delay(20);
        client.TryHandleMessage("not-json is fine too");
        Assert(Convert.ToInt64(client.lastPong) > first, "every inbound frame must refresh lastPong");
        var beforeRaw = Convert.ToInt64(client.lastPong);
        await Task.Delay(20);
        client.markAlive();
        Assert(Convert.ToInt64(client.lastPong) > beforeRaw, "markAlive must refresh lastPong for the raw-binary route");

        object captured = null;
        var silent = new BaseExchange.WebSocketClient("ws://localhost:1234", null, (c, m) => { }, (c) => null, null, (c, e) => { captured = e; }, false, 50);
        silent.isConnected = true;
        _ = silent.PingLoop();
        for (var i = 0; i < 100 && captured == null; i++) await Task.Delay(50);
        silent.isConnected = false;
        Assert(captured is RequestTimeout, "a silent connection must die with RequestTimeout, got " + (captured?.GetType()?.Name ?? "null"));

        object quietError = null;
        var quiet = new BaseExchange.WebSocketClient("ws://localhost:1234", null, (c, m) => { }, null, null, (c, e) => { quietError = e; }, false, 50);
        if (quiet.runtimeDetectsStale)
        {
            quiet.isConnected = true;
            _ = quiet.PingLoop();
            await Task.Delay(500);
            quiet.isConnected = false;
            Assert(quietError == null, "a quiet connection must be left to runtime keepalive when exchange has no ping");
        }

        object err = null;
        var busy = new BaseExchange.WebSocketClient("ws://localhost:1234", null, (c, m) => { }, (c) => null, null, (c, e) => { err = e; }, false, 200);
        busy.isConnected = true;
        _ = busy.PingLoop();
        for (var i = 0; i < 12; i++) { busy.TryHandleMessage("{\"tick\":" + i + "}"); await Task.Delay(50); }
        busy.isConnected = false;
        Assert(err == null, "a connection with inbound frames must never be killed by the keepalive");
    }
}
