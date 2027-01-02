package ccxt

import (
	"reflect"
	"testing"
)

func assertRowKeysSurvive(t *testing.T, label string, in, out map[string]any) {
	t.Helper()
	for k, want := range in {
		got, ok := out[k]
		if !ok {
			t.Errorf("%s: key %q dropped by the round trip", label, k)
			continue
		}
		if wm, isMap := want.(map[string]any); isMap {
			if gm, gotMap := got.(map[string]any); !gotMap {
				t.Errorf("%s: key %q = %#v; want a map", label, k, got)
			} else {
				assertRowKeysSurvive(t, label+"."+k, wm, gm)
			}
			continue
		}
		if !reflect.DeepEqual(got, want) {
			t.Errorf("%s: key %q = %#v; want %#v", label, k, got, want)
		}
	}
}

func testMinMax(lo, hi any) map[string]any { return map[string]any{"min": lo, "max": hi} }

func fullMarketRow() map[string]any {
	return map[string]any{
		"id": "BTCUSDT", "lowercaseId": "btcusdt", "uppercaseId": "BTCUSDT", "numericId": float64(7),
		"symbol": "BTC/USDT:USDT", "base": "BTC", "quote": "USDT", "settle": "USDT",
		"baseId": "btc", "quoteId": "usdt", "settleId": "usdt", "marketId": "BTCUSDT",
		"type": "swap", "subType": "linear", "spot": false, "margin": true, "swap": true,
		"future": false, "option": false, "index": false, "stock": false, "prediction": false,
		"active": true, "contract": true, "linear": true, "inverse": false, "quanto": false,
		"taker": 0.0004, "maker": 0.0002, "percentage": true, "tierBased": false, "contractSize": 1.0,
		"expiry": int64(1700000000000), "expiryDatetime": "2023-11-14T22:13:20.000Z",
		"strike": 30000.0, "optionType": "call", "created": int64(1600000000000),
		"baseName": "BTC", "id2": "BTC-USDT", "instIdCode": int64(42), "tiers": map[string]any{"taker": []any{}},
		"market": "m", "marketType": "binary", "executionModel": "clob", "collateral": "USDC",
		"resolved": false, "resolvedOutcome": "yes", "feeSide": "quote",
		"info":        map[string]any{"raw": "x", "nested": map[string]any{"a": "1"}},
		"precision":   map[string]any{"amount": 0.001, "price": 0.1, "cost": 0.01, "base": 1e-8, "quote": 1e-6},
		"limits":      map[string]any{"leverage": testMinMax(1.0, 125.0), "amount": testMinMax(0.001, 1000.0), "price": testMinMax(0.1, 1e6), "cost": testMinMax(5.0, 1e7), "market": testMinMax(0.001, 120.0)},
		"marginModes": map[string]any{"cross": true, "isolated": false},
	}
}

func TestMarketInterfaceRoundTripCarriesEveryWrittenKey(t *testing.T) {
	in := fullMarketRow()
	assertRowKeysSurvive(t, "market", in, MarketInterfaceToMap(NewMarketInterface(in)))
}

func TestMarketInterfaceRoundTripKeepsInfoVerbatim(t *testing.T) {
	info := map[string]any{"symbol": "BTCUSDT", "filters": []any{map[string]any{"t": "LOT"}}}
	if out := MarketInterfaceToMap(NewMarketInterface(map[string]any{"id": "BTCUSDT", "info": info})); !reflect.DeepEqual(out["info"], info) {
		t.Errorf("info = %#v; want %#v", out["info"], info)
	}
}

func TestMarketInterfaceRoundTripNullOptionals(t *testing.T) {
	in := map[string]any{
		"spot": false, "swap": false, "future": false, "option": false, "contract": false,
		"precision":   map[string]any{"amount": nil, "price": nil, "cost": nil, "base": nil, "quote": nil},
		"marginModes": map[string]any{"cross": nil, "isolated": nil},
		"limits":      map[string]any{"leverage": testMinMax(nil, nil), "amount": testMinMax(nil, nil), "price": testMinMax(nil, nil), "cost": testMinMax(nil, nil)},
	}
	for _, k := range []string{
		"id", "lowercaseId", "symbol", "base", "quote", "settle", "baseId", "quoteId", "settleId",
		"type", "margin", "index", "active", "linear", "inverse", "subType", "taker", "maker",
		"contractSize", "expiry", "expiryDatetime", "strike", "optionType", "created", "info",
	} {
		in[k] = nil
	}
	out := MarketInterfaceToMap(NewMarketInterface(in))
	assertRowKeysSurvive(t, "nullMarket", in, out)
	if _, ok := out["marketId"]; ok {
		t.Errorf("marketId present on a row that never had it")
	}
}

func fullCurrencyRow() map[string]any {
	network := map[string]any{
		"info": map[string]any{"chain": "ERC20"}, "id": "eth", "network": "ERC20", "fee": 0.5,
		"active": true, "deposit": true, "withdraw": false, "precision": 1e-6,
		"limits": map[string]any{"amount": testMinMax(1.0, 10.0), "deposit": testMinMax(0.1, 1e6), "withdraw": testMinMax(2.0, 5e5)},
	}
	return map[string]any{
		"info": map[string]any{"coin": "USDT"}, "id": "usdt", "numericId": int64(3), "code": "USDT",
		"precision": 1e-6, "type": "crypto", "name": "Tether", "active": true, "deposit": true,
		"withdraw": false, "fee": 1.0, "margin": true, "valueScale": int64(8),
		"fees":     map[string]any{"ERC20": 0.5},
		"networks": map[string]any{"ERC20": network},
		"limits":   map[string]any{"amount": testMinMax(1.0, 100.0), "deposit": testMinMax(0.1, 1e6), "withdraw": testMinMax(2.0, 5e5)},
	}
}

func TestCurrencyRoundTripCarriesEveryWrittenKey(t *testing.T) {
	in := fullCurrencyRow()
	assertRowKeysSurvive(t, "currency", in, CurrencyToMap(NewCurrency(in)))
}

func TestCurrencyRoundTripNullOptionals(t *testing.T) {
	in := map[string]any{"limits": map[string]any{"deposit": testMinMax(nil, nil), "withdraw": testMinMax(nil, nil)}}
	for _, k := range []string{"info", "id", "numericId", "code", "precision", "type", "name", "active", "deposit", "withdraw", "fee"} {
		in[k] = nil
	}
	assertRowKeysSurvive(t, "nullCurrency", in, CurrencyToMap(NewCurrency(in)))
}
