package base

import ccxtpro "github.com/ccxt/ccxt/go/v4/pro"

// ensures all types compile in ccxtpro without importing ccxt
func TestTypesPro() {
	binanceExchange := ccxtpro.NewBinance(nil)
	_, _ = binanceExchange.WatchTrades("BTC/USDT", ccxtpro.WithWatchTradesLimit(5))
	_, _ = binanceExchange.FetchTrades("BTC/USDT", ccxtpro.WithFetchTradesLimit(5))
	binanceI := ccxtpro.CreateExchange("binance", nil)
	_, _ = binanceI.WatchTrades("BTC/USDT", ccxtpro.WithWatchTradesLimit(5))
	_, _ = binanceI.FetchTrades("BTC/USDT", ccxtpro.WithFetchTradesLimit(5))
}
