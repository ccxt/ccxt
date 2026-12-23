# -*- coding: utf-8 -*-

from ccxt.base.exchange import Exchange

__all__ = [
    'MexcExchange',
]

# MEXC PushDataV3ApiWrapper: field number -> string key or (key, type).
# The wrapper has one body; all messages nested inside a body are repeated.
_MEXC_LEVEL = {1: 'price', 2: 'quantity'}
_MEXC_DEPTH = {1: ('asks', _MEXC_LEVEL), 2: ('bids', _MEXC_LEVEL), 3: 'eventType', 4: 'version'}
_MEXC_DEALS = {1: ('deals', {**_MEXC_LEVEL, 3: ('tradeType', 'int32'), 4: ('time', 'int64')}), 2: 'eventType'}
_MEXC_BOOK = {1: 'bidPrice', 2: 'bidQuantity', 3: 'askPrice', 4: 'askQuantity'}
_MEXC_MINI = {
    1: 'symbol', 2: 'price', 3: 'rate', 4: 'zonedRate', 5: 'high', 6: 'low', 7: 'volume', 8: 'quantity',
    9: 'lastCloseRate', 10: 'lastCloseZonedRate', 11: 'lastCloseHigh', 12: 'lastCloseLow',
}
_MEXC_ORDERS = {
    1: 'id', 2: 'clientId', 3: 'price', 4: 'quantity', 5: 'amount', 6: 'avgPrice', 7: ('orderType', 'int32'),
    8: ('tradeType', 'int32'), 9: ('isMaker', 'bool'), 10: 'remainAmount', 11: 'remainQuantity',
    12: 'lastDealQuantity', 13: 'cumulativeQuantity', 14: 'cumulativeAmount', 15: ('status', 'int32'),
    16: ('createTime', 'int64'), 17: 'market', 18: ('triggerType', 'int32'), 19: 'triggerPrice',
    20: ('state', 'int32'), 21: 'ocoId', 22: 'routeFactor', 23: 'symbolId', 24: 'marketId',
    25: 'marketCurrencyId', 26: 'currencyId',
}
_MEXC_PUSH = {
    1: 'channel', 3: 'symbol', 4: 'symbolId', 5: ('createTime', 'int64'), 6: ('sendTime', 'int64'),
    301: ('publicDeals', _MEXC_DEALS),
    302: ('publicIncreaseDepths', _MEXC_DEPTH),
    303: ('publicLimitDepths', _MEXC_DEPTH),
    304: ('privateOrders', _MEXC_ORDERS),
    305: ('publicBookTicker', _MEXC_BOOK),
    306: ('privateDeals', {
        1: 'price', 2: 'quantity', 3: 'amount', 4: ('tradeType', 'int32'), 5: ('isMaker', 'bool'),
        6: ('isSelfTrade', 'bool'), 7: 'tradeId', 8: 'clientOrderId', 9: 'orderId', 10: 'feeAmount',
        11: 'feeCurrency', 12: ('time', 'int64'),
    }),
    307: ('privateAccount', {
        1: 'vcoinName', 2: 'coinId', 3: 'balanceAmount', 4: 'balanceAmountChange',
        5: 'frozenAmount', 6: 'frozenAmountChange', 7: 'type', 8: ('time', 'int64'),
    }),
    308: ('publicSpotKline', {
        1: 'interval', 2: ('windowStart', 'int64'), 3: 'openingPrice', 4: 'closingPrice', 5: 'highestPrice',
        6: 'lowestPrice', 7: 'volume', 8: 'amount', 9: ('windowEnd', 'int64'),
    }),
    309: ('publicMiniTicker', _MEXC_MINI),
    310: ('publicMiniTickers', {1: ('items', _MEXC_MINI)}),
    311: ('publicBookTickerBatch', {1: ('items', _MEXC_BOOK)}),
    312: ('publicIncreaseDepthsBatch', {1: ('items', _MEXC_DEPTH), 2: 'eventType'}),
    313: ('publicAggreDepths', {**_MEXC_DEPTH, 4: 'fromVersion', 5: 'toVersion'}),
    314: ('publicAggreDeals', _MEXC_DEALS),
    315: ('publicAggreBookTicker', _MEXC_BOOK),
}


def _mexc_varint(data, pos):
    value = 0
    for shift in range(0, 64, 7):
        if pos == len(data):
            break
        byte = data[pos]
        pos += 1
        value |= (byte & 0x7f) << shift
        if byte < 0x80 and value < 1 << 64:
            return value, pos
    raise ValueError('Invalid MEXC protobuf varint')


def _decode_mexc_message(data, fields, result):
    pos = 0
    body = None
    while pos < len(data):
        tag, pos = _mexc_varint(data, pos)
        number, wire = divmod(tag, 8)
        if not 0 < number < 1 << 29:
            raise ValueError('Invalid MEXC protobuf field number')
        field = fields.get(number)
        key, kind = field if isinstance(field, tuple) else (field, 'string')
        if wire == 0:
            value, pos = _mexc_varint(data, pos)
            if kind == 'int64':
                if value >= 1 << 63:
                    value -= 1 << 64
            elif kind == 'int32':
                value = (value & 0x7fffffff) - (value & 0x80000000)
            elif kind == 'bool':
                value = bool(value)
            else:
                continue
        elif wire in (1, 2, 5):
            if wire == 2:
                size, pos = _mexc_varint(data, pos)
            else:
                size = 8 if wire == 1 else 4
            start, pos = pos, pos + size
            if pos > len(data):
                raise ValueError('Truncated MEXC protobuf field')
            if wire != 2 or key is None:
                continue
            if isinstance(kind, dict):
                if fields is _MEXC_PUSH:
                    if body is not None and body != key:
                        del result[body]
                    body = key
                    _decode_mexc_message(data[start:pos], kind, result.setdefault(key, {}))
                else:
                    result.setdefault(key, []).append(_decode_mexc_message(data[start:pos], kind, {}))
                continue
            if kind != 'string':
                continue
            value = str(data[start:pos], 'utf-8')
        else:
            raise ValueError('Invalid MEXC protobuf wire type')
        # Match MessageToDict: int64s are strings, and only optional scalars retain defaults.
        optional = (fields is _MEXC_PUSH and number != 1) or (fields is _MEXC_ORDERS and (number == 12 or number >= 17))
        if value or optional:
            result[key] = str(value) if kind == 'int64' else value
        else:
            result.pop(key, None)
    return result


class MexcExchange(Exchange):
    def decode_proto_msg(self, data):
        return _decode_mexc_message(memoryview(data), _MEXC_PUSH, {})
