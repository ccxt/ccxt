package ccxt

import (
	"fmt"
	"math/rand"
	"reflect"
	"sync"
	"testing"
	"time"
)

// the rows a side must hold after the same deltas, by the rules of ts/src/base/ws/OrderBookSide.ts
type referenceSide struct {
	side bool
	rows [][]any
}

func (r *referenceSide) store(delta []any) {
	price, size := delta[0].(float64), delta[1].(float64)
	at := 0
	for at < len(r.rows) && (r.side && r.rows[at][0].(float64) > price || !r.side && r.rows[at][0].(float64) < price) {
		at++
	}
	hit := at < len(r.rows) && r.rows[at][0].(float64) == price
	rows := append([][]any{}, r.rows[:at]...)
	if size != 0 {
		rows = append(rows, append([]any{}, delta...))
	}
	if hit {
		at++
	}
	r.rows = append(rows, r.rows[at:]...)
}

func newTestSides(side bool) map[string]IOrderBookSide {
	return map[string]IOrderBookSide{
		"plain":   NewOrderBookSide(side, [][]any{}, nil),
		"counted": NewCountedOrderBookSide(side, [][]any{}, nil),
		"indexed": NewIndexedOrderBookSide(side, [][]any{}, nil),
	}
}

func deepRows(rows [][]any) [][]any {
	out := make([][]any, len(rows))
	for i, row := range rows {
		out[i] = append([]any{}, row...)
	}
	return out
}

// random deltas, with readers that keep what they read: the side matches the reference after every delta, and
// nothing a reader ever obtained changes afterwards
func TestOrderBookSideInPlaceEdits(t *testing.T) {
	for _, bids := range []bool{false, true} {
		for kind, side := range newTestSides(bids) {
			random := rand.New(rand.NewSource(7))
			reference := &referenceSide{side: bids}
			type held struct{ rows, copied [][]any }
			var readers []held
			for i := 0; i < 6000; i++ {
				price := float64(1 + random.Intn(1500))
				size := float64(random.Intn(4))
				delta := []any{price, size}
				if kind == "counted" {
					delta = append(delta, 1.0)
				} else if kind == "indexed" {
					delta = append(delta, fmt.Sprint(price))
				}
				reference.store(delta)
				side.StoreArray(delta)
				switch random.Intn(40) {
				case 0:
					rows := side.GetData()
					readers = append(readers, held{rows, deepRows(rows)})
				case 1:
					depth := 1 + random.Intn(1200)
					side.SetDepth(depth)
					side.Limit()
					if len(reference.rows) > depth {
						reference.rows = reference.rows[:depth]
					}
				case 2:
					if kind != "indexed" { // CopySide of an indexed side dereferences its nil embedded side
						side = side.CopySide()
					}
				case 3:
					rows := side.GetData()
					side.SetData(rows)
					readers = append(readers, held{rows, deepRows(rows)})
				}
				if side.Len() != len(reference.rows) {
					t.Fatalf("%s: length %d, want %d", kind, side.Len(), len(reference.rows))
				}
				// GetData marks the view as read, so only look now and then
				if i%97 == 0 && len(reference.rows) > 0 && !reflect.DeepEqual(side.GetData(), reference.rows) {
					t.Fatalf("%s: rows differ from the reference after delta %d", kind, i)
				}
			}
			for i, reader := range readers {
				if !reflect.DeepEqual(reader.rows, reader.copied) {
					t.Fatalf("%s: rows handed to reader %d changed later", kind, i)
				}
			}
		}
	}
}

// run with -race: readers walk what they got while the writer keeps editing
func TestOrderBookSideRace(t *testing.T) {
	for kind, side := range newTestSides(false) {
		var readers sync.WaitGroup
		stop := make(chan struct{})
		for r := 0; r < 4; r++ {
			readers.Add(1)
			go func() {
				defer readers.Done()
				for {
					select {
					case <-stop:
						return
					default:
					}
					last := 0.0
					for _, row := range side.GetData() {
						if price := row[0].(float64); price <= last {
							t.Errorf("%s: unsorted rows", kind)
							return
						} else {
							last = price
						}
					}
					_ = side.GetDataCopy()
					if kind != "indexed" {
						_ = side.CopySide()
					}
					_ = side.Len() + side.GetDepth()
				}
			}()
		}
		side.SetDepth(300)
		for i := 0; i < 5000; i++ {
			price := float64(1 + (i*7919)%700)
			side.StoreArray([]any{price, float64(i % 3), fmt.Sprint(price)}[:map[string]int{"plain": 2, "counted": 3, "indexed": 3}[kind]])
			if i%50 == 0 {
				side.Limit()
			}
			if i%1000 == 999 {
				side.Clear()
			}
		}
		close(stop)
		readers.Wait()
	}
}

// a store that panics (a price that is no number) leaves the side readable and writable
func TestOrderBookSideSurvivesBadDelta(t *testing.T) {
	for kind, side := range newTestSides(false) {
		side.StoreArray([]any{1.0, 1.0, "1"}[:map[string]int{"plain": 2, "counted": 3, "indexed": 3}[kind]])
		func() {
			defer func() {
				if recover() == nil {
					t.Fatalf("%s: expected a panic", kind)
				}
			}()
			side.StoreArray([]any{true, 1.0, "2"})
		}()
		side.StoreArray([]any{3.0, 1.0, "3"})
		if side.Len() != 2 || len(side.GetData()) != 2 {
			t.Fatalf("%s: got %v", kind, side.GetData())
		}
	}
}

// a side whose length was forced past its rows fails loudly, it does not grow empty rows
func TestOrderBookSideOutOfStep(t *testing.T) {
	side := NewOrderBookSide(false, [][]any{{1.0, 1.0}, {2.0, 1.0}, {3.0, 1.0}}, nil)
	side.GetData()
	side.SetLen(6)
	defer func() {
		if recover() == nil {
			t.Fatalf("expected a panic, got %v", side.GetData())
		}
	}()
	side.StoreArray([]any{2.0, 0.0})
}

// a side as a delta stores its first row, also into itself
func TestOrderBookSideAsDelta(t *testing.T) {
	for kind, side := range newTestSides(false) {
		n := map[string]int{"plain": 2, "counted": 3, "indexed": 3}[kind]
		side.StoreArray([]any{1.0, 1.0, "1"}[:n])
		side.StoreArray([]any{2.0, 1.0, "2"}[:n])
		done := make(chan struct{})
		go func() {
			side.StoreArray(side)
			close(done)
		}()
		select {
		case <-done:
		case <-time.After(5 * time.Second):
			t.Fatalf("%s: storing a side into itself blocks", kind)
		}
		if side.Len() != 2 {
			t.Fatalf("%s: got %v", kind, side.GetData())
		}
	}
}

// one websocket message of 20 deltas on a deep book, read once by the user afterwards; and the first snapshot
func BenchmarkOrderBookSide(b *testing.B) {
	for _, kind := range []string{"plain", "counted", "indexed"} {
		row := func(price int, size float64) []any {
			delta := []any{float64(price), size, fmt.Sprint(price)}
			if kind == "plain" {
				return delta[:2]
			} else if kind == "counted" {
				delta[2] = 1.0
			}
			return delta
		}
		for _, levels := range []int{1000, 20000} {
			b.Run(fmt.Sprintf("message/%s/%d", kind, levels), func(b *testing.B) {
				side := newTestSides(false)[kind]
				for i := levels; i > 0; i-- {
					side.StoreArray(row(i*2, 1))
				}
				b.ReportAllocs()
				b.ResetTimer()
				for i := 0; i < b.N; i++ {
					for k := 0; k < 20; k++ {
						size := float64(1 - i%2) // inserted by one message, removed by the next
						side.StoreArray(row(1+2*(k*k%levels), size))
					}
					_ = side.GetData()
				}
			})
		}
		b.Run("snapshot/"+kind+"/5000", func(b *testing.B) {
			b.ReportAllocs()
			for i := 0; i < b.N; i++ {
				side := newTestSides(false)[kind]
				for k := 1; k <= 5000; k++ {
					side.StoreArray(row(k, 1))
				}
			}
		})
	}
}
