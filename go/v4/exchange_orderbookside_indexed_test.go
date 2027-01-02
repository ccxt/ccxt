package ccxt

import (
	"fmt"
	"math"
	"testing"
)

func seedIndexedAsks(t *testing.T, n int, depth any) *IndexedOrderBookSide {
	t.Helper()
	side := NewIndexedOrderBookSide(false, [][]any{}, depth)
	for i := 1; i <= n; i++ {
		side.StoreArray([]any{float64(i * 10), 1.0, fmt.Sprintf("id%d", i)})
	}
	return side
}

func mustNotPanic(t *testing.T, label string, f func()) {
	t.Helper()
	defer func() {
		if r := recover(); r != nil {
			t.Fatalf("%s panicked: %v", label, r)
		}
	}()
	f()
}

func assertIndexedLen(t *testing.T, label string, s *IndexedOrderBookSide, want int) {
	t.Helper()
	if s.Len() != want || len(s.Hashmap) != want {
		t.Fatalf("%s: Len=%d hashmap=%d, want %d/%d", label, s.Len(), len(s.Hashmap), want, want)
	}
}

func TestIndexedLimitCleansHashmap(t *testing.T) {
	asks := seedIndexedAsks(t, 6, 3)
	asks.Limit()
	assertIndexedLen(t, "after limit", asks, 3)
	asks.Limit()
	assertIndexedLen(t, "limit idempotent", asks, 3)
}

func TestIndexedTrimmedIdDeleteIsNoOp(t *testing.T) {
	asks := seedIndexedAsks(t, 6, 3)
	asks.Limit()
	mustNotPanic(t, "trimmed-id delete", func() { asks.StoreArray([]any{60.0, 0.0, "id6"}) })
	assertIndexedLen(t, "trimmed-id delete", asks, 3)
}

func TestIndexedTrimmedIdReinserts(t *testing.T) {
	asks := seedIndexedAsks(t, 6, 3)
	asks.Limit()
	mustNotPanic(t, "trimmed-id re-add", func() { asks.StoreArray([]any{60.0, 2.0, "id6"}) })
	assertIndexedLen(t, "trimmed-id re-add", asks, 4)
}

func TestIndexedStaleHashmapEntryDegradesGracefully(t *testing.T) {
	for _, c := range []struct {
		name  string
		delta []any
	}{
		{"same-price update", []any{15.0, 2.0, "ghost"}},
		{"moved-price update", []any{17.0, 2.0, "ghost"}},
		{"delete", []any{15.0, 0.0, "ghost"}},
	} {
		t.Run(c.name, func(t *testing.T) {
			asks := seedIndexedAsks(t, 2, nil)
			asks.Hashmap["ghost"] = 15.0
			mustNotPanic(t, c.name, func() { asks.StoreArray(c.delta) })
			if _, still := asks.Hashmap["ghost"]; c.delta[1] == 0.0 && still {
				t.Fatalf("stale delete did not heal the hashmap")
			}
		})
	}
}

func TestIndexedCrossTypeIdsUnify(t *testing.T) {
	asks := NewIndexedOrderBookSide(false, [][]any{}, nil)
	asks.StoreArray([]any{10.0, 1.0, float64(7)})
	asks.StoreArray([]any{10.0, 0.0, "7"})
	assertIndexedLen(t, "cross-type delete", asks, 0)
}

func TestIndexedPriceZeroUpdateRecoversOldPrice(t *testing.T) {
	asks := NewIndexedOrderBookSide(false, [][]any{}, nil)
	asks.StoreArray([]any{10.0, 1.0, "x"})
	asks.StoreArray([]any{0.0, 5.0, "x"})
	if data := asks.GetData(); asks.Len() != 1 || normalizeNumber(data[0][0]) != 10.0 || normalizeNumber(data[0][1]) != 5.0 {
		t.Fatalf("row0=%v, want price 10 size 5", data[0])
	}
}

func TestIndexedNilPriceDeltas(t *testing.T) {
	for _, tc := range []struct {
		name, seedId string
		deltas       [][]any
		wantLen      int
		wantSize     float64
	}{
		{"delete of known id", "8791115", [][]any{{nil, 0.0, "8791115"}}, 0, 0},
		{"update of known id recovers price", "8791115", [][]any{{nil, 5.0, "8791115"}}, 1, 5.0},
		{"unknown id drops gracefully", "a", [][]any{{nil, 0.0, "ghost"}, {nil, 5.0, "ghost2"}}, 1, 1.0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			asks := NewIndexedOrderBookSide(false, [][]any{}, nil)
			asks.StoreArray([]any{10.0, 1.0, tc.seedId})
			mustNotPanic(t, tc.name, func() {
				for _, d := range tc.deltas {
					asks.StoreArray(d)
				}
			})
			assertIndexedLen(t, tc.name, asks, tc.wantLen)
			if tc.wantLen > 0 {
				if row := asks.GetData()[0]; normalizeNumber(row[0]) != 10.0 || normalizeNumber(row[1]) != tc.wantSize {
					t.Fatalf("row0=%v, want price 10 size %v", row, tc.wantSize)
				}
			}
		})
	}
}

func TestIndexedBidsLifecycle(t *testing.T) {
	bids := NewIndexedOrderBookSide(true, [][]any{}, 3)
	for i := 1; i <= 5; i++ {
		bids.StoreArray([]any{float64(i * 10), 1.0, fmt.Sprintf("b%d", i)})
	}
	bids.Limit()
	bids.StoreArray([]any{10.0, 2.0, "b1"})
	bids.StoreArray([]any{45.0, 3.0, "b3"})
	bids.StoreArray([]any{50.0, 0.0, "b5"})
	bids.Limit()
	assertIndexedLen(t, "bids lifecycle", bids, 3)
	data := bids.GetData()
	for i, w := range []string{"b3", "b4", "b1"} {
		if normalizeId(data[i][2]) != w {
			t.Fatalf("row %d id=%v, want %s (book=%v)", i, data[i][2], w, data)
		}
	}
}

func TestIndexedIndexDoesNotGrowOnInsertDeleteCycles(t *testing.T) {
	asks := NewIndexedOrderBookSide(false, [][]any{}, nil)
	start := len(*asks.GetIndex())
	if start != SIZE {
		t.Fatalf("fresh index len=%d, want %d", start, SIZE)
	}
	for i := 0; i < 5000; i++ {
		p, id := 100.0+float64(i%16), fmt.Sprintf("x%d", i%16)
		asks.StoreArray([]any{p, 1.0, id})
		asks.StoreArray([]any{p, 0.0, id})
	}
	if got := len(*asks.GetIndex()); got != start {
		t.Fatalf("index grew to %d after 5000 insert/delete cycles, want %d", got, start)
	}
	assertIndexedLen(t, "after cycles", asks, 0)
}

func TestIndexedIndexDoesNotGrowOnPriceMoves(t *testing.T) {
	bids := NewIndexedOrderBookSide(true, [][]any{}, nil)
	for i := 0; i < 8; i++ {
		bids.StoreArray([]any{100.0 + float64(i), 1.0, fmt.Sprintf("m%d", i)})
	}
	start := len(*bids.GetIndex())
	for i := 0; i < 5000; i++ {
		id := fmt.Sprintf("m%d", i%8)
		bids.StoreArray([]any{200.0 + float64(i%8), 1.0, id})
		bids.StoreArray([]any{100.0 + float64(i%8), 1.0, id})
	}
	if got := len(*bids.GetIndex()); got != start {
		t.Fatalf("index grew to %d after 5000 price moves, want %d", got, start)
	}
	if bids.Len() != 8 {
		t.Fatalf("Len=%d, want 8", bids.Len())
	}
}

func TestOrderBookSideIndexTailStaysSentinel(t *testing.T) {
	asks := NewOrderBookSide(false, [][]any{}, nil)
	for i := 0; i < 40; i++ {
		asks.StoreArray([]float64{100.0 + float64((i*7)%40), 1.0})
	}
	for i := 0; i < 40; i += 3 {
		asks.StoreArray([]float64{100.0 + float64(i), 0.0})
	}
	idx := *asks.GetIndex()
	for i := 1; i < asks.Len(); i++ {
		if idx[i-1] > idx[i] {
			t.Fatalf("index not sorted at %d: %v > %v", i, idx[i-1], idx[i])
		}
	}
	for i := asks.Len(); i < len(idx); i++ {
		if idx[i] != math.MaxFloat64 {
			t.Fatalf("index slot %d past Length=%d is %v, want MaxFloat64", i, asks.Len(), idx[i])
		}
	}
}

func TestOrderBookSideClear(t *testing.T) {
	for _, tc := range []struct {
		name           string
		side           IOrderBookSide
		clearedId      string
		oldPrice       float64
		reuseA, reuseB []any
		wantFirstP     float64
	}{
		{"Asks", NewAsks([][]any{{101.0, 1.0}, {102.0, 2.0}}, nil), "", 0, []any{105.0, 3.0}, []any{103.0, 4.0}, 103.0},
		{"Bids", NewBids([][]any{{100.0, 1.0}, {99.0, 2.0}}, nil), "", 0, []any{95.0, 3.0}, []any{98.0, 4.0}, 98.0},
		{"CountedAsks", NewCountedAsks([][]any{{101.0, 1.0, 1.0}, {102.0, 2.0, 2.0}}, nil), "", 0, []any{105.0, 3.0, 2.0}, []any{103.0, 4.0, 1.0}, 103.0},
		{"CountedBids", NewCountedBids([][]any{{100.0, 1.0, 1.0}, {99.0, 2.0, 2.0}}, nil), "", 0, []any{95.0, 3.0, 2.0}, []any{98.0, 4.0, 1.0}, 98.0},
		{"IndexedAsks", NewIndexedAsks([][]any{{101.0, 1.0, "a1"}, {102.0, 2.0, "a2"}}, nil), "a1", 101.0, []any{105.0, 3.0, "a1"}, []any{103.0, 4.0, "a3"}, 103.0},
		{"IndexedBids", NewIndexedBids([][]any{{100.0, 1.0, "b1"}, {99.0, 2.0, "b2"}}, nil), "b1", 100.0, []any{95.0, 3.0, "b1"}, []any{98.0, 4.0, "b3"}, 98.0},
	} {
		tc.side.Clear()
		if tc.side.Len() != 0 || len(tc.side.GetData()) != 0 {
			t.Fatalf("%s: expected empty after Clear, got Len=%d Data=%d", tc.name, tc.side.Len(), len(tc.side.GetData()))
		}
		for i, v := range *tc.side.GetIndex() {
			if v != math.MaxFloat64 {
				t.Fatalf("%s: index[%d]=%v after Clear, want MaxFloat64", tc.name, i, v)
			}
		}
		if idxSide, ok := tc.side.(*IndexedOrderBookSide); ok {
			assertIndexedLen(t, tc.name+" after Clear", idxSide, 0)
			idxSide.StoreArray([]any{nil, 5.0, tc.clearedId})
			idxSide.StoreArray([]any{tc.oldPrice, 0.0, tc.clearedId})
			assertIndexedLen(t, tc.name+" stale id", idxSide, 0)
		}
		tc.side.StoreArray(tc.reuseA)
		tc.side.StoreArray(tc.reuseB)
		data := tc.side.GetData()
		if tc.side.Len() != 2 || normalizeNumber(data[0][0]) != tc.wantFirstP {
			t.Fatalf("%s reuse after Clear: Len=%d data=%v", tc.name, tc.side.Len(), data)
		}
		if idxSide, ok := tc.side.(*IndexedOrderBookSide); ok {
			assertIndexedLen(t, tc.name+" reuse", idxSide, 2)
		}
	}
}
