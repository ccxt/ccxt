namespace ccxt;

using System.Globalization;

using dict = IDictionary<string, object>;
using list = List<object>;

public partial class BaseExchange
{
    public List<object> sortBy(object array, object value1, object desc2 = null, object defaultValue2 = null)
    {
        return sortBy<object>((IList<object>)array, value1, desc2, defaultValue2);
    }

    // typed rows (List<Dictionary<string, object>>) keep their element type through the sort
    public List<T> sortBy<T>(IList<T> array, object value1, object desc2 = null, object defaultValue2 = null)
    {
        desc2 ??= false;
        var defaultValue = defaultValue2 ?? 0; // ts parity: generic.ts defaults the sort fallback to 0, not the empty string
        var desc = (bool)desc2;
        var list = array;

        if (value1.GetType() == typeof(string))
        {
            var key = (string)value1;
            var sortedList2 = list.OrderBy(x => x is IDictionary<string, object> d ? d[key] : SafeValue(x, key), sortKeyComparer).ToList();
            if (desc)
                sortedList2.Reverse();
            return sortedList2;
        }
        else
        {
            var value = (int)value1;
            var sortedList = list.OrderBy(x =>
            {
                if (x.GetType() == typeof(list))
                {
                    return ((list)(object)x)[value];
                }
                return defaultValue;
            }, sortKeyComparer).ToList();

            if (desc)
                sortedList.Reverse();

            return sortedList;
        }
    }

    public List<LongShortRatio> sortBy(IList<LongShortRatio> array, object value1, object desc2 = null, object defaultValue2 = null)
    {
        desc2 ??= false;
        var defaultValue = defaultValue2 ?? 0;
        var desc = (bool)desc2;
        var key = value1 as string;
        var sorted = array.OrderBy<LongShortRatio, object>(x =>
            (key == "timestamp" ? (object)x.timestamp
            : key == "symbol" ? (object)x.symbol
            : key == "datetime" ? (object)x.datetime
            : key == "timeframe" ? (object)x.timeframe
            : key == "longShortRatio" ? (object)x.longShortRatio
            : defaultValue)!, sortKeyComparer).ToList();
        if (desc)
            sorted.Reverse();
        return sorted;
    }

    // a TOTAL comparator for sort keys, matching go's compareSortValues and
    // java's compareJsLike: numeric pairs compare as double regardless of how
    // they were boxed (Double from parsers next to Int32/Int64 from literals
    // and integer math used to throw ArgumentException out of
    // Double.CompareTo), and anything else falls back to ordinal string
    // comparison, so no key mix can throw. caveat shared with the double
    // route in go and java: integral keys above 2^53 can collide in double
    // space and settle on input order - ccxt's real keys (ms timestamps,
    // prices) sit well inside the exact range
    private class SortKeyComparer : IComparer<object>
    {
        private static bool isNumeric(object key)
        {
            return key is sbyte || key is byte || key is short || key is ushort || key is int || key is uint || key is long || key is ulong || key is float || key is double || key is decimal;
        }

        public int Compare(object a, object b)
        {
            if (isNumeric(a) && isNumeric(b))
            {
                return Convert.ToDouble(a).CompareTo(Convert.ToDouble(b));
            }
            var sa = (a == null) ? "" : a.ToString();
            var sb = (b == null) ? "" : b.ToString();
            return string.CompareOrdinal(sa, sb);
        }
    }

    private static readonly SortKeyComparer sortKeyComparer = new SortKeyComparer();

    public List<object> sortBy2(object array, object key1, object key2, object desc2 = null)
    {
        // todo :: check this later
        desc2 ??= false;
        var desc = (bool)desc2;
        var list = (IList<object>)array;

        if (key1.GetType() == typeof(string))
        {
            var orderByResult = list.OrderBy(s => ((dict)s)[(string)key1], sortKeyComparer)
                                    .ThenBy(s => ((dict)s)[(string)key2], sortKeyComparer)
                                    .ToList();
            if (desc)
                orderByResult.Reverse();
            return orderByResult;
        }
        return null;
    }

    public List<T> sortBy2<T>(IList<T> array, object key1, object key2, object desc2 = null)
    {
        desc2 ??= false;
        var desc = (bool)desc2;
        if (key1 is string k1 && key2 is string k2)
        {
            var orderByResult = array
                .OrderBy<T, object>(s => (s is IDictionary<string, object> d1 ? (d1.TryGetValue(k1, out var v1) ? v1 : null) : SafeValue(s, k1))!, sortKeyComparer)
                .ThenBy<T, object>(s => (s is IDictionary<string, object> d2 ? (d2.TryGetValue(k2, out var v2) ? v2 : null) : SafeValue(s, k2))!, sortKeyComparer)
                .ToList();
            if (desc)
                orderByResult.Reverse();
            return orderByResult;
        }
        return null;
    }

    public List<object> filterBy(object aa, object key, object value)
    {
        // var targetA = (List<object>)aa;
        var targetA = new List<object>() { };
        if (aa is List<object> plain)
        {
            targetA = plain;
        }
        else if (aa is dict asDict)
        {
            targetA = asDict.Values.ToList();
        }
        else if (aa is System.Collections.IEnumerable rows)
        {
            // a typed core's List<Dictionary<string, object>> (dydx FetchTransactionsHelper)
            foreach (var row in rows)
            {
                targetA.Add(row);
            }
        }
        var outList = new List<object>();
        foreach (object elem in targetA)
        {
            // JS reads a missing key as undefined and simply does not match; indexing the
            // dictionary directly threw KeyNotFoundException on entries lacking the key.
            var row = (dict)elem;
            object cell = row.TryGetValue((string)key, out var found) ? found : null;
            if (cell?.ToString() == value?.ToString())
            {
                outList.Add(elem);
            }
        }
        return outList;
    }

    public List<T> filterBy<T>(IList<T> aa, object key, object value) where T : struct
    {
        var outList = new List<T>();
        if (aa == null)
            return outList;
        foreach (T elem in aa)
        {
            object cell = SafeValue(elem, key);
            if (cell?.ToString() == value?.ToString())
                outList.Add(elem);
        }
        return outList;
    }

    public List<T> filterByArrayPositions<T>(IList<T> objects, string key, object values = null) where T : struct
    {
        if (objects == null)
            return new List<T>();
        if (values == null || values is false || values is "")
            return objects is List<T> typed ? typed : new List<T>(objects);
        var results = new List<T>();
        for (int i = 0; i < objects.Count; i++)
        {
            if (this.inArray(SafeValue(objects[i], key), values))
                results.Add(objects[i]);
        }
        return results;
    }

    public List<T> filterBySymbolsSinceLimit<T>(IList<T> array, IList<object> symbols = null, Int64? since = null, Int64? limit = null, bool? tail = null) where T : struct
    {
        tail ??= false;
        IList<T> snapshot = (array is ccxt.pro.SlimConcurrentList<T> live) ? live.ToArray() : array;
        List<T> result = this.filterByArrayPositions(snapshot, "symbol", symbols);
        return this.filterBySinceLimit(result, since, limit, "timestamp", tail);
    }

    public List<T> filterBySymbol<T>(IList<T> objects, string? symbol = null) where T : struct
    {
        if (objects == null)
            return new List<T>();
        if (symbol == null)
            return objects is List<T> typed ? typed : new List<T>(objects);
        return this.filterBy(objects, "symbol", symbol);
    }

    public List<object> getListFromObjectValues<T>(IList<T> objects, string key) where T : struct
    {
        var results = new List<object>();
        if (objects == null)
            return results;
        for (int i = 0; i < objects.Count; i++)
        {
            results.Add(SafeValue(objects[i], key));
        }
        return results;
    }

    public string? selectNetworkKeyFromNetworks<T>(object currencyCode, string? networkCode, IDictionary<string, T> indexedNetworkEntries, bool? isIndexedByUnifiedNetworkCode = null) where T : struct
    {
        var keysOnly = new Dictionary<string, object>();
        if (indexedNetworkEntries != null)
        {
            foreach (var key in indexedNetworkEntries.Keys)
                keysOnly[key] = null;
        }
        return this.selectNetworkKeyFromNetworks(currencyCode, networkCode, keysOnly, isIndexedByUnifiedNetworkCode);
    }

    public Dictionary<string, object> extend(object aa, object bb = null)
    {
        return Extend(aa, bb);
    }

    public TransferEntry extend(TransferEntry entry, IDictionary<string, object> updates)
    {
        if (updates != null)
        {
            if (updates.ContainsKey("info")) entry.info = Helper.GetInfo(updates);
            if (updates.ContainsKey("id")) entry.id = SafeString(updates, "id");
            if (updates.ContainsKey("timestamp")) entry.timestamp = SafeInteger(updates, "timestamp");
            if (updates.ContainsKey("datetime")) entry.datetime = SafeString(updates, "datetime");
            if (updates.ContainsKey("currency")) entry.currency = SafeString(updates, "currency");
            if (updates.ContainsKey("amount")) entry.amount = SafeFloat(updates, "amount");
            if (updates.ContainsKey("fromAccount")) entry.fromAccount = SafeString(updates, "fromAccount");
            if (updates.ContainsKey("toAccount")) entry.toAccount = SafeString(updates, "toAccount");
            if (updates.ContainsKey("status")) entry.status = SafeString(updates, "status");
        }
        return entry;
    }

    public static Dictionary<string, object> Extend(object aa, object bb = null)
    {

        var a = (dict)aa;
        var outDict = new Dictionary<string, object>();
        var keysA = new List<string>(a.Keys);
        foreach (string key in keysA)
            outDict[(string)key] = a[key];

        if (bb != null)
        {
            var b = (dict)bb;
            var keysB = new List<string>(b.Keys);
            foreach (string key in keysB)
                outDict[(string)key] = b[key];
        }
        return outDict;
    }

    public Dictionary<string, object> deepExtend(params object[] objs)
    {
        object outObj = null;
        foreach (object x in objs)
        {
            if (x == null)
                continue;

            if (x is dict)
            {
                if (outObj == null || !(outObj is dict))
                    outObj = new Dictionary<string, object>();

                var dictX = (dict)x;
                var dictXKeys = new List<string>(dictX.Keys);
                foreach (string k in dictXKeys)
                {
                    var arg1 = ((dict)outObj).ContainsKey(k) ? ((dict)outObj)[k] : null;
                    var arg2 = dictX.ContainsKey(k) ? dictX[k] : null;
                    // ((dict)outObj)[(string)k] = deepExtend(arg1, arg2); // this screws the  return type
                    if (arg1 is dict && arg2 is dict)
                    {
                        ((dict)outObj)[k] = deepExtend(arg1, arg2);
                    }
                    else
                    {
                        ((dict)outObj)[k] = arg2;
                    }
                }
            }
            else
            {
                outObj = x;
            }
        }
        return outObj as Dictionary<string, object>;
    }
    public bool inArray(object elem, object list2)
    {
        if (list2 == null)
            return false;
        if (list2 is List<string>)
        {
            return ((List<string>)list2).Contains((string)elem);
        }
        if (list2 is List<Int64>)
        {
            return ((List<Int64>)list2).Contains(Convert.ToInt64(elem));
        }
        var list = (List<object>)list2;
        if (elem is Int32 || elem is Int64)
        {
            return list.Contains(Convert.ToInt64(elem)) || list.Contains(Convert.ToInt32(elem));
        }
        return list.Contains(elem);
    }

    public Dictionary<string, object> indexBy(object a, object key2)
    {
        // var key = (string)key2;
        // var outDict = new Dictionary<string, object>();

        // List<object> input = null;
        // if (a.GetType() == typeof(List<object>))
        // {
        //     input = (List<object>)a;
        // }
        // else if (a.GetType() == typeof(List<string>))
        // {
        //     input = ((List<string>)a).Select(s => (object)s).ToList();
        // }
        // else if (a.GetType() == (typeof(dict)))
        // {
        //     input = new List<object>();
        //     foreach (string key3 in ((dict)a).Keys)
        //     {
        //         input.Add(((dict)a)[key3]);
        //     }
        // }

        // foreach (object elem in input)
        // {
        //     var elem2 = (dict)elem;
        //     if (elem2.ContainsKey(key))
        //     {
        //         // outDict.Add(((dict)elem)[key].ToString(), elem);
        //         outDict[(((dict)elem)[key]).ToString()] = elem2;
        //     }
        // }
        // return outDict;
        var outDict = new Dictionary<string, object>();
        var targetX = new List<object>() { };
        if (a.GetType() == typeof(List<object>))
        {
            targetX = (List<object>)a;
        }
        else
        {
            targetX = ((dict)a).Values.ToList();
        }
        foreach (object elem in targetX)
        {
            // var elem2 = (dict)elem;
            if (elem is dict)
            {
                var elem2 = (dict)elem;
                if (elem2.ContainsKey((string)key2))
                {
                    var elem2Value = elem2[(string)key2];
                    if (elem2Value == null)
                        continue;
                    outDict[elem2Value.ToString()] = elem2;
                }
            }
            else if (elem.GetType() == typeof(List<string>) || elem.GetType() == typeof(List<object>))
            {
                var index = Convert.ToInt32(key2);
                if (elem.GetType() == typeof(List<string>))
                {
                    var elem2 = (List<string>)elem;
                    if (elem2.Count > 0)
                    {
                        var elem2IndexValue = elem2[index];
                        if (elem2IndexValue == null)
                            continue;
                        outDict[elem2IndexValue.ToString()] = elem2;
                    }
                }
                if (elem.GetType() == typeof(List<object>))
                {
                    var elem2 = (List<object>)elem;
                    if (elem2.Count > 0)
                    {
                        var elem2IndexValue = elem2[index];
                        if (elem2IndexValue == null)
                            continue;
                        outDict[elem2IndexValue.ToString()] = elem2;
                    }
                }

            }

        }
        return outDict;
    }

    public Dictionary<string, DepositAddress> indexBy(IList<DepositAddress> list, string key)
    {
        var outDict = new Dictionary<string, DepositAddress>();
        if (list == null)
            return outDict;
        foreach (var item in list)
        {
            string value = key == "currency" ? item.currency
                : key == "network" ? item.network
                : key == "address" ? item.address
                : key == "tag" ? item.tag
                : key == "note" ? item.note
                : null;
            if (value != null)
                outDict[value] = item;
        }
        return outDict;
    }

    public Dictionary<string, Account> indexBy(IList<Account> list, string key)
    {
        var outDict = new Dictionary<string, Account>();
        if (list == null)
            return outDict;
        foreach (var item in list)
        {
            string value = key == "id" ? item.id
                : key == "code" ? item.code
                : key == "type" ? item.type
                : key == "name" ? item.name
                : null;
            if (value != null)
                outDict[value] = item;
        }
        return outDict;
    }

    public List<Transaction> filterBy(IList<Transaction> aa, object key, object value)
    {
        var outList = new List<Transaction>();
        if (aa == null)
            return outList;
        foreach (var elem in aa)
        {
            object cell = SafeValue(elem, key);
            if (cell?.ToString() == value?.ToString())
            {
                outList.Add(elem);
            }
        }
        return outList;
    }

    public List<Transaction> filterByArray(IList<Transaction> objects, string key, object values, bool indexed)
    {
        if (objects == null)
            return new List<Transaction>();
        if (values == null || values is false || values is "")
            return objects as List<Transaction> ?? new List<Transaction>(objects);
        var results = new List<Transaction>();
        for (int i = 0; i < objects.Count; i++)
        {
            if (this.inArray(SafeValue(objects[i], key), values))
            {
                results.Add(objects[i]);
            }
        }
        return results;
    }

    public Dictionary<string, object> groupBy(object trades, object key2)
    {
        var key = (string)key2;
        var outDict = new Dictionary<string, object>();
        var list = (List<object>)trades;
        foreach (object elem in list)
        {
            var elemDict = (dict)elem;
            if (elemDict.ContainsKey(key))
            {
                var elem2 = (string)elemDict[key];
                if (elem2 == null)
                    continue;
                if (outDict.ContainsKey(elem2))
                {
                    var list2 = (List<object>)outDict[elem2];
                    list2.Add(elem);
                    outDict[elem2] = list2;
                }
                else
                {
                    var list2 = new List<object>();
                    list2.Add(elem);
                    outDict[elem2] = list2;
                }

            }

        }

        return outDict;
    }

    public object omitZero(object value)
    {
        try
        {
            if (value is double)
            {
                if ((double)value == 0.0)
                {
                    return null;
                }
            }
            if (value is Int64)
            {
                if ((Int64)value == 0)
                {
                    return null;
                }
            }
            if (value is string)
            {
                // if ((string)value == "0")
                // {
                //     return null;
                // }
                var parsed = Convert.ToDouble(value, CultureInfo.InvariantCulture);
                if (parsed == 0)
                {
                    return null;
                }
            }
            return value;
        }
        catch (Exception e)
        {
            return value;
        }

    }

    // The string-typed twin the generated declarations bind when the argument is already a
    // string (the safeString family, classifier-typed locals): the object body hands a string
    // back unchanged, or null for a numeric zero, so the box is exactly a string or null.
    public string? omitZero(string? value) => (string?)omitZero((object)value);

    public virtual bool isDictionary(object value)
    {
        return value != null && (value is IDictionary<string, object>) && !(value is IList<object> || (value.GetType().IsGenericType && value.GetType().GetGenericTypeDefinition().IsAssignableFrom(typeof(List<>))));
    }

    public virtual object sum(params object[] args)
    {
        object res = 0;
        foreach (var arg in args)
        {
            res = sum(res, arg);
        }
        return res;
    }

    public virtual object sum(object a, object b)
    {
        if (a == null)
            a = 0;
        if (b == null)
            b = 0;
        var sum = Convert.ToDouble(a) + Convert.ToDouble(b);
        decimal decimalSum = Convert.ToDecimal(sum);
        if (decimalSum == Math.Floor(decimalSum))
        {
            return Convert.ToInt64(sum);
        }
        return sum;
    }

    // typed twins for the integer-box operands the C# classifier proves (int / uint / long /
    // Int64 / Int64?): the (object, object) overload above maps a null operand to 0 and boxes
    // an Int64 for every such pair, so these hand back that exact box and a generated
    // `Int64 x = this.sum (a, b)` binds here without a cast (cs-strict S18).
    public virtual Int64 sum(Int64 a, Int64 b)
    {
        return Convert.ToInt64(sum((object)a, (object)b));
    }

    public virtual Int64 sum(Int64? a, Int64? b)
    {
        return Convert.ToInt64(sum((object)a, (object)b));
    }

    // typed twin for double accumulators summed with nullable safeNumber results
    public virtual double sum(double a, double? b)
    {
        return a + (b ?? 0.0);
    }

    // typed twin of requireValue so proven non-object locals (e.g. ws caches) keep their concrete type
    public virtual T requireValue<T>(T value, string? message = null)
    {
        if (value == null)
        {
            string errorMessage = (message != null) ? message : "value is required";
            throw new ArgumentsRequired(((this.id + " ") + errorMessage));
        }
        return value;
    }

    // typed overloads for Task.WhenAll results over List<T> market/entity lists
    public List<T> arraysConcat<T>(IList<List<T>> arraysOfArrays)
    {
        var result = new List<T>();
        if (arraysOfArrays != null)
        {
            for (int i = 0; i < arraysOfArrays.Count; i++)
            {
                if (arraysOfArrays[i] != null)
                {
                    result.AddRange(arraysOfArrays[i]);
                }
            }
        }
        return result;
    }

    public List<object> safeList<T>(IList<List<T>> list, int key, List<object> defaultValue = null)
    {
        if (list == null || key < 0 || key >= list.Count || list[key] == null)
        {
            return defaultValue;
        }
        if (list[key] is List<object> direct)
        {
            return direct;
        }
        var result = new List<object>(list[key].Count);
        foreach (var item in list[key])
        {
            result.Add(item);
        }
        return result;
    }

    public List<object> getListFromObjectValues(IList<TransferEntry> objects, string key)
    {
        var results = new List<object>();
        if (objects == null)
        {
            return results;
        }
        for (int i = 0; i < objects.Count; i++)
        {
            results.Add(key == "info" ? (object)objects[i].info : SafeValue(objects[i], key));
        }
        return results;
    }

}
