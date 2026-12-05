package ccxt

import "testing"

func TestOrderCacheTypedLocalPreservesStorage(t *testing.T) {
	for _, nested := range []bool{false, true} {
		var original any = NewArrayCache(10)
		if nested {
			original = NewArrayCacheBySymbolById(10)
		}
		original.(Appender).Append(map[string]any{"symbol": "BTC/USDT", "id": "old"})
		cache := AsArrayCacheBySymbolById(original)
		cache.Clear()
		cache.Append(map[string]any{"symbol": "BTC/USDT", "id": "new"})
		cache.Append(map[string]any{"symbol": "BTC/USDT", "id": "new"})
		rows := AsArrayCache(original).ToArray()
		if len(rows) != 1 || SafeValue(rows[0], "id", nil) != "new" {
			t.Fatalf("nested=%v: original cache did not see the snapshot replacement: %v", nested, rows)
		}
		want := int64(2)
		if nested {
			want = 1
			if cache != original {
				t.Fatal("concrete order cache was replaced")
			}
		}
		if got := cache.GetLimit("BTC/USDT", nil); got == nil || *got != want {
			t.Fatalf("nested=%v: update-counting mode changed: got %v, want %d", nested, got, want)
		}
	}
}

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
