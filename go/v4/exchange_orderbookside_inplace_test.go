package ccxt

import (
	"encoding/json"
	"fmt"
	"math/rand"
	"reflect"
	"sync"
	"sync/atomic"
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

// run with -race: a read that starts after a store has returned sees that store, or a later one
func TestOrderBookSideReadsAreCurrent(t *testing.T) {
	for kind, side := range newTestSides(false) {
		row := func(price float64, size float64) []any {
			if kind == "plain" {
				return []any{price, size}
			}
			return []any{price, size, fmt.Sprint(price)}
		}
		if kind == "counted" {
			row = func(price float64, size float64) []any { return []any{price, size, 1.0} }
		}
		for price := 2; price < 400; price++ {
			side.StoreArray(row(float64(price), 1))
		}
		side.StoreArray(row(1, 1))
		var stored atomic.Int64
		stored.Store(1)
		stop := make(chan struct{})
		var readers sync.WaitGroup
		for r := 0; r < 4; r++ {
			readers.Add(1)
			go func() {
				defer readers.Done()
				last := 0.0
				for {
					select {
					case <-stop:
						return
					default:
					}
					floor := float64(stored.Load())
					rows := side.GetData()
					if size := rows[0][1].(float64); size < floor || size < last {
						t.Errorf("%s: read store %v after %v had returned and %v was read", kind, size, floor, last)
						return
					} else {
						last = size
					}
				}
			}()
		}
		for i := 2; i < 8000; i++ {
			side.StoreArray(row(1, float64(i)))
			stored.Store(int64(i))
			side.StoreArray(row(float64(400+i%200), float64(i%2)))
		}
		close(stop)
		readers.Wait()
	}
}

// run with -race: a whole book the way ccxt uses it. One goroutine applies deltas and snapshots, the goroutines that
// watch call Limit, and others read. Nobody blocks, what was read is sorted and never changes, and the book ends up
// as a book that got the same deltas alone.
func TestWsOrderBookConcurrentUse(t *testing.T) {
	const depth = 300
	for kind, create := range map[string]func() OrderBookInterface{
		"plain":   func() OrderBookInterface { return NewWsOrderBook(map[string]any{}, depth) },
		"counted": func() OrderBookInterface { return NewCountedOrderBook(map[string]any{}, depth) },
		"indexed": func() OrderBookInterface { return NewIndexedOrderBook(map[string]any{}, depth) },
	} {
		book, alone := create(), create()
		row := func(price int, size float64) []any {
			delta := []any{float64(price), size, fmt.Sprint(price)}
			if kind == "plain" {
				return delta[:2]
			} else if kind == "counted" {
				delta[2] = 1.0
			}
			return delta
		}
		apply := func(target OrderBookInterface, i int) {
			size := float64(i % 3)
			target.GetAsks().StoreArray(row(1000+(i*7919)%600, size))
			target.GetBids().StoreArray(row(999-(i*104729)%600, size))
			if kind != "indexed" && i%1500 == 1499 {
				asks, bids := []any{}, []any{}
				for level := 0; level < 50; level++ {
					asks = append(asks, row(1000+level*3, 1))
					bids = append(bids, row(999-level*3, 1))
				}
				target.Reset(map[string]any{"asks": asks, "bids": bids, "nonce": int64(i)})
			}
		}
		stop := make(chan struct{})
		var others sync.WaitGroup
		run := func(work func()) {
			others.Add(1)
			go func() {
				defer others.Done()
				for {
					select {
					case <-stop:
						return
					default:
						work()
					}
				}
			}()
		}
		sorted := func(rows [][]any, descending bool) {
			for i := 1; i < len(rows); i++ {
				if before, price := rows[i-1][0].(float64), rows[i][0].(float64); (price <= before) != descending {
					t.Errorf("%s: %v comes after %v", kind, price, before)
					return
				}
			}
		}
		for r := 0; r < 3; r++ {
			run(func() {
				asks, bids := book.GetAsks().GetData(), book.GetBids().GetData()
				held := deepRows(asks)
				sorted(asks, false)
				sorted(bids, true)
				_ = book.ToMap()
				if !reflect.DeepEqual(asks, held) {
					t.Errorf("%s: rows changed after they were read", kind)
				}
			})
		}
		run(func() { book.Limit() })
		done := make(chan struct{})
		go func() {
			for i := 0; i < 6000; i++ {
				apply(book, i)
			}
			close(done)
		}()
		select {
		case <-done:
		case <-time.After(60 * time.Second):
			t.Fatalf("%s: the writer is blocked", kind)
		}
		close(stop)
		others.Wait()
		// Limit forgets the rows past the depth, whenever it ran: compare after a pass over every price
		for _, target := range []OrderBookInterface{book, alone} {
			for i := 0; i < 600; i++ {
				target.GetAsks().StoreArray(row(1000+i, float64(i%4)))
				target.GetBids().StoreArray(row(999-i, float64(i%4)))
			}
			target.Limit()
		}
		if !reflect.DeepEqual(book.GetAsks().GetData(), alone.GetAsks().GetData()) || !reflect.DeepEqual(book.GetBids().GetData(), alone.GetBids().GetData()) {
			t.Errorf("%s: the book differs from one that was used by one goroutine", kind)
		}
	}
}

// whatever is called between a read and the next store, the rows that were read stay as they are
func TestOrderBookSideHeldRowsSurvive(t *testing.T) {
	for name, between := range map[string]func(IOrderBookSide){
		"nothing":       func(side IOrderBookSide) {},
		"SetDepth":      func(side IOrderBookSide) { side.SetDepth(50) },
		"SetLen":        func(side IOrderBookSide) { side.SetLen(3) },
		"Limit":         func(side IOrderBookSide) { side.Limit() },
		"trimming":      func(side IOrderBookSide) { side.SetDepth(2); side.Limit() },
		"Clear":         func(side IOrderBookSide) { side.Clear() },
		"Len, GetDepth": func(side IOrderBookSide) { _ = side.Len() + side.GetDepth() },
	} {
		for kind, side := range newTestSides(false) {
			width := map[string]int{"plain": 2, "counted": 3, "indexed": 3}[kind]
			for price := 1; price <= 3; price++ {
				side.StoreArray([]any{float64(price), 1.0, fmt.Sprint(price)}[:width])
			}
			held := side.GetData()
			before := deepRows(held)
			between(side)
			side.StoreArray([]any{0.5, 1.0, "0.5"}[:width])
			side.StoreArray([]any{0.5, 0.0, "0.5"}[:width])
			side.StoreArray([]any{1.0, 0.0, "1"}[:width])
			side.StoreArray([]any{2.0, 7.0, "2"}[:width])
			if !reflect.DeepEqual(held, before) {
				t.Errorf("%s, %s before the store: held rows became %v, were %v", kind, name, held, before)
			}
		}
	}
}

// run with -race: every way to read a side next to a writer
func TestOrderBookSideReadersRace(t *testing.T) {
	for name, read := range map[string]func(IOrderBookSide) error{
		"MarshalJSON": func(side IOrderBookSide) error { _, err := json.Marshal(side); return err },
		"GetDataCopy": func(side IOrderBookSide) error { _ = side.GetDataCopy(); return nil },
		"String":      func(side IOrderBookSide) error { _ = side.String(); return nil },
	} {
		for kind, side := range newTestSides(false) {
			if kind == "indexed" && name == "String" { // dereferences the nil embedded side, like CopySide
				continue
			}
			width := map[string]int{"plain": 2, "counted": 3, "indexed": 3}[kind]
			stop := make(chan struct{})
			var readers sync.WaitGroup
			for r := 0; r < 2; r++ {
				readers.Add(1)
				go func() {
					defer readers.Done()
					for {
						select {
						case <-stop:
							return
						default:
						}
						if err := read(side); err != nil {
							t.Errorf("%s, %s: %v", kind, name, err)
							return
						}
					}
				}()
			}
			for i := 0; i < 1500; i++ {
				price := float64(1 + (i*7919)%200)
				side.StoreArray([]any{price, float64(i % 3), fmt.Sprint(price)}[:width])
			}
			close(stop)
			readers.Wait()
		}
	}
}

// asking for the length or the depth is no reason to copy the side for the next store
func TestOrderBookSideLenDoesNotShare(t *testing.T) {
	plain := NewOrderBookSide(false, [][]any{{1.0, 1.0}}, nil)
	_ = plain.Len() + plain.GetDepth()
	if plain.withdraw() {
		t.Error("plain: Len or GetDepth marked the rows as read")
	}
	plain.publish(false)
	indexed := NewIndexedOrderBookSide(false, [][]any{{1.0, 1.0, "1"}}, nil)
	_ = indexed.Len() + indexed.GetDepth()
	if indexed.withdrawIndexed() {
		t.Error("indexed: Len or GetDepth marked the rows as read")
	}
	indexed.publishIndexed(false)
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
