import type { Dict } from '../types.js';

// MEXC PushDataV3ApiWrapper. Keys are protobuf field numbers; an omitted type
// denotes a UTF-8 string. Only fields present on the wire appear in the result.
interface Fields {
    [tag: number]: [name: string, kind?: 'int32' | 'int64' | 'bool' | Fields, repeated?: 'repeated'];
}

const level: Fields = { 1: [ 'price' ], 2: [ 'quantity' ] };
const depths: Fields = {
    1: [ 'asks', level, 'repeated' ], 2: [ 'bids', level, 'repeated' ], 3: [ 'eventType' ], 4: [ 'version' ],
};
const deals: Fields = {
    1: [ 'deals', { ...level, 3: [ 'tradeType', 'int32' ], 4: [ 'time', 'int64' ] }, 'repeated' ], 2: [ 'eventType' ],
};
const bookTicker: Fields = { 1: [ 'bidPrice' ], 2: [ 'bidQuantity' ], 3: [ 'askPrice' ], 4: [ 'askQuantity' ] };
const miniTicker: Fields = {
    1: [ 'symbol' ], 2: [ 'price' ], 3: [ 'rate' ], 4: [ 'zonedRate' ], 5: [ 'high' ], 6: [ 'low' ],
    7: [ 'volume' ], 8: [ 'quantity' ], 9: [ 'lastCloseRate' ], 10: [ 'lastCloseZonedRate' ],
    11: [ 'lastCloseHigh' ], 12: [ 'lastCloseLow' ],
};
const wrapper: Fields = {
    1: [ 'channel' ], 3: [ 'symbol' ], 4: [ 'symbolId' ], 5: [ 'createTime', 'int64' ], 6: [ 'sendTime', 'int64' ],
    301: [ 'publicDeals', deals ],
    302: [ 'publicIncreaseDepths', depths ],
    303: [ 'publicLimitDepths', depths ],
    304: [ 'privateOrders', {
        1: [ 'id' ], 2: [ 'clientId' ], 3: [ 'price' ], 4: [ 'quantity' ], 5: [ 'amount' ], 6: [ 'avgPrice' ],
        7: [ 'orderType', 'int32' ], 8: [ 'tradeType', 'int32' ], 9: [ 'isMaker', 'bool' ], 10: [ 'remainAmount' ],
        11: [ 'remainQuantity' ], 12: [ 'lastDealQuantity' ], 13: [ 'cumulativeQuantity' ], 14: [ 'cumulativeAmount' ],
        15: [ 'status', 'int32' ], 16: [ 'createTime', 'int64' ], 17: [ 'market' ], 18: [ 'triggerType', 'int32' ],
        19: [ 'triggerPrice' ], 20: [ 'state', 'int32' ], 21: [ 'ocoId' ], 22: [ 'routeFactor' ],
        23: [ 'symbolId' ], 24: [ 'marketId' ], 25: [ 'marketCurrencyId' ], 26: [ 'currencyId' ],
    } ],
    305: [ 'publicBookTicker', bookTicker ],
    306: [ 'privateDeals', {
        ...level, 3: [ 'amount' ], 4: [ 'tradeType', 'int32' ], 5: [ 'isMaker', 'bool' ], 6: [ 'isSelfTrade', 'bool' ],
        7: [ 'tradeId' ], 8: [ 'clientOrderId' ], 9: [ 'orderId' ], 10: [ 'feeAmount' ], 11: [ 'feeCurrency' ], 12: [ 'time', 'int64' ],
    } ],
    307: [ 'privateAccount', {
        1: [ 'vcoinName' ], 2: [ 'coinId' ], 3: [ 'balanceAmount' ], 4: [ 'balanceAmountChange' ],
        5: [ 'frozenAmount' ], 6: [ 'frozenAmountChange' ], 7: [ 'type' ], 8: [ 'time', 'int64' ],
    } ],
    308: [ 'publicSpotKline', {
        1: [ 'interval' ], 2: [ 'windowStart', 'int64' ], 3: [ 'openingPrice' ], 4: [ 'closingPrice' ],
        5: [ 'highestPrice' ], 6: [ 'lowestPrice' ], 7: [ 'volume' ], 8: [ 'amount' ], 9: [ 'windowEnd', 'int64' ],
    } ],
    309: [ 'publicMiniTicker', miniTicker ],
    310: [ 'publicMiniTickers', { 1: [ 'items', miniTicker, 'repeated' ] } ],
    311: [ 'publicBookTickerBatch', { 1: [ 'items', bookTicker, 'repeated' ] } ],
    312: [ 'publicIncreaseDepthsBatch', { 1: [ 'items', depths, 'repeated' ], 2: [ 'eventType' ] } ],
    313: [ 'publicAggreDepths', { ...depths, 4: [ 'fromVersion' ], 5: [ 'toVersion' ] } ],
    314: [ 'publicAggreDeals', deals ],
    315: [ 'publicAggreBookTicker', bookTicker ],
};
const utf8 = new TextDecoder ('utf-8', { 'ignoreBOM': true });

export function decodeMexcProto (data: Uint8Array): Dict {
    let pos = 0;
    const varint = (limit: number): bigint => {
        let value = 0n;
        for (let shift = 0n; pos < limit && shift < 64n; shift += 7n) {
            const byte = data[pos++];
            if (shift === 63n && byte > 1) {
                break;
            }
            value |= BigInt (byte & 127) << shift;
            if (byte < 128) {
                return value;
            }
        }
        throw new RangeError ('Invalid MEXC protobuf varint');
    };
    const uint32 = (limit: number): number => {
        // Most tags and lengths are one byte; reserve BigInt for longer varints.
        if (pos < limit && data[pos] < 128) {
            return data[pos++];
        }
        const value = Number (varint (limit));
        if (value > 0xffffffff) {
            throw new RangeError ('Invalid MEXC protobuf tag or length');
        }
        return value;
    };
    const readMessage = (fields: Fields, limit: number): Dict => {
        const result: Dict = {};
        let groupDepth = 0;
        while (pos < limit) {
            const tag = uint32 (limit);
            if (tag < 8) {
                throw new RangeError ('Invalid MEXC protobuf tag');
            }
            const wire = tag & 7;
            const field = (groupDepth === 0) ? fields[tag >>> 3] : undefined;
            if (wire === 2) {
                const size = uint32 (limit);
                const next = pos + size;
                if (next > limit) {
                    throw new RangeError ('Truncated MEXC protobuf field');
                }
                if (field !== undefined) {
                    const [ name, kind, repeated ] = field;
                    if (kind === undefined) {
                        result[name] = utf8.decode (data.subarray (pos, next));
                    } else if (typeof kind === 'object') {
                        const item = readMessage (kind, next);
                        if (repeated) {
                            (result[name] ??= []).push (item);
                        } else {
                            result[name] = item;
                        }
                    }
                }
                pos = next;
            } else if (wire === 0) {
                const value = varint (limit);
                if (field?.[1] === 'int64') {
                    result[field[0]] = String (BigInt.asIntN (64, value));
                } else if (field?.[1] === 'int32') {
                    result[field[0]] = Number (BigInt.asIntN (32, value));
                } else if (field?.[1] === 'bool') {
                    result[field[0]] = value !== 0n;
                }
            } else if (wire === 1 || wire === 5) {
                pos += (wire === 1) ? 8 : 4;
            } else if (wire === 3) {
                groupDepth++;
            } else if (wire === 4 && groupDepth > 0) {
                groupDepth--;
            } else {
                throw new RangeError ('Invalid MEXC protobuf wire type');
            }
        }
        if (pos !== limit || groupDepth !== 0) {
            throw new RangeError ('Truncated MEXC protobuf message');
        }
        return result;
    };
    return readMessage (wrapper, data.length);
}
