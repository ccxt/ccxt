package ccxt

import (
	"sync"
	"testing"
)

func runCacheReadWriteRace(t *testing.T, cache concurrentCache, initial any, makeRow func(float64) any, readKeys []string, verify func(map[string]any) bool) {
	t.Helper()
	cache.Append(initial)
	var wg sync.WaitGroup
	stop := make(chan struct{})
	wg.Add(1)
	go func() {
		defer wg.Done()
		for {
			select {
			case <-stop:
				return
			default:
			}
			for _, item := range cache.ToArray() {
				if m, ok := item.(map[string]any); ok {
					for _, k := range readKeys {
						_ = m[k]
					}
				}
			}
		}
	}()
	const iterations = 10000
	for i := 1; i <= iterations; i++ {
		cache.Append(makeRow(float64(i)))
	}
	close(stop)
	wg.Wait()
	data := cache.ToArray()
	if len(data) != 1 {
		t.Fatalf("expected 1 cached item, got %d", len(data))
	}
	if last := data[0].(map[string]any); !verify(last) {
		t.Fatalf("expected the latest update to win, got %v", last)
	}
}

func TestArrayCacheBySymbolByIdConcurrentReadWrite(t *testing.T) {
	makeOrder := func(status string, filled float64) map[string]any {
		return map[string]any{"symbol": "ETH/USDT", "id": "46049155060", "status": status, "filled": filled}
	}
	runCacheReadWriteRace(t, NewArrayCacheBySymbolById(), makeOrder("open", 0),
		func(v float64) any { return makeOrder("closed", v) },
		[]string{"status", "filled"},
		func(m map[string]any) bool { return m["status"] == "closed" && m["filled"] == 10000.0 })
}

func TestArrayCacheBySymbolBySideConcurrentReadWrite(t *testing.T) {
	makePos := func(c float64) any {
		return map[string]any{"symbol": "ETH/USDT:USDT", "side": "long", "contracts": c}
	}
	runCacheReadWriteRace(t, NewArrayCacheBySymbolBySide(), makePos(0), makePos,
		[]string{"contracts"},
		func(m map[string]any) bool { return m["contracts"] == 10000.0 })
}
