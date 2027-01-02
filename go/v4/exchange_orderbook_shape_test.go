package ccxt

import (
	"encoding/json"
	"testing"
)

func obFixture(extra ...any) map[string]any {
	row := func(p, q float64, idx int) []any {
		if len(extra) > idx {
			return []any{p, q, extra[idx]}
		}
		return []any{p, q}
	}
	return map[string]any{
		"asks":      []any{row(101.0, 1.5, 0), row(102.0, 2.5, 1)},
		"bids":      []any{row(100.0, 3.5, 2), row(99.0, 4.5, 3)},
		"timestamp": int64(1723300000000),
		"symbol":    "BTC/USDT",
	}
}

func snapshotFixture() map[string]any          { return obFixture() }
func indexedSnapshotFixture() map[string]any   { return obFixture(3.0, 4.0, 5.0, 6.0) }
func indexedIdSnapshotFixture() map[string]any { return obFixture("11", "12", "21", "22") }

func assertTypedBookShape(t *testing.T, book OrderBook, label string) {
	t.Helper()
	if len(book.Asks) == 0 || len(book.Bids) == 0 {
		t.Fatalf("%s: expected non-empty asks/bids, got %v / %v", label, book.Asks, book.Bids)
	}
	if book.Timestamp == nil || *book.Timestamp != int64(1723300000000) {
		t.Fatalf("%s: expected timestamp 1723300000000, got %v", label, book.Timestamp)
	}
	if book.Asks[0][0] != 101.0 || book.Bids[0][0] != 100.0 {
		t.Fatalf("%s: expected best ask/bid 101/100, got %v / %v", label, book.Asks[0][0], book.Bids[0][0])
	}
	for _, row := range append(append([][]float64{}, book.Asks...), book.Bids...) {
		if len(row) != 2 {
			t.Fatalf("%s: expected [price, amount] pairs, got row %v", label, row)
		}
	}
}

func TestNewOrderBookFromWsPlainBook(t *testing.T) {
	assertTypedBookShape(t, NewOrderBookFromWs(NewWsOrderBook(snapshotFixture(), nil)), "WsOrderBook")
}

func TestNewOrderBookFromWsCountedBook(t *testing.T) {
	assertTypedBookShape(t, NewOrderBookFromWs(NewCountedOrderBook(indexedSnapshotFixture(), nil)), "CountedOrderBook")
}

func TestNewOrderBookFromWsIndexedBook(t *testing.T) {
	assertTypedBookShape(t, NewOrderBookFromWs(NewIndexedOrderBook(indexedIdSnapshotFixture(), nil)), "IndexedOrderBook")
}

func assertMarshaledSidesAreArrays(t *testing.T, book any, label string) {
	t.Helper()
	raw, err := json.Marshal(book)
	if err != nil {
		t.Fatalf("%s: marshal failed: %v", label, err)
	}
	var decoded map[string]json.RawMessage
	if err := json.Unmarshal(raw, &decoded); err != nil {
		t.Fatalf("%s: unmarshal outer failed: %v, raw: %s", label, err, raw)
	}
	for _, key := range []string{"asks", "bids"} {
		side, ok := decoded[key]
		if !ok {
			t.Fatalf("%s: missing %q in marshaled book: %s", label, key, raw)
		}
		var asArray [][]any
		if err := json.Unmarshal(side, &asArray); err != nil || len(asArray) == 0 {
			t.Fatalf("%s: %q not a non-empty array (err=%v): %s", label, key, err, side)
		}
	}
}

func TestMarshalLiveWsOrderBookSidesAreArrays(t *testing.T) {
	assertMarshaledSidesAreArrays(t, NewWsOrderBook(snapshotFixture(), nil), "WsOrderBook")
}

func TestMarshalLiveCountedOrderBookSidesAreArrays(t *testing.T) {
	assertMarshaledSidesAreArrays(t, NewCountedOrderBook(indexedSnapshotFixture(), nil), "CountedOrderBook")
}

func TestMarshalLiveIndexedOrderBookSidesAreArrays(t *testing.T) {
	assertMarshaledSidesAreArrays(t, NewIndexedOrderBook(indexedSnapshotFixture(), nil), "IndexedOrderBook")
}

func TestIndexedSideGetDataCopyUsesShadowData(t *testing.T) {
	indexed := NewIndexedOrderBook(indexedSnapshotFixture(), nil)
	copied := indexed.Asks.GetDataCopy()
	if len(copied) == 0 {
		t.Fatalf("IndexedOrderBookSide.GetDataCopy returned empty, shadow data lost")
	}
	copied[0][0] = -1.0
	if indexed.Asks.GetData()[0][0] == -1.0 {
		t.Fatalf("GetDataCopy returned a reference into live data, expected a deep copy")
	}
}

func TestMarshalNilSidesEmitEmptyArrays(t *testing.T) {
	var base *OrderBookSide
	var indexed *IndexedOrderBookSide
	for _, tc := range []struct {
		name string
		fn   func() ([]byte, error)
	}{
		{"nil *OrderBookSide", base.MarshalJSON},
		{"nil *IndexedOrderBookSide", indexed.MarshalJSON},
	} {
		if raw, err := tc.fn(); err != nil || string(raw) != "[]" {
			t.Fatalf("%s: expected [], got %s err %v", tc.name, raw, err)
		}
	}
}

func jsonDecodedSnapshot(t *testing.T, raw string) map[string]any {
	t.Helper()
	var m map[string]any
	if err := json.Unmarshal([]byte(raw), &m); err != nil {
		t.Fatalf("unmarshal snapshot: %v", err)
	}
	for _, k := range []string{"timestamp", "nonce"} {
		if v, ok := m[k]; ok {
			if _, isFloat := v.(float64); !isFloat {
				t.Fatalf("expected float64 %q from json.Unmarshal, got %T", k, v)
			}
		}
	}
	return m
}

func TestWsOrderBookUpdateJSONDecodedSnapshot(t *testing.T) {
	ob := NewWsOrderBook(map[string]any{"symbol": "BTC/USDT"}, nil)
	ob.Update(jsonDecodedSnapshot(t, `{"asks":[[101.0,1.5],[102.0,2.5]],"bids":[[100.0,3.5],[99.0,4.5]],"timestamp":1723300000000,"nonce":42,"symbol":"BTC/USDT"}`))
	if ob.Timestamp == nil || *ob.Timestamp != int64(1723300000000) || ob.Datetime != "2024-08-10T14:26:40.000Z" {
		t.Fatalf("unexpected ts/dt: %v / %v", ob.Timestamp, ob.Datetime)
	}
	if ob.Nonce == nil || *ob.Nonce != 42 || len(ob.Bids.GetDataCopy()) != 2 || len(ob.Asks.GetDataCopy()) != 2 {
		t.Fatalf("unexpected nonce/levels: nonce=%v bids=%d asks=%d", ob.Nonce, len(ob.Bids.GetDataCopy()), len(ob.Asks.GetDataCopy()))
	}
	ob.Update(jsonDecodedSnapshot(t, `{"nonce": 7, "timestamp": 1723300009999}`))
	if ob.Timestamp == nil || *ob.Timestamp != int64(1723300000000) {
		t.Fatalf("stale update applied: timestamp is now %v", ob.Timestamp)
	}
	ob.Update(jsonDecodedSnapshot(t, `{"nonce": 99, "bids": [[100.0, 1.0]], "asks": []}`))
	if ob.Timestamp != nil || ob.Datetime != nil || ob.Nonce == nil || *ob.Nonce != 99 {
		t.Fatalf("expected cleared ts/dt and nonce 99, got ts=%v dt=%v nonce=%v", ob.Timestamp, ob.Datetime, ob.Nonce)
	}
}
