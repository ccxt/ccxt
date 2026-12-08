package ccxt

import (
	"fmt"
	"sync"
	"testing"
)

// TestWsCacheAccessorsConcurrent exercises the two-level cache ownership layer
// that the generator now routes every generated cache access through. Two symbols
// and two stream types share one exchange instance, matching the real failure
// shape: independent subscriptions race the same outer map. Run with -race.
func TestWsCacheAccessorsConcurrent(t *testing.T) {
	ex := &BaseExchange{}
	symbols := []string{"BTC/USDT", "ETH/USDT"}
	timeframes := []string{"1m", "5m"}

	const writers = 8
	const readers = 8
	const iterations = 200

	var wg sync.WaitGroup
	wg.Add(writers + readers)

	for w := 0; w < writers; w++ {
		go func(w int) {
			defer wg.Done()
			for i := 0; i < iterations; i++ {
				symbol := symbols[i%len(symbols)]
				timeframe := timeframes[i%len(timeframes)]
				ex.SetTrades(symbol, NewArrayCache(int64(100)))
				ex.SetOhlcvsEntry(symbol, timeframe, NewArrayCacheByTimestamp(int64(100)))
				ex.SetBalanceEntry(fmt.Sprintf("account-%d", i%3), "BTC", i)
				if i%4 == 0 {
					ex.DeleteTrades(symbol)
				}
			}
		}(w)
	}

	for r := 0; r < readers; r++ {
		go func() {
			defer wg.Done()
			for i := 0; i < iterations; i++ {
				symbol := symbols[i%len(symbols)]
				timeframe := timeframes[i%len(timeframes)]
				_ = ex.GetTrades(symbol)
				_ = ex.TradesSnapshot()
				_ = ex.GetOhlcvsEntry(symbol, timeframe)
				_ = ex.OhlcvsSnapshot()
				_ = ex.GetBalanceEntry("account-0", "BTC")
				_ = ex.BalanceSnapshot()
			}
		}()
	}

	wg.Wait()
}
