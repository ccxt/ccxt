package ccxt

import (
	"reflect"
	"testing"
)

func TestGetArgUnwrapsNilTypedSlice(t *testing.T) {
	def := any("DEFAULT")
	var nilSlice []string
	for _, tc := range []struct {
		name     string
		in, want any
	}{
		{"nil []string", nilSlice, def},
		{"empty []string", []string{}, []string{}},
		{"populated []string", []string{"BTC/USDT", "ETH/USDT"}, []string{"BTC/USDT", "ETH/USDT"}},
	} {
		if got := GetArg([]any{tc.in}, 0, def); !reflect.DeepEqual(got, tc.want) {
			t.Errorf("%s -> %#v, want %#v", tc.name, got, tc.want)
		}
	}
}

func TestMarketSymbolsNilTypedSliceMeansAllSymbols(t *testing.T) {
	exchange := &BaseExchange{}
	var nilSlice []string
	symbols := exchange.MarketSymbols(GetArg([]any{nilSlice}, 0, nil), nil, true, true, false)
	if symbols != nil || !exchange.IsEmpty(symbols) {
		t.Errorf("MarketSymbols(nil []string) -> %#v, want untyped nil/empty", symbols)
	}
	full := []string{"BTC/USDT"}
	passed := GetArg([]any{full}, 0, nil)
	if !reflect.DeepEqual(passed, full) || passed == nil || exchange.IsEmpty(passed) {
		t.Errorf("populated []string -> %#v, want %#v", passed, full)
	}
}
