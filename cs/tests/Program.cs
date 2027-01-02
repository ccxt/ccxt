using ccxt;

namespace Tests;

using dict = Dictionary<string, object>;
using nestedDict = Dictionary<string, Dictionary<string, object>>;
using list = List<object>;

public class Tests
{
    public static string ccxtBaseDir = AppDomain.CurrentDomain.BaseDirectory + "../../../../..";
    public static List<string> exchangesId;
    public static string exchangesPath = ccxtBaseDir + "/exchanges.json";
    public static string skipTestsPath = ccxtBaseDir + "/skip-tests.json";
    public static string keysPath = ccxtBaseDir + "/keys.json";
    public static nestedDict exchanges = new();
    public static Exchange exchange = null;
    public static string exchangeId = null, symbol = null, methodName = null;
    public static bool verbose = false, sandbox = false, privateTests = false, privateOnly = false, isWs = false,
        isBaseTests = false, isExchangeTests = false, isReqResTests = false, isAllTest = false, info = false,
        debug = false, raceCondition = false, orderRouterTests = false;
    public static string[] args;
    public static BaseTest baseTestInstance = new();

    static void InitOptions(string[] args)
    {
        isWs = args.Contains("--ws");
        isBaseTests = args.Contains("--baseTests");
        isExchangeTests = args.Contains("--exchangeTests");
        isReqResTests = args.Any(a => a is "--requestTests" or "--request" or "--responseTests" or "--response" or "--wsTests");
        orderRouterTests = args.Contains("--orderRouterTests");
        isAllTest = !isReqResTests && !isBaseTests && !isExchangeTests && !orderRouterTests;
        raceCondition = args.Contains("--race");
        var positional = args.Where(a => !a.StartsWith("--")).ToList();
        if (positional.Count > 0) exchangeId = positional[0];
        if (positional.Count > 1)
        {
            if (positional[1].Contains("/")) symbol = positional[1]; else methodName = positional[1];
        }
    }

    static void ReadConfig()
    {
        var converted = (dict)JsonHelper.Deserialize(File.ReadAllText(exchangesPath));
        exchangesId = ((list)converted["ids"]).Select(s => (string)s).ToList();
        var keys = JsonHelper.Deserialize(File.ReadAllText(keysPath)) as dict;
        exchanges = keys.ToDictionary(k => k.Key, k => (dict)k.Value);
    }

    static void Main(string[] args) => MainAsync(args).GetAwaiter().GetResult();

    static async Task MainAsync(string[] args)
    {
        Console.WriteLine("C# version: " + Environment.Version);
        try
        {
            Tests.args = args;
            InitOptions(args);
            if (orderRouterTests) { OrderRouterTests(); return; } // offline: needs no exchanges.json or keys.json
            ReadConfig();
            await RunBaseTests();
            if (raceCondition) { RunSuite("RaceCondition", () => baseTestInstance.RaceTest().Wait()); return; }
            if (isExchangeTests || isReqResTests || isAllTest) await new testMainClass().init(exchangeId, symbol, methodName);
        }
        catch (Exception ex)
        {
            testMainClass.dump("[TEST_FAILURE] " + ex);
            testMainClass.exitScript(1);
        }
    }

    static async Task RunBaseTests()
    {
        if (!isBaseTests) return;
        if (isWs)
        {
            RunSuite("ArrayCache", () => baseTestInstance.testWsCache());
            RunSuite("ArrayCache regression", () => { baseTestInstance.testWsCacheRegressions(); baseTestInstance.testWsCacheSnapshotReads(); });
            RunSuite("OrderBook", () => baseTestInstance.testWsOrderBook());
            RunSuite("OrderBook null-snapshot defaults", () => baseTestInstance.testWsOrderBookNullSnapshotDefaults());
            RunSuite("OrderBook Copy() atomicity", () => { baseTestInstance.testWsOrderBookCopyAtomicity(); baseTestInstance.testWsOrderBookSingleStore(); baseTestInstance.testWsOrderBookSideCopyFidelity(); });
            await Task.WhenAll(
                RunSuiteAsync("WebSocketClient keepalive liveness", baseTestInstance.testWsClientKeepAliveLiveness),
                RunSuiteAsync("WebSocketClient keepalive timeout closes the socket", baseTestInstance.testWsClientKeepAliveTimeout),
                RunSuiteAsync("WebSocketClient retirement race", baseTestInstance.testWsClientRetirementRace),
                baseTestInstance.testWsBackoffLifecycle(),
                RunSuiteAsync("WebSocketClient dispatch settle order", baseTestInstance.testWsDispatchSettlesAfterHandlerReturns));
            Helper.Green("[C#] base WS tests passed");
        }
        else
        {
            await baseTestInstance.baseTestsInit();
            OrderRouterTests();
            Helper.Green("[C#] base REST tests passed");
        }
    }

    static void RunSuite(string label, Action body) { body(); Helper.Green($" [C#] {label} tests passed"); }
    static async Task RunSuiteAsync(string label, Func<Task> body) { await body(); Helper.Green($" [C#] {label} tests passed"); }

    static void OrderRouterTests() => RunSuite("OrderRouter", () =>
    {
        var failed = OrderRouterTest.RunAll();
        if (failed > 0) throw new Exception($"[C#] {failed} OrderRouter tests failed");
    });
}
