using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace ccxt;

using dict = Dictionary<string, object>;

public partial class BaseExchange
{

    public static bool isValidJson(string json)
    {
        json = json.Replace("\n", "").Replace("\r", "").Trim();
        if ((json.StartsWith("{") && json.EndsWith("}")) || // For object
            (json.StartsWith("[") && json.EndsWith("]"))) //For array
        {
            return true;
        }
        return false;
    }

    public string stringifyObject(object d2)
    {
        var output = "";

        if (d2 == null)
            return output;

        if (d2.GetType() == typeof(dict))
        {
            var d = (dict)d2;
            if (d == null)
                return output;

            foreach (var key in d.Keys)
            {
                output += key + ", " + d[key] + "\n";
            }
            return output;
        }
        else if (d2.GetType() == typeof(List<object>))
        {
            var d = (List<object>)d2;
            if (d == null)
                return output;

            foreach (var key in d)
            {
                output += key + "\n";
            }
            return output;
        }
        return (string)output;
    }
}

public static class JsonHelper
{
    public static object Deserialize(string json)
    {
        // a scalar or an error page has nothing to gain from the direct reader
        var start = 0;
        while (json != null && start < json.Length && char.IsWhiteSpace(json[start]))
            start++;
        if (json == null || start == json.Length || (json[start] != '{' && json[start] != '['))
            return DeserializeTokens(json);
        using (var sr = new StringReader(json))
        using (var jr = new JsonTextReader(sr) { DateParseHandling = DateParseHandling.None })
        {
            if (TryReadDocument(jr, out var result))
                return result;
        }
        return DeserializeTokens(json);
    }

    // Reads an object or an array straight into dictionaries and lists, without a JToken tree in between.
    // False on anything out of the ordinary (malformed input, comments, constructors, scalars at the root):
    // DeserializeTokens then reads the text again, and decides on the value or the exception.
    private static bool TryReadDocument(JsonTextReader reader, out object result)
    {
        result = null;
        try
        {
            return reader.Read() && (reader.TokenType == JsonToken.StartObject || reader.TokenType == JsonToken.StartArray) && TryReadValue(reader, out result);
        }
        catch (JsonException)
        {
            return false;
        }
    }

    // the recursion is bounded by the MaxDepth of the reader
    private static bool TryReadValue(JsonTextReader reader, out object result)
    {
        switch (reader.TokenType)
        {
            case JsonToken.StartObject:
                var map = new dict();
                result = map;
                while (reader.Read())
                {
                    if (reader.TokenType == JsonToken.EndObject)
                        return true;
                    if (reader.TokenType != JsonToken.PropertyName)
                        return false;
                    var name = (string)reader.Value;
                    if (!reader.Read() || !TryReadValue(reader, out var member))
                        return false;
                    map[name] = member; // the last of the duplicate names wins, in the place of the first
                }
                return false;
            case JsonToken.StartArray:
                var list = new List<object>();
                result = list;
                while (reader.Read())
                {
                    if (reader.TokenType == JsonToken.EndArray)
                        return true;
                    if (!TryReadValue(reader, out var item))
                        return false;
                    list.Add(item);
                }
                return false;
            case JsonToken.String:
            case JsonToken.Integer:
            case JsonToken.Float:
            case JsonToken.Boolean:
                result = reader.Value;
                return true;
            case JsonToken.Null:
                result = null;
                return true;
            default:
                result = null;
                return false;
        }
    }

    private static object DeserializeTokens(string json)
    {
        using (var sr = new StringReader(json))
        using (var jr = new JsonTextReader(sr) { DateParseHandling = DateParseHandling.None })
        {
            return ToObject(JToken.ReadFrom(jr)); /// prints '2015-11-23T00:00:00'
            // we need this to avoid wrong dates
            // https://github.com/JamesNK/Newtonsoft.Json/issues/1241
        }
    }

    public static Dictionary<string, object> DeserializeDict(string json)
    {
        return Deserialize(json) as Dictionary<string, object>;
    }

    public static List<object> DeserializeList(string json)
    {
        return Deserialize(json) as List<object>;
    }

    public static object ToObject(JToken token)
    {
        switch (token.Type)
        {
            case JTokenType.Object:
                return token.Children<JProperty>()
                            .ToDictionary(prop => prop.Name,
                                          prop => ToObject(prop.Value));

            case JTokenType.Array:
                return token.Select(ToObject).ToList();

            case JTokenType.Float:
                return token.ToObject<double>();

            default:
                return ((JValue)token).Value;
        }
    }
}