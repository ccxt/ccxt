package ccxt

import (
	"fmt"
	"testing"
)

func assertCacheLimit(t *testing.T, label string, got *int64, want int64) {
	t.Helper()
	if got == nil || *got != want {
		t.Fatalf("%s: GetLimit = %v, want %d", label, got, want)
	}
}

func TestArrayCacheSeenUpdatesBySymbolById(t *testing.T) {
	cache, symbol := NewArrayCacheBySymbolById(nil), "BTC/USDT"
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
	assertCacheLimit(t, "two ids", cache.GetLimit(symbol, nil), 2)
	cache.Append(map[string]any{"symbol": symbol, "id": "1", "price": 4})
	assertCacheLimit(t, "after getLimit reset + same id", cache.GetLimit(symbol, nil), 1)
}

func TestArrayCachePlainIncrementsEveryAppend(t *testing.T) {
	cache, symbol := NewArrayCache(nil), "ETH/USDT"
	cache.Append(map[string]any{"symbol": symbol, "price": 1})
	cache.Append(map[string]any{"symbol": symbol, "price": 2})
	assertCacheLimit(t, "plain ArrayCache", cache.GetLimit(symbol, nil), 2)
	if cache.seenUpdatesBySymbol[symbol] != nil {
		t.Fatalf("plain ArrayCache must not populate seenUpdatesBySymbol")
	}
}

func TestArrayCacheSeenUpdatesBySymbolBySide(t *testing.T) {
	cache, symbol := NewArrayCacheBySymbolBySide(), "BTC/USDT"
	cache.Append(map[string]any{"symbol": symbol, "side": "long", "contracts": 1})
	cache.Append(map[string]any{"symbol": symbol, "side": "long", "contracts": 2})
	if cache.newUpdatesBySymbol[symbol] != 1 {
		t.Fatalf("same side twice: newUpdatesBySymbol = %d, want 1", cache.newUpdatesBySymbol[symbol])
	}
	cache.Append(map[string]any{"symbol": symbol, "side": "short", "contracts": 1})
	assertCacheLimit(t, "two sides", cache.GetLimit(symbol, nil), 2)
}

func TestArrayCacheGetLimitTyped(t *testing.T) {
	var limit, one, seven int64 = 5, 1, 7
	cache := NewArrayCache(nil)
	if got := cache.GetLimit("BTC/USDT", nil); got != nil {
		t.Fatalf("unseen symbol, no limit: GetLimit = %v, want nil", *got)
	}
	assertCacheLimit(t, "unseen symbol", cache.GetLimit("BTC/USDT", &limit), 5)
	cache.Append(map[string]any{"symbol": "BTC/USDT", "price": 1})
	cache.Append(map[string]any{"symbol": "BTC/USDT", "price": 2})
	assertCacheLimit(t, "min(2, 5)", cache.GetLimit("BTC/USDT", &limit), 2)
	assertCacheLimit(t, "global min(2, 1)", cache.GetLimit(nil, &one), 1)
	ohlcv := NewArrayCacheByTimestamp(nil)
	assertCacheLimit(t, "empty timestamp cache", ohlcv.GetLimit(nil, nil), 0)
	ohlcv.Append([]any{int64(100), 1.0})
	ohlcv.Append([]any{int64(200), 2.0})
	assertCacheLimit(t, "timestamp min(2, 1)", ohlcv.GetLimit("BTC/USDT", &one), 1)
	if got := ToGetsLimit([]any{}).GetLimit("BTC/USDT", nil); got != nil {
		t.Fatalf("a plain list answers the absent limit")
	}
	assertCacheLimit(t, "plain list caller limit", AsArrayCache([]any{}).GetLimit(nil, &seven), 7)
}

func TestArrayCacheUpdateScanMatchesNormalizedKeys(t *testing.T) {
	for _, field := range []string{"symbol", "outcome"} {
		for _, raw := range []any{1, int64(1), 1.5, "1"} {
			var cache concurrentCache
			if field == "outcome" {
				cache = NewArrayCacheByOutcomeById(3)
			} else {
				cache = NewArrayCacheBySymbolById(3)
			}
			first := map[string]any{field: "A", "id": raw, "retained": true}
			cache.Append(first)
			cache.Append(map[string]any{field: "B", "id": raw})
			cache.Append(map[string]any{field: "A", "id": "other"})
			cache.Append(map[string]any{field: "A", "id": fmt.Sprint(raw), "updated": 1})
			if rows := cache.ToArray(); len(rows) != 3 || rows[2].(map[string]any)["updated"] != 1 {
				t.Fatalf("%s/%T: string id must move the matching row to the end: %v", field, raw, rows)
			}
			cache.Append(map[string]any{field: "A", "id": raw, "updated": 2})
			rows := cache.ToArray()
			if len(rows) != 3 || rows[0].(map[string]any)[field] != "B" || rows[1].(map[string]any)["id"] != "other" {
				t.Fatalf("%s/%T: update must move matching row to end without evicting: %v", field, raw, rows)
			}
			if last := rows[2].(map[string]any); last[field] != "A" || last["id"] != raw || last["retained"] != true || last["updated"] != 2 {
				t.Fatalf("%s/%T: update must merge into the stored fields: %v", field, raw, last)
			}
			if _, mutated := first["updated"]; mutated {
				t.Fatalf("%s/%T: merges are copy-on-write; the original map must not change", field, raw)
			}
			assertCacheLimit(t, fmt.Sprintf("%s/%T global", field, raw), cache.GetLimit(nil, nil), 3)
			assertCacheLimit(t, fmt.Sprintf("%s/%T symbol", field, raw), cache.GetLimit("A", nil), 2)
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
	if parsed, ok := (*BaseExchange)(nil).ParseJson(`{"n":42,"f":1.5}`).(map[string]any); !ok || parsed["n"] != int64(42) || parsed["f"] != 1.5 {
		t.Fatalf("ParseJson normalized numbers: got %#v", parsed)
	}
}
