package ccxt

import (
	"strings"
	"testing"
)

func TestArrayCacheGetLimitTypedCount(t *testing.T) {
	cache := NewArrayCache(nil)
	cache.Append(map[string]any{"symbol": "A", "price": 1})
	cache.Append(map[string]any{"symbol": "A", "price": 2})
	cache.Append(map[string]any{"symbol": "B", "price": 3})
	var one int64 = 1
	if got := cache.GetLimit("A", &one); got == nil || *got != 1 {
		t.Fatalf("min(count, limit) = %v, want 1", got)
	}
	if got := cache.GetLimit(nil, nil); got == nil || *got != 3 {
		t.Fatalf("all updates = %v, want 3", got)
	}
	if got := cache.GetLimit("C", nil); got != nil {
		t.Fatalf("unknown symbol without limit = %v, want nil", *got)
	}
	var five int64 = 5
	if got := cache.GetLimit("C", &five); got == nil || *got != 5 {
		t.Fatalf("unknown symbol answers the limit, got %v", got)
	}
}

func TestOptionAndParamsNilFallbacks(t *testing.T) {
	ex := &BaseExchange{}
	ex.initSafeMaps() // a bare struct skips the constructor, which creates the sync.Map fields
	SafeMapReplace(ex.Options, map[string]any{"m": map[string]any{}, "opt": "fromOptions"})
	value, _ := ex.optionAndParams(map[string]any{}, "m", "opt", "dflt")
	if value != "fromOptions" {
		t.Fatalf("option fallback = %v", value)
	}
	SafeMapReplace(ex.Options, map[string]any{})
	value, _ = ex.optionAndParams(map[string]any{}, "m", "opt", "dflt")
	if value != "dflt" {
		t.Fatalf("default fallback = %v", value)
	}
	var none *string
	value, _ = ex.optionAndParams(map[string]any{}, "m", "opt", none)
	if value != nil {
		t.Fatalf("typed nil default must read as nil, got %v", value)
	}
}

func TestHandleMarketTypeMethodOptions(t *testing.T) {
	ex := &BaseExchange{}
	ex.initSafeMaps() // a bare struct skips the constructor, which creates the sync.Map fields
	SafeMapReplace(ex.Options, map[string]any{"fetchX": "swap", "fetchY": map[string]any{"type": "future"}})
	// a string method option is not a dictionary: SafeDict skips it, the default type answers
	if got, _ := ex.HandleMarketTypeAndParams("fetchX"); got == nil || *got != "spot" {
		t.Fatalf("string method option: got %v, want spot", got)
	}
	if got, _ := ex.HandleMarketTypeAndParams("fetchY"); got == nil || *got != "future" {
		t.Fatalf("dict method option: got %v, want future", got)
	}
}

func TestHandleHttpStatusCodeMessage(t *testing.T) {
	ex := &BaseExchange{Id: "x"}
	ex.initSafeMaps() // a bare struct skips the constructor, which creates the sync.Map fields
	var msg string
	ex.HttpExceptions = map[string]any{"429": func(args ...any) error {
		msg = args[0].(string)
		return nil
	}}
	func() {
		defer func() { recover() }()
		ex.HandleHttpStatusCode(429, "Too Many Requests", "https://u", "GET", "{\"a\":\"b\"}")
	}()
	if msg != "x GET https://u 429 Too Many Requests {\"a\":\"b\"}" {
		t.Fatalf("message = %q", msg)
	}
	ex.HandleHttpStatusCode(200, "OK", "https://u", "GET", "") // not in the table: no panic
	if !strings.HasPrefix(msg, "x GET") {
		t.Fatalf("unexpected rewrite %q", msg)
	}
}

func TestTypedExceptionViewsAndDispatch(t *testing.T) {
	ex := &BaseExchange{Id: "x"}
	ex.initSafeMaps() // a bare struct skips the constructor, which creates the sync.Map fields
	ex.initializeProperties(map[string]any{
		"exceptions": map[string]any{
			"100": BadRequest,
			"exact": map[string]any{
				"20006": "string value skipped",
				"10001": BadRequest,
			},
			"broad": map[string]any{
				"insufficient": InsufficientFunds,
			},
			"spot": map[string]any{
				"exact": map[string]any{"-1004": OperationFailed},
			},
		},
	})
	var caught any
	code := "10001"
	func() {
		defer func() { caught = recover() }()
		ex.ThrowExactlyMatchedException(ex.ExceptionsExact, &code, "bad req")
	}()
	if caught == nil {
		t.Fatalf("expected BadRequest panic from ExceptionsExact")
	}
	caught = nil
	broadMsg := "insufficient balance"
	func() {
		defer func() { caught = recover() }()
		ex.ThrowBroadlyMatchedException(ex.ExceptionsBroad, &broadMsg, broadMsg)
	}()
	if caught == nil {
		t.Fatalf("expected InsufficientFunds panic from ExceptionsBroad")
	}
	if ex.ExceptionsFlat["100"] == nil || ex.ExceptionsBySection["spot"]["exact"]["-1004"] == nil {
		t.Fatalf("expected flat and section exception views to be populated")
	}
}

func TestTypedCurrencyViewsAndSafeCurrency(t *testing.T) {
	ex := &BaseExchange{Id: "x"}
	ex.initSafeMaps() // a bare struct skips the constructor, which creates the sync.Map fields
	btcId := "btc"
	btcCode := "BTC"
	SafeMapReplace(ex.Currencies, map[string]any{"BTC": map[string]any{"id": &btcId, "code": &btcCode}})
	SafeMapReplace(ex.Currencies_by_id, map[string]any{"btc": map[string]any{"id": &btcId, "code": &btcCode}})
	ex.RefreshCurrenciesViews()
	row := ex.Currency(&btcCode)
	if row["id"] != "btc" || row["code"] != "BTC" {
		t.Fatalf("Currency() returned non-plain row: %#v", row)
	}
	safeRow := ex.SafeCurrency(&btcId)
	if safeRow["code"] != "BTC" {
		t.Fatalf("SafeCurrency(id) = %#v, want BTC", safeRow)
	}
	fallback := ex.SafeCurrency(nil, map[string]any{"id": "eth", "code": "ETH"})
	if fallback["code"] != "ETH" {
		t.Fatalf("SafeCurrency(nil, cur) = %#v, want ETH", fallback)
	}
}
