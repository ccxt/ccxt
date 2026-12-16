using Newtonsoft.Json;

using System.Text.RegularExpressions;

namespace ccxt;

using dict = Dictionary<string, object>;

public partial class BaseExchange
{

    private bool isHttpMethod(string method)
    {
        return method == "get" || method == "post" || method == "delete" || method == "put" || method == "patch";
    }


    // Declared types spell Dictionary<string, object> out (never the file-local `dict` alias, which
    // stays expression-position only) so the classifier's string-keyed type tables name them verbatim.
    public Dictionary<string, object> keysort(IDictionary<string, List<object>> parameters)
    {
        var keys = new List<string>(parameters.Keys);
        keys.Sort();
        var outDict = new dict();
        foreach (string key in keys)
        {
            outDict.Add(key, parameters[key]);
        }
        return outDict;
    }

    public Dictionary<string, object> keysort(object parameters2)
    {
        var parameters = (IDictionary<string, object>)parameters2;
        var keys = new List<string>(parameters.Keys);
        keys.Sort();
        var outDict = new dict();
        foreach (string key in keys)
        {
            outDict.Add(key, parameters[key]);
        }
        return outDict;
    }

    public List<string> sort(object inputListObj)
    {
        var sortedList = new List<string>();

        if (inputListObj is IList<string> stringList)
        {
            sortedList.AddRange(stringList);
        }
        else if (inputListObj is IList<object> objectList)
        {
            foreach (var item in objectList)
            {
                if (item is string str)
                {
                    sortedList.Add(str);
                }
            }
        }
        else
        {
            // Unsupported type; return empty list
            return sortedList;
        }

        sortedList.Sort();
        return sortedList;
    }


    // list params (e.g. batch-order bodies) flow through fetch2 into omit and must
    // pass through untouched, so the object-receiver overloads stay object-returning
    public object omit(object a, params object[] parameters)
    {
        var keys = new List<object>();
        foreach (object parameter in parameters)
        {
            keys.Add(parameter);
        }
        return omit(a, keys);
    }

    public object omit(object aa, object k)
    {
        if (aa is (IList<object>))
        {
            return aa;
        }
        List<string> keys = null;
        if (k is (string))
        {
            keys = new List<string>() { (string)k };
        }
        else
        {
            var myList = (List<object>)k;
            keys = myList.Select(s => (string)s).ToList();
        }
        // var keys = new List<string>() { (string)k };
        var a = (IDictionary<string, object>)aa;
        var outDict = new dict();
        var aKeys = new List<string>(a.Keys);
        foreach (string key in aKeys)
        {
            if (!keys.Contains(key))
            {
                outDict.Add(key, a[key]);
            }
        }
        return outDict;
    }

    // A Dictionary<string, object> receiver can never be the pass-through above (the concrete
    // class implements no IList, and no box reaching omit derives from it): both dict-receiver
    // overloads hand back the fresh outDict, the object key form through the same object path.
    public Dictionary<string, object> omit(Dictionary<string, object> a, string key)
    {
        var keys = new List<object>();
        keys.Add(key);
        return omit(a, keys);
    }

    public Dictionary<string, object> omit(Dictionary<string, object> a, object k)
    {
        return (dict)omit((object)a, k);
    }

    // Same for an interface-typed receiver: no type in the tree implements both
    // IDictionary<string, object> and IList<object>, so the pass-through branch is
    // unreachable and the object path hands back the fresh outDict (cast back below).
    public Dictionary<string, object> omit(IDictionary<string, object> a, string key)
    {
        var keys = new List<object>();
        keys.Add(key);
        return (dict)omit((object)a, keys);
    }

    public Dictionary<string, object> omit(IDictionary<string, object> a, object k)
    {
        return (dict)omit((object)a, k);
    }

    // Multi-key varargs overloads for dictionary receivers so 3+ arg omits keep Dictionary return type.
    public Dictionary<string, object> omit(Dictionary<string, object> a, params object[] parameters)
    {
        var keys = new List<object>();
        foreach (object parameter in parameters)
        {
            keys.Add(parameter);
        }
        return omit(a, (object)keys);
    }

    public Dictionary<string, object> omit(IDictionary<string, object> a, params object[] parameters)
    {
        var keys = new List<object>();
        foreach (object parameter in parameters)
        {
            keys.Add(parameter);
        }
        return omit(a, (object)keys);
    }

    // Concatenate two IList instances into a fresh List<object>, or return null.
    public List<object> arrayConcat(object aa, object bb)
    {
        if (aa is System.Collections.IList aList && bb is System.Collections.IList bList)
        {
            var outList = new List<object>(aList.Count + bList.Count);
            foreach (var elem in aList)
                outList.Add(elem);
            foreach (var elem in bList)
                outList.Add(elem);
            return outList;
        }
        return null;
    }

    public List<T> arrayConcat<T>(IList<T> aa, IList<T> bb) where T : struct
    {
        if (aa == null || bb == null)
            return null;
        var outList = new List<T>(aa.Count + bb.Count);
        outList.AddRange(aa);
        outList.AddRange(bb);
        return outList;
    }

    public List<Transaction> arrayConcat(IList<Transaction> aa, IList<Transaction> bb)
    {
        if (aa == null || bb == null)
            return null;
        var outList = new List<Transaction>(aa.Count + bb.Count);
        outList.AddRange(aa);
        outList.AddRange(bb);
        return outList;
    }

    // public List<object> aggregate(object bidasks)
    // {
    //     var outList = new List<object>();
    //     return outList; // stub to override
    // }

    public List<object> aggregate(object bidasks)
    {
        var result = new Dictionary<double, double>();

        if (bidasks is IList<object> list)
        {
            foreach (var entry in list)
            {
                if (entry is IList<object> pair && pair.Count >= 2)
                {
                    double price = Convert.ToDouble(pair[0]);
                    double volume = Convert.ToDouble(pair[1]);

                    if (volume > 0)
                    {
                        if (!result.ContainsKey(price))
                        {
                            result[price] = 0;
                        }
                        result[price] += volume;
                    }
                }
            }
        }

        var res = result
            .Select(kv => new List<object> { kv.Key, kv.Value })
            .ToList();
        return res.Select(x => (object)x).ToList();
    }

    // public List<object> filterByValueSinceLimit(object aa, object key, object value, object since, object limit, object timestamp = null, object tail = null)
    // {
    //     tail ??= false;
    //     var a = (List<object>)aa;
    //     var outList = new List<object>();
    //     foreach (object elem in a)
    //     {
    //         var elemDict = (dict)elem;
    //         if (elemDict[(string)key].ToString() == value)
    //         {
    //             outList.Add(elem);
    //         }
    //     }
    //     return outList;
    // }

    // public List<object> filterBySinceLimit(object a, object since, object limit, object key = null, object tail2 = null)
    // {
    //     var list = (List<object>)a;
    //     key ??= "timestamp";
    //     tail2 ??= false;
    //     var tail = (bool)tail2;
    //     var outList = new List<object>();
    //     if (tail)
    //     {
    //         list.Reverse();
    //     }
    //     foreach (object elem in list)
    //     {
    //         outList.Add(elem);
    //     }

    //     return outList;
    // }


    public List<object> extractParams(object str)
    {
        var regex = new Regex(@"\{([^\}]+)\}");
        var matches = regex.Matches((string)str);
        var outList = new List<object>();
        foreach (Match match in matches)
        {
            outList.Add(match.Groups[1].Value);
        }
        return outList;
    }


    public bool isJsonEncodedObject(object str)
    {
        var str2 = str as string;
        return str2 != null && (str2.StartsWith("{") || str2.StartsWith("["));
    }

    public string json(object obj)
    {
        if (obj is ccxt.pro.IOrderBook)
        {
            // tmp fix, not this prevents the Collection was modified; enumeration operation may not execute error wtf
            var ob = (ccxt.pro.IOrderBook)obj;
            var copy = ob.Copy();
            try
            {
                return Json(copy);
            }
            catch (Exception e)
            {
                throw e;
            }
        }
        return Json(obj);
    }

    public static string Json(object obj)
    {
        if (obj == null)
            return null;
        // Check if the object is an exception
        if (obj is Exception ex)
        {
            var errorObj = new { name = ex.GetType().Name };
            return JsonConvert.SerializeObject(errorObj);
        }

        return JsonConvert.SerializeObject(obj);
    }

}
