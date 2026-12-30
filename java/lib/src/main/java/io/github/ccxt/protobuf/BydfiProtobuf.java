package io.github.ccxt.protobuf;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** WebSocket messages from ts/src/protobuf/bydfi/. */
public final class BydfiProtobuf {
    private BydfiProtobuf() {}

    public static Map<String, Object> decode(byte[] frame) {
        return readPushDataV3ApiWrapper(ByteBuffer.wrap(frame));
    }

    private static long readVarint(ByteBuffer input) {
        long value = 0;
        int shift = 0;
        int b;
        do {
            b = input.get() & 0xff;
            value |= (long) (b & 0x7f) << shift;
            shift += 7;
        } while ((b & 0x80) != 0);
        return value;
    }

    private static ByteBuffer readBytes(ByteBuffer input) {
        int length = Math.toIntExact(readVarint(input));
        ByteBuffer bytes = input.slice(input.position(), length);
        input.position(input.position() + length);
        return bytes;
    }

    private static String readString(ByteBuffer input) {
        return StandardCharsets.UTF_8.decode(readBytes(input)).toString();
    }

    private static void skipField(ByteBuffer input, int tag) {
        switch (tag & 7) {
            case 0 -> readVarint(input);
            case 1 -> input.position(input.position() + 8);
            case 2 -> readBytes(input);
            case 5 -> input.position(input.position() + 4);
            default -> input.position(input.limit());
        }
    }

    private static Map<String, Object> readPrivateAccountV3Api(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("vcoinName", readString(input));
                case 18 -> result.put("coinId", readString(input));
                case 26 -> result.put("balanceAmount", readString(input));
                case 34 -> result.put("balanceAmountChange", readString(input));
                case 42 -> result.put("frozenAmount", readString(input));
                case 50 -> result.put("frozenAmountChange", readString(input));
                case 58 -> result.put("type", readString(input));
                case 64 -> result.put("time", Long.toString(readVarint(input)));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readPrivateDealsV3Api(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("price", readString(input));
                case 18 -> result.put("quantity", readString(input));
                case 26 -> result.put("amount", readString(input));
                case 32 -> result.put("tradeType", (int) readVarint(input));
                case 40 -> result.put("isMaker", readVarint(input) != 0);
                case 48 -> result.put("isSelfTrade", readVarint(input) != 0);
                case 58 -> result.put("tradeId", readString(input));
                case 66 -> result.put("clientOrderId", readString(input));
                case 74 -> result.put("orderId", readString(input));
                case 82 -> result.put("feeAmount", readString(input));
                case 90 -> result.put("feeCurrency", readString(input));
                case 96 -> result.put("time", Long.toString(readVarint(input)));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readPrivateOrdersV3Api(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("id", readString(input));
                case 18 -> result.put("clientId", readString(input));
                case 26 -> result.put("price", readString(input));
                case 34 -> result.put("quantity", readString(input));
                case 42 -> result.put("amount", readString(input));
                case 50 -> result.put("avgPrice", readString(input));
                case 56 -> result.put("orderType", (int) readVarint(input));
                case 64 -> result.put("tradeType", (int) readVarint(input));
                case 72 -> result.put("isMaker", readVarint(input) != 0);
                case 82 -> result.put("remainAmount", readString(input));
                case 90 -> result.put("remainQuantity", readString(input));
                case 98 -> result.put("lastDealQuantity", readString(input));
                case 106 -> result.put("cumulativeQuantity", readString(input));
                case 114 -> result.put("cumulativeAmount", readString(input));
                case 120 -> result.put("status", (int) readVarint(input));
                case 128 -> result.put("createTime", Long.toString(readVarint(input)));
                case 138 -> result.put("market", readString(input));
                case 144 -> result.put("triggerType", (int) readVarint(input));
                case 154 -> result.put("triggerPrice", readString(input));
                case 160 -> result.put("state", (int) readVarint(input));
                case 170 -> result.put("ocoId", readString(input));
                case 178 -> result.put("routeFactor", readString(input));
                case 186 -> result.put("symbolId", readString(input));
                case 194 -> result.put("marketId", readString(input));
                case 202 -> result.put("marketCurrencyId", readString(input));
                case 210 -> result.put("currencyId", readString(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readPublicAggreBookTickerV3Api(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("bidPrice", readString(input));
                case 18 -> result.put("bidQuantity", readString(input));
                case 26 -> result.put("askPrice", readString(input));
                case 34 -> result.put("askQuantity", readString(input));
                case 42 -> result.put("version", readString(input));
                case 48 -> result.put("lastOrderCreateTime", Long.toString(readVarint(input)));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readPublicAggreDealsV3Api(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        List<Map<String, Object>> deals = new ArrayList<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> deals.add(readPublicAggreDealsV3ApiItem(readBytes(input)));
                case 18 -> result.put("eventType", readString(input));
                default -> skipField(input, tag);
            }
        }
        if (!deals.isEmpty()) result.put("deals", deals);
        return result;
    }

    private static Map<String, Object> readPublicAggreDealsV3ApiItem(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("price", readString(input));
                case 18 -> result.put("quantity", readString(input));
                case 24 -> result.put("tradeType", (int) readVarint(input));
                case 32 -> result.put("time", Long.toString(readVarint(input)));
                case 42 -> result.put("tradeId", readString(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readPublicAggreDepthsV3Api(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        List<Map<String, Object>> asks = new ArrayList<>();
        List<Map<String, Object>> bids = new ArrayList<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> asks.add(readPublicAggreDepthV3ApiItem(readBytes(input)));
                case 18 -> bids.add(readPublicAggreDepthV3ApiItem(readBytes(input)));
                case 26 -> result.put("eventType", readString(input));
                case 34 -> result.put("fromVersion", readString(input));
                case 42 -> result.put("toVersion", readString(input));
                case 48 -> result.put("lastOrderCreateTime", Long.toString(readVarint(input)));
                default -> skipField(input, tag);
            }
        }
        if (!asks.isEmpty()) result.put("asks", asks);
        if (!bids.isEmpty()) result.put("bids", bids);
        return result;
    }

    private static Map<String, Object> readPublicAggreDepthV3ApiItem(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("price", readString(input));
                case 18 -> result.put("quantity", readString(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readPublicBookTickerBatchV3Api(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        List<Map<String, Object>> items = new ArrayList<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> items.add(readPublicBookTickerV3Api(readBytes(input)));
                case 18 -> result.put("version", readString(input));
                case 24 -> result.put("lastOrderCreateTime", Long.toString(readVarint(input)));
                default -> skipField(input, tag);
            }
        }
        if (!items.isEmpty()) result.put("items", items);
        return result;
    }

    private static Map<String, Object> readPublicBookTickerV3Api(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("bidPrice", readString(input));
                case 18 -> result.put("bidQuantity", readString(input));
                case 26 -> result.put("askPrice", readString(input));
                case 34 -> result.put("askQuantity", readString(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readPublicDealsV3Api(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        List<Map<String, Object>> deals = new ArrayList<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> deals.add(readPublicDealsV3ApiItem(readBytes(input)));
                case 18 -> result.put("eventType", readString(input));
                default -> skipField(input, tag);
            }
        }
        if (!deals.isEmpty()) result.put("deals", deals);
        return result;
    }

    private static Map<String, Object> readPublicDealsV3ApiItem(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("price", readString(input));
                case 18 -> result.put("quantity", readString(input));
                case 24 -> result.put("tradeType", (int) readVarint(input));
                case 32 -> result.put("time", Long.toString(readVarint(input)));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readPublicIncreaseDepthsBatchV3Api(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        List<Map<String, Object>> items = new ArrayList<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> items.add(readPublicIncreaseDepthsV3Api(readBytes(input)));
                case 18 -> result.put("eventType", readString(input));
                default -> skipField(input, tag);
            }
        }
        if (!items.isEmpty()) result.put("items", items);
        return result;
    }

    private static Map<String, Object> readPublicIncreaseDepthsV3Api(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        List<Map<String, Object>> asks = new ArrayList<>();
        List<Map<String, Object>> bids = new ArrayList<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> asks.add(readPublicIncreaseDepthV3ApiItem(readBytes(input)));
                case 18 -> bids.add(readPublicIncreaseDepthV3ApiItem(readBytes(input)));
                case 26 -> result.put("eventType", readString(input));
                case 34 -> result.put("version", readString(input));
                default -> skipField(input, tag);
            }
        }
        if (!asks.isEmpty()) result.put("asks", asks);
        if (!bids.isEmpty()) result.put("bids", bids);
        return result;
    }

    private static Map<String, Object> readPublicIncreaseDepthV3ApiItem(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("price", readString(input));
                case 18 -> result.put("quantity", readString(input));
                case 24 -> result.put("time", Long.toString(readVarint(input)));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readPublicLimitDepthsV3Api(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        List<Map<String, Object>> asks = new ArrayList<>();
        List<Map<String, Object>> bids = new ArrayList<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> asks.add(readPublicLimitDepthV3ApiItem(readBytes(input)));
                case 18 -> bids.add(readPublicLimitDepthV3ApiItem(readBytes(input)));
                case 26 -> result.put("eventType", readString(input));
                case 34 -> result.put("version", readString(input));
                case 40 -> result.put("lastOrderCreateTime", Long.toString(readVarint(input)));
                default -> skipField(input, tag);
            }
        }
        if (!asks.isEmpty()) result.put("asks", asks);
        if (!bids.isEmpty()) result.put("bids", bids);
        return result;
    }

    private static Map<String, Object> readPublicLimitDepthV3ApiItem(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("price", readString(input));
                case 18 -> result.put("quantity", readString(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readPublicMiniTickerV3Api(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("symbol", readString(input));
                case 18 -> result.put("price", readString(input));
                case 26 -> result.put("rate", readString(input));
                case 34 -> result.put("zonedRate", readString(input));
                case 42 -> result.put("high", readString(input));
                case 50 -> result.put("low", readString(input));
                case 58 -> result.put("volume", readString(input));
                case 66 -> result.put("quantity", readString(input));
                case 74 -> result.put("lastCloseRate", readString(input));
                case 82 -> result.put("lastCloseZonedRate", readString(input));
                case 90 -> result.put("lastCloseHigh", readString(input));
                case 98 -> result.put("lastCloseLow", readString(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readPublicMiniTickersV3Api(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        List<Map<String, Object>> items = new ArrayList<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> items.add(readPublicMiniTickerV3Api(readBytes(input)));
                default -> skipField(input, tag);
            }
        }
        if (!items.isEmpty()) result.put("items", items);
        return result;
    }

    private static Map<String, Object> readPublicSpotKlineV3Api(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("interval", readString(input));
                case 16 -> result.put("windowStart", Long.toString(readVarint(input)));
                case 26 -> result.put("openingPrice", readString(input));
                case 34 -> result.put("closingPrice", readString(input));
                case 42 -> result.put("highestPrice", readString(input));
                case 50 -> result.put("lowestPrice", readString(input));
                case 58 -> result.put("volume", readString(input));
                case 66 -> result.put("amount", readString(input));
                case 72 -> result.put("windowEnd", Long.toString(readVarint(input)));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readPushDataV3ApiWrapper(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        String body = null;
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("channel", readString(input));
                case 2410 -> body = putBody(result, body, "publicDeals", readPublicDealsV3Api(readBytes(input)));
                case 2418 -> body = putBody(result, body, "publicIncreaseDepths", readPublicIncreaseDepthsV3Api(readBytes(input)));
                case 2426 -> body = putBody(result, body, "publicLimitDepths", readPublicLimitDepthsV3Api(readBytes(input)));
                case 2434 -> body = putBody(result, body, "privateOrders", readPrivateOrdersV3Api(readBytes(input)));
                case 2442 -> body = putBody(result, body, "publicBookTicker", readPublicBookTickerV3Api(readBytes(input)));
                case 2450 -> body = putBody(result, body, "privateDeals", readPrivateDealsV3Api(readBytes(input)));
                case 2458 -> body = putBody(result, body, "privateAccount", readPrivateAccountV3Api(readBytes(input)));
                case 2466 -> body = putBody(result, body, "publicSpotKline", readPublicSpotKlineV3Api(readBytes(input)));
                case 2474 -> body = putBody(result, body, "publicMiniTicker", readPublicMiniTickerV3Api(readBytes(input)));
                case 2482 -> body = putBody(result, body, "publicMiniTickers", readPublicMiniTickersV3Api(readBytes(input)));
                case 2490 -> body = putBody(result, body, "publicBookTickerBatch", readPublicBookTickerBatchV3Api(readBytes(input)));
                case 2498 -> body = putBody(result, body, "publicIncreaseDepthsBatch", readPublicIncreaseDepthsBatchV3Api(readBytes(input)));
                case 2506 -> body = putBody(result, body, "publicAggreDepths", readPublicAggreDepthsV3Api(readBytes(input)));
                case 2514 -> body = putBody(result, body, "publicAggreDeals", readPublicAggreDealsV3Api(readBytes(input)));
                case 2522 -> body = putBody(result, body, "publicAggreBookTicker", readPublicAggreBookTickerV3Api(readBytes(input)));
                case 26 -> result.put("symbol", readString(input));
                case 34 -> result.put("symbolId", readString(input));
                case 40 -> result.put("createTime", Long.toString(readVarint(input)));
                case 48 -> result.put("sendTime", Long.toString(readVarint(input)));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static String putBody(Map<String, Object> result, String previous, String name, Map<String, Object> value) {
        if (previous != null) result.remove(previous);
        result.put(name, value);
        return name;
    }

    /** Decode a futures ContractWrapper without a separate Protobuf runtime. */
    public static Map<String, Object> decodeContract(byte[] frame) {
        return readContractWrapper(ByteBuffer.wrap(frame));
    }

    private static Object readInterval(int value) {
        return switch (value) {
            case 0 -> "UNKNOWN";
            case 1 -> "Second1";
            case 2 -> "Min1";
            case 3 -> "Min5";
            case 4 -> "Min15";
            case 5 -> "Min30";
            case 6 -> "Min60";
            case 7 -> "Hour4";
            case 8 -> "Hour8";
            case 9 -> "Day1";
            case 10 -> "Week1";
            case 11 -> "Month1";
            default -> value;
        };
    }

    private static Object readOrderSide(int value) {
        return switch (value) {
            case 0 -> "ORDER_SIDE_UNKNOWN";
            case 1 -> "BID_OPEN_LONG";
            case 2 -> "BID_CLOSE_SHORT";
            case 3 -> "ASK_OPEN_SHORT";
            case 4 -> "ASK_CLOSE_LONG";
            default -> value;
        };
    }

    private static Object readPositionMode(int value) {
        return switch (value) {
            case 0 -> "POSITION_MODE_UNKNOWN";
            case 1 -> "HEDGE_MODE";
            case 2 -> "ONE_WAY_MODE";
            default -> value;
        };
    }

    private static Object readRiskLimitType(int value) {
        return switch (value) {
            case 0 -> "RISKLIMIT_TYPE_UNKNOWN";
            case 1 -> "BY_VOLUME";
            case 2 -> "BY_VALUE";
            default -> value;
        };
    }

    private static Object readRiskLimitMode(int value) {
        return switch (value) {
            case 0 -> "RISK_LIMIT_MODE_UNKNOWN";
            case 1 -> "INCREASE";
            case 2 -> "CUSTOM";
            default -> value;
        };
    }

    private static Map<String, Object> readAllTickOrderBook(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        List<Object> asks = new ArrayList<>();
        List<Object> bids = new ArrayList<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("s", readString(input));
                case 16 -> result.put("q", Long.toString(readVarint(input)));
                case 24 -> result.put("t", Long.toString(readVarint(input)));
                case 34 -> asks.add(readExternalDepth(readBytes(input)));
                case 42 -> bids.add(readExternalDepth(readBytes(input)));
                default -> skipField(input, tag);
            }
        }
        if (!asks.isEmpty()) result.put("asks", asks);
        if (!bids.isEmpty()) result.put("bids", bids);
        return result;
    }

    private static Map<String, Object> readAssetChange(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("currency", readString(input));
                case 18 -> result.put("availableBalance", readString(input));
                case 26 -> result.put("frozenBalance", readString(input));
                case 34 -> result.put("positionMargin", readString(input));
                case 42 -> result.put("bonus", readString(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readBonusNotify(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("c", readString(input));
                case 18 -> result.put("b", readString(input));
                case 24 -> result.put("be", Long.toString(readVarint(input)));
                case 32 -> result.put("g", readVarint(input) != 0);
                case 40 -> result.put("ret", Long.toString(readVarint(input)));
                case 50 -> result.put("rea", readString(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readChaseLimitOrderNotify(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("symbol", readString(input));
                case 16 -> result.put("side", (int) readVarint(input));
                case 24 -> result.put("notifyType", (int) readVarint(input));
                case 32 -> result.put("errorCode", (int) readVarint(input));
                case 40 -> result.put("orderId", Long.toString(readVarint(input)));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readCommonConfig(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        Map<String, Object> config = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> {
                    ByteBuffer entry = readBytes(input);
                    String key = "";
                    Object value = "";
                    while (entry.hasRemaining()) {
                        int entryTag = (int) readVarint(entry);
                        switch (entryTag) {
                            case 10 -> key = readString(entry);
                            case 18 -> value = readString(entry);
                            default -> skipField(entry, entryTag);
                        }
                    }
                    config.put(key, value);
                }
                default -> skipField(input, tag);
            }
        }
        if (!config.isEmpty()) result.put("config", config);
        return result;
    }

    private static Map<String, Object> readContract(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        List<Object> indexOrigin = new ArrayList<>();
        List<Object> conceptPlate = new ArrayList<>();
        List<Object> maxNumOrders = new ArrayList<>();
        List<Object> depthStepList = new ArrayList<>();
        List<Object> conceptPlateId = new ArrayList<>();
        List<Object> riskLimitCustom = new ArrayList<>();
        List<Object> leverageFeeRates = new ArrayList<>();
        List<Object> tieredFeeRates = new ArrayList<>();
        List<Object> tieredContractIds = new ArrayList<>();
        List<Object> tagIdList = new ArrayList<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("symbol", readString(input));
                case 18 -> result.put("displayName", readString(input));
                case 26 -> result.put("displayNameEn", readString(input));
                case 32 -> result.put("positionOpenType", (int) readVarint(input));
                case 42 -> result.put("baseCoin", readString(input));
                case 50 -> result.put("quoteCoin", readString(input));
                case 58 -> result.put("baseCoinName", readString(input));
                case 66 -> result.put("quoteCoinName", readString(input));
                case 72 -> result.put("futureType", (int) readVarint(input));
                case 82 -> result.put("settleCoin", readString(input));
                case 90 -> result.put("contractSize", readString(input));
                case 96 -> result.put("minLeverage", (int) readVarint(input));
                case 104 -> result.put("maxLeverage", (int) readVarint(input));
                case 112 -> result.put("priceScale", (int) readVarint(input));
                case 120 -> result.put("volScale", (int) readVarint(input));
                case 128 -> result.put("amountScale", (int) readVarint(input));
                case 138 -> result.put("priceUnit", readString(input));
                case 146 -> result.put("volUnit", readString(input));
                case 154 -> result.put("minVol", readString(input));
                case 162 -> result.put("maxVol", readString(input));
                case 170 -> result.put("limitMaxVol", readString(input));
                case 178 -> result.put("bidLimitPriceRate", readString(input));
                case 186 -> result.put("askLimitPriceRate", readString(input));
                case 194 -> result.put("takerFeeRate", readString(input));
                case 202 -> result.put("makerFeeRate", readString(input));
                case 210 -> result.put("maintenanceMarginRate", readString(input));
                case 218 -> result.put("initialMarginRate", readString(input));
                case 226 -> result.put("riskBaseVol", readString(input));
                case 234 -> result.put("riskIncrVol", readString(input));
                case 242 -> result.put("riskIncrMmr", readString(input));
                case 250 -> result.put("riskIncrImr", readString(input));
                case 256 -> result.put("riskLevelLimit", (int) readVarint(input));
                case 266 -> result.put("priceCoefficientVariation", readString(input));
                case 274 -> indexOrigin.add(readString(input));
                case 280 -> result.put("state", (int) readVarint(input));
                case 288 -> result.put("isNew", readVarint(input) != 0);
                case 296 -> result.put("isHot", readVarint(input) != 0);
                case 304 -> result.put("isHidden", readVarint(input) != 0);
                case 314 -> conceptPlate.add(readString(input));
                case 320 -> result.put("riskLimitType", readRiskLimitType((int) readVarint(input)));
                case 330 -> result.put("triggerProtect", readString(input));
                case 338 -> {
                    ByteBuffer packed = readBytes(input);
                    while (packed.hasRemaining()) maxNumOrders.add((int) readVarint(packed));
                }
                case 336 -> maxNumOrders.add((int) readVarint(input));
                case 346 -> depthStepList.add(readString(input));
                case 352 -> result.put("riskLongShortSwitch", (int) readVarint(input));
                case 362 -> result.put("riskBaseVolLong", readString(input));
                case 370 -> result.put("riskIncrVolLong", readString(input));
                case 378 -> result.put("riskBaseVolShort", readString(input));
                case 386 -> result.put("riskIncrVolShort", readString(input));
                case 392 -> result.put("openingTime", Long.toString(readVarint(input)));
                case 400 -> result.put("openingCountdownOption", (int) readVarint(input));
                case 410 -> {
                    ByteBuffer packed = readBytes(input);
                    while (packed.hasRemaining()) conceptPlateId.add((int) readVarint(packed));
                }
                case 408 -> conceptPlateId.add((int) readVarint(input));
                case 416 -> result.put("riskLimitMode", readRiskLimitMode((int) readVarint(input)));
                case 426 -> riskLimitCustom.add(readRiskLimit(readBytes(input)));
                case 434 -> result.put("liquidationFeeRate", readString(input));
                case 440 -> result.put("feeRateMode", (int) readVarint(input));
                case 450 -> leverageFeeRates.add(readContractFeeRate(readBytes(input)));
                case 458 -> tieredFeeRates.add(readContractFeeRate(readBytes(input)));
                case 466 -> result.put("tieredDealAmount", readString(input));
                case 472 -> result.put("tieredEffectiveDay", (int) readVarint(input));
                case 480 -> result.put("tieredExcludeZeroFee", readVarint(input) != 0);
                case 488 -> result.put("tieredAppointContract", readVarint(input) != 0);
                case 496 -> result.put("tieredExcludeContractId", readVarint(input) != 0);
                case 506 -> {
                    ByteBuffer packed = readBytes(input);
                    while (packed.hasRemaining()) tieredContractIds.add((int) readVarint(packed));
                }
                case 504 -> tieredContractIds.add((int) readVarint(input));
                case 514 -> {
                    ByteBuffer packed = readBytes(input);
                    while (packed.hasRemaining()) tagIdList.add(Long.toString(readVarint(packed)));
                }
                case 512 -> tagIdList.add(Long.toString(readVarint(input)));
                default -> skipField(input, tag);
            }
        }
        if (!indexOrigin.isEmpty()) result.put("indexOrigin", indexOrigin);
        if (!conceptPlate.isEmpty()) result.put("conceptPlate", conceptPlate);
        if (!maxNumOrders.isEmpty()) result.put("maxNumOrders", maxNumOrders);
        if (!depthStepList.isEmpty()) result.put("depthStepList", depthStepList);
        if (!conceptPlateId.isEmpty()) result.put("conceptPlateId", conceptPlateId);
        if (!riskLimitCustom.isEmpty()) result.put("riskLimitCustom", riskLimitCustom);
        if (!leverageFeeRates.isEmpty()) result.put("leverageFeeRates", leverageFeeRates);
        if (!tieredFeeRates.isEmpty()) result.put("tieredFeeRates", tieredFeeRates);
        if (!tieredContractIds.isEmpty()) result.put("tieredContractIds", tieredContractIds);
        if (!tagIdList.isEmpty()) result.put("tagIdList", tagIdList);
        return result;
    }

    private static Map<String, Object> readContractBlackWhite(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("configType", readString(input));
                case 18 -> result.put("listType", readString(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readContractExtra(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("symbol", readString(input));
                case 18 -> result.put("triggerProtect", readString(input));
                case 24 -> result.put("appraisal", (int) readVarint(input));
                case 32 -> result.put("showAppraisalCountdown", (int) readVarint(input));
                case 40 -> result.put("appraisalEndTime", Long.toString(readVarint(input)));
                case 48 -> result.put("automaticDelivery", (int) readVarint(input));
                case 56 -> result.put("deliveryTime", Long.toString(readVarint(input)));
                case 64 -> result.put("deliveryPriceTrend", (int) readVarint(input));
                case 72 -> result.put("type", (int) readVarint(input));
                case 80 -> result.put("stopOnlyFair", readVarint(input) != 0);
                case 88 -> result.put("preMarket", readVarint(input) != 0);
                case 96 -> result.put("typeLabel", (int) readVarint(input));
                case 106 -> result.put("riskLimitRate", readString(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readContractFeeRate(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 8 -> result.put("minLeverage", (int) readVarint(input));
                case 16 -> result.put("maxLeverage", (int) readVarint(input));
                case 26 -> result.put("takerFeeRate", readString(input));
                case 34 -> result.put("makerFeeRate", readString(input));
                case 42 -> result.put("minTieredDealAmount", readString(input));
                case 50 -> result.put("maxTieredDealAmount", readString(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readContractPlanOrder(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("id", readString(input));
                case 18 -> result.put("symbol", readString(input));
                case 24 -> result.put("leverage", (int) readVarint(input));
                case 32 -> result.put("side", (int) readVarint(input));
                case 42 -> result.put("triggerPrice", readString(input));
                case 50 -> result.put("price", readString(input));
                case 58 -> result.put("vol", readString(input));
                case 64 -> result.put("openType", (int) readVarint(input));
                case 72 -> result.put("triggerType", (int) readVarint(input));
                case 80 -> result.put("state", (int) readVarint(input));
                case 88 -> result.put("executeCycle", (int) readVarint(input));
                case 96 -> result.put("trend", (int) readVarint(input));
                case 104 -> result.put("orderType", (int) readVarint(input));
                case 114 -> result.put("orderId", readString(input));
                case 120 -> result.put("errorCode", (int) readVarint(input));
                case 128 -> result.put("marketOrderLevel", (int) readVarint(input));
                case 136 -> result.put("createTime", Long.toString(readVarint(input)));
                case 144 -> result.put("updateTime", Long.toString(readVarint(input)));
                case 152 -> result.put("positionMode", (int) readVarint(input));
                case 160 -> result.put("lossTrend", (int) readVarint(input));
                case 168 -> result.put("profitTrend", (int) readVarint(input));
                case 178 -> result.put("stopLossPrice", readString(input));
                case 186 -> result.put("takeProfitPrice", readString(input));
                case 192 -> result.put("reduceOnly", readVarint(input) != 0);
                case 200 -> result.put("ensureStopLoss", (int) readVarint(input));
                case 210 -> result.put("extraTakerFeeRate", readString(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readContractStopOrder(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("symbol", readString(input));
                case 18 -> result.put("orderId", readString(input));
                case 24 -> result.put("lossTrend", (int) readVarint(input));
                case 32 -> result.put("profitTrend", (int) readVarint(input));
                case 42 -> result.put("stopLossPrice", readString(input));
                case 50 -> result.put("takeProfitPrice", readString(input));
                case 56 -> result.put("ensureStopLoss", (int) readVarint(input));
                case 66 -> result.put("extraTakerFeeRate", readString(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readContractStopPlanOrder(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 8 -> result.put("id", Long.toString(readVarint(input)));
                case 18 -> result.put("orderId", readString(input));
                case 26 -> result.put("symbol", readString(input));
                case 34 -> result.put("positionId", readString(input));
                case 40 -> result.put("lossTrend", (int) readVarint(input));
                case 48 -> result.put("profitTrend", (int) readVarint(input));
                case 58 -> result.put("stopLossPrice", readString(input));
                case 66 -> result.put("takeProfitPrice", readString(input));
                case 72 -> result.put("state", (int) readVarint(input));
                case 80 -> result.put("triggerSide", (int) readVarint(input));
                case 88 -> result.put("positionType", (int) readVarint(input));
                case 98 -> result.put("vol", readString(input));
                case 106 -> result.put("realityVol", readString(input));
                case 114 -> result.put("placeOrderId", readString(input));
                case 120 -> result.put("errorCode", (int) readVarint(input));
                case 128 -> result.put("version", (int) readVarint(input));
                case 136 -> result.put("isFinished", (int) readVarint(input));
                case 146 -> result.put("profitLossVolType", readString(input));
                case 154 -> result.put("takeProfitVol", readString(input));
                case 162 -> result.put("stopLossVol", readString(input));
                case 168 -> result.put("createTime", Long.toString(readVarint(input)));
                case 176 -> result.put("updateTime", Long.toString(readVarint(input)));
                case 184 -> result.put("volType", (int) readVarint(input));
                case 192 -> result.put("takeProfitReverse", (int) readVarint(input));
                case 200 -> result.put("stopLossReverse", (int) readVarint(input));
                case 208 -> result.put("closeTryTimes", (int) readVarint(input));
                case 216 -> result.put("reverseTryTimes", (int) readVarint(input));
                case 224 -> result.put("reverseErrorCode", (int) readVarint(input));
                case 232 -> result.put("stopLossType", (int) readVarint(input));
                case 242 -> result.put("stopLossOrderPrice", readString(input));
                case 248 -> result.put("ensureStopLoss", (int) readVarint(input));
                case 258 -> result.put("extraTakerFeeRate", readString(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readContractTrackOrder(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("id", readString(input));
                case 18 -> result.put("symbol", readString(input));
                case 24 -> result.put("leverage", (int) readVarint(input));
                case 32 -> result.put("side", (int) readVarint(input));
                case 42 -> result.put("vol", readString(input));
                case 48 -> result.put("openType", (int) readVarint(input));
                case 56 -> result.put("trend", (int) readVarint(input));
                case 66 -> result.put("activePrice", readString(input));
                case 74 -> result.put("markPrice", readString(input));
                case 80 -> result.put("backType", (int) readVarint(input));
                case 90 -> result.put("backValue", readString(input));
                case 98 -> result.put("triggerPrice", readString(input));
                case 104 -> result.put("triggerType", (int) readVarint(input));
                case 112 -> result.put("orderId", Long.toString(readVarint(input)));
                case 120 -> result.put("errorCode", (int) readVarint(input));
                case 128 -> result.put("state", (int) readVarint(input));
                case 136 -> result.put("createTime", Long.toString(readVarint(input)));
                case 144 -> result.put("updateTime", Long.toString(readVarint(input)));
                case 152 -> result.put("positionMode", (int) readVarint(input));
                case 160 -> result.put("reduceOnly", readVarint(input) != 0);
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readContractUserRiskLimit(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 8 -> result.put("level", (int) readVarint(input));
                case 18 -> result.put("maxVol", readString(input));
                case 26 -> result.put("mmr", readString(input));
                case 34 -> result.put("imr", readString(input));
                case 40 -> result.put("maxLeverage", (int) readVarint(input));
                case 50 -> result.put("symbol", readString(input));
                case 56 -> result.put("positionType", (int) readVarint(input));
                case 64 -> result.put("riskSource", (int) readVarint(input));
                case 72 -> result.put("leverage", (int) readVarint(input));
                case 80 -> result.put("openType", (int) readVarint(input));
                case 88 -> result.put("limitBySys", readVarint(input) != 0);
                case 98 -> result.put("maxVolView", readString(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readContractWrapper(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        String body = null;
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("symbol", readString(input));
                case 18 -> result.put("channel", readString(input));
                case 24 -> result.put("ts", Long.toString(readVarint(input)));
                case 8010 -> body = putBody(result, body, "orderChange", readOrderChange(readBytes(input)));
                case 8018 -> body = putBody(result, body, "assetChange", readAssetChange(readBytes(input)));
                case 8026 -> body = putBody(result, body, "bonusNotify", readBonusNotify(readBytes(input)));
                case 8034 -> body = putBody(result, body, "leverageMode", readLeverageMode(readBytes(input)));
                case 8042 -> body = putBody(result, body, "notifyGeneric", readNotifyGeneric(readBytes(input)));
                case 8050 -> body = putBody(result, body, "liquidateRiskChange", readLiquidateRiskChange(readBytes(input)));
                case 8058 -> body = putBody(result, body, "marketOrderDeal", readMarketOrderDeal(readBytes(input)));
                case 8066 -> body = putBody(result, body, "orderDealDetail", readOrderDealDetail(readBytes(input)));
                case 8074 -> body = putBody(result, body, "contractPlanOrder", readContractPlanOrder(readBytes(input)));
                case 8082 -> body = putBody(result, body, "positionModeResult", readPositionModeResult(readBytes(input)));
                case 8090 -> body = putBody(result, body, "positionChange", readPositionChange(readBytes(input)));
                case 8098 -> body = putBody(result, body, "positionReverseChange", readPositionReverseChange(readBytes(input)));
                case 8106 -> body = putBody(result, body, "userPreference", readUserPreference(readBytes(input)));
                case 8114 -> body = putBody(result, body, "contractStopOrder", readContractStopOrder(readBytes(input)));
                case 8122 -> body = putBody(result, body, "contractUserRiskLimit", readContractUserRiskLimit(readBytes(input)));
                case 8130 -> body = putBody(result, body, "contractStopPlanOrder", readContractStopPlanOrder(readBytes(input)));
                case 8138 -> body = putBody(result, body, "contractTrackOrder", readContractTrackOrder(readBytes(input)));
                case 8146 -> body = putBody(result, body, "orderChase", readOrderChase(readBytes(input)));
                case 8154 -> body = putBody(result, body, "eventContractPositionChange", readEventContractPositionChange(readBytes(input)));
                case 8162 -> body = putBody(result, body, "gridAssetTransferResult", readGridAssetTransferResult(readBytes(input)));
                case 8170 -> body = putBody(result, body, "gridContractRobot", readGridContractRobot(readBytes(input)));
                case 8178 -> body = putBody(result, body, "ucenterFaceAuthNotify", readUcenterFaceAuthNotify(readBytes(input)));
                case 8186 -> body = putBody(result, body, "openMultiAssetsResult", readOpenMultiAssetsResult(readBytes(input)));
                case 8194 -> body = putBody(result, body, "contractBlackWhite", readContractBlackWhite(readBytes(input)));
                case 8202 -> body = putBody(result, body, "userTradeDeposit", readUserTradeDeposit(readBytes(input)));
                case 8210 -> body = putBody(result, body, "mdayPush", readMdayPush(readBytes(input)));
                case 8218 -> body = putBody(result, body, "chaseLimitOrderNotify", readChaseLimitOrderNotify(readBytes(input)));
                case 8226 -> body = putBody(result, body, "spotEarnAssetAddMargin", readSpotEarnAssetAddMargin(readBytes(input)));
                case 8234 -> body = putBody(result, body, "spotEarnAssetCreateOrder", readSpotEarnAssetCreateOrder(readBytes(input)));
                case 8242 -> body = putBody(result, body, "coupon", readCoupon(readBytes(input)));
                case 8250 -> body = putBody(result, body, "eighthAnniversaryPush", readEighthAnniversaryPush(readBytes(input)));
                case 16010 -> body = putBody(result, body, "indexPrice", readIndexPrice(readBytes(input)));
                case 16018 -> body = putBody(result, body, "commonConfig", readCommonConfig(readBytes(input)));
                case 16026 -> body = putBody(result, body, "contractExtra", readContractExtra(readBytes(input)));
                case 16034 -> body = putBody(result, body, "contract", readContract(readBytes(input)));
                case 16042 -> body = putBody(result, body, "deal", readDeal(readBytes(input)));
                case 16050 -> body = putBody(result, body, "deals", readDeals(readBytes(input)));
                case 16058 -> body = putBody(result, body, "eventContract", readEventContract(readBytes(input)));
                case 16066 -> body = putBody(result, body, "gridContract", readGridContract(readBytes(input)));
                case 16074 -> body = putBody(result, body, "gridContractInvestMultiplier", readGridContractInvestMultiplier(readBytes(input)));
                case 16082 -> body = putBody(result, body, "usStocksContractTradeTimeChange", readUsStocksContractTradeTimeChange(readBytes(input)));
                case 16802 -> body = putBody(result, body, "marketOrderSetting", readMarketOrderSetting(readBytes(input)));
                case 16810 -> body = putBody(result, body, "wsKline", readWsKLine(readBytes(input)));
                case 16818 -> body = putBody(result, body, "fundingRate", readFundingRate(readBytes(input)));
                case 16106 -> body = putBody(result, body, "fairPrice", readFairPrice(readBytes(input)));
                case 16114 -> body = putBody(result, body, "depthStepInfo", readDepthStepInfo(readBytes(input)));
                case 16122 -> body = putBody(result, body, "depthInfo", readDepthInfo(readBytes(input)));
                case 16130 -> body = putBody(result, body, "depthMerge", readDepthMerge(readBytes(input)));
                case 16138 -> body = putBody(result, body, "tickerDetail", readTickerDetail(readBytes(input)));
                case 16146 -> body = putBody(result, body, "tickerList", readTickerList(readBytes(input)));
                case 16154 -> body = putBody(result, body, "tickList", readTickList(readBytes(input)));
                case 16162 -> body = putBody(result, body, "tickIncrementList", readTickIncrementList(readBytes(input)));
                case 16170 -> body = putBody(result, body, "allTickOrderBook", readAllTickOrderBook(readBytes(input)));
                case 16178 -> body = putBody(result, body, "polygonLULD", readPolygonLULD(readBytes(input)));
                case 16186 -> body = putBody(result, body, "polygonQuotes", readPolygonQuotes(readBytes(input)));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readCoupon(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("couponId", readString(input));
                case 18 -> result.put("couponInnerName", readString(input));
                case 26 -> result.put("bizType", readString(input));
                case 34 -> result.put("couponType", readString(input));
                case 42 -> result.put("state", readString(input));
                case 50 -> result.put("awardType", readString(input));
                case 58 -> result.put("couponAmount", readString(input));
                case 66 -> result.put("settleAmount", readString(input));
                case 74 -> result.put("currency", readString(input));
                case 80 -> result.put("grantTime", Long.toString(readVarint(input)));
                case 88 -> result.put("beginTime", Long.toString(readVarint(input)));
                case 96 -> result.put("settleTime", Long.toString(readVarint(input)));
                case 104 -> result.put("expireTime", Long.toString(readVarint(input)));
                case 112 -> result.put("kycLevel", (int) readVarint(input));
                case 122 -> result.put("orderId", readString(input));
                case 130 -> result.put("positionId", readString(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readCycleConfig(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 8 -> result.put("val", (int) readVarint(input));
                case 18 -> result.put("upPayRate", readString(input));
                case 26 -> result.put("downPayRate", readString(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readCycleConfigList(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        List<Object> cycleConfigs = new ArrayList<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> cycleConfigs.add(readCycleConfig(readBytes(input)));
                default -> skipField(input, tag);
            }
        }
        if (!cycleConfigs.isEmpty()) result.put("cycleConfigs", cycleConfigs);
        return result;
    }

    private static Map<String, Object> readDeal(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("p", readString(input));
                case 18 -> result.put("v", readString(input));
                case 24 -> result.put("t", (int) readVarint(input));
                case 32 -> result.put("o", (int) readVarint(input));
                case 40 -> result.put("m", (int) readVarint(input));
                case 48 -> result.put("ts", Long.toString(readVarint(input)));
                case 56 -> result.put("i", Long.toString(readVarint(input)));
                case 64 -> result.put("cts", Long.toString(readVarint(input)));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readDeals(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        List<Object> deals = new ArrayList<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> deals.add(readDeal(readBytes(input)));
                default -> skipField(input, tag);
            }
        }
        if (!deals.isEmpty()) result.put("deals", deals);
        return result;
    }

    private static Map<String, Object> readDepthInfo(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        List<Object> asks = new ArrayList<>();
        List<Object> bids = new ArrayList<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> asks.add(readDepthItem(readBytes(input)));
                case 18 -> bids.add(readDepthItem(readBytes(input)));
                case 24 -> result.put("version", Long.toString(readVarint(input)));
                case 32 -> result.put("cts", Long.toString(readVarint(input)));
                default -> skipField(input, tag);
            }
        }
        if (!asks.isEmpty()) result.put("asks", asks);
        if (!bids.isEmpty()) result.put("bids", bids);
        return result;
    }

    private static Map<String, Object> readDepthItem(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("price", readString(input));
                case 18 -> result.put("vol", readString(input));
                case 24 -> result.put("count", (int) readVarint(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readDepthMerge(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        List<Object> asks = new ArrayList<>();
        List<Object> bids = new ArrayList<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> asks.add(readDepthItem(readBytes(input)));
                case 18 -> bids.add(readDepthItem(readBytes(input)));
                case 24 -> result.put("beginVersion", Long.toString(readVarint(input)));
                case 32 -> result.put("endVersion", Long.toString(readVarint(input)));
                case 40 -> result.put("timestamp", Long.toString(readVarint(input)));
                case 48 -> result.put("cts", Long.toString(readVarint(input)));
                default -> skipField(input, tag);
            }
        }
        if (!asks.isEmpty()) result.put("asks", asks);
        if (!bids.isEmpty()) result.put("bids", bids);
        return result;
    }

    private static Map<String, Object> readDepthStepInfo(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        List<Object> asks = new ArrayList<>();
        List<Object> bids = new ArrayList<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> asks.add(readDepthItem(readBytes(input)));
                case 18 -> bids.add(readDepthItem(readBytes(input)));
                case 24 -> result.put("version", Long.toString(readVarint(input)));
                case 50 -> result.put("bidMarketLevelPrice", readString(input));
                case 58 -> result.put("askMarketLevelPrice", readString(input));
                case 64 -> result.put("ct", Long.toString(readVarint(input)));
                default -> skipField(input, tag);
            }
        }
        if (!asks.isEmpty()) result.put("asks", asks);
        if (!bids.isEmpty()) result.put("bids", bids);
        return result;
    }

    private static Map<String, Object> readEighthAnniversaryPush(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        List<Object> taskList = new ArrayList<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 8 -> result.put("contractUid", Long.toString(readVarint(input)));
                case 18 -> taskList.add(readEighthAnniversaryTask(readBytes(input)));
                default -> skipField(input, tag);
            }
        }
        if (!taskList.isEmpty()) result.put("taskList", taskList);
        return result;
    }

    private static Map<String, Object> readEighthAnniversaryTask(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        List<Object> profits = new ArrayList<>();
        List<Object> rules = new ArrayList<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 8 -> result.put("taskId", Long.toString(readVarint(input)));
                case 16 -> result.put("parTaskId", Long.toString(readVarint(input)));
                case 26 -> result.put("name", readString(input));
                case 32 -> result.put("taskState", (int) readVarint(input));
                case 42 -> profits.add(readEighthAnniversaryProfit(readBytes(input)));
                case 50 -> rules.add(readEighthAnniversaryRule(readBytes(input)));
                case 56 -> result.put("startTime", Long.toString(readVarint(input)));
                case 64 -> result.put("endTime", Long.toString(readVarint(input)));
                default -> skipField(input, tag);
            }
        }
        if (!profits.isEmpty()) result.put("profits", profits);
        if (!rules.isEmpty()) result.put("rules", rules);
        return result;
    }

    private static Map<String, Object> readEighthAnniversaryProfit(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("singleProfit", readEighthAnniversaryProfitConfig(readBytes(input)));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readEighthAnniversaryRule(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        List<Object> currencyNames = new ArrayList<>();
        List<Object> currencyIds = new ArrayList<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("target", readString(input));
                case 18 -> result.put("ruleCurrentProgress", readString(input));
                case 26 -> result.put("calculationMethod", readString(input));
                case 34 -> currencyNames.add(readString(input));
                case 42 -> currencyIds.add(readString(input));
                default -> skipField(input, tag);
            }
        }
        if (!currencyNames.isEmpty()) result.put("currencyNames", currencyNames);
        if (!currencyIds.isEmpty()) result.put("currencyIds", currencyIds);
        return result;
    }

    private static Map<String, Object> readEighthAnniversaryProfitConfig(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        List<Object> detail = new ArrayList<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> detail.add(readEighthAnniversaryProfitConfigDetail(readBytes(input)));
                default -> skipField(input, tag);
            }
        }
        if (!detail.isEmpty()) result.put("detail", detail);
        return result;
    }

    private static Map<String, Object> readEighthAnniversaryProfitConfigDetail(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("num", readString(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readEventContract(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        Map<String, Object> cycleConfigMap = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 8 -> result.put("contractId", (int) readVarint(input));
                case 18 -> result.put("symbol", readString(input));
                case 26 -> result.put("baseCoin", readString(input));
                case 34 -> result.put("quoteCoin", readString(input));
                case 42 -> result.put("baseCoinName", readString(input));
                case 50 -> result.put("quoteCoinName", readString(input));
                case 58 -> result.put("settleCoin", readString(input));
                case 66 -> result.put("baseCoinIconUrl", readString(input));
                case 74 -> result.put("investMinAmount", readString(input));
                case 82 -> result.put("investMaxAmount", readString(input));
                case 88 -> result.put("sort", (int) readVarint(input));
                case 98 -> {
                    ByteBuffer entry = readBytes(input);
                    String key = "";
                    Object value = new HashMap<>();
                    while (entry.hasRemaining()) {
                        int entryTag = (int) readVarint(entry);
                        switch (entryTag) {
                            case 10 -> key = readString(entry);
                            case 18 -> value = readCycleConfigList(readBytes(entry));
                            default -> skipField(entry, entryTag);
                        }
                    }
                    cycleConfigMap.put(key, value);
                }
                case 106 -> result.put("state", readString(input));
                case 112 -> result.put("amountScale", (int) readVarint(input));
                case 120 -> result.put("payRateScale", (int) readVarint(input));
                case 128 -> result.put("indexPriceScale", (int) readVarint(input));
                case 136 -> result.put("availableScale", (int) readVarint(input));
                case 144 -> result.put("type", (int) readVarint(input));
                default -> skipField(input, tag);
            }
        }
        if (!cycleConfigMap.isEmpty()) result.put("cycleConfigMap", cycleConfigMap);
        return result;
    }

    private static Map<String, Object> readEventContractPositionChange(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 8 -> result.put("positionId", Long.toString(readVarint(input)));
                case 18 -> result.put("symbol", readString(input));
                case 26 -> result.put("side", readString(input));
                case 34 -> result.put("payRate", readString(input));
                case 42 -> result.put("amount", readString(input));
                case 50 -> result.put("openPrice", readString(input));
                case 58 -> result.put("closePrice", readString(input));
                case 66 -> result.put("rewardAmount", readString(input));
                case 74 -> result.put("rewardAmountUsdt", readString(input));
                case 82 -> result.put("state", readString(input));
                case 90 -> result.put("closeResult", readString(input));
                case 96 -> result.put("createTime", Long.toString(readVarint(input)));
                case 104 -> result.put("closeTime", Long.toString(readVarint(input)));
                case 114 -> result.put("pnlAmount", readString(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readExternalDepth(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("price", readString(input));
                case 18 -> result.put("vol", readString(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readFairPrice(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("symbol", readString(input));
                case 18 -> result.put("price", readString(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readFundingRate(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("symbol", readString(input));
                case 18 -> result.put("rate", readString(input));
                case 24 -> result.put("nextSettleTime", Long.toString(readVarint(input)));
                case 32 -> result.put("fundingType", Long.toString(readVarint(input)));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readGridContractRiskInfo(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("longRiskInfo", readRiskLimit(readBytes(input)));
                case 18 -> result.put("shortRiskInfo", readRiskLimit(readBytes(input)));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readGridAssetTransferResult(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 8 -> result.put("robotId", (int) readVarint(input));
                case 16 -> result.put("status", (int) readVarint(input));
                case 24 -> result.put("type", (int) readVarint(input));
                case 34 -> result.put("amount", readString(input));
                case 42 -> result.put("currency", readString(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readGridContract(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        List<Object> leverageFeeRates = new ArrayList<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("symbol", readString(input));
                case 16 -> result.put("maxLeverage", (int) readVarint(input));
                case 24 -> result.put("gridQuantityLimit", (int) readVarint(input));
                case 34 -> result.put("priceBottomPercentage", readString(input));
                case 42 -> result.put("priceTopPercentage", readString(input));
                case 50 -> result.put("minProfitSpread", readString(input));
                case 56 -> result.put("amountScale", (int) readVarint(input));
                case 66 -> result.put("baseCoin", readString(input));
                case 74 -> result.put("baseCoinName", readString(input));
                case 82 -> result.put("baseCoinIconUrl", readString(input));
                case 90 -> result.put("quoteCoin", readString(input));
                case 98 -> result.put("quoteCoinName", readString(input));
                case 106 -> result.put("settleCoin", readString(input));
                case 112 -> result.put("state", (int) readVarint(input));
                case 120 -> result.put("isReverse", readVarint(input) != 0);
                case 130 -> result.put("contractSize", readString(input));
                case 138 -> result.put("takerFeeRate", readString(input));
                case 146 -> result.put("maintenanceMarginRate", readString(input));
                case 152 -> result.put("priceScale", (int) readVarint(input));
                case 162 -> result.put("minVol", readString(input));
                case 170 -> result.put("volUnit", readString(input));
                case 178 -> result.put("priceUnit", readString(input));
                case 186 -> result.put("riskInfo", readGridContractRiskInfo(readBytes(input)));
                case 192 -> result.put("isDelete", (int) readVarint(input));
                case 202 -> result.put("liquidationFeeRate", readString(input));
                case 208 -> result.put("feeRateMode", (int) readVarint(input));
                case 218 -> leverageFeeRates.add(readContractFeeRate(readBytes(input)));
                case 224 -> result.put("contractId", (int) readVarint(input));
                default -> skipField(input, tag);
            }
        }
        if (!leverageFeeRates.isEmpty()) result.put("leverageFeeRates", leverageFeeRates);
        return result;
    }

    private static Map<String, Object> readGridContractRobot(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 8 -> result.put("robotId", (int) readVarint(input));
                case 18 -> result.put("symbol", readString(input));
                case 24 -> result.put("side", (int) readVarint(input));
                case 34 -> result.put("priceRangeMin", readString(input));
                case 42 -> result.put("priceRangeMax", readString(input));
                case 48 -> result.put("gridQuantity", (int) readVarint(input));
                case 56 -> result.put("leverage", (int) readVarint(input));
                case 66 -> result.put("initialInvestment", readString(input));
                case 74 -> result.put("stopTopPrice", readString(input));
                case 82 -> result.put("stopBottomPrice", readString(input));
                case 88 -> result.put("state", (int) readVarint(input));
                case 96 -> result.put("startTime", Long.toString(readVarint(input)));
                case 104 -> result.put("createTime", Long.toString(readVarint(input)));
                case 112 -> result.put("stopTime", Long.toString(readVarint(input)));
                case 120 -> result.put("matchedTrades", (int) readVarint(input));
                case 130 -> result.put("totalInvestment", readString(input));
                case 138 -> result.put("totalProfit", readString(input));
                case 144 -> result.put("gridMode", (int) readVarint(input));
                case 152 -> result.put("stopCase", (int) readVarint(input));
                case 162 -> result.put("startPrice", readString(input));
                case 170 -> result.put("matchedProfit", readString(input));
                case 178 -> result.put("unmatchedPnL", readString(input));
                case 186 -> result.put("totalWithdraw", readString(input));
                case 194 -> result.put("totalFee", readString(input));
                case 202 -> result.put("totalFundingFee", readString(input));
                case 210 -> result.put("equity", readString(input));
                case 218 -> result.put("availableBalance", readString(input));
                case 226 -> result.put("cashBalance", readString(input));
                case 234 -> result.put("takeProfitAmount", readString(input));
                case 242 -> result.put("stopLossAmount", readString(input));
                case 250 -> result.put("robotTpStopType", readString(input));
                case 258 -> result.put("robotSlStopType", readString(input));
                case 264 -> result.put("insufficientBalance", readVarint(input) != 0);
                case 272 -> result.put("isAiCreate", (int) readVarint(input));
                case 280 -> result.put("activityId", Long.toString(readVarint(input)));
                case 288 -> result.put("combineStopParam", (int) readVarint(input));
                case 296 -> result.put("pauseType", (int) readVarint(input));
                case 304 -> result.put("resumeTime", Long.toString(readVarint(input)));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readGridContractInvestMultiplier(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("investMultiplier", readString(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readIndexPrice(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("symbol", readString(input));
                case 18 -> result.put("price", readString(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readLeverageMode(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 8 -> result.put("lm", (int) readVarint(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readLiquidate(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 8 -> result.put("notifyType", (int) readVarint(input));
                case 16 -> result.put("openType", (int) readVarint(input));
                case 26 -> result.put("dn", readString(input));
                case 34 -> result.put("dne", readString(input));
                case 40 -> result.put("multiAssets", readVarint(input) != 0);
                case 50 -> result.put("marginRate", readString(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readLiquidateRiskChange(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("symbol", readString(input));
                case 16 -> result.put("positionId", Long.toString(readVarint(input)));
                case 26 -> result.put("liquidatePrice", readString(input));
                case 34 -> result.put("marginRatio", readString(input));
                case 40 -> result.put("adlLevel", (int) readVarint(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readMarketOrderDeal(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 8 -> result.put("id", Long.toString(readVarint(input)));
                case 18 -> result.put("s", readString(input));
                case 24 -> result.put("uid", Long.toString(readVarint(input)));
                case 32 -> result.put("oid", Long.toString(readVarint(input)));
                case 40 -> result.put("pid", Long.toString(readVarint(input)));
                case 48 -> result.put("ouid", Long.toString(readVarint(input)));
                case 56 -> result.put("ooid", Long.toString(readVarint(input)));
                case 64 -> result.put("os", readOrderSide((int) readVarint(input)));
                case 74 -> result.put("p", readString(input));
                case 82 -> result.put("v", readString(input));
                case 90 -> result.put("fc", readString(input));
                case 98 -> result.put("f", readString(input));
                case 106 -> result.put("pf", readString(input));
                case 112 -> result.put("it", readVarint(input) != 0);
                case 120 -> result.put("m", readVarint(input) != 0);
                case 128 -> result.put("t", Long.toString(readVarint(input)));
                case 136 -> result.put("pm", readPositionMode((int) readVarint(input)));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readMarketOrderSetting(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("symbol", readString(input));
                case 16 -> result.put("level", (int) readVarint(input));
                case 24 -> result.put("maxLevel", (int) readVarint(input));
                case 34 -> result.put("priceLimitRate1", readString(input));
                case 42 -> result.put("priceLimitRate2", readString(input));
                case 48 -> result.put("threshold", Long.toString(readVarint(input)));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readMdayPush(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        List<Object> rewardList = new ArrayList<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("activityType", readString(input));
                case 18 -> result.put("activityId", readString(input));
                case 26 -> result.put("eventType", readString(input));
                case 34 -> result.put("futureTradeAmount", readString(input));
                case 40 -> result.put("nextLevelDrawCount", Long.toString(readVarint(input)));
                case 50 -> result.put("nextLevelTotalAmount", readString(input));
                case 56 -> result.put("maxDrawCount", readVarint(input) != 0);
                case 66 -> rewardList.add(readMdayReward(readBytes(input)));
                default -> skipField(input, tag);
            }
        }
        if (!rewardList.isEmpty()) result.put("rewardList", rewardList);
        return result;
    }

    private static Map<String, Object> readMdayReward(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("rewardQuantity", readString(input));
                case 18 -> result.put("rewardCurrency", readString(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readNotifyGeneric(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 8 -> result.put("type", (int) readVarint(input));
                case 18 -> result.put("param", readLiquidate(readBytes(input)));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readOpenMultiAssetsResult(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 8 -> result.put("openMultiAssets", readVarint(input) != 0);
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readOrderChange(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("orderId", readString(input));
                case 16 -> result.put("positionId", Long.toString(readVarint(input)));
                case 24 -> result.put("openType", (int) readVarint(input));
                case 32 -> result.put("side", (int) readVarint(input));
                case 42 -> result.put("price", readString(input));
                case 50 -> result.put("vol", readString(input));
                case 58 -> result.put("remainVol", readString(input));
                case 66 -> result.put("dealAvgPrice", readString(input));
                case 74 -> result.put("dealVol", readString(input));
                case 80 -> result.put("state", (int) readVarint(input));
                case 88 -> result.put("version", Long.toString(readVarint(input)));
                case 96 -> result.put("category", (int) readVarint(input));
                case 104 -> result.put("orderType", Long.toString(readVarint(input)));
                case 114 -> result.put("symbol", readString(input));
                case 122 -> result.put("orderMargin", readString(input));
                case 130 -> result.put("takerFee", readString(input));
                case 138 -> result.put("makerFee", readString(input));
                case 146 -> result.put("profit", readString(input));
                case 154 -> result.put("feeCurrency", readString(input));
                case 162 -> result.put("usedMargin", readString(input));
                case 168 -> result.put("leverage", (int) readVarint(input));
                case 176 -> result.put("errorCode", Long.toString(readVarint(input)));
                case 186 -> result.put("externalOid", readString(input));
                case 192 -> result.put("marketOrderLevel", (int) readVarint(input));
                case 200 -> result.put("positionMode", (int) readVarint(input));
                case 208 -> result.put("reduceOnly", readVarint(input) != 0);
                case 216 -> result.put("createTime", Long.toString(readVarint(input)));
                case 224 -> result.put("updateTime", Long.toString(readVarint(input)));
                case 232 -> result.put("bboTypeNum", (int) readVarint(input));
                case 242 -> result.put("makerFeeRate", readString(input));
                case 250 -> result.put("takerFeeRate", readString(input));
                case 256 -> result.put("bizSource", (int) readVarint(input));
                case 266 -> result.put("sideType", readString(input));
                case 274 -> result.put("positionType", readString(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readOrderChase(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 8 -> result.put("ec", (int) readVarint(input));
                case 18 -> result.put("s", readString(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readOrderDealDetail(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("id", readString(input));
                case 18 -> result.put("symbol", readString(input));
                case 24 -> result.put("side", (int) readVarint(input));
                case 34 -> result.put("vol", readString(input));
                case 42 -> result.put("price", readString(input));
                case 50 -> result.put("feeCurrency", readString(input));
                case 58 -> result.put("fee", readString(input));
                case 64 -> result.put("timestamp", Long.toString(readVarint(input)));
                case 74 -> result.put("profit", readString(input));
                case 80 -> result.put("taker", readVarint(input) != 0);
                case 88 -> result.put("category", (int) readVarint(input));
                case 98 -> result.put("orderId", readString(input));
                case 104 -> result.put("isSelf", readVarint(input) != 0);
                case 114 -> result.put("externalOid", readString(input));
                case 120 -> result.put("positionMode", (int) readVarint(input));
                case 128 -> result.put("reduceOnly", readVarint(input) != 0);
                case 136 -> result.put("opponentUid", Long.toString(readVarint(input)));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readPolygonLULD(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        List<Object> i = new ArrayList<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("sym", readString(input));
                case 18 -> result.put("h", readString(input));
                case 26 -> result.put("l", readString(input));
                case 34 -> {
                    ByteBuffer packed = readBytes(input);
                    while (packed.hasRemaining()) i.add((int) readVarint(packed));
                }
                case 32 -> i.add((int) readVarint(input));
                case 40 -> result.put("t", Long.toString(readVarint(input)));
                case 48 -> result.put("q", Long.toString(readVarint(input)));
                case 56 -> result.put("z", (int) readVarint(input));
                default -> skipField(input, tag);
            }
        }
        if (!i.isEmpty()) result.put("i", i);
        return result;
    }

    private static Map<String, Object> readPolygonQuotes(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        List<Object> i = new ArrayList<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("sym", readString(input));
                case 16 -> result.put("bx", (int) readVarint(input));
                case 26 -> result.put("bp", readString(input));
                case 32 -> result.put("bs", (int) readVarint(input));
                case 40 -> result.put("ax", (int) readVarint(input));
                case 50 -> result.put("ap", readString(input));
                case 56 -> result.put("as", (int) readVarint(input));
                case 64 -> result.put("c", (int) readVarint(input));
                case 74 -> {
                    ByteBuffer packed = readBytes(input);
                    while (packed.hasRemaining()) i.add((int) readVarint(packed));
                }
                case 72 -> i.add((int) readVarint(input));
                case 80 -> result.put("t", Long.toString(readVarint(input)));
                case 88 -> result.put("q", Long.toString(readVarint(input)));
                case 96 -> result.put("z", (int) readVarint(input));
                default -> skipField(input, tag);
            }
        }
        if (!i.isEmpty()) result.put("i", i);
        return result;
    }

    private static Map<String, Object> readPositionChange(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        List<Object> deductFeeList = new ArrayList<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 8 -> result.put("positionId", Long.toString(readVarint(input)));
                case 18 -> result.put("symbol", readString(input));
                case 24 -> result.put("state", (int) readVarint(input));
                case 34 -> result.put("holdVol", readString(input));
                case 42 -> result.put("frozenVol", readString(input));
                case 50 -> result.put("closeVol", readString(input));
                case 58 -> result.put("holdAvgPrice", readString(input));
                case 66 -> result.put("holdAvgPriceFullyScale", readString(input));
                case 74 -> result.put("openAvgPrice", readString(input));
                case 82 -> result.put("openAvgPriceFullyScale", readString(input));
                case 90 -> result.put("closeAvgPrice", readString(input));
                case 98 -> result.put("liquidatePrice", readString(input));
                case 106 -> result.put("oim", readString(input));
                case 114 -> result.put("im", readString(input));
                case 122 -> result.put("mm", readString(input));
                case 130 -> result.put("holdFee", readString(input));
                case 138 -> result.put("realised", readString(input));
                case 144 -> result.put("adlLevel", (int) readVarint(input));
                case 152 -> result.put("positionType", (int) readVarint(input));
                case 160 -> result.put("openType", (int) readVarint(input));
                case 168 -> result.put("leverage", (int) readVarint(input));
                case 176 -> result.put("autoAddIm", readVarint(input) != 0);
                case 186 -> result.put("pnl", readString(input));
                case 194 -> result.put("marginRatio", readString(input));
                case 200 -> result.put("createTime", Long.toString(readVarint(input)));
                case 208 -> result.put("updateTime", Long.toString(readVarint(input)));
                case 216 -> result.put("version", Long.toString(readVarint(input)));
                case 226 -> result.put("newOpenAvgPrice", readString(input));
                case 234 -> result.put("newCloseAvgPrice", readString(input));
                case 242 -> result.put("closeProfitLoss", readString(input));
                case 250 -> result.put("fee", readString(input));
                case 258 -> deductFeeList.add(readPositionDeductFee(readBytes(input)));
                case 266 -> result.put("makerFeeRate", readString(input));
                case 274 -> result.put("takerFeeRate", readString(input));
                default -> skipField(input, tag);
            }
        }
        if (!deductFeeList.isEmpty()) result.put("deductFeeList", deductFeeList);
        return result;
    }

    private static Map<String, Object> readPositionDeductFee(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("currency", readString(input));
                case 18 -> result.put("deductFee", readString(input));
                case 26 -> result.put("convertSettleFee", readString(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readPositionModeResult(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 8 -> result.put("positionMode", (int) readVarint(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readPositionReverseChange(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        Map<String, Object> extend = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 8 -> result.put("contractId", (int) readVarint(input));
                case 16 -> result.put("positionId", Long.toString(readVarint(input)));
                case 24 -> result.put("state", (int) readVarint(input));
                case 32 -> result.put("errorCode", (int) readVarint(input));
                case 42 -> {
                    ByteBuffer entry = readBytes(input);
                    String key = "";
                    Object value = "";
                    while (entry.hasRemaining()) {
                        int entryTag = (int) readVarint(entry);
                        switch (entryTag) {
                            case 10 -> key = readString(entry);
                            case 18 -> value = readString(entry);
                            default -> skipField(entry, entryTag);
                        }
                    }
                    extend.put(key, value);
                }
                default -> skipField(input, tag);
            }
        }
        if (!extend.isEmpty()) result.put("extend", extend);
        return result;
    }

    private static Map<String, Object> readRiskLimit(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 8 -> result.put("level", (int) readVarint(input));
                case 18 -> result.put("maxVol", readString(input));
                case 26 -> result.put("mmr", readString(input));
                case 34 -> result.put("imr", readString(input));
                case 40 -> result.put("maxLeverage", (int) readVarint(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readSpotEarnAssetAddMargin(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("titleCode", readString(input));
                case 18 -> result.put("textCode", readString(input));
                case 26 -> result.put("symbol", readString(input));
                case 32 -> result.put("side", (int) readVarint(input));
                case 40 -> result.put("type", (int) readVarint(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readSpotEarnAssetCreateOrder(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("titleCode", readString(input));
                case 18 -> result.put("textCode", readString(input));
                case 26 -> result.put("symbol", readString(input));
                case 32 -> result.put("side", (int) readVarint(input));
                case 40 -> result.put("type", (int) readVarint(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readTick(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("symbol", readString(input));
                case 18 -> result.put("lp", readString(input));
                case 26 -> result.put("rfr", readString(input));
                case 34 -> result.put("fp", readString(input));
                case 42 -> result.put("ip", readString(input));
                case 50 -> result.put("v24", readString(input));
                case 58 -> result.put("a24", readString(input));
                case 66 -> result.put("maxB", readString(input));
                case 74 -> result.put("minA", readString(input));
                case 82 -> result.put("lp24", readString(input));
                case 90 -> result.put("hp24", readString(input));
                case 96 -> result.put("ts", Long.toString(readVarint(input)));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readTickIncrement(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("symbol", readString(input));
                case 18 -> result.put("lp", readString(input));
                case 26 -> result.put("rfr", readString(input));
                case 34 -> result.put("fp", readString(input));
                case 42 -> result.put("ip", readString(input));
                case 50 -> result.put("v24", readString(input));
                case 58 -> result.put("a24", readString(input));
                case 66 -> result.put("maxB", readString(input));
                case 74 -> result.put("minA", readString(input));
                case 82 -> result.put("lp24", readString(input));
                case 90 -> result.put("hp24", readString(input));
                case 96 -> result.put("ts", Long.toString(readVarint(input)));
                case 104 -> result.put("cid", (int) readVarint(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readTickIncrementList(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        List<Object> tickIncrement = new ArrayList<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> tickIncrement.add(readTickIncrement(readBytes(input)));
                default -> skipField(input, tag);
            }
        }
        if (!tickIncrement.isEmpty()) result.put("tickIncrement", tickIncrement);
        return result;
    }

    private static Map<String, Object> readTickList(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        List<Object> tick = new ArrayList<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> tick.add(readTick(readBytes(input)));
                default -> skipField(input, tag);
            }
        }
        if (!tick.isEmpty()) result.put("tick", tick);
        return result;
    }

    private static Map<String, Object> readTicker(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("symbol", readString(input));
                case 18 -> result.put("lastPrice", readString(input));
                case 26 -> result.put("riseFallRate", readString(input));
                case 34 -> result.put("fairPrice", readString(input));
                case 42 -> result.put("indexPrice", readString(input));
                case 50 -> result.put("volume24", readString(input));
                case 58 -> result.put("amount24", readString(input));
                case 66 -> result.put("maxBidPrice", readString(input));
                case 74 -> result.put("minAskPrice", readString(input));
                case 82 -> result.put("lower24Price", readString(input));
                case 90 -> result.put("high24Price", readString(input));
                case 96 -> result.put("timestamp", Long.toString(readVarint(input)));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readTickerDetail(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        List<Object> riseFallRates = new ArrayList<>();
        List<Object> riseFallRatesOfTimezone = new ArrayList<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("symbol", readString(input));
                case 18 -> result.put("lastPrice", readString(input));
                case 26 -> result.put("riseFallRate", readString(input));
                case 34 -> result.put("fairPrice", readString(input));
                case 42 -> result.put("indexPrice", readString(input));
                case 50 -> result.put("volume24", readString(input));
                case 58 -> result.put("amount24", readString(input));
                case 66 -> result.put("maxBidPrice", readString(input));
                case 74 -> result.put("minAskPrice", readString(input));
                case 82 -> result.put("lower24Price", readString(input));
                case 90 -> result.put("high24Price", readString(input));
                case 96 -> result.put("timestamp", Long.toString(readVarint(input)));
                case 106 -> result.put("bid1", readString(input));
                case 114 -> result.put("ask1", readString(input));
                case 122 -> result.put("holdVol", readString(input));
                case 130 -> result.put("riseFallValue", readString(input));
                case 138 -> result.put("fundingRate", readString(input));
                case 146 -> result.put("zone", readString(input));
                case 154 -> riseFallRates.add(readString(input));
                case 162 -> riseFallRatesOfTimezone.add(readString(input));
                default -> skipField(input, tag);
            }
        }
        if (!riseFallRates.isEmpty()) result.put("riseFallRates", riseFallRates);
        if (!riseFallRatesOfTimezone.isEmpty()) result.put("riseFallRatesOfTimezone", riseFallRatesOfTimezone);
        return result;
    }

    private static Map<String, Object> readTickerList(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        List<Object> ticker = new ArrayList<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> ticker.add(readTicker(readBytes(input)));
                default -> skipField(input, tag);
            }
        }
        if (!ticker.isEmpty()) result.put("ticker", ticker);
        return result;
    }

    private static Map<String, Object> readUcenterFaceAuthNotify(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 8 -> result.put("status", (int) readVarint(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readUsStocksContractTradeTimeChange(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        List<Object> contractIds = new ArrayList<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> {
                    ByteBuffer packed = readBytes(input);
                    while (packed.hasRemaining()) contractIds.add((int) readVarint(packed));
                }
                case 8 -> contractIds.add((int) readVarint(input));
                default -> skipField(input, tag);
            }
        }
        if (!contractIds.isEmpty()) result.put("contractIds", contractIds);
        return result;
    }

    private static Map<String, Object> readUserPreference(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("key", readString(input));
                case 18 -> result.put("value", readString(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readUserTradeDeposit(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("tp", readString(input));
                case 16 -> result.put("rid", Long.toString(readVarint(input)));
                case 26 -> result.put("tamt", readString(input));
                case 34 -> result.put("damt", readString(input));
                case 42 -> result.put("st", readString(input));
                case 48 -> result.put("ts", Long.toString(readVarint(input)));
                case 56 -> result.put("pc", (int) readVarint(input));
                case 64 -> result.put("cuf", (int) readVarint(input));
                case 74 -> result.put("cfcf", readString(input));
                case 82 -> result.put("cfda", readString(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }

    private static Map<String, Object> readWsKLine(ByteBuffer input) {
        Map<String, Object> result = new HashMap<>();
        while (input.hasRemaining()) {
            int tag = (int) readVarint(input);
            switch (tag) {
                case 10 -> result.put("symbol", readString(input));
                case 16 -> result.put("interval", readInterval((int) readVarint(input)));
                case 24 -> result.put("t", Long.toString(readVarint(input)));
                case 34 -> result.put("o", readString(input));
                case 42 -> result.put("c", readString(input));
                case 50 -> result.put("h", readString(input));
                case 58 -> result.put("l", readString(input));
                case 66 -> result.put("a", readString(input));
                case 74 -> result.put("q", readString(input));
                case 82 -> result.put("ro", readString(input));
                case 90 -> result.put("rc", readString(input));
                case 98 -> result.put("rh", readString(input));
                case 106 -> result.put("rl", readString(input));
                default -> skipField(input, tag);
            }
        }
        return result;
    }
}
