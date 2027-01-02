package ccxt

import (
	"runtime"
	"testing"
	"time"
)

func TestArrayCacheDiscardedCachesDoNotLeakGoroutines(t *testing.T) {
	settle := func() int {
		for i := 0; i < 3; i++ {
			runtime.GC()
			time.Sleep(10 * time.Millisecond)
		}
		return runtime.NumGoroutine()
	}
	before := settle()
	for i := 0; i < 1000; i++ {
		NewArrayCache(8).Append(map[string]any{"symbol": "A", "id": "1"})
		NewArrayCacheBySymbolById(8).Append(map[string]any{"symbol": "A", "id": "1"})
		NewArrayCacheByOutcomeById(8).Append(map[string]any{"outcome": "A", "id": "1"})
		NewArrayCacheBySymbolBySide().Append(map[string]any{"symbol": "A", "side": "long"})
		NewArrayCacheByTimestamp(8).Append([]any{int64(i), 1.0})
	}
	if after := settle(); after-before > 10 {
		t.Fatalf("discarded caches leaked goroutines: %d before, %d after", before, after)
	}
}

func TestArrayCacheOperationPanicReachesCallerAndUnlocks(t *testing.T) {
	cache := NewArrayCache(8)
	if recoverPanic(func() { cache.submit(func() { panic("boom") }) }) == nil {
		t.Fatal("panic inside a cache operation was not propagated to the caller")
	}
	done := make(chan struct{})
	go func() { cache.Append(map[string]any{"symbol": "A", "id": "1"}); cache.GetLimit(nil, nil); close(done) }()
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("cache stayed locked after a panicking operation")
	}
	if got := len(cache.ToArray()); got != 1 {
		t.Fatalf("cache unusable after panic: %d rows", got)
	}
}
