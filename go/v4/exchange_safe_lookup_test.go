package ccxt

import (
	"encoding/json"
	"fmt"
	"math"
	"strconv"
	"testing"
)

type stringerKey struct{}

func (stringerKey) String() string { return "7" }

// the keys read exactly as the formatting they replace
func TestLookupKeyMatchesFormatting(t *testing.T) {
	keys := []any{nil, "", "a", "0", "7", "-1", "+3", "007", " 1", "1.0", "99999999999999999999", "%v", 0, 1, -1, math.MaxInt, math.MinInt,
		int64(0), int64(5), int64(-5), int64(math.MaxInt64), int64(math.MinInt64), int8(3), int16(3), int32(-3), uint(3), uint8(3), uint64(math.MaxUint64),
		0.0, 1.0, 1.5, 1e21, math.NaN(), float32(2), true, json.Number("4"), stringerKey{}, fmt.Errorf("8"), []any{1}, map[string]any{"a": 1}}
	for _, key := range keys {
		text := fmt.Sprintf("%v", key)
		if got := lookupKey(key); got != text {
			t.Errorf("lookupKey(%T %v) = %q, want %q", key, key, got, text)
		}
		wantIndex, wantErr := strconv.Atoi(text)
		gotIndex, gotErr := lookupIndex(key)
		if gotIndex != wantIndex || fmt.Sprint(gotErr) != fmt.Sprint(wantErr) {
			t.Errorf("lookupIndex(%T %v) = %v, %v, want %v, %v", key, key, gotIndex, gotErr, wantIndex, wantErr)
		}
	}
}

func BenchmarkSafeLookups(b *testing.B) {
	row := []any{"64000.10", "0.015", int64(3)}
	trade := map[string]any{"p": "64000.10", "q": "0.015", "T": int64(1700000000000), "0": "x"}
	run := func(name string, read func() any) {
		b.Run(name, func(b *testing.B) {
			b.ReportAllocs()
			for i := 0; i < b.N; i++ {
				if read() == nil {
					b.Fatal("missing")
				}
			}
		})
	}
	run("SafeString/list", func() any { return SafeString(row, 1, nil) })
	run("SafeFloat/list", func() any { return SafeFloat(row, 0, nil) })
	run("SafeString/map", func() any { return SafeString(trade, "p", nil) })
	run("SafeString2/map", func() any { return SafeString2(trade, "price", "p", nil) })
	run("SafeInteger/map", func() any { return SafeInteger(trade, "T", nil) })
	rows := make([]any, 1000)
	for i := range rows {
		rows[i] = []any{strconv.Itoa(60000+i) + ".10", "0." + strconv.Itoa(1000+i)}
	}
	exchange := newTestExchange()
	run("ParseOrderBookBidsAsks/1000", func() any { return exchange.ParseOrderBookBidsAsks(rows) })
}
