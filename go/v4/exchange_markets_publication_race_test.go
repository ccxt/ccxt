package ccxt

import (
	"fmt"
	"sync"
	"testing"
)

// TestMarketPublicationConcurrent exercises the COW market/currency publication
// helpers. Readers load the current table and index it; writers swap a fresh
// table. The table contents are immutable after publication, so the accessors
// only need to serialize the field load/swap. Run with -race.
func TestMarketPublicationConcurrent(t *testing.T) {
	ex := &BaseExchange{}
	const writers = 4
	const readers = 8
	const iterations = 200

	var wg sync.WaitGroup
	wg.Add(writers + readers)
	for w := 0; w < writers; w++ {
		go func(w int) {
			defer wg.Done()
			for i := 0; i < iterations; i++ {
				key := fmt.Sprintf("market-%d-%d", w, i)
				ex.SetMarketsValue(map[string]any{key: map[string]any{"symbol": key}})
				ex.AddMarketsEntry(key, map[string]any{"symbol": key})
				ex.SetCurrenciesValue(map[string]any{"BTC": map[string]any{"code": "BTC"}})
				ex.AddCurrenciesEntry("BTC", map[string]any{"code": "BTC"})
			}
		}(w)
	}
	for r := 0; r < readers; r++ {
		go func() {
			defer wg.Done()
			for i := 0; i < iterations; i++ {
				markets := ex.GetMarketsTable()
				for _, market := range markets {
					_ = market
				}
				_ = ex.GetMarketsByIdTable()
				currencies := ex.GetCurrenciesTable()
				for _, currency := range currencies {
					_ = currency
				}
				_ = ex.GetCurrenciesByIdTable()
			}
		}()
	}
	wg.Wait()
}
