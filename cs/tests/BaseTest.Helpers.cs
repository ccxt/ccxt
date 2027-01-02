using System.Collections;
using System.Collections.Concurrent;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using ccxt;
using Newtonsoft.Json;

namespace Tests;

using dict = Dictionary<string, object>;

public partial class testMainClass : BaseTest
{
    public static SharedMethods testSharedMethods = new SharedMethods();
    public static string EXT = "cs", LANG = "C#", PROXY_TEST_FILE_NAME = "proxies", ROOT_DIR = Tests.ccxtBaseDir + "/", NEW_LINE = "\n", httpsAgent = "";
    public static bool IS_SYNCHRONOUS = false;
    public static dict ENV_VARS = null;
    public int LOG_CHARS_LENGTH = 10000;
    public static int TICK_SIZE = Exchange.TICK_SIZE, SIGNIFICANT_DIGITS = Exchange.SIGNIFICANT_DIGITS;

    public testMainClass() => initEnv();

    public static BaseExchange initExchange(object exchangeId, object exchangeArgs = null, object isWs2 = null)
    {
        var forcePrediction = getCliArgValue("--prediction");
        if (isWs2 is true && !forcePrediction) exchangeId = "ccxt.pro." + (string)exchangeId;
        return Exchange.DynamicallyCreateInstance((string)exchangeId, exchangeArgs, false, forcePrediction);
    }

    public static bool getCliArgValue(string option) => Tests.args.Contains(option);

    dict getTestFilesSync(object properties, bool ws = false) => null;

    async Task<dict> getTestFiles(object properties, bool ws = false)
    {
        var testFiles = new dict();
        var hasKeys = properties as List<object>;
        hasKeys.Add("features");
        var prefix = ROOT_DIR + (ws ? "cs/tests/Generated/Exchange/Ws/test." : "cs/tests/Generated/Exchange/test.");
        foreach (var key2 in hasKeys)
        {
            var key = key2 as string;
            if (ioFileExists(prefix + key + ".cs"))
                testFiles[key] = GetType().GetMethod("test" + key.Substring(0, 1).ToUpper() + key.Substring(1));
        }
        return testFiles;
    }

    private static dict toDictOrNull(object v) => v as dict ?? (v is IDictionary<string, object> d ? new dict(d) : null);
    private static List<object> toListOrNull(object v) => v as List<object> ?? (v is IList<object> l ? new List<object>(l) : null);

    public string jsonStringify(object a) => JsonConvert.SerializeObject(a);
    public object jsonParse(object a) => JsonHelper.Deserialize((string)a);
    public Dictionary<string, object> jsonParseDict(object a) => toDictOrNull(JsonHelper.Deserialize((string)a));

    void initEnv()
    {
        var parsed = new dict();
        foreach (DictionaryEntry e in Environment.GetEnvironmentVariables()) parsed[(string)e.Key] = e.Value;
        ENV_VARS = parsed;
    }

    static Task close(object exchange) => Task.CompletedTask;

    public static void dump(params object[] values)
    {
        var parts = new List<string>();
        foreach (var v in values)
        {
            if (v == null) { parts.Add("null"); continue; }
            if (v is IList<object> or IDictionary<string, object>) parts.Add(JsonConvert.SerializeObject(v));
            parts.Add(v.ToString());
        }
        Console.WriteLine(string.Join(" ", parts));
    }

    public static bool ioFileExists(object path2) => File.Exists(path2 as string);
    public static object ioFileRead(object path2) => JsonHelper.Deserialize(File.ReadAllText(path2 as string));
    public static List<object> ioFileReadList(object path2) => toListOrNull(ioFileRead(path2));
    public static List<string> ioDirRead(object path2) => Directory.GetFiles(path2 as string).Select(f => Path.GetFileName(f)!).ToList();

    public object callMethodSync(object testFiles2, object methodName, object exchange, params object[] args) => null;

    public async Task<object> callMethod(object testFiles2, object methodName, object exchange, params object[] args)
    {
        var callArgs = new List<object> { exchange };
        foreach (var arg in args)
        {
            if (arg == null) continue;
            if (arg.GetType() == typeof(List<object>)) callArgs.AddRange(arg as List<object>); else callArgs.Add(arg);
        }
        await (Task)((testFiles2 as dict)[methodName as string] as MethodInfo).Invoke(exchange, callArgs.ToArray());
        return null;
    }

    public static Task<object> invokeExchangeDynamically(object exchange, string methodName, params object[] args)
        => callExchangeMethodDynamicallyImpl(exchange, methodName, new List<object>(args ?? Array.Empty<object>()));

    public static async Task<List<object>> invokeExchangeDynamicallyList(object exchange, string methodName, params object[] args)
        => toListOrNull(await invokeExchangeDynamically(exchange, methodName, args));

    public static async Task<Dictionary<string, object>> invokeExchangeDynamicallyDict(object exchange, string methodName, params object[] args)
        => toDictOrNull(await invokeExchangeDynamically(exchange, methodName, args));

    public static async Task<List<Dictionary<string, object>>> invokeExchangeDynamicallyDictList(object exchange, string methodName, params object[] args)
    {
        var res = await invokeExchangeDynamically(exchange, methodName, args);
        if (res is List<dict> typed) return typed;
        return res is IList<object> list ? list.Select(toDictOrNull).ToList() : null;
    }

    public Task<object> callExchangeMethodDynamically(object exchange, object methodName, params object[] args)
        => callExchangeMethodDynamicallyImpl(exchange, (string)methodName, args.Length == 0 ? new List<object>() : args[0] as List<object>);

    private static async Task<object> callExchangeMethodDynamicallyImpl(object exchange, string methodName, List<object> realArgs)
    {
        realArgs ??= new List<object>();
        var method = BaseExchange.ResolveMethod(exchange.GetType(), methodName);
        var parameters = method.GetParameters();
        var newArgs = new object[parameters.Length];
        for (int i = 0; i < Math.Min(parameters.Length, realArgs.Count); i++) newArgs[i] = realArgs[i];
        var res = method.Invoke(exchange, BaseExchange.coerceArgs(method, newArgs));
        return detypeForComparison(resolveLiveWsStructure(exchange, await awaitAnyTask(res)));
    }

    private static object resolveLiveWsStructure(object exchange, object value)
        => value is ccxt.pro.IOrderBook book && exchange is BaseExchange ex && ex.orderbooks != null && book.symbol != null && ex.orderbooks.ContainsKey(book.symbol) && ex.orderbooks[book.symbol] is { } live ? live : value;

    private static async Task<object> awaitAnyTask(object res)
    {
        var task = (Task)res;
        await task.ConfigureAwait(false);
        return task.GetType().GetProperty("Result")?.GetValue(task);
    }

    private static readonly ConcurrentDictionary<Type, FieldInfo[]> typedStructFields = new();
    private static readonly HashSet<string> rowShapedStructs = new() { "OHLCV", "OHLCVC" };

    private static bool isUnifiedStruct(Type t) => t.IsValueType && !t.IsPrimitive && !t.IsEnum && t.Namespace == "ccxt" && !t.IsGenericType;
    private static bool isStringDict(Type t) => t.IsGenericType && t.GetGenericTypeDefinition() == typeof(Dictionary<,>) && t.GetGenericArguments()[0] == typeof(string);
    private static Type unifiedElementType(Type t) => t.GetInterfaces().Where(i => i.IsGenericType && i.GetGenericTypeDefinition() == typeof(IEnumerable<>)).Select(i => i.GetGenericArguments()[0]).FirstOrDefault(isUnifiedStruct);
    private static bool isProjectable(Type t) => isUnifiedStruct(t) || unifiedElementType(t) != null;
    private static string unifiedKeyOf(string name) => name switch { "eventId" => "event", "baseCurrency" => "base", _ => name };
    private static object unwrapListInfo(object v) => v is IDictionary<string, object> d && d.Count == 1 && d.ContainsKey("response") && d["response"] is IList ? d["response"] : v;

    private static dict copyEntries(IDictionary src, dict dst = null)
    {
        dst ??= new dict();
        foreach (DictionaryEntry e in src) dst[Convert.ToString(e.Key)] = detypeForComparison(e.Value);
        return dst;
    }

    public static List<object> detypeForComparison<T>(List<T> value)
        => value == null ? null : value is List<object> already ? already : value.Select(x => detypeForComparison(x)).ToList();

    public static Dictionary<string, object> detypeForComparison<T>(Dictionary<string, T> value)
        => value == null ? null : value is dict already ? already : value.ToDictionary(kv => kv.Key, kv => detypeForComparison(kv.Value));

    public static Dictionary<string, object> detypeForComparison(Balances value) => detypeStruct(value, typeof(Balances)) as dict;

    public static object detypeForComparison(object value)
    {
        if (value == null) return null;
        var type = value.GetType();
        if (isUnifiedStruct(type)) return detypeStruct(value, type);
        if (unifiedElementType(type) != null && value is IEnumerable rawList) return rawList.Cast<object>().Select(x => detypeForComparison(x)).ToList();
        if (isStringDict(type) && type.GetGenericArguments()[1] != typeof(object) && value is IDictionary narrowDict) return copyEntries(narrowDict);
        if (type.IsGenericType && type.GetGenericTypeDefinition() == typeof(List<>) && value is IList numericList)
        {
            var elem = type.GetGenericArguments()[0];
            if (elem.IsPrimitive || elem == typeof(double) || elem == typeof(Int64) || (elem.IsGenericType && elem.GetGenericTypeDefinition() == typeof(List<>)))
                return numericList.Cast<object>().Select(x => detypeForComparison(x)).ToList();
        }
        return value;
    }

    private static object detypeStruct(object value, Type type)
    {
        var fields = typedStructFields.GetOrAdd(type, t => t.GetFields(BindingFlags.Public | BindingFlags.Instance));
        if (rowShapedStructs.Contains(type.Name)) return fields.Select(f => f.GetValue(value)).ToList();
        var result = new dict();
        var indexer = type.GetProperty("Item", new[] { typeof(string) });
        foreach (var field in fields)
        {
            var fieldValue = field.GetValue(value);
            var ft = field.FieldType;
            if (isStringDict(ft) && indexer != null && indexer.PropertyType == ft.GetGenericArguments()[1] && isProjectable(ft.GetGenericArguments()[1]))
            {
                if (fieldValue is IDictionary inner) copyEntries(inner, result);
                continue;
            }
            if (field.Name == "extra")
            {
                if (fieldValue is IDictionary extraDict) copyEntries(extraDict, result);
                continue;
            }
            if (field.Name == "info" && fieldValue == null) continue;
            if (field.Name == "info") fieldValue = unwrapListInfo(fieldValue);
            result[unifiedKeyOf(field.Name)] = detypeForComparison(fieldValue);
        }
        return result;
    }

    public object callExchangeMethodDynamicallySync(object exchange, object methodName, params object[] args)
        => throw new Exception("This functions shouldn't be used in C#");

    public static void exitScript(int exit = 0) => Environment.Exit(exit);

    public static object getExchangeProp(object exchange, object prop, object defaultValue = null)
    {
        try { return exchange.GetType().GetProperty(prop as string)?.GetValue(exchange) ?? defaultValue; }
        catch (Exception) { return defaultValue; }
    }

    public static void setExchangeProp(object exchange, object prop, object value)
    {
        try { exchange.GetType().GetProperty(prop as string).SetValue(exchange, value); }
        catch (Exception) { }
    }

    public string exceptionMessage(object exc)
    {
        var msg = (exc as Exception)?.ToString() ?? "Exception occurred, but no message available.";
        return msg.Substring(0, Math.Min(LOG_CHARS_LENGTH, msg.Length));
    }

    public Exception getRootException(Exception exc) => exc is AggregateException && exc.InnerException != null ? exc.InnerException : exc;

    public BaseExchange setFetchResponse(object exchange2, object response)
    {
        var ex = exchange2 as BaseExchange;
        ex.fetchResponse = response;
        ex.fetchResponseByUrl = null;
        return ex;
    }

    public BaseExchange setFetchResponseByUrl(object exchange2, object responsesByUrl)
    {
        var ex = exchange2 as BaseExchange;
        ex.fetchResponseByUrl = responsesByUrl;
        return ex;
    }

    private static BaseExchange.WebSocketClient wsClient(object exchange, object url) => (exchange as BaseExchange).client((string)url);
    private static readonly HashSet<object> wsCompletedClients = new();

    public object setupWsMockTransport(object exchange2, object url)
    {
        var c = wsClient(exchange2, url);
        c.startedConnecting = c.isConnected = c.isMock = true;
        c.connected.TrySetResult(true);
        return exchange2 as BaseExchange;
    }

    public void injectWsMessage(object exchange2, object url, object message) => wsClient(exchange2, url).dispatchMessage(message);
    public List<object> getWsSentMessages(object exchange2, object url) => wsClient(exchange2, url).mockSentMessages;
    public bool wsClientHasPendingFutures(object exchange2, object url) => wsClient(exchange2, url).futures.Count > 0;

    public void markWsTestCompleted(object exchange2, object url)
    {
        var c = wsClient(exchange2, url);
        lock (wsCompletedClients) wsCompletedClients.Add(c);
    }

    public bool isWsTestCompleted(object exchange2, object url)
    {
        var c = wsClient(exchange2, url);
        lock (wsCompletedClients) return wsCompletedClients.Contains(c);
    }

    public void rejectPendingWsFutures(object exchange2, object url)
    {
        var c = wsClient(exchange2, url);
        foreach (var h in new List<string>(c.futures.Keys))
            c.reject(new ExchangeError("static ws test: the injected messages did not resolve the watch future"), h);
    }

    public bool isSync() => false;
    public string getExt() => EXT;
    public string getLang() => LANG;
    public Dictionary<string, object> getEnvVars() => ENV_VARS;
    public string getRootDir() => ROOT_DIR;
    public bool isWindows() => RuntimeInformation.IsOSPlatform(OSPlatform.Windows);
    public bool isLinux() => RuntimeInformation.IsOSPlatform(OSPlatform.Linux);
    public bool isAmd64() => RuntimeInformation.ProcessArchitecture == Architecture.X64;
    public string convertAscii(string input) => Regex.Replace(System.Web.HttpUtility.UrlDecode(input), @"(?<=\.[0-9]*[1-9])0+\b|(?<=\d)\.0+\b", "");
}
