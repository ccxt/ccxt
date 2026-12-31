using System.Globalization;
using System.Text;

namespace ccxt;

using dict = Dictionary<string, object>;

public partial class MexcExchange : Exchange
{
    public MexcExchange(object args = null) : base(args) {}

    public object decodeProtoMsg(object data)
    {
        if (data is not byte[] bytes)
            throw new Exception("Data is not a valid byte array for protobuf decoding.");
        return MexcProto.Decode(bytes);
    }

    // MEXC PushDataV3ApiWrapper. Key by the entire wire tag so a field with an
    // unexpected wire type is skipped just like an unknown field.
    private static class MexcProto
    {
        private enum Kind { Text, Int32, Int64, Bool, Body, Repeated }

        private sealed class Schema : Dictionary<ulong, (string Name, Kind Type, Schema? Nested, bool Optional)>
        {
            public void Add(ulong number, string name, Kind type = Kind.Text, bool optional = false) =>
                base.Add((number << 3) | (type == Kind.Text ? 2UL : 0UL), (name, type, null, optional));

            public void Add(ulong number, string name, Kind type, Schema nested) =>
                base.Add((number << 3) | 2, (name, type, nested, false));
        }

        private static readonly Schema Level = new() { { 1, "price" }, { 2, "quantity" } };
        private static readonly Schema Depths = new() {
            { 1, "asks", Kind.Repeated, Level }, { 2, "bids", Kind.Repeated, Level }, { 3, "eventType" }, { 4, "version" }
        };
        private static readonly Schema Deals = new() {
            { 1, "deals", Kind.Repeated, new Schema {
                { 1, "price" }, { 2, "quantity" }, { 3, "tradeType", Kind.Int32 }, { 4, "time", Kind.Int64 }
            } }, { 2, "eventType" }
        };
        private static readonly Schema BookTicker = new() {
            { 1, "bidPrice" }, { 2, "bidQuantity" }, { 3, "askPrice" }, { 4, "askQuantity" }
        };
        private static readonly Schema MiniTicker = new() {
            { 1, "symbol" }, { 2, "price" }, { 3, "rate" }, { 4, "zonedRate" }, { 5, "high" }, { 6, "low" },
            { 7, "volume" }, { 8, "quantity" }, { 9, "lastCloseRate" }, { 10, "lastCloseZonedRate" },
            { 11, "lastCloseHigh" }, { 12, "lastCloseLow" }
        };
        private static readonly Schema Wrapper = new() {
            { 1, "channel" }, { 3, "symbol", Kind.Text, true }, { 4, "symbolId", Kind.Text, true },
            { 5, "createTime", Kind.Int64, true }, { 6, "sendTime", Kind.Int64, true },
            { 301, "publicDeals", Kind.Body, Deals },
            { 302, "publicIncreaseDepths", Kind.Body, Depths },
            { 303, "publicLimitDepths", Kind.Body, Depths },
            { 304, "privateOrders", Kind.Body, new Schema {
                { 1, "id" }, { 2, "clientId" }, { 3, "price" }, { 4, "quantity" }, { 5, "amount" }, { 6, "avgPrice" },
                { 7, "orderType", Kind.Int32 }, { 8, "tradeType", Kind.Int32 }, { 9, "isMaker", Kind.Bool },
                { 10, "remainAmount" }, { 11, "remainQuantity" }, { 12, "lastDealQuantity", Kind.Text, true },
                { 13, "cumulativeQuantity" }, { 14, "cumulativeAmount" }, { 15, "status", Kind.Int32 },
                { 16, "createTime", Kind.Int64 }, { 17, "market", Kind.Text, true }, { 18, "triggerType", Kind.Int32, true },
                { 19, "triggerPrice", Kind.Text, true }, { 20, "state", Kind.Int32, true }, { 21, "ocoId", Kind.Text, true },
                { 22, "routeFactor", Kind.Text, true }, { 23, "symbolId", Kind.Text, true }, { 24, "marketId", Kind.Text, true },
                { 25, "marketCurrencyId", Kind.Text, true }, { 26, "currencyId", Kind.Text, true }
            } },
            { 305, "publicBookTicker", Kind.Body, BookTicker },
            { 306, "privateDeals", Kind.Body, new Schema {
                { 1, "price" }, { 2, "quantity" }, { 3, "amount" }, { 4, "tradeType", Kind.Int32 },
                { 5, "isMaker", Kind.Bool }, { 6, "isSelfTrade", Kind.Bool }, { 7, "tradeId" }, { 8, "clientOrderId" },
                { 9, "orderId" }, { 10, "feeAmount" }, { 11, "feeCurrency" }, { 12, "time", Kind.Int64 }
            } },
            { 307, "privateAccount", Kind.Body, new Schema {
                { 1, "vcoinName" }, { 2, "coinId" }, { 3, "balanceAmount" }, { 4, "balanceAmountChange" },
                { 5, "frozenAmount" }, { 6, "frozenAmountChange" }, { 7, "type" }, { 8, "time", Kind.Int64 }
            } },
            { 308, "publicSpotKline", Kind.Body, new Schema {
                { 1, "interval" }, { 2, "windowStart", Kind.Int64 }, { 3, "openingPrice" }, { 4, "closingPrice" },
                { 5, "highestPrice" }, { 6, "lowestPrice" }, { 7, "volume" }, { 8, "amount" }, { 9, "windowEnd", Kind.Int64 }
            } },
            { 309, "publicMiniTicker", Kind.Body, MiniTicker },
            { 310, "publicMiniTickers", Kind.Body, new Schema { { 1, "items", Kind.Repeated, MiniTicker } } },
            { 311, "publicBookTickerBatch", Kind.Body, new Schema { { 1, "items", Kind.Repeated, BookTicker } } },
            { 312, "publicIncreaseDepthsBatch", Kind.Body, new Schema {
                { 1, "items", Kind.Repeated, Depths }, { 2, "eventType" }
            } },
            { 313, "publicAggreDepths", Kind.Body, new Schema {
                { 1, "asks", Kind.Repeated, Level }, { 2, "bids", Kind.Repeated, Level }, { 3, "eventType" },
                { 4, "fromVersion" }, { 5, "toVersion" }
            } },
            { 314, "publicAggreDeals", Kind.Body, Deals },
            { 315, "publicAggreBookTicker", Kind.Body, BookTicker }
        };

        public static Dictionary<string, object> Decode(byte[] data) => ReadMessage(data, 0, data.Length, Wrapper);

        private static ulong ReadVarint(byte[] data, ref int pos, int end)
        {
            ulong value = 0;
            for (int shift = 0; pos < end && shift < 64; shift += 7)
            {
                byte b = data[pos++];
                if (shift == 63 && b > 1) break;
                value |= (ulong)(b & 0x7f) << shift;
                if (b < 0x80) return value;
            }
            throw new FormatException("Failed to decode protobuf message: invalid varint.");
        }

        private static dict ReadMessage(byte[] data, int pos, int end, Schema schema, dict? result = null)
        {
            result ??= new dict();
            string? body = null;
            while (pos < end)
            {
                ulong tag = ReadVarint(data, ref pos, end);
                if (tag < 8 || tag > uint.MaxValue)
                    throw new FormatException("Failed to decode protobuf message: invalid tag.");
                ulong wire = tag & 7;
                ulong value = wire switch {
                    0 or 2 => ReadVarint(data, ref pos, end),
                    1 => 8,
                    5 => 4,
                    _ => throw new FormatException("Failed to decode protobuf message: invalid wire type.")
                };
                int start = pos;
                if (wire != 0)
                {
                    if (value > (ulong)(end - pos))
                        throw new FormatException("Failed to decode protobuf message: truncated field.");
                    pos += (int)value;
                }
                if (!schema.TryGetValue(tag, out var field)) continue;
                if (field.Type == Kind.Body)
                {
                    // The body is a oneof: merge consecutive occurrences of the same variant only.
                    if (body != null && body != field.Name) result.Remove(body);
                    body = field.Name;
                    result.TryGetValue(body, out var previous);
                    result[body] = ReadMessage(data, start, pos, field.Nested!, previous as dict);
                }
                else if (field.Type == Kind.Repeated)
                {
                    if (!result.TryGetValue(field.Name, out var items))
                        result[field.Name] = items = new List<object>();
                    ((List<object>)items).Add(ReadMessage(data, start, pos, field.Nested!));
                }
                else if (value == 0 && !field.Optional)
                {
                    // Preserve proto3 JSON's omission of implicit defaults, but not explicit optionals.
                    result.Remove(field.Name);
                }
                else
                {
                    // The old JSON round trip returned int64 as decimal text and int32 as boxed long.
                    result[field.Name] = field.Type switch {
                        Kind.Int64 => unchecked((long)value).ToString(CultureInfo.InvariantCulture),
                        Kind.Int32 => (long)unchecked((int)value),
                        Kind.Bool => value != 0,
                        _ => Encoding.UTF8.GetString(data, start, pos - start)
                    };
                }
            }
            return result;
        }
    }
}
