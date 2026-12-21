package exchanges

import (
	"encoding/binary"
	"errors"
	"math"
	"strconv"
	"unicode/utf8"
)

// MEXC PushDataV3ApiWrapper. Keys are protobuf field numbers; only the
// wrapper's body is a oneof. Optional scalars retain explicit zero values.
type mexcProtoFields map[uint64]struct {
	name string
	kind int
	sub  mexcProtoFields
}

const (
	pbString = iota + 1
	pbOptString
	pbInt32
	pbOptInt32
	pbInt64
	pbOptInt64
	pbBool
	pbList
	pbBody
)

var (
	mexcLevel  = mexcProtoFields{1: {"price", pbString, nil}, 2: {"quantity", pbString, nil}}
	mexcDepths = mexcProtoFields{
		1: {"asks", pbList, mexcLevel}, 2: {"bids", pbList, mexcLevel},
		3: {"eventType", pbString, nil}, 4: {"version", pbString, nil},
	}
	mexcDeals = mexcProtoFields{
		1: {"deals", pbList, mexcProtoFields{
			1: {"price", pbString, nil}, 2: {"quantity", pbString, nil},
			3: {"tradeType", pbInt32, nil}, 4: {"time", pbInt64, nil},
		}},
		2: {"eventType", pbString, nil},
	}
	mexcBookTicker = mexcProtoFields{
		1: {"bidPrice", pbString, nil}, 2: {"bidQuantity", pbString, nil},
		3: {"askPrice", pbString, nil}, 4: {"askQuantity", pbString, nil},
	}
	mexcMiniTicker = mexcProtoFields{
		1: {"symbol", pbString, nil}, 2: {"price", pbString, nil}, 3: {"rate", pbString, nil},
		4: {"zonedRate", pbString, nil}, 5: {"high", pbString, nil}, 6: {"low", pbString, nil},
		7: {"volume", pbString, nil}, 8: {"quantity", pbString, nil},
		9: {"lastCloseRate", pbString, nil}, 10: {"lastCloseZonedRate", pbString, nil},
		11: {"lastCloseHigh", pbString, nil}, 12: {"lastCloseLow", pbString, nil},
	}
	mexcPushData = mexcProtoFields{
		1: {"channel", pbString, nil}, 3: {"symbol", pbOptString, nil}, 4: {"symbolId", pbOptString, nil},
		5: {"createTime", pbOptInt64, nil}, 6: {"sendTime", pbOptInt64, nil},
		301: {"publicDeals", pbBody, mexcDeals},
		302: {"publicIncreaseDepths", pbBody, mexcDepths},
		303: {"publicLimitDepths", pbBody, mexcDepths},
		304: {"privateOrders", pbBody, mexcProtoFields{
			1: {"id", pbString, nil}, 2: {"clientId", pbString, nil}, 3: {"price", pbString, nil},
			4: {"quantity", pbString, nil}, 5: {"amount", pbString, nil}, 6: {"avgPrice", pbString, nil},
			7: {"orderType", pbInt32, nil}, 8: {"tradeType", pbInt32, nil}, 9: {"isMaker", pbBool, nil},
			10: {"remainAmount", pbString, nil}, 11: {"remainQuantity", pbString, nil},
			12: {"lastDealQuantity", pbOptString, nil}, 13: {"cumulativeQuantity", pbString, nil},
			14: {"cumulativeAmount", pbString, nil}, 15: {"status", pbInt32, nil}, 16: {"createTime", pbInt64, nil},
			17: {"market", pbOptString, nil}, 18: {"triggerType", pbOptInt32, nil},
			19: {"triggerPrice", pbOptString, nil}, 20: {"state", pbOptInt32, nil}, 21: {"ocoId", pbOptString, nil},
			22: {"routeFactor", pbOptString, nil}, 23: {"symbolId", pbOptString, nil}, 24: {"marketId", pbOptString, nil},
			25: {"marketCurrencyId", pbOptString, nil}, 26: {"currencyId", pbOptString, nil},
		}},
		305: {"publicBookTicker", pbBody, mexcBookTicker},
		306: {"privateDeals", pbBody, mexcProtoFields{
			1: {"price", pbString, nil}, 2: {"quantity", pbString, nil}, 3: {"amount", pbString, nil},
			4: {"tradeType", pbInt32, nil}, 5: {"isMaker", pbBool, nil}, 6: {"isSelfTrade", pbBool, nil},
			7: {"tradeId", pbString, nil}, 8: {"clientOrderId", pbString, nil}, 9: {"orderId", pbString, nil},
			10: {"feeAmount", pbString, nil}, 11: {"feeCurrency", pbString, nil}, 12: {"time", pbInt64, nil},
		}},
		307: {"privateAccount", pbBody, mexcProtoFields{
			1: {"vcoinName", pbString, nil}, 2: {"coinId", pbString, nil}, 3: {"balanceAmount", pbString, nil},
			4: {"balanceAmountChange", pbString, nil}, 5: {"frozenAmount", pbString, nil},
			6: {"frozenAmountChange", pbString, nil}, 7: {"type", pbString, nil}, 8: {"time", pbInt64, nil},
		}},
		308: {"publicSpotKline", pbBody, mexcProtoFields{
			1: {"interval", pbString, nil}, 2: {"windowStart", pbInt64, nil}, 3: {"openingPrice", pbString, nil},
			4: {"closingPrice", pbString, nil}, 5: {"highestPrice", pbString, nil}, 6: {"lowestPrice", pbString, nil},
			7: {"volume", pbString, nil}, 8: {"amount", pbString, nil}, 9: {"windowEnd", pbInt64, nil},
		}},
		309: {"publicMiniTicker", pbBody, mexcMiniTicker},
		310: {"publicMiniTickers", pbBody, mexcProtoFields{1: {"items", pbList, mexcMiniTicker}}},
		311: {"publicBookTickerBatch", pbBody, mexcProtoFields{1: {"items", pbList, mexcBookTicker}}},
		312: {"publicIncreaseDepthsBatch", pbBody, mexcProtoFields{
			1: {"items", pbList, mexcDepths}, 2: {"eventType", pbString, nil},
		}},
		313: {"publicAggreDepths", pbBody, mexcProtoFields{
			1: {"asks", pbList, mexcLevel}, 2: {"bids", pbList, mexcLevel}, 3: {"eventType", pbString, nil},
			4: {"fromVersion", pbString, nil}, 5: {"toVersion", pbString, nil},
		}},
		314: {"publicAggreDeals", pbBody, mexcDeals},
		315: {"publicAggreBookTicker", pbBody, mexcBookTicker},
	}
)

type mexcProtoReader []byte

func (r *mexcProtoReader) varint() (uint64, error) {
	v, n := binary.Uvarint(*r)
	if n <= 0 {
		return 0, errors.New("failed to unmarshal proto message: invalid varint")
	}
	*r = (*r)[n:]
	return v, nil
}

func (r *mexcProtoReader) take(n uint64) (mexcProtoReader, error) {
	if n > uint64(len(*r)) {
		return nil, errors.New("failed to unmarshal proto message: truncated field")
	}
	b := (*r)[:n]
	*r = (*r)[n:]
	return b, nil
}

// Match the old protojson -> JSON map: decimal strings for int64, float64
// for int32, and omitted defaults unless a scalar has explicit presence.
func (r mexcProtoReader) decode(fields mexcProtoFields, dst map[string]any) (map[string]any, error) {
	if dst == nil {
		dst = make(map[string]any)
	}
	var body string
	for len(r) > 0 {
		tag, err := r.varint()
		if err != nil {
			return nil, err
		}
		if tag < 8 || tag > math.MaxUint32 {
			return nil, errors.New("failed to unmarshal proto message: invalid tag")
		}
		f := fields[tag>>3]
		var value any
		switch tag & 7 {
		case 0:
			n, err := r.varint()
			if err != nil {
				return nil, err
			}
			switch f.kind {
			case pbInt32, pbOptInt32:
				if int32(n) != 0 || f.kind == pbOptInt32 {
					value = float64(int32(n))
				}
			case pbInt64, pbOptInt64:
				if n != 0 || f.kind == pbOptInt64 {
					value = strconv.FormatInt(int64(n), 10)
				}
			case pbBool:
				if n != 0 {
					value = true
				}
			default:
				continue
			}
		case 2:
			length, err := r.varint()
			if err != nil {
				return nil, err
			}
			b, err := r.take(length)
			if err != nil {
				return nil, err
			}
			switch f.kind {
			case pbString, pbOptString:
				if !utf8.Valid(b) {
					return nil, errors.New("failed to unmarshal proto message: invalid UTF-8")
				}
				if len(b) != 0 || f.kind == pbOptString {
					value = string(b)
				}
			case pbList:
				items, _ := dst[f.name].([]any)
				sub, err := b.decode(f.sub, nil)
				if err != nil {
					return nil, err
				}
				value = append(items, sub)
			case pbBody:
				if body != "" && body != f.name {
					delete(dst, body)
				}
				body = f.name
				previous, _ := dst[body].(map[string]any)
				sub, err := b.decode(f.sub, previous)
				if err != nil {
					return nil, err
				}
				value = sub
			default:
				continue
			}
		case 1:
			if _, err := r.take(8); err != nil {
				return nil, err
			}
			continue
		case 5:
			if _, err := r.take(4); err != nil {
				return nil, err
			}
			continue
		default:
			return nil, errors.New("failed to unmarshal proto message: invalid wire type")
		}
		if value == nil {
			delete(dst, f.name)
		} else {
			dst[f.name] = value
		}
	}
	return dst, nil
}

// DecodeMexcProto decodes a MEXC PushDataV3ApiWrapper protobuf message.
func DecodeMexcProto(data []byte) (map[string]any, error) {
	return mexcProtoReader(data).decode(mexcPushData, nil)
}
