package ccxt

import (
	"fmt"
	"reflect"
	"strconv"
	"sync"
	"testing"
)

// Pins the Cache.ts counter split (#29869 / kroitor on #29895):
// newUpdatesBySymbol is an int count; seenUpdatesBySymbol holds distinct ids/sides.
// GetLimit reads the int. Do not call GetLimit in the middle of a window you still
// want to accumulate — it flags a deferred reset, same as TS.

func TestArrayCacheSeenUpdatesBySymbolById(t *testing.T) {
	cache := NewArrayCacheBySymbolById(nil)
	symbol := "BTC/USDT"
	cache.Append(map[string]any{"symbol": symbol, "id": "1", "price": 1})
	cache.Append(map[string]any{"symbol": symbol, "id": "1", "price": 2})
	if cache.newUpdatesBySymbol[symbol] != 1 {
		t.Fatalf("same id twice: newUpdatesBySymbol = %d, want 1", cache.newUpdatesBySymbol[symbol])
	}
	if cache.seenUpdatesBySymbol[symbol] == nil || cache.seenUpdatesBySymbol[symbol].Size() != 1 {
		t.Fatalf("seenUpdatesBySymbol should hold one distinct id")
	}
	cache.Append(map[string]any{"symbol": symbol, "id": "2", "price": 3})
	if cache.newUpdatesBySymbol[symbol] != 2 {
		t.Fatalf("two ids: newUpdatesBySymbol = %d, want 2", cache.newUpdatesBySymbol[symbol])
	}
	if got := cache.GetLimit(symbol, nil); got == nil || *got != 2 {
		t.Fatalf("two ids: GetLimit = %v, want 2", got)
	}
	// deferred reset: next append of an already-seen id starts a new window of 1
	cache.Append(map[string]any{"symbol": symbol, "id": "1", "price": 4})
	if got := cache.GetLimit(symbol, nil); got == nil || *got != 1 {
		t.Fatalf("after getLimit reset + same id: GetLimit = %v, want 1", got)
	}
}

func TestArrayCachePlainIncrementsEveryAppend(t *testing.T) {
	cache := NewArrayCache(nil)
	symbol := "ETH/USDT"
	cache.Append(map[string]any{"symbol": symbol, "price": 1})
	cache.Append(map[string]any{"symbol": symbol, "price": 2})
	if got := cache.GetLimit(symbol, nil); got == nil || *got != 2 {
		t.Fatalf("plain ArrayCache counts every append: GetLimit = %v, want 2", got)
	}
	if cache.seenUpdatesBySymbol[symbol] != nil {
		t.Fatalf("plain ArrayCache must not populate seenUpdatesBySymbol")
	}
}

func TestArrayCacheSeenUpdatesBySymbolBySide(t *testing.T) {
	cache := NewArrayCacheBySymbolBySide()
	symbol := "BTC/USDT"
	cache.Append(map[string]any{"symbol": symbol, "side": "long", "contracts": 1})
	cache.Append(map[string]any{"symbol": symbol, "side": "long", "contracts": 2})
	if cache.newUpdatesBySymbol[symbol] != 1 {
		t.Fatalf("same side twice: newUpdatesBySymbol = %d, want 1", cache.newUpdatesBySymbol[symbol])
	}
	cache.Append(map[string]any{"symbol": symbol, "side": "short", "contracts": 1})
	if got := cache.GetLimit(symbol, nil); got == nil || *got != 2 {
		t.Fatalf("two sides: GetLimit = %v, want 2", got)
	}
}

// GetLimit is typed *int64 (Cache.ts `Int`): an absent answer is nil, a count or a cap is an int64.
func TestArrayCacheGetLimitTyped(t *testing.T) {
	var limit int64 = 5
	cache := NewArrayCache(nil)
	if got := cache.GetLimit("BTC/USDT", nil); got != nil {
		t.Fatalf("unseen symbol, no limit: GetLimit = %v, want nil", *got)
	}
	if got := cache.GetLimit("BTC/USDT", &limit); got == nil || *got != 5 {
		t.Fatalf("unseen symbol: GetLimit should answer the caller's limit")
	}
	cache.Append(map[string]any{"symbol": "BTC/USDT", "price": 1})
	cache.Append(map[string]any{"symbol": "BTC/USDT", "price": 2})
	if got := cache.GetLimit("BTC/USDT", &limit); got == nil || *got != 2 {
		t.Fatalf("min(2, 5): GetLimit should be 2")
	}
	var one int64 = 1
	if got := cache.GetLimit(nil, &one); got == nil || *got != 1 {
		t.Fatalf("global min(2, 1): GetLimit should be 1")
	}
	ohlcv := NewArrayCacheByTimestamp(nil)
	if got := ohlcv.GetLimit(nil, nil); got == nil || *got != 0 {
		t.Fatalf("empty timestamp cache: GetLimit should be 0")
	}
	ohlcv.Append([]any{int64(100), 1.0})
	ohlcv.Append([]any{int64(200), 2.0})
	if got := ohlcv.GetLimit("BTC/USDT", &one); got == nil || *got != 1 {
		t.Fatalf("timestamp min(2, 1): GetLimit should be 1")
	}
	if got := ToGetsLimit([]any{}).GetLimit("BTC/USDT", nil); got != nil {
		t.Fatalf("a plain list answers the absent limit")
	}
	var seven int64 = 7
	if got := AsArrayCache([]any{}).GetLimit(nil, &seven); got == nil || *got != 7 {
		t.Fatalf("a plain list answers the caller's limit")
	}
}

// An update to an existing (key, id) row must move that row to the end, for
// non-string ids too: the scan compares the same string-normalized keys the
// Hashmap uses, so 1, int64(1), 1.5 and "1" all find their stored row.
func TestArrayCacheUpdateScanMatchesNormalizedKeys(t *testing.T) {
	for _, field := range []string{"symbol", "outcome"} {
		for _, raw := range []any{1, int64(1), 1.5, "1"} {
			var cache interface {
				Append(any)
				ToArray() []any
				GetLimit(any, *int64) *int64
			}
			if field == "outcome" {
				cache = NewArrayCacheByOutcomeById(3)
			} else {
				cache = NewArrayCacheBySymbolById(3)
			}
			first := map[string]any{field: "A", "id": raw, "retained": true}
			cache.Append(first)
			cache.Append(map[string]any{field: "B", "id": raw})
			cache.Append(map[string]any{field: "A", "id": "other"})
			// Change the wire type in both directions. Comparing raw values would
			// miss the first update, then accidentally find the original on retry.
			cache.Append(map[string]any{field: "A", "id": fmt.Sprint(raw), "updated": 1})
			if rows := cache.ToArray(); len(rows) != 3 || rows[2].(map[string]any)["updated"] != 1 {
				t.Fatalf("%s/%T: string id must move the matching row to the end: %v", field, raw, rows)
			}
			cache.Append(map[string]any{field: "A", "id": raw, "updated": 2})
			rows := cache.ToArray()
			if len(rows) != 3 {
				t.Fatalf("%s/%T: update must not evict or duplicate: %v", field, raw, rows)
			}
			if rows[0].(map[string]any)[field] != "B" || rows[1].(map[string]any)["id"] != "other" {
				t.Fatalf("%s/%T: update must move the matching row to the end: %v", field, raw, rows)
			}
			last := rows[2].(map[string]any)
			if last[field] != "A" || last["id"] != raw || last["retained"] != true || last["updated"] != 2 {
				t.Fatalf("%s/%T: update must merge into the stored fields: %v", field, raw, last)
			}
			if _, mutated := first["updated"]; mutated {
				t.Fatalf("%s/%T: merges are copy-on-write; the original map must not change", field, raw)
			}
			if got := cache.GetLimit(nil, nil); got == nil || *got != 3 {
				t.Fatalf("%s/%T: global count = %v, want 3", field, raw, got)
			}
			if got := cache.GetLimit("A", nil); got == nil || *got != 2 {
				t.Fatalf("%s/%T: symbol count = %v, want 2", field, raw, got)
			}
		}
	}
}

func TestTypedSliceBoxingAndParseJson(t *testing.T) {
	if got := AsArrayCache([]map[string]any{{"id": "1"}}).ToArray(); len(got) != 1 {
		t.Fatalf("AsArrayCache([]map[string]any): got len %d, want 1", len(got))
	}
	if got := AsArrayCache([][]any{{1.0, 2.0}}).ToArray(); len(got) != 1 {
		t.Fatalf("AsArrayCache([][]any): got len %d, want 1", len(got))
	}
	if got := listValueToTypedSlice([]string{"a", "b"}); len(got) != 2 || got[0] != "a" || got[1] != "b" {
		t.Fatalf("listValueToTypedSlice([]string): got %#v", got)
	}
	if got := listValueToTypedSlice([]int64{3, 4}); len(got) != 2 || got[0] != int64(3) {
		t.Fatalf("listValueToTypedSlice([]int64): got %#v", got)
	}
	cache := NewArrayCache(nil)
	cache.Append(map[string]any{"id": "x"})
	if got := listValueToTypedSlice(cache); len(got) != 1 {
		t.Fatalf("listValueToTypedSlice(IArrayCache): got len %d, want 1", len(got))
	}
	parsed, ok := (*BaseExchange)(nil).ParseJson(`{"n":42,"f":1.5}`).(map[string]any)
	if !ok || parsed["n"] != int64(42) || parsed["f"] != 1.5 {
		t.Fatalf("ParseJson normalized numbers: got %#v", parsed)
	}
}

func TestArrayCacheBySymbolByIdUpdateOrderAndEviction(t *testing.T) {
	for _, maxSize := range []int{1, 2, 5, 64, 1000} {
		cache := NewArrayCacheBySymbolById(maxSize)
		// Insert past 2*maxSize to exercise repeated wrap-around evictions and bucket cleanup.
		total := maxSize*2 + 3
		for i := 0; i < total; i++ {
			sym := "S" + strconv.Itoa(i) + "/USDT"
			cache.Append(map[string]any{"symbol": sym, "id": strconv.Itoa(i), "v": i, "keep": true})
		}
		rows := cache.ToArray()
		if len(rows) != maxSize {
			t.Fatalf("maxSize=%d: len=%d, want %d", maxSize, len(rows), maxSize)
		}
		if len(cache.Hashmap) != maxSize {
			t.Fatalf("maxSize=%d: hashmap buckets=%d, want %d", maxSize, len(cache.Hashmap), maxSize)
		}
		if got := cache.GetLimit(nil, nil); got == nil || *got != int64(maxSize) {
			t.Fatalf("maxSize=%d: global GetLimit=%v, want %d", maxSize, got, maxSize)
		}

		// Update newest, middle, and oldest rows without evicting or mutating prior snapshots.
		for _, idx := range []int{maxSize - 1, maxSize / 2, 0} {
			before := cache.ToArray()
			target := before[idx].(map[string]any)
			sym := target["symbol"].(string)
			id := target["id"].(string)
			origV := target["v"]
			wantV := -1 - idx
			cache.Append(map[string]any{"symbol": sym, "id": id, "v": wantV, "extra": "ok"})
			after := cache.ToArray()
			if len(after) != maxSize {
				t.Fatalf("maxSize=%d idx=%d: update changed length to %d", maxSize, idx, len(after))
			}
			if target["v"] != origV {
				t.Fatalf("maxSize=%d idx=%d: copy-on-write violated", maxSize, idx)
			}
			last := after[maxSize-1].(map[string]any)
			if last["symbol"] != sym || last["id"] != id || last["v"] != wantV || last["keep"] != true || last["extra"] != "ok" {
				t.Fatalf("maxSize=%d idx=%d: moved row mismatch: %v", maxSize, idx, last)
			}
			if maxSize > 1 && idx == 0 && after[0].(map[string]any)["id"] != before[1].(map[string]any)["id"] {
				t.Fatalf("maxSize=%d: moving oldest must shift second row to index 0", maxSize)
			}
		}

		// Clear and re-insert previously seen ids.
		cache.Clear()
		if len(cache.ToArray()) != 0 || len(cache.Hashmap) != 0 || len(cache.hashes) != 0 {
			t.Fatalf("maxSize=%d: Clear must empty data, hashmap, and hashes", maxSize)
		}
		cache.Append(map[string]any{"symbol": "BTC/USDT", "id": "0", "v": 99})
		if got := cache.ToArray(); len(got) != 1 || got[0].(map[string]any)["v"] != 99 {
			t.Fatalf("maxSize=%d: re-insert after Clear failed: %v", maxSize, got)
		}
	}
}

func TestArrayCacheBySymbolByIdEdgeCases(t *testing.T) {
	cache := NewArrayCacheBySymbolById(4)
	// Shared order id across distinct symbols and colliding symbol+id concatenations.
	cache.Append(map[string]any{"symbol": "BTC/USDT", "id": "12", "v": 1})
	cache.Append(map[string]any{"symbol": "BTC/USDT1", "id": "2", "v": 2})
	cache.Append(map[string]any{"symbol": "ETH/USDT", "id": "12", "v": 3})

	// Force a hash collision on the tail row checked first to verify exact-key disambiguation.
	cache.hashes[2] = cache.hashes[0]
	cache.Append(map[string]any{"symbol": "BTC/USDT", "id": "12", "v": 10, "a": 1, "b": 2, "c": 3, "d": 4})
	rows := cache.ToArray()
	if len(rows) != 3 || rows[0].(map[string]any)["symbol"] != "BTC/USDT1" || rows[1].(map[string]any)["symbol"] != "ETH/USDT" || rows[2].(map[string]any)["v"] != 10 || rows[2].(map[string]any)["d"] != 4 {
		t.Fatalf("collision disambiguation or larger merge failed: %v", rows)
	}

	// Remove a symbol, then update surviving rows and re-insert the removed symbol.
	cache.Remove("ETH/USDT")
	cache.Append(map[string]any{"symbol": "BTC/USDT1", "id": "2", "v": 20})
	rows = cache.ToArray()
	if len(rows) != 2 || rows[0].(map[string]any)["symbol"] != "BTC/USDT" || rows[1].(map[string]any)["v"] != 20 {
		t.Fatalf("update after Remove failed: %v", rows)
	}
	cache.Append(map[string]any{"symbol": "ETH/USDT", "id": "12", "v": 30})
	if len(cache.ToArray()) != 3 {
		t.Fatalf("re-insert after Remove failed: len=%d", len(cache.ToArray()))
	}

	// Stale Hashmap entry with no backing row leaves Data untouched without evicting.
	cache.Hashmap["SOL/USDT"] = map[string]any{"ghost": map[string]any{"symbol": "SOL/USDT", "id": "ghost", "v": 1}}
	before := cache.ToArray()
	cache.Append(map[string]any{"symbol": "SOL/USDT", "id": "ghost", "v": 2})
	if !reflect.DeepEqual(cache.ToArray(), before) {
		t.Fatalf("stale Hashmap entry must leave Data untouched")
	}

	// Desynced hashes slice falls back to direct row scanning.
	cache.hashes = nil
	cache.Append(map[string]any{"symbol": "BTC/USDT", "id": "12", "v": 11})
	rows = cache.ToArray()
	if rows[len(rows)-1].(map[string]any)["v"] != 11 {
		t.Fatalf("fallback scan failed to move row to tail: %v", rows)
	}
}

func TestArrayCacheByOutcomeByIdUpdateAndEviction(t *testing.T) {
	cache := NewArrayCacheByOutcomeById(3)
	cache.Append(map[string]any{"outcome": "yes", "id": "1", "v": 1, "keep": true})
	cache.Append(map[string]any{"outcome": "no", "id": "1", "v": 2})
	cache.Append(map[string]any{"outcome": "yes", "id": "2", "v": 3})

	// Updating oldest outcome row moves it to the end without touching the other outcome's same id.
	first := cache.ToArray()[0].(map[string]any)
	cache.Append(map[string]any{"outcome": "yes", "id": "1", "v": 10})
	rows := cache.ToArray()
	if len(rows) != 3 || rows[0].(map[string]any)["outcome"] != "no" || rows[2].(map[string]any)["v"] != 10 || rows[2].(map[string]any)["keep"] != true {
		t.Fatalf("outcome update order/merge failed: %v", rows)
	}
	if first["v"] != 1 {
		t.Fatalf("outcome merge violated copy-on-write")
	}

	// Evicting ("no", "1") cleans its empty outer bucket and decrements both scopes.
	cache.Append(map[string]any{"outcome": "maybe", "id": "3", "v": 4})
	if _, exists := cache.Hashmap["no"]; exists {
		t.Fatalf("evicted outcome bucket should be removed from Hashmap")
	}
	if got := cache.GetLimit(nil, nil); got == nil || *got != 3 {
		t.Fatalf("global GetLimit after outcome eviction = %v, want 3", got)
	}
	if got := cache.GetLimit("yes", nil); got == nil || *got != 2 {
		t.Fatalf("outcome GetLimit = %v, want 2", got)
	}
}

func TestArrayCacheBySymbolBySideUpdateOrderAndCOW(t *testing.T) {
	cache := NewArrayCacheBySymbolBySide()
	symA, symB := "BTC/USDT:USDT", "ETH/USDT:USDT"
	longSide, shortSide := "long", "short"
	cache.Append(map[string]any{"symbol": &symA, "side": &longSide, "contracts": 1, "keep": true})
	cache.Append(map[string]any{"symbol": symA, "side": shortSide, "contracts": 2})
	cache.Append(map[string]any{"symbol": symB, "side": longSide, "contracts": 3})

	snap := cache.ToArray()
	oldFirst := snap[0].(map[string]any)
	// Update oldest, middle, and newest positions with pointer and plain keys.
	cache.Append(map[string]any{"symbol": symA, "side": longSide, "contracts": 10})
	cache.Append(map[string]any{"symbol": symB, "side": &longSide, "contracts": 30})
	cache.Append(map[string]any{"symbol": &symB, "side": longSide, "contracts": 31})
	rows := cache.ToArray()
	if len(rows) != 3 {
		t.Fatalf("expected 3 positions, got %d", len(rows))
	}
	if oldFirst["contracts"] != 1 {
		t.Fatalf("BySide merge violated copy-on-write")
	}
	if rows[0].(map[string]any)["side"] != shortSide || rows[1].(map[string]any)["contracts"] != 10 || rows[1].(map[string]any)["keep"] != true || rows[2].(map[string]any)["contracts"] != 31 {
		t.Fatalf("BySide order/merge mismatch: %v", rows)
	}

	cache.Remove(symA)
	cache.Append(map[string]any{"symbol": symB, "side": longSide, "contracts": 32})
	rows = cache.ToArray()
	if len(rows) != 1 || rows[0].(map[string]any)["contracts"] != 32 {
		t.Fatalf("BySide update after Remove failed: %v", rows)
	}
}

func TestArrayCacheConcurrentUpdateEvictAndRemoveRace(t *testing.T) {
	byId := NewArrayCacheBySymbolById(32)
	byOutcome := NewArrayCacheByOutcomeById(32)
	bySide := NewArrayCacheBySymbolBySide()

	stop := make(chan struct{})
	var wg sync.WaitGroup
	readAll := func(toArray func() []any, getLimit func(any, *int64) *int64) {
		defer wg.Done()
		for {
			select {
			case <-stop:
				return
			default:
			}
			for _, item := range toArray() {
				if m, ok := item.(map[string]any); ok {
					for _, v := range m {
						_ = v
					}
				}
			}
			_ = getLimit(nil, nil)
			_ = getLimit("S0/USDT", nil)
		}
	}
	wg.Add(3)
	go readAll(byId.ToArray, byId.GetLimit)
	go readAll(byOutcome.ToArray, byOutcome.GetLimit)
	go readAll(bySide.ToArray, bySide.GetLimit)

	for i := 0; i < 1500; i++ {
		sym := "S" + strconv.Itoa(i%6) + "/USDT"
		id := strconv.Itoa(i % 48)
		byId.Append(map[string]any{"symbol": sym, "id": id, "v": i, "status": "open"})
		byId.Append(map[string]any{"symbol": sym, "id": id, "v": i + 1})
		byOutcome.Append(map[string]any{"outcome": sym, "id": id, "v": i})
		side := "long"
		if i%2 == 1 {
			side = "short"
		}
		bySide.Append(map[string]any{"symbol": sym, "side": side, "contracts": i})
		if i%200 == 199 {
			byId.Remove("S5/USDT")
			bySide.Remove("S5/USDT")
		}
		if i%500 == 499 {
			byId.Clear()
			byOutcome.Clear()
			bySide.Clear()
		}
	}
	close(stop)
	wg.Wait()
}
