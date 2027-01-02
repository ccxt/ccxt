package ccxt

import (
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
)

const orderRouterTestTolerance = 1e-9

func routerNumbersMatch(a, b float64) bool {
	if a == b {
		return true
	}
	if math.IsInf(a, 0) || math.IsInf(b, 0) || math.IsNaN(a) || math.IsNaN(b) {
		return false
	}
	return math.Abs(a-b) <= orderRouterTestTolerance*max(1.0, max(math.Abs(a), math.Abs(b)))
}

func routerNormalise(value any) any {
	switch typed := value.(type) {
	case map[string]any:
		out := make(map[string]any, len(typed))
		for k, v := range typed {
			out[k] = routerNormalise(v)
		}
		return out
	case []map[string]any:
		out := make([]any, len(typed))
		for i, v := range typed {
			out[i] = routerNormalise(v)
		}
		return out
	case []any:
		out := make([]any, len(typed))
		for i, v := range typed {
			out[i] = routerNormalise(v)
		}
		return out
	case int:
		return float64(typed)
	case int64:
		return float64(typed)
	case float32:
		return float64(typed)
	}
	return value
}

func routerSortedKeys(dict map[string]any) []string {
	keys := make([]string, 0, len(dict))
	for k := range dict {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	return keys
}

func routerAssertMatches(t *testing.T, actual, expected any, where string) {
	t.Helper()
	switch typed := expected.(type) {
	case []any:
		list, ok := actual.([]any)
		if !ok || len(list) != len(typed) {
			t.Fatalf("%s: array mismatch got %T (len %d), expected len %d", where, actual, len(list), len(typed))
		}
		for i := range typed {
			routerAssertMatches(t, list[i], typed[i], fmt.Sprintf("%s[%d]", where, i))
		}
	case map[string]any:
		dict, ok := actual.(map[string]any)
		if !ok {
			t.Fatalf("%s: expected an object, got %T", where, actual)
		}
		expectedKeys, actualKeys := routerSortedKeys(typed), routerSortedKeys(dict)
		if strings.Join(actualKeys, ",") != strings.Join(expectedKeys, ",") {
			t.Fatalf("%s: key set %v, expected %v", where, actualKeys, expectedKeys)
		}
		for _, k := range expectedKeys {
			routerAssertMatches(t, dict[k], typed[k], where+"."+k)
		}
	case float64:
		number, ok := actual.(float64)
		if !ok || !routerNumbersMatch(number, typed) {
			t.Fatalf("%s: expected %v, got %T %v", where, typed, actual, actual)
		}
	default:
		if actual != expected {
			t.Fatalf("%s: expected %v, got %v", where, expected, actual)
		}
	}
}

func routerFixture(t *testing.T) map[string]any {
	t.Helper()
	path := filepath.Join("..", "..", "ts", "src", "test", "base", "fixtures", "orderRouter.json")
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("the shared fixture is unreadable at %s: %v", path, err)
	}
	var fixture map[string]any
	if err := json.Unmarshal(raw, &fixture); err != nil {
		t.Fatalf("the shared fixture is not valid JSON: %v", err)
	}
	return fixture
}

func routerFixtureCases(t *testing.T, fixture map[string]any, section string) []map[string]any {
	t.Helper()
	raw := routerListAt(fixture, section)
	if len(raw) == 0 {
		t.Fatalf("the fixture has no %s", section)
	}
	cases := make([]map[string]any, len(raw))
	for i, v := range raw {
		cases[i] = v.(map[string]any)
	}
	return cases
}

func routerNew(t *testing.T, cfg map[string]any) *OrderRouter {
	t.Helper()
	router, err := NewOrderRouter(cfg)
	if err != nil {
		t.Fatalf("NewOrderRouter: %v", err)
	}
	return router
}

func routerTestRouter(t *testing.T) *OrderRouter {
	return routerNew(t, map[string]any{"apiKey": "test-key"})
}
func routerUsdRates() map[string]any { return map[string]any{"USDT": 1.0} }
func routerOneStub(v *orderRouterStubVenue) map[string]IExchange {
	return map[string]IExchange{"stub": v}
}

func routerSeqOpts(kv ...any) map[string]any {
	opts := map[string]any{"strategy": "sequential", "usdRates": routerUsdRates()}
	for i := 0; i+1 < len(kv); i += 2 {
		opts[kv[i].(string)] = kv[i+1]
	}
	return opts
}

func routerBuyPlan(r *OrderRouter, amount, price float64, opts map[string]any) map[string]any {
	return routerMustPlan(r.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", amount, price), opts))
}

func routerExecOK(t *testing.T, r *OrderRouter, plan map[string]any, venues map[string]IExchange, opts map[string]any) map[string]any {
	t.Helper()
	report, err := r.Execute(plan, venues, opts)
	if err != nil {
		t.Fatalf("execute: %v", err)
	}
	return report
}

func routerStep0(report map[string]any) map[string]any { return report["steps"].([]map[string]any)[0] }

func routerAssertErrCode(t *testing.T, err error, code, msg string) {
	t.Helper()
	if routerErrorCode(err) != code {
		t.Fatalf("%s: got %v, want %s", msg, err, code)
	}
}

func routerAssertErrSubstr(t *testing.T, err error, sub, msg string) {
	t.Helper()
	if err == nil || !strings.Contains(err.Error(), sub) {
		t.Fatalf("%s: got %v (want %q)", msg, err, sub)
	}
}

func routerAssertNoCalls(t *testing.T, v *orderRouterStubVenue, msg string) {
	t.Helper()
	if got := v.callLog(); len(got) != 0 {
		t.Fatalf("%s, got %v", msg, got)
	}
}

func routerAssertNoCreateOrder(t *testing.T, v *orderRouterStubVenue) {
	t.Helper()
	for _, call := range v.callLog() {
		if strings.Contains(call, "createOrder") {
			t.Fatalf("no order was placed, got %v", v.callLog())
		}
	}
}

func TestOrderRouterFixtureBuildExecutionPlan(t *testing.T) {
	router, fixture := routerTestRouter(t), routerFixture(t)
	for _, tc := range routerFixtureCases(t, fixture, "planCases") {
		route := routerDictAt(routerDictAt(fixture, "routes"), routerStringAt(tc, "route", ""))
		plan := routerMustPlan(router.BuildExecutionPlan(route, routerDictAt(tc, "options")))
		routerAssertMatches(t, routerNormalise(plan), routerNormalise(tc["expected"]), "planCase "+routerStringAt(tc, "id", ""))
	}
}

func TestOrderRouterFixtureBuildExecutionPlanIsDeterministic(t *testing.T) {
	router, fixture := routerTestRouter(t), routerFixture(t)
	for _, tc := range routerFixtureCases(t, fixture, "planCases") {
		route := routerDictAt(routerDictAt(fixture, "routes"), routerStringAt(tc, "route", ""))
		opts := routerDictAt(tc, "options")
		before, _ := json.Marshal(route)
		first := routerMustPlan(router.BuildExecutionPlan(route, opts))
		second := routerMustPlan(router.BuildExecutionPlan(route, opts))
		routerAssertMatches(t, routerNormalise(second), routerNormalise(first), "planCase "+routerStringAt(tc, "id", "")+" repeated")
		if after, _ := json.Marshal(route); string(before) != string(after) {
			t.Fatalf("planCase %s: the route was mutated", routerStringAt(tc, "id", ""))
		}
	}
}

func TestOrderRouterFixtureCheckExecutionPlanSafety(t *testing.T) {
	router, fixture := routerTestRouter(t), routerFixture(t)
	for _, tc := range routerFixtureCases(t, fixture, "safetyCases") {
		route := routerDictAt(routerDictAt(fixture, "routes"), routerStringAt(tc, "route", ""))
		markets := routerDictAt(routerDictAt(fixture, "marketSets"), routerStringAt(tc, "markets", ""))
		plan := routerMustPlan(router.BuildExecutionPlan(route, routerDictAt(tc, "planOptions")))
		violations := router.CheckExecutionPlanSafety(plan, markets, routerDictAt(tc, "options"))
		routerAssertMatches(t, routerNormalise(violations), routerNormalise(tc["expected"]), "safetyCase "+routerStringAt(tc, "id", ""))
	}
}

func TestOrderRouterFixtureReconcileExecutionStep(t *testing.T) {
	router, fixture := routerTestRouter(t), routerFixture(t)
	for _, tc := range routerFixtureCases(t, fixture, "reconcileCases") {
		var plan map[string]any
		if named := routerStringAt(tc, "plan", ""); named != "" {
			plan = routerDictAt(routerDictAt(fixture, "plans"), named)
		} else {
			route := routerDictAt(routerDictAt(fixture, "routes"), routerStringAt(tc, "route", ""))
			plan = routerMustPlan(router.BuildExecutionPlan(route, routerDictAt(tc, "planOptions")))
		}
		verdict, err := router.ReconcileExecutionStep(plan, int(routerNumberAt(tc, "stepIndex", 0)), routerNumberAt(tc, "realisedOut", 0))
		if err != nil {
			t.Fatalf("reconcileCase %s: %v", routerStringAt(tc, "id", ""), err)
		}
		routerAssertMatches(t, routerNormalise(verdict), routerNormalise(tc["expected"]), "reconcileCase "+routerStringAt(tc, "id", ""))
	}
}

func TestOrderRouterFixtureNumberAt(t *testing.T) {
	fixture := routerFixture(t)
	for _, tc := range routerFixtureCases(t, fixture, "numberCases") {
		actual := routerNumberAt(routerDictAt(tc, "container"), routerStringAt(tc, "key", ""), routerNumberAt(tc, "default", 0))
		if expected := routerNumberAt(tc, "expected", 0); !routerNumbersMatch(actual, expected) {
			t.Fatalf("numberCase %s: expected %v, got %v", routerStringAt(tc, "id", ""), expected, actual)
		}
	}
}

func TestOrderRouterFixtureBuildUnwindPlan(t *testing.T) {
	router, fixture := routerTestRouter(t), routerFixture(t)
	for _, tc := range routerFixtureCases(t, fixture, "unwindCases") {
		report := routerDictAt(routerDictAt(fixture, "reports"), routerStringAt(tc, "report", ""))
		routerAssertMatches(t, routerNormalise(router.BuildUnwindPlan(report)), routerNormalise(tc["expected"]), "unwindCase "+routerStringAt(tc, "id", ""))
	}
}

func TestOrderRouterFixtureFormatNumber(t *testing.T) {
	router, fixture := routerTestRouter(t), routerFixture(t)
	for _, tc := range routerFixtureCases(t, fixture, "formatNumberCases") {
		id, expected := routerStringAt(tc, "id", ""), routerStringAt(tc, "expected", "")
		actual, err := router.FormatNumber(routerNumberAt(tc, "value", 0))
		if err != nil || actual != expected {
			t.Fatalf("formatNumberCase %s: got %s (%v), expected %s", id, actual, err, expected)
		}
	}
}

func routerFixtureFee(entry map[string]any) Fee {
	currency := routerStringAt(entry, "currency", "")
	if currency == "" {
		return Fee{}
	}
	cost := routerNumberAt(entry, "cost", 0)
	return Fee{Cost: &cost, Currency: &currency}
}

func TestOrderRouterFixtureFeeNetting(t *testing.T) {
	router, fixture := routerTestRouter(t), routerFixture(t)
	for _, tc := range routerFixtureCases(t, fixture, "feeNettingCases") {
		id := routerStringAt(tc, "id", "")
		route := routerOneLegRoute(routerStringAt(tc, "side", ""), routerStringAt(tc, "base", ""), routerStringAt(tc, "quote", ""), routerNumberAt(tc, "amount", 0), routerNumberAt(tc, "price", 0))
		plan := routerMustPlan(router.BuildExecutionPlan(route, routerDictAt(tc, "planOptions")))
		venue := newOrderRouterStubVenue(1, false)
		venue.feeToCharge = routerFixtureFee(routerDictAt(tc, "fee"))
		for _, item := range routerListAt(tc, "tradeFees") {
			entry, _ := item.(map[string]any)
			venue.tradeFeesToCharge = append(venue.tradeFeesToCharge, routerFixtureFee(entry))
		}
		report := routerExecOK(t, router, plan, routerOneStub(venue), routerSeqOpts())
		steps := routerListAt(report, "steps")
		if len(steps) != 1 {
			t.Fatalf("feeNettingCase %s: expected one step, got %d", id, len(steps))
		}
		step, _ := steps[0].(map[string]any)
		expected := routerDictAt(tc, "expected")
		for _, field := range []string{"filledAmount", "grossOutAmount", "outAmount", "feeCost"} {
			if actual, want := routerNumberAt(step, field, 0), routerNumberAt(expected, field, 0); !routerNumbersMatch(actual, want) {
				t.Fatalf("feeNettingCase %s: %s expected %v, got %v", id, field, want, actual)
			}
		}
	}
}

var routerTestRequestIdCounter int64

func routerNextTestRequestId() string {
	return "test-req-" + strconv.FormatInt(atomic.AddInt64(&routerTestRequestIdCounter, 1), 10)
}

func routerOneLegRoute(side, base, quote string, amount, price float64) map[string]any {
	from, to, amountIn, amountOut := base, quote, amount, amount*price
	if side == "buy" {
		from, to, amountIn, amountOut = quote, base, amount*price, amount
	}
	return map[string]any{
		"requestId": routerNextTestRequestId(), "from": from, "to": to, "strategy": "best_single",
		"exactSide": "in", "amountIn": amountIn, "amountOut": amountOut, "fullyFillable": true, "fillRatio": 1.0, "unroutableReason": nil,
		"hops": []any{map[string]any{
			"pair": base + "/" + quote, "side": side, "base": base, "quote": quote, "amountIn": amountIn, "amountOut": amountOut,
			"legs":          []any{map[string]any{"exchangeId": "stub", "amount": amount, "averagePrice": price, "takerFeeRate": 0.0, "feeCost": 0.0, "effectivePrice": price}},
			"fullyFillable": true,
		}},
	}
}

func routerTwoHopRoute() map[string]any {
	return map[string]any{
		"requestId": routerNextTestRequestId(), "from": "USDT", "to": "SOL", "strategy": "best_single",
		"exactSide": "in", "amountIn": 20.0, "amountOut": 0.2, "fullyFillable": true, "fillRatio": 1.0, "unroutableReason": nil,
		"hops": []any{
			map[string]any{"pair": "BTC/USDT", "side": "buy", "base": "BTC", "quote": "USDT", "amountIn": 20.0, "amountOut": 0.2, "legs": []any{map[string]any{"exchangeId": "stub", "amount": 0.2, "averagePrice": 100.0, "effectivePrice": 100.0}}},
			map[string]any{"pair": "BTC/USDT", "side": "sell", "base": "BTC", "quote": "USDT", "amountIn": 0.2, "amountOut": 20.0, "legs": []any{map[string]any{"exchangeId": "stub", "amount": 0.2, "averagePrice": 100.0, "effectivePrice": 100.0}}},
		},
	}
}

func routerMultiLegRoute(ids ...string) map[string]any {
	route := routerOneLegRoute("buy", "BTC", "USDT", 0.1, 100)
	legs := make([]any, len(ids))
	for i, id := range ids {
		legs[i] = map[string]any{"exchangeId": id, "amount": 0.1, "averagePrice": 100.0, "effectivePrice": 100.0}
	}
	route["hops"].([]any)[0].(map[string]any)["legs"] = legs
	return route
}

func routerStubMarket() map[string]any {
	return map[string]any{
		"symbol": "BTC/USDT", "base": "BTC", "quote": "USDT",
		"precision": map[string]any{"amount": 0.0, "price": 0.0},
		"limits":    map[string]any{"amount": map[string]any{"min": 0.0, "max": 0.0}, "price": map[string]any{"min": 0.0, "max": 0.0}, "cost": map[string]any{"min": 0.0, "max": 0.0}},
	}
}

func routerPermissiveStubMarkets() map[string]any {
	return map[string]any{"stub": map[string]any{"BTC/USDT": routerStubMarket()}}
}

func routerBoundedStubMarkets() map[string]any {
	return map[string]any{"stub": map[string]any{"BTC/USDT": map[string]any{
		"symbol": "BTC/USDT", "base": "BTC", "quote": "USDT", "precision": map[string]any{"amount": 0.0, "price": 0.0},
		"limits": map[string]any{
			"amount": map[string]any{"min": 0.0001, "max": 0.0}, "price": map[string]any{"min": 1.0, "max": 1000000.0}, "cost": map[string]any{"min": 10.0, "max": 0.0},
		},
	}}}
}

func routerCodes(violations []map[string]any) []string {
	codes := make([]string, len(violations))
	for i, v := range violations {
		codes[i] = routerStringAt(v, "code", "")
	}
	return codes
}

func TestOrderRouterConstructorCapIsAnOptInGuardrailAtAnySize(t *testing.T) {
	if OrderRouterNoCap != 0 {
		t.Fatalf("no cap is spelled 0, got %v", OrderRouterNoCap)
	}
	for _, tc := range []struct {
		cfg     map[string]any
		wantKey string
		wantCap float64
	}{
		{map[string]any{}, "", 0},
		{map[string]any{"apiKey": "still-works"}, "still-works", 0},
		{map[string]any{"apiKey": "k", "maxNotionalUsd": 250000}, "k", 250000},
		{map[string]any{"apiKey": "k", "maxNotionalUsd": 0.05}, "k", 0.05},
		{map[string]any{"apiKey": "k"}, "k", OrderRouterNoCap},
		{map[string]any{"apiKey": "k", "maxNotionalUsd": 0}, "k", 0},
	} {
		r := routerNew(t, tc.cfg)
		if r.ApiKey != tc.wantKey || r.MaxNotionalUsd != tc.wantCap {
			t.Fatalf("cfg %v: got key=%q cap=%v, want %q %v", tc.cfg, r.ApiKey, r.MaxNotionalUsd, tc.wantKey, tc.wantCap)
		}
	}
	_, err := NewOrderRouter(map[string]any{"apiKey": "k", "maxNotionalUsd": -1})
	routerAssertErrCode(t, err, "BadRequest", "negative cap must be refused")
}

func TestOrderRouterHandBuiltPlanWithOnlyTheRequiredFieldsIsExecutable(t *testing.T) {
	router := routerTestRouter(t)
	plan := map[string]any{
		"requestId": "hand-built-0001", "calculatedAt": 1700000000000.0,
		"steps": []map[string]any{{"exchangeId": "stub", "symbol": "BTC/USDT", "side": "buy", "amount": 1.0, "base": "BTC", "quote": "USDT", "hopIndex": 0.0, "expectedPrice": 100.0}},
	}
	var blocking []string
	for _, v := range router.CheckExecutionPlanSafety(plan, routerBoundedStubMarkets(), map[string]any{"usdRates": routerUsdRates()}) {
		if routerBoolAt(v, "blocking", false) {
			blocking = append(blocking, routerStringAt(v, "code", ""))
		}
	}
	if len(blocking) != 0 {
		t.Fatalf("the manual's own minimal plan must not be refused: %v", blocking)
	}
}

func TestOrderRouterDerivedLimitPriceAndNotionalFollowAmountAndExpectedPrice(t *testing.T) {
	for _, tc := range []struct {
		step             map[string]any
		wantLim, wantNot float64
	}{
		{map[string]any{"amount": 2.0, "expectedPrice": 100.0}, 100, 200},
		{map[string]any{"amount": 2.0, "expectedPrice": 100.0, "limitPrice": 99.0, "notionalQuote": 1.0}, 99, 1},
	} {
		if got := routerStepLimitPrice(tc.step); got != tc.wantLim {
			t.Fatalf("limitPrice = %v, want %v", got, tc.wantLim)
		}
		if got := routerStepNotionalQuote(tc.step); got != tc.wantNot {
			t.Fatalf("notionalQuote = %v, want %v", got, tc.wantNot)
		}
	}
}

func TestOrderRouterLimitPriceSitsOnTheSideThatCostsYou(t *testing.T) {
	router := routerTestRouter(t)
	for _, tc := range []struct {
		side     string
		slippage float64
		want     float64
	}{
		{"buy", 100.0, 101}, {"sell", 100.0, 99}, {"buy", 0.0, 100},
	} {
		plan := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute(tc.side, "BTC", "USDT", 1, 100), map[string]any{"slippageBps": tc.slippage}))
		if got := routerNumberAt(routerStep0(plan), "limitPrice", 0); got != tc.want {
			t.Fatalf("%s slip=%v: limitPrice=%v, want %v", tc.side, tc.slippage, got, tc.want)
		}
	}
}

func TestOrderRouterACapThatIsSetBindsExactlyAtWhateverSize(t *testing.T) {
	router, markets := routerTestRouter(t), routerPermissiveStubMarkets()
	for _, tc := range []struct {
		amt, slip, cap float64
		wantBlock      bool
	}{
		{0.24, 0, 25, false}, {0.25, 0, 25, false}, {0.2501, 0, 25, true},
		{0.249, 100, 25, true}, {20, 0, 5000, false}, {20, 0, 1000, true},
	} {
		plan := routerBuyPlan(router, tc.amt, 100, map[string]any{"slippageBps": tc.slip})
		v := router.CheckExecutionPlanSafety(plan, markets, map[string]any{"usdRates": routerUsdRates(), "maxNotionalUsd": tc.cap})
		if !tc.wantBlock {
			if len(v) != 0 {
				t.Fatalf("amt=%v slip=%v cap=%v should pass, got %v", tc.amt, tc.slip, tc.cap, routerCodes(v))
			}
		} else if len(v) != 1 || routerStringAt(v[0], "code", "") != "notional_exceeds_cap" || !routerBoolAt(v[0], "blocking", false) || routerNumberAt(v[0], "limit", 0) != tc.cap {
			t.Fatalf("amt=%v slip=%v cap=%v should block with limit %v, got %v", tc.amt, tc.slip, tc.cap, tc.cap, v)
		}
	}
}

func TestOrderRouterWithNoCapSetNoNotionalCheckRunsAtAll(t *testing.T) {
	router, markets := routerTestRouter(t), routerPermissiveStubMarkets()
	large := routerBuyPlan(router, 1000, 100, map[string]any{"slippageBps": 0.0})
	for _, opts := range []map[string]any{{"usdRates": routerUsdRates()}, {}} {
		if got := router.CheckExecutionPlanSafety(large, markets, opts); len(got) != 0 {
			t.Fatalf("uncapped plan with %v should pass, got %v", opts, routerCodes(got))
		}
	}
}

func TestOrderRouterUnvaluableStepBlocksWhenACapIsInForceAndIsNeverSkipped(t *testing.T) {
	router, markets := routerTestRouter(t), routerPermissiveStubMarkets()
	plan := routerBuyPlan(router, 0.0001, 100, map[string]any{"slippageBps": 0.0})
	for _, tc := range []struct {
		opts      map[string]any
		wantBlock bool
	}{
		{map[string]any{"usdRates": map[string]any{}, "maxNotionalUsd": 25.0}, true},
		{map[string]any{"usdRates": map[string]any{"ETH": 3000.0, "DOGE": 0.09}, "maxNotionalUsd": 25.0}, true},
		{map[string]any{"usdRates": routerUsdRates(), "maxNotionalUsd": 25.0}, false},
		{map[string]any{"usdRates": map[string]any{"BTC": 100.0}, "maxNotionalUsd": 25.0}, false},
		{map[string]any{"usdRates": map[string]any{}}, false},
	} {
		v := router.CheckExecutionPlanSafety(plan, markets, tc.opts)
		if tc.wantBlock {
			if len(v) != 1 || routerStringAt(v[0], "code", "") != "notional_unvaluable" || !routerBoolAt(v[0], "blocking", false) {
				t.Fatalf("opts %v must block unvaluable, got %v", tc.opts, v)
			}
		} else if len(v) != 0 {
			t.Fatalf("opts %v should pass, got %v", tc.opts, routerCodes(v))
		}
	}
}

func TestOrderRouterUsdtIsNotAssumedToBeOneDollar(t *testing.T) {
	router, markets := routerTestRouter(t), routerPermissiveStubMarkets()
	plan := routerBuyPlan(router, 0.1, 100, map[string]any{"slippageBps": 0.0})
	if v := router.CheckExecutionPlanSafety(plan, markets, map[string]any{"usdRates": map[string]any{"USD": 1.0}, "maxNotionalUsd": 25.0}); len(v) != 1 || routerStringAt(v[0], "code", "") != "notional_unvaluable" {
		t.Fatalf("a stablecoin peg is an observation, not a definition, got %v", routerCodes(v))
	}
	if got := router.CheckExecutionPlanSafety(plan, markets, map[string]any{"usdRates": map[string]any{"USDT": 0.4}, "maxNotionalUsd": 25.0}); len(got) != 0 {
		t.Fatalf("a depegged rate is respected, got %v", routerCodes(got))
	}
}

func TestOrderRouterEmptyPlanIsNotASafePlan(t *testing.T) {
	router, fixture := routerTestRouter(t), routerFixture(t)
	plan := routerMustPlan(router.BuildExecutionPlan(routerDictAt(routerDictAt(fixture, "routes"), "unroutable"), nil))
	if steps := plan["steps"].([]map[string]any); len(steps) != 0 {
		t.Fatalf("an unroutable route has no steps, got %d", len(steps))
	}
	if v := router.CheckExecutionPlanSafety(plan, routerPermissiveStubMarkets(), map[string]any{"usdRates": routerUsdRates()}); len(v) != 1 || routerStringAt(v[0], "code", "") != "empty_plan" || !routerBoolAt(v[0], "blocking", false) {
		t.Fatalf("zero violations on zero steps would read as approval, got %v", routerCodes(v))
	}
}

func TestOrderRouterReconcileNeverScalesADownstreamOrderUp(t *testing.T) {
	router, fixture := routerTestRouter(t), routerFixture(t)
	plan := routerMustPlan(router.BuildExecutionPlan(routerDictAt(routerDictAt(fixture, "routes"), "multiHop"), nil))
	overfilled, err := router.ReconcileExecutionStep(plan, 0, 1000000)
	if err != nil || routerNumberAt(overfilled, "scale", 0) != 1 || routerStringAt(overfilled, "verdict", "") != "proceed" {
		t.Fatalf("overfill must proceed with scale 1, got %v (%v)", overfilled, err)
	}
	downstream := overfilled["resizedSteps"].([]map[string]any)[0]
	if routerNumberAt(downstream, "amount", 0) != routerNumberAt(downstream, "previousAmount", -1) {
		t.Fatal("a downstream order keeps its size on an overfill")
	}
}

func TestOrderRouterReconcileHaltsOnATotalMissAndAnOverToleranceShortfall(t *testing.T) {
	router, fixture := routerTestRouter(t), routerFixture(t)
	plan := routerMustPlan(router.BuildExecutionPlan(routerDictAt(routerDictAt(fixture, "routes"), "multiHop"), nil))
	expectedOut := 44.47482324238088
	for _, tc := range []struct {
		realised    float64
		verdict, rs string
	}{
		{0, "halt", "nothing_filled"},
		{expectedOut - 0.88, "proceed", ""},
		{expectedOut - 0.9, "halt", "shortfall_exceeds_tolerance"},
	} {
		res, _ := router.ReconcileExecutionStep(plan, 0, tc.realised)
		if routerStringAt(res, "verdict", "") != tc.verdict || (tc.rs != "" && routerStringAt(res, "reason", "") != tc.rs) {
			t.Fatalf("realised %v: got %v/%v, want %s/%s", tc.realised, res["verdict"], res["reason"], tc.verdict, tc.rs)
		}
	}
	_, err := router.ReconcileExecutionStep(plan, 7, 1)
	routerAssertErrCode(t, err, "BadRequest", "out-of-range stepIndex")
}

func TestOrderRouterStreamUrlAndCloseCodes(t *testing.T) {
	router := routerTestRouter(t)
	streamer := routerNew(t, map[string]any{"apiKey": "k", "baseUrl": "https://example.test/api"})
	url, err := streamer.StreamUrl("usdt", "btc", map[string]any{"amountIn": 0.001, "strategy": "split_capped", "maxVenues": 3.0, "exchanges": []any{"binance", "kraken"}, "certified": true})
	expected := "wss://example.test/api/stream/route?from=USDT&to=BTC&amountIn=0.001&strategy=split_capped&maxVenues=3&exchanges=binance%2Ckraken&certified=true"
	if err != nil || url != expected || strings.Contains(url, "includeQuotes") {
		t.Fatalf("stream url mismatch: got %v (%v), want %v", url, err, expected)
	}
	insecure := routerNew(t, map[string]any{"apiKey": "k", "baseUrl": "http://localhost:8080"})
	if plain, _ := insecure.StreamUrl("USDT", "BTC", map[string]any{"amountIn": 1.0}); !strings.HasPrefix(plain, "ws://localhost:8080/stream/route?") {
		t.Fatalf("http becomes ws, got %v", plain)
	}
	for _, tc := range []struct {
		from string
		opts map[string]any
		code string
	}{
		{"USDT", map[string]any{"amountIn": 1.0, "balances": "binance.USDT:1000"}, "BadRequest"},
		{"USDT", map[string]any{"amountIn": 1.0, "balanceMode": "require"}, "BadRequest"},
		{"USDT", map[string]any{}, "BadRequest"},
		{"", map[string]any{"amountIn": 1.0}, "ArgumentsRequired"},
	} {
		_, err := streamer.StreamUrl(tc.from, "BTC", tc.opts)
		routerAssertErrCode(t, err, tc.code, fmt.Sprintf("StreamUrl(%q, %v)", tc.from, tc.opts))
	}
	for _, tc := range []struct {
		code    int
		payload map[string]any
		wantErr string
		wantSub string
	}{
		{1008, map[string]any{"error": "exact_out_multi_hop_unsupported"}, "BadRequest", "exact_out_multi_hop_unsupported"},
		{1013, map[string]any{"error": "cache is cold", "bookCount": 12.0, "freshCount": 0.0, "minFreshBooksForReady": 1.0}, "ExchangeNotAvailable", "0 of 12 books fresh"},
		{1000, map[string]any{}, "", ""},
		{1011, map[string]any{}, "ExchangeNotAvailable", ""},
	} {
		err := router.routerStreamCloseError(tc.code, tc.payload)
		if tc.wantErr == "" {
			if err != nil {
				t.Fatalf("close %d should not error, got %v", tc.code, err)
			}
		} else {
			routerAssertErrCode(t, err, tc.wantErr, fmt.Sprintf("close %d", tc.code))
			if tc.wantSub != "" {
				routerAssertErrSubstr(t, err, tc.wantSub, fmt.Sprintf("close %d", tc.code))
			}
		}
	}
}

func TestOrderRouterBalancesEchoIsVerified(t *testing.T) {
	cfg := map[string]any{"apiKey": "k"}
	for _, params := range []map[string]any{{"amountIn": 10.0, "balances": "binance.USDT:1000"}, {"amountIn": 10.0, "balances": ""}} {
		legacy, _ := routerRecordingRouterFull(t, cfg, map[string]any{"hops": []any{}})
		_, err := legacy.FetchRoute("USDT", "BTC", params)
		routerAssertErrCode(t, err, "ExchangeError", "ignored balances")
	}
	current, _ := routerRecordingRouterFull(t, cfg, map[string]any{"hops": []any{}, "balanceEntryCount": 0.0})
	if route, err := current.FetchRoute("USDT", "BTC", map[string]any{"amountIn": 10.0, "balances": ""}); err != nil || routerStringAt(route, "clientRequestedTo", "") != "BTC" {
		t.Fatalf("the empty wallet routes, got %v %v", route, err)
	}
	opted, _ := routerRecordingRouterFull(t, cfg, map[string]any{"hops": []any{}})
	if _, err := opted.FetchRoute("USDT", "BTC", map[string]any{"amountIn": 10.0, "balances": "", "requireBalancesApplied": false}); err != nil {
		t.Fatalf("the opt-out is honoured, got %v", err)
	}
	noBalances, seen := routerRecordingRouterFull(t, cfg, map[string]any{"hops": []any{}})
	if _, err := noBalances.FetchRoute("USDT", "BTC", map[string]any{"amountIn": 10.0}); err != nil || seen.method != "GET" {
		t.Fatalf("a route with no holdings stays a GET, got %v %v", seen.method, err)
	}
}

func TestOrderRouterFeeIsNotDoubleSubtracted(t *testing.T) {
	router, fixture := routerTestRouter(t), routerFixture(t)
	route := routerDictAt(routerDictAt(fixture, "routes"), "multiHop")
	hops := routerListAt(route, "hops")
	hopZero, hopOne := hops[0], hops[1]
	plan := routerMustPlan(router.BuildExecutionPlan(route, nil))
	steps := routerListAt(plan, "steps")
	hopZeroOut := routerNumberAt(hopZero, "amountOut", 0)
	if hopZeroOut != 500*0.089-routerNumberAt(hopZero, "feeCost", 0) || routerNumberAt(hopOne, "amountIn", 0) != hopZeroOut {
		t.Fatalf("hop0/hop1 net mismatch: %v / %v", hopZeroOut, routerNumberAt(hopOne, "amountIn", 0))
	}
	if legFee := routerNumberAt(routerListAt(hopZero, "legs")[0], "feeCost", 0); routerNumberAt(steps[0], "expectedFeeCost", -1) != legFee {
		t.Fatalf("expectedFeeCost=%v, want %v", steps[0], legFee)
	}
	verdict, err := router.ReconcileExecutionStep(plan, 0, hopZeroOut)
	if err != nil || routerNumberAt(verdict, "expectedOut", 0) != hopZeroOut || routerNumberAt(verdict, "shortfall", -1) != 0 || routerNumberAt(verdict, "scale", 0) != 1 || routerStringAt(verdict, "verdict", "") != "proceed" {
		t.Fatalf("perfect fill must proceed with zero shortfall, got %v (%v)", verdict, err)
	}
	for _, entry := range routerListAt(verdict, "resizedSteps") {
		if routerNumberAt(entry, "amount", 0) != routerNumberAt(entry, "previousAmount", 0) {
			t.Fatalf("hop 1 keeps its size, got %v", entry)
		}
	}
	if routerNumberAt(steps[0], "notionalQuote", 0) != 44.5 || router.stepExpectedOut(steps[1]) != routerNumberAt(hopOne, "amountOut", 0) {
		t.Fatalf("gross notional or buy expectedOut mismatch")
	}
	if got := router.stepExpectedOut(map[string]any{"side": "sell", "amount": 10.0, "expectedPrice": 2.0}); got != 20 {
		t.Fatalf("a hand-built plan is unchanged, got %v", got)
	}
}

func TestOrderRouterUnwindIsNeverAutomaticAndNeverNetsAcrossVenues(t *testing.T) {
	router, fixture := routerTestRouter(t), routerFixture(t)
	unwind := router.BuildUnwindPlan(routerDictAt(routerDictAt(fixture, "reports"), "haltedCrossVenue"))
	if unwind["requiresConfirmation"] != true || unwind["automatic"] != false || routerNumberAt(unwind, "residualCount", 0) != 2 {
		t.Fatalf("unexpected unwind header: %v", unwind)
	}
	steps := unwind["steps"].([]map[string]any)
	if routerStringAt(steps[0], "exchangeId", "") != "binance" || routerStringAt(steps[1], "exchangeId", "") != "mexc" {
		t.Fatal("residuals are unwound in reverse execution order")
	}
	if routerStringAt(steps[1], "side", "") != "buy" || !routerBoolAt(steps[1], "reachesFrom", false) {
		t.Fatal("leftover quote buys DOGE back to from-asset")
	}
	if routerStringAt(steps[0], "side", "") != "sell" || routerBoolAt(steps[0], "reachesFrom", true) {
		t.Fatal("selling SOL for USDT is not yet DOGE")
	}
}

func TestOrderRouterUnwindBuyNeverSpendsMoreThanTheResidualHolds(t *testing.T) {
	router, fixture := routerTestRouter(t), routerFixture(t)
	steps := router.BuildUnwindPlan(routerDictAt(routerDictAt(fixture, "reports"), "haltedCrossVenue"))["steps"].([]map[string]any)
	sell, buy := steps[0], steps[1]
	if routerStringAt(buy, "side", "") != "buy" || routerStringAt(sell, "side", "") != "sell" {
		t.Fatal("unexpected unwind sides")
	}
	spend := routerNumberAt(buy, "amount", 0) * routerNumberAt(buy, "limitPrice", 0)
	if math.Abs(spend-44.5) > 1e-9 || !routerNumbersMatch(routerNumberAt(buy, "notionalQuote", 0), spend) {
		t.Fatalf("buy spend/notional mismatch: spend=%v notional=%v", spend, buy["notionalQuote"])
	}
	if !routerNumbersMatch(routerNumberAt(sell, "amount", 0), 0.2) || !routerNumbersMatch(routerNumberAt(sell, "notionalQuote", 0), 0.2*routerNumberAt(sell, "limitPrice", 0)) {
		t.Fatalf("sell amount/notional mismatch: %v", sell)
	}
}

type orderRouterStubVenue struct {
	IExchange
	mutex             sync.Mutex
	calls             []string
	fillRatio         float64
	failCreate        bool
	features          map[string]any
	markets           map[string]any
	balanceFn         func() (Balances, error)
	fetchOrderResults []Order
	fetchOrderThrows  bool
	cancelThrows      bool
	createdStatus     string
	feeToCharge       Fee
	tradeFeesToCharge []Fee
	paramsSeen        []map[string]any
	failCreateTimes   int
	timeoutCreate     bool
}

func newOrderRouterStubVenue(fillRatio float64, failCreate bool) *orderRouterStubVenue {
	return &orderRouterStubVenue{
		calls: []string{}, fillRatio: fillRatio, failCreate: failCreate,
		features: map[string]any{"spot": map[string]any{"createOrder": map[string]any{"timeInForce": []any{"GTC", "IOC"}}}},
		markets:  map[string]any{"BTC/USDT": routerStubMarket()},
	}
}

func (this *orderRouterStubVenue) FetchOrder(id string, options ...FetchOrderOptions) (Order, error) {
	this.record("fetchOrder:" + id)
	if this.fetchOrderThrows {
		return Order{}, ExchangeError("stub cannot read the order back")
	}
	this.mutex.Lock()
	defer this.mutex.Unlock()
	if len(this.fetchOrderResults) > 0 {
		next := this.fetchOrderResults[0]
		this.fetchOrderResults = this.fetchOrderResults[1:]
		return next, nil
	}
	return routerStubOrder(id, "closed", 0, 0, 0), nil
}

func (this *orderRouterStubVenue) CancelOrder(id string, options ...CancelOrderOptions) (Order, error) {
	this.record("cancelOrder:" + id)
	if this.cancelThrows {
		return Order{}, ExchangeError("stub refuses to cancel")
	}
	status := "canceled"
	return Order{Id: &id, Status: &status}, nil
}

func routerStubOrder(id, status string, filled, average, cost float64) Order {
	return Order{Id: &id, Status: &status, Filled: &filled, Average: &average, Cost: &cost}
}

func (this *orderRouterStubVenue) record(call string) {
	this.mutex.Lock()
	defer this.mutex.Unlock()
	this.calls = append(this.calls, call)
}

func (this *orderRouterStubVenue) callLog() []string {
	this.mutex.Lock()
	defer this.mutex.Unlock()
	return append([]string{}, this.calls...)
}

func (this *orderRouterStubVenue) LoadMarkets(params ...any) (map[string]MarketInterface, error) {
	this.record("loadMarkets")
	return map[string]MarketInterface{}, nil
}

func (this *orderRouterStubVenue) GetMarkets() map[string]any  { return this.markets }
func (this *orderRouterStubVenue) GetFeatures() map[string]any { return this.features }
func (this *orderRouterStubVenue) AmountToPrecision(symbol *string, amount any) *string {
	s := strconv.FormatFloat(routerToNumber(amount, 0), 'f', -1, 64)
	return &s
}
func (this *orderRouterStubVenue) PriceToPrecision(symbol *string, price any) *string {
	s := strconv.FormatFloat(routerToNumber(price, 0), 'f', -1, 64)
	return &s
}

func (this *orderRouterStubVenue) FetchBalance(params ...any) (Balances, error) {
	this.record("fetchBalance")
	if this.balanceFn != nil {
		return this.balanceFn()
	}
	usdt, btc, zero := 1000.0, 1.0, 0.0
	return Balances{Free: map[string]*float64{"USDT": &usdt, "BTC": &btc, "ZERO": &zero}, Total: map[string]*float64{"USDT": &usdt, "BTC": &btc}}, nil
}

func (this *orderRouterStubVenue) CreateOrder(symbol, typeVar, side string, amount float64, options ...CreateOrderOptions) (Order, error) {
	opts := CreateOrderOptionsStruct{}
	for _, option := range options {
		option(&opts)
	}
	this.record("createOrder:" + typeVar + ":" + side + ":" + strconv.FormatFloat(amount, 'f', -1, 64))
	seen := map[string]any{}
	if opts.Params != nil {
		for k, v := range *opts.Params {
			seen[k] = v
		}
	}
	this.mutex.Lock()
	this.paramsSeen = append(this.paramsSeen, seen)
	relent := this.failCreateTimes > 0
	if relent {
		this.failCreateTimes--
	}
	this.mutex.Unlock()
	if this.timeoutCreate {
		return Order{}, RequestTimeout("stub timed out")
	}
	if relent {
		return Order{}, ExchangeError("stub refuses, for now")
	}
	if this.failCreate {
		return Order{}, ExchangeError("stub refuses")
	}
	status, average := "closed", 100.0
	if this.createdStatus != "" {
		status = this.createdStatus
	}
	if opts.Price != nil {
		average = *opts.Price
	}
	filled := amount * this.fillRatio
	order := routerStubOrder("stub-order", status, filled, average, filled*average)
	if text, ok := seen["clientOrderId"].(string); ok {
		order.ClientOrderId = &text
	}
	if this.feeToCharge.Currency != nil {
		order.Fee = this.feeToCharge
	}
	for _, fee := range this.tradeFeesToCharge {
		order.Trades = append(order.Trades, Trade{Fee: fee})
	}
	return order, nil
}

func routerStubVenues(venues map[string]*orderRouterStubVenue) map[string]IExchange {
	widened := make(map[string]IExchange, len(venues))
	for id, venue := range venues {
		widened[id] = venue
	}
	return widened
}

func TestOrderRouterPlanAgeIsReportedAndRefusedOnlyWhenAsked(t *testing.T) {
	router := routerTestRouter(t)
	route := routerOneLegRoute("buy", "BTC", "USDT", 0.2, 100)
	route["calculatedAt"] = 1000000.0
	plan := routerMustPlan(router.BuildExecutionPlan(route, nil))
	pinned := routerTestRouter(t)
	pinned.NowMs = func() float64 { return 1060000 }
	report := routerExecOK(t, pinned, plan, routerOneStub(newOrderRouterStubVenue(1, false)), routerSeqOpts("allowReexecution", true))
	if routerNumberAt(report, "planAgeMs", 0) != 60000 || routerStringAt(routerStep0(report), "status", "") != "filled" {
		t.Fatalf("default age report mismatch: %v", report)
	}
	strict := newOrderRouterStubVenue(1, false)
	if _, err := pinned.Execute(plan, routerOneStub(strict), routerSeqOpts("allowReexecution", true, "maxPlanAgeMs", 30000.0)); err == nil {
		t.Fatal("a stale plan must be refused under a limit")
	}
	routerAssertNoCalls(t, strict, "refused before anything reached the venue")
	passed := routerExecOK(t, pinned, plan, routerOneStub(newOrderRouterStubVenue(1, false)), routerSeqOpts("allowReexecution", true, "maxPlanAgeMs", 120000.0))
	if routerStringAt(routerStep0(passed), "status", "") != "filled" {
		t.Fatal("a fresh-enough plan executes")
	}
	undated := routerBuyPlan(router, 0.2, 100, nil)
	undatedReport := routerExecOK(t, pinned, undated, routerOneStub(newOrderRouterStubVenue(1, false)), routerSeqOpts("allowReexecution", true))
	if routerNumberAt(undatedReport, "planAgeMs", 0) != -1 {
		t.Fatalf("unknown age must be -1, got %v", undatedReport["planAgeMs"])
	}
	if _, err := pinned.Execute(undated, routerOneStub(newOrderRouterStubVenue(1, false)), routerSeqOpts("allowReexecution", true, "maxPlanAgeMs", 30000.0)); err == nil {
		t.Fatal("an undatable plan must be refused under a limit")
	}
}

func TestOrderRouterBalancesShapes(t *testing.T) {
	router := routerTestRouter(t)
	nested, err := router.RouteQuery("USDT", "BTC", map[string]any{"balances": map[string]any{"mexc": map[string]any{"USDT": 100.0, "BTC": 0.5}}})
	if err != nil || !strings.Contains(nested, "mexc.BTC%3A0.5") || !strings.Contains(nested, "mexc.USDT%3A100") {
		t.Fatalf("nested wallet: %s (%v)", nested, err)
	}
	if flat, err := router.RouteQuery("USDT", "BTC", map[string]any{"balances": map[string]any{"USDT": 100.0}}); err != nil || !strings.Contains(flat, "USDT%3A100") {
		t.Fatalf("flat wallet: %s (%v)", flat, err)
	}
	if body, err := router.RouteBody("USDT", "BTC", map[string]any{"balances": map[string]any{"mexc": map[string]any{"USDT": 100.0}}, "amountIn": 20.0}); err != nil || body["balances"] != "mexc.USDT:100" {
		t.Fatalf("body balances: %v (%v)", body, err)
	}
	_, err = router.RouteBody("USDT", "BTC", map[string]any{"balances": 12345.0})
	routerAssertErrCode(t, err, "BadRequest", "number is not a wallet")
	_, err = router.RouteQuery("USDT", "BTC", map[string]any{"bridges": map[string]any{"nope": true}})
	routerAssertErrCode(t, err, "BadRequest", "unrenderable param")
}

func TestOrderRouterPlanShapingRefused(t *testing.T) {
	router := routerTestRouter(t)
	_, err := router.Execute(routerBuyPlan(router, 0.2, 100, nil), routerOneStub(newOrderRouterStubVenue(1, false)), map[string]any{"slippageBps": 1000.0, "usdRates": routerUsdRates()})
	routerAssertErrCode(t, err, "BadRequest", "shaping already-built plan")
}

func TestOrderRouterCapNamesMissingHalf(t *testing.T) {
	router := routerTestRouter(t)
	_, err := router.Execute(routerBuyPlan(router, 0.2, 100, nil), routerOneStub(newOrderRouterStubVenue(1, false)), map[string]any{"maxNotionalUsd": 25.0})
	routerAssertErrSubstr(t, err, "usdRates", "refusal names missing half")
}

func TestOrderRouterExecutePlacesByDefault(t *testing.T) {
	router := routerTestRouter(t)
	venue := newOrderRouterStubVenue(1, false)
	report := routerExecOK(t, router, routerBuyPlan(router, 0.2, 100, nil), routerOneStub(venue), map[string]any{"usdRates": routerUsdRates(), "idempotencyKey": "default-is-live"})
	if report["dryRun"] != false || report["strategy"] != "sequential" || routerNumberAt(report, "ordersPlaced", -1) != 1 || routerStringAt(routerStep0(report), "status", "") != "filled" || len(venue.callLog()) == 0 {
		t.Fatalf("default execute mismatch: %v calls=%v", report, venue.callLog())
	}
}

func TestOrderRouterRehearsalIsDryRun(t *testing.T) {
	router, plan := routerTestRouter(t), routerBuyPlan(routerTestRouter(t), 0.2, 100, nil)
	rehearsed := newOrderRouterStubVenue(1, false)
	report := routerExecOK(t, router, plan, routerOneStub(rehearsed), map[string]any{"strategy": "limit_protected", "dryRun": true, "usdRates": routerUsdRates()})
	if report["dryRun"] != true || report["strategy"] != "limit_protected" || routerNumberAt(report, "ordersPlaced", -1) != 0 || routerNumberAt(report, "wouldPlaceOrders", -1) != 1 || routerStringAt(routerStep0(report), "status", "") != "planned" {
		t.Fatalf("rehearsal mismatch: %v", report)
	}
	routerAssertNoCalls(t, rehearsed, "not one call reached the venue")
	loose := newOrderRouterStubVenue(1, false)
	ran := routerExecOK(t, router, plan, routerOneStub(loose), map[string]any{"dryRun": "true", "usdRates": routerUsdRates(), "idempotencyKey": "loose-dryrun"})
	if ran["dryRun"] != false || len(loose.callLog()) == 0 {
		t.Fatal("only exact bool true rehearses")
	}
}

func TestOrderRouterDryRunIsNotAStrategy(t *testing.T) {
	router := routerTestRouter(t)
	_, err := router.Execute(routerBuyPlan(router, 0.2, 100, nil), routerOneStub(newOrderRouterStubVenue(1, false)), map[string]any{"strategy": "dry_run", "usdRates": routerUsdRates()})
	routerAssertErrCode(t, err, "BadRequest", "dry_run is not a strategy")
}

func TestOrderRouterRefusesToGoLiveWithoutAWayToValueTheTradeWhenACapIsSet(t *testing.T) {
	router := routerTestRouter(t)
	plan, venue := routerBuyPlan(router, 0.2, 100, nil), newOrderRouterStubVenue(1, false)
	_, err := router.Execute(plan, routerOneStub(venue), map[string]any{"strategy": "sequential", "maxNotionalUsd": 25.0})
	routerAssertErrCode(t, err, "ExchangeError", "unvaluable plan refused")
	routerAssertNoCreateOrder(t, venue)
	report := routerExecOK(t, router, plan, routerOneStub(newOrderRouterStubVenue(1, false)), map[string]any{"strategy": "sequential"})
	if routerStringAt(routerStep0(report), "status", "") != "filled" {
		t.Fatalf("uncapped plan goes through, got %v", report["steps"])
	}
}

func TestOrderRouterRefusesToGoLiveAboveACapTheCallerSet(t *testing.T) {
	router := routerTestRouter(t)
	plan, venue := routerBuyPlan(router, 5, 100, nil), newOrderRouterStubVenue(1, false)
	_, err := router.Execute(plan, routerOneStub(venue), routerSeqOpts("maxNotionalUsd", 25.0))
	routerAssertErrCode(t, err, "ExchangeError", "500 USD refused under 25 USD cap")
	routerAssertNoCreateOrder(t, venue)
	report := routerExecOK(t, router, plan, routerOneStub(newOrderRouterStubVenue(1, false)), routerSeqOpts())
	if routerStringAt(routerStep0(report), "status", "") != "filled" {
		t.Fatalf("uncapped 500 USD fills, got %v", report["steps"])
	}
}

func TestOrderRouterSequentialPlacesIocLimitOrdersInPlanOrder(t *testing.T) {
	router, venue := routerTestRouter(t), newOrderRouterStubVenue(1, false)
	report := routerExecOK(t, router, routerBuyPlan(router, 0.2, 100, map[string]any{"slippageBps": 100.0}), routerOneStub(venue), routerSeqOpts())
	step := routerStep0(report)
	if report["dryRun"] != false || routerNumberAt(report, "ordersPlaced", 0) != 1 || report["halted"] != false {
		t.Fatalf("report mismatch: %v", report)
	}
	if routerStringAt(step, "status", "") != "filled" || routerStringAt(step, "outAsset", "") != "BTC" || routerNumberAt(step, "outAmount", 0) != 0.2 || routerStringAt(step, "inAsset", "") != "USDT" {
		t.Fatalf("step mismatch: %v", step)
	}
	if got := venue.callLog(); len(got) != 1 || got[0] != "createOrder:limit:buy:0.2" {
		t.Fatalf("one IOC limit order, got %v", got)
	}
}

func TestOrderRouterSequentialObeysTheHaltVerdict(t *testing.T) {
	router, venue := routerTestRouter(t), newOrderRouterStubVenue(0.5, false)
	report := routerExecOK(t, router, routerMustPlan(router.BuildExecutionPlan(routerTwoHopRoute(), nil)), routerOneStub(venue), routerSeqOpts())
	if report["halted"] != true || routerStringAt(report, "haltReason", "") != "shortfall_exceeds_tolerance" || routerNumberAt(report, "haltStepIndex", -99) != 0 || routerNumberAt(report, "ordersPlaced", 0) != 1 {
		t.Fatalf("halt mismatch: %v", report)
	}
	if routerStringAt(report["steps"].([]map[string]any)[1], "status", "") != "skipped" || len(venue.callLog()) != 1 {
		t.Fatalf("downstream step / calls mismatch: %v %v", report["steps"], venue.callLog())
	}
	unwind := router.BuildUnwindPlan(report)
	step := routerStep0(unwind)
	if routerNumberAt(unwind, "residualCount", 0) != 1 || routerStringAt(step, "side", "") != "sell" || !routerBoolAt(step, "reachesFrom", false) {
		t.Fatalf("unwind mismatch: %v", unwind)
	}
}

func TestOrderRouterMarketOrderNeedsBothAMissingIocAndAnExplicitOptIn(t *testing.T) {
	router := routerTestRouter(t)
	plan := routerBuyPlan(router, 0.2, 100, nil)
	gtcOnly := map[string]any{"spot": map[string]any{"createOrder": map[string]any{"timeInForce": []any{"GTC"}}}}
	for _, tc := range []struct {
		features map[string]any
		opts     map[string]any
		status   string
		errCode  string
		wantCall string
	}{
		{gtcOnly, routerSeqOpts(), "failed", "NotSupported", ""},
		{gtcOnly, routerSeqOpts("allowMarketOrders", true, "allowReexecution", true), "filled", "", "createOrder:market:buy:0.2"},
		{gtcOnly, routerSeqOpts("allowMarketOrders", true, "maxNotionalUsd", 1000.0, "allowReexecution", true), "failed", "NotSupported", ""},
		{map[string]any{}, routerSeqOpts("allowReexecution", true), "filled", "", "createOrder:limit:buy:0.2"},
	} {
		v := newOrderRouterStubVenue(1, false)
		v.features = tc.features
		step := routerStep0(routerExecOK(t, router, plan, routerOneStub(v), tc.opts))
		if routerStringAt(step, "status", "") != tc.status || (tc.errCode != "" && routerStringAt(step, "errorCode", "") != tc.errCode) {
			t.Fatalf("opts %v: got step %v, want %s/%s", tc.opts, step, tc.status, tc.errCode)
		}
		if tc.wantCall == "" {
			routerAssertNoCalls(t, v, "refused before dispatch")
		} else if got := v.callLog(); len(got) != 1 || got[0] != tc.wantCall {
			t.Fatalf("expected %s, got %v", tc.wantCall, got)
		}
	}
}

func TestOrderRouterParallelWithinHopContainsAFailingLeg(t *testing.T) {
	router := routerTestRouter(t)
	plan := routerMustPlan(router.BuildExecutionPlan(routerMultiLegRoute("good", "bad", "good2"), nil))
	venues := routerStubVenues(map[string]*orderRouterStubVenue{"good": newOrderRouterStubVenue(1, false), "bad": newOrderRouterStubVenue(1, true), "good2": newOrderRouterStubVenue(1, false)})
	report := routerExecOK(t, router, plan, venues, map[string]any{"strategy": "parallel_within_hop", "usdRates": routerUsdRates()})
	steps := report["steps"].([]map[string]any)
	if routerStringAt(steps[0], "status", "") != "filled" || routerStringAt(steps[1], "status", "") != "failed" || routerStringAt(steps[2], "status", "") != "filled" {
		t.Fatalf("sibling leg statuses: %v %v %v", steps[0]["status"], steps[1]["status"], steps[2]["status"])
	}
	reportErrors := report["errors"].([]map[string]any)
	if len(reportErrors) != 1 || routerStringAt(reportErrors[0], "exchangeId", "") != "bad" || report["halted"] != true || routerStringAt(report, "haltReason", "") != "order_failed" {
		t.Fatalf("error/halt mismatch: errors=%v halted=%v reason=%v", reportErrors, report["halted"], report["haltReason"])
	}
}

func TestOrderRouterBestEffortRefusesMultiHopAndDemandsItsAcknowledgements(t *testing.T) {
	router, venue := routerTestRouter(t), newOrderRouterStubVenue(1, false)
	venues := routerOneStub(venue)
	multiHop := routerMustPlan(router.BuildExecutionPlan(routerTwoHopRoute(), nil))
	singleHop := routerBuyPlan(router, 0.2, 100, nil)
	for _, tc := range []struct {
		plan, opts map[string]any
		code       string
	}{
		{multiHop, map[string]any{"strategy": "best_effort", "usdRates": routerUsdRates(), "acknowledgeDispersion": true, "maxOrders": 5.0}, "NotSupported"},
		{singleHop, map[string]any{"strategy": "best_effort", "usdRates": routerUsdRates(), "maxOrders": 5.0}, "BadRequest"},
		{singleHop, map[string]any{"strategy": "best_effort", "usdRates": routerUsdRates(), "acknowledgeDispersion": true}, "BadRequest"},
	} {
		_, err := router.Execute(tc.plan, venues, tc.opts)
		routerAssertErrCode(t, err, tc.code, fmt.Sprintf("best_effort %v", tc.opts))
	}
	routerAssertNoCalls(t, venue, "none of the three refusals reached the venue")
}

func TestOrderRouterBestEffortStopsAtMaxOrdersAndNeverHalts(t *testing.T) {
	router := routerTestRouter(t)
	plan := routerMustPlan(router.BuildExecutionPlan(routerMultiLegRoute("a", "b", "c"), nil))
	c := newOrderRouterStubVenue(1, false)
	venues := routerStubVenues(map[string]*orderRouterStubVenue{"a": newOrderRouterStubVenue(1, false), "b": newOrderRouterStubVenue(0.01, false), "c": c})
	report := routerExecOK(t, router, plan, venues, map[string]any{"strategy": "best_effort", "usdRates": routerUsdRates(), "acknowledgeDispersion": true, "maxOrders": 2.0})
	third := report["steps"].([]map[string]any)[2]
	if routerNumberAt(report, "ordersPlaced", 0) != 2 || routerStringAt(third, "status", "") != "skipped" || routerStringAt(third, "errorCode", "") != "max_orders_reached" || report["halted"] != false {
		t.Fatalf("best_effort maxOrders mismatch: %v", report)
	}
	routerAssertNoCalls(t, c, "capped leg never reached venue")
}

func TestOrderRouterPerCallCapOverridesTheClientLevelOneInBothDirections(t *testing.T) {
	client := routerNew(t, map[string]any{"apiKey": "k", "maxNotionalUsd": 100})
	plan, markets := routerBuyPlan(client, 0.005, 100000, map[string]any{"slippageBps": 0.0}), routerPermissiveStubMarkets()
	if v := client.CheckExecutionPlanSafety(plan, markets, map[string]any{"usdRates": routerUsdRates()}); len(v) != 1 || routerStringAt(v[0], "code", "") != "notional_exceeds_cap" || routerNumberAt(v[0], "limit", 0) != 100 {
		t.Fatalf("client cap 100 should bind, got %v", v)
	}
	if got := client.CheckExecutionPlanSafety(plan, markets, map[string]any{"usdRates": routerUsdRates(), "maxNotionalUsd": 1000.0}); len(got) != 0 {
		t.Fatalf("per-call cap 1000 lets it through, got %v", routerCodes(got))
	}
	if v := client.CheckExecutionPlanSafety(plan, markets, map[string]any{"usdRates": routerUsdRates(), "maxNotionalUsd": 10.0}); len(v) != 1 || routerNumberAt(v[0], "limit", 0) != 10 {
		t.Fatalf("per-call cap 10 binds, got %v", v)
	}
	step := routerContainer(routerListAt(plan, "steps")[0])
	if err := client.assertUnderCap(step, 0.005, 100000, routerUsdRates(), map[string]any{"maxNotionalUsd": 100.0}); err == nil {
		t.Fatal("500 USD against a 100 USD cap is refused")
	}
	if err := client.assertUnderCap(step, 0.005, 100000, routerUsdRates(), map[string]any{"maxNotionalUsd": 1000.0}); err != nil {
		t.Fatalf("per-call 1000 USD cap passes: %v", err)
	}
	if err := routerTestRouter(t).assertUnderCap(step, 0.005, 100000, map[string]any{}, map[string]any{}); err != nil {
		t.Fatalf("uncapped does not ask for a rate: %v", err)
	}
}

func TestOrderRouterBestEffortDerivesTheHopCountFromTheSteps(t *testing.T) {
	router := routerTestRouter(t)
	withoutHopCount := map[string]any{}
	for k, v := range routerMustPlan(router.BuildExecutionPlan(routerTwoHopRoute(), nil)) {
		if k != "hopCount" {
			withoutHopCount[k] = v
		}
	}
	if _, present := withoutHopCount["hopCount"]; present || len(routerListAt(withoutHopCount, "steps")) != 2 {
		t.Fatal("expected 2-hop plan without hopCount")
	}
	venue := newOrderRouterStubVenue(0.1, false)
	if _, err := router.Execute(withoutHopCount, routerOneStub(venue), map[string]any{"strategy": "best_effort", "usdRates": routerUsdRates(), "acknowledgeDispersion": true, "maxOrders": 5.0}); err == nil {
		t.Fatal("best_effort across a bridge is refused")
	}
	routerAssertNoCalls(t, venue, "not one order was placed")
}

func TestOrderRouterVenueSupportsIocReadsADictionary(t *testing.T) {
	router := routerTestRouter(t)
	makeFeat := func(tif map[string]any) map[string]any {
		return map[string]any{"spot": map[string]any{"createOrder": map[string]any{"timeInForce": tif}}}
	}
	noIocFeatures := makeFeat(map[string]any{"IOC": false, "FOK": false, "PO": false, "GTD": false, "GTC": true})
	for _, tc := range []struct {
		features map[string]any
		want     bool
	}{
		{noIocFeatures, false},
		{makeFeat(map[string]any{"IOC": true, "FOK": true, "PO": true, "GTD": false, "GTC": true}), true},
		{makeFeat(map[string]any{"GTC": true}), false},
		{map[string]any{}, true},
	} {
		v := newOrderRouterStubVenue(1, false)
		v.features = tc.features
		if router.venueSupportsIoc(v) != tc.want {
			t.Fatalf("venueSupportsIoc(%v) = %v, want %v", tc.features, !tc.want, tc.want)
		}
	}
	plan := routerBuyPlan(router, 0.2, 100, nil)
	noIoc := newOrderRouterStubVenue(1, false)
	noIoc.features = noIocFeatures
	if refused := routerExecOK(t, router, plan, routerOneStub(noIoc), routerSeqOpts()); routerStringAt(routerStep0(refused), "errorCode", "") != "NotSupported" {
		t.Fatalf("step should refuse, got %v", refused["steps"])
	}
	routerAssertNoCalls(t, noIoc, "IOC never sent")
	allowed := newOrderRouterStubVenue(1, false)
	allowed.features = noIocFeatures
	placed := routerExecOK(t, router, plan, routerOneStub(allowed), routerSeqOpts("allowMarketOrders", true, "allowReexecution", true))
	if routerStringAt(routerStep0(placed), "status", "") != "filled" || len(allowed.callLog()) != 1 || allowed.callLog()[0] != "createOrder:market:buy:0.2" {
		t.Fatalf("opt-in market order mismatch: %v %v", placed["steps"], allowed.callLog())
	}
}

func TestOrderRouterLimitProtectedRefusesAZeroPollInterval(t *testing.T) {
	router := routerTestRouter(t)
	plan := routerBuyPlan(router, 0.0002, 100000, map[string]any{"slippageBps": 0.0})
	for _, interval := range []float64{0.0, -1.0} {
		venue := newOrderRouterStubVenue(1, false)
		venue.createdStatus = "open"
		if _, err := router.Execute(plan, routerOneStub(venue), map[string]any{"strategy": "limit_protected", "usdRates": routerUsdRates(), "orderTimeoutMs": 4.0, "pollIntervalMs": interval}); err == nil {
			t.Fatalf("pollIntervalMs %v must be refused", interval)
		}
		routerAssertNoCalls(t, venue, "nothing may reach the venue")
	}
	ok := newOrderRouterStubVenue(1, false)
	ok.createdStatus = "open"
	ok.fetchOrderResults = []Order{routerStubOrder("stub-order", "closed", 0.0002, 100000, 20)}
	report := routerExecOK(t, router, plan, routerOneStub(ok), map[string]any{"strategy": "limit_protected", "usdRates": routerUsdRates(), "orderTimeoutMs": 4.0, "pollIntervalMs": 1.0})
	if routerStringAt(routerStep0(report), "status", "") != "filled" {
		t.Fatalf("ordinary interval still fills, got %v", report["steps"])
	}
}

func TestOrderRouterLimitProtectedKeepsAVenueSideCancelFill(t *testing.T) {
	router := routerTestRouter(t)
	plan := routerBuyPlan(router, 0.0002, 100000, map[string]any{"slippageBps": 0.0})
	venue := newOrderRouterStubVenue(1, false)
	venue.createdStatus, venue.cancelThrows = "open", true
	venue.fetchOrderResults = []Order{routerStubOrder("stub-order", "open", 0, 0, 0), routerStubOrder("stub-order", "canceled", 0.0001, 100000, 10)}
	report := routerExecOK(t, router, plan, routerOneStub(venue), map[string]any{"strategy": "limit_protected", "usdRates": routerUsdRates(), "orderTimeoutMs": 2.0, "pollIntervalMs": 1.0})
	if routerCallLogHas(venue.callLog(), "cancelOrder:stub-order") {
		t.Fatal("an order the venue already closed is not cancelled again")
	}
	step := routerStep0(report)
	if routerStringAt(step, "status", "") != "partial" || !routerNumbersMatch(routerNumberAt(step, "filledAmount", 0), 0.0001) || !routerNumbersMatch(routerNumberAt(step, "outAmount", 0), 0.0001) || routerStringAt(step, "orderId", "") != "stub-order" {
		t.Fatalf("venue-side cancel partial fill mismatch: %v", step)
	}
	if len(report["openOrders"].([]map[string]any)) != 0 {
		t.Fatalf("nothing is open, got %v", report["openOrders"])
	}
	unwind := router.BuildUnwindPlan(report)
	if routerNumberAt(unwind, "residualCount", 0) != 1 || !routerNumbersMatch(routerNumberAt(routerListAt(unwind, "steps")[0], "amount", 0), 0.0001) {
		t.Fatalf("unwind mismatch: %v", unwind)
	}
}

func TestOrderRouterOrderIdSurvivesAFailureAfterCreate(t *testing.T) {
	router := routerTestRouter(t)
	plan := routerBuyPlan(router, 0.0002, 100000, map[string]any{"slippageBps": 0.0})
	venue := newOrderRouterStubVenue(1, false)
	venue.createdStatus, venue.fetchOrderThrows = "open", true
	report := routerExecOK(t, router, plan, routerOneStub(venue), map[string]any{"strategy": "limit_protected", "usdRates": routerUsdRates(), "orderTimeoutMs": 4.0, "pollIntervalMs": 1.0})
	step, openOrders := routerStep0(report), report["openOrders"].([]map[string]any)
	if routerStringAt(step, "status", "") != "outcome_unknown" || routerStringAt(report, "haltReason", "") != "outcome_unknown" || routerStringAt(step, "orderId", "") != "stub-order" {
		t.Fatalf("unknown-outcome step mismatch: step=%v halt=%v", step, report["haltReason"])
	}
	if len(openOrders) != 1 || routerStringAt(openOrders[0], "orderId", "") != "stub-order" || routerStringAt(openOrders[0], "exchangeId", "") != "stub" || routerStringAt(openOrders[0], "reason", "") != "outcome_unknown" {
		t.Fatalf("openOrders mismatch: %v", openOrders)
	}
	other := newOrderRouterStubVenue(1, false)
	other.createdStatus = "open"
	okReport := routerExecOK(t, router, plan, routerOneStub(other), routerSeqOpts("allowReexecution", true))
	if routerStringAt(routerStep0(okReport), "orderId", "") != "stub-order" || !routerCallLogHas(other.callLog(), "cancelOrder:stub-order") || len(okReport["openOrders"].([]map[string]any)) != 0 {
		t.Fatalf("immediate resting order mismatch: %v %v", okReport, other.callLog())
	}
}

func routerCallLogHas(log []string, call string) bool {
	for _, entry := range log {
		if entry == call {
			return true
		}
	}
	return false
}

func TestOrderRouterARestingOrderIsCancelled(t *testing.T) {
	router := routerTestRouter(t)
	for _, strategy := range []string{"sequential", "parallel_within_hop", "best_effort"} {
		opts := map[string]any{"strategy": strategy, "usdRates": routerUsdRates()}
		if strategy == "best_effort" {
			opts["acknowledgeDispersion"] = true
			opts["maxOrders"] = 4.0
		}
		for _, tc := range []struct {
			label       string
			setup       func(*orderRouterStubVenue)
			wantStatus  string
			wantOpen    int
			wantReason  string
			wantFilled  float64
			checkCancel bool
		}{
			{"cancelled", func(v *orderRouterStubVenue) {
				v.fetchOrderResults = []Order{routerStubOrder("stub-order", "canceled", 0.0001, 100000, 10)}
			}, "partial", 0, "", 0.0001, true},
			{"cancel_failed", func(v *orderRouterStubVenue) { v.cancelThrows = true }, "outcome_unknown", 1, "cancel_failed", 0, false},
			{"still_open", func(v *orderRouterStubVenue) {
				v.fetchOrderResults = []Order{routerStubOrder("stub-order", "open", 0, 0, 0)}
			}, "outcome_unknown", 1, "still_open", 0, false},
		} {
			v := newOrderRouterStubVenue(1, false)
			v.createdStatus = "open"
			tc.setup(v)
			report := routerExecOK(t, router, routerBuyPlan(router, 0.0002, 100000, map[string]any{"slippageBps": 0.0}), routerOneStub(v), opts)
			step, open := routerStep0(report), report["openOrders"].([]map[string]any)
			if routerStringAt(step, "status", "") != tc.wantStatus || len(open) != tc.wantOpen {
				t.Fatalf("%s/%s: status=%v open=%v", strategy, tc.label, step["status"], open)
			}
			if tc.checkCancel && (!routerCallLogHas(v.callLog(), "cancelOrder:stub-order") || !routerNumbersMatch(routerNumberAt(step, "filledAmount", 0), tc.wantFilled)) {
				t.Fatalf("%s/%s: cancel/fill mismatch calls=%v step=%v", strategy, tc.label, v.callLog(), step)
			}
			if tc.wantOpen == 1 && (routerStringAt(open[0], "reason", "") != tc.wantReason || (tc.wantReason == "cancel_failed" && routerStringAt(open[0], "orderId", "") != "stub-order")) {
				t.Fatalf("%s/%s: openOrders mismatch %v", strategy, tc.label, open)
			}
		}
	}
}

func TestOrderRouterUnknownStrategyIsRefusedEvenInDryRun(t *testing.T) {
	router := routerTestRouter(t)
	_, err := router.Execute(routerBuyPlan(router, 0.2, 100, nil), map[string]IExchange{}, map[string]any{"strategy": "yolo"})
	routerAssertErrCode(t, err, "BadRequest", "unknown strategy refused")
}

func TestOrderRouterAtomicIshDemandsTheWholeRoutePrefunded(t *testing.T) {
	router := routerTestRouter(t)
	plan := routerMustPlan(router.BuildExecutionPlan(routerTwoHopRoute(), nil))
	rich := routerExecOK(t, router, plan, routerOneStub(newOrderRouterStubVenue(1, false)), map[string]any{"strategy": "atomic_ish", "usdRates": routerUsdRates()})
	if routerNumberAt(rich, "ordersPlaced", 0) != 2 {
		t.Fatalf("both hops ran, got %v", rich["ordersPlaced"])
	}
	broke := newOrderRouterStubVenue(1, false)
	broke.balanceFn = func() (Balances, error) {
		usdt, btc := 1.0, 0.0
		return Balances{Free: map[string]*float64{"USDT": &usdt, "BTC": &btc}}, nil
	}
	_, err := router.Execute(plan, routerOneStub(broke), map[string]any{"strategy": "atomic_ish", "usdRates": routerUsdRates(), "allowReexecution": true})
	routerAssertErrCode(t, err, "InsufficientFunds", "underfunded route refused")
}

type routerRecording struct {
	url, method string
	body        map[string]any
}

func routerRecordingRouterFull(t *testing.T, config, body map[string]any) (*OrderRouter, *routerRecording) {
	t.Helper()
	router, seen := routerNew(t, config), &routerRecording{}
	router.Transport = func(url, method string, requestBody map[string]any) (map[string]any, error) {
		seen.url, seen.method, seen.body = url, method, requestBody
		return body, nil
	}
	return router, seen
}

func routerRecordingRouter(t *testing.T, config, body map[string]any) (*OrderRouter, *string) {
	t.Helper()
	router, seen := routerRecordingRouterFull(t, config, body)
	return router, &seen.url
}

func TestOrderRouterFetchRouteRefusesNeitherOrBothAmounts(t *testing.T) {
	router, lastUrl := routerRecordingRouter(t, map[string]any{"apiKey": "k"}, map[string]any{})
	for _, params := range []map[string]any{{}, {"amountIn": 1.0, "amountOut": 1.0}} {
		_, err := router.FetchRoute("USDT", "BTC", params)
		routerAssertErrCode(t, err, "BadRequest", fmt.Sprintf("params %v", params))
	}
	if *lastUrl != "" {
		t.Fatalf("neither reached the wire, got %v", *lastUrl)
	}
}

func TestOrderRouterFetchRouteBuildsADeterministicQuery(t *testing.T) {
	router, lastUrl := routerRecordingRouter(t, map[string]any{"apiKey": "k", "baseUrl": "https://example.test/api/"}, map[string]any{"hops": []any{}})
	if _, err := router.FetchRoute("usdt", "btc", map[string]any{"amountIn": 0.001, "strategy": "split_capped", "maxVenues": 3.0, "exchanges": []any{"binance", "kraken"}, "certified": true}); err != nil {
		t.Fatalf("fetchRoute: %v", err)
	}
	expected := "https://example.test/api/route?from=USDT&to=BTC&amountIn=0.001&strategy=split_capped&maxVenues=3&exchanges=binance%2Ckraken&certified=true"
	if *lastUrl != expected {
		t.Fatalf("query mismatch\n got %v\nwant %v", *lastUrl, expected)
	}
}

func TestOrderRouterFetchRouteWithBalancesIsPostedAndNeverInTheUrl(t *testing.T) {
	router, seen := routerRecordingRouterFull(t, map[string]any{"apiKey": "k", "baseUrl": "https://example.test/api"}, map[string]any{"hops": []any{}, "balancesApplied": "binance.BTC:1,binance.USDT:1000"})
	if _, err := router.FetchRoute("usdt", "btc", map[string]any{"amountIn": 10.0, "balances": "binance.USDT:1000,binance.BTC:1", "certified": true, "maxVenues": 2.0}); err != nil {
		t.Fatalf("fetchRoute: %v", err)
	}
	if seen.method != "POST" || seen.url != "https://example.test/api/route" || strings.Contains(seen.url, "balances") || strings.Contains(seen.url, "1000") {
		t.Fatalf("method/url mismatch: %s %s", seen.method, seen.url)
	}
	if seen.body["from"] != "USDT" || seen.body["to"] != "BTC" || seen.body["balances"] != "binance.USDT:1000,binance.BTC:1" || seen.body["amountIn"] != 10.0 || seen.body["certified"] != true || seen.body["maxVenues"] != 2.0 {
		t.Fatalf("body mismatch: %#v", seen.body)
	}
}

func TestOrderRouterFetchRouteEmptyBalancesStillPosted(t *testing.T) {
	router, seen := routerRecordingRouterFull(t, map[string]any{"apiKey": "k", "baseUrl": "https://example.test/api"}, map[string]any{"hops": []any{}, "balanceEntryCount": 0.0})
	if _, err := router.FetchRoute("usdt", "btc", map[string]any{"amountIn": 10.0, "balances": ""}); err != nil || seen.method != "POST" || seen.body["balances"] != "" {
		t.Fatalf("empty balances POST mismatch: err=%v method=%s body=%#v", err, seen.method, seen.body)
	}
}

func TestOrderRouterReadOnlyEndpointsHitTheirOwnPaths(t *testing.T) {
	router, seen := routerRecordingRouterFull(t, map[string]any{"apiKey": "k", "baseUrl": "https://example.test/api"}, map[string]any{"status": "ok", "symbols": []any{"BTC/USDT"}, "exchanges": []any{map[string]any{"exchangeId": "binance"}}})
	for _, tc := range []struct {
		call func() (map[string]any, error)
		url  string
	}{
		{router.FetchHealth, "https://example.test/api/health"},
		{router.FetchReadiness, "https://example.test/api/ready"},
		{router.FetchVersion, "https://example.test/api/version"},
	} {
		if _, err := tc.call(); err != nil || seen.url != tc.url {
			t.Fatalf("endpoint %s: err=%v url=%s", tc.url, err, seen.url)
		}
	}
	if symbols, err := router.FetchSymbols(); err != nil || len(symbols) != 1 || symbols[0] != "BTC/USDT" || seen.url != "https://example.test/api/symbols" {
		t.Fatalf("FetchSymbols: %v %v %v", err, symbols, seen.url)
	}
	if venues, err := router.FetchExchangesStatus(); err != nil || len(venues) != 1 || seen.url != "https://example.test/api/exchanges/status" {
		t.Fatalf("FetchExchangesStatus: %v %v %v", err, venues, seen.url)
	}
	if _, err := router.FetchCachedOrderBook("binance", "BTC/USDT"); err != nil || seen.url != "https://example.test/api/orderbook/binance/BTC%2FUSDT" {
		t.Fatalf("FetchCachedOrderBook: %v %v", err, seen.url)
	}
	_, err := router.FetchCachedOrderBook("binance", "")
	routerAssertErrCode(t, err, "ArgumentsRequired", "empty symbol refused")
}

func TestOrderRouterFetchRouteWithBalancesSkipsZerosAndSortsLargestFirst(t *testing.T) {
	router, lastUrl := routerRecordingRouter(t, map[string]any{"apiKey": "k"}, map[string]any{"hops": []any{}, "balancesApplied": "stub.BTC:1,stub.USDT:1000"})
	route, err := router.FetchRouteWithBalances("USDT", "BTC", routerOneStub(newOrderRouterStubVenue(1, false)), map[string]any{"amountIn": 10.0})
	if err != nil || route["balancesUsed"] != "stub.USDT:1000,stub.BTC:1" || len(route["balancesDropped"].([]map[string]any)) != 0 || strings.Contains(*lastUrl, "balances") {
		t.Fatalf("FetchRouteWithBalances mismatch: err=%v route=%v url=%v", err, route, *lastUrl)
	}
}

func TestOrderRouterFetchRouteWithBalancesRefusesARouteTheRouterIgnored(t *testing.T) {
	venues := routerOneStub(newOrderRouterStubVenue(1, false))
	silent, _ := routerRecordingRouter(t, map[string]any{"apiKey": "k"}, map[string]any{"hops": []any{}})
	_, err := silent.FetchRouteWithBalances("USDT", "BTC", venues, map[string]any{"amountIn": 10.0})
	routerAssertErrCode(t, err, "ExchangeError", "missing balancesApplied refused")
	opted, _ := routerRecordingRouter(t, map[string]any{"apiKey": "k"}, map[string]any{"hops": []any{}})
	if route, err := opted.FetchRouteWithBalances("USDT", "BTC", venues, map[string]any{"amountIn": 10.0, "requireBalancesApplied": false}); err != nil || route["balancesUsed"] != "stub.USDT:1000,stub.BTC:1" {
		t.Fatalf("opt-out mismatch: err=%v route=%v", err, route)
	}
}

func TestOrderRouterFetchRouteWithBalancesTrimsToTheEntryCap(t *testing.T) {
	router, _ := routerRecordingRouter(t, map[string]any{"apiKey": "k"}, map[string]any{"hops": []any{}, "balancesApplied": "x"})
	many := newOrderRouterStubVenue(1, false)
	many.balanceFn = func() (Balances, error) {
		free := map[string]*float64{}
		for i := 0; i < 70; i++ {
			amount := float64(i + 1)
			free["C"+strconv.Itoa(i)] = &amount
		}
		return Balances{Free: free}, nil
	}
	route, err := router.FetchRouteWithBalances("USDT", "BTC", routerOneStub(many), map[string]any{"amountIn": 10.0})
	if err != nil {
		t.Fatalf("fetchRouteWithBalances: %v", err)
	}
	dropped := route["balancesDropped"].([]map[string]any)
	if len(dropped) != 6 || len(strings.Split(route["balancesUsed"].(string), ",")) != OrderRouterMaxBalanceEntries {
		t.Fatalf("cap trim mismatch: dropped=%d used=%v", len(dropped), route["balancesUsed"])
	}
	for _, d := range dropped {
		if routerStringAt(d, "reason", "") != "entry_cap" || routerNumberAt(d, "amount", 0) > 6 {
			t.Fatalf("unexpected dropped entry: %v", d)
		}
	}
}

func TestOrderRouterFormatNumberNeverEmitsExponentNotation(t *testing.T) {
	router := routerTestRouter(t)
	for _, tc := range []struct {
		value    float64
		expected string
	}{
		{0.0000001, "0.0000001"}, {0, "0"}, {1000000, "1000000"}, {0.5, "0.5"}, {1e-15, "0"},
	} {
		if got, err := router.FormatNumber(tc.value); err != nil || got != tc.expected {
			t.Fatalf("formatNumber(%v) = %v (%v), want %v", tc.value, got, err, tc.expected)
		}
	}
	_, err := router.FormatNumber(1e21)
	routerAssertErrCode(t, err, "BadRequest", "1e21 refused")
}

func TestOrderRouterRealVenuesCarryThePrecisionSurface(t *testing.T) {
	router := routerTestRouter(t)
	for _, exchangeId := range []string{"binance", "kraken", "okx", "mexc"} {
		venue := CreateExchange(exchangeId, map[string]any{})
		if venue == nil {
			t.Fatalf("%s: CreateExchange returned nil", exchangeId)
		}
		if _, ok := venue.(orderRouterPrecision); !ok {
			t.Fatalf("%s: does not satisfy orderRouterPrecision", exchangeId)
		}
		if !router.venueSupportsIoc(venue) {
			t.Fatalf("%s: reads as unable to do IOC", exchangeId)
		}
	}
}

func TestOrderRouterNeverWithdraws(t *testing.T) {
	source, err := os.ReadFile("exchange_order_router.go")
	if err != nil {
		t.Fatalf("the router source is unreadable: %v", err)
	}
	if strings.Contains(strings.ToLower(string(source)), "withdraw") {
		t.Fatal("OrderRouter must never call a funds-transfer endpoint, and the token must not appear at all")
	}
}

func routerMustPlan(plan map[string]any, err error) map[string]any {
	if err != nil {
		panic("BuildExecutionPlan: " + err.Error())
	}
	return plan
}

func TestOrderRouterRefusesRouteThatDoesNotProduceTheRequestedAsset(t *testing.T) {
	router, route := routerTestRouter(t), routerOneLegRoute("buy", "BTC", "USDT", 0.1, 100)
	route["clientRequestedFrom"], route["clientRequestedTo"] = "USDT", "ETH"
	_, err := router.BuildExecutionPlan(route, nil)
	routerAssertErrSubstr(t, err, "produces BTC, not the requested ETH", "produces-mismatch refusal")
}

func TestOrderRouterRefusesRouteThatSpendsAnAssetTheCallerNeverOffered(t *testing.T) {
	router, route := routerTestRouter(t), routerOneLegRoute("buy", "BTC", "USDT", 0.1, 100)
	route["clientRequestedFrom"], route["clientRequestedTo"] = "EUR", "BTC"
	_, err := router.BuildExecutionPlan(route, nil)
	routerAssertErrSubstr(t, err, "spends USDT, not the requested EUR", "spends-mismatch refusal")
}

func TestOrderRouterRefusesBridgedRouteWhoseHopsDoNotConnect(t *testing.T) {
	router, route := routerTestRouter(t), routerTwoHopRoute()
	second := routerListAt(route, "hops")[1].(map[string]any)
	second["base"], second["quote"] = "DOGE", "EUR"
	_, err := router.BuildExecutionPlan(route, nil)
	routerAssertErrSubstr(t, err, "spends DOGE but the previous hop produced BTC", "chain-break refusal")
}

func TestOrderRouterWellFormedRouteStillPlans(t *testing.T) {
	router, route := routerTestRouter(t), routerOneLegRoute("buy", "BTC", "USDT", 0.1, 100)
	route["clientRequestedFrom"], route["clientRequestedTo"] = "USDT", "BTC"
	if steps := routerListAt(routerMustPlan(router.BuildExecutionPlan(route, nil)), "steps"); len(steps) != 1 {
		t.Fatalf("expected 1 step, got %d", len(steps))
	}
}

func TestOrderRouterFixtureReconcileSequence(t *testing.T) {
	router, fixture := routerTestRouter(t), routerFixture(t)
	for _, tc := range routerFixtureCases(t, fixture, "reconcileSequenceCases") {
		id, raw := routerStringAt(tc, "id", ""), routerListAt(tc, "steps")
		steps := make([]map[string]any, len(raw))
		for i, item := range raw {
			copied := map[string]any{}
			for k, v := range routerContainer(item) {
				copied[k] = v
			}
			steps[i] = copied
		}
		calls, expectedScales := routerListAt(tc, "calls"), routerListAt(tc, "expectedScales")
		for c, call := range calls {
			plan := map[string]any{"steps": steps, "reconcileToleranceRatio": routerNumberAt(tc, "reconcileToleranceRatio", 0)}
			rec, err := router.ReconcileExecutionStep(plan, int(routerNumberAt(call, "stepIndex", 0)), routerNumberAt(call, "realisedOut", 0))
			if err != nil || !routerNumbersMatch(routerNumberAt(rec, "scale", 0), routerToNumber(expectedScales[c], math.NaN())) {
				t.Fatalf("reconcileSequenceCase %s call %d: rec=%v err=%v", id, c, rec, err)
			}
			router.applyResize(steps, rec)
		}
		for s, want := range routerListAt(tc, "expectedAmounts") {
			if !routerNumbersMatch(routerNumberAt(steps[s], "amount", 0), routerToNumber(want, math.NaN())) {
				t.Fatalf("reconcileSequenceCase %s step %d: amount %v", id, s, steps[s]["amount"])
			}
		}
	}
}

func TestOrderRouterLiveRequiresAnIdentity(t *testing.T) {
	router, route := routerTestRouter(t), routerOneLegRoute("buy", "BTC", "USDT", 0.2, 100)
	route["requestId"] = ""
	plan, venue := routerMustPlan(router.BuildExecutionPlan(route, nil)), newOrderRouterStubVenue(1, false)
	_, err := router.Execute(plan, routerOneStub(venue), routerSeqOpts())
	routerAssertErrSubstr(t, err, "carries no requestId", "live plan with no identity refused")
	routerAssertNoCalls(t, venue, "refused before call reached venue")
	if dry := routerExecOK(t, router, plan, routerOneStub(venue), routerSeqOpts("dryRun", true)); dry["dryRun"] != true {
		t.Fatalf("dry run needs no identity, got %v", dry["dryRun"])
	}
	supplied := newOrderRouterStubVenue(1, false)
	keyed := routerExecOK(t, router, plan, routerOneStub(supplied), routerSeqOpts("idempotencyKey", "hand-built-1"))
	if routerStringAt(keyed, "planId", "") != "hand-built-1" || routerStringAt(routerStep0(keyed), "status", "") != "filled" {
		t.Fatalf("keyed plan mismatch: %v", keyed)
	}
	if _, present := supplied.paramsSeen[0]["clientOrderId"]; present {
		t.Fatalf("no client order id is injected, got %v", supplied.paramsSeen[0])
	}
	_, err = router.Execute(plan, routerOneStub(newOrderRouterStubVenue(1, false)), routerSeqOpts("idempotencyKey", "hand-built-1"))
	routerAssertErrSubstr(t, err, "already executed", "same key refused second time")
	overridden := newOrderRouterStubVenue(1, false)
	report := routerExecOK(t, router, routerBuyPlan(router, 0.2, 100, nil), routerOneStub(overridden), routerSeqOpts("idempotencyKey", "override-1"))
	if _, present := overridden.paramsSeen[0]["clientOrderId"]; routerStringAt(report, "planId", "") != "override-1" || present {
		t.Fatalf("override mismatch: planId=%v params=%v", report["planId"], overridden.paramsSeen[0])
	}
}

func TestOrderRouterClientOrderIdIsNeverInjected(t *testing.T) {
	router, route := routerTestRouter(t), routerTwoHopRoute()
	route["requestId"] = "fixed-req"
	bare := newOrderRouterStubVenue(1, false)
	report := routerExecOK(t, router, routerMustPlan(router.BuildExecutionPlan(route, nil)), routerOneStub(bare), routerSeqOpts())
	if routerStringAt(report, "planId", "") != "fixed-req" || len(bare.paramsSeen) != 2 || routerStringAt(routerStep0(report), "clientOrderId", "") != "" {
		t.Fatalf("bare run mismatch: planId=%v params=%v", report["planId"], bare.paramsSeen)
	}
	for _, seen := range bare.paramsSeen {
		if _, present := seen["clientOrderId"]; present {
			t.Fatalf("no client order id is forced, got %v", seen)
		}
	}
	second, venue := routerTestRouter(t), newOrderRouterStubVenue(1, false)
	supplied := routerExecOK(t, second, routerMustPlan(second.BuildExecutionPlan(route, nil)), routerOneStub(venue), routerSeqOpts("orderParams", map[string]any{"clientOrderId": "caller-supplied", "reduceOnly": true}))
	if routerStringAt(venue.paramsSeen[0], "clientOrderId", "") != "caller-supplied" || routerStringAt(venue.paramsSeen[1], "clientOrderId", "") != "caller-supplied" || venue.paramsSeen[0]["reduceOnly"] != true || routerStringAt(routerStep0(supplied), "clientOrderId", "") != "caller-supplied" {
		t.Fatalf("caller-supplied orderParams mismatch: seen=%v step=%v", venue.paramsSeen, routerStep0(supplied))
	}
}

func TestOrderRouterReexecutionIsRefused(t *testing.T) {
	router, opts := routerTestRouter(t), routerSeqOpts()
	plan := routerBuyPlan(router, 0.2, 100, nil)
	if r := routerExecOK(t, router, plan, routerOneStub(newOrderRouterStubVenue(1, false)), opts); routerStringAt(routerStep0(r), "status", "") != "filled" {
		t.Fatal("the first run fills")
	}
	again := newOrderRouterStubVenue(1, false)
	_, err := router.Execute(plan, routerOneStub(again), opts)
	routerAssertErrSubstr(t, err, "already executed", "second run refused")
	routerAssertNoCalls(t, again, "not one order was re-placed")
	rebuiltRoute := routerOneLegRoute("buy", "BTC", "USDT", 0.2, 100)
	rebuiltRoute["requestId"] = routerStringAt(plan, "requestId", "")
	_, err = router.Execute(routerMustPlan(router.BuildExecutionPlan(rebuiltRoute, nil)), routerOneStub(newOrderRouterStubVenue(1, false)), opts)
	routerAssertErrSubstr(t, err, "already executed", "rebuilt plan with same identity refused")
	allowed := newOrderRouterStubVenue(1, false)
	if retry := routerExecOK(t, router, plan, routerOneStub(allowed), routerSeqOpts("allowReexecution", true)); routerStringAt(routerStep0(retry), "status", "") != "filled" || len(allowed.callLog()) == 0 {
		t.Fatal("explicit opt-in places the order")
	}
}

func TestOrderRouterDryRunDoesNotConsumeAPlan(t *testing.T) {
	router := routerTestRouter(t)
	plan := routerBuyPlan(router, 0.2, 100, nil)
	routerExecOK(t, router, plan, routerOneStub(newOrderRouterStubVenue(1, false)), routerSeqOpts("dryRun", true))
	if r := routerExecOK(t, router, plan, routerOneStub(newOrderRouterStubVenue(1, false)), routerSeqOpts()); routerStringAt(routerStep0(r), "status", "") != "filled" {
		t.Fatal("live run after rehearsal fills")
	}
	failedPlan := routerBuyPlan(router, 0.2, 100, nil)
	if r := routerExecOK(t, router, failedPlan, routerOneStub(newOrderRouterStubVenue(1, true)), routerSeqOpts()); r["halted"] != true {
		t.Fatal("the run halted")
	}
	retry := newOrderRouterStubVenue(1, false)
	_, err := router.Execute(failedPlan, routerOneStub(retry), routerSeqOpts())
	routerAssertErrSubstr(t, err, "already executed", "failed run still consumed the plan")
	routerAssertNoCalls(t, retry, "retry placed nothing")
}

func TestOrderRouterLedgerIsBounded(t *testing.T) {
	bounded, capacity := routerTestRouter(t), OrderRouterMaxExecutedPlanIds
	for i := 0; i < capacity; i++ {
		bounded.RecordExecutedPlan("plan-" + strconv.Itoa(i))
	}
	if len(bounded.ExecutedPlanIds) != capacity || !bounded.HasExecutedPlan("plan-0") {
		t.Fatalf("ledger fill mismatch: len=%d", len(bounded.ExecutedPlanIds))
	}
	for i := capacity; i < capacity+100; i++ {
		bounded.RecordExecutedPlan("plan-" + strconv.Itoa(i))
	}
	if len(bounded.ExecutedPlanIds) != capacity || len(bounded.executedPlanIdSet) != capacity {
		t.Fatalf("ledger cap mismatch: slice=%d set=%d", len(bounded.ExecutedPlanIds), len(bounded.executedPlanIdSet))
	}
	for i := 0; i < 100; i++ {
		if bounded.HasExecutedPlan("plan-" + strconv.Itoa(i)) {
			t.Fatalf("plan-%d should be evicted", i)
		}
	}
	if !bounded.HasExecutedPlan("plan-100") || !bounded.HasExecutedPlan("plan-"+strconv.Itoa(capacity+99)) || bounded.ExecutedPlanIds[0] != "plan-100" {
		t.Fatalf("eviction order mismatch: head=%s", bounded.ExecutedPlanIds[0])
	}
	bounded.RecordExecutedPlan("plan-100")
	if len(bounded.ExecutedPlanIds) != capacity || bounded.ExecutedPlanIds[0] != "plan-100" {
		t.Fatal("duplicate record must not grow or reorder queue")
	}
	opts, plan := routerSeqOpts(), routerBuyPlan(bounded, 0.2, 100, nil)
	routerExecOK(t, bounded, plan, routerOneStub(newOrderRouterStubVenue(1, false)), opts)
	refused := newOrderRouterStubVenue(1, false)
	_, err := bounded.Execute(plan, routerOneStub(refused), opts)
	routerAssertErrSubstr(t, err, "already executed", "duplicate refused while remembered")
	routerAssertNoCalls(t, refused, "duplicate placed nothing")
	for i := 0; i < capacity; i++ {
		bounded.RecordExecutedPlan("flush-" + strconv.Itoa(i))
	}
	if bounded.HasExecutedPlan(routerStringAt(plan, "requestId", "")) {
		t.Fatal("the plan has aged out of the ledger")
	}
	reexecuted := newOrderRouterStubVenue(1, false)
	if r := routerExecOK(t, bounded, plan, routerOneStub(reexecuted), opts); routerStringAt(routerStep0(r), "status", "") != "filled" || len(reexecuted.callLog()) == 0 {
		t.Fatal("aged-out plan re-executes")
	}
}

func TestOrderRouterOnStepSeesEveryStepAndCanStopTheRoute(t *testing.T) {
	router, venue := routerTestRouter(t), newOrderRouterStubVenue(1, false)
	plan := routerMustPlan(router.BuildExecutionPlan(routerTwoHopRoute(), map[string]any{}))
	var seen []map[string]any
	report := routerExecOK(t, router, plan, routerOneStub(venue), routerSeqOpts("onStep", func(event map[string]any) string {
		seen = append(seen, event)
		if routerNumberAt(event, "stepIndex", -1) == 0 {
			return "halt"
		}
		return ""
	}))
	if len(seen) != 1 || routerNumberAt(seen[0], "stepIndex", -1) != 0 || routerStringAt(seen[0], "status", "") != "filled" || routerNumberAt(seen[0], "stepsRemaining", -1) != float64(len(routerListAt(plan, "steps"))-1) {
		t.Fatalf("onStep event mismatch: %v", seen)
	}
	if _, present := seen[0]["reconciliation"]; !present {
		t.Fatal("reconciliation missing from event")
	}
	if !routerBoolAt(report, "halted", false) || routerStringAt(report, "haltReason", "") != "halted_by_on_step" || routerNumberAt(report, "haltStepIndex", -1) != 0 || routerStringAt(report["steps"].([]map[string]any)[1], "status", "") != "skipped" || routerNumberAt(report, "ordersPlaced", 0) != 1 || len(routerCallsOfKind(venue.callLog(), "createOrder")) != 1 {
		t.Fatalf("onStep halt mismatch: report=%v calls=%v", report, venue.callLog())
	}
}

func TestOrderRouterOnStepThatPanicsIsRecordedAndDoesNotTakeTheRunDown(t *testing.T) {
	router := routerTestRouter(t)
	report := routerExecOK(t, router, routerBuyPlan(router, 0.2, 100, map[string]any{}), routerOneStub(newOrderRouterStubVenue(1, false)), routerSeqOpts("onStep", func(map[string]any) string { panic(ExchangeError("hook is broken")) }))
	if routerBoolAt(report, "halted", false) || routerStringAt(routerStep0(report), "status", "") != "filled" {
		t.Fatalf("panicking hook must not halt or lose fill: %v", report)
	}
	found := false
	for _, entry := range report["errors"].([]map[string]any) {
		if strings.HasPrefix(routerStringAt(entry, "code", ""), "on_step_hook_failed") {
			found = true
		}
	}
	if !found {
		t.Fatalf("broken hook not recorded in errors: %v", report["errors"])
	}
}

func TestOrderRouterOnStepCanOnlyNarrow(t *testing.T) {
	router := routerTestRouter(t)
	plan := routerMustPlan(router.BuildExecutionPlan(routerTwoHopRoute(), map[string]any{}))
	report := routerExecOK(t, router, plan, routerOneStub(newOrderRouterStubVenue(0.1, false)), routerSeqOpts("onStep", func(map[string]any) string { return "continue" }))
	if !routerBoolAt(report, "halted", false) || routerStringAt(report, "haltReason", "") != "shortfall_exceeds_tolerance" || routerNumberAt(report, "ordersPlaced", 0) != 1 || routerStringAt(report["steps"].([]map[string]any)[1], "status", "") != "skipped" {
		t.Fatalf("reconciliation halt must survive continue hook: %v", report)
	}
}

func TestOrderRouterRetryFailedStepsUsesANewClientOrderIdAndNeverRetriesAnUnknownOutcome(t *testing.T) {
	router := routerTestRouter(t)
	relents := newOrderRouterStubVenue(1, false)
	relents.failCreateTimes = 1
	report := routerExecOK(t, router, routerBuyPlan(router, 0.2, 100, map[string]any{}), routerOneStub(relents), routerSeqOpts("retryFailedSteps", 2.0, "retryDelayMs", 0.0))
	step := routerStep0(report)
	if routerStringAt(step, "status", "") != "filled" || routerNumberAt(step, "attempt", -1) != 1 || len(relents.paramsSeen) != 2 {
		t.Fatalf("retry mismatch: step=%v placements=%d", step, len(relents.paramsSeen))
	}
	for _, p := range relents.paramsSeen {
		if _, present := p["clientOrderId"]; present {
			t.Fatalf("no client order id injected on retry: %v", p)
		}
	}
	unknown := newOrderRouterStubVenue(1, false)
	unknown.timeoutCreate = true
	second := routerExecOK(t, router, routerBuyPlan(router, 0.2, 100, map[string]any{}), routerOneStub(unknown), routerSeqOpts("retryFailedSteps", 5.0, "retryDelayMs", 0.0))
	if routerStringAt(routerStep0(second), "status", "") != "outcome_unknown" || len(routerCallsOfKind(unknown.callLog(), "createOrder")) != 1 {
		t.Fatalf("timed-out placement must not be retried: step=%v calls=%v", routerStep0(second), unknown.callLog())
	}
}

func routerCallsOfKind(log []string, kind string) []string {
	var picked []string
	for _, call := range log {
		if strings.HasPrefix(call, kind+":") {
			picked = append(picked, call)
		}
	}
	return picked
}

func TestOrderRouterLiveOptionIsRefused(t *testing.T) {
	router, venue := routerTestRouter(t), newOrderRouterStubVenue(1, false)
	plan, venues := routerBuyPlan(router, 0.2, 100, nil), routerOneStub(venue)
	for _, live := range []bool{false, true} {
		_, err := router.Execute(plan, venues, map[string]any{"live": live, "usdRates": routerUsdRates()})
		routerAssertErrCode(t, err, "BadRequest", fmt.Sprintf("live: %v refused", live))
	}
	routerAssertNoCalls(t, venue, "refused before call reached venue")
}

func TestOrderRouterBalanceGenerationGuard(t *testing.T) {
	venue := newOrderRouterStubVenue(1, false)
	router := routerNew(t, map[string]any{"venues": routerOneStub(venue), "trackBalances": true})
	usdt := 1000.0
	venue.balanceFn = func() (Balances, error) {
		router.InvalidateBalances()
		return Balances{Free: map[string]*float64{"USDT": &usdt}, Total: map[string]*float64{"USDT": &usdt}}, nil
	}
	if rendered, err := router.LoadBalances(true); err != nil || rendered == "" || router.BalancesAreLoaded() {
		t.Fatalf("invalidated read mismatch: rendered=%q err=%v loaded=%v", rendered, err, router.BalancesAreLoaded())
	}
	venue.balanceFn = nil
	if _, err := router.LoadBalances(true); err != nil || !router.BalancesAreLoaded() {
		t.Fatalf("undisturbed read must cache: err=%v loaded=%v", err, router.BalancesAreLoaded())
	}
	routerExecOK(t, router, routerBuyPlan(router, 0.2, 100, nil), routerOneStub(newOrderRouterStubVenue(1, true)), map[string]any{"usdRates": routerUsdRates(), "idempotencyKey": "halted-drops-cache"})
	if router.BalancesAreLoaded() {
		t.Fatal("a halted run moved money too, so the cache goes with it")
	}
}

func TestOrderRouterStreamUrlAppliesTheVenueFilter(t *testing.T) {
	router := routerNew(t, map[string]any{
		"venues":  routerStubVenues(map[string]*orderRouterStubVenue{"stub": newOrderRouterStubVenue(1, false), "other": newOrderRouterStubVenue(1, false)}),
		"baseUrl": "https://example.test/api",
	})
	if url, err := router.StreamUrl("USDT", "BTC", map[string]any{"amountIn": 1.0}); err != nil || !strings.Contains(url, "exchanges=other%2Cstub") {
		t.Fatalf("default filter: %s (%v)", url, err)
	}
	if url, err := router.StreamUrl("USDT", "BTC", map[string]any{"amountIn": 1.0, "exchanges": []any{"kraken"}}); err != nil || !strings.Contains(url, "kraken") || strings.Contains(url, "stub") {
		t.Fatalf("explicit filter: %s (%v)", url, err)
	}
	if plain, err := routerTestRouter(t).StreamUrl("USDT", "BTC", map[string]any{"amountIn": 1.0}); err != nil || strings.Contains(plain, "exchanges=") {
		t.Fatalf("bare router: %s (%v)", plain, err)
	}
}

func TestOrderRouterJoinBalancesSeparator(t *testing.T) {
	router := routerTestRouter(t)
	for _, tc := range []struct {
		entry map[string]any
		want  string
	}{
		{map[string]any{"asset": "USDT", "amount": 100.0}, "USDT:100"},
		{map[string]any{"exchangeId": "mexc", "asset": "USDT", "amount": 100.0}, "mexc.USDT:100"},
	} {
		if got, err := router.joinBalances([]map[string]any{tc.entry}); err != nil || got != tc.want {
			t.Fatalf("joinBalances(%v) = %q (%v), want %q", tc.entry, got, err, tc.want)
		}
	}
}

func TestOrderRouterUserAgentHeader(t *testing.T) {
	seen := ""
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seen = r.Header.Get("User-Agent")
		w.Header().Set("Content-Type", "application/json")
		w.Write([]byte(`{"status":"ok"}`))
	}))
	defer server.Close()
	for _, tc := range []struct {
		cfg        map[string]any
		wantField  string
		wantPrefix string
		wantExact  string
	}{
		{map[string]any{"baseUrl": server.URL}, "", "Go-http-client/", ""},
		{map[string]any{"baseUrl": server.URL, "userAgent": "ccxt-mcp/1.0.0 (ccxt 4.0.0)"}, "ccxt-mcp/1.0.0 (ccxt 4.0.0)", "", "ccxt-mcp/1.0.0 (ccxt 4.0.0)"},
	} {
		r := routerNew(t, tc.cfg)
		if r.UserAgent != tc.wantField {
			t.Fatalf("UserAgent = %q, want %q", r.UserAgent, tc.wantField)
		}
		if _, err := r.Request(server.URL+"/health", "GET", nil); err != nil {
			t.Fatal(err)
		}
		if tc.wantPrefix != "" && !strings.HasPrefix(seen, tc.wantPrefix) || tc.wantExact != "" && seen != tc.wantExact {
			t.Fatalf("User-Agent header = %q", seen)
		}
	}
}

func TestOrderRouterStreamUserAgentHeader(t *testing.T) {
	seen := "unset"
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seen = r.Header.Get("User-Agent")
		w.WriteHeader(http.StatusBadRequest)
	}))
	defer server.Close()
	router := routerNew(t, map[string]any{"baseUrl": server.URL, "userAgent": "ccxt-mcp/1.0.0 (ccxt 4.0.0)"})
	if _, err := router.WatchRoute("USDT", "BTC", map[string]any{"amountIn": 10.0}, func(map[string]any) string { return "stop" }); err == nil {
		t.Fatal("the refused upgrade surfaces as an error")
	}
	if seen != "ccxt-mcp/1.0.0 (ccxt 4.0.0)" {
		t.Fatalf("the configured userAgent is sent on the handshake, got %q", seen)
	}
}
