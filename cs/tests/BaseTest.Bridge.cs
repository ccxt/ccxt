using System.Globalization;

namespace Tests;

using ccxt;

using dict = System.Collections.Generic.Dictionary<string, object>;

public class Helper
{
    public static void Green(string message)
    {
        System.Console.ForegroundColor = System.ConsoleColor.Green;
        System.Console.WriteLine(message);
        System.Console.ResetColor();
    }

    public static void Red(string message)
    {
        System.Console.ForegroundColor = System.ConsoleColor.Red;
        System.Console.WriteLine(message);
        System.Console.ResetColor();
    }

    public static void Warn(string message)
    {
        System.Console.ForegroundColor = System.ConsoleColor.Yellow;
        System.Console.WriteLine(message);
        System.Console.ResetColor();
    }
}

public partial class BaseTest
{
    public static void Assert(object condition2, object message2 = null)
    {
        var condition = true;
        // var condition = (bool)condition2;
        if (condition2 == null)
        {
            condition = false;
        }
        else if (condition2.GetType() == typeof(bool))
        {
            condition = (bool)condition2;
        }
        var message = message2?.ToString();
        if (!condition)
        {
            var errorMessage = "Assertion failed";
            if (message != null)
            {
                errorMessage += ": " + message;
            }
            throw new Exception(errorMessage);
        }
    }

    public static void assert(object condition, object message) => Assert(condition, message);
}

public partial class BaseTest
{
    public int TRUNCATE = ccxt.Exchange.TRUNCATE;
    public int DECIMAL_PLACES = ccxt.Exchange.DECIMAL_PLACES;
    public int ROUND = ccxt.Exchange.ROUND;
    public int ROUND_UP = ccxt.Exchange.ROUND_UP;
    public int ROUND_DOWN = ccxt.Exchange.ROUND_DOWN;
    public int SIGNIFICANT_DIGITS = ccxt.Exchange.SIGNIFICANT_DIGITS;
    public int TICK_SIZE = ccxt.Exchange.TICK_SIZE;
    public int NO_PADDING = ccxt.Exchange.NO_PADDING;
    public int PAD_WITH_ZERO = ccxt.Exchange.PAD_WITH_ZERO;

    // public ccxt.Precise Precise = ccxt.Precise;
    // initialize methods used here; (improve this later)
}

public partial class BaseTest
{

    // bridges to make auxiliary methods available in tests
    //

    // the S57 typed twins mirror Exchange.TranspileHelpers.cs: a generated test file's
    // numerically typed residue must resolve exactly like the library's copy of the
    // same expression (the bridge is what the tests' bare calls bind to)
    public static object mod(object a, object b) => Exchange.mod(a, b);
    public static Int64 mod(Int64 a, Int64 b) => Exchange.mod(a, b);
    public static Int64 mod(double a, double b) => Exchange.mod(a, b);
    public static Int64? mod(Int64? a, Int64? b) => Exchange.mod(a, b);

    public string decimalToPrecision(object a, object b, object c = null, object d = null, object e = null) => Exchange.DecimalToPrecision(a, b, c, d, e);
    public virtual string numberToString(object number) => Exchange.NumberToString(number);
    public static Task<List<object>> promiseAll(object a) => ccxt.Exchange.PromiseAll(a);
    public static object getValue(object a, object b) => Exchange.GetValue((a is ValueType || (a is System.Collections.IList && !(a is IList<object>))) ? toComparable(a) : a, b);

    // struct-aware compare seam (test harness only): a unified struct (Ticker, Order, ...) or a
    // collection of them becomes the plain dict/list the fixtures hold; anything else passes through
    public static object toComparable(object a) => testMainClass.detypeForComparison(a);
    public static dict toDict(object a) => (dict)testMainClass.detypeForComparison(a);

    public static bool inOp(object a, object b) => Exchange.InOp(a, b);
    // typed twin mirroring Exchange.TranspileHelpers.cs (S58): Dictionary<string, object> + string
    // takes InOp's IDictionary branch (a Dictionary is not an IList), ContainsKey behind null guards
    public static bool inOp(Dictionary<string, object> a, string b) => Exchange.InOp(a, b);
    public static int getIndexOf(object a, object b) => Exchange.getIndexOf(a, b);
    public static int getArrayLength(object a) => Exchange.getArrayLength(a);
    // typed twins mirroring Exchange.TranspileHelpers.cs (S58): a generated test operand that is
    // statically List<object>/IList<object> must resolve to the library's own list branch
    public static int getArrayLength(List<object> a) => Exchange.getArrayLength(a);
    public static int getArrayLength(IList<object> a) => Exchange.getArrayLength(a);
    public static bool isLessThan(object a, object b) => Exchange.isLessThan(a, b);
    public static bool isGreaterThan(object a, object b) => Exchange.isGreaterThan(a, b);
    public static bool isGreaterThanOrEqual(object a, object b) => Exchange.isGreaterThanOrEqual(a, b);
    public static bool isLessThanOrEqual(object a, object b) => Exchange.isLessThanOrEqual(a, b);
    public static object postFixIncrement(ref object a) => Exchange.postFixIncrement(ref a);
    public static int postFixIncrement(ref int a) => Exchange.postFixIncrement(ref a);
    public static Int64 postFixIncrement(ref Int64 a) => Exchange.postFixIncrement(ref a);
    public static double postFixIncrement(ref double a) => Exchange.postFixIncrement(ref a);
    public static double postFixDecrement(ref double a) => Exchange.postFixDecrement(ref a);
    // the (ref object) prefix twins mirror Exchange.TranspileHelpers.cs: `-x` / `+x` on a
    // local that cannot be typed (string?, Int64?, List/IDictionary, ...) print
    // prefixUnaryNeg (ref x) / prefixUnaryPlus (ref x) with the local still `object`
    public static object prefixUnaryNeg(ref object a) => Exchange.prefixUnaryNeg(ref a);
    public static int prefixUnaryNeg(ref int a) => Exchange.prefixUnaryNeg(ref a);
    public static Int64 prefixUnaryNeg(ref Int64 a) => Exchange.prefixUnaryNeg(ref a);
    public static double prefixUnaryNeg(ref double a) => Exchange.prefixUnaryNeg(ref a);
    public static object prefixUnaryPlus(ref object a) => Exchange.prefixUnaryPlus(ref a);
    public static int prefixUnaryPlus(ref int a) => Exchange.prefixUnaryPlus(ref a);
    public static Int64 prefixUnaryPlus(ref Int64 a) => Exchange.prefixUnaryPlus(ref a);
    public static double prefixUnaryPlus(ref double a) => Exchange.prefixUnaryPlus(ref a);
    // typed ref twins for `x--` counters, mirroring Exchange.TranspileHelpers.cs
    public static object postFixDecrement(ref object a) => Exchange.postFixDecrement(ref a);
    public static int postFixDecrement(ref int a) => Exchange.postFixDecrement(ref a);
    public static Int64 postFixDecrement(ref Int64 a) => Exchange.postFixDecrement(ref a);
    public static object mathMax(object a, object b) => Exchange.mathMax(a, b);
    public static object add(object a, object b) => Exchange.add(a, b);
    // the two string overloads of the base `add` family, so generated test locals that name
    // their string result (`string feedback = add(add(this.id, " "), body)`) compile here as
    // they do in the library. They forward through the object overload on purpose: the tests
    // tier resolved every `add(...)` against add(object, object) before those locals existed,
    // and the base string overloads use string-concat semantics where the object one keeps a
    // null left operand as null — the casts keep every existing call's runtime value identical
    public static string add(string a, string b) => (string)Exchange.add((object)a, (object)b);
    public static string add(string a, object b) => (string)Exchange.add((object)a, b);
    // typed numeric twins mirroring Exchange.TranspileHelpers.cs (S57's overload names): a
    // generated test local whose `a + b` operands are all Int64/int/uint/double must resolve
    // exactly like the library, and both forward to the same unchecked sum the object
    // overload's Int64 / double branches compute
    public static Int64 add(Int64 a, Int64 b) => Exchange.add(a, b);
    public static double add(double a, double b) => Exchange.add(a, b);
    public static object multiply(object a, object b) => Exchange.multiply(a, b);
    // typed arithmetic twins mirroring Exchange.TranspileHelpers.cs: a generated test file
    // whose operands are numerically typed must resolve exactly like the library (the same
    // expression in cs/ccxt binds the typed overload there), so the mirror has to exist or
    // a typed residue declaration would bind (object, object) and return the other box
    public static Int64 multiply(Int64 a, Int64 b) => Exchange.multiply(a, b);
    public static Int64? multiply(Int64? a, Int64? b) => Exchange.multiply(a, b);
    public static object subtract(object a, object b) => Exchange.subtract(a, b);
    public static int subtract(int a, int b) => Exchange.subtract(a, b);
    public static Int64 subtract(Int64 a, Int64 b) => Exchange.subtract(a, b);
    public static double subtract(double a, double b) => Exchange.subtract(a, b);
    public static object divide(object a, object b) => Exchange.divide(a, b);
    public static double divide(Int64 a, Int64 b) => Exchange.divide(a, b);
    public static double divide(double a, double b) => Exchange.divide(a, b);
    public static double? divide(Int64? a, Int64? b) => Exchange.divide(a, b);
    public static string toStringOrNull(object a) => Exchange.toStringOrNull(a);
    public static bool isEqual(object a, object b) => Exchange.isEqual(a, b);
    public static bool isTrue(object a) => Exchange.isTrue(a);
    // typed twin mirroring Exchange.TranspileHelpers.cs (S58): `isTrue` is the identity on a bool
    public static bool isTrue(bool a) => Exchange.isTrue(a);
    public static object encode(object a) => a;
    public static object hash(object request2, Delegate algorithm2 = null, object digest2 = null) => Exchange.Hash(request2, algorithm2, digest2);
    public static string hmac(object request2, object secret2, Delegate algorithm2 = null, string digest = "hex") => Exchange.Hmac(request2, secret2, algorithm2, digest);
    public static string rsa(object request, object secret, Delegate alg = null) => Exchange.Rsa(request, secret, alg);
    // mirrors the base signature, which now names the { r, s, v } dictionary Ecdsa builds
    public static Dictionary<string, object> ecdsa(object request, object secret, Delegate alg = null, Delegate stub = null) => Exchange.Ecdsa(request, secret, alg, stub);
    public string jwt(object data, object secret, Delegate alg = null, bool isRsa = false) => Exchange.Jwt(data, secret, alg, isRsa);
    public static object crc32(object str, object signed2 = null) => Exchange.Crc32(str, signed2);
    public static string sha1() => "sha1";
    public static string sha256() => "sha256";
    public static string sha384() => "sha384";
    public static string sha512() => "sha512";
    public static string md5() => "md5";
    public static string ed25519() => "ed25519";
    public static string keccak() => "keccak";
    public static string secp256k1() => "secp256k1";
    public static object parseFloat(object a) => Exchange.parseFloat(a);
    public static object callDynamically(object obj, object methodName, object[] args = null) => Exchange.callDynamically(obj, methodName, args);
    public static async Task<object> callDynamicallyAsync(object obj, object methodName, object[] args = null) => await Exchange.callDynamicallyAsync(obj, methodName, args);

    public bool equals(object a, object b)
    {
        a = toComparable(a);
        b = toComparable(b);
        if (a is IList<object>)
        {
            var list1 = (IList<object>)a;
            var list2 = (IList<object>)b;
            if (list1.Count != list2.Count)
            {
                return false;
            }
            for (int i = 0; i < list1.Count; i++)
            {
                var item1 = list1[i];
                var item2 = list2[i];
                // recursive comparion
                if (!equals(item1, item2))
                {
                    return false;
                }
            }
            return true;
        }
        else if (a is IDictionary<string, object>)
        {
            var dict1 = a as IDictionary<string, object>;
            var dict2 = b as IDictionary<string, object>;

            var keysA = dict1.Keys;
            foreach (var key in keysA)
            {
                if (!dict2.ContainsKey(key))
                {
                    return false;
                }
                if (!equals(dict1[key], dict2[key]))
                {
                    return false;
                }
            }
            return true;
        }
        return isEqual(a, b);

    }

    // string (not object) so generated `string x = json(...)` locals compile
    public string json(object a)
    {
        return Exchange.Json(a);
    }

    public object DeepEqual(object a, object b)
    {
        return isEqual(json(toComparable(a)), json(toComparable(b)));
    }

    public void AssertDeepEqual(Exchange exchange, object skippedProperties, object method, object a, object b)
    {
        a = toComparable(a);
        b = toComparable(b);
        assert(DeepEqual(a, b), add(add(add(add("two dicts do not match: ", Exchange.Json(a)), " != "), Exchange.Json(b)), method));
    }

    public object exchangeProp(Exchange exchange, object key, object defaultValue = null)
    {
        object value = exchange.getProperty(exchange, ((object)key).ToString());
        if (isTrue(!isEqual(value, null)))
        {
            return value;
        }
        // try UpperCase key also, for other langs
        object keyUpper = exchange.capitalize(((object)key).ToString());
        return exchange.getProperty(exchange, keyUpper, defaultValue);
    }
}



public partial class BaseTest
{
    public async Task testLanguageSpecific()
    {
        // hand-written C#-only: throttler lock under concurrent callers (offline, mocked fetch)
        await MultithreadTest();

        // hand-written C#-only: an idle throttler holds no thread and restarts without losing requests or state (offline)
        await testThrottlerLifecycle();

        // hand-written C#-only: dual-stack (IPv4 + IPv6) transport checks (offline)
        testDualStack();

        // hand-written C#-only: the reflective await must rebox typed dict lists for the untyped pipeline (offline)
        await testFromTypedRebox();

        // hand-written C#-only: a wrong-typed option throws BadRequest (offline)
        testOptionTypes();
    }
}
