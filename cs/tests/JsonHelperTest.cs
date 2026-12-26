using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Numerics;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace Tests;

using ccxt;

public partial class BaseTest
{
    // the implementation JsonHelper.Deserialize had before it read the text directly, kept as the reference
    private static object ReferenceDeserialize(string json)
    {
        using (var sr = new StringReader(json))
        using (var jr = new JsonTextReader(sr) { DateParseHandling = DateParseHandling.None })
        {
            return JsonHelper.ToObject(JToken.ReadFrom(jr));
        }
    }

    // values, runtime types, bits of the doubles and order of the keys
    private static string DescribeJson(object value)
    {
        switch (value)
        {
            case null:
                return "null";
            case Dictionary<string, object> map:
                return "{" + string.Join(",", map.Select(entry => JsonConvert.ToString(entry.Key) + ":" + DescribeJson(entry.Value))) + "}";
            case List<object> list:
                return "[" + string.Join(",", list.Select(DescribeJson)) + "]";
            case double number:
                return "Double " + BitConverter.DoubleToInt64Bits(number);
            case string text:
                return JsonConvert.ToString(text);
            default:
                return value.GetType().Name + " " + value;
        }
    }

    private static string DescribeOutcome(Func<string, object> parse, string json)
    {
        try
        {
            return DescribeJson(parse(json));
        }
        catch (Exception e)
        {
            return e.GetType().FullName + ": " + e.Message;
        }
    }

    private static void AssertSameJson(string json)
    {
        var want = DescribeOutcome(ReferenceDeserialize, json);
        var got = DescribeOutcome(JsonHelper.Deserialize, json);
        Assert(got == want, "JsonHelper.Deserialize(" + json.Substring(0, Math.Min(json.Length, 200)) + ") got " + got.Substring(0, Math.Min(got.Length, 300)) + " want " + want.Substring(0, Math.Min(want.Length, 300)));
    }

    public void testJsonHelper()
    {
        var cases = new List<string>()
        {
            "", " ", "null", "true", "1", "1.5", "\"a\"", "{}", "[]", " [ ] ", "[[],{},[{}],{\"a\":[]}]", "[null,true,false,undefined]",
            "[0,-0,1,-1,9223372036854775807,-9223372036854775808,9223372036854775808,123456789012345678901234567890]",
            "[0.1,1.0,1.10,-0.0,1e5,1E+5,1e-7,1e400,-1e400,1e-400,0.1234567890123456789,NaN,Infinity,-Infinity]",
            "[01,0x10,.5,1.]", "[+1]", "[1e]", "[-]", "[1_0]",
            "[\"\",\"é\",\"日本\",\"\\u00e9\",\"\\ud83d\\ude00\",\"\\ud83d\",\"\\/\\\"\\\\\\b\\f\\n\\r\\t\",\"\\x\"]", "[\"a\nb\"]", "['a']", "{'a':1}", "{a:1}", "{1:2}",
            "[\"2015-11-23T00:00:00\",\"/Date(1700000000000)/\"]",
            "{\"a\":1,\"b\":2,\"a\":3}", "{\"a\":{\"x\":1},\"a\":{\"y\":2}}", "{\"\":1}",
            "{\"a\"}", "{\"a\":}", "{\"a\":1,}", "{,}", "{\"a\":1 \"b\":2}", "[1,]", "[,1]", "[1,,2]", "[1 2]", "[1", "{\"a\":1", "[1}", "{\"a\":1]", "]", "}", "[", "{", "{\"a", "{\"a\":",
            "{\"a\":1} trailing", "{\"a\":1}{\"b\":2}", "[1]]", "<html></html>",
            "[1/*c*/,2]", "/*c*/{\"a\":1}", "{/*c*/\"a\":/*c*/1}", "[1] // c", "[new Date(1)]", "new Date(1)",
        };
        foreach (var depth in new int[] { 10, 63, 64, 65, 66, 128, 129, 1000 })
        {
            cases.Add(new string('[', depth) + new string(']', depth));
        }
        var sample = "{\"code\":\"0\",\"data\":[{\"px\":\"1.50\",\"sz\":2.50,\"ts\":1700000000000,\"ok\":true,\"n\":null,\"s\":\"a\\\"\\u00e9é\"},[-1.5e3,0]]} ";
        for (var end = 0; end <= sample.Length; end++)
        {
            cases.Add(sample.Substring(0, end));
        }
        foreach (var json in cases)
        {
            AssertSameJson(json);
        }
        foreach (var folder in new string[] { "request", "response", "ws" })
        {
            foreach (var file in Directory.GetFiles(testMainClass.ROOT_DIR + "ts/src/test/static/" + folder, "*.json"))
            {
                AssertSameJson(File.ReadAllText(file));
            }
        }
    }
}
