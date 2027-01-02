using System.Net;
using System.Net.Sockets;
using ccxt;

namespace Tests;

public class Helper
{
    public static void Green(string message)
    {
        Console.ForegroundColor = ConsoleColor.Green;
        Console.WriteLine(message);
        Console.ResetColor();
    }
}

public partial class BaseTest
{
    public int TRUNCATE = Exchange.TRUNCATE, DECIMAL_PLACES = Exchange.DECIMAL_PLACES, ROUND = Exchange.ROUND,
        ROUND_UP = Exchange.ROUND_UP, ROUND_DOWN = Exchange.ROUND_DOWN, SIGNIFICANT_DIGITS = Exchange.SIGNIFICANT_DIGITS,
        TICK_SIZE = Exchange.TICK_SIZE, NO_PADDING = Exchange.NO_PADDING, PAD_WITH_ZERO = Exchange.PAD_WITH_ZERO;

    public static void Assert(object condition2, object message2 = null)
    {
        if (!(condition2 is bool b ? b : condition2 != null))
            throw new Exception(message2?.ToString() is { } msg ? "Assertion failed: " + msg : "Assertion failed");
    }

    public static void assert(object condition, object message) => Assert(condition, message);

    public void AssertDeepEqual(Exchange exchange, object skippedProperties, object method, object a, object b)
    {
        a = testMainClass.detypeForComparison(a);
        b = testMainClass.detypeForComparison(b);
        assert(Exchange.Json(a) == Exchange.Json(b), "two dicts do not match: " + Exchange.Json(a) + " != " + Exchange.Json(b) + method);
    }

    public async Task testLanguageSpecific()
    {
        await MultithreadTest();
        await testThrottlerLifecycle();
        testDualStack();
        await testFromTypedRebox();
        testOptionTypes();
        testMarketFlagsRoundTrip();
    }

    private static List<object> Row(params object[] items) => new(items);

    private static Dictionary<string, object> Dict(params object[] kv)
    {
        var d = new Dictionary<string, object>();
        for (var i = 0; i + 1 < kv.Length; i += 2) d[kv[i].ToString()] = kv[i + 1];
        return d;
    }

    private static decimal PriceAt(ccxt.pro.IOrderBookSide side, int index) => Convert.ToDecimal(((IList<object>)side[index])[0]);

    private static int FreePort()
    {
        var probe = new TcpListener(IPAddress.Loopback, 0);
        probe.Start();
        var port = ((IPEndPoint)probe.LocalEndpoint).Port;
        probe.Stop();
        return port;
    }

    private static async Task WaitUntil(Func<bool> condition, int timeoutMs, string what)
    {
        var deadline = DateTime.UtcNow.AddMilliseconds(timeoutMs);
        while (!condition())
        {
            if (DateTime.UtcNow > deadline) throw new Exception("timed out waiting for: " + what);
            await Task.Delay(20);
        }
    }

    private static ccxt.pro.okx MakeMockOkxExchange()
    {
        var fixtures = testMainClass.ROOT_DIR + "ts/src/test/static/";
        var exchange = new ccxt.pro.okx(Dict(
            "markets", testMainClass.ioFileRead(fixtures + "markets/okx.json"),
            "currencies", testMainClass.ioFileRead(fixtures + "currencies/okx.json")));
        exchange.fetchResponse = Dict("code", "0", "msg", "", "data", Row(Dict(
            "instType", "SPOT", "instId", "BTC-USDT", "last", "73384.8",
            "askPx", "73384.8", "bidPx", "73384.7", "ts", "1710328243709")));
        return exchange;
    }
}
