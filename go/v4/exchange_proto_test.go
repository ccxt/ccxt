package ccxt

import (
	"encoding/hex"
	"encoding/json"
	"reflect"
	"testing"
)

func TestDecodeProtoMsg(t *testing.T) {
	// Wire vectors from the MEXC PushDataV3ApiWrapper encoder. Compare the
	// actual map types as well as the keys, including int64s beyond 2^53.
	for _, tc := range []struct{ wire, want string }{
		{"0a0473706f741a03425443220269642800308180808080808010ea12160a0c0a013118022080d095ffbc310a03120132120161",
			`{"channel":"spot","symbol":"BTC","symbolId":"id","createTime":"0","sendTime":"9007199254740993","publicDeals":{"deals":[{"price":"1","tradeType":2,"time":"1700000000000"},{"quantity":"2"}],"eventType":"a"}}`},
		{"f2120812030a0132220133", `{"publicIncreaseDepths":{"bids":[{"price":"2"}],"version":"3"}}`},
		{"fa12080a03120130220134", `{"publicLimitDepths":{"asks":[{"quantity":"0"}],"version":"4"}}`},
		{"82132a0a017838054001480162007802800180d095ffbc31900100a001ffffffffffffffffff01d20103555344",
			`{"privateOrders":{"id":"x","orderType":5,"tradeType":1,"isMaker":true,"lastDealQuantity":"","status":2,"createTime":"1700000000000","triggerType":0,"state":-1,"currencyId":"USD"}}`},
		{"8a13060a01311a0132", `{"publicBookTicker":{"bidPrice":"1","askPrice":"2"}}`},
		{"92130e2002280130015204302e3031602a", `{"privateDeals":{"tradeType":2,"isMaker":true,"isSelfTrade":true,"feeAmount":"0.01","time":"42"}}`},
		{"9a130b0a0342544332022d31400b", `{"privateAccount":{"vcoinName":"BTC","frozenAmountChange":"-1","time":"11"}}`},
		{"a2130d0a044d696e3110012a0132483d", `{"publicSpotKline":{"interval":"Min1","windowStart":"1","highestPrice":"2","windowEnd":"61"}}`},
		{"aa13080a03e78cab620130", `{"publicMiniTicker":{"symbol":"猫","lastCloseLow":"0"}}`},
		{"b2130a0a031a01310a03220132", `{"publicMiniTickers":{"items":[{"rate":"1"},{"zonedRate":"2"}]}}`},
		{"ba13050a03220133", `{"publicBookTickerBatch":{"items":[{"askQuantity":"3"}]}}`},
		{"c213150a100a060a013112013212030a0133220134120174", `{"publicIncreaseDepthsBatch":{"items":[{"asks":[{"price":"1","quantity":"2"}],"bids":[{"price":"3"}],"version":"4"}],"eventType":"t"}}`},
		{"ca130b0a030a01312201372a0138", `{"publicAggreDepths":{"asks":[{"price":"1"}],"fromVersion":"7","toVersion":"8"}}`},
		{"d2130f0a0d180120ffffffffffffffffff01", `{"publicAggreDeals":{"deals":[{"tradeType":1,"time":"-1"}]}}`},
		{"da1306120135220131", `{"publicAggreBookTicker":{"bidQuantity":"5","askQuantity":"1"}}`},
		// Default scalars are omitted. Repeated occurrences of the same body
		// merge, but a different member of the oneof replaces the old body.
		{"921306120020002800", `{"privateDeals":{}}`},
		{"ea12050a030a0131ea12050a030a0132", `{"publicDeals":{"deals":[{"price":"1"},{"price":"2"}]}}`},
		{"ea12008213051203616263", `{"privateOrders":{"clientId":"abc"}}`},
		// Unknown varint, fixed64, length-delimited and fixed32 fields.
		{"10011100000000000000001201ff15000000001a0141", `{"symbol":"A"}`},
	} {
		wire, err := hex.DecodeString(tc.wire)
		if err != nil {
			t.Fatal(err)
		}
		var want map[string]any
		if err := json.Unmarshal([]byte(tc.want), &want); err != nil {
			t.Fatal(err)
		}
		if got := new(MexcExchange).DecodeProtoMsg(wire); !reflect.DeepEqual(got, want) {
			t.Errorf("%s: got %#v, want %#v", tc.wire, got, want)
		}
	}
}

func TestDecodeProtoMsgMalformed(t *testing.T) {
	for _, wire := range [][]byte{
		{0}, {0x80}, {0x0a, 2, 'x'}, {0x0a, 1, 0xff}, {0x11, 0}, {0x15, 0},
		{0xea, 0x12, 2, 0x0a, 1}, // truncated nested deal
		{0x0a, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x01},
	} {
		func() {
			defer func() {
				if _, ok := recover().(string); !ok {
					t.Errorf("%x: expected a protobuf decoding error", wire)
				}
			}()
			new(MexcExchange).DecodeProtoMsg(wire)
		}()
	}
}
