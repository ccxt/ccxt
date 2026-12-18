package cache

import (
	ccxt "github.com/ccxt/ccxt/go/v4"
	"github.com/ccxt/tests/base"
)

func Assert(a bool) {
	base.Assert(a)
}

func IsEqual(a any, b any) bool {
	return base.IsEqual(a, b)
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
