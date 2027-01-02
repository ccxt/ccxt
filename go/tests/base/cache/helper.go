package cache

import (
	ccxt "github.com/ccxt/ccxt/go/v4"
	"github.com/ccxt/tests/base"
)

func firstArg(params []any) any {
	if len(params) > 0 {
		return params[0]
	}
	return nil
}

func Assert(a bool)         { base.Assert(a) }
func IsEqual(a, b any) bool { return base.IsEqual(a, b) }
func NewOrderBook(ob any, params ...any) *ccxt.WsOrderBook {
	return ccxt.NewWsOrderBook(ob, firstArg(params))
}
func NewIndexedOrderBook(ob any, params ...any) *ccxt.IndexedOrderBook {
	return ccxt.NewIndexedOrderBook(ob, firstArg(params))
}
func NewCountedOrderBook(ob any, params ...any) *ccxt.CountedOrderBook {
	return ccxt.NewCountedOrderBook(ob, firstArg(params))
}
func NewArrayCacheBySymbolById(params ...any) *ccxt.ArrayCacheBySymbolById {
	return ccxt.NewArrayCacheBySymbolById(params...)
}
func NewArrayCacheByOutcomeById(params ...any) *ccxt.ArrayCacheByOutcomeById {
	return ccxt.NewArrayCacheByOutcomeById(params...)
}
func NewArrayCache(size any) *ccxt.ArrayCache { return ccxt.NewArrayCache(size) }
func NewArrayCacheByTimestamp(params ...any) *ccxt.ArrayCacheByTimestamp {
	return ccxt.NewArrayCacheByTimestamp(firstArg(params))
}
func NewArrayCacheBySymbolBySide() *ccxt.ArrayCacheBySymbolBySide {
	return ccxt.NewArrayCacheBySymbolBySide()
}
