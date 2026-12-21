using System.Globalization;
using System.Text;

namespace ccxt;

using Message = Dictionary<string, object>;

// BYDFi WebSocket wire format. Field numbers and enum names follow ts/src/protobuf/bydfi/*.proto.
internal static class BydfiProto
{
    private enum Kind { Text, Int32, Int64, Bool, Enum, Message }
    private enum Mode { Scalar, Optional, Repeated, Map, OneOf }

    private sealed class Schema : Dictionary<int, (string Name, Kind Type, Mode Mode, Schema? Nested, string[]? Names)>
    {
        public void Add(int number, string name, Kind type = Kind.Text, Mode mode = Mode.Scalar,
            Schema? nested = null, string[]? names = null) => base.Add(number, (name, type, mode, nested, names));
    }

    private static readonly UTF8Encoding Utf8 = new(false, true);

    internal static Message DecodeSpot(byte[] data) => Read(data, 0, data.Length, PushDataV3ApiWrapper);
    internal static Message DecodeContract(byte[] data) => Read(data, 0, data.Length, ContractWrapper);

    private static ulong Varint(byte[] data, ref int pos, int end)
    {
        ulong value = 0;
        for (int shift = 0; pos < end && shift < 64; shift += 7)
        {
            byte b = data[pos++];
            if (shift == 63 && b > 1) break;
            value |= (ulong)(b & 127) << shift;
            if (b < 128) return value;
        }
        throw new FormatException("Invalid BYDFi protobuf varint.");
    }

    // Match the old JSON conversion: signed int64 as text, int32 as boxed long.
    private static object Number(Kind kind, ulong raw, string[]? names)
    {
        int n = unchecked((int)raw);
        return kind switch {
            Kind.Int64 => unchecked((long)raw).ToString(CultureInfo.InvariantCulture),
            Kind.Bool => raw != 0,
            Kind.Enum when (uint)n < names!.Length => names[n],
            _ => (long)n
        };
    }

    private static Message Read(byte[] data, int pos, int end, Schema schema, Message? result = null)
    {
        result ??= new Message();
        string? body = null;
        while (pos < end)
        {
            ulong tag = Varint(data, ref pos, end);
            if (tag < 8 || tag > uint.MaxValue)
                throw new FormatException("Invalid BYDFi protobuf tag.");
            ulong wire = tag & 7;
            ulong raw = wire switch {
                0 or 2 => Varint(data, ref pos, end),
                1 => 8,
                5 => 4,
                _ => throw new FormatException("Invalid BYDFi protobuf wire type.")
            };
            int start = pos;
            if (wire != 0)
            {
                if (raw > (ulong)(end - pos))
                    throw new FormatException("Truncated BYDFi protobuf field.");
                pos += (int)raw;
            }
            if (!schema.TryGetValue((int)(tag >> 3), out var field)) continue;
            var (name, kind, mode, nested, names) = field;
            bool numeric = kind != Kind.Text && kind != Kind.Message;
            bool packed = numeric && wire == 2 && mode == Mode.Repeated;
            if (!packed && wire != (numeric ? 0UL : 2UL)) continue;

            result.TryGetValue(name, out var previous);
            if (mode == Mode.Map)
            {
                var entry = Read(data, start, pos, nested!);
                var map = previous as Message ?? new Message();
                var key = entry.TryGetValue("key", out var k) ? (string)k : "";
                map[key] = entry.TryGetValue("value", out var v) ? v :
                    nested![2].Type == Kind.Text ? "" : new Message();
                result[name] = map;
                continue;
            }
            if (packed)
            {
                var list = previous as List<object> ?? new List<object>();
                while (start < pos) list.Add(Number(kind, Varint(data, ref start, pos), names));
                if (list.Count > 0) result[name] = list;
                continue;
            }
            // Only the two wrappers have a oneof. Repeated occurrences of the same body merge.
            if (mode == Mode.OneOf)
            {
                if (body != null && body != name) result.Remove(body);
                body = name;
            }
            if (mode == Mode.Scalar && kind != Kind.Message && (kind == Kind.Int32 || kind == Kind.Enum ? (uint)raw == 0 : raw == 0))
            {
                result.Remove(name);
                continue;
            }
            object value = kind switch {
                Kind.Text => Utf8.GetString(data, start, pos - start),
                Kind.Message => Read(data, start, pos, nested!, previous as Message),
                _ => Number(kind, raw, names)
            };
            if (mode == Mode.Repeated)
            {
                var list = previous as List<object> ?? new List<object>();
                list.Add(value);
                result[name] = list;
            }
            else result[name] = value;
        }
        return result;
    }

    private static readonly Schema PublicDealsV3ApiItem = new() {
        { 1, "price" }, { 2, "quantity" }, { 3, "tradeType", Kind.Int32 }, { 4, "time", Kind.Int64 },
    };

    private static readonly Schema PublicDealsV3Api = new() {
        { 1, "deals", Kind.Message, Mode.Repeated, PublicDealsV3ApiItem }, { 2, "eventType" },
    };

    private static readonly Schema PublicIncreaseDepthV3ApiItem = new() {
        { 1, "price" }, { 2, "quantity" }, { 3, "time", Kind.Int64 },
    };

    private static readonly Schema PublicIncreaseDepthsV3Api = new() {
        { 1, "asks", Kind.Message, Mode.Repeated, PublicIncreaseDepthV3ApiItem },
        { 2, "bids", Kind.Message, Mode.Repeated, PublicIncreaseDepthV3ApiItem }, { 3, "eventType" },
        { 4, "version" },
    };

    private static readonly Schema PublicLimitDepthV3ApiItem = new() {
        { 1, "price" }, { 2, "quantity" },
    };

    private static readonly Schema PublicLimitDepthsV3Api = new() {
        { 1, "asks", Kind.Message, Mode.Repeated, PublicLimitDepthV3ApiItem },
        { 2, "bids", Kind.Message, Mode.Repeated, PublicLimitDepthV3ApiItem }, { 3, "eventType" }, { 4, "version" },
        { 5, "lastOrderCreateTime", Kind.Int64 },
    };

    private static readonly Schema PrivateOrdersV3Api = new() {
        { 1, "id" }, { 2, "clientId" }, { 3, "price" }, { 4, "quantity" }, { 5, "amount" }, { 6, "avgPrice" },
        { 7, "orderType", Kind.Int32 }, { 8, "tradeType", Kind.Int32 }, { 9, "isMaker", Kind.Bool },
        { 10, "remainAmount" }, { 11, "remainQuantity" }, { 12, "lastDealQuantity", Kind.Text, Mode.Optional },
        { 13, "cumulativeQuantity" }, { 14, "cumulativeAmount" }, { 15, "status", Kind.Int32 },
        { 16, "createTime", Kind.Int64 }, { 17, "market", Kind.Text, Mode.Optional },
        { 18, "triggerType", Kind.Int32, Mode.Optional }, { 19, "triggerPrice", Kind.Text, Mode.Optional },
        { 20, "state", Kind.Int32, Mode.Optional }, { 21, "ocoId", Kind.Text, Mode.Optional },
        { 22, "routeFactor", Kind.Text, Mode.Optional }, { 23, "symbolId", Kind.Text, Mode.Optional },
        { 24, "marketId", Kind.Text, Mode.Optional }, { 25, "marketCurrencyId", Kind.Text, Mode.Optional },
        { 26, "currencyId", Kind.Text, Mode.Optional },
    };

    private static readonly Schema PublicBookTickerV3Api = new() {
        { 1, "bidPrice" }, { 2, "bidQuantity" }, { 3, "askPrice" }, { 4, "askQuantity" },
    };

    private static readonly Schema PrivateDealsV3Api = new() {
        { 1, "price" }, { 2, "quantity" }, { 3, "amount" }, { 4, "tradeType", Kind.Int32 },
        { 5, "isMaker", Kind.Bool }, { 6, "isSelfTrade", Kind.Bool }, { 7, "tradeId" }, { 8, "clientOrderId" },
        { 9, "orderId" }, { 10, "feeAmount" }, { 11, "feeCurrency" }, { 12, "time", Kind.Int64 },
    };

    private static readonly Schema PrivateAccountV3Api = new() {
        { 1, "vcoinName" }, { 2, "coinId" }, { 3, "balanceAmount" }, { 4, "balanceAmountChange" },
        { 5, "frozenAmount" }, { 6, "frozenAmountChange" }, { 7, "type" }, { 8, "time", Kind.Int64 },
    };

    private static readonly Schema PublicSpotKlineV3Api = new() {
        { 1, "interval" }, { 2, "windowStart", Kind.Int64 }, { 3, "openingPrice" }, { 4, "closingPrice" },
        { 5, "highestPrice" }, { 6, "lowestPrice" }, { 7, "volume" }, { 8, "amount" },
        { 9, "windowEnd", Kind.Int64 },
    };

    private static readonly Schema PublicMiniTickerV3Api = new() {
        { 1, "symbol" }, { 2, "price" }, { 3, "rate" }, { 4, "zonedRate" }, { 5, "high" }, { 6, "low" },
        { 7, "volume" }, { 8, "quantity" }, { 9, "lastCloseRate" }, { 10, "lastCloseZonedRate" },
        { 11, "lastCloseHigh" }, { 12, "lastCloseLow" },
    };

    private static readonly Schema PublicMiniTickersV3Api = new() {
        { 1, "items", Kind.Message, Mode.Repeated, PublicMiniTickerV3Api },
    };

    private static readonly Schema PublicBookTickerBatchV3Api = new() {
        { 1, "items", Kind.Message, Mode.Repeated, PublicBookTickerV3Api }, { 2, "version" },
        { 3, "lastOrderCreateTime", Kind.Int64 },
    };

    private static readonly Schema PublicIncreaseDepthsBatchV3Api = new() {
        { 1, "items", Kind.Message, Mode.Repeated, PublicIncreaseDepthsV3Api }, { 2, "eventType" },
    };

    private static readonly Schema PublicAggreDepthV3ApiItem = new() {
        { 1, "price" }, { 2, "quantity" },
    };

    private static readonly Schema PublicAggreDepthsV3Api = new() {
        { 1, "asks", Kind.Message, Mode.Repeated, PublicAggreDepthV3ApiItem },
        { 2, "bids", Kind.Message, Mode.Repeated, PublicAggreDepthV3ApiItem }, { 3, "eventType" },
        { 4, "fromVersion" }, { 5, "toVersion" }, { 6, "lastOrderCreateTime", Kind.Int64 },
    };

    private static readonly Schema PublicAggreDealsV3ApiItem = new() {
        { 1, "price" }, { 2, "quantity" }, { 3, "tradeType", Kind.Int32 }, { 4, "time", Kind.Int64 },
        { 5, "tradeId" },
    };

    private static readonly Schema PublicAggreDealsV3Api = new() {
        { 1, "deals", Kind.Message, Mode.Repeated, PublicAggreDealsV3ApiItem }, { 2, "eventType" },
    };

    private static readonly Schema PublicAggreBookTickerV3Api = new() {
        { 1, "bidPrice" }, { 2, "bidQuantity" }, { 3, "askPrice" }, { 4, "askQuantity" }, { 5, "version" },
        { 6, "lastOrderCreateTime", Kind.Int64 },
    };

    private static readonly Schema PushDataV3ApiWrapper = new() {
        { 1, "channel" }, { 301, "publicDeals", Kind.Message, Mode.OneOf, PublicDealsV3Api },
        { 302, "publicIncreaseDepths", Kind.Message, Mode.OneOf, PublicIncreaseDepthsV3Api },
        { 303, "publicLimitDepths", Kind.Message, Mode.OneOf, PublicLimitDepthsV3Api },
        { 304, "privateOrders", Kind.Message, Mode.OneOf, PrivateOrdersV3Api },
        { 305, "publicBookTicker", Kind.Message, Mode.OneOf, PublicBookTickerV3Api },
        { 306, "privateDeals", Kind.Message, Mode.OneOf, PrivateDealsV3Api },
        { 307, "privateAccount", Kind.Message, Mode.OneOf, PrivateAccountV3Api },
        { 308, "publicSpotKline", Kind.Message, Mode.OneOf, PublicSpotKlineV3Api },
        { 309, "publicMiniTicker", Kind.Message, Mode.OneOf, PublicMiniTickerV3Api },
        { 310, "publicMiniTickers", Kind.Message, Mode.OneOf, PublicMiniTickersV3Api },
        { 311, "publicBookTickerBatch", Kind.Message, Mode.OneOf, PublicBookTickerBatchV3Api },
        { 312, "publicIncreaseDepthsBatch", Kind.Message, Mode.OneOf, PublicIncreaseDepthsBatchV3Api },
        { 313, "publicAggreDepths", Kind.Message, Mode.OneOf, PublicAggreDepthsV3Api },
        { 314, "publicAggreDeals", Kind.Message, Mode.OneOf, PublicAggreDealsV3Api },
        { 315, "publicAggreBookTicker", Kind.Message, Mode.OneOf, PublicAggreBookTickerV3Api },
        { 3, "symbol", Kind.Text, Mode.Optional }, { 4, "symbolId", Kind.Text, Mode.Optional },
        { 5, "createTime", Kind.Int64, Mode.Optional }, { 6, "sendTime", Kind.Int64, Mode.Optional },
    };

    private static readonly Schema OrderChange = new() {
        { 1, "orderId" }, { 2, "positionId", Kind.Int64, Mode.Optional }, { 3, "openType", Kind.Int32 },
        { 4, "side", Kind.Int32 }, { 5, "price", Kind.Text, Mode.Optional }, { 6, "vol" }, { 7, "remainVol" },
        { 8, "dealAvgPrice", Kind.Text, Mode.Optional }, { 9, "dealVol" }, { 10, "state", Kind.Int32 },
        { 11, "version", Kind.Int64, Mode.Optional }, { 12, "category", Kind.Int32 },
        { 13, "orderType", Kind.Int64 }, { 14, "symbol" }, { 15, "orderMargin", Kind.Text, Mode.Optional },
        { 16, "takerFee", Kind.Text, Mode.Optional }, { 17, "makerFee", Kind.Text, Mode.Optional },
        { 18, "profit", Kind.Text, Mode.Optional }, { 19, "feeCurrency" },
        { 20, "usedMargin", Kind.Text, Mode.Optional }, { 21, "leverage", Kind.Int32, Mode.Optional },
        { 22, "errorCode", Kind.Int64 }, { 23, "externalOid", Kind.Text, Mode.Optional },
        { 24, "marketOrderLevel", Kind.Int32, Mode.Optional }, { 25, "positionMode", Kind.Int32 },
        { 26, "reduceOnly", Kind.Bool, Mode.Optional }, { 27, "createTime", Kind.Int64, Mode.Optional },
        { 28, "updateTime", Kind.Int64, Mode.Optional }, { 29, "bboTypeNum", Kind.Int32 }, { 30, "makerFeeRate" },
        { 31, "takerFeeRate" }, { 32, "bizSource", Kind.Int32, Mode.Optional },
        { 33, "sideType", Kind.Text, Mode.Optional }, { 34, "positionType", Kind.Text, Mode.Optional },
    };

    private static readonly Schema AssetChange = new() {
        { 1, "currency", Kind.Text, Mode.Optional }, { 2, "availableBalance", Kind.Text, Mode.Optional },
        { 3, "frozenBalance", Kind.Text, Mode.Optional }, { 4, "positionMargin", Kind.Text, Mode.Optional },
        { 5, "bonus", Kind.Text, Mode.Optional },
    };

    private static readonly Schema BonusNotify = new() {
        { 1, "c", Kind.Text, Mode.Optional }, { 2, "b", Kind.Text, Mode.Optional },
        { 3, "be", Kind.Int64, Mode.Optional }, { 4, "g", Kind.Bool }, { 5, "ret", Kind.Int64 }, { 6, "rea" },
    };

    private static readonly Schema LeverageMode = new() {
        { 1, "lm", Kind.Int32, Mode.Optional },
    };

    private static readonly Schema Liquidate = new() {
        { 1, "notifyType", Kind.Int32 }, { 2, "openType", Kind.Int32 }, { 3, "dn", Kind.Text, Mode.Optional },
        { 4, "dne", Kind.Text, Mode.Optional }, { 5, "multiAssets", Kind.Bool },
        { 6, "marginRate", Kind.Text, Mode.Optional },
    };

    private static readonly Schema NotifyGeneric = new() {
        { 1, "type", Kind.Int32 }, { 2, "param", Kind.Message, Mode.Scalar, Liquidate },
    };

    private static readonly Schema LiquidateRiskChange = new() {
        { 1, "symbol" }, { 2, "positionId", Kind.Int64, Mode.Optional },
        { 3, "liquidatePrice", Kind.Text, Mode.Optional }, { 4, "marginRatio", Kind.Text, Mode.Optional },
        { 5, "adlLevel", Kind.Int32 },
    };

    private static readonly string[] OrderSide = {
        "ORDER_SIDE_UNKNOWN", "BID_OPEN_LONG", "BID_CLOSE_SHORT", "ASK_OPEN_SHORT", "ASK_CLOSE_LONG",
    };

    private static readonly string[] PositionMode = {
        "POSITION_MODE_UNKNOWN", "HEDGE_MODE", "ONE_WAY_MODE",
    };

    private static readonly Schema MarketOrderDeal = new() {
        { 1, "id", Kind.Int64 }, { 2, "s" }, { 3, "uid", Kind.Int64 }, { 4, "oid", Kind.Int64 },
        { 5, "pid", Kind.Int64 }, { 6, "ouid", Kind.Int64 }, { 7, "ooid", Kind.Int64 },
        { 8, "os", Kind.Enum, Mode.Scalar, null, OrderSide }, { 9, "p" }, { 10, "v" }, { 11, "fc" }, { 12, "f" },
        { 13, "pf" }, { 14, "it", Kind.Bool }, { 15, "m", Kind.Bool }, { 16, "t", Kind.Int64 },
        { 17, "pm", Kind.Enum, Mode.Scalar, null, PositionMode },
    };

    private static readonly Schema OrderDealDetail = new() {
        { 1, "id", Kind.Text, Mode.Optional }, { 2, "symbol" }, { 3, "side", Kind.Int32 },
        { 4, "vol", Kind.Text, Mode.Optional }, { 5, "price", Kind.Text, Mode.Optional },
        { 6, "feeCurrency", Kind.Text, Mode.Optional }, { 7, "fee", Kind.Text, Mode.Optional },
        { 8, "timestamp", Kind.Int64, Mode.Optional }, { 9, "profit", Kind.Text, Mode.Optional },
        { 10, "taker", Kind.Bool }, { 11, "category", Kind.Int32 }, { 12, "orderId" },
        { 13, "isSelf", Kind.Bool, Mode.Optional }, { 14, "externalOid", Kind.Text, Mode.Optional },
        { 15, "positionMode", Kind.Int32 }, { 16, "reduceOnly", Kind.Bool, Mode.Optional },
        { 17, "opponentUid", Kind.Int64, Mode.Optional },
    };

    private static readonly Schema ContractPlanOrder = new() {
        { 1, "id", Kind.Text, Mode.Optional }, { 2, "symbol" }, { 3, "leverage", Kind.Int32, Mode.Optional },
        { 4, "side", Kind.Int32 }, { 5, "triggerPrice", Kind.Text, Mode.Optional },
        { 6, "price", Kind.Text, Mode.Optional }, { 7, "vol", Kind.Text, Mode.Optional },
        { 8, "openType", Kind.Int32, Mode.Optional }, { 9, "triggerType", Kind.Int32 }, { 10, "state", Kind.Int32 },
        { 11, "executeCycle", Kind.Int32, Mode.Optional }, { 12, "trend", Kind.Int32 },
        { 13, "orderType", Kind.Int32 }, { 14, "orderId", Kind.Text, Mode.Optional },
        { 15, "errorCode", Kind.Int32, Mode.Optional }, { 16, "marketOrderLevel", Kind.Int32, Mode.Optional },
        { 17, "createTime", Kind.Int64 }, { 18, "updateTime", Kind.Int64 },
        { 19, "positionMode", Kind.Int32, Mode.Optional }, { 20, "lossTrend", Kind.Int32, Mode.Optional },
        { 21, "profitTrend", Kind.Int32, Mode.Optional }, { 22, "stopLossPrice", Kind.Text, Mode.Optional },
        { 23, "takeProfitPrice", Kind.Text, Mode.Optional }, { 24, "reduceOnly", Kind.Bool },
        { 25, "ensureStopLoss", Kind.Int32, Mode.Optional }, { 26, "extraTakerFeeRate", Kind.Text, Mode.Optional },
    };

    private static readonly Schema PositionModeResult = new() {
        { 1, "positionMode", Kind.Int32 },
    };

    private static readonly Schema PositionDeductFee = new() {
        { 1, "currency" }, { 2, "deductFee" }, { 3, "convertSettleFee" },
    };

    private static readonly Schema PositionChange = new() {
        { 1, "positionId", Kind.Int64 }, { 2, "symbol" }, { 3, "state", Kind.Int32 },
        { 4, "holdVol", Kind.Text, Mode.Optional }, { 5, "frozenVol", Kind.Text, Mode.Optional },
        { 6, "closeVol", Kind.Text, Mode.Optional }, { 7, "holdAvgPrice", Kind.Text, Mode.Optional },
        { 8, "holdAvgPriceFullyScale", Kind.Text, Mode.Optional }, { 9, "openAvgPrice", Kind.Text, Mode.Optional },
        { 10, "openAvgPriceFullyScale", Kind.Text, Mode.Optional },
        { 11, "closeAvgPrice", Kind.Text, Mode.Optional }, { 12, "liquidatePrice", Kind.Text, Mode.Optional },
        { 13, "oim", Kind.Text, Mode.Optional }, { 14, "im", Kind.Text, Mode.Optional },
        { 15, "mm", Kind.Text, Mode.Optional }, { 16, "holdFee", Kind.Text, Mode.Optional },
        { 17, "realised", Kind.Text, Mode.Optional }, { 18, "adlLevel", Kind.Int32, Mode.Optional },
        { 19, "positionType", Kind.Int32 }, { 20, "openType", Kind.Int32 },
        { 21, "leverage", Kind.Int32, Mode.Optional }, { 22, "autoAddIm", Kind.Bool, Mode.Optional }, { 23, "pnl" },
        { 24, "marginRatio", Kind.Text, Mode.Optional }, { 25, "createTime", Kind.Int64, Mode.Optional },
        { 26, "updateTime", Kind.Int64, Mode.Optional }, { 27, "version", Kind.Int64, Mode.Optional },
        { 28, "newOpenAvgPrice", Kind.Text, Mode.Optional }, { 29, "newCloseAvgPrice", Kind.Text, Mode.Optional },
        { 30, "closeProfitLoss", Kind.Text, Mode.Optional }, { 31, "fee", Kind.Text, Mode.Optional },
        { 32, "deductFeeList", Kind.Message, Mode.Repeated, PositionDeductFee }, { 33, "makerFeeRate" },
        { 34, "takerFeeRate" },
    };

    private static readonly Schema PositionReverseChangeExtendEntry = new() {
        { 1, "key", Kind.Text, Mode.Optional }, { 2, "value", Kind.Text, Mode.Optional },
    };

    private static readonly Schema PositionReverseChange = new() {
        { 1, "contractId", Kind.Int32 }, { 2, "positionId", Kind.Int64 }, { 3, "state", Kind.Int32 },
        { 4, "errorCode", Kind.Int32, Mode.Optional },
        { 5, "extend", Kind.Message, Mode.Map, PositionReverseChangeExtendEntry },
    };

    private static readonly Schema UserPreference = new() {
        { 1, "key" }, { 2, "value" },
    };

    private static readonly Schema ContractStopOrder = new() {
        { 1, "symbol" }, { 2, "orderId" }, { 3, "lossTrend", Kind.Int32, Mode.Optional },
        { 4, "profitTrend", Kind.Int32, Mode.Optional }, { 5, "stopLossPrice", Kind.Text, Mode.Optional },
        { 6, "takeProfitPrice", Kind.Text, Mode.Optional }, { 7, "ensureStopLoss", Kind.Int32, Mode.Optional },
        { 8, "extraTakerFeeRate", Kind.Text, Mode.Optional },
    };

    private static readonly Schema ContractUserRiskLimit = new() {
        { 1, "level", Kind.Int32, Mode.Optional }, { 2, "maxVol", Kind.Text, Mode.Optional },
        { 3, "mmr", Kind.Text, Mode.Optional }, { 4, "imr", Kind.Text, Mode.Optional },
        { 5, "maxLeverage", Kind.Int32, Mode.Optional }, { 6, "symbol" }, { 7, "positionType", Kind.Int32 },
        { 8, "riskSource", Kind.Int32 }, { 9, "leverage", Kind.Int32, Mode.Optional },
        { 10, "openType", Kind.Int32 }, { 11, "limitBySys", Kind.Bool, Mode.Optional },
        { 12, "maxVolView", Kind.Text, Mode.Optional },
    };

    private static readonly Schema ContractStopPlanOrder = new() {
        { 1, "id", Kind.Int64 }, { 2, "orderId" }, { 3, "symbol" }, { 4, "positionId", Kind.Text, Mode.Optional },
        { 5, "lossTrend", Kind.Int32, Mode.Optional }, { 6, "profitTrend", Kind.Int32, Mode.Optional },
        { 7, "stopLossPrice", Kind.Text, Mode.Optional }, { 8, "takeProfitPrice", Kind.Text, Mode.Optional },
        { 9, "state", Kind.Int32 }, { 10, "triggerSide", Kind.Int32 }, { 11, "positionType", Kind.Int32 },
        { 12, "vol", Kind.Text, Mode.Optional }, { 13, "realityVol", Kind.Text, Mode.Optional },
        { 14, "placeOrderId", Kind.Text, Mode.Optional }, { 15, "errorCode", Kind.Int32, Mode.Optional },
        { 16, "version", Kind.Int32, Mode.Optional }, { 17, "isFinished", Kind.Int32, Mode.Optional },
        { 18, "profitLossVolType", Kind.Text, Mode.Optional }, { 19, "takeProfitVol", Kind.Text, Mode.Optional },
        { 20, "stopLossVol", Kind.Text, Mode.Optional }, { 21, "createTime", Kind.Int64, Mode.Optional },
        { 22, "updateTime", Kind.Int64, Mode.Optional }, { 23, "volType", Kind.Int32, Mode.Optional },
        { 24, "takeProfitReverse", Kind.Int32, Mode.Optional },
        { 25, "stopLossReverse", Kind.Int32, Mode.Optional }, { 26, "closeTryTimes", Kind.Int32, Mode.Optional },
        { 27, "reverseTryTimes", Kind.Int32, Mode.Optional }, { 28, "reverseErrorCode", Kind.Int32, Mode.Optional },
        { 29, "stopLossType", Kind.Int32, Mode.Optional }, { 30, "stopLossOrderPrice", Kind.Text, Mode.Optional },
        { 31, "ensureStopLoss", Kind.Int32, Mode.Optional }, { 32, "extraTakerFeeRate", Kind.Text, Mode.Optional },
    };

    private static readonly Schema ContractTrackOrder = new() {
        { 1, "id" }, { 2, "symbol" }, { 3, "leverage", Kind.Int32, Mode.Optional }, { 4, "side", Kind.Int32 },
        { 5, "vol", Kind.Text, Mode.Optional }, { 6, "openType", Kind.Int32, Mode.Optional },
        { 7, "trend", Kind.Int32 }, { 8, "activePrice", Kind.Text, Mode.Optional },
        { 9, "markPrice", Kind.Text, Mode.Optional }, { 10, "backType", Kind.Int32 },
        { 11, "backValue", Kind.Text, Mode.Optional }, { 12, "triggerPrice", Kind.Text, Mode.Optional },
        { 13, "triggerType", Kind.Int32 }, { 14, "orderId", Kind.Int64, Mode.Optional },
        { 15, "errorCode", Kind.Int32, Mode.Optional }, { 16, "state", Kind.Int32 },
        { 17, "createTime", Kind.Int64, Mode.Optional }, { 18, "updateTime", Kind.Int64, Mode.Optional },
        { 19, "positionMode", Kind.Int32, Mode.Optional }, { 20, "reduceOnly", Kind.Bool },
    };

    private static readonly Schema OrderChase = new() {
        { 1, "ec", Kind.Int32 }, { 2, "s" },
    };

    private static readonly Schema EventContractPositionChange = new() {
        { 1, "positionId", Kind.Int64 }, { 2, "symbol" }, { 3, "side" }, { 4, "payRate" }, { 5, "amount" },
        { 6, "openPrice" }, { 7, "closePrice" }, { 8, "rewardAmount" }, { 9, "rewardAmountUsdt" }, { 10, "state" },
        { 11, "closeResult", Kind.Text, Mode.Optional }, { 12, "createTime", Kind.Int64 },
        { 13, "closeTime", Kind.Int64 }, { 14, "pnlAmount" },
    };

    private static readonly Schema GridAssetTransferResult = new() {
        { 1, "robotId", Kind.Int32 }, { 2, "status", Kind.Int32 }, { 3, "type", Kind.Int32 }, { 4, "amount" },
        { 5, "currency" },
    };

    private static readonly Schema GridContractRobot = new() {
        { 1, "robotId", Kind.Int32 }, { 2, "symbol" }, { 3, "side", Kind.Int32 }, { 4, "priceRangeMin" },
        { 5, "priceRangeMax" }, { 6, "gridQuantity", Kind.Int32 }, { 7, "leverage", Kind.Int32 },
        { 8, "initialInvestment" }, { 9, "stopTopPrice", Kind.Text, Mode.Optional },
        { 10, "stopBottomPrice", Kind.Text, Mode.Optional }, { 11, "state", Kind.Int32 },
        { 12, "startTime", Kind.Int64 }, { 13, "createTime", Kind.Int64 }, { 14, "stopTime", Kind.Int64 },
        { 15, "matchedTrades", Kind.Int32, Mode.Optional }, { 16, "totalInvestment" },
        { 17, "totalProfit", Kind.Text, Mode.Optional }, { 18, "gridMode", Kind.Int32 },
        { 19, "stopCase", Kind.Int32 }, { 20, "startPrice", Kind.Text, Mode.Optional }, { 21, "matchedProfit" },
        { 22, "unmatchedPnL" }, { 23, "totalWithdraw", Kind.Text, Mode.Optional },
        { 24, "totalFee", Kind.Text, Mode.Optional }, { 25, "totalFundingFee", Kind.Text, Mode.Optional },
        { 26, "equity" }, { 27, "availableBalance" }, { 28, "cashBalance" },
        { 29, "takeProfitAmount", Kind.Text, Mode.Optional }, { 30, "stopLossAmount", Kind.Text, Mode.Optional },
        { 31, "robotTpStopType" }, { 32, "robotSlStopType" },
        { 33, "insufficientBalance", Kind.Bool, Mode.Optional }, { 34, "isAiCreate", Kind.Int32, Mode.Optional },
        { 35, "activityId", Kind.Int64, Mode.Optional }, { 36, "combineStopParam", Kind.Int32, Mode.Optional },
        { 37, "pauseType", Kind.Int32, Mode.Optional }, { 38, "resumeTime", Kind.Int64, Mode.Optional },
    };

    private static readonly Schema UcenterFaceAuthNotify = new() {
        { 1, "status", Kind.Int32 },
    };

    private static readonly Schema OpenMultiAssetsResult = new() {
        { 1, "openMultiAssets", Kind.Bool, Mode.Optional },
    };

    private static readonly Schema ContractBlackWhite = new() {
        { 1, "configType" }, { 2, "listType" },
    };

    private static readonly Schema UserTradeDeposit = new() {
        { 1, "tp" }, { 2, "rid", Kind.Int64, Mode.Optional }, { 3, "tamt" }, { 4, "damt" }, { 5, "st" },
        { 6, "ts", Kind.Int64 }, { 7, "pc", Kind.Int32 }, { 8, "cuf", Kind.Int32 }, { 9, "cfcf" }, { 10, "cfda" },
    };

    private static readonly Schema MdayReward = new() {
        { 1, "rewardQuantity" }, { 2, "rewardCurrency" },
    };

    private static readonly Schema MdayPush = new() {
        { 1, "activityType" }, { 2, "activityId" }, { 3, "eventType" },
        { 4, "futureTradeAmount", Kind.Text, Mode.Optional },
        { 5, "nextLevelDrawCount", Kind.Int64, Mode.Optional },
        { 6, "nextLevelTotalAmount", Kind.Text, Mode.Optional }, { 7, "maxDrawCount", Kind.Bool, Mode.Optional },
        { 8, "rewardList", Kind.Message, Mode.Repeated, MdayReward },
    };

    private static readonly Schema ChaseLimitOrderNotify = new() {
        { 1, "symbol" }, { 2, "side", Kind.Int32 }, { 3, "notifyType", Kind.Int32, Mode.Optional },
        { 4, "errorCode", Kind.Int32, Mode.Optional }, { 5, "orderId", Kind.Int64, Mode.Optional },
    };

    private static readonly Schema SpotEarnAssetAddMargin = new() {
        { 1, "titleCode" }, { 2, "textCode", Kind.Text, Mode.Optional }, { 3, "symbol", Kind.Text, Mode.Optional },
        { 4, "side", Kind.Int32, Mode.Optional }, { 5, "type", Kind.Int32 },
    };

    private static readonly Schema SpotEarnAssetCreateOrder = new() {
        { 1, "titleCode" }, { 2, "textCode", Kind.Text, Mode.Optional }, { 3, "symbol", Kind.Text, Mode.Optional },
        { 4, "side", Kind.Int32, Mode.Optional }, { 5, "type", Kind.Int32 },
    };

    private static readonly Schema Coupon = new() {
        { 1, "couponId" }, { 2, "couponInnerName" }, { 3, "bizType" }, { 4, "couponType" }, { 5, "state" },
        { 6, "awardType", Kind.Text, Mode.Optional }, { 7, "couponAmount", Kind.Text, Mode.Optional },
        { 8, "settleAmount", Kind.Text, Mode.Optional }, { 9, "currency", Kind.Text, Mode.Optional },
        { 10, "grantTime", Kind.Int64, Mode.Optional }, { 11, "beginTime", Kind.Int64, Mode.Optional },
        { 12, "settleTime", Kind.Int64, Mode.Optional }, { 13, "expireTime", Kind.Int64, Mode.Optional },
        { 14, "kycLevel", Kind.Int32, Mode.Optional }, { 15, "orderId", Kind.Text, Mode.Optional },
        { 16, "positionId", Kind.Text, Mode.Optional },
    };

    private static readonly Schema EighthAnniversaryProfitConfigDetail = new() {
        { 1, "num", Kind.Text, Mode.Optional },
    };

    private static readonly Schema EighthAnniversaryProfitConfig = new() {
        { 1, "detail", Kind.Message, Mode.Repeated, EighthAnniversaryProfitConfigDetail },
    };

    private static readonly Schema EighthAnniversaryProfit = new() {
        { 1, "singleProfit", Kind.Message, Mode.Optional, EighthAnniversaryProfitConfig },
    };

    private static readonly Schema EighthAnniversaryRule = new() {
        { 1, "target", Kind.Text, Mode.Optional }, { 2, "ruleCurrentProgress", Kind.Text, Mode.Optional },
        { 3, "calculationMethod", Kind.Text, Mode.Optional }, { 4, "currencyNames", Kind.Text, Mode.Repeated },
        { 5, "currencyIds", Kind.Text, Mode.Repeated },
    };

    private static readonly Schema EighthAnniversaryTask = new() {
        { 1, "taskId", Kind.Int64, Mode.Optional }, { 2, "parTaskId", Kind.Int64, Mode.Optional },
        { 3, "name", Kind.Text, Mode.Optional }, { 4, "taskState", Kind.Int32, Mode.Optional },
        { 5, "profits", Kind.Message, Mode.Repeated, EighthAnniversaryProfit },
        { 6, "rules", Kind.Message, Mode.Repeated, EighthAnniversaryRule },
        { 7, "startTime", Kind.Int64, Mode.Optional }, { 8, "endTime", Kind.Int64, Mode.Optional },
    };

    private static readonly Schema EighthAnniversaryPush = new() {
        { 1, "contractUid", Kind.Int64 }, { 2, "taskList", Kind.Message, Mode.Repeated, EighthAnniversaryTask },
    };

    private static readonly Schema IndexPrice = new() {
        { 1, "symbol" }, { 2, "price" },
    };

    private static readonly Schema CommonConfigConfigEntry = new() {
        { 1, "key", Kind.Text, Mode.Optional }, { 2, "value", Kind.Text, Mode.Optional },
    };

    private static readonly Schema CommonConfig = new() {
        { 1, "config", Kind.Message, Mode.Map, CommonConfigConfigEntry },
    };

    private static readonly Schema ContractExtra = new() {
        { 1, "symbol", Kind.Text, Mode.Optional }, { 2, "triggerProtect" }, { 3, "appraisal", Kind.Int32 },
        { 4, "showAppraisalCountdown", Kind.Int32 }, { 5, "appraisalEndTime", Kind.Int64, Mode.Optional },
        { 6, "automaticDelivery", Kind.Int32 }, { 7, "deliveryTime", Kind.Int64, Mode.Optional },
        { 8, "deliveryPriceTrend", Kind.Int32, Mode.Optional }, { 9, "type", Kind.Int32, Mode.Optional },
        { 10, "stopOnlyFair", Kind.Bool }, { 11, "preMarket", Kind.Bool, Mode.Optional },
        { 12, "typeLabel", Kind.Int32, Mode.Optional }, { 13, "riskLimitRate", Kind.Text, Mode.Optional },
    };

    private static readonly string[] RiskLimitType = {
        "RISKLIMIT_TYPE_UNKNOWN", "BY_VOLUME", "BY_VALUE",
    };

    private static readonly string[] RiskLimitMode = {
        "RISK_LIMIT_MODE_UNKNOWN", "INCREASE", "CUSTOM",
    };

    private static readonly Schema RiskLimit = new() {
        { 1, "level", Kind.Int32, Mode.Optional }, { 2, "maxVol", Kind.Text, Mode.Optional },
        { 3, "mmr", Kind.Text, Mode.Optional }, { 4, "imr", Kind.Text, Mode.Optional },
        { 5, "maxLeverage", Kind.Int32, Mode.Optional },
    };

    private static readonly Schema ContractFeeRate = new() {
        { 1, "minLeverage", Kind.Int32, Mode.Optional }, { 2, "maxLeverage", Kind.Int32, Mode.Optional },
        { 3, "takerFeeRate" }, { 4, "makerFeeRate" }, { 5, "minTieredDealAmount", Kind.Text, Mode.Optional },
        { 6, "maxTieredDealAmount", Kind.Text, Mode.Optional },
    };

    private static readonly Schema Contract = new() {
        { 1, "symbol", Kind.Text, Mode.Optional }, { 2, "displayName", Kind.Text, Mode.Optional },
        { 3, "displayNameEn", Kind.Text, Mode.Optional }, { 4, "positionOpenType", Kind.Int32 },
        { 5, "baseCoin", Kind.Text, Mode.Optional }, { 6, "quoteCoin", Kind.Text, Mode.Optional },
        { 7, "baseCoinName", Kind.Text, Mode.Optional }, { 8, "quoteCoinName", Kind.Text, Mode.Optional },
        { 9, "futureType", Kind.Int32, Mode.Optional }, { 10, "settleCoin", Kind.Text, Mode.Optional },
        { 11, "contractSize", Kind.Text, Mode.Optional }, { 12, "minLeverage", Kind.Int32, Mode.Optional },
        { 13, "maxLeverage", Kind.Int32, Mode.Optional }, { 14, "priceScale", Kind.Int32, Mode.Optional },
        { 15, "volScale", Kind.Int32, Mode.Optional }, { 16, "amountScale", Kind.Int32, Mode.Optional },
        { 17, "priceUnit", Kind.Text, Mode.Optional }, { 18, "volUnit", Kind.Text, Mode.Optional },
        { 19, "minVol", Kind.Text, Mode.Optional }, { 20, "maxVol", Kind.Text, Mode.Optional },
        { 21, "limitMaxVol", Kind.Text, Mode.Optional }, { 22, "bidLimitPriceRate", Kind.Text, Mode.Optional },
        { 23, "askLimitPriceRate", Kind.Text, Mode.Optional }, { 24, "takerFeeRate", Kind.Text, Mode.Optional },
        { 25, "makerFeeRate", Kind.Text, Mode.Optional }, { 26, "maintenanceMarginRate", Kind.Text, Mode.Optional },
        { 27, "initialMarginRate", Kind.Text, Mode.Optional }, { 28, "riskBaseVol", Kind.Text, Mode.Optional },
        { 29, "riskIncrVol", Kind.Text, Mode.Optional }, { 30, "riskIncrMmr", Kind.Text, Mode.Optional },
        { 31, "riskIncrImr", Kind.Text, Mode.Optional }, { 32, "riskLevelLimit", Kind.Int32, Mode.Optional },
        { 33, "priceCoefficientVariation", Kind.Text, Mode.Optional },
        { 34, "indexOrigin", Kind.Text, Mode.Repeated }, { 35, "state", Kind.Int32 },
        { 36, "isNew", Kind.Bool, Mode.Optional }, { 37, "isHot", Kind.Bool, Mode.Optional },
        { 38, "isHidden", Kind.Bool, Mode.Optional }, { 39, "conceptPlate", Kind.Text, Mode.Repeated },
        { 40, "riskLimitType", Kind.Enum, Mode.Optional, null, RiskLimitType },
        { 41, "triggerProtect", Kind.Text, Mode.Optional }, { 42, "maxNumOrders", Kind.Int32, Mode.Repeated },
        { 43, "depthStepList", Kind.Text, Mode.Repeated }, { 44, "riskLongShortSwitch", Kind.Int32, Mode.Optional },
        { 45, "riskBaseVolLong", Kind.Text, Mode.Optional }, { 46, "riskIncrVolLong", Kind.Text, Mode.Optional },
        { 47, "riskBaseVolShort", Kind.Text, Mode.Optional }, { 48, "riskIncrVolShort", Kind.Text, Mode.Optional },
        { 49, "openingTime", Kind.Int64, Mode.Optional },
        { 50, "openingCountdownOption", Kind.Int32, Mode.Optional },
        { 51, "conceptPlateId", Kind.Int32, Mode.Repeated },
        { 52, "riskLimitMode", Kind.Enum, Mode.Scalar, null, RiskLimitMode },
        { 53, "riskLimitCustom", Kind.Message, Mode.Repeated, RiskLimit }, { 54, "liquidationFeeRate" },
        { 55, "feeRateMode", Kind.Int32 }, { 56, "leverageFeeRates", Kind.Message, Mode.Repeated, ContractFeeRate },
        { 57, "tieredFeeRates", Kind.Message, Mode.Repeated, ContractFeeRate },
        { 58, "tieredDealAmount", Kind.Text, Mode.Optional },
        { 59, "tieredEffectiveDay", Kind.Int32, Mode.Optional },
        { 60, "tieredExcludeZeroFee", Kind.Bool, Mode.Optional },
        { 61, "tieredAppointContract", Kind.Bool, Mode.Optional },
        { 62, "tieredExcludeContractId", Kind.Bool, Mode.Optional },
        { 63, "tieredContractIds", Kind.Int32, Mode.Repeated }, { 64, "tagIdList", Kind.Int64, Mode.Repeated },
    };

    private static readonly Schema Deal = new() {
        { 1, "p", Kind.Text, Mode.Optional }, { 2, "v", Kind.Text, Mode.Optional },
        { 3, "t", Kind.Int32, Mode.Optional }, { 4, "o", Kind.Int32, Mode.Optional },
        { 5, "m", Kind.Int32, Mode.Optional }, { 6, "ts", Kind.Int64, Mode.Optional },
        { 7, "i", Kind.Int64, Mode.Optional }, { 8, "cts", Kind.Int64 },
    };

    private static readonly Schema Deals = new() {
        { 1, "deals", Kind.Message, Mode.Repeated, Deal },
    };

    private static readonly Schema CycleConfig = new() {
        { 1, "val", Kind.Int32 }, { 2, "upPayRate" }, { 3, "downPayRate" },
    };

    private static readonly Schema CycleConfigList = new() {
        { 1, "cycleConfigs", Kind.Message, Mode.Repeated, CycleConfig },
    };

    private static readonly Schema EventContractCycleconfigmapEntry = new() {
        { 1, "key", Kind.Text, Mode.Optional }, { 2, "value", Kind.Message, Mode.Optional, CycleConfigList },
    };

    private static readonly Schema EventContract = new() {
        { 1, "contractId", Kind.Int32 }, { 2, "symbol" }, { 3, "baseCoin" }, { 4, "quoteCoin" },
        { 5, "baseCoinName" }, { 6, "quoteCoinName" }, { 7, "settleCoin" }, { 8, "baseCoinIconUrl" },
        { 9, "investMinAmount" }, { 10, "investMaxAmount" }, { 11, "sort", Kind.Int32 },
        { 12, "cycleConfigMap", Kind.Message, Mode.Map, EventContractCycleconfigmapEntry }, { 13, "state" },
        { 14, "amountScale", Kind.Int32 }, { 15, "payRateScale", Kind.Int32 },
        { 16, "indexPriceScale", Kind.Int32 }, { 17, "availableScale", Kind.Int32 },
        { 18, "type", Kind.Int32, Mode.Optional },
    };

    private static readonly Schema GridContractRiskInfo = new() {
        { 1, "longRiskInfo", Kind.Message, Mode.Scalar, RiskLimit },
        { 2, "shortRiskInfo", Kind.Message, Mode.Scalar, RiskLimit },
    };

    private static readonly Schema GridContract = new() {
        { 1, "symbol" }, { 2, "maxLeverage", Kind.Int32 }, { 3, "gridQuantityLimit", Kind.Int32 },
        { 4, "priceBottomPercentage" }, { 5, "priceTopPercentage" }, { 6, "minProfitSpread" },
        { 7, "amountScale", Kind.Int32 }, { 8, "baseCoin" }, { 9, "baseCoinName" }, { 10, "baseCoinIconUrl" },
        { 11, "quoteCoin" }, { 12, "quoteCoinName" }, { 13, "settleCoin" }, { 14, "state", Kind.Int32 },
        { 15, "isReverse", Kind.Bool }, { 16, "contractSize" }, { 17, "takerFeeRate" },
        { 18, "maintenanceMarginRate" }, { 19, "priceScale", Kind.Int32 }, { 20, "minVol" }, { 21, "volUnit" },
        { 22, "priceUnit" }, { 23, "riskInfo", Kind.Message, Mode.Scalar, GridContractRiskInfo },
        { 24, "isDelete", Kind.Int32 }, { 25, "liquidationFeeRate" }, { 26, "feeRateMode", Kind.Int32 },
        { 27, "leverageFeeRates", Kind.Message, Mode.Repeated, ContractFeeRate }, { 28, "contractId", Kind.Int32 },
    };

    private static readonly Schema GridContractInvestMultiplier = new() {
        { 1, "investMultiplier" },
    };

    private static readonly Schema UsStocksContractTradeTimeChange = new() {
        { 1, "contractIds", Kind.Int32, Mode.Repeated },
    };

    private static readonly Schema MarketOrderSetting = new() {
        { 1, "symbol" }, { 2, "level", Kind.Int32, Mode.Optional }, { 3, "maxLevel", Kind.Int32, Mode.Optional },
        { 4, "priceLimitRate1" }, { 5, "priceLimitRate2" }, { 6, "threshold", Kind.Int64, Mode.Optional },
    };

    private static readonly string[] Interval = {
        "UNKNOWN", "Second1", "Min1", "Min5", "Min15", "Min30", "Min60", "Hour4", "Hour8", "Day1", "Week1",
        "Month1",
    };

    private static readonly Schema WsKLine = new() {
        { 1, "symbol" }, { 2, "interval", Kind.Enum, Mode.Scalar, null, Interval }, { 3, "t", Kind.Int64 },
        { 4, "o" }, { 5, "c" }, { 6, "h" }, { 7, "l" }, { 8, "a" }, { 9, "q" },
        { 10, "ro", Kind.Text, Mode.Optional }, { 11, "rc", Kind.Text, Mode.Optional },
        { 12, "rh", Kind.Text, Mode.Optional }, { 13, "rl", Kind.Text, Mode.Optional },
    };

    private static readonly Schema FundingRate = new() {
        { 1, "symbol" }, { 2, "rate" }, { 3, "nextSettleTime", Kind.Int64 }, { 4, "fundingType", Kind.Int64 },
    };

    private static readonly Schema FairPrice = new() {
        { 1, "symbol" }, { 2, "price" },
    };

    private static readonly Schema DepthItem = new() {
        { 1, "price" }, { 2, "vol" }, { 3, "count", Kind.Int32 },
    };

    private static readonly Schema DepthStepInfo = new() {
        { 1, "asks", Kind.Message, Mode.Repeated, DepthItem },
        { 2, "bids", Kind.Message, Mode.Repeated, DepthItem }, { 3, "version", Kind.Int64 },
        { 6, "bidMarketLevelPrice", Kind.Text, Mode.Optional },
        { 7, "askMarketLevelPrice", Kind.Text, Mode.Optional }, { 8, "ct", Kind.Int64, Mode.Optional },
    };

    private static readonly Schema DepthInfo = new() {
        { 1, "asks", Kind.Message, Mode.Repeated, DepthItem },
        { 2, "bids", Kind.Message, Mode.Repeated, DepthItem }, { 3, "version", Kind.Int64 },
        { 4, "cts", Kind.Int64 },
    };

    private static readonly Schema DepthMerge = new() {
        { 1, "asks", Kind.Message, Mode.Repeated, DepthItem },
        { 2, "bids", Kind.Message, Mode.Repeated, DepthItem }, { 3, "beginVersion", Kind.Int64 },
        { 4, "endVersion", Kind.Int64 }, { 5, "timestamp", Kind.Int64 }, { 6, "cts", Kind.Int64 },
    };

    private static readonly Schema TickerDetail = new() {
        { 1, "symbol" }, { 2, "lastPrice" }, { 3, "riseFallRate" }, { 4, "fairPrice" }, { 5, "indexPrice" },
        { 6, "volume24" }, { 7, "amount24" }, { 8, "maxBidPrice" }, { 9, "minAskPrice" }, { 10, "lower24Price" },
        { 11, "high24Price" }, { 12, "timestamp", Kind.Int64 }, { 13, "bid1" }, { 14, "ask1" }, { 15, "holdVol" },
        { 16, "riseFallValue" }, { 17, "fundingRate" }, { 18, "zone" },
        { 19, "riseFallRates", Kind.Text, Mode.Repeated },
        { 20, "riseFallRatesOfTimezone", Kind.Text, Mode.Repeated },
    };

    private static readonly Schema Ticker = new() {
        { 1, "symbol" }, { 2, "lastPrice" }, { 3, "riseFallRate" }, { 4, "fairPrice" }, { 5, "indexPrice" },
        { 6, "volume24" }, { 7, "amount24" }, { 8, "maxBidPrice" }, { 9, "minAskPrice" }, { 10, "lower24Price" },
        { 11, "high24Price" }, { 12, "timestamp", Kind.Int64 },
    };

    private static readonly Schema TickerList = new() {
        { 1, "ticker", Kind.Message, Mode.Repeated, Ticker },
    };

    private static readonly Schema Tick = new() {
        { 1, "symbol" }, { 2, "lp" }, { 3, "rfr" }, { 4, "fp" }, { 5, "ip" }, { 6, "v24" }, { 7, "a24" },
        { 8, "maxB" }, { 9, "minA" }, { 10, "lp24" }, { 11, "hp24" }, { 12, "ts", Kind.Int64 },
    };

    private static readonly Schema TickList = new() {
        { 1, "tick", Kind.Message, Mode.Repeated, Tick },
    };

    private static readonly Schema TickIncrement = new() {
        { 1, "symbol" }, { 2, "lp", Kind.Text, Mode.Optional }, { 3, "rfr", Kind.Text, Mode.Optional },
        { 4, "fp", Kind.Text, Mode.Optional }, { 5, "ip", Kind.Text, Mode.Optional },
        { 6, "v24", Kind.Text, Mode.Optional }, { 7, "a24", Kind.Text, Mode.Optional },
        { 8, "maxB", Kind.Text, Mode.Optional }, { 9, "minA", Kind.Text, Mode.Optional },
        { 10, "lp24", Kind.Text, Mode.Optional }, { 11, "hp24", Kind.Text, Mode.Optional },
        { 12, "ts", Kind.Int64 }, { 13, "cid", Kind.Int32 },
    };

    private static readonly Schema TickIncrementList = new() {
        { 1, "tickIncrement", Kind.Message, Mode.Repeated, TickIncrement },
    };

    private static readonly Schema ExternalDepth = new() {
        { 1, "price" }, { 2, "vol" },
    };

    private static readonly Schema AllTickOrderBook = new() {
        { 1, "s" }, { 2, "q", Kind.Int64 }, { 3, "t", Kind.Int64 },
        { 4, "asks", Kind.Message, Mode.Repeated, ExternalDepth },
        { 5, "bids", Kind.Message, Mode.Repeated, ExternalDepth },
    };

    private static readonly Schema PolygonLULD = new() {
        { 1, "sym" }, { 2, "h" }, { 3, "l" }, { 4, "i", Kind.Int32, Mode.Repeated }, { 5, "t", Kind.Int64 },
        { 6, "q", Kind.Int64 }, { 7, "z", Kind.Int32 },
    };

    private static readonly Schema PolygonQuotes = new() {
        { 1, "sym" }, { 2, "bx", Kind.Int32 }, { 3, "bp" }, { 4, "bs", Kind.Int32 }, { 5, "ax", Kind.Int32 },
        { 6, "ap" }, { 7, "as", Kind.Int32 }, { 8, "c", Kind.Int32 }, { 9, "i", Kind.Int32, Mode.Repeated },
        { 10, "t", Kind.Int64 }, { 11, "q", Kind.Int64 }, { 12, "z", Kind.Int32 },
    };

    private static readonly Schema ContractWrapper = new() {
        { 1, "symbol" }, { 2, "channel" }, { 3, "ts", Kind.Int64 },
        { 1001, "orderChange", Kind.Message, Mode.OneOf, OrderChange },
        { 1002, "assetChange", Kind.Message, Mode.OneOf, AssetChange },
        { 1003, "bonusNotify", Kind.Message, Mode.OneOf, BonusNotify },
        { 1004, "leverageMode", Kind.Message, Mode.OneOf, LeverageMode },
        { 1005, "notifyGeneric", Kind.Message, Mode.OneOf, NotifyGeneric },
        { 1006, "liquidateRiskChange", Kind.Message, Mode.OneOf, LiquidateRiskChange },
        { 1007, "marketOrderDeal", Kind.Message, Mode.OneOf, MarketOrderDeal },
        { 1008, "orderDealDetail", Kind.Message, Mode.OneOf, OrderDealDetail },
        { 1009, "contractPlanOrder", Kind.Message, Mode.OneOf, ContractPlanOrder },
        { 1010, "positionModeResult", Kind.Message, Mode.OneOf, PositionModeResult },
        { 1011, "positionChange", Kind.Message, Mode.OneOf, PositionChange },
        { 1012, "positionReverseChange", Kind.Message, Mode.OneOf, PositionReverseChange },
        { 1013, "userPreference", Kind.Message, Mode.OneOf, UserPreference },
        { 1014, "contractStopOrder", Kind.Message, Mode.OneOf, ContractStopOrder },
        { 1015, "contractUserRiskLimit", Kind.Message, Mode.OneOf, ContractUserRiskLimit },
        { 1016, "contractStopPlanOrder", Kind.Message, Mode.OneOf, ContractStopPlanOrder },
        { 1017, "contractTrackOrder", Kind.Message, Mode.OneOf, ContractTrackOrder },
        { 1018, "orderChase", Kind.Message, Mode.OneOf, OrderChase },
        { 1019, "eventContractPositionChange", Kind.Message, Mode.OneOf, EventContractPositionChange },
        { 1020, "gridAssetTransferResult", Kind.Message, Mode.OneOf, GridAssetTransferResult },
        { 1021, "gridContractRobot", Kind.Message, Mode.OneOf, GridContractRobot },
        { 1022, "ucenterFaceAuthNotify", Kind.Message, Mode.OneOf, UcenterFaceAuthNotify },
        { 1023, "openMultiAssetsResult", Kind.Message, Mode.OneOf, OpenMultiAssetsResult },
        { 1024, "contractBlackWhite", Kind.Message, Mode.OneOf, ContractBlackWhite },
        { 1025, "userTradeDeposit", Kind.Message, Mode.OneOf, UserTradeDeposit },
        { 1026, "mdayPush", Kind.Message, Mode.OneOf, MdayPush },
        { 1027, "chaseLimitOrderNotify", Kind.Message, Mode.OneOf, ChaseLimitOrderNotify },
        { 1028, "spotEarnAssetAddMargin", Kind.Message, Mode.OneOf, SpotEarnAssetAddMargin },
        { 1029, "spotEarnAssetCreateOrder", Kind.Message, Mode.OneOf, SpotEarnAssetCreateOrder },
        { 1030, "coupon", Kind.Message, Mode.OneOf, Coupon },
        { 1031, "eighthAnniversaryPush", Kind.Message, Mode.OneOf, EighthAnniversaryPush },
        { 2001, "indexPrice", Kind.Message, Mode.OneOf, IndexPrice },
        { 2002, "commonConfig", Kind.Message, Mode.OneOf, CommonConfig },
        { 2003, "contractExtra", Kind.Message, Mode.OneOf, ContractExtra },
        { 2004, "contract", Kind.Message, Mode.OneOf, Contract }, { 2005, "deal", Kind.Message, Mode.OneOf, Deal },
        { 2006, "deals", Kind.Message, Mode.OneOf, Deals },
        { 2007, "eventContract", Kind.Message, Mode.OneOf, EventContract },
        { 2008, "gridContract", Kind.Message, Mode.OneOf, GridContract },
        { 2009, "gridContractInvestMultiplier", Kind.Message, Mode.OneOf, GridContractInvestMultiplier },
        { 2010, "usStocksContractTradeTimeChange", Kind.Message, Mode.OneOf, UsStocksContractTradeTimeChange },
        { 2100, "marketOrderSetting", Kind.Message, Mode.OneOf, MarketOrderSetting },
        { 2101, "wsKline", Kind.Message, Mode.OneOf, WsKLine },
        { 2102, "fundingRate", Kind.Message, Mode.OneOf, FundingRate },
        { 2013, "fairPrice", Kind.Message, Mode.OneOf, FairPrice },
        { 2014, "depthStepInfo", Kind.Message, Mode.OneOf, DepthStepInfo },
        { 2015, "depthInfo", Kind.Message, Mode.OneOf, DepthInfo },
        { 2016, "depthMerge", Kind.Message, Mode.OneOf, DepthMerge },
        { 2017, "tickerDetail", Kind.Message, Mode.OneOf, TickerDetail },
        { 2018, "tickerList", Kind.Message, Mode.OneOf, TickerList },
        { 2019, "tickList", Kind.Message, Mode.OneOf, TickList },
        { 2020, "tickIncrementList", Kind.Message, Mode.OneOf, TickIncrementList },
        { 2021, "allTickOrderBook", Kind.Message, Mode.OneOf, AllTickOrderBook },
        { 2022, "polygonLULD", Kind.Message, Mode.OneOf, PolygonLULD },
        { 2023, "polygonQuotes", Kind.Message, Mode.OneOf, PolygonQuotes },
    };
}
