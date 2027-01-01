using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;

namespace Tests;

using ccxt;

public partial class BaseTest
{
    // the lookup rules of SafeValueN before the direct paths, kept as the reference
    private static object ReferenceSafeValue(object obj, List<object> keys, object defaultValue)
    {
        if (obj == null)
            return defaultValue;
        if (obj.GetType().IsArray)
            obj = new List<object>((object[])obj);
        if (obj is IDictionary<string, object> dict)
        {
            foreach (var key in keys)
            {
                if (key == null || !dict.ContainsKey(key.ToString()))
                    continue;
                var value = dict[key.ToString()];
                if (value == null || value.ToString().Length == 0)
                    continue;
                return value;
            }
            return defaultValue;
        }
        if (obj is System.Collections.IDictionary typed)
        {
            var members = new Dictionary<string, object>();
            foreach (System.Collections.DictionaryEntry entry in typed)
                members[entry.Key.ToString()] = entry.Value;
            return ReferenceSafeValue(members, keys, defaultValue);
        }
        if (obj is IReadOnlyList<object> texts && obj is not IList<object>)
            obj = texts.ToList();
        if (obj is IList<object> list)
        {
            foreach (var key in keys)
            {
                if (Int32.TryParse(key.ToString(), out int index) && list.ElementAtOrDefault(index) != null)
                    return list[index];
            }
        }
        return defaultValue;
    }

    private static Int64? ReferenceSafeInteger(object result, object defaultValue)
    {
        Int64? fallback = (defaultValue == null) ? null : Convert.ToInt64(defaultValue);
        if (result == null || result.ToString().Length == 0)
            return fallback;
        try
        {
            if (result is string text && text.IndexOf(".") > -1)
                return Convert.ToInt64(Convert.ToDouble(result, CultureInfo.InvariantCulture));
            return Convert.ToInt64(result);
        }
        catch (Exception)
        {
            return fallback;
        }
    }

    private static double? ReferenceSafeFloat(object result, object defaultValue)
    {
        double? fallback = (defaultValue == null) ? null : Convert.ToDouble(defaultValue, CultureInfo.InvariantCulture);
        if (result == null)
            return fallback;
        try
        {
            return Convert.ToDouble(result, CultureInfo.InvariantCulture);
        }
        catch (Exception)
        {
            return fallback;
        }
    }

    private sealed class Unprintable
    {
        public override string ToString() => "";
    }

    private static string Outcome(Func<object> read)
    {
        try
        {
            var value = read();
            return (value == null) ? "null" : value.GetType().Name + ":" + System.Runtime.CompilerServices.RuntimeHelpers.GetHashCode(value is ValueType || value is string ? null : value) + ":" + value;
        }
        catch (Exception e)
        {
            return e.GetType().Name;
        }
    }

    public void testSafeLookups()
    {
        var exchange = new ccxt.Exchange();
        var values = new object[] { null, "", " ", "0", "a", "12", "1.9", "-5", "1e3", 0, 7, -7, 5L, long.MaxValue, 0.0, 1.5, 2.5, 1e300, double.NaN, 1.5m, 3f, (short)4, (byte)5, 6u, true, false, 'c',
            new Dictionary<string, object>(), new Dictionary<string, object>() { { "x", 1 } }, new List<object>(), new List<object>() { 1 }, new List<string>() { "s" }, new Unprintable(), new System.Numerics.BigInteger(9), new object[] { 1 } };
        var map = new Dictionary<string, object>();
        for (var i = 0; i < values.Length; i++)
        {
            map[i.ToString()] = values[i];
        }
        var cache = new ccxt.pro.SlimConcurrentList<object>();
        cache.AddRange(values);
        var texts = new List<string>() { "a", "", null, "12", "1.5" };
        var typedMap = new Dictionary<string, string>() { { "0", "a" }, { "1", "" }, { "2", null }, { "3", "12" }, { "x", "1.5" } };
        var containers = new object[] { cache, texts, typedMap, new Dictionary<string, long>() { { "0", 0 }, { "x", 7 } }, null, map, new ConcurrentDictionary<string, object>(map), values.ToList(), values, new ccxt.pro.SlimConcurrentList<object>(), new Dictionary<string, object>(), new List<object>(), "text", 5 };
        var keys = new List<object>() { null, "", "x", "-1", "+1", "1.0", " 2", -1, int.MaxValue, 3L, (long)int.MaxValue + 1, 2.0, true, "99" };
        for (var i = 0; i <= values.Length; i++)
        {
            keys.Add(i);
            keys.Add(i.ToString());
        }
        var count = 0;
        foreach (var container in containers)
        {
            foreach (var key in keys)
            {
                foreach (var fallback in new object[] { null, 8L, "9" })
                {
                    var one = new List<object>() { key };
                    var two = new List<object>() { "none", key };
                    var name = (container == null ? "null" : container.GetType().Name) + "[" + key + "] default " + fallback;
                    var want = Outcome(() => ReferenceSafeValue(container, one, fallback));
                    Assert(Outcome(() => exchange.safeValue(container, key, fallback)) == want, "safeValue " + name + " want " + want + " got " + Outcome(() => exchange.safeValue(container, key, fallback)));
                    Assert(Outcome(() => ccxt.Exchange.SafeValue(container, key, fallback)) == want, "SafeValue " + name);
                    Assert(Outcome(() => exchange.safeValueN(container, one, fallback)) == want, "safeValueN " + name);
                    Assert(Outcome(() => exchange.safeValue2(container, "none", key, fallback)) == Outcome(() => ReferenceSafeValue(container, two, fallback)), "safeValue2 " + name);
                    var wantInteger = Outcome(() => ReferenceSafeInteger(ReferenceSafeValue(container, one, fallback), fallback));
                    Assert(Outcome(() => exchange.safeInteger(container, key, fallback)) == wantInteger, "safeInteger " + name + " want " + wantInteger);
                    Assert(Outcome(() => exchange.safeIntegerN(container, one, fallback)) == wantInteger, "safeIntegerN " + name);
                    var wantFloat = Outcome(() => ReferenceSafeFloat(ReferenceSafeValue(container, one, fallback), fallback));
                    Assert(Outcome(() => exchange.safeFloat(container, key, fallback)) == wantFloat, "safeFloat " + name + " want " + wantFloat);
                    Assert(Outcome(() => exchange.safeFloatN(container, one, fallback)) == wantFloat, "safeFloatN " + name);
                    count++;
                }
            }
        }
        Assert(count > 2000, "the lookup matrix did not run");
    }
}
