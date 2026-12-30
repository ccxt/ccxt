package ccxt

import (
	"encoding/hex"
	"encoding/json"
	"reflect"
	"testing"
)

func TestDecodeBydfi(t *testing.T) {
	ex := new(BydfiExchange)
	// Check the former protojson map types as well as presence and oneof semantics.
	for _, tc := range []struct {
		decode     func(any) map[string]any
		wire, want string
	}{
		{ex.DecodeBydfiSpot, "2800308180808080808010ea1200f21200",
			`{"createTime":"0","sendTime":"9007199254740993","publicIncreaseDepths":{}}`},
		{ex.DecodeBydfiContract, "fa7d120a070a033130301809188180808080808010",
			`{"depthInfo":{"asks":[{"price":"100","count":9}],"version":"9007199254740993"}}`},
		{ex.DecodeBydfiContract, "a27d0cc00202d20203010002d00205",
			`{"contract":{"riskLimitType":"BY_VALUE","maxNumOrders":[1,0,2,5]}}`},
		{ex.DecodeBydfiContract, "927d080a060a0161120162",
			`{"commonConfig":{"config":{"a":"b"}}}`},
	} {
		wire, err := hex.DecodeString(tc.wire)
		if err != nil {
			t.Fatal(err)
		}
		var want map[string]any
		if err := json.Unmarshal([]byte(tc.want), &want); err != nil {
			t.Fatal(err)
		}
		if got := tc.decode(wire); !reflect.DeepEqual(got, want) {
			t.Errorf("%s: got %#v, want %#v", tc.wire, got, want)
		}
	}
}

func TestDecodeBydfiMalformed(t *testing.T) {
	for _, wire := range [][]byte{{0}, {0x80}, {0x0a, 1, 0xff}, {0xfa, 0x7d, 2, 0x0a, 1}} {
		func() {
			defer func() {
				if _, ok := recover().(string); !ok {
					t.Errorf("%x: expected a protobuf decoding error", wire)
				}
			}()
			new(BydfiExchange).DecodeBydfiContract(wire)
		}()
	}
}
