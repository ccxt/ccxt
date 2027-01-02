package ccxt

import (
	"fmt"
	"reflect"
	"runtime"
	"strconv"
	"sync"
	"testing"
)

type concurrentCache interface {
	Append(any)
	GetLimit(any, *int64) *int64
	Clear()
	ToArray() []any
}

type concurrentCacheCase struct {
	name     string
	cache    concurrentCache
	row      func(int) any
	validate func() string
}

func concurrentCacheCases() []concurrentCacheCase {
	makeCase := func(name string, cache concurrentCache, inner *ArrayCache, field, key string) concurrentCacheCase {
		return concurrentCacheCase{
			name: name, cache: cache,
			row: func(i int) any { return map[string]any{field: "A", key: strconv.Itoa(i % 8), "value": i} },
			validate: func() string {
				out := ""
				inner.submit(func() { out = validateArrayCache(inner, field, key) })
				return out
			},
		}
	}
	plain, byId, byOutcome, bySide := NewArrayCache(8), NewArrayCacheBySymbolById(8), NewArrayCacheByOutcomeById(8), NewArrayCacheBySymbolBySide()
	return []concurrentCacheCase{
		makeCase("plain", plain, plain, "symbol", "id"),
		makeCase("id", byId, byId.ArrayCache, "symbol", "id"),
		makeCase("outcome", byOutcome, byOutcome.ArrayCache, "outcome", "id"),
		makeCase("side", bySide, bySide.ArrayCache, "symbol", "side"),
		timestampCase(),
	}
}

func validateArrayCache(inner *ArrayCache, field, key string) string {
	indexed := 0
	for _, bucket := range inner.Hashmap {
		indexed += len(bucket)
	}
	if len(inner.Data) != indexed {
		return fmt.Sprintf("clear exposed mismatched rows/index: %d/%d", len(inner.Data), indexed)
	}
	for _, row := range inner.Data {
		m := row.(map[string]any)
		if stored, found := inner.Hashmap[cacheKeyOf(m, field)][cacheKeyOf(m, key)]; !found || !reflect.DeepEqual(stored, row) {
			return "clear left an orphaned or stale row"
		}
	}
	return ""
}

func timestampCase() concurrentCacheCase {
	ts := NewArrayCacheByTimestamp(8)
	return concurrentCacheCase{
		name: "timestamp", cache: ts,
		row: func(i int) any { return []any{i % 8, i} },
		validate: func() string {
			out := ""
			ts.submit(func() { out = validateTs(ts) })
			return out
		},
	}
}

func validateTs(timestamp *ArrayCacheByTimestamp) string {
	if len(timestamp.Data) != len(timestamp.Hashmap) {
		return "timestamp clear exposed mismatched rows/index"
	}
	for _, row := range timestamp.Data {
		ts, _ := cacheTimestampOf(row)
		if stored, found := timestamp.Hashmap[ts]; !found || !reflect.DeepEqual(stored, row) {
			return "timestamp clear left an orphaned or stale row"
		}
	}
	return ""
}

func runCacheWorkers(workers ...func()) {
	var joined sync.WaitGroup
	start := make(chan struct{})
	for _, work := range workers {
		joined.Add(1)
		go func() { defer joined.Done(); <-start; work() }()
	}
	close(start)
	joined.Wait()
}

func forEachConcurrentCache(t *testing.T, fn func(*testing.T, concurrentCacheCase)) {
	t.Helper()
	for _, tc := range concurrentCacheCases() {
		t.Run(tc.name, func(t *testing.T) { fn(t, tc) })
	}
}

func TestArrayCacheConcurrentPolling(t *testing.T) {
	forEachConcurrentCache(t, func(t *testing.T, test concurrentCacheCase) {
		runCacheWorkers(
			func() {
				for i := 0; i < 2000; i++ {
					test.cache.Append(test.row(i))
					runtime.Gosched()
				}
			},
			func() {
				for i := 0; i < 2000; i++ {
					for _, symbol := range []any{nil, "A", "unknown"} {
						if got := test.cache.GetLimit(symbol, nil); got != nil && (*got < 0 || *got > 2000) {
							t.Errorf("invalid concurrent update count: %v", *got)
							return
						}
					}
					runtime.Gosched()
				}
			},
			func() {
				for i := 0; i < 2000; i++ {
					if len(test.cache.ToArray()) > 8 {
						t.Error("concurrent append exceeded the retained key count")
						return
					}
					runtime.Gosched()
				}
			},
		)
		if err := test.validate(); err != "" {
			t.Fatal(err)
		}
	})
}

func TestArrayCacheClearIsAtomic(t *testing.T) {
	forEachConcurrentCache(t, func(t *testing.T, test concurrentCacheCase) {
		for i := 0; i < 8; i++ {
			test.cache.Append(test.row(i))
		}
		runLoop := func(step func(int)) func() {
			return func() {
				for i := 0; i < 4000; i++ {
					step(i)
					runtime.Gosched()
				}
			}
		}
		validateLoop := func(op func(int)) func() {
			return func() {
				for i := 0; i < 4000; i++ {
					op(i)
					if err := test.validate(); err != "" {
						t.Error(err)
						return
					}
					runtime.Gosched()
				}
			}
		}
		runCacheWorkers(
			validateLoop(func(i int) { test.cache.Append(test.row(i)) }),
			validateLoop(func(int) { test.cache.Clear() }),
			runLoop(func(int) { test.cache.GetLimit(nil, nil); test.cache.GetLimit("A", nil) }),
		)
		test.cache.Clear()
		if len(test.cache.ToArray()) != 0 || *test.cache.GetLimit(nil, nil) != 0 {
			t.Fatal("final clear must reset both storage and counters")
		}
	})
}

func TestArrayCacheLockedPollingPreservesDeferredReset(t *testing.T) {
	forEachConcurrentCache(t, func(t *testing.T, test concurrentCacheCase) {
		checkLimits := func(want int64, msg string) {
			if *test.cache.GetLimit(nil, nil) != want || *test.cache.GetLimit("A", nil) != want {
				t.Fatal(msg)
			}
		}
		test.cache.Append(test.row(0))
		test.cache.Append(test.row(1))
		checkLimits(2, "polling must defer reset until the next append")
		checkLimits(2, "polling must defer reset until the next append")
		test.cache.Append(test.row(1))
		checkLimits(1, "append must consume the pending resets")
		test.cache.Clear()
		if len(test.cache.ToArray()) != 0 || *test.cache.GetLimit(nil, nil) != 0 {
			t.Fatal("clear must reset cache and counters")
		}
		test.cache.Append(test.row(0))
		checkLimits(1, "append after clear must start fresh")
	})
}
