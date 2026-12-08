package ccxt

import (
	"fmt"
	"sync"
	"testing"
)

// ---------------------------------------------------------------------------
// Regression tests for the option-dictionary ownership fix.
//
// Options is read on request paths (HandleOptionAndParams, ws client
// construction, request headers) and written by runtime caches (Kucoin's
// negotiated-url map, request ids, order-book limits). Before the accessors in
// exchange_options.go, those bare map reads and writes raced and produced the
// "concurrent map read and map write" fatal reported in ccxt#31473.
//
// These tests are deterministic: every goroutine hammers the same exchange
// object through the public accessors, so `go test -race` reports any bare map
// access that sneaks back in.
// ---------------------------------------------------------------------------

func TestOptionsAccessorsConcurrentReadWrite(t *testing.T) {
	ex := &BaseExchange{}
	ex.SetOption("urls", map[string]any{"public": "wss://example.invalid"})
	ex.SetOption("requestId", int64(0))

	const writers = 4
	const readers = 4
	const iterations = 2000

	stop := make(chan struct{})
	var writersWG sync.WaitGroup
	var readersWG sync.WaitGroup

	for r := 0; r < readers; r++ {
		readersWG.Add(1)
		go func() {
			defer readersWG.Done()
			for {
				select {
				case <-stop:
					return
				default:
				}
				_ = ex.GetOption("requestId", 0)
				_ = ex.GetOption("missing", "fallback")
				_ = ex.GetOptionDict("urls", map[string]any{})
				_ = ex.GetOptionsSnapshot()
			}
		}()
	}

	for w := 0; w < writers; w++ {
		writersWG.Add(1)
		go func(worker int) {
			defer writersWG.Done()
			key := fmt.Sprintf("key-%d", worker)
			for i := 0; i < iterations; i++ {
				ex.SetOption(key, i)
				ex.SetOption("requestId", int64(i))
				ex.SetOption("urls", map[string]any{"public": fmt.Sprintf("wss://example.invalid/%d", i)})
				if i%3 == 0 {
					ex.DeleteOption(key)
				}
				ex.ExtendExchangeOptions(map[string]any{"extended": i})
			}
		}(w)
	}

	writersWG.Wait()
	close(stop)
	readersWG.Wait()

	if got := ex.GetOption("extended"); got != iterations-1 {
		t.Fatalf("expected the last extended value %d, got %v", iterations-1, got)
	}
}

func TestOptionDictReturnsShallowCopy(t *testing.T) {
	ex := &BaseExchange{}
	original := map[string]any{"public": "wss://original.invalid"}
	ex.SetOption("urls", original)

	copied := ex.GetOptionDict("urls", map[string]any{})
	copied["public"] = "wss://mutated.invalid"
	copied["private"] = "wss://private.invalid"

	if got := ex.GetOption("urls").(map[string]any)["public"]; got != "wss://original.invalid" {
		t.Fatalf("GetOptionDict returned an aliased map: source option changed to %v", got)
	}
	if _, ok := ex.GetOptionDict("urls", map[string]any{})["private"]; ok {
		t.Fatal("GetOptionDict copy leaked a new key back into the option")
	}

	defaultDict := map[string]any{"fallback": true}
	copiedDefault := ex.GetOptionDict("absent", defaultDict)
	copiedDefault["fallback"] = false
	if defaultDict["fallback"] != true {
		t.Fatal("GetOptionDict mutated the caller's default dictionary")
	}
}

func TestOptionsSnapshotIsStableAcrossWrites(t *testing.T) {
	ex := &BaseExchange{}
	ex.SetOption("requestId", int64(1))

	snapshot := ex.GetOptionsSnapshot()
	ex.SetOption("requestId", int64(99))

	if got := snapshot["requestId"]; got != int64(1) {
		t.Fatalf("a published snapshot changed after a later write: requestId = %v", got)
	}
	if got := ex.GetOption("requestId"); got != int64(99) {
		t.Fatalf("write did not publish: requestId = %v", got)
	}

	// The public getter returns a copy so a user cannot mutate the published table.
	copied := ex.GetOptions()
	copied["requestId"] = int64(100)
	if got := ex.GetOption("requestId"); got != int64(99) {
		t.Fatalf("GetOptions leaked a mutation back into Options: requestId = %v", got)
	}
}
