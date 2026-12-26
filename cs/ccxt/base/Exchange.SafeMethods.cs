using System;
using System.Globalization;
using System.Collections;

namespace ccxt;

using dict = Dictionary<string, object>;

public partial class BaseExchange
{

    // aux method
    private static IDictionary<string, object> ConvertToDictionaryOfStringObject(object potentialDictionary)
    {
        // First, check if the object is a dictionary
        if (potentialDictionary is IDictionary && potentialDictionary.GetType().IsGenericType)
        {
            var dictionaryType = potentialDictionary.GetType().GetGenericTypeDefinition();
            // if (dictionaryType == typeof(Dictionary<,>))
            // {
            var result = new Dictionary<string, object>();
            var dict = (IDictionary)potentialDictionary;

            foreach (DictionaryEntry entry in dict)
            {
                // Convert the key to a string and add the entry to the new dictionary
                result[entry.Key.ToString()] = entry.Value;
            }

            return result;
            // }
        }

        throw new InvalidOperationException("The provided object is not a dictionary.");
    }
    // falsy and truthy methods wrappers

    // delegates to SafeFloatN, whose return type is already double? — the `object`
    // signature only erased the type the forwarded value already had
    public double? safeNumberN(object obj, List<object> keys, object defaultValue = null) => safeFloatN(obj, keys, defaultValue);

    ////////////////////////////////////////////////////////

    // Int64? : all three value paths compute Convert.ToInt64 (...) (an Int64 box), and the
    // fallback hands back the caller's default — the only non-null default in the tree is
    // woo's `this.safeInteger (...)`, an Int64? box
    public Int64? safeTimestampN(object obj, List<object> keys, object defaultValue = null)
    {
        var result = safeValueN(obj, keys, defaultValue);
        if (result == null)
            return (defaultValue == null) ? (Int64?)null : Convert.ToInt64(defaultValue, CultureInfo.InvariantCulture);
        if (result is string && ((string)result).IndexOf(".") > -1)
        {
            return Convert.ToInt64(Convert.ToDouble(result, CultureInfo.InvariantCulture) * 1000);
        }
        else if (result is double && ((double)result).ToString(CultureInfo.InvariantCulture).Contains("."))
        {
            return Convert.ToInt64(Convert.ToDouble(result, CultureInfo.InvariantCulture) * 1000);
        }
        // if (result.GetType() == typeof(double))
        // {
        //     return Convert.ToInt64(result) * 1000;
        // }
        // return (Int64)(result) * 1000;
        return Convert.ToInt64(result, CultureInfo.InvariantCulture.NumberFormat) * 1000;
    }

    public Int64? safeTimestamp(object obj, object key, object defaultValue = null)
    {
        return safeTimestampN(obj, new List<object> { key }, defaultValue);
    }

    public Int64? safeTimestamp2(object obj, object key1, object key2, object defaultValue = null)
    {
        return safeTimestampN(obj, new List<object> { key1, key2 }, defaultValue);
    }

    public Int64? safeInteger(object obj, object key, object defaultValue = null) => SafeInteger(obj, key, defaultValue);
    public static Int64? SafeInteger(object obj, object key, object defaultValue = null)
    {
        var res = SafeIntegerValue(SafeValueAt(obj, key, defaultValue), defaultValue);
        return res == null ? null : res;
    }

    public Int64? safeInteger2(object obj, object key1, object key2, object defaultValue = null) => SafeIntegerN(obj, new List<object> { key1, key2 }, defaultValue);

    public double? safeFloat(object obj, object key, object defaultValue = null) => SafeFloat(obj, key, defaultValue);
    public static double? SafeFloat(object obj, object key, object defaultValue = null)
    {
        var res = SafeFloatValue(SafeValueAt(obj, key, defaultValue), defaultValue);
        return res == null ? null : res;
    }

    public double? safeFloat2(object obj, object key1, object key2, object defaultValue = null) => safeFloatN(obj, new List<object> { key1, key2 }, defaultValue);

    public static string SafeString(object obj, object key, object defaultValue = null)
    {
        return SafeStringValue(SafeValue(obj, key), defaultValue);
    }

    internal static string SafeStringValue(object result, object defaultValue = null)
    {
        if (result != null) {
            if (result is string && ((string)result).Length > 0)
            {
                return (string)result;
            }
            else if (result is float)
            {
                return ((float)result).ToString(CultureInfo.InvariantCulture);
            }
            else if (result is double)
            {
                return ((double)result).ToString(CultureInfo.InvariantCulture);
            }
            else if (result is decimal)
            {
                return ((decimal)result).ToString(CultureInfo.InvariantCulture);
            }
            else if (result is int || result is long || result is uint || result is ulong || result is sbyte || result is byte || result is short || result is ushort)
            {
                return Convert.ToString(result, CultureInfo.InvariantCulture);
            }
        }
        return defaultValue as string;
    }

    public string? safeString(object obj, object key, object defaultValue = null) => SafeString(obj, key, defaultValue);

    public string? safeString2(object obj, object key1, object key2, object defaultValue = null)
    {
        var result = SafeString(obj, key1);
        return result != null ? result : SafeString(obj, key2, defaultValue);
    }

    public object safeValue2(object obj, object key1, object key2, object defaultValue = null) => safeValueN(obj, new List<object> { key1, key2 }, defaultValue);

    public static object SafeValue(object obj, object key1, object defaultValue = null) => SafeValueAt(obj, key1, defaultValue);

    // SafeValueN for one key: a hit in a map or a list is answered here, everything else by SafeValueN
    private static object SafeValueAt(object obj, object key, object defaultValue)
    {
        if (obj is IDictionary<string, object> dict)
        {
            return (key != null && dict.TryGetValue(key as string ?? key.ToString(), out var member) && !IsMissing(member)) ? member : defaultValue;
        }
        if (key is int index && obj is List<object> list && index >= 0 && index < list.Count)
        {
            var item = list[index];
            if (item != null)
                return item;
        }
        return SafeValueN(obj, new List<object> { key }, defaultValue);
    }

    // value == null || value.ToString().Length == 0, without formatting the values that JSON is made of
    private static bool IsMissing(object value)
    {
        switch (value)
        {
            case null:
                return true;
            case string text:
                return text.Length == 0;
            case long:
            case double:
            case bool:
            case int:
            case decimal:
                return false;
        }
        var type = value.GetType();
        return type != typeof(Dictionary<string, object>) && type != typeof(List<object>) && value.ToString().Length == 0;
    }

    // Int32.TryParse(key.ToString(), out index)
    private static bool TryGetIndex(object key, out int index)
    {
        if (key is int number)
        {
            index = number;
            return true;
        }
        return Int32.TryParse(key.ToString(), out index);
    }

    public object safeValue(object obj, object key1, object defaultValue = null) => SafeValueAt(obj, key1, defaultValue);
    public T safeValue<T>(object obj, object key1) where T : class => SafeValueAt(obj, key1, null) as T;


    public string? safeStringUpper(object obj, object key, object defaultValue = null)
    {
        var result = safeString(obj, key);
        return result == null ? defaultValue as string : result.ToUpperInvariant();
    }

    public string? safeStringUpper2(object obj, object key1, object key2, object defaultValue = null)
    {
        var result = safeString2(obj, key1, key2);
        return result == null ? defaultValue as string : result.ToUpperInvariant();
    }

    public string? safeStringUpperN(object obj, List<object> keys, object defaultValue = null)
    {
        var result = safeStringN(obj, keys);
        return result == null ? defaultValue as string : result.ToUpperInvariant();
    }

    public string? safeStringLower(object obj, object key, object defaultValue = null)
    {
        var result = safeString(obj, key);
        return result == null ? defaultValue as string : result.ToLowerInvariant();
    }

    public string? safeStringLower2(object obj, object key1, object key2, object defaultValue = null)
    {
        var result = safeString2(obj, key1, key2);
        return result == null ? defaultValue as string : result.ToLowerInvariant();
    }

    public string? safeStringLowerN(object obj, List<object> keys, string defaultValue = null)
    {
        var result = safeStringN(obj, keys);
        return result == null ? defaultValue : result.ToLowerInvariant();
    }

    public Int64? safeIntegerProduct(object obj, object key, object multiplier = null, object defaultValue = null)
    {
        multiplier ??= 1;
        var result = safeValueN(obj, new List<object> { key });
        Int64? convertedDefaultValue = (defaultValue == null) ? null : Convert.ToInt64(defaultValue);
        if (result == null)
        {
            return convertedDefaultValue;
        }
        Int64? parsedValue = null;
        try
        {
            parsedValue = (Int64)(Convert.ToDouble(result) * Convert.ToDouble(multiplier));
        }
        catch (Exception e)
        {

        }
        return parsedValue == null ? convertedDefaultValue : parsedValue;
    }

    // the 4-argument form every caller uses is exactly Int64?: the object overload's only
    // non-Int64 box is the caller-supplied `defaultValue`, dead when the caller passes none
    // (overload resolution prefers the fewest declared parameters, so this arity binds here)
    public Int64? safeIntegerProduct2(object obj, object key1, object key2, object multiplier = null)
    {
        return (Int64?)safeIntegerProduct2(obj, key1, key2, multiplier, null);
    }

    public object safeIntegerProduct2(object obj, object key1, object key2, object multiplier = null, object defaultValue = null)
    {
        var result = safeValueN(obj, new List<object> { key1, key2 }, defaultValue);
        Int64? parsedValue = null;
        try
        {
            parsedValue = Convert.ToInt64((Convert.ToDouble(result) * Convert.ToDouble(multiplier)));
        }
        catch (Exception e)
        {

        }
        return parsedValue == null ? defaultValue : parsedValue;
    }

    // same shape as safeIntegerProduct2 above: the 3-argument form (no default) is exactly
    // Int64?, while a 4-argument call with a default keeps the object overload and its box
    public Int64? safeIntegerProductN(object obj, List<object> keys, object multiplier = null)
    {
        return (Int64?)safeIntegerProductN(obj, keys, multiplier, null);
    }

    public object safeIntegerProductN(object obj, List<object> keys, object multiplier = null, object defaultValue = null)
    {
        var result = safeValueN(obj, keys, defaultValue);
        if (result == null)
            return defaultValue;
        Int64? parsedValue = null;
        try
        {
            parsedValue = Convert.ToInt64((Convert.ToDouble(result) * Convert.ToDouble(multiplier)));
        }
        catch (Exception e)
        {

        }
        return parsedValue == null ? defaultValue : parsedValue;
    }

    public Int64? safeIntegerN(object obj, List<object> keys, object defaultValue = null) => SafeIntegerN(obj, keys, defaultValue);
    private static Int64? SafeIntegerN(object obj, List<object> keys, object defaultValue = null)
    {
        return SafeIntegerValue(SafeValueN(obj, keys, defaultValue), defaultValue);
    }

    private static Int64? SafeIntegerValue(object result, object defaultValue)
    {
        Int64? convertedDefaultValue = (defaultValue == null) ? null : Convert.ToInt64(defaultValue);
        if (IsMissing(result))
            return convertedDefaultValue;
        Int64? parsedValue = null;
        try
        {
            if (result is string)
            {

                if (((string)result).IndexOf(".") > -1)
                {
                    parsedValue = Convert.ToInt64(Convert.ToDouble(result, CultureInfo.InvariantCulture));
                }
                else
                {

                    // parsedValue = Convert.ToInt64(float.Parse(result.ToString(), CultureInfo.InvariantCulture));
                    parsedValue = Convert.ToInt64(result); // check this out
                }

            }
            else
            {
                parsedValue = Convert.ToInt64(result);

            }
        }
        catch (Exception e)
        {
            // try
            // {
            //     parsedValue = Math.Round((float)result);
            // }
            // catch (Exception e2)
            // {

            // }

        }
        return parsedValue == null ? convertedDefaultValue : parsedValue;
    }

    public string? safeStringN(object obj, object keys, object defaultValue = null)
    {
        var result = SafeValueN(obj, keys);
        if (result != null) {
            if (result is string && ((string)result).Length > 0)
            {
                return (string)result;
            }
            else if (result is float)
            {
                return ((float)result).ToString(CultureInfo.InvariantCulture);
            }
            else if (result is double)
            {
                return ((double)result).ToString(CultureInfo.InvariantCulture);
            }
            else if (result is decimal)
            {
                return ((decimal)result).ToString(CultureInfo.InvariantCulture);
            }
            else if (result is sbyte || result is byte || result is short || result is ushort || result is int || result is uint || result is long || result is ulong)
            {
                return Convert.ToString(result, CultureInfo.InvariantCulture);
            }
        }
        return defaultValue as string;
    }


    public double? safeFloatN(object obj, object keys, object defaultValue = null) => SafeFloatN(obj, keys as List<object>, defaultValue);
    private static double? SafeFloatN(object obj, List<object> keys, object defaultValue = null)
    {
        return SafeFloatValue(SafeValueN(obj, keys, defaultValue), defaultValue);
    }

    private static double? SafeFloatValue(object result, object defaultValue)
    {
        double? convertedDefaultValue = (defaultValue == null) ? null : Convert.ToDouble(defaultValue, CultureInfo.InvariantCulture);
        if (result == null)
            return convertedDefaultValue;
        double? parsedValue = null;
        try
        {
            parsedValue = Convert.ToDouble(result, CultureInfo.InvariantCulture); // altough the name is float right now it is double
        }
        catch (Exception e)
        {

        }
        return parsedValue == null ? convertedDefaultValue : parsedValue;
    }
    public object safeValueN(object obj, object keys2, object defaultValue = null) => SafeValueN(obj, keys2, defaultValue);
    private static object SafeValueN(object obj, object keys2, object defaultValue = null)
    {

        var keys = (List<object>)keys2;
        if (obj == null)
            return defaultValue;

        // convert array to list
        if (obj.GetType().IsArray == true)
        {
            obj = new List<object>((object[])obj);
        }

        if (obj is IDictionary<string, object>)
        {
            var dict = (IDictionary<string, object>)obj;
            foreach (var key2 in keys)
            {
                if (key2 == null)
                    continue;
                var key = key2.ToString();
                if (dict.TryGetValue(key, out var returnValue))
                {
                    // if (returnValue == null)
                    //     return defaultValue;
                    // if ((returnValue.GetType() == typeof(dict)))
                    //     return (dict)returnValue;
                    // if ((returnValue.GetType() == typeof(List<object>)))
                    //     return (List<object>)returnValue;
                    // if ((returnValue.GetType() == typeof(string)))
                    //     return returnValue;
                    // if ((returnValue.GetType() == typeof(Int64)))
                    //     return Convert.ToInt64(returnValue);
                    if (IsMissing(returnValue))
                        continue;

                    return returnValue;
                }
            }
            return defaultValue;
        }

        if (obj is IDictionary || (obj.GetType().IsGenericType && obj.GetType().GetGenericTypeDefinition() == typeof(Dictionary<,>))) // is the second cond needed?
        {
            // check if this is a dictionary regardless of the value type
            IDictionary<string, object> dict = ConvertToDictionaryOfStringObject(obj);
            foreach (var key2 in keys)
            {
                if (key2 == null)
                    continue;
                var key = key2.ToString();
                if (dict.TryGetValue(key, out var returnValue))
                {
                    if (IsMissing(returnValue))
                        continue;

                    return returnValue;
                }
            }
            return defaultValue;
        }
        // duplicated code for now, check this later
        if (obj is IList<object>)
        {
            var list = (IList<object>)obj;
            foreach (var key in keys)
            {
                var sucess = TryGetIndex(key, out int keyInt);
                if (sucess == false)
                    continue;
                if (list.ElementAtOrDefault(keyInt) != null)
                {
                    var returnValue = list[keyInt];
                    return returnValue;
                    // if ((returnValue.GetType() == typeof(dict)))
                    //     return (dict)returnValue;
                    // if ((returnValue.GetType() == typeof(List<object>)))
                    //     return (List<object>)returnValue;
                    // if ((returnValue.GetType() == typeof(string)))
                    //     return returnValue;
                    // if ((returnValue.GetType() == typeof(Int64)))
                    //     return returnValue;
                }
            }
        }

        if (obj is IReadOnlyList<object> roList)
        {
            foreach (var key in keys)
            {
                var sucess = TryGetIndex(key, out int keyInt);
                if (sucess == false)
                    continue;
                if (keyInt >= 0 && keyInt < roList.Count && roList[keyInt] != null)
                {
                    return roList[keyInt];
                }
            }
        }


        if (obj is IList<string>)
        {
            var list = (IList<string>)obj;
            foreach (var key in keys)
            {
                var sucess = TryGetIndex(key, out int keyInt);
                if (sucess == false)
                    continue;
                if (list.ElementAtOrDefault(keyInt) != null)
                {
                    var returnValue = list[keyInt];
                    if ((returnValue.GetType() == typeof(string)))
                        return returnValue;
                    if ((returnValue.GetType() == typeof(Int64)))
                        return returnValue;
                }
            }
        }

        if (obj is IList<int>)
        {
            var list = (IList<int>)obj;
            foreach (var key in keys)
            {
                if (list.IndexOf((int)key) > -1) // this is wrong apparently
                {
                    var returnValue = list[(int)key];
                    if ((returnValue.GetType() == typeof(int)))
                        return (int)returnValue;
                }
            }
        }

        // Typed structs passed directly through generic dedupe / since-limit filtering.
        if (obj is OHLCV ohlcv)
        {
            foreach (var key in keys)
            {
                if (key == null)
                    continue;
                var k = key.ToString();
                if (k == "0" || k == "timestamp") { if (ohlcv.timestamp != null) return ohlcv.timestamp; }
                else if (k == "1" || k == "open") { if (ohlcv.open != null) return ohlcv.open; }
                else if (k == "2" || k == "high") { if (ohlcv.high != null) return ohlcv.high; }
                else if (k == "3" || k == "low") { if (ohlcv.low != null) return ohlcv.low; }
                else if (k == "4" || k == "close") { if (ohlcv.close != null) return ohlcv.close; }
                else if (k == "5" || k == "volume") { if (ohlcv.volume != null) return ohlcv.volume; }
            }
            return defaultValue;
        }
        if (obj is FundingRateHistory frh)
        {
            foreach (var key in keys)
            {
                if (key == null) continue;
                var k = key.ToString();
                if (k == "timestamp" && frh.timestamp != null) return frh.timestamp;
                if (k == "symbol" && frh.symbol != null) return frh.symbol;
                if (k == "info" && frh.info != null) return frh.info;
            }
            return defaultValue;
        }
        if (obj is OpenInterest oi)
        {
            foreach (var key in keys)
            {
                if (key == null) continue;
                var k = key.ToString();
                if (k == "timestamp" && oi.timestamp != null) return oi.timestamp;
                if (k == "symbol" && oi.symbol != null) return oi.symbol;
                if (k == "info" && oi.info != null) return oi.info;
            }
            return defaultValue;
        }
        if (obj is Liquidation liq)
        {
            foreach (var key in keys)
            {
                if (key == null) continue;
                var k = key.ToString();
                if (k == "timestamp" && liq.timestamp != null) return liq.timestamp;
                if (k == "symbol" && liq.symbol != null) return liq.symbol;
                if (k == "info" && liq.info != null) return liq.info;
            }
            return defaultValue;
        }
        if (obj is FundingHistory fh)
        {
            foreach (var key in keys)
            {
                if (key == null) continue;
                var k = key.ToString();
                if (k == "id" && !string.IsNullOrEmpty(fh.id)) return fh.id;
                if (k == "timestamp" && fh.timestamp != null) return fh.timestamp;
                if (k == "symbol" && fh.symbol != null) return fh.symbol;
                if (k == "type" && fh.type != null) return fh.type;
                if (k == "info" && fh.info != null) return fh.info;
            }
            return defaultValue;
        }
        if (obj is Trade trade)
        {
            foreach (var key in keys)
            {
                if (key == null) continue;
                var k = key.ToString();
                if (k == "id" && !string.IsNullOrEmpty(trade.id)) return trade.id;
                if (k == "timestamp" && trade.timestamp != null) return trade.timestamp;
                if (k == "symbol" && trade.symbol != null) return trade.symbol;
                if (k == "type" && trade.type != null) return trade.type;
                if (k == "info" && trade.info != null) return trade.info;
            }
            return defaultValue;
        }
        if (obj is PredictionTrade predictionTrade)
        {
            foreach (var key in keys)
            {
                if (key == null) continue;
                var k = key.ToString();
                if (k == "id" && !string.IsNullOrEmpty(predictionTrade.id)) return predictionTrade.id;
                if (k == "timestamp" && predictionTrade.timestamp != null) return predictionTrade.timestamp;
                if (k == "outcome" && predictionTrade.outcome != null) return predictionTrade.outcome;
                if (k == "outcomeId" && predictionTrade.outcomeId != null) return predictionTrade.outcomeId;
                if (k == "type" && predictionTrade.type != null) return predictionTrade.type;
                if (k == "info" && predictionTrade.info != null) return predictionTrade.info;
            }
            return defaultValue;
        }
        if (obj is BorrowInterest bi)
        {
            foreach (var key in keys)
            {
                if (key == null) continue;
                var k = key.ToString();
                if (k == "timestamp" && bi.timestamp != null) return bi.timestamp;
                if (k == "currency" && bi.currency != null) return bi.currency;
                if (k == "symbol" && bi.symbol != null) return bi.symbol;
                if (k == "info" && bi.info != null) return bi.info;
            }
            return defaultValue;
        }
        if (obj is Transaction tx)
        {
            foreach (var key in keys)
            {
                if (key == null) continue;
                var k = key.ToString();
                if (k == "id" && !string.IsNullOrEmpty(tx.id)) return tx.id;
                if (k == "timestamp" && tx.timestamp != null) return tx.timestamp;
                if (k == "type" && tx.type != null) return tx.type;
                if (k == "currency" && tx.currency != null) return tx.currency;
                if (k == "info" && tx.info != null) return tx.info;
            }
            return defaultValue;
        }
        if (obj is Order ord)
        {
            foreach (var key in keys)
            {
                if (key == null) continue;
                var k = key.ToString();
                if (k == "id" && !string.IsNullOrEmpty(ord.id)) return ord.id;
                if (k == "timestamp" && ord.timestamp != null) return ord.timestamp;
                if (k == "symbol" && ord.symbol != null) return ord.symbol;
                if (k == "type" && ord.type != null) return ord.type;
                if (k == "info" && ord.info != null) return ord.info;
            }
            return defaultValue;
        }
        if (obj is LedgerEntry le)
        {
            foreach (var key in keys)
            {
                if (key == null) continue;
                var k = key.ToString();
                if (k == "id" && !string.IsNullOrEmpty(le.id)) return le.id;
                if (k == "timestamp" && le.timestamp != null) return le.timestamp;
                if (k == "type" && le.type != null) return le.type;
                if (k == "currency" && le.currency != null) return le.currency;
                if (k == "info" && le.info != null) return le.info;
            }
            return defaultValue;
        }
        if (obj is Position pos)
        {
            foreach (var key in keys)
            {
                if (key == null) continue;
                var k = key.ToString();
                if (k == "id" && !string.IsNullOrEmpty(pos.id)) return pos.id;
                if (k == "timestamp" && pos.timestamp != null) return pos.timestamp;
                if (k == "symbol" && pos.symbol != null) return pos.symbol;
                if (k == "info" && pos.info != null) return pos.info;
            }
            return defaultValue;
        }
        if (obj is TransferEntry te)
        {
            foreach (var key in keys)
            {
                if (key == null) continue;
                var k = key.ToString();
                if (k == "id" && !string.IsNullOrEmpty(te.id)) return te.id;
                if (k == "timestamp" && te.timestamp != null) return te.timestamp;
                if (k == "currency" && te.currency != null) return te.currency;
                if (k == "info" && te.info != null) return te.info;
            }
            return defaultValue;
        }
        if (obj is Account acc)
        {
            foreach (var key in keys)
            {
                if (key == null) continue;
                var k = key.ToString();
                if (k == "id" && !string.IsNullOrEmpty(acc.id)) return acc.id;
                if (k == "type" && acc.type != null) return acc.type;
                if (k == "info" && acc.info != null) return acc.info;
            }
            return defaultValue;
        }
        if (obj is PredictionPosition pp)
        {
            foreach (var key in keys)
            {
                if (key == null) continue;
                var k = key.ToString();
                if (k == "id" && !string.IsNullOrEmpty(pp.id)) return pp.id;
                if (k == "timestamp" && pp.timestamp != null) return pp.timestamp;
                if (k == "outcome" && pp.outcome != null) return pp.outcome;
                if (k == "outcomeId" && pp.outcomeId != null) return pp.outcomeId;
                if (k == "info" && pp.info != null) return pp.info;
            }
            return defaultValue;
        }
        if (obj is PredictionSettlement predictionSettlement)
        {
            foreach (var key in keys)
            {
                if (key == null)
                    continue;
                var k = key.ToString();
                if (k == "id" && !string.IsNullOrEmpty(predictionSettlement.id)) return predictionSettlement.id;
                if (k == "timestamp" && predictionSettlement.timestamp != null) return predictionSettlement.timestamp;
                if (k == "outcome" && !string.IsNullOrEmpty(predictionSettlement.outcome)) return predictionSettlement.outcome;
                if (k == "outcomeId" && !string.IsNullOrEmpty(predictionSettlement.outcomeId)) return predictionSettlement.outcomeId;
            }
            return defaultValue;
        }
        if (obj is MarginModification marginModification)
        {
            foreach (var key in keys)
            {
                if (key == null)
                    continue;
                var k = key.ToString();
                if (k == "symbol" && !string.IsNullOrEmpty(marginModification.symbol)) return marginModification.symbol;
                if (k == "timestamp" && marginModification.timestamp != null) return marginModification.timestamp;
            }
            return defaultValue;
        }
        if (obj is LongShortRatio longShortRatio)
        {
            foreach (var key in keys)
            {
                if (key == null)
                    continue;
                var k = key.ToString();
                if (k == "symbol" && !string.IsNullOrEmpty(longShortRatio.symbol)) return longShortRatio.symbol;
                if (k == "timestamp" && longShortRatio.timestamp != null) return longShortRatio.timestamp;
            }
            return defaultValue;
        }
        if (obj is PredictionOrder predictionOrder)
        {
            foreach (var key in keys)
            {
                if (key == null)
                    continue;
                var k = key.ToString();
                if (k == "id" && !string.IsNullOrEmpty(predictionOrder.id)) return predictionOrder.id;
                if (k == "timestamp" && predictionOrder.timestamp != null) return predictionOrder.timestamp;
                if (k == "status" && !string.IsNullOrEmpty(predictionOrder.status)) return predictionOrder.status;
                if (k == "outcome" && !string.IsNullOrEmpty(predictionOrder.outcome)) return predictionOrder.outcome;
                if (k == "outcomeId" && !string.IsNullOrEmpty(predictionOrder.outcomeId)) return predictionOrder.outcomeId;
                if (k == "info" && predictionOrder.info != null) return predictionOrder.info;
            }
            return defaultValue;
        }
        if (obj is Conversion conversion)
        {
            foreach (var key in keys)
            {
                if (key == null)
                    continue;
                var k = key.ToString();
                if (k == "timestamp" && conversion.timestamp != null) return conversion.timestamp;
                if (k == "fromCurrency" && !string.IsNullOrEmpty(conversion.fromCurrency)) return conversion.fromCurrency;
                if (k == "toCurrency" && !string.IsNullOrEmpty(conversion.toCurrency)) return conversion.toCurrency;
            }
            return defaultValue;
        }
        if (obj is ADL adl)
        {
            foreach (var key in keys)
            {
                if (key != null && key.ToString() == "symbol" && !string.IsNullOrEmpty(adl.symbol)) return adl.symbol;
            }
            return defaultValue;
        }
        if (obj is MarketInterface marketInterface)
        {
            foreach (var key in keys)
            {
                if (key == null)
                    continue;
                var k = key.ToString();
                if (k == "type" && !string.IsNullOrEmpty(marketInterface.type)) return marketInterface.type;
                if (k == "symbol" && !string.IsNullOrEmpty(marketInterface.symbol)) return marketInterface.symbol;
                if (k == "id" && !string.IsNullOrEmpty(marketInterface.id)) return marketInterface.id;
            }
            return defaultValue;
        }
        if (obj is DepositAddress depositAddress)
        {
            foreach (var key in keys)
            {
                if (key == null)
                    continue;
                var k = key.ToString();
                if (k == "currency" && !string.IsNullOrEmpty(depositAddress.currency)) return depositAddress.currency;
                if (k == "network" && !string.IsNullOrEmpty(depositAddress.network)) return depositAddress.network;
                if (k == "address" && !string.IsNullOrEmpty(depositAddress.address)) return depositAddress.address;
                if (k == "tag" && !string.IsNullOrEmpty(depositAddress.tag)) return depositAddress.tag;
                if (k == "note" && !string.IsNullOrEmpty(depositAddress.note)) return depositAddress.note;
                if (k == "info" && depositAddress.info != null) return depositAddress.info;
            }
            return defaultValue;
        }

        return defaultValue;
    }

    public static bool? SafeBool(object obj, object key1, bool? defaultValue = null)
    {
        var value = SafeValue(obj, key1);

        if (value is bool)
        {
            return (bool)value;
        }
        return defaultValue;
    }
}