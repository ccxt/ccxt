package io.github.ccxt.base.exchanges;

import io.github.ccxt.Exchange;
import io.github.ccxt.errors.BadResponse;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public class MexcExchange extends Exchange {

    public MexcExchange() {
        super();
    }

    public MexcExchange(Object options) {
        super(options);
    }

    /** Decode a MEXC PushDataV3ApiWrapper from raw bytes or a one-byte-per-character binary string. */
    public Map<String, Object> decodeProtoMsg(Object data) {
        if (data instanceof String text) {
            data = text.getBytes(StandardCharsets.ISO_8859_1);
        }
        if (!(data instanceof byte[] bytes)) {
            throw new IllegalArgumentException("decodeProtoMsg expects a byte[] or binary string");
        }
        return new MexcProtoReader(bytes).read(MexcProtoReader.WRAPPER, bytes.length);
    }

    private static final class MexcProtoReader {
        private enum Kind { STRING, INT32, INT64, BOOL, MESSAGE, REPEATED }
        private record Field(String name, Kind kind, Field[] children) {}
        private static Field text(String name) { return new Field(name, Kind.STRING, null); }
        private static Field int32(String name) { return new Field(name, Kind.INT32, null); }
        private static Field int64(String name) { return new Field(name, Kind.INT64, null); }
        private static Field bool(String name) { return new Field(name, Kind.BOOL, null); }
        private static Field message(String name, Field[] children) { return new Field(name, Kind.MESSAGE, children); }
        private static Field repeated(String name, Field[] children) { return new Field(name, Kind.REPEATED, children); }

        // Index by protobuf field number. All nested schemas use consecutive tags starting at 1.
        private static Field[] fields(Field... values) {
            Field[] result = new Field[values.length + 1];
            System.arraycopy(values, 0, result, 1, values.length);
            return result;
        }

        private static final Field[] WRAPPER = new Field[316];
        static {
            Field[] level = fields(text("price"), text("quantity"));
            Field[] depths = fields(repeated("asks", level), repeated("bids", level), text("eventType"), text("version"));
            Field[] deal = fields(text("price"), text("quantity"), int32("tradeType"), int64("time"));
            Field[] deals = fields(repeated("deals", deal), text("eventType"));
            Field[] book = fields(text("bidPrice"), text("bidQuantity"), text("askPrice"), text("askQuantity"));
            Field[] mini = fields(text("symbol"), text("price"), text("rate"), text("zonedRate"), text("high"), text("low"),
                text("volume"), text("quantity"), text("lastCloseRate"), text("lastCloseZonedRate"), text("lastCloseHigh"), text("lastCloseLow"));
            WRAPPER[1] = text("channel");
            WRAPPER[3] = text("symbol");
            WRAPPER[4] = text("symbolId");
            WRAPPER[5] = int64("createTime");
            WRAPPER[6] = int64("sendTime");
            WRAPPER[301] = message("publicDeals", deals);
            WRAPPER[302] = message("publicIncreaseDepths", depths);
            WRAPPER[303] = message("publicLimitDepths", depths);
            WRAPPER[304] = message("privateOrders", fields(
                text("id"), text("clientId"), text("price"), text("quantity"), text("amount"), text("avgPrice"),
                int32("orderType"), int32("tradeType"), bool("isMaker"), text("remainAmount"), text("remainQuantity"),
                text("lastDealQuantity"), text("cumulativeQuantity"), text("cumulativeAmount"), int32("status"), int64("createTime"),
                text("market"), int32("triggerType"), text("triggerPrice"), int32("state"), text("ocoId"), text("routeFactor"),
                text("symbolId"), text("marketId"), text("marketCurrencyId"), text("currencyId")));
            WRAPPER[305] = message("publicBookTicker", book);
            WRAPPER[306] = message("privateDeals", fields(
                text("price"), text("quantity"), text("amount"), int32("tradeType"), bool("isMaker"), bool("isSelfTrade"),
                text("tradeId"), text("clientOrderId"), text("orderId"), text("feeAmount"), text("feeCurrency"), int64("time")));
            WRAPPER[307] = message("privateAccount", fields(text("vcoinName"), text("coinId"), text("balanceAmount"),
                text("balanceAmountChange"), text("frozenAmount"), text("frozenAmountChange"), text("type"), int64("time")));
            WRAPPER[308] = message("publicSpotKline", fields(text("interval"), int64("windowStart"), text("openingPrice"),
                text("closingPrice"), text("highestPrice"), text("lowestPrice"), text("volume"), text("amount"), int64("windowEnd")));
            WRAPPER[309] = message("publicMiniTicker", mini);
            WRAPPER[310] = message("publicMiniTickers", fields(repeated("items", mini)));
            WRAPPER[311] = message("publicBookTickerBatch", fields(repeated("items", book)));
            WRAPPER[312] = message("publicIncreaseDepthsBatch", fields(repeated("items", depths), text("eventType")));
            WRAPPER[313] = message("publicAggreDepths", fields(repeated("asks", level), repeated("bids", level),
                text("eventType"), text("fromVersion"), text("toVersion")));
            WRAPPER[314] = message("publicAggreDeals", deals);
            WRAPPER[315] = message("publicAggreBookTicker", book);
        }

        private final byte[] data;
        private int pos;

        MexcProtoReader(byte[] data) { this.data = data; }

        private long varint(int end) {
            long value = 0;
            for (int shift = 0; pos < end; shift += 7) {
                int b = data[pos++] & 0xff;
                if (shift == 63 && b > 1) break;
                value |= (long) (b & 0x7f) << shift;
                if (b < 0x80) return value;
            }
            throw new BadResponse("Invalid MEXC protobuf varint");
        }

        // A single cursor walks the frame. Bound every read by the enclosing message, including unknown fields.
        @SuppressWarnings("unchecked")
        private Map<String, Object> read(Field[] fields, int end) {
            Map<String, Object> result = new LinkedHashMap<>();
            if (fields != WRAPPER) {
                for (int i = 1; i < fields.length; i++) {
                    if (fields[i].kind == Kind.REPEATED) result.put(fields[i].name, new ArrayList<>());
                }
            }
            while (pos < end) {
                long tag = varint(end);
                if (tag < 8 || tag > 0xffffffffL) throw new BadResponse("Invalid MEXC protobuf tag");
                int number = (int) (tag >>> 3);
                int wire = (int) tag & 7;
                Field field = number < fields.length ? fields[number] : null;
                if (wire == 0) {
                    long value = varint(end);
                    if (field != null) {
                        switch (field.kind) {
                            case INT32 -> result.put(field.name, (int) value);
                            case INT64 -> result.put(field.name, value);
                            case BOOL -> result.put(field.name, value != 0);
                        }
                    }
                    continue;
                }
                long size = switch (wire) {
                    case 1 -> 8;
                    case 2 -> varint(end);
                    case 5 -> 4;
                    default -> throw new BadResponse("Invalid MEXC protobuf wire type");
                };
                if (size < 0 || size > end - pos) throw new BadResponse("Invalid MEXC protobuf field length");
                int next = pos + (int) size;
                if (wire == 2 && field != null) {
                    switch (field.kind) {
                        case STRING -> result.put(field.name, new String(data, pos, (int) size, StandardCharsets.UTF_8));
                        case MESSAGE -> result.put(field.name, read(field.children, next));
                        case REPEATED -> ((List<Object>) result.get(field.name)).add(read(field.children, next));
                    }
                }
                pos = next;
            }
            return result;
        }
    }
}
