using System.Globalization;

namespace Tests;

using ccxt;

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

    public static object getValue(object a, object b) => testGetValue((a is ValueType || (a is System.Collections.IList && !(a is IList<object>))) ? testMainClass.detypeForComparison(a) : a, b);

    private static object testGetValue(object value2, object key)
    {
        if (value2 == null || key == null)
        {
            return null;
        }
        if (value2 is string str)
        {
            return (str[Convert.ToInt32(key)]).ToString();
        }
        object value = (value2.GetType().IsArray && !(value2 is IList<object>)) ? new List<object>((object[])value2) : value2;
        if (value is IDictionary<string, object> dictValue)
        {
            return dictValue.ContainsKey((string)key) ? dictValue[(string)key] : null;
        }
        if (value2 is System.Collections.IDictionary)
        {
            IDictionary<string, object> dict = Exchange.ConvertToDictionaryOfStringObject(value2);
            var strKey = key.ToString();
            return dict.ContainsKey(strKey) ? dict[strKey] : null;
        }
        if (value is IList<object> list)
        {
            int parsed = Convert.ToInt32(key);
            return (parsed >= 0 && parsed < list.Count) ? list[parsed] : null;
        }
        if (value is System.Collections.IList genericList && !(value is System.Collections.IDictionary) && !(value is string))
        {
            int parsed = Convert.ToInt32(key);
            return (parsed >= 0 && parsed < genericList.Count) ? genericList[parsed] : null;
        }
        if (key is string propKey)
        {
            var prop = value.GetType().GetProperty(propKey);
            return prop?.GetValue(value2, null);
        }
        return null;
    }


    public static int getArrayLength(object a)
    {
        if (a == null) return 0;
        if (a is byte[] byteArray) return byteArray.Length;
        if (a is IList<object> listObj) return listObj.Count;
        if (a is IList<string> listStr) return listStr.Count;
        if (a is string s) return s.Length;
        if (a is System.Collections.ICollection col) return col.Count;
        return 0;
    }
    private static object normalizeIntIfNeeded(object a)
    {
        if (a == null) return null;
        if (a is int || a is uint) return System.Convert.ToInt64(a);
        return a;
    }
    private static bool IsInteger(object value)
    {
        if (value == null)
        {
            return false;
        }
        Type type = value.GetType();
        if (type == typeof(int) || type == typeof(long) || type == typeof(short) || type == typeof(byte) || type == typeof(sbyte) || type == typeof(uint) || type == typeof(ulong) || type == typeof(ushort))
        {
            return true;
        }
        if (type == typeof(float) || type == typeof(double) || type == typeof(decimal))
        {
            decimal decimalValue = Convert.ToDecimal(value);
            return decimalValue == Math.Floor(decimalValue);
        }
        return false;
    }

    private static bool isNumber(object number)
    {
        return Double.TryParse(number.ToString(), out _);
    }

    public static bool isEqual(object a, object b)
    {

        try
        {

            if (a == null && b == null)
            {
                return true;
            }
            else if (a == null || b == null)
            {
                return false;
            }

            if (a.GetType() != b.GetType() && (!isNumber(a) || !isNumber(b)))
            {
                return false;
            }

            // if (a.GetType() != b.GetType())
            // {
            //     return false;
            // }
            if (IsInteger(a) && IsInteger(b))
            {
                return Convert.ToInt64(a) == Convert.ToInt64(b);
            }
            if (a.GetType() == typeof(Int64) && b.GetType() == typeof(Int64))
            {
                return Convert.ToInt64(a) == Convert.ToInt64(b);
            }
            if (a.GetType() == typeof(decimal) || b.GetType() == typeof(decimal))
            {
                return Convert.ToDecimal(a) == Convert.ToDecimal(b);
            }
            else if (a.GetType() == typeof(int))
            {
                return (int)a == (int)b;
            }
            else if (a.GetType() == typeof(double) || b.GetType() == typeof(double))
            {
                return Convert.ToDouble(a) == Convert.ToDouble(b);
            }
            else if (a.GetType() == typeof(decimal) || b.GetType() == typeof(decimal))
            {
                return Convert.ToDecimal(a) == Convert.ToDecimal(b);
            }
            else if (a.GetType() == typeof(Single) || b.GetType() == typeof(Single))
            {
                return Convert.ToSingle(a) == Convert.ToSingle(b);
            }
            // else if (a.GetType() == typeof(double))
            // {
            //     return (double)a == (double)b;
            // }
            else if (a.GetType() == typeof(string))
            {
                return ((string)a) == ((string)b);
            }
            else if (a.GetType() == typeof(bool))
            {
                return ((bool)a) == ((bool)b);
            }
            else
            {
                return false;
            }
        }
        catch (Exception e)
        {
            return false;
        }


    }
    public static bool isTrue(bool a) => a;
    public static bool isTrue(object value)
    {
        if (value == null) { return false; }
        value = normalizeIntIfNeeded(value);
        if (value is bool b) { return b; }
        if (value is Int64 i) { return i != 0; }
        if (value is double d) { return d != 0; }
        if (value is string s) { return s != ""; }
        if (value is IList<object> lo) { return lo.Count > 0; }
        if (value is IList<string> ls) { return ls.Count > 0; }
        if (value is IList<int> li) { return li.Count > 0; }
        if (value is IList<Int64> l64) { return l64.Count > 0; }
        if (value is IList<double> ld) { return ld.Count > 0; }
        if (value is IDictionary<string, object>) { return true; }
        return false;
    }
    public static string rsa(object request, object secret, Delegate alg = null) => Exchange.Rsa(request, secret, alg);
    public static string sha1() => "sha1";
    public static string sha256() => "sha256";
    public static string md5() => "md5";
    public static string secp256k1() => "secp256k1";
    public bool equals(object a, object b)
    {
        a = testMainClass.detypeForComparison(a);
        b = testMainClass.detypeForComparison(b);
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

    public object DeepEqual(object a, object b)
    {
        return Exchange.Json(testMainClass.detypeForComparison(a)) == Exchange.Json(testMainClass.detypeForComparison(b));
    }

    public void AssertDeepEqual(Exchange exchange, object skippedProperties, object method, object a, object b)
    {
        a = testMainClass.detypeForComparison(a);
        b = testMainClass.detypeForComparison(b);
        assert(DeepEqual(a, b), "two dicts do not match: " + Exchange.Json(a) + " != " + Exchange.Json(b) + method);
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
