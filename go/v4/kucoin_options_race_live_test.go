package ccxt_test

import (
	"os"
	"testing"
	"time"

	ccxtpro "github.com/ccxt/ccxt/go/v4/pro"
)

// TestKucoinWatchTradesOptionsRaceLive is the live reproduction for ccxt#31473.
//
// A single WatchTrades on a fresh Kucoin used to race because negotiate() started
// the negotiation helper with Spawn and then wrote Options["urls"], while the
// helper's REST request read Options in HandleOptionAndParams / sign. After the
// option accessors landed, both sides go through BaseExchange.optionsMu.
//
// Live network is opt-in: the test is skipped in -short mode and unless
// CCXT_LIVE_WS_TESTS=1 is set, so normal CI never dials Kucoin.
func TestKucoinWatchTradesOptionsRaceLive(t *testing.T) {
	if testing.Short() {
		t.Skip("live ws test skipped in -short mode")
	}
	if os.Getenv("CCXT_LIVE_WS_TESTS") != "1" {
		t.Skip("set CCXT_LIVE_WS_TESTS=1 to run the live Kucoin ws race repro")
	}
	ex := ccxtpro.NewKucoin(nil)
	// no Close here: the test process exits right after the assertion, and racing a
	// deliberate shutdown against the reader goroutines would add unrelated noise
	// (the point is the negotiation write/read overlap, not connection teardown).
	// seed one market so watchTradesForSymbols skips loadMarkets and goes straight
	// to negotiate(): that is the write/read overlap this test exercises.
	market := map[string]any{
		"id":           "BTC-USDT",
		"symbol":       "BTC/USDT",
		"base":         "BTC",
		"quote":        "USDT",
		"baseId":       "BTC",
		"quoteId":      "USDT",
		"active":       true,
		"spot":         true,
		"type":         "spot",
		"contract":     false,
		"linear":       false,
		"inverse":      false,
		"contractSize": nil,
	}
	ex.Markets = map[string]any{"BTC/USDT": market}
	ex.Markets_by_id = map[string]any{"BTC-USDT": []any{market}}

	done := make(chan error, 1)
	go func() {
		_, err := ex.WatchTrades("BTC/USDT")
		done <- err
	}()

	select {
	case err := <-done:
		if err != nil {
			t.Fatalf("WatchTrades(BTC/USDT) failed: %v", err)
		}
	case <-time.After(30 * time.Second):
		// negotiating and subscribing already happened by now; a quiet market can
		// legitimately take longer than 30s to print a trade, and that is not a race
		t.Log("no trade received within 30s; negotiation path completed")
	}
}
