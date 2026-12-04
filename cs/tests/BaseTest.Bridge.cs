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
    public void AssertDeepEqual(Exchange exchange, object skippedProperties, object method, object a, object b)
    {
        a = testMainClass.detypeForComparison(a);
        b = testMainClass.detypeForComparison(b);
        assert(Exchange.Json(a) == Exchange.Json(b), "two dicts do not match: " + Exchange.Json(a) + " != " + Exchange.Json(b) + method);
    }

    public object exchangeProp(Exchange exchange, object key, object defaultValue = null)
    {
        object value = exchange.getProperty(exchange, ((object)key).ToString());
        if (!isEqual(value, null))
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
