package base

import ccxt "github.com/ccxt/ccxt/go/v4"

// ensures all types and alias exchanges compile in ccxt
func TestTypesRest() {
	_, _ = ccxt.NewBinance(nil).FetchTrades("BTC/USDT", ccxt.WithFetchTradesLimit(5))
	_, _ = ccxt.CreateExchange("binance", nil).FetchTrades("BTC/USDT", ccxt.WithFetchTradesLimit(5))
	_, _ = ccxt.NewMyokx(nil).FetchOrder("iddd", ccxt.WithFetchOrderSymbol("BTC/USDT"))
}
