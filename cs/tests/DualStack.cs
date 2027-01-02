using System.Net;
using System.Net.WebSockets;
using System.Reflection;
using ccxt;

namespace Tests;

public partial class BaseTest
{
    public void testDualStack()
    {
        var exchange = new Exchange();
        Assert(exchange.httpClient != null, "httpClient should be initialized in the constructor");
        FieldInfo handlerField = null;
        for (var t = typeof(HttpClient); t != null && handlerField == null; t = t.BaseType)
            handlerField = t.GetField("_handler", BindingFlags.NonPublic | BindingFlags.Instance);
        Assert(handlerField != null, "HttpClient handler field (_handler) should exist");
        var handler = handlerField.GetValue(exchange.httpClient) as HttpMessageHandler;
        Assert(handler is HttpClientHandler, "handler should be an HttpClientHandler, got: " + handler?.GetType().FullName);
        var clientHandler = (HttpClientHandler)handler;
        Assert(clientHandler.Proxy == null, "proxy should be null by default");
        Assert((clientHandler.AutomaticDecompression & DecompressionMethods.GZip) == DecompressionMethods.GZip, "gzip decompression should remain enabled");
        Assert((clientHandler.AutomaticDecompression & DecompressionMethods.Deflate) == DecompressionMethods.Deflate, "deflate decompression should remain enabled");

        var underlyingField = typeof(HttpClientHandler).GetField("_underlyingHandler", BindingFlags.NonPublic | BindingFlags.Instance);
        Assert(underlyingField != null, "HttpClientHandler._underlyingHandler field should exist on this runtime");
        var underlying = underlyingField.GetValue(clientHandler);
        Assert(underlying is SocketsHttpHandler, "underlying handler should be a SocketsHttpHandler (dual-stack default), got: " + underlying?.GetType().FullName);
        var connectCallback = typeof(SocketsHttpHandler).GetProperty("ConnectCallback");
        Assert(connectCallback != null && connectCallback.GetValue(underlying) == null, "SocketsHttpHandler.ConnectCallback should exist and stay unset for dual-stack default");

        static void checkNoMembers(Type t, BindingFlags f, string[] needles, string label)
        {
            var found = t.GetMembers(f).Select(m => m.Name).Where(n => needles.Any(k => n.IndexOf(k, StringComparison.OrdinalIgnoreCase) >= 0)).Distinct().ToList();
            Assert(found.Count == 0, label + "; found: " + string.Join(", ", found));
        }
        checkNoMembers(typeof(SocketsHttpHandler), BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance | BindingFlags.Static,
            new[] { "Happy", "Eyeball", "AddressFamily", "AttemptDelay", "ConnectDelay" }, "SocketsHttpHandler is expected to expose no Happy Eyeballs / address-family / connect-delay surface");
        checkNoMembers(typeof(ClientWebSocketOptions), BindingFlags.Public | BindingFlags.Instance,
            new[] { "Happy", "AddressFamily", "AttemptDelay" }, "ClientWebSocketOptions is expected to expose no Happy Eyeballs / address-family surface");

        exchange.httpProxy = "http://127.0.0.1:8888";
        Assert(exchange.httpClient != null, "httpClient should be re-created when httpProxy is set");
        var proxiedHandler = handlerField.GetValue(exchange.httpClient) as HttpMessageHandler;
        Assert(proxiedHandler is HttpClientHandler && ((HttpClientHandler)proxiedHandler).Proxy != null, "proxied handler should be an HttpClientHandler with Proxy set");

        var wsClient = new BaseExchange.WebSocketClient("wss://example.com", null, null);
        Assert(wsClient.webSocket is ClientWebSocket, "webSocket should be an initialized ClientWebSocket");
        var wsProxied = new BaseExchange.WebSocketClient("wss://example.com", "http://127.0.0.1:8888", null);
        Assert(wsProxied.webSocket.Options.Proxy != null, "ws proxy should be set when a proxy is configured");
    }
}
