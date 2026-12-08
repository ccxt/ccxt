package ccxt_test

import (
	"fmt"
	"sync"
	"testing"

	ccxtpro "github.com/ccxt/ccxt/go/v4/pro"
)

// TestKucoinOptionsAccessorsConcurrent drives the generated Kucoin option
// writers alongside the generated option readers. The generated file must route
// all of them through BaseExchange.GetOption/SetOption; a direct map index here
// is a -race failure.
func TestKucoinOptionsAccessorsConcurrent(t *testing.T) {
	ex := ccxtpro.NewKucoin(nil)
	const writers = 8
	const readers = 8
	const iterations = 200
	var wg sync.WaitGroup
	wg.Add(writers + readers)
	for w := 0; w < writers; w++ {
		go func(w int) {
			defer wg.Done()
			for i := 0; i < iterations; i++ {
				_ = ex.RequestId()
				ex.SetOption(fmt.Sprintf("kucoin-%d", w), i)
			}
		}(w)
	}
	for r := 0; r < readers; r++ {
		go func() {
			defer wg.Done()
			for i := 0; i < iterations; i++ {
				_ = ex.GetOption("urls")
				_ = ex.GetOptionDict("orderBookLimits", map[string]any{})
				_ = ex.GetOptionsSnapshot()
			}
		}()
	}
	wg.Wait()
}

// TestBinanceStreamOptionsConcurrent reproduces the private Binance Stream/Options
// crash against the generated pro/binance.go. Stream allocates a stream index and
// updates nested option dictionaries; all of those writes must be copy-on-write.
func TestBinanceStreamOptionsConcurrent(t *testing.T) {
	ex := ccxtpro.NewBinance(nil)
	ex.SetOption("streamLimits", map[string]any{"spot": int64(8)})
	ex.SetOption("subscriptionLimitByStream", map[string]any{"spot": int64(1000)})
	const goroutines = 32
	var wg sync.WaitGroup
	wg.Add(goroutines)
	for i := 0; i < goroutines; i++ {
		go func(i int) {
			defer wg.Done()
			hash := fmt.Sprintf("hash-%d", i)
			_ = ex.Stream("spot", &hash, 1)
		}(i)
	}
	wg.Wait()
}
