package base

import (
	ccxt "github.com/ccxt/ccxt/go/v4"
)

// Go has no virtual dispatch: the base must call SetMarkets through DerivedExchange, or the
// override of an exchange (deepcoin adds the ids its websocket uses) never runs.

type setMarketsOverride struct {
	ccxt.Exchange
	calls int
}

func (this *setMarketsOverride) SetMarkets(markets any, optionalArgs ...any) map[string]any {
	this.calls++
	result := this.Exchange.SetMarkets(markets, optionalArgs...)
	this.AddMarketsByIdEntry("BTCUSDT", []any{result["BTC/USDT:USDT"]})
	return result
}

func TestDerivedSetMarkets() {
	ex := &setMarketsOverride{}
	ex.Exchange.DerivedExchange = ex
	market := map[string]any{
		"id": "BTC-USDT-SWAP", "symbol": "BTC/USDT:USDT", "base": "BTC", "quote": "USDT", "settle": "USDT",
		"baseId": "BTC", "quoteId": "USDT", "settleId": "USDT", "type": "swap", "swap": true, "contract": true,
	}
	ex.Exchange.InitParent(map[string]any{"markets": map[string]any{"BTC/USDT:USDT": market}}, map[string]any{"id": "setMarketsOverride"}, ex)
	Assert(ex.calls == 1, "the constructor must call the SetMarkets of the exchange")
	Assert(ex.SafeMarket("BTCUSDT")["symbol"] == "BTC/USDT:USDT", "the id added by the exchange must be known")
	ex.Markets_by_id.Delete("BTCUSDT")
	loaded := <-ex.LoadMarketsAsync(true, nil)
	Assert(loaded.Err == nil, "loading the markets must not fail")
	Assert(ex.calls == 2, "loading the markets must call the SetMarkets of the exchange")
	Assert(ex.SafeMarket("BTCUSDT")["symbol"] == "BTC/USDT:USDT", "the id added by the exchange must be known after a load")
}
