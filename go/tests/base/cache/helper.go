package cache

import (
	"encoding/json"
	"fmt"

	ccxt "github.com/ccxt/ccxt/go/v4"
	"github.com/ccxt/tests/base"
)

func strOrNil(s string) any {
	if s == "" {
		return nil
	}
	return s
}

func Equals(a any, b any) bool {
	// return base.Equals(a, b)
	// should handle a being WsOrderBook or ArrayCache or any other variant
	// and it should compare map[string]any with the types above
	if a == nil || b == nil {
		return a == b
	}
	// if aCache, ok := a.(*ccxt.Base); ok {

	// }
	jsonA := []uint8{}
	var errA error

	switch a := a.(type) {
	case *ccxt.ArrayCache:
		jsonA, errA = json.Marshal(a.Data)
	case *ccxt.ArrayCacheBySymbolById:
		jsonA, errA = json.Marshal(a.Data)
	case *ccxt.ArrayCacheByOutcomeById:
		jsonA, errA = json.Marshal(a.Data)
	case *ccxt.ArrayCacheBySymbolBySide:
		jsonA, errA = json.Marshal(a.Data)
	case *ccxt.ArrayCacheByTimestamp:
		jsonA, errA = json.Marshal(a.Data)
	case *ccxt.WsOrderBook:
		ob := map[string]any{
			"bids":      a.Bids.GetData(),
			"asks":      a.Asks.GetData(),
			"nonce":     a.Nonce,
			"timestamp": a.Timestamp,
			"datetime":  a.Datetime,
			"symbol":    strOrNil(a.Symbol),
		}
		jsonA, errA = json.Marshal(ob)
	case *ccxt.IndexedOrderBook:
		ob := map[string]any{
			"bids":      a.Bids.GetData(),
			"asks":      a.Asks.GetData(),
			"datetime":  a.Datetime,
			"nonce":     a.Nonce,
			"timestamp": a.Timestamp,
			"symbol":    strOrNil(a.Symbol),
		}
		jsonA, errA = json.Marshal(ob)
	case *ccxt.CountedOrderBook:
		ob := map[string]any{
			"bids":      a.Bids.GetData(),
			"asks":      a.Asks.GetData(),
			"nonce":     a.Nonce,
			"timestamp": a.Timestamp,
			"datetime":  a.Datetime,
			"symbol":    strOrNil(a.Symbol),
		}
		jsonA, errA = json.Marshal(ob)
	default:
		jsonA, errA = json.Marshal(a)

	}
	jsonB, err2 := json.Marshal(b)

	if errA != nil || err2 != nil {
		return false
	}

	normalize := func(j []byte) []byte {
		var o any
		_ = json.Unmarshal(j, &o)
		b, _ := json.Marshal(o) // Marshal normalizes key order
		return b
	}

	strA := string(normalize(jsonA))
	strB := string(normalize(jsonB))
	res := strA == strB
	if !res {
		fmt.Println("[Error] Not equal: " + strA + " != " + strB)
	}
	return res

}

func Assert(a any) {
	base.Assert(a)
}

func GetValue(collection any, key any) any {
	return base.GetValue(collection, key)
}

func IsEqual(a any, b any) bool {
	return base.IsEqual(a, b)
}

// the printer's bounds-checked element read wraps its result in DerefScalar(); the test
// packages keep the emitted code free of a package qualifier through this local wrapper
func DerefScalar(v any) any {
	return base.DerefScalar(v)
}

func GetArrayLength(value any) int {
	return base.GetArrayLength(value)
}

func NewOrderBook(ob any, params ...any) *ccxt.WsOrderBook {
	var depth any
	if len(params) > 0 {
		depth = params[0]
	}
	return ccxt.NewWsOrderBook(ob, depth)
}

func NewIndexedOrderBook(ob any, params ...any) *ccxt.IndexedOrderBook {
	var depth any
	if len(params) > 0 {
		depth = params[0]
	}
	return ccxt.NewIndexedOrderBook(ob, depth)
}

func NewCountedOrderBook(ob any, params ...any) *ccxt.CountedOrderBook {
	var depth any
	if len(params) > 0 {
		depth = params[0]
	}
	return ccxt.NewCountedOrderBook(ob, depth)
}

func NewArrayCacheBySymbolById(params ...any) *ccxt.ArrayCacheBySymbolById {
	return ccxt.NewArrayCacheBySymbolById(params...)
}

func NewArrayCacheByOutcomeById(params ...any) *ccxt.ArrayCacheByOutcomeById {
	return ccxt.NewArrayCacheByOutcomeById(params...)
}

func NewArrayCache(size any) *ccxt.ArrayCache {
	return ccxt.NewArrayCache(size)
}

// variadic like the sibling wrappers above: the generated test constructs both
// `new ArrayCacheByTimestamp ()` and the maxSize-limited `new ArrayCacheByTimestamp (3)`.
// ccxt.NewArrayCacheByTimestamp itself takes exactly one arg and is called that way
// from every generated pro exchange, so the optionality is absorbed here.
func NewArrayCacheByTimestamp(params ...any) *ccxt.ArrayCacheByTimestamp {
	var maxSize any
	if len(params) > 0 {
		maxSize = params[0]
	}
	return ccxt.NewArrayCacheByTimestamp(maxSize)
}

func NewArrayCacheBySymbolBySide() *ccxt.ArrayCacheBySymbolBySide {
	return ccxt.NewArrayCacheBySymbolBySide()
}
