package ccxt

import (
	"fmt"
	"math"
	"math/rand"
	"strings"
	"testing"
)

func TestFindNearestCeilingDepth(t *testing.T) {
	ex, depths := &BaseExchange{}, []int64{10, 50, 100, 500}
	for limit, want := range map[int64]int64{1: 10, 23: 50, 100: 100, 501: 500} {
		if got := ex.FindNearestCeiling(depths, limit); got != want {
			t.Errorf("depth %d: got %T(%v), want int64(%d)", limit, got, got, want)
		}
	}
	if got := ex.FindNearestCeiling(nil, 10); got != nil {
		t.Errorf("empty depths: got %v, want nil", got)
	}
}

func TestIsRoundNumberOfTimestampQuotient(t *testing.T) {
	ex := &BaseExchange{}
	for _, v := range []float64{
		float64(int64(60000)) / 60000, float64(60000) / 60000, float64(int64(120000)) / 60000,
		float64(int64(1794676500000)-int64(1794676440000)) / 60000,
		(float64(1794676500000) - float64(1794676440000)) / 60000,
		1, 1.0, 3, -2, -4.0, 0,
	} {
		if !ex.IsRoundNumber(v) {
			t.Errorf("IsRoundNumber(%v) = false", v)
		}
	}
	for _, v := range []float64{float64(90000) / float64(60000), 1.5, -2.25, math.NaN()} {
		if ex.IsRoundNumber(v) {
			t.Errorf("IsRoundNumber(%v) = true", v)
		}
	}
}

func TestFetchAcceptsPointerUrl(t *testing.T) {
	ex, url, method := &BaseExchange{}, "http://127.0.0.1:1/x", "GET"
	if r := <-ex.FetchAsync(&url, &method, nil, nil); r.Err != nil && strings.Contains(fmt.Sprint(r.Err), "must be a string") {
		t.Fatalf("FetchAsync(*string url, *string method) rejected the pointer: %v", r.Err)
	}
}

func TestOrderBookSideSingleOwnerFuzz(t *testing.T) {
	rng, ob := rand.New(rand.NewSource(7)), NewWsOrderBook(map[string]any{}, 25)
	for i := 0; i < 200000; i++ {
		switch op := rng.Intn(100); {
		case op < 90:
			side := ob.Asks.(*OrderBookSide)
			if rng.Intn(2) == 0 {
				side = ob.Bids.(*OrderBookSide)
			}
			side.Store(float64(rng.Intn(3000)+1), float64(rng.Intn(3)))
		case op < 99:
			ob.Limit()
		default:
			rows := make([]any, 0, 40)
			for j := 0; j < rng.Intn(40); j++ {
				rows = append(rows, []any{float64(rng.Intn(3000) + 1), float64(1)})
			}
			ob.Reset(map[string]any{"asks": rows, "bids": rows})
		}
	}
}

func typedMarketsTask(symbol string) <-chan AsyncResult[[]MarketInterface] {
	ch := make(chan AsyncResult[[]MarketInterface], 1)
	ch <- AsyncResult[[]MarketInterface]{Value: MarketInterfacesFromList([]any{map[string]any{
		"id": symbol, "symbol": symbol, "base": "BTC", "quote": "USDT", "type": "spot", "spot": true,
	}})}
	close(ch)
	return ch
}

func TestPromiseAllTypedMarketListsConcat(t *testing.T) {
	e := &BaseExchange{}
	r := <-PromiseAllTyped[[]MarketInterface, AsyncResult[[]MarketInterface]](typedMarketsTask("BTC/USDT"), typedMarketsTask("ETH/USDT"))
	if r.Err != nil {
		t.Fatal(r.Err)
	}
	promises := StructListsToLists(r.Value, MarketInterfaceToMap)
	first := []any{}
	if len(promises) > 0 && promises[0] != nil {
		first = promises[0]
	}
	all := e.ArrayConcat(first, e.SafeList(promises, 1, []any{}))
	if len(all) != 2 {
		t.Fatalf("typed sub-fetch results dropped: got %d markets (elem %T), want 2", len(all), promises[0])
	}
	if s := e.SafeString(all[0], "symbol"); s == nil || *s != "BTC/USDT" {
		t.Fatalf("market row not readable as a dict: %#v", all[0])
	}
}

func TestDeriveLoadMarketsFromMockedResponse(t *testing.T) {
	ex := NewDerive(map[string]any{})
	ex.SetFetchResponse(map[string]any{
		"id": "x",
		"result": map[string]any{
			"instruments": []any{map[string]any{
				"instrument_type": "perp", "instrument_name": "ZEC-PERP", "is_active": true,
				"tick_size": "0.01", "minimum_amount": "1", "maximum_amount": "100000", "amount_step": "0.01",
				"maker_fee_rate": "0.0001", "taker_fee_rate": "0.0003", "base_currency": "ZEC", "quote_currency": "USDC",
				"scheduled_activation": 1780572941, "scheduled_deactivation": 9223372036854775807,
				"perp_details": map[string]any{"index": "ZEC-USD"},
			}},
			"pagination": map[string]any{"num_pages": 1, "count": 1},
		},
	})
	if _, err := ex.LoadMarkets(); err != nil {
		t.Fatal(err)
	}
	if len(ex.GetSymbols()) == 0 {
		t.Fatalf("derive LoadMarkets produced no symbols")
	}
}

func TestPreciseToStringMatchesTs(t *testing.T) {
	for _, c := range []struct {
		n    string
		dec  int
		want string
	}{
		{"150000000", 8, "1.5"}, {"123450000", 4, "12345"}, {"10000", 8, "0.0001"}, {"-15", 1, "-1.5"},
		{"-5", 3, "-0.005"}, {"12", -2, "1200"}, {"0", 5, "0"}, {"123", 3, "0.123"}, {"1234", 2, "12.34"},
	} {
		pr := NewPrecise(c.n)
		pr.Decimals += c.dec
		if got := pr.ToString(); got != c.want {
			t.Errorf("Precise(%s, +%d).ToString() = %q, want %q", c.n, c.dec, got, c.want)
		}
	}
}

func TestPredictionEventKeepsListInfo(t *testing.T) {
	ev := NewPredictionEvent(map[string]any{"id": "f1", "title": "x", "markets": []any{}, "info": []any{map[string]any{"marketHash": "0xabc"}}})
	if got, ok := PredictionEventToMap(ev)["info"].([]any); !ok || len(got) != 1 {
		t.Fatalf("event info dropped: %#v", ev.Info)
	}
}

func TestIntToRlpHexOfSafeInteger(t *testing.T) {
	ex := &PredictionExchange{}
	row := map[string]any{"zero": int64(0), "one": int64(1), "chain": int64(137), "big": int64(4096)}
	for _, c := range []struct{ key, want string }{{"zero", ""}, {"one", "01"}, {"chain", "89"}, {"big", "1000"}} {
		if got := ex.IntToRlpHex(ex.SafeInteger(row, c.key)); got != c.want {
			t.Errorf("IntToRlpHex(SafeInteger %s) = %#v, want %q", c.key, got, c.want)
		}
	}
}

func TestCountedOrderBookSideZeroCountDeletes(t *testing.T) {
	for _, zero := range []any{float64(0), int64(0), int(0)} {
		side := NewCountedOrderBookSide(false, []any{}, nil)
		side.StoreArray([]any{float64(100), float64(1), float64(3)})
		side.StoreArray([]any{float64(100), float64(1), zero})
		if side.Length != 0 {
			t.Errorf("count %T 0 kept the level: length %d", zero, side.Length)
		}
	}
}
