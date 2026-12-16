using System;
using System.Reflection;
using System.Threading.Tasks;

using ccxt;
namespace Tests; // Note: actual namespace depends on the project name.

using dict = Dictionary<string, object>;
using nestedDict = Dictionary<string, Dictionary<string, object>>;
using list = List<object>;

public class Tests
{
    public static string ccxtBaseDir = System.AppDomain.CurrentDomain.BaseDirectory + "../../../../..";

    public static List<string> exchangesId;

    public static string exchangesPath = ccxtBaseDir + "/exchanges.json";

    public static string skipTestsPath = ccxtBaseDir + "/skip-tests.json";

    public static string keysPath = ccxtBaseDir + "/keys.json";

    public static nestedDict exchanges = new nestedDict();

    public static Exchange exchange = null;

    public static string exchangeId = null;
    public static string symbol = null;
    public static string methodName = null;
    public static bool verbose = false;
    public static bool sandbox = false;
    public static bool privateTests = false;
    public static bool privateOnly = false;
    public static bool isWs = false;
    public static bool isBaseTests = false;
    public static bool isExchangeTests = false;
    public static bool isReqResTests = false;
    public static bool isAllTest = false;
    public static bool info = false;
    public static bool debug = false;
    public static bool raceCondition = false;
    public static bool orderRouterTests = false;

    public static string[] args;

    public static BaseTest baseTestInstance = new BaseTest();

    static void InitOptions(string[] args)
    {
        isWs = args.Contains("--ws");
        isBaseTests = args.Contains("--baseTests");
        isExchangeTests = args.Contains("--exchangeTests");
        isReqResTests = args.Contains("--requestTests") || args.Contains("--request") || args.Contains("--responseTests") || args.Contains("--response") || args.Contains("--wsTests");
        isAllTest = !isReqResTests && !isBaseTests && !isExchangeTests && !args.Contains("--orderRouterTests"); // if neither was chosen

        raceCondition = args.Contains("--race");
        //  the offline OrderRouter suite. It runs as part of --baseTests too, so
        //  `npm run test-base-rest-cs` covers it; this flag runs it on its own.
        orderRouterTests = args.Contains("--orderRouterTests");
        var argsWithoutOptions = args.Where(arg => !arg.StartsWith("--")).ToList();
        if (argsWithoutOptions.Count > 0)
        {
            exchangeId = argsWithoutOptions[0];
        }
        else if (false && !isBaseTests)
        {
            throw new Exception("Exchange name is required");
        }
        if (argsWithoutOptions.Count > 1)
        {
            string value = argsWithoutOptions[1];
            // similar to PYTHON version arguments, we check method & symbol though same argument
            if (value.Contains("/"))
            {
                symbol = value;
            }
            else
            {
                methodName = value;
            }
        }
    }

    static void ReadConfig()
    {
        var file = File.ReadAllText(exchangesPath);
        var converted = (dict)JsonHelper.Deserialize(file);
        var ids = (list)converted["ids"];
        List<string> strings = ids.Select(s => (string)s).ToList();
        exchangesId = strings;

        var keysFile = File.ReadAllText(keysPath);
        dict keys = JsonHelper.Deserialize(keysFile) as dict;
        nestedDict parsedKey = new nestedDict();
        foreach (var key in keys)
        {
            var exchangeId = key.Key;
            var exchangeKeys = (dict)key.Value;
            parsedKey[exchangeId] = exchangeKeys;
        }
        exchanges = parsedKey;
    }

    static void Main(string[] args)
    {
        MainAsync(args).GetAwaiter().GetResult();
    }

    static async Task MainAsync(string[] args)
    {
        Console.WriteLine("C# version: " + Environment.Version.ToString());
        try
        {
            Tests.args = args;
            InitOptions(args);

            if (orderRouterTests)
            {
                //  before ReadConfig on purpose: the OrderRouter suite is offline
                //  and reads nothing but ts/src/test/base/fixtures/orderRouter.json,
                //  so it must not need exchanges.json or keys.json to run
                OrderRouterTests();
                return;
            }

            ReadConfig();

            await RunBaseTests();

            if (raceCondition)
            {
                RaceConditionTests();
                return;
            }

            if (isExchangeTests || isReqResTests || isAllTest)
            {
                var testClass = new testMainClass();
                await testClass.init(exchangeId, symbol, methodName);
            }
        }
        catch (Exception ex)
        {
            testMainClass.dump("[TEST_FAILURE] " + ex.ToString()); // tell the wrapper this is failure
            testMainClass.exitScript(1);
        }
    }

    static async Task<Task> RunBaseTests()
    {

        if (isBaseTests)
        {
            if (isWs)
            {
                WsCacheTests();
                WsCacheRegressionTests();
                WsOrderBookTests();
                WsOrderBookDefaultsTests();
                WsOrderBookCopyAtomicityTests();
                // the client suites are timer-bound (keepalive windows, settle delays) and touch
                // only their own WebSocketClient instances, so they overlap instead of serializing
                await Task.WhenAll(WsClientKeepAliveLivenessTests(), WsClientKeepAliveTimeoutTests(), WsClientRetirementRaceTests(), baseTestInstance.testWsBackoffLifecycle(), WsDispatchOrderTests(), WsBacklogDrainTests());
                Helper.Green("[C#] base WS tests passed");
            }
            else
            {
                await baseTestInstance.baseTestsInit();
                //  hand-written, not transpiled, and therefore invisible to
                //  baseTestsInit's generated import list — so it is called here.
                //  Without this line the C# OrderRouter suite has no caller at
                //  all and a C#-only divergence ships green.
                OrderRouterTests();
                Helper.Green("[C#] base REST tests passed");
            }
        }
        return Task.CompletedTask;
    }

    // static async Task RunAutoTranspiledBaseTests(object testsInstance)
    // {
    //     MethodInfo[] methods = testsInstance.GetType()
    //                     .GetMethods(BindingFlags.Instance | BindingFlags.Public)
    //                     .Where(m => m.Name.StartsWith("test") && m.ReturnType == typeof(void))
    //                     .ToArray();
    //     // 2. Invoke Each Method
    //     foreach (MethodInfo method in methods)
    //     {
    //         var res = method.Invoke(testsInstance, null);
    //         if (res is Task)
    //         {
    //             await (Task)res;
    //         }
    //         Helper.Green(" [C#] " + method.ToString() + " tests passed");
    //     }
    // }

    static void WsCacheTests()
    {
        baseTestInstance.testWsCache();
        Helper.Green(" [C#] ArrayCache tests passed");
    }

    static void WsCacheRegressionTests()
    {
        baseTestInstance.testWsCacheRegressions();
        baseTestInstance.testWsCacheSnapshotReads();
        Helper.Green(" [C#] ArrayCache regression tests passed");
    }

    static void WsOrderBookDefaultsTests()
    {
        baseTestInstance.testWsOrderBookNullSnapshotDefaults();
        Helper.Green(" [C#] OrderBook null-snapshot defaults tests passed");
    }

    static void WsOrderBookCopyAtomicityTests()
    {
        baseTestInstance.testWsOrderBookCopyAtomicity();
        baseTestInstance.testWsOrderBookSingleStore();
        baseTestInstance.testWsOrderBookSideCopyFidelity();
        Helper.Green(" [C#] OrderBook Copy() atomicity tests passed");
    }

    static async Task WsClientKeepAliveLivenessTests()
    {
        await baseTestInstance.testWsClientKeepAliveLiveness();
        Helper.Green(" [C#] WebSocketClient keepalive liveness tests passed");
    }

    static async Task WsClientKeepAliveTimeoutTests()
    {
        await baseTestInstance.testWsClientKeepAliveTimeout();
        Helper.Green(" [C#] WebSocketClient keepalive timeout closes the socket tests passed");
    }

    static void WsOrderBookTests()
    {
        baseTestInstance.testWsOrderBook();
        Helper.Green(" [C#] OrderBook tests passed");
    }

    static void OrderRouterTests()
    {
        var failed = OrderRouterTest.RunAll();
        if (failed > 0)
        {
            throw new Exception("[C#] " + failed.ToString() + " OrderRouter tests failed");
        }
        Helper.Green(" [C#] OrderRouter tests passed");
    }

    static async Task WsDispatchOrderTests()
    {
        await baseTestInstance.testWsDispatchSettlesAfterHandlerReturns();
        Helper.Green(" [C#] WebSocketClient dispatch settle order tests passed");
    }

    static async Task WsBacklogDrainTests()
    {
        await baseTestInstance.testWsClientDrainsInboundBurstBeforeSettling();
        await baseTestInstance.testWsFutureDoesNotHijackReceivingThread();
        await baseTestInstance.testWsClientLatestWinsDeferredResolveInBurst();
        await baseTestInstance.testWsClientRejectPreservesWriteOnceSemanticsInBatch();
        await baseTestInstance.testWsClientDecodesLargeAndFragmentedFramesOver64KiB();
        Helper.Green(" [C#] WebSocketClient backlog drain tests passed");
    }

    static async Task WsClientRetirementRaceTests()
    {
        await baseTestInstance.testWsClientRetirementRace();
        Helper.Green(" [C#] WebSocketClient retirement race tests passed");
    }

    static void RaceConditionTests()
    {
        var res = baseTestInstance.RaceTest();
        res.Wait();
        Helper.Green(" [C#] RaceCondition tests passed");
    }
}
