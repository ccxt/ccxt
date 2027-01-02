package ccxt

import (
	"strings"
	"testing"
)

func newBaseWithMaps(id string) *BaseExchange {
	ex := &BaseExchange{Id: id}
	ex.initSafeMaps()
	return ex
}

func recoverPanic(fn func()) (caught any) {
	defer func() { caught = recover() }()
	fn()
	return nil
}

func TestArrayCacheGetLimitTypedCount(t *testing.T) {
	cache := NewArrayCache(nil)
	cache.Append(map[string]any{"symbol": "A", "price": 1})
	cache.Append(map[string]any{"symbol": "A", "price": 2})
	cache.Append(map[string]any{"symbol": "B", "price": 3})
	var one, five int64 = 1, 5
	assertCacheLimit(t, "min(count, limit)", cache.GetLimit("A", &one), 1)
	assertCacheLimit(t, "all updates", cache.GetLimit(nil, nil), 3)
	if got := cache.GetLimit("C", nil); got != nil {
		t.Fatalf("unknown symbol without limit = %v, want nil", *got)
	}
	assertCacheLimit(t, "unknown symbol answers limit", cache.GetLimit("C", &five), 5)
}

func TestOptionAndParamsNilFallbacks(t *testing.T) {
	ex := newBaseWithMaps("")
	SafeMapReplace(ex.Options, map[string]any{"m": map[string]any{}, "opt": "fromOptions"})
	if v, _ := ex.optionAndParams(map[string]any{}, "m", "opt", "dflt"); v != "fromOptions" {
		t.Fatalf("option fallback = %v", v)
	}
	SafeMapReplace(ex.Options, map[string]any{})
	if v, _ := ex.optionAndParams(map[string]any{}, "m", "opt", "dflt"); v != "dflt" {
		t.Fatalf("default fallback = %v", v)
	}
	var none *string
	if v, _ := ex.optionAndParams(map[string]any{}, "m", "opt", none); v != nil {
		t.Fatalf("typed nil default must read as nil, got %v", v)
	}
}

func TestHandleMarketTypeMethodOptions(t *testing.T) {
	ex := newBaseWithMaps("")
	SafeMapReplace(ex.Options, map[string]any{"fetchX": "swap", "fetchY": map[string]any{"type": "future"}})
	if got, _ := ex.HandleMarketTypeAndParams("fetchX"); got == nil || *got != "spot" {
		t.Fatalf("string method option: got %v, want spot", got)
	}
	if got, _ := ex.HandleMarketTypeAndParams("fetchY"); got == nil || *got != "future" {
		t.Fatalf("dict method option: got %v, want future", got)
	}
}

func TestHandleHttpStatusCodeMessage(t *testing.T) {
	ex := newBaseWithMaps("x")
	var msg string
	ex.HttpExceptions = map[string]any{"429": func(args ...any) error { msg = args[0].(string); return nil }}
	recoverPanic(func() { ex.HandleHttpStatusCode(429, "Too Many Requests", "https://u", "GET", `{"a":"b"}`) })
	if msg != `x GET https://u 429 Too Many Requests {"a":"b"}` {
		t.Fatalf("message = %q", msg)
	}
	ex.HandleHttpStatusCode(200, "OK", "https://u", "GET", "")
	if !strings.HasPrefix(msg, "x GET") {
		t.Fatalf("unexpected rewrite %q", msg)
	}
}

func TestTypedExceptionViewsAndDispatch(t *testing.T) {
	ex := newBaseWithMaps("x")
	ex.initializeProperties(map[string]any{"exceptions": map[string]any{
		"100":   BadRequest,
		"exact": map[string]any{"20006": "string value skipped", "10001": BadRequest},
		"broad": map[string]any{"insufficient": InsufficientFunds},
		"spot":  map[string]any{"exact": map[string]any{"-1004": OperationFailed}},
	}})
	code, broadMsg := "10001", "insufficient balance"
	if recoverPanic(func() { ex.ThrowExactlyMatchedException(ex.ExceptionsExact, &code, "bad req") }) == nil {
		t.Fatalf("expected BadRequest panic from ExceptionsExact")
	}
	if recoverPanic(func() { ex.ThrowBroadlyMatchedException(ex.ExceptionsBroad, &broadMsg, broadMsg) }) == nil {
		t.Fatalf("expected InsufficientFunds panic from ExceptionsBroad")
	}
	if ex.ExceptionsFlat["100"] == nil || ex.ExceptionsBySection["spot"]["exact"]["-1004"] == nil {
		t.Fatalf("expected flat and section exception views to be populated")
	}
}

func TestTypedCurrencyViewsAndSafeCurrency(t *testing.T) {
	ex := newBaseWithMaps("x")
	btcId, btcCode := "btc", "BTC"
	SafeMapReplace(ex.Currencies, map[string]any{"BTC": map[string]any{"id": &btcId, "code": &btcCode}})
	SafeMapReplace(ex.Currencies_by_id, map[string]any{"btc": map[string]any{"id": &btcId, "code": &btcCode}})
	ex.RefreshCurrenciesViews()
	if row := ex.Currency(&btcCode); row["id"] != "btc" || row["code"] != "BTC" {
		t.Fatalf("Currency() returned non-plain row: %#v", row)
	}
	if safeRow := ex.SafeCurrency(&btcId); safeRow["code"] != "BTC" {
		t.Fatalf("SafeCurrency(id) = %#v, want BTC", safeRow)
	}
	if fallback := ex.SafeCurrency(nil, map[string]any{"id": "eth", "code": "ETH"}); fallback["code"] != "ETH" {
		t.Fatalf("SafeCurrency(nil, cur) = %#v, want ETH", fallback)
	}
}
