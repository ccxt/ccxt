<?php

namespace ccxt\base\exchanges;

use ccxt\BadResponse;

trait MexcExchangeTrait {

    public function decode_proto_msg($msg) {
        static $fields = null;
        if ($fields === null) {
            // MEXC spot protobuf: indexes are field numbers. A pair names a nested message and its fields.
            $level = array(1 => 'price', 'quantity');
            $depths = array(1 => array('asks', $level), array('bids', $level), 'eventType', 'version');
            $deals = array(1 => array('deals', array(1 => 'price', 'quantity', 'tradeType', 'time')), 'eventType');
            $book_ticker = array(1 => 'bidPrice', 'bidQuantity', 'askPrice', 'askQuantity');
            $mini_ticker = array(
                1 => 'symbol', 'price', 'rate', 'zonedRate', 'high', 'low', 'volume', 'quantity',
                'lastCloseRate', 'lastCloseZonedRate', 'lastCloseHigh', 'lastCloseLow',
            );
            $fields = array(
                1 => 'channel', 3 => 'symbol', 4 => 'symbolId', 5 => 'createTime', 6 => 'sendTime',
                301 => array('publicDeals', $deals),
                302 => array('publicIncreaseDepths', $depths),
                303 => array('publicLimitDepths', $depths),
                304 => array('privateOrders', array(
                    1 => 'id', 'clientId', 'price', 'quantity', 'amount', 'avgPrice', 'orderType', 'tradeType', 'isMaker',
                    10 => 'remainAmount', 'remainQuantity', 'lastDealQuantity', 'cumulativeQuantity', 'cumulativeAmount',
                    15 => 'status', 'createTime', 'market', 'triggerType', 'triggerPrice', 'state', 'ocoId', 'routeFactor',
                    23 => 'symbolId', 'marketId', 'marketCurrencyId', 'currencyId',
                )),
                305 => array('publicBookTicker', $book_ticker),
                306 => array('privateDeals', array(
                    1 => 'price', 'quantity', 'amount', 'tradeType', 'isMaker', 'isSelfTrade',
                    7 => 'tradeId', 'clientOrderId', 'orderId', 'feeAmount', 'feeCurrency', 'time',
                )),
                307 => array('privateAccount', array(1 => 'vcoinName', 'coinId', 'balanceAmount', 'balanceAmountChange', 'frozenAmount', 'frozenAmountChange', 'type', 'time')),
                308 => array('publicSpotKline', array(1 => 'interval', 'windowStart', 'openingPrice', 'closingPrice', 'highestPrice', 'lowestPrice', 'volume', 'amount', 'windowEnd')),
                309 => array('publicMiniTicker', $mini_ticker),
                310 => array('publicMiniTickers', array(1 => array('items', $mini_ticker))),
                311 => array('publicBookTickerBatch', array(1 => array('items', $book_ticker))),
                312 => array('publicIncreaseDepthsBatch', array(1 => array('items', $depths), 'eventType')),
                313 => array('publicAggreDepths', array(1 => array('asks', $level), array('bids', $level), 'eventType', 'fromVersion', 'toVersion')),
                314 => array('publicAggreDeals', $deals),
                315 => array('publicAggreBookTicker', $book_ticker),
            );
        }
        return self::decode_mexc_fields($msg, 0, strlen($msg), $fields, 'wrapper');
    }

    private static function read_proto_varint(string $msg, int &$pos, int $end): int {
        $value = 0;
        for ($shift = 0; $pos < $end; $shift += 7) {
            $byte = ord($msg[$pos++]);
            if ($shift === 63 && $byte > 1) {
                break;
            }
            $value |= ($byte & 0x7f) << $shift;
            if ($byte < 0x80) {
                return $value;
            }
        }
        throw new BadResponse('mexc invalid protobuf varint');
    }

    private static function decode_mexc_fields(string $msg, int $pos, int $end, array $fields, string $message): array {
        $result = array();
        $body = null;
        while ($pos < $end) {
            $tag = self::read_proto_varint($msg, $pos, $end);
            if ($tag < 8 || $tag > 0xffffffff) {
                throw new BadResponse('mexc invalid protobuf tag');
            }
            $number = $tag >> 3;
            $wire = $tag & 7;
            $field = $fields[$number] ?? null;
            $varint = match ($field) {
                'time', 'createTime', 'sendTime', 'windowStart', 'windowEnd' => 'int64',
                'tradeType', 'orderType', 'status', 'triggerType', 'state' => 'int32',
                'isMaker', 'isSelfTrade' => 'bool',
                default => null,
            };
            if ($wire === 0) {
                $raw = self::read_proto_varint($msg, $pos, $end);
                if ($varint === null) {
                    continue;
                }
                // Match protobuf JSON: int64 timestamps are decimal strings, int32 fields are numbers.
                $value = match ($varint) {
                    'int64' => (string) $raw,
                    'int32' => ($raw << 32) >> 32,
                    'bool' => (bool) $raw,
                };
                $default = $raw === 0;
            } else {
                $size = match ($wire) {
                    1 => 8,
                    2 => self::read_proto_varint($msg, $pos, $end),
                    5 => 4,
                    default => throw new BadResponse('mexc invalid protobuf wire type'),
                };
                if ($size < 0 || $size > $end - $pos) {
                    throw new BadResponse('mexc truncated protobuf field');
                }
                $start = $pos;
                $pos += $size;
                if ($wire !== 2 || $field === null || $varint !== null) {
                    continue;
                }
                if (is_array($field)) {
                    list($name, $children) = $field;
                    $item = self::decode_mexc_fields($msg, $start, $pos, $children, $name);
                    // The wrapper has a single oneof body; all other nested messages are repeated.
                    if ($message === 'wrapper') {
                        if ($body !== null) {
                            unset($result[$body]);
                        }
                        $body = $name;
                        $result[$name] = $item;
                    } else {
                        $result[$name][] = $item;
                    }
                    continue;
                }
                $value = substr($msg, $start, $size);
                if (!preg_match('//u', $value)) {
                    throw new BadResponse('mexc invalid UTF-8 in protobuf string');
                }
                $default = $size === 0;
            }
            // Only explicitly optional scalars retain their default values in protobuf JSON.
            $optional = ($message === 'wrapper' && $number !== 1)
                || ($message === 'privateOrders' && ($number === 12 || $number >= 17));
            if ($default && !$optional) {
                unset($result[$field]);
            } else {
                $result[$field] = $value;
            }
        }
        return $result;
    }
}
