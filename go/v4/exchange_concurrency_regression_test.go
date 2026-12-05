package ccxt

import (
	"fmt"
	"sync"
	"sync/atomic"
	"testing"
)

// TestNextNonceConcurrent exercises the nonce counter from many goroutines.
// IncrementingNonce calls nextNonce from every signed request, so the
// lastNonce/lastNonceSet read-modify-write must be serialized by the request
// book lock (ccxt#31228). Run with -race; the test also asserts the returned
// nonces are unique.
func TestNextNonceConcurrent(t *testing.T) {
	exchange := &BaseExchange{Options: map[string]any{}}

	const goroutines = 32
	const perGoroutine = 500
	total := goroutines * perGoroutine

	nonces := make([]int64, total)
	var next atomic.Int64
	var wg sync.WaitGroup
	wg.Add(goroutines)
	for i := 0; i < goroutines; i++ {
		go func() {
			defer wg.Done()
			for j := 0; j < perGoroutine; j++ {
				nonces[next.Add(1)-1] = exchange.nextNonce(0)
			}
		}()
	}
	wg.Wait()

	seen := make(map[int64]struct{}, total)
	for _, nonce := range nonces {
		if nonce <= 0 {
			t.Fatalf("non-positive nonce %d", nonce)
		}
		if _, ok := seen[nonce]; ok {
			t.Fatalf("duplicate nonce %d", nonce)
		}
		seen[nonce] = struct{}{}
	}
	if len(seen) != total {
		t.Fatalf("got %d unique nonces, want %d", len(seen), total)
	}
}

// TestWsBackoffStateConcurrent exercises the per-url reconnect state from many
// goroutines. Two concurrent first dials on one exchange reach
// CalculateWsBackoffDelay together; the map read/write must share wsBackoffMu.
// Run with -race; the assertions also catch lost updates: exactly one caller
// may observe the first attempt (delay 0) per URL.
func TestWsBackoffStateConcurrent(t *testing.T) {
	exchange := &BaseExchange{Options: map[string]any{}}

	const goroutines = 32
	const perGoroutine = 100

	var zeros atomic.Int64
	var wg sync.WaitGroup
	wg.Add(goroutines)
	for i := 0; i < goroutines; i++ {
		go func() {
			defer wg.Done()
			for j := 0; j < perGoroutine; j++ {
				if exchange.CalculateWsBackoffDelay("wss://example.invalid") == 0 {
					zeros.Add(1)
				}
			}
		}()
	}
	wg.Wait()

	if got := zeros.Load(); got != 1 {
		t.Fatalf("got %d first-attempt delays, want exactly 1 (lost/duplicated backoff state)", got)
	}
}

// TestWsHandlerDispatchConcurrent exercises the lazy first-frame handler
// assignment. Two connections can deliver their first frame at the same time;
// the wsHandler function-pointer write must be published with sync.Once.
// Run with -race.
func TestWsHandlerDispatchConcurrent(t *testing.T) {
	exchange := &BaseExchange{}

	const goroutines = 32
	var wg sync.WaitGroup
	wg.Add(goroutines)
	for i := 0; i < goroutines; i++ {
		go func() {
			defer wg.Done()
			exchange.WsDispatch(nil, map[string]any{})
		}()
	}
	wg.Wait()
}

// TestClientStateConcurrent exercises the client's last-error and connected
// flags from the read/close/timeout goroutines and from user goroutines. The
// getters and setters must share stateMu. Run with -race.
func TestClientStateConcurrent(t *testing.T) {
	client := NewClient("wss://example.invalid", nil, nil, nil, nil)

	const writers = 8
	const readers = 8
	const iterations = 200

	var wg sync.WaitGroup
	wg.Add(writers + readers)
	for w := 0; w < writers; w++ {
		go func(w int) {
			defer wg.Done()
			for i := 0; i < iterations; i++ {
				client.SetError(fmt.Errorf("writer %d iteration %d", w, i))
				client.SetIsConnected((w+i)%2 == 0)
			}
		}(w)
	}
	for r := 0; r < readers; r++ {
		go func() {
			defer wg.Done()
			for i := 0; i < iterations; i++ {
				_ = client.GetError()
				_ = client.GetIsConnected()
			}
		}()
	}
	wg.Wait()
}

// TestNextRequestIdConcurrent exercises the request-id counter from many
// goroutines. NextRequestId lazily creates and read-modify-writes requestIds;
// the request book lock (ccxt#31228) serializes the counter. Run with -race.
func TestNextRequestIdConcurrent(t *testing.T) {
	exchange := &BaseExchange{Options: map[string]any{}}

	const goroutines = 32
	const perGoroutine = 500
	total := goroutines * perGoroutine
	ids := make([]int64, total)
	var next atomic.Int64
	var wg sync.WaitGroup
	wg.Add(goroutines)
	for i := 0; i < goroutines; i++ {
		go func() {
			defer wg.Done()
			for j := 0; j < perGoroutine; j++ {
				ids[next.Add(1)-1] = exchange.NextRequestId("test")
			}
		}()
	}
	wg.Wait()

	seen := make(map[int64]struct{}, total)
	for _, id := range ids {
		if id <= 0 {
			t.Fatalf("non-positive request id %d", id)
		}
		if _, ok := seen[id]; ok {
			t.Fatalf("duplicate request id %d", id)
		}
		seen[id] = struct{}{}
	}
}
