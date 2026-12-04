package ccxtpro

import (
	"sync"
	"testing"
	"time"

	ccxt "github.com/ccxt/ccxt/go/v4"
)

// These tests exercise the Kucoin pro client's public negotiation path under
// the race detector. They deliberately do not call LoadMarkets first: a fresh
// client plus one public subscription is the smallest shape that reaches
// negotiateBody while the spawned helper's PublicPostBulletPublic REST call is
// reading the exchange-wide Options map.
//
// Run with:
//
//	go test -race -count=1 -run 'TestKucoinOptionsRace' -v ./pro
//
// The timeout bounds a live venue; it is not a synchronization point.

const kucoinOptionsRaceTimeout = 60 * time.Second

// TestKucoinOptionsRaceSingleWatchTrades is the single-subscription repro. On
// the pre-fix client it reports a write at pro/kucoin.go negotiateBody and a
// read in the REST pipeline's fetch2Body. With client-owned negotiation state
// it completes without a race report.
func TestKucoinOptionsRaceSingleWatchTrades(t *testing.T) {
	k := NewKucoin(nil)
	result := make(chan error, 1)
	go func() {
		_, err := k.WatchTrades("BTC/USDT")
		result <- err
	}()
	select {
	case err := <-result:
		if err != nil {
			t.Fatalf("WatchTrades(BTC/USDT): %v", err)
		}
	case <-time.After(kucoinOptionsRaceTimeout):
		t.Fatalf("WatchTrades(BTC/USDT) delivered nothing within %s", kucoinOptionsRaceTimeout)
	}
}

// TestKucoinOptionsRaceConcurrentSubscriptions starts trade, order-book and
// ticker subscriptions on one client. All three reach negotiateBody before the
// first negotiation resolves, so the pre-fix client races on the shared
// Options["urls"] cache as well as against the helper's REST read. With
// client-owned state the negotiations share one guarded future and the
// subscriptions complete without a race report.
//
// Markets are loaded once up front so the concurrent calls do not also race
// the base exchange's market publication, and the order book uses the venue's
// depth-5 channel so it does not start the separate incremental-snapshot
// loader. Both are outside this fix's Options scope.
func TestKucoinOptionsRaceConcurrentSubscriptions(t *testing.T) {
	k := NewKucoin(nil)
	if _, err := k.LoadMarkets(); err != nil {
		t.Fatalf("LoadMarkets: %v", err)
	}
	var wg sync.WaitGroup
	errs := make(chan error, 3)
	start := func(name string, watch func() error) {
		defer wg.Done()
		if err := watch(); err != nil {
			errs <- &kucoinOptionsRaceError{name: name, err: err}
		}
	}
	wg.Add(3)
	go start("WatchTrades(BTC/USDT)", func() error {
		_, err := k.WatchTrades("BTC/USDT")
		return err
	})
	go start("WatchOrderBook(BTC/USDT)", func() error {
		_, err := k.WatchOrderBook("BTC/USDT", ccxt.WithWatchOrderBookLimit(5))
		return err
	})
	go start("WatchTicker(BTC/USDT)", func() error {
		_, err := k.WatchTicker("BTC/USDT")
		return err
	})

	done := make(chan struct{})
	go func() {
		wg.Wait()
		close(done)
	}()
	select {
	case <-done:
	case <-time.After(kucoinOptionsRaceTimeout):
		t.Fatalf("concurrent subscriptions did not all deliver within %s", kucoinOptionsRaceTimeout)
	}
	close(errs)
	for err := range errs {
		t.Error(err)
	}
}

type kucoinOptionsRaceError struct {
	name string
	err  error
}

func (e *kucoinOptionsRaceError) Error() string { return e.name + ": " + e.err.Error() }
func (e *kucoinOptionsRaceError) Unwrap() error { return e.err }

// TestKucoinOptionsRaceOrderBookLimitsStayOutOfOptions is the local half of the
// regression: the public order-book subscription handler must not publish its
// per-symbol depth cache through Options, which the REST pipeline reads from
// the negotiation helper's goroutine. It is deterministic and needs no venue;
// the live concurrent test above covers the same state through the wire.
func TestKucoinOptionsRaceOrderBookLimitsStayOutOfOptions(t *testing.T) {
	k := NewKucoin(nil)
	k.HandleOrderBookSubscription(nil, map[string]any{}, map[string]any{
		"symbols": []any{"BTC/USDT"},
		"limit":   int64(20),
	})
	if _, ok := k.Options["orderBookLimits"]; ok {
		t.Fatal("HandleOrderBookSubscription wrote orderBookLimits into the shared Options map")
	}
}
