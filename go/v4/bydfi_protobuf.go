package ccxt

import (
	"encoding/binary"
	"strconv"
	"sync"
	"unicode/utf8"
)

func (this *BaseExchange) DecodeBydfiSpot(message any) map[string]any {
	spot, _ := bydfiSchemas()
	return bydfiReader(message.([]byte)).decode(spot, nil)
}

func (this *BaseExchange) DecodeBydfiContract(message any) map[string]any {
	_, contract := bydfiSchemas()
	return bydfiReader(message.([]byte)).decode(contract, nil)
}

type bydfiKind byte

const (
	bydfiText bydfiKind = iota
	bydfiInt32
	bydfiInt64
	bydfiBool
	bydfiEnum
	bydfiMessage
)

type bydfiMode byte

const (
	bydfiScalar bydfiMode = iota
	bydfiOptional
	bydfiRepeated
	bydfiMap
	bydfiOneOf
)

type bydfiSchema map[uint64]bydfiField
type bydfiField struct {
	name  string
	kind  bydfiKind
	mode  bydfiMode
	sub   bydfiSchema
	names []string
}

type bydfiReader []byte

func (r *bydfiReader) varint() uint64 {
	n, size := binary.Uvarint(*r)
	if size <= 0 {
		panic("invalid BYDFi protobuf varint")
	}
	*r = (*r)[size:]
	return n
}

func (r *bydfiReader) take(n uint64) bydfiReader {
	if n > uint64(len(*r)) {
		panic("truncated BYDFi protobuf field")
	}
	b := (*r)[:n]
	*r = (*r)[n:]
	return b
}

// Match protojson followed by json.Unmarshal, including unknown enum values.
func (f bydfiField) number(n uint64) any {
	switch f.kind {
	case bydfiInt64:
		return strconv.FormatInt(int64(n), 10)
	case bydfiBool:
		return n != 0
	case bydfiEnum:
		if uint64(uint32(n)) < uint64(len(f.names)) {
			return f.names[uint32(n)]
		}
	}
	return float64(int32(n))
}

func (r bydfiReader) decode(schema bydfiSchema, dst map[string]any) map[string]any {
	if dst == nil {
		dst = make(map[string]any)
	}
	var body string
	for len(r) > 0 {
		tag := r.varint()
		if tag < 8 || tag > 0xffffffff {
			panic("invalid BYDFi protobuf tag")
		}
		f, known := schema[tag>>3]
		var v any
		switch tag & 7 {
		case 0:
			n := r.varint()
			if !known || f.kind == bydfiText || f.kind == bydfiMessage {
				continue
			}
			if f.kind == bydfiInt32 || f.kind == bydfiEnum {
				n = uint64(uint32(n))
			}
			if n == 0 && f.mode == bydfiScalar {
				delete(dst, f.name)
				continue
			}
			v = f.number(n)
		case 2:
			b := r.take(r.varint())
			if !known {
				continue
			}
			switch f.kind {
			case bydfiText:
				if !utf8.Valid(b) {
					panic("invalid BYDFi protobuf UTF-8")
				}
				if len(b) == 0 && f.mode == bydfiScalar {
					delete(dst, f.name)
					continue
				}
				v = string(b)
			case bydfiMessage:
				if f.mode == bydfiMap {
					entry := b.decode(f.sub, nil)
					items, _ := dst[f.name].(map[string]any)
					if items == nil {
						items = make(map[string]any)
					}
					key, _ := entry["key"].(string)
					val, ok := entry["value"]
					if !ok {
						if f.sub[2].kind == bydfiText {
							val = ""
						} else {
							val = map[string]any{}
						}
					}
					items[key] = val
					dst[f.name] = items
					continue
				}
				// A different wrapper body replaces the previous one. Same-type messages merge.
				if f.mode == bydfiOneOf {
					if body != "" && body != f.name {
						delete(dst, body)
					}
					body = f.name
				}
				prev, _ := dst[f.name].(map[string]any)
				v = b.decode(f.sub, prev)
			default:
				if f.mode == bydfiRepeated && len(b) > 0 {
					items, _ := dst[f.name].([]any)
					for len(b) > 0 {
						items = append(items, f.number(b.varint()))
					}
					dst[f.name] = items
				}
				continue
			}
		case 1:
			r.take(8)
			continue
		case 5:
			r.take(4)
			continue
		default:
			panic("invalid BYDFi protobuf wire type")
		}
		if f.mode == bydfiRepeated {
			items, _ := dst[f.name].([]any)
			v = append(items, v)
		}
		dst[f.name] = v
	}
	return dst
}

// Build the immutable tables only for BYDFi users. See ts/src/protobuf/bydfi/*.proto.
var bydfiSchemas = sync.OnceValues(func() (bydfiSchema, bydfiSchema) {

	mode := func(m []bydfiMode) bydfiMode {
		if len(m) == 0 {
			return bydfiScalar
		}
		return m[0]
	}
	text := func(name string, m ...bydfiMode) bydfiField {
		return bydfiField{name: name, kind: bydfiText, mode: mode(m)}
	}
	i32 := func(name string, m ...bydfiMode) bydfiField {
		return bydfiField{name: name, kind: bydfiInt32, mode: mode(m)}
	}
	i64 := func(name string, m ...bydfiMode) bydfiField {
		return bydfiField{name: name, kind: bydfiInt64, mode: mode(m)}
	}
	boolean := func(name string, m ...bydfiMode) bydfiField {
		return bydfiField{name: name, kind: bydfiBool, mode: mode(m)}
	}
	enum := func(name string, names []string, m ...bydfiMode) bydfiField {
		return bydfiField{name: name, kind: bydfiEnum, mode: mode(m), names: names}
	}
	message := func(name string, sub bydfiSchema, m ...bydfiMode) bydfiField {
		return bydfiField{name: name, kind: bydfiMessage, mode: mode(m), sub: sub}
	}
	publicDealsV3ApiItem := bydfiSchema{
		1: text("price"), 2: text("quantity"), 3: i32("tradeType"), 4: i64("time"),
	}

	publicDealsV3Api := bydfiSchema{
		1: message("deals", publicDealsV3ApiItem, bydfiRepeated), 2: text("eventType"),
	}

	publicIncreaseDepthV3ApiItem := bydfiSchema{
		1: text("price"), 2: text("quantity"), 3: i64("time"),
	}

	publicIncreaseDepthsV3Api := bydfiSchema{
		1: message("asks", publicIncreaseDepthV3ApiItem, bydfiRepeated),
		2: message("bids", publicIncreaseDepthV3ApiItem, bydfiRepeated), 3: text("eventType"), 4: text("version"),
	}

	publicLimitDepthV3ApiItem := bydfiSchema{
		1: text("price"), 2: text("quantity"),
	}

	publicLimitDepthsV3Api := bydfiSchema{
		1: message("asks", publicLimitDepthV3ApiItem, bydfiRepeated),
		2: message("bids", publicLimitDepthV3ApiItem, bydfiRepeated), 3: text("eventType"), 4: text("version"),
		5: i64("lastOrderCreateTime"),
	}

	privateOrdersV3Api := bydfiSchema{
		1: text("id"), 2: text("clientId"), 3: text("price"), 4: text("quantity"), 5: text("amount"),
		6: text("avgPrice"), 7: i32("orderType"), 8: i32("tradeType"), 9: boolean("isMaker"),
		10: text("remainAmount"), 11: text("remainQuantity"), 12: text("lastDealQuantity", bydfiOptional),
		13: text("cumulativeQuantity"), 14: text("cumulativeAmount"), 15: i32("status"), 16: i64("createTime"),
		17: text("market", bydfiOptional), 18: i32("triggerType", bydfiOptional),
		19: text("triggerPrice", bydfiOptional), 20: i32("state", bydfiOptional), 21: text("ocoId", bydfiOptional),
		22: text("routeFactor", bydfiOptional), 23: text("symbolId", bydfiOptional),
		24: text("marketId", bydfiOptional), 25: text("marketCurrencyId", bydfiOptional),
		26: text("currencyId", bydfiOptional),
	}

	publicBookTickerV3Api := bydfiSchema{
		1: text("bidPrice"), 2: text("bidQuantity"), 3: text("askPrice"), 4: text("askQuantity"),
	}

	privateDealsV3Api := bydfiSchema{
		1: text("price"), 2: text("quantity"), 3: text("amount"), 4: i32("tradeType"), 5: boolean("isMaker"),
		6: boolean("isSelfTrade"), 7: text("tradeId"), 8: text("clientOrderId"), 9: text("orderId"),
		10: text("feeAmount"), 11: text("feeCurrency"), 12: i64("time"),
	}

	privateAccountV3Api := bydfiSchema{
		1: text("vcoinName"), 2: text("coinId"), 3: text("balanceAmount"), 4: text("balanceAmountChange"),
		5: text("frozenAmount"), 6: text("frozenAmountChange"), 7: text("type"), 8: i64("time"),
	}

	publicSpotKlineV3Api := bydfiSchema{
		1: text("interval"), 2: i64("windowStart"), 3: text("openingPrice"), 4: text("closingPrice"),
		5: text("highestPrice"), 6: text("lowestPrice"), 7: text("volume"), 8: text("amount"), 9: i64("windowEnd"),
	}

	publicMiniTickerV3Api := bydfiSchema{
		1: text("symbol"), 2: text("price"), 3: text("rate"), 4: text("zonedRate"), 5: text("high"), 6: text("low"),
		7: text("volume"), 8: text("quantity"), 9: text("lastCloseRate"), 10: text("lastCloseZonedRate"),
		11: text("lastCloseHigh"), 12: text("lastCloseLow"),
	}

	publicMiniTickersV3Api := bydfiSchema{
		1: message("items", publicMiniTickerV3Api, bydfiRepeated),
	}

	publicBookTickerBatchV3Api := bydfiSchema{
		1: message("items", publicBookTickerV3Api, bydfiRepeated), 2: text("version"),
		3: i64("lastOrderCreateTime"),
	}

	publicIncreaseDepthsBatchV3Api := bydfiSchema{
		1: message("items", publicIncreaseDepthsV3Api, bydfiRepeated), 2: text("eventType"),
	}

	publicAggreDepthV3ApiItem := bydfiSchema{
		1: text("price"), 2: text("quantity"),
	}

	publicAggreDepthsV3Api := bydfiSchema{
		1: message("asks", publicAggreDepthV3ApiItem, bydfiRepeated),
		2: message("bids", publicAggreDepthV3ApiItem, bydfiRepeated), 3: text("eventType"), 4: text("fromVersion"),
		5: text("toVersion"), 6: i64("lastOrderCreateTime"),
	}

	publicAggreDealsV3ApiItem := bydfiSchema{
		1: text("price"), 2: text("quantity"), 3: i32("tradeType"), 4: i64("time"), 5: text("tradeId"),
	}

	publicAggreDealsV3Api := bydfiSchema{
		1: message("deals", publicAggreDealsV3ApiItem, bydfiRepeated), 2: text("eventType"),
	}

	publicAggreBookTickerV3Api := bydfiSchema{
		1: text("bidPrice"), 2: text("bidQuantity"), 3: text("askPrice"), 4: text("askQuantity"),
		5: text("version"), 6: i64("lastOrderCreateTime"),
	}

	pushDataV3ApiWrapper := bydfiSchema{
		1: text("channel"), 301: message("publicDeals", publicDealsV3Api, bydfiOneOf),
		302: message("publicIncreaseDepths", publicIncreaseDepthsV3Api, bydfiOneOf),
		303: message("publicLimitDepths", publicLimitDepthsV3Api, bydfiOneOf),
		304: message("privateOrders", privateOrdersV3Api, bydfiOneOf),
		305: message("publicBookTicker", publicBookTickerV3Api, bydfiOneOf),
		306: message("privateDeals", privateDealsV3Api, bydfiOneOf),
		307: message("privateAccount", privateAccountV3Api, bydfiOneOf),
		308: message("publicSpotKline", publicSpotKlineV3Api, bydfiOneOf),
		309: message("publicMiniTicker", publicMiniTickerV3Api, bydfiOneOf),
		310: message("publicMiniTickers", publicMiniTickersV3Api, bydfiOneOf),
		311: message("publicBookTickerBatch", publicBookTickerBatchV3Api, bydfiOneOf),
		312: message("publicIncreaseDepthsBatch", publicIncreaseDepthsBatchV3Api, bydfiOneOf),
		313: message("publicAggreDepths", publicAggreDepthsV3Api, bydfiOneOf),
		314: message("publicAggreDeals", publicAggreDealsV3Api, bydfiOneOf),
		315: message("publicAggreBookTicker", publicAggreBookTickerV3Api, bydfiOneOf),
		3:   text("symbol", bydfiOptional), 4: text("symbolId", bydfiOptional), 5: i64("createTime", bydfiOptional),
		6: i64("sendTime", bydfiOptional),
	}

	orderChange := bydfiSchema{
		1: text("orderId"), 2: i64("positionId", bydfiOptional), 3: i32("openType"), 4: i32("side"),
		5: text("price", bydfiOptional), 6: text("vol"), 7: text("remainVol"),
		8: text("dealAvgPrice", bydfiOptional), 9: text("dealVol"), 10: i32("state"),
		11: i64("version", bydfiOptional), 12: i32("category"), 13: i64("orderType"), 14: text("symbol"),
		15: text("orderMargin", bydfiOptional), 16: text("takerFee", bydfiOptional),
		17: text("makerFee", bydfiOptional), 18: text("profit", bydfiOptional), 19: text("feeCurrency"),
		20: text("usedMargin", bydfiOptional), 21: i32("leverage", bydfiOptional), 22: i64("errorCode"),
		23: text("externalOid", bydfiOptional), 24: i32("marketOrderLevel", bydfiOptional), 25: i32("positionMode"),
		26: boolean("reduceOnly", bydfiOptional), 27: i64("createTime", bydfiOptional),
		28: i64("updateTime", bydfiOptional), 29: i32("bboTypeNum"), 30: text("makerFeeRate"),
		31: text("takerFeeRate"), 32: i32("bizSource", bydfiOptional), 33: text("sideType", bydfiOptional),
		34: text("positionType", bydfiOptional),
	}

	assetChange := bydfiSchema{
		1: text("currency", bydfiOptional), 2: text("availableBalance", bydfiOptional),
		3: text("frozenBalance", bydfiOptional), 4: text("positionMargin", bydfiOptional),
		5: text("bonus", bydfiOptional),
	}

	bonusNotify := bydfiSchema{
		1: text("c", bydfiOptional), 2: text("b", bydfiOptional), 3: i64("be", bydfiOptional), 4: boolean("g"),
		5: i64("ret"), 6: text("rea"),
	}

	leverageMode := bydfiSchema{
		1: i32("lm", bydfiOptional),
	}

	liquidate := bydfiSchema{
		1: i32("notifyType"), 2: i32("openType"), 3: text("dn", bydfiOptional), 4: text("dne", bydfiOptional),
		5: boolean("multiAssets"), 6: text("marginRate", bydfiOptional),
	}

	notifyGeneric := bydfiSchema{
		1: i32("type"), 2: message("param", liquidate),
	}

	liquidateRiskChange := bydfiSchema{
		1: text("symbol"), 2: i64("positionId", bydfiOptional), 3: text("liquidatePrice", bydfiOptional),
		4: text("marginRatio", bydfiOptional), 5: i32("adlLevel"),
	}

	orderSide := []string{
		"ORDER_SIDE_UNKNOWN", "BID_OPEN_LONG", "BID_CLOSE_SHORT", "ASK_OPEN_SHORT", "ASK_CLOSE_LONG",
	}

	positionMode := []string{
		"POSITION_MODE_UNKNOWN", "HEDGE_MODE", "ONE_WAY_MODE",
	}

	marketOrderDeal := bydfiSchema{
		1: i64("id"), 2: text("s"), 3: i64("uid"), 4: i64("oid"), 5: i64("pid"), 6: i64("ouid"), 7: i64("ooid"),
		8: enum("os", orderSide), 9: text("p"), 10: text("v"), 11: text("fc"), 12: text("f"), 13: text("pf"),
		14: boolean("it"), 15: boolean("m"), 16: i64("t"), 17: enum("pm", positionMode),
	}

	orderDealDetail := bydfiSchema{
		1: text("id", bydfiOptional), 2: text("symbol"), 3: i32("side"), 4: text("vol", bydfiOptional),
		5: text("price", bydfiOptional), 6: text("feeCurrency", bydfiOptional), 7: text("fee", bydfiOptional),
		8: i64("timestamp", bydfiOptional), 9: text("profit", bydfiOptional), 10: boolean("taker"),
		11: i32("category"), 12: text("orderId"), 13: boolean("isSelf", bydfiOptional),
		14: text("externalOid", bydfiOptional), 15: i32("positionMode"), 16: boolean("reduceOnly", bydfiOptional),
		17: i64("opponentUid", bydfiOptional),
	}

	contractPlanOrder := bydfiSchema{
		1: text("id", bydfiOptional), 2: text("symbol"), 3: i32("leverage", bydfiOptional), 4: i32("side"),
		5: text("triggerPrice", bydfiOptional), 6: text("price", bydfiOptional), 7: text("vol", bydfiOptional),
		8: i32("openType", bydfiOptional), 9: i32("triggerType"), 10: i32("state"),
		11: i32("executeCycle", bydfiOptional), 12: i32("trend"), 13: i32("orderType"),
		14: text("orderId", bydfiOptional), 15: i32("errorCode", bydfiOptional),
		16: i32("marketOrderLevel", bydfiOptional), 17: i64("createTime"), 18: i64("updateTime"),
		19: i32("positionMode", bydfiOptional), 20: i32("lossTrend", bydfiOptional),
		21: i32("profitTrend", bydfiOptional), 22: text("stopLossPrice", bydfiOptional),
		23: text("takeProfitPrice", bydfiOptional), 24: boolean("reduceOnly"),
		25: i32("ensureStopLoss", bydfiOptional), 26: text("extraTakerFeeRate", bydfiOptional),
	}

	positionModeResult := bydfiSchema{
		1: i32("positionMode"),
	}

	positionDeductFee := bydfiSchema{
		1: text("currency"), 2: text("deductFee"), 3: text("convertSettleFee"),
	}

	positionChange := bydfiSchema{
		1: i64("positionId"), 2: text("symbol"), 3: i32("state"), 4: text("holdVol", bydfiOptional),
		5: text("frozenVol", bydfiOptional), 6: text("closeVol", bydfiOptional),
		7: text("holdAvgPrice", bydfiOptional), 8: text("holdAvgPriceFullyScale", bydfiOptional),
		9: text("openAvgPrice", bydfiOptional), 10: text("openAvgPriceFullyScale", bydfiOptional),
		11: text("closeAvgPrice", bydfiOptional), 12: text("liquidatePrice", bydfiOptional),
		13: text("oim", bydfiOptional), 14: text("im", bydfiOptional), 15: text("mm", bydfiOptional),
		16: text("holdFee", bydfiOptional), 17: text("realised", bydfiOptional), 18: i32("adlLevel", bydfiOptional),
		19: i32("positionType"), 20: i32("openType"), 21: i32("leverage", bydfiOptional),
		22: boolean("autoAddIm", bydfiOptional), 23: text("pnl"), 24: text("marginRatio", bydfiOptional),
		25: i64("createTime", bydfiOptional), 26: i64("updateTime", bydfiOptional),
		27: i64("version", bydfiOptional), 28: text("newOpenAvgPrice", bydfiOptional),
		29: text("newCloseAvgPrice", bydfiOptional), 30: text("closeProfitLoss", bydfiOptional),
		31: text("fee", bydfiOptional), 32: message("deductFeeList", positionDeductFee, bydfiRepeated),
		33: text("makerFeeRate"), 34: text("takerFeeRate"),
	}

	positionReverseChangeExtendEntry := bydfiSchema{
		1: text("key", bydfiOptional), 2: text("value", bydfiOptional),
	}

	positionReverseChange := bydfiSchema{
		1: i32("contractId"), 2: i64("positionId"), 3: i32("state"), 4: i32("errorCode", bydfiOptional),
		5: message("extend", positionReverseChangeExtendEntry, bydfiMap),
	}

	userPreference := bydfiSchema{
		1: text("key"), 2: text("value"),
	}

	contractStopOrder := bydfiSchema{
		1: text("symbol"), 2: text("orderId"), 3: i32("lossTrend", bydfiOptional),
		4: i32("profitTrend", bydfiOptional), 5: text("stopLossPrice", bydfiOptional),
		6: text("takeProfitPrice", bydfiOptional), 7: i32("ensureStopLoss", bydfiOptional),
		8: text("extraTakerFeeRate", bydfiOptional),
	}

	contractUserRiskLimit := bydfiSchema{
		1: i32("level", bydfiOptional), 2: text("maxVol", bydfiOptional), 3: text("mmr", bydfiOptional),
		4: text("imr", bydfiOptional), 5: i32("maxLeverage", bydfiOptional), 6: text("symbol"),
		7: i32("positionType"), 8: i32("riskSource"), 9: i32("leverage", bydfiOptional), 10: i32("openType"),
		11: boolean("limitBySys", bydfiOptional), 12: text("maxVolView", bydfiOptional),
	}

	contractStopPlanOrder := bydfiSchema{
		1: i64("id"), 2: text("orderId"), 3: text("symbol"), 4: text("positionId", bydfiOptional),
		5: i32("lossTrend", bydfiOptional), 6: i32("profitTrend", bydfiOptional),
		7: text("stopLossPrice", bydfiOptional), 8: text("takeProfitPrice", bydfiOptional), 9: i32("state"),
		10: i32("triggerSide"), 11: i32("positionType"), 12: text("vol", bydfiOptional),
		13: text("realityVol", bydfiOptional), 14: text("placeOrderId", bydfiOptional),
		15: i32("errorCode", bydfiOptional), 16: i32("version", bydfiOptional),
		17: i32("isFinished", bydfiOptional), 18: text("profitLossVolType", bydfiOptional),
		19: text("takeProfitVol", bydfiOptional), 20: text("stopLossVol", bydfiOptional),
		21: i64("createTime", bydfiOptional), 22: i64("updateTime", bydfiOptional),
		23: i32("volType", bydfiOptional), 24: i32("takeProfitReverse", bydfiOptional),
		25: i32("stopLossReverse", bydfiOptional), 26: i32("closeTryTimes", bydfiOptional),
		27: i32("reverseTryTimes", bydfiOptional), 28: i32("reverseErrorCode", bydfiOptional),
		29: i32("stopLossType", bydfiOptional), 30: text("stopLossOrderPrice", bydfiOptional),
		31: i32("ensureStopLoss", bydfiOptional), 32: text("extraTakerFeeRate", bydfiOptional),
	}

	contractTrackOrder := bydfiSchema{
		1: text("id"), 2: text("symbol"), 3: i32("leverage", bydfiOptional), 4: i32("side"),
		5: text("vol", bydfiOptional), 6: i32("openType", bydfiOptional), 7: i32("trend"),
		8: text("activePrice", bydfiOptional), 9: text("markPrice", bydfiOptional), 10: i32("backType"),
		11: text("backValue", bydfiOptional), 12: text("triggerPrice", bydfiOptional), 13: i32("triggerType"),
		14: i64("orderId", bydfiOptional), 15: i32("errorCode", bydfiOptional), 16: i32("state"),
		17: i64("createTime", bydfiOptional), 18: i64("updateTime", bydfiOptional),
		19: i32("positionMode", bydfiOptional), 20: boolean("reduceOnly"),
	}

	orderChase := bydfiSchema{
		1: i32("ec"), 2: text("s"),
	}

	eventContractPositionChange := bydfiSchema{
		1: i64("positionId"), 2: text("symbol"), 3: text("side"), 4: text("payRate"), 5: text("amount"),
		6: text("openPrice"), 7: text("closePrice"), 8: text("rewardAmount"), 9: text("rewardAmountUsdt"),
		10: text("state"), 11: text("closeResult", bydfiOptional), 12: i64("createTime"), 13: i64("closeTime"),
		14: text("pnlAmount"),
	}

	gridAssetTransferResult := bydfiSchema{
		1: i32("robotId"), 2: i32("status"), 3: i32("type"), 4: text("amount"), 5: text("currency"),
	}

	gridContractRobot := bydfiSchema{
		1: i32("robotId"), 2: text("symbol"), 3: i32("side"), 4: text("priceRangeMin"), 5: text("priceRangeMax"),
		6: i32("gridQuantity"), 7: i32("leverage"), 8: text("initialInvestment"),
		9: text("stopTopPrice", bydfiOptional), 10: text("stopBottomPrice", bydfiOptional), 11: i32("state"),
		12: i64("startTime"), 13: i64("createTime"), 14: i64("stopTime"), 15: i32("matchedTrades", bydfiOptional),
		16: text("totalInvestment"), 17: text("totalProfit", bydfiOptional), 18: i32("gridMode"),
		19: i32("stopCase"), 20: text("startPrice", bydfiOptional), 21: text("matchedProfit"),
		22: text("unmatchedPnL"), 23: text("totalWithdraw", bydfiOptional), 24: text("totalFee", bydfiOptional),
		25: text("totalFundingFee", bydfiOptional), 26: text("equity"), 27: text("availableBalance"),
		28: text("cashBalance"), 29: text("takeProfitAmount", bydfiOptional),
		30: text("stopLossAmount", bydfiOptional), 31: text("robotTpStopType"), 32: text("robotSlStopType"),
		33: boolean("insufficientBalance", bydfiOptional), 34: i32("isAiCreate", bydfiOptional),
		35: i64("activityId", bydfiOptional), 36: i32("combineStopParam", bydfiOptional),
		37: i32("pauseType", bydfiOptional), 38: i64("resumeTime", bydfiOptional),
	}

	ucenterFaceAuthNotify := bydfiSchema{
		1: i32("status"),
	}

	openMultiAssetsResult := bydfiSchema{
		1: boolean("openMultiAssets", bydfiOptional),
	}

	contractBlackWhite := bydfiSchema{
		1: text("configType"), 2: text("listType"),
	}

	userTradeDeposit := bydfiSchema{
		1: text("tp"), 2: i64("rid", bydfiOptional), 3: text("tamt"), 4: text("damt"), 5: text("st"), 6: i64("ts"),
		7: i32("pc"), 8: i32("cuf"), 9: text("cfcf"), 10: text("cfda"),
	}

	mdayReward := bydfiSchema{
		1: text("rewardQuantity"), 2: text("rewardCurrency"),
	}

	mdayPush := bydfiSchema{
		1: text("activityType"), 2: text("activityId"), 3: text("eventType"),
		4: text("futureTradeAmount", bydfiOptional), 5: i64("nextLevelDrawCount", bydfiOptional),
		6: text("nextLevelTotalAmount", bydfiOptional), 7: boolean("maxDrawCount", bydfiOptional),
		8: message("rewardList", mdayReward, bydfiRepeated),
	}

	chaseLimitOrderNotify := bydfiSchema{
		1: text("symbol"), 2: i32("side"), 3: i32("notifyType", bydfiOptional), 4: i32("errorCode", bydfiOptional),
		5: i64("orderId", bydfiOptional),
	}

	spotEarnAssetAddMargin := bydfiSchema{
		1: text("titleCode"), 2: text("textCode", bydfiOptional), 3: text("symbol", bydfiOptional),
		4: i32("side", bydfiOptional), 5: i32("type"),
	}

	spotEarnAssetCreateOrder := bydfiSchema{
		1: text("titleCode"), 2: text("textCode", bydfiOptional), 3: text("symbol", bydfiOptional),
		4: i32("side", bydfiOptional), 5: i32("type"),
	}

	coupon := bydfiSchema{
		1: text("couponId"), 2: text("couponInnerName"), 3: text("bizType"), 4: text("couponType"),
		5: text("state"), 6: text("awardType", bydfiOptional), 7: text("couponAmount", bydfiOptional),
		8: text("settleAmount", bydfiOptional), 9: text("currency", bydfiOptional),
		10: i64("grantTime", bydfiOptional), 11: i64("beginTime", bydfiOptional),
		12: i64("settleTime", bydfiOptional), 13: i64("expireTime", bydfiOptional),
		14: i32("kycLevel", bydfiOptional), 15: text("orderId", bydfiOptional),
		16: text("positionId", bydfiOptional),
	}

	eighthAnniversaryProfitConfigDetail := bydfiSchema{
		1: text("num", bydfiOptional),
	}

	eighthAnniversaryProfitConfig := bydfiSchema{
		1: message("detail", eighthAnniversaryProfitConfigDetail, bydfiRepeated),
	}

	eighthAnniversaryProfit := bydfiSchema{
		1: message("singleProfit", eighthAnniversaryProfitConfig, bydfiOptional),
	}

	eighthAnniversaryRule := bydfiSchema{
		1: text("target", bydfiOptional), 2: text("ruleCurrentProgress", bydfiOptional),
		3: text("calculationMethod", bydfiOptional), 4: text("currencyNames", bydfiRepeated),
		5: text("currencyIds", bydfiRepeated),
	}

	eighthAnniversaryTask := bydfiSchema{
		1: i64("taskId", bydfiOptional), 2: i64("parTaskId", bydfiOptional), 3: text("name", bydfiOptional),
		4: i32("taskState", bydfiOptional), 5: message("profits", eighthAnniversaryProfit, bydfiRepeated),
		6: message("rules", eighthAnniversaryRule, bydfiRepeated), 7: i64("startTime", bydfiOptional),
		8: i64("endTime", bydfiOptional),
	}

	eighthAnniversaryPush := bydfiSchema{
		1: i64("contractUid"), 2: message("taskList", eighthAnniversaryTask, bydfiRepeated),
	}

	indexPrice := bydfiSchema{
		1: text("symbol"), 2: text("price"),
	}

	commonConfigConfigEntry := bydfiSchema{
		1: text("key", bydfiOptional), 2: text("value", bydfiOptional),
	}

	commonConfig := bydfiSchema{
		1: message("config", commonConfigConfigEntry, bydfiMap),
	}

	contractExtra := bydfiSchema{
		1: text("symbol", bydfiOptional), 2: text("triggerProtect"), 3: i32("appraisal"),
		4: i32("showAppraisalCountdown"), 5: i64("appraisalEndTime", bydfiOptional), 6: i32("automaticDelivery"),
		7: i64("deliveryTime", bydfiOptional), 8: i32("deliveryPriceTrend", bydfiOptional),
		9: i32("type", bydfiOptional), 10: boolean("stopOnlyFair"), 11: boolean("preMarket", bydfiOptional),
		12: i32("typeLabel", bydfiOptional), 13: text("riskLimitRate", bydfiOptional),
	}

	riskLimitType := []string{
		"RISKLIMIT_TYPE_UNKNOWN", "BY_VOLUME", "BY_VALUE",
	}

	riskLimitMode := []string{
		"RISK_LIMIT_MODE_UNKNOWN", "INCREASE", "CUSTOM",
	}

	riskLimit := bydfiSchema{
		1: i32("level", bydfiOptional), 2: text("maxVol", bydfiOptional), 3: text("mmr", bydfiOptional),
		4: text("imr", bydfiOptional), 5: i32("maxLeverage", bydfiOptional),
	}

	contractFeeRate := bydfiSchema{
		1: i32("minLeverage", bydfiOptional), 2: i32("maxLeverage", bydfiOptional), 3: text("takerFeeRate"),
		4: text("makerFeeRate"), 5: text("minTieredDealAmount", bydfiOptional),
		6: text("maxTieredDealAmount", bydfiOptional),
	}

	contract := bydfiSchema{
		1: text("symbol", bydfiOptional), 2: text("displayName", bydfiOptional),
		3: text("displayNameEn", bydfiOptional), 4: i32("positionOpenType"), 5: text("baseCoin", bydfiOptional),
		6: text("quoteCoin", bydfiOptional), 7: text("baseCoinName", bydfiOptional),
		8: text("quoteCoinName", bydfiOptional), 9: i32("futureType", bydfiOptional),
		10: text("settleCoin", bydfiOptional), 11: text("contractSize", bydfiOptional),
		12: i32("minLeverage", bydfiOptional), 13: i32("maxLeverage", bydfiOptional),
		14: i32("priceScale", bydfiOptional), 15: i32("volScale", bydfiOptional),
		16: i32("amountScale", bydfiOptional), 17: text("priceUnit", bydfiOptional),
		18: text("volUnit", bydfiOptional), 19: text("minVol", bydfiOptional), 20: text("maxVol", bydfiOptional),
		21: text("limitMaxVol", bydfiOptional), 22: text("bidLimitPriceRate", bydfiOptional),
		23: text("askLimitPriceRate", bydfiOptional), 24: text("takerFeeRate", bydfiOptional),
		25: text("makerFeeRate", bydfiOptional), 26: text("maintenanceMarginRate", bydfiOptional),
		27: text("initialMarginRate", bydfiOptional), 28: text("riskBaseVol", bydfiOptional),
		29: text("riskIncrVol", bydfiOptional), 30: text("riskIncrMmr", bydfiOptional),
		31: text("riskIncrImr", bydfiOptional), 32: i32("riskLevelLimit", bydfiOptional),
		33: text("priceCoefficientVariation", bydfiOptional), 34: text("indexOrigin", bydfiRepeated),
		35: i32("state"), 36: boolean("isNew", bydfiOptional), 37: boolean("isHot", bydfiOptional),
		38: boolean("isHidden", bydfiOptional), 39: text("conceptPlate", bydfiRepeated),
		40: enum("riskLimitType", riskLimitType, bydfiOptional), 41: text("triggerProtect", bydfiOptional),
		42: i32("maxNumOrders", bydfiRepeated), 43: text("depthStepList", bydfiRepeated),
		44: i32("riskLongShortSwitch", bydfiOptional), 45: text("riskBaseVolLong", bydfiOptional),
		46: text("riskIncrVolLong", bydfiOptional), 47: text("riskBaseVolShort", bydfiOptional),
		48: text("riskIncrVolShort", bydfiOptional), 49: i64("openingTime", bydfiOptional),
		50: i32("openingCountdownOption", bydfiOptional), 51: i32("conceptPlateId", bydfiRepeated),
		52: enum("riskLimitMode", riskLimitMode), 53: message("riskLimitCustom", riskLimit, bydfiRepeated),
		54: text("liquidationFeeRate"), 55: i32("feeRateMode"),
		56: message("leverageFeeRates", contractFeeRate, bydfiRepeated),
		57: message("tieredFeeRates", contractFeeRate, bydfiRepeated), 58: text("tieredDealAmount", bydfiOptional),
		59: i32("tieredEffectiveDay", bydfiOptional), 60: boolean("tieredExcludeZeroFee", bydfiOptional),
		61: boolean("tieredAppointContract", bydfiOptional), 62: boolean("tieredExcludeContractId", bydfiOptional),
		63: i32("tieredContractIds", bydfiRepeated), 64: i64("tagIdList", bydfiRepeated),
	}

	deal := bydfiSchema{
		1: text("p", bydfiOptional), 2: text("v", bydfiOptional), 3: i32("t", bydfiOptional),
		4: i32("o", bydfiOptional), 5: i32("m", bydfiOptional), 6: i64("ts", bydfiOptional),
		7: i64("i", bydfiOptional), 8: i64("cts"),
	}

	deals := bydfiSchema{
		1: message("deals", deal, bydfiRepeated),
	}

	cycleConfig := bydfiSchema{
		1: i32("val"), 2: text("upPayRate"), 3: text("downPayRate"),
	}

	cycleConfigList := bydfiSchema{
		1: message("cycleConfigs", cycleConfig, bydfiRepeated),
	}

	eventContractCycleconfigmapEntry := bydfiSchema{
		1: text("key", bydfiOptional), 2: message("value", cycleConfigList, bydfiOptional),
	}

	eventContract := bydfiSchema{
		1: i32("contractId"), 2: text("symbol"), 3: text("baseCoin"), 4: text("quoteCoin"), 5: text("baseCoinName"),
		6: text("quoteCoinName"), 7: text("settleCoin"), 8: text("baseCoinIconUrl"), 9: text("investMinAmount"),
		10: text("investMaxAmount"), 11: i32("sort"),
		12: message("cycleConfigMap", eventContractCycleconfigmapEntry, bydfiMap), 13: text("state"),
		14: i32("amountScale"), 15: i32("payRateScale"), 16: i32("indexPriceScale"), 17: i32("availableScale"),
		18: i32("type", bydfiOptional),
	}

	gridContractRiskInfo := bydfiSchema{
		1: message("longRiskInfo", riskLimit), 2: message("shortRiskInfo", riskLimit),
	}

	gridContract := bydfiSchema{
		1: text("symbol"), 2: i32("maxLeverage"), 3: i32("gridQuantityLimit"), 4: text("priceBottomPercentage"),
		5: text("priceTopPercentage"), 6: text("minProfitSpread"), 7: i32("amountScale"), 8: text("baseCoin"),
		9: text("baseCoinName"), 10: text("baseCoinIconUrl"), 11: text("quoteCoin"), 12: text("quoteCoinName"),
		13: text("settleCoin"), 14: i32("state"), 15: boolean("isReverse"), 16: text("contractSize"),
		17: text("takerFeeRate"), 18: text("maintenanceMarginRate"), 19: i32("priceScale"), 20: text("minVol"),
		21: text("volUnit"), 22: text("priceUnit"), 23: message("riskInfo", gridContractRiskInfo),
		24: i32("isDelete"), 25: text("liquidationFeeRate"), 26: i32("feeRateMode"),
		27: message("leverageFeeRates", contractFeeRate, bydfiRepeated), 28: i32("contractId"),
	}

	gridContractInvestMultiplier := bydfiSchema{
		1: text("investMultiplier"),
	}

	usStocksContractTradeTimeChange := bydfiSchema{
		1: i32("contractIds", bydfiRepeated),
	}

	marketOrderSetting := bydfiSchema{
		1: text("symbol"), 2: i32("level", bydfiOptional), 3: i32("maxLevel", bydfiOptional),
		4: text("priceLimitRate1"), 5: text("priceLimitRate2"), 6: i64("threshold", bydfiOptional),
	}

	interval := []string{
		"UNKNOWN", "Second1", "Min1", "Min5", "Min15", "Min30", "Min60", "Hour4", "Hour8", "Day1", "Week1",
		"Month1",
	}

	wsKLine := bydfiSchema{
		1: text("symbol"), 2: enum("interval", interval), 3: i64("t"), 4: text("o"), 5: text("c"), 6: text("h"),
		7: text("l"), 8: text("a"), 9: text("q"), 10: text("ro", bydfiOptional), 11: text("rc", bydfiOptional),
		12: text("rh", bydfiOptional), 13: text("rl", bydfiOptional),
	}

	fundingRate := bydfiSchema{
		1: text("symbol"), 2: text("rate"), 3: i64("nextSettleTime"), 4: i64("fundingType"),
	}

	fairPrice := bydfiSchema{
		1: text("symbol"), 2: text("price"),
	}

	depthItem := bydfiSchema{
		1: text("price"), 2: text("vol"), 3: i32("count"),
	}

	depthStepInfo := bydfiSchema{
		1: message("asks", depthItem, bydfiRepeated), 2: message("bids", depthItem, bydfiRepeated),
		3: i64("version"), 6: text("bidMarketLevelPrice", bydfiOptional),
		7: text("askMarketLevelPrice", bydfiOptional), 8: i64("ct", bydfiOptional),
	}

	depthInfo := bydfiSchema{
		1: message("asks", depthItem, bydfiRepeated), 2: message("bids", depthItem, bydfiRepeated),
		3: i64("version"), 4: i64("cts"),
	}

	depthMerge := bydfiSchema{
		1: message("asks", depthItem, bydfiRepeated), 2: message("bids", depthItem, bydfiRepeated),
		3: i64("beginVersion"), 4: i64("endVersion"), 5: i64("timestamp"), 6: i64("cts"),
	}

	tickerDetail := bydfiSchema{
		1: text("symbol"), 2: text("lastPrice"), 3: text("riseFallRate"), 4: text("fairPrice"),
		5: text("indexPrice"), 6: text("volume24"), 7: text("amount24"), 8: text("maxBidPrice"),
		9: text("minAskPrice"), 10: text("lower24Price"), 11: text("high24Price"), 12: i64("timestamp"),
		13: text("bid1"), 14: text("ask1"), 15: text("holdVol"), 16: text("riseFallValue"), 17: text("fundingRate"),
		18: text("zone"), 19: text("riseFallRates", bydfiRepeated),
		20: text("riseFallRatesOfTimezone", bydfiRepeated),
	}

	ticker := bydfiSchema{
		1: text("symbol"), 2: text("lastPrice"), 3: text("riseFallRate"), 4: text("fairPrice"),
		5: text("indexPrice"), 6: text("volume24"), 7: text("amount24"), 8: text("maxBidPrice"),
		9: text("minAskPrice"), 10: text("lower24Price"), 11: text("high24Price"), 12: i64("timestamp"),
	}

	tickerList := bydfiSchema{
		1: message("ticker", ticker, bydfiRepeated),
	}

	tick := bydfiSchema{
		1: text("symbol"), 2: text("lp"), 3: text("rfr"), 4: text("fp"), 5: text("ip"), 6: text("v24"),
		7: text("a24"), 8: text("maxB"), 9: text("minA"), 10: text("lp24"), 11: text("hp24"), 12: i64("ts"),
	}

	tickList := bydfiSchema{
		1: message("tick", tick, bydfiRepeated),
	}

	tickIncrement := bydfiSchema{
		1: text("symbol"), 2: text("lp", bydfiOptional), 3: text("rfr", bydfiOptional),
		4: text("fp", bydfiOptional), 5: text("ip", bydfiOptional), 6: text("v24", bydfiOptional),
		7: text("a24", bydfiOptional), 8: text("maxB", bydfiOptional), 9: text("minA", bydfiOptional),
		10: text("lp24", bydfiOptional), 11: text("hp24", bydfiOptional), 12: i64("ts"), 13: i32("cid"),
	}

	tickIncrementList := bydfiSchema{
		1: message("tickIncrement", tickIncrement, bydfiRepeated),
	}

	externalDepth := bydfiSchema{
		1: text("price"), 2: text("vol"),
	}

	allTickOrderBook := bydfiSchema{
		1: text("s"), 2: i64("q"), 3: i64("t"), 4: message("asks", externalDepth, bydfiRepeated),
		5: message("bids", externalDepth, bydfiRepeated),
	}

	polygonLULD := bydfiSchema{
		1: text("sym"), 2: text("h"), 3: text("l"), 4: i32("i", bydfiRepeated), 5: i64("t"), 6: i64("q"),
		7: i32("z"),
	}

	polygonQuotes := bydfiSchema{
		1: text("sym"), 2: i32("bx"), 3: text("bp"), 4: i32("bs"), 5: i32("ax"), 6: text("ap"), 7: i32("as"),
		8: i32("c"), 9: i32("i", bydfiRepeated), 10: i64("t"), 11: i64("q"), 12: i32("z"),
	}

	contractWrapper := bydfiSchema{
		1: text("symbol"), 2: text("channel"), 3: i64("ts"), 1001: message("orderChange", orderChange, bydfiOneOf),
		1002: message("assetChange", assetChange, bydfiOneOf),
		1003: message("bonusNotify", bonusNotify, bydfiOneOf),
		1004: message("leverageMode", leverageMode, bydfiOneOf),
		1005: message("notifyGeneric", notifyGeneric, bydfiOneOf),
		1006: message("liquidateRiskChange", liquidateRiskChange, bydfiOneOf),
		1007: message("marketOrderDeal", marketOrderDeal, bydfiOneOf),
		1008: message("orderDealDetail", orderDealDetail, bydfiOneOf),
		1009: message("contractPlanOrder", contractPlanOrder, bydfiOneOf),
		1010: message("positionModeResult", positionModeResult, bydfiOneOf),
		1011: message("positionChange", positionChange, bydfiOneOf),
		1012: message("positionReverseChange", positionReverseChange, bydfiOneOf),
		1013: message("userPreference", userPreference, bydfiOneOf),
		1014: message("contractStopOrder", contractStopOrder, bydfiOneOf),
		1015: message("contractUserRiskLimit", contractUserRiskLimit, bydfiOneOf),
		1016: message("contractStopPlanOrder", contractStopPlanOrder, bydfiOneOf),
		1017: message("contractTrackOrder", contractTrackOrder, bydfiOneOf),
		1018: message("orderChase", orderChase, bydfiOneOf),
		1019: message("eventContractPositionChange", eventContractPositionChange, bydfiOneOf),
		1020: message("gridAssetTransferResult", gridAssetTransferResult, bydfiOneOf),
		1021: message("gridContractRobot", gridContractRobot, bydfiOneOf),
		1022: message("ucenterFaceAuthNotify", ucenterFaceAuthNotify, bydfiOneOf),
		1023: message("openMultiAssetsResult", openMultiAssetsResult, bydfiOneOf),
		1024: message("contractBlackWhite", contractBlackWhite, bydfiOneOf),
		1025: message("userTradeDeposit", userTradeDeposit, bydfiOneOf),
		1026: message("mdayPush", mdayPush, bydfiOneOf),
		1027: message("chaseLimitOrderNotify", chaseLimitOrderNotify, bydfiOneOf),
		1028: message("spotEarnAssetAddMargin", spotEarnAssetAddMargin, bydfiOneOf),
		1029: message("spotEarnAssetCreateOrder", spotEarnAssetCreateOrder, bydfiOneOf),
		1030: message("coupon", coupon, bydfiOneOf),
		1031: message("eighthAnniversaryPush", eighthAnniversaryPush, bydfiOneOf),
		2001: message("indexPrice", indexPrice, bydfiOneOf),
		2002: message("commonConfig", commonConfig, bydfiOneOf),
		2003: message("contractExtra", contractExtra, bydfiOneOf), 2004: message("contract", contract, bydfiOneOf),
		2005: message("deal", deal, bydfiOneOf), 2006: message("deals", deals, bydfiOneOf),
		2007: message("eventContract", eventContract, bydfiOneOf),
		2008: message("gridContract", gridContract, bydfiOneOf),
		2009: message("gridContractInvestMultiplier", gridContractInvestMultiplier, bydfiOneOf),
		2010: message("usStocksContractTradeTimeChange", usStocksContractTradeTimeChange, bydfiOneOf),
		2100: message("marketOrderSetting", marketOrderSetting, bydfiOneOf),
		2101: message("wsKline", wsKLine, bydfiOneOf), 2102: message("fundingRate", fundingRate, bydfiOneOf),
		2013: message("fairPrice", fairPrice, bydfiOneOf),
		2014: message("depthStepInfo", depthStepInfo, bydfiOneOf),
		2015: message("depthInfo", depthInfo, bydfiOneOf), 2016: message("depthMerge", depthMerge, bydfiOneOf),
		2017: message("tickerDetail", tickerDetail, bydfiOneOf),
		2018: message("tickerList", tickerList, bydfiOneOf), 2019: message("tickList", tickList, bydfiOneOf),
		2020: message("tickIncrementList", tickIncrementList, bydfiOneOf),
		2021: message("allTickOrderBook", allTickOrderBook, bydfiOneOf),
		2022: message("polygonLULD", polygonLULD, bydfiOneOf),
		2023: message("polygonQuotes", polygonQuotes, bydfiOneOf),
	}
	return pushDataV3ApiWrapper, contractWrapper
})
