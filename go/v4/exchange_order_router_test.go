package ccxt

//  ---------------------------------------------------------------------------
//  OrderRouter — offline tests.
//
//  Run:  go -C go/v4 test -run OrderRouter
//
//  Two halves, and both matter:
//
//  1. The FIXTURE half drives the four pure methods from
//     ts/src/test/base/fixtures/orderRouter.json — the SAME file the TypeScript,
//     Python, PHP and C# suites read. Nothing here restates an expected value by
//     hand, so a port that drifts fails in its own language and nowhere else,
//     which is what makes drift impossible to hide. The comparison follows the
//     algorithm the fixture documents in its `comparison` field: key sets are
//     compared in BOTH directions, numbers at a relative tolerance of 1e-9 and
//     never as text.
//
//  2. The INVARIANT half asserts the safety properties directly. The fixture's
//     expectations were produced by the reference implementation, so on their own
//     they would only prove the six languages agree — not that they agree on the
//     right answer.
//
//  Nothing here touches the network and nothing here places a real order.
//  ---------------------------------------------------------------------------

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

//  ---------------------------------------------------------------------------
//  comparison helpers — the algorithm every port's test must use
//  ---------------------------------------------------------------------------

const orderRouterTestTolerance = 1e-9

func routerNumbersMatch(a float64, b float64) bool {
	if a == b {
		return true
	}
	if math.IsInf(a, 0) || math.IsInf(b, 0) || math.IsNaN(a) || math.IsNaN(b) {
		// an infinity only ever matches itself. Without this the relative
		// comparison below reads +Inf <= +Inf as a match and an infinite value
		// passes against ANY expectation — which is exactly how a number grammar
		// that overflows would slip past the numberCases table
		return false
	}
	scale := 1.0
	if math.Abs(a) > scale {
		scale = math.Abs(a)
	}
	if math.Abs(b) > scale {
		scale = math.Abs(b)
	}
	return math.Abs(a-b) <= orderRouterTestTolerance*scale
}

// routerNormalise widens the several concrete shapes this package produces into
// the shape encoding/json decodes the fixture into, so the two trees compare
// node for node.
func routerNormalise(value any) any {
	switch typed := value.(type) {
	case map[string]any:
		normalised := make(map[string]any, len(typed))
		for key, nested := range typed {
			normalised[key] = routerNormalise(nested)
		}
		return normalised
	case []map[string]any:
		normalised := make([]any, len(typed))
		for i := 0; i < len(typed); i++ {
			normalised[i] = routerNormalise(typed[i])
		}
		return normalised
	case []any:
		normalised := make([]any, len(typed))
		for i := 0; i < len(typed); i++ {
			normalised[i] = routerNormalise(typed[i])
		}
		return normalised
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
	for key := range dict {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	return keys
}

func routerAssertMatches(t *testing.T, actual any, expected any, where string) {
	t.Helper()
	switch typed := expected.(type) {
	case []any:
		list, ok := actual.([]any)
		if !ok {
			t.Fatalf("%s: expected an array, got %T", where, actual)
		}
		if len(list) != len(typed) {
			t.Fatalf("%s: array length %d, expected %d", where, len(list), len(typed))
		}
		for i := 0; i < len(typed); i++ {
			routerAssertMatches(t, list[i], typed[i], fmt.Sprintf("%s[%d]", where, i))
		}
	case map[string]any:
		dict, ok := actual.(map[string]any)
		if !ok {
			t.Fatalf("%s: expected an object, got %T", where, actual)
		}
		// both directions: a missing field and an invented field are both drift
		expectedKeys := routerSortedKeys(typed)
		actualKeys := routerSortedKeys(dict)
		if strings.Join(actualKeys, ",") != strings.Join(expectedKeys, ",") {
			t.Fatalf("%s: key set %v, expected %v", where, actualKeys, expectedKeys)
		}
		for i := 0; i < len(expectedKeys); i++ {
			key := expectedKeys[i]
			routerAssertMatches(t, dict[key], typed[key], where+"."+key)
		}
	case float64:
		number, ok := actual.(float64)
		if !ok {
			t.Fatalf("%s: expected the number %v, got %T %v", where, typed, actual, actual)
		}
		if !routerNumbersMatch(number, typed) {
			t.Fatalf("%s: expected %v, got %v", where, typed, number)
		}
	default:
		if actual != expected {
			t.Fatalf("%s: expected %v, got %v", where, expected, actual)
		}
	}
}

//  ---------------------------------------------------------------------------
//  the shared fixture
//  ---------------------------------------------------------------------------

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
	cases := make([]map[string]any, 0, len(raw))
	for i := 0; i < len(raw); i++ {
		cases = append(cases, raw[i].(map[string]any))
	}
	return cases
}

func routerTestRouter(t *testing.T) *OrderRouter {
	t.Helper()
	router, err := NewOrderRouter(map[string]any{"apiKey": "test-key"})
	if err != nil {
		t.Fatalf("NewOrderRouter: %v", err)
	}
	return router
}

func TestOrderRouterFixtureBuildExecutionPlan(t *testing.T) {
	router := routerTestRouter(t)
	fixture := routerFixture(t)
	for _, testCase := range routerFixtureCases(t, fixture, "planCases") {
		route := routerDictAt(routerDictAt(fixture, "routes"), routerStringAt(testCase, "route", ""))
		plan := routerMustPlan(router.BuildExecutionPlan(route, routerDictAt(testCase, "options")))
		routerAssertMatches(t, routerNormalise(plan), routerNormalise(testCase["expected"]), "planCase "+routerStringAt(testCase, "id", ""))
	}
}

func TestOrderRouterFixtureBuildExecutionPlanIsDeterministic(t *testing.T) {
	router := routerTestRouter(t)
	fixture := routerFixture(t)
	for _, testCase := range routerFixtureCases(t, fixture, "planCases") {
		route := routerDictAt(routerDictAt(fixture, "routes"), routerStringAt(testCase, "route", ""))
		options := routerDictAt(testCase, "options")
		before, _ := json.Marshal(route)
		first := routerMustPlan(router.BuildExecutionPlan(route, options))
		second := routerMustPlan(router.BuildExecutionPlan(route, options))
		routerAssertMatches(t, routerNormalise(second), routerNormalise(first), "planCase "+routerStringAt(testCase, "id", "")+" repeated")
		after, _ := json.Marshal(route)
		if string(before) != string(after) {
			t.Fatalf("planCase %s: the route was mutated", routerStringAt(testCase, "id", ""))
		}
	}
}

func TestOrderRouterFixtureCheckExecutionPlanSafety(t *testing.T) {
	router := routerTestRouter(t)
	fixture := routerFixture(t)
	for _, testCase := range routerFixtureCases(t, fixture, "safetyCases") {
		route := routerDictAt(routerDictAt(fixture, "routes"), routerStringAt(testCase, "route", ""))
		markets := routerDictAt(routerDictAt(fixture, "marketSets"), routerStringAt(testCase, "markets", ""))
		plan := routerMustPlan(router.BuildExecutionPlan(route, routerDictAt(testCase, "planOptions")))
		violations := router.CheckExecutionPlanSafety(plan, markets, routerDictAt(testCase, "options"))
		routerAssertMatches(t, routerNormalise(violations), routerNormalise(testCase["expected"]), "safetyCase "+routerStringAt(testCase, "id", ""))
	}
}

func TestOrderRouterFixtureReconcileExecutionStep(t *testing.T) {
	router := routerTestRouter(t)
	fixture := routerFixture(t)
	for _, testCase := range routerFixtureCases(t, fixture, "reconcileCases") {
		// a case names either a route to plan from, or a plan written out in full
		// — the latter is how a plan with field types no builder produces (an int
		// hopIndex on one step and a float on the next) gets covered
		var plan map[string]any
		if named := routerStringAt(testCase, "plan", ""); named != "" {
			plan = routerDictAt(routerDictAt(fixture, "plans"), named)
		} else {
			route := routerDictAt(routerDictAt(fixture, "routes"), routerStringAt(testCase, "route", ""))
			plan = routerMustPlan(router.BuildExecutionPlan(route, routerDictAt(testCase, "planOptions")))
		}
		stepIndex := int(routerNumberAt(testCase, "stepIndex", 0))
		verdict, err := router.ReconcileExecutionStep(plan, stepIndex, routerNumberAt(testCase, "realisedOut", 0))
		if err != nil {
			t.Fatalf("reconcileCase %s: %v", routerStringAt(testCase, "id", ""), err)
		}
		routerAssertMatches(t, routerNormalise(verdict), routerNormalise(testCase["expected"]), "reconcileCase "+routerStringAt(testCase, "id", ""))
	}
}

// TestOrderRouterFixtureNumberAt asserts the ONE number grammar. Every port
// hand-implements JavaScript's parseFloat prefix rather than calling its own
// parser, because every language's own parser disagrees with the other four
// somewhere: Go's strconv.ParseFloat refuses "12abc" outright and reports an
// overflowing "1e400" as an error the other four read as an infinity. A cap read
// as 1234.5 in one language and 1 in another is a cap that silently disappears,
// and this table is what stops that shipping green.
func TestOrderRouterFixtureNumberAt(t *testing.T) {
	fixture := routerFixture(t)
	for _, testCase := range routerFixtureCases(t, fixture, "numberCases") {
		id := routerStringAt(testCase, "id", "")
		container := routerDictAt(testCase, "container")
		key := routerStringAt(testCase, "key", "")
		defaultValue := routerNumberAt(testCase, "default", 0)
		expected := routerNumberAt(testCase, "expected", 0)
		actual := routerNumberAt(container, key, defaultValue)
		if !routerNumbersMatch(actual, expected) {
			t.Fatalf("numberCase %s: expected %v, got %v", id, expected, actual)
		}
	}
}

func TestOrderRouterFixtureBuildUnwindPlan(t *testing.T) {
	router := routerTestRouter(t)
	fixture := routerFixture(t)
	for _, testCase := range routerFixtureCases(t, fixture, "unwindCases") {
		report := routerDictAt(routerDictAt(fixture, "reports"), routerStringAt(testCase, "report", ""))
		unwind := router.BuildUnwindPlan(report)
		routerAssertMatches(t, routerNormalise(unwind), routerNormalise(testCase["expected"]), "unwindCase "+routerStringAt(testCase, "id", ""))
	}
}

func TestOrderRouterFixtureFormatNumber(t *testing.T) {
	// FormatNumber builds the balances query string. A balance spelled differently per language
	// is a DIFFERENT QUESTION asked of the router, so the tie cases here are load-bearing: every
	// port's native fixed-point formatter but JavaScript's rounds half to EVEN, and this table is
	// what pins all six to the reference's away-from-zero rule.
	router := routerTestRouter(t)
	fixture := routerFixture(t)
	for _, testCase := range routerFixtureCases(t, fixture, "formatNumberCases") {
		id := routerStringAt(testCase, "id", "")
		expected := routerStringAt(testCase, "expected", "")
		actual, err := router.FormatNumber(routerNumberAt(testCase, "value", 0))
		if err != nil {
			t.Fatalf("formatNumberCase %s: %v", id, err)
		}
		if actual != expected {
			t.Fatalf("formatNumberCase %s: expected %s, got %s", id, expected, actual)
		}
	}
}

// routerFixtureFee reads one {cost, currency} entry off the fixture, returning a
// Fee with a nil Currency when the entry is empty — which is how a case says the
// order carries no top-level fee at all.
func routerFixtureFee(entry map[string]any) Fee {
	currency := routerStringAt(entry, "currency", "")
	if currency == "" {
		return Fee{}
	}
	cost := routerNumberAt(entry, "cost", 0)
	return Fee{Cost: &cost, Currency: &currency}
}

func TestOrderRouterFixtureFeeNetting(t *testing.T) {
	// Fee netting is the one PlaceStep behaviour that CHANGES the size of the next order, and
	// until this section existed it was asserted in TypeScript and nowhere else — a port that
	// silently stopped netting would have shipped green in its own language. Go is the port most
	// exposed to that: its typed Order has no Fees list, so per-trade fees reach it only through
	// Trades, and the last case here is what proves that path is read.
	router := routerTestRouter(t)
	fixture := routerFixture(t)
	for _, testCase := range routerFixtureCases(t, fixture, "feeNettingCases") {
		id := routerStringAt(testCase, "id", "")
		route := routerOneLegRoute(
			routerStringAt(testCase, "side", ""),
			routerStringAt(testCase, "base", ""),
			routerStringAt(testCase, "quote", ""),
			routerNumberAt(testCase, "amount", 0),
			routerNumberAt(testCase, "price", 0),
		)
		plan := routerMustPlan(router.BuildExecutionPlan(route, routerDictAt(testCase, "planOptions")))
		venue := newOrderRouterStubVenue(1, false)
		venue.feeToCharge = routerFixtureFee(routerDictAt(testCase, "fee"))
		tradeFees := routerListAt(testCase, "tradeFees")
		for i := 0; i < len(tradeFees); i++ {
			entry, _ := tradeFees[i].(map[string]any)
			venue.tradeFeesToCharge = append(venue.tradeFeesToCharge, routerFixtureFee(entry))
		}
		report, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": venue}), map[string]any{
			"strategy": "sequential",
			"usdRates": map[string]any{"USDT": 1.0},
		})
		if err != nil {
			t.Fatalf("feeNettingCase %s: %v", id, err)
		}
		steps := routerListAt(report, "steps")
		if len(steps) != 1 {
			t.Fatalf("feeNettingCase %s: expected one step, got %d", id, len(steps))
		}
		step, _ := steps[0].(map[string]any)
		expected := routerDictAt(testCase, "expected")
		for _, field := range []string{"filledAmount", "grossOutAmount", "outAmount", "feeCost"} {
			actual := routerNumberAt(step, field, 0)
			want := routerNumberAt(expected, field, 0)
			if !routerNumbersMatch(actual, want) {
				t.Fatalf("feeNettingCase %s: %s expected %v, got %v", id, field, want, actual)
			}
		}
	}
}

//  ---------------------------------------------------------------------------
//  invariants, asserted directly rather than through the fixture
//  ---------------------------------------------------------------------------

// every route the invariant tests build gets its own requestId: Execute derives the
// re-execution guard key from it, and refuses a live plan that carries neither a requestId
// nor an idempotencyKey. A counter, not a random value — the ids stay reproducible.
var routerTestRequestIdCounter int64

func routerNextTestRequestId() string {
	next := atomic.AddInt64(&routerTestRequestIdCounter, 1)
	return "test-req-" + strconv.FormatInt(next, 10)
}

func routerOneLegRoute(side string, base string, quote string, amount float64, price float64) map[string]any {
	from := base
	to := quote
	amountIn := amount
	amountOut := amount * price
	if side == "buy" {
		from = quote
		to = base
		amountIn = amount * price
		amountOut = amount
	}
	return map[string]any{
		"requestId":        routerNextTestRequestId(),
		"from":             from,
		"to":               to,
		"strategy":         "best_single",
		"exactSide":        "in",
		"amountIn":         amountIn,
		"amountOut":        amountOut,
		"fullyFillable":    true,
		"fillRatio":        1.0,
		"unroutableReason": nil,
		"hops": []any{
			map[string]any{
				"pair":          base + "/" + quote,
				"side":          side,
				"base":          base,
				"quote":         quote,
				"amountIn":      amountIn,
				"amountOut":     amountOut,
				"legs":          []any{map[string]any{"exchangeId": "stub", "amount": amount, "averagePrice": price, "takerFeeRate": 0.0, "feeCost": 0.0, "effectivePrice": price}},
				"fullyFillable": true,
			},
		},
	}
}

func routerTwoHopRoute() map[string]any {
	return map[string]any{
		"requestId":        routerNextTestRequestId(),
		"from":             "USDT",
		"to":               "SOL",
		"strategy":         "best_single",
		"exactSide":        "in",
		"amountIn":         20.0,
		"amountOut":        0.2,
		"fullyFillable":    true,
		"fillRatio":        1.0,
		"unroutableReason": nil,
		"hops": []any{
			map[string]any{"pair": "BTC/USDT", "side": "buy", "base": "BTC", "quote": "USDT", "amountIn": 20.0, "amountOut": 0.2, "legs": []any{map[string]any{"exchangeId": "stub", "amount": 0.2, "averagePrice": 100.0, "effectivePrice": 100.0}}},
			map[string]any{"pair": "BTC/USDT", "side": "sell", "base": "BTC", "quote": "USDT", "amountIn": 0.2, "amountOut": 20.0, "legs": []any{map[string]any{"exchangeId": "stub", "amount": 0.2, "averagePrice": 100.0, "effectivePrice": 100.0}}},
		},
	}
}

func routerStubMarket() map[string]any {
	return map[string]any{
		"symbol":    "BTC/USDT",
		"base":      "BTC",
		"quote":     "USDT",
		"precision": map[string]any{"amount": 0.0, "price": 0.0},
		"limits":    map[string]any{"amount": map[string]any{"min": 0.0, "max": 0.0}, "price": map[string]any{"min": 0.0, "max": 0.0}, "cost": map[string]any{"min": 0.0, "max": 0.0}},
	}
}

func routerPermissiveStubMarkets() map[string]any {
	return map[string]any{"stub": map[string]any{"BTC/USDT": routerStubMarket()}}
}

func routerCodes(violations []map[string]any) []string {
	codes := make([]string, 0, len(violations))
	for i := 0; i < len(violations); i++ {
		codes = append(codes, routerStringAt(violations[i], "code", ""))
	}
	return codes
}

func TestOrderRouterConstructorCapIsAnOptInGuardrailAtAnySize(t *testing.T) {
	// The service dropped API keys in favour of per-IP rate limiting, so an empty key is
	// the normal case and must construct. A key supplied anyway is CARRIED, not ignored:
	// a deployment fronting the router with its own auth is still satisfied by it.
	keyless, err := NewOrderRouter(map[string]any{})
	if err != nil || keyless.ApiKey != "" {
		t.Fatalf("a keyless client constructs and holds an empty apiKey, got %v %v", keyless, err)
	}
	keyed, err := NewOrderRouter(map[string]any{"apiKey": "still-works"})
	if err != nil || keyed.ApiKey != "still-works" {
		t.Fatalf("a supplied apiKey is carried, not dropped, got %v %v", keyed, err)
	}
	// No ceiling. A caller trading thousands is using this correctly, and the type
	// does not get to decide otherwise — the old hard 25 USD limit came from this
	// repository's own live-test safety rule, which is not a rule about anyone's money.
	large, err := NewOrderRouter(map[string]any{"apiKey": "k", "maxNotionalUsd": 250000})
	if err != nil || large.MaxNotionalUsd != 250000 {
		t.Fatalf("a large cap is honoured exactly, not clamped, got %v %v", large, err)
	}
	small, err := NewOrderRouter(map[string]any{"apiKey": "k", "maxNotionalUsd": 0.05})
	if err != nil || small.MaxNotionalUsd != 0.05 {
		t.Fatalf("cents are a legitimate trade size, got %v %v", small, err)
	}
	// the default is NO cap
	standard, err := NewOrderRouter(map[string]any{"apiKey": "k"})
	if err != nil || standard.MaxNotionalUsd != OrderRouterNoCap {
		t.Fatalf("the default is no cap, got %v %v", standard, err)
	}
	if OrderRouterNoCap != 0 {
		t.Fatalf("no cap is spelled 0, got %v", OrderRouterNoCap)
	}
	// 0 is the explicit spelling of "no cap"; negative is a typo, and silently
	// ignoring it would leave the caller believing a guardrail is in place
	explicit, err := NewOrderRouter(map[string]any{"apiKey": "k", "maxNotionalUsd": 0})
	if err != nil || explicit.MaxNotionalUsd != 0 {
		t.Fatalf("0 is the explicit spelling of no cap, got %v %v", explicit, err)
	}
	if _, err := NewOrderRouter(map[string]any{"apiKey": "k", "maxNotionalUsd": -1}); routerErrorCode(err) != "BadRequest" {
		t.Fatalf("a negative cap is a typo and must be refused, got %v", err)
	}
}

// routerBoundedStubMarkets is a market that actually declares limits, unlike
// routerPermissiveStubMarkets. A hand-built plan has to clear these the same
// way a routed one does.
func routerBoundedStubMarkets() map[string]any {
	return map[string]any{"stub": map[string]any{"BTC/USDT": map[string]any{
		"symbol":    "BTC/USDT",
		"base":      "BTC",
		"quote":     "USDT",
		"precision": map[string]any{"amount": 0.0, "price": 0.0},
		"limits": map[string]any{
			"amount": map[string]any{"min": 0.0001, "max": 0.0},
			"price":  map[string]any{"min": 1.0, "max": 1000000.0},
			"cost":   map[string]any{"min": 10.0, "max": 0.0},
		},
	}}}
}

func TestOrderRouterHandBuiltPlanWithOnlyTheRequiredFieldsIsExecutable(t *testing.T) {
	// The manual documents limitPrice and notionalQuote as OPTIONAL, and its own
	// worked example omits both. Read as 0 they broke the "execute your own plans"
	// path three ways at once: a blocking cost_below_minimum (0 < any minimum
	// cost), a blocking price_out_of_range (0 < minPrice), and — before any
	// strategy branch, so on every strategy — a rounded_to_zero when placeStep
	// snapped a price of 0. The documented example could not place a single order.
	router := routerTestRouter(t)
	plan := map[string]any{
		"requestId":    "hand-built-0001",
		"calculatedAt": 1700000000000.0,
		"steps": []map[string]any{{
			"exchangeId": "stub", "symbol": "BTC/USDT", "side": "buy", "amount": 1.0,
			"base": "BTC", "quote": "USDT", "hopIndex": 0.0, "expectedPrice": 100.0,
		}},
	}
	violations := router.CheckExecutionPlanSafety(plan, routerBoundedStubMarkets(), map[string]any{"usdRates": map[string]any{"USDT": 1.0}})
	blocking := make([]string, 0, len(violations))
	for i := 0; i < len(violations); i++ {
		if routerBoolAt(violations[i], "blocking", false) {
			blocking = append(blocking, routerStringAt(violations[i], "code", ""))
		}
	}
	if len(blocking) != 0 {
		t.Fatalf("the manual's own minimal plan must not be refused: %v", blocking)
	}
}

func TestOrderRouterDerivedLimitPriceAndNotionalFollowAmountAndExpectedPrice(t *testing.T) {
	step := map[string]any{"amount": 2.0, "expectedPrice": 100.0}
	if got := routerStepLimitPrice(step); got != 100 {
		t.Fatalf("no limitPrice falls back to expectedPrice, got %v", got)
	}
	if got := routerStepNotionalQuote(step); got != 200 {
		t.Fatalf("no notionalQuote is amount * expectedPrice, got %v", got)
	}
	// An explicit value always wins, including one tighter than the expected price.
	explicit := map[string]any{"amount": 2.0, "expectedPrice": 100.0, "limitPrice": 99.0, "notionalQuote": 1.0}
	if got := routerStepLimitPrice(explicit); got != 99 {
		t.Fatalf("an explicit limitPrice wins, got %v", got)
	}
	if got := routerStepNotionalQuote(explicit); got != 1 {
		t.Fatalf("an explicit notionalQuote wins, got %v", got)
	}
}

func TestOrderRouterLimitPriceSitsOnTheSideThatCostsYou(t *testing.T) {
	router := routerTestRouter(t)
	buy := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 1, 100), map[string]any{"slippageBps": 100.0}))
	if got := routerNumberAt(buy["steps"].([]map[string]any)[0], "limitPrice", 0); got != 101 {
		t.Fatalf("a buy pays up to 1%% more, got %v", got)
	}
	sell := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("sell", "BTC", "USDT", 1, 100), map[string]any{"slippageBps": 100.0}))
	if got := routerNumberAt(sell["steps"].([]map[string]any)[0], "limitPrice", 0); got != 99 {
		t.Fatalf("a sell accepts down to 1%% less, got %v", got)
	}
	none := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 1, 100), map[string]any{"slippageBps": 0.0}))
	if got := routerNumberAt(none["steps"].([]map[string]any)[0], "limitPrice", 0); got != 100 {
		t.Fatalf("zero slippage means the expected price, got %v", got)
	}
}

func TestOrderRouterACapThatIsSetBindsExactlyAtWhateverSize(t *testing.T) {
	router := routerTestRouter(t)
	markets := routerPermissiveStubMarkets()
	capped := map[string]any{"usdRates": map[string]any{"USDT": 1.0}, "maxNotionalUsd": 25.0}
	// amount * limitPrice is what is measured, so a 1% slippage on a 24.90 USD
	// step is what carries it over the line
	under := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.24, 100), map[string]any{"slippageBps": 0.0}))
	if got := router.CheckExecutionPlanSafety(under, markets, capped); len(got) != 0 {
		t.Fatalf("24 USD passes a 25 USD cap, got %v", routerCodes(got))
	}
	at := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.25, 100), map[string]any{"slippageBps": 0.0}))
	if got := router.CheckExecutionPlanSafety(at, markets, capped); len(got) != 0 {
		t.Fatalf("exactly at the cap passes, got %v", routerCodes(got))
	}
	over := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.2501, 100), map[string]any{"slippageBps": 0.0}))
	overViolations := router.CheckExecutionPlanSafety(over, markets, capped)
	if len(overViolations) != 1 || routerStringAt(overViolations[0], "code", "") != "notional_exceeds_cap" || !routerBoolAt(overViolations[0], "blocking", false) {
		t.Fatalf("25.01 USD blocks, got %v", routerCodes(overViolations))
	}
	// and the slippage is inside the measurement, not outside it
	slipped := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.249, 100), map[string]any{"slippageBps": 100.0}))
	slippedViolations := router.CheckExecutionPlanSafety(slipped, markets, capped)
	if len(slippedViolations) != 1 || routerStringAt(slippedViolations[0], "code", "") != "notional_exceeds_cap" {
		t.Fatalf("24.90 USD at 1%% slippage is 25.15 USD of risk, got %v", routerCodes(slippedViolations))
	}
	// A LARGE cap is honoured just as exactly. This is the case the old hard ceiling
	// made unreachable: 2,000 USD of BTC under a 5,000 USD guardrail is a normal trade.
	large := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 20, 100), map[string]any{"slippageBps": 0.0}))
	if got := router.CheckExecutionPlanSafety(large, markets, map[string]any{"usdRates": map[string]any{"USDT": 1.0}, "maxNotionalUsd": 5000.0}); len(got) != 0 {
		t.Fatalf("2,000 USD under a 5,000 USD cap passes, got %v", routerCodes(got))
	}
	overLarge := router.CheckExecutionPlanSafety(large, markets, map[string]any{"usdRates": map[string]any{"USDT": 1.0}, "maxNotionalUsd": 1000.0})
	if len(overLarge) != 1 || routerStringAt(overLarge[0], "code", "") != "notional_exceeds_cap" {
		t.Fatalf("and the same 2,000 USD trips a 1,000 USD cap, got %v", routerCodes(overLarge))
	}
	if routerNumberAt(overLarge[0], "limit", 0) != 1000 {
		t.Fatalf("the limit reported is the cap as given, got %v", overLarge[0]["limit"])
	}
}

// The default is NO cap. This type does not decide how much of your money you may
// trade — the guardrail is opt-in, so a plan of any size passes untouched, and a
// caller who never asked for a cap is not made to supply usdRates for it.
func TestOrderRouterWithNoCapSetNoNotionalCheckRunsAtAll(t *testing.T) {
	router := routerTestRouter(t)
	markets := routerPermissiveStubMarkets()
	large := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 1000, 100), map[string]any{"slippageBps": 0.0}))
	if got := router.CheckExecutionPlanSafety(large, markets, map[string]any{"usdRates": map[string]any{"USDT": 1.0}}); len(got) != 0 {
		t.Fatalf("100,000 USD passes when no cap is set, got %v", routerCodes(got))
	}
	if got := router.CheckExecutionPlanSafety(large, markets, map[string]any{}); len(got) != 0 {
		t.Fatalf("and it needs no usdRates at all, got %v", routerCodes(got))
	}
}

func TestOrderRouterUnvaluableStepBlocksWhenACapIsInForceAndIsNeverSkipped(t *testing.T) {
	router := routerTestRouter(t)
	markets := routerPermissiveStubMarkets()
	// 0.01 USDT of notional: trivially under the cap, and still refused, because the
	// point is that the cap the caller ASKED FOR could not be evaluated. With no cap
	// set there is nothing to enforce and this same plan passes — see the test above.
	plan := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.0001, 100), map[string]any{"slippageBps": 0.0}))
	violations := router.CheckExecutionPlanSafety(plan, markets, map[string]any{"usdRates": map[string]any{}, "maxNotionalUsd": 25.0})
	if len(violations) != 1 || routerStringAt(violations[0], "code", "") != "notional_unvaluable" {
		t.Fatalf("an unvaluable step must be reported, got %v", routerCodes(violations))
	}
	if !routerBoolAt(violations[0], "blocking", false) {
		t.Fatal("an unvaluable step must block, or the cap is decorative")
	}
	// unrelated rates do not help
	stillBlocked := router.CheckExecutionPlanSafety(plan, markets, map[string]any{"usdRates": map[string]any{"ETH": 3000.0, "DOGE": 0.09}, "maxNotionalUsd": 25.0})
	if routerStringAt(stillBlocked[0], "code", "") != "notional_unvaluable" {
		t.Fatalf("unrelated rates do not rescue it, got %v", routerCodes(stillBlocked))
	}
	// either side of the market resolves it
	if got := router.CheckExecutionPlanSafety(plan, markets, map[string]any{"usdRates": map[string]any{"USDT": 1.0}, "maxNotionalUsd": 25.0}); len(got) != 0 {
		t.Fatalf("a quote rate values it, got %v", routerCodes(got))
	}
	if got := router.CheckExecutionPlanSafety(plan, markets, map[string]any{"usdRates": map[string]any{"BTC": 100.0}, "maxNotionalUsd": 25.0}); len(got) != 0 {
		t.Fatalf("a base rate values it, got %v", routerCodes(got))
	}
	// and with no cap in force the very same unvaluable step is not a finding at all
	if got := router.CheckExecutionPlanSafety(plan, markets, map[string]any{"usdRates": map[string]any{}}); len(got) != 0 {
		t.Fatalf("no cap means no notional check to be unvaluable for, got %v", routerCodes(got))
	}
}

func TestOrderRouterUsdtIsNotAssumedToBeOneDollar(t *testing.T) {
	router := routerTestRouter(t)
	markets := routerPermissiveStubMarkets()
	plan := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.1, 100), map[string]any{"slippageBps": 0.0}))
	violations := router.CheckExecutionPlanSafety(plan, markets, map[string]any{"usdRates": map[string]any{"USD": 1.0}, "maxNotionalUsd": 25.0})
	if len(violations) != 1 || routerStringAt(violations[0], "code", "") != "notional_unvaluable" {
		t.Fatalf("a stablecoin peg is an observation, not a definition, got %v", routerCodes(violations))
	}
	// a depegged rate is respected: 10 USDT at 0.40 is 4 USD
	if got := router.CheckExecutionPlanSafety(plan, markets, map[string]any{"usdRates": map[string]any{"USDT": 0.4}, "maxNotionalUsd": 25.0}); len(got) != 0 {
		t.Fatalf("a depegged rate is respected, got %v", routerCodes(got))
	}
}

func TestOrderRouterEmptyPlanIsNotASafePlan(t *testing.T) {
	router := routerTestRouter(t)
	fixture := routerFixture(t)
	plan := routerMustPlan(router.BuildExecutionPlan(routerDictAt(routerDictAt(fixture, "routes"), "unroutable"), nil))
	if steps := plan["steps"].([]map[string]any); len(steps) != 0 {
		t.Fatalf("an unroutable route has no steps, got %d", len(steps))
	}
	violations := router.CheckExecutionPlanSafety(plan, routerPermissiveStubMarkets(), map[string]any{"usdRates": map[string]any{"USDT": 1.0}})
	if len(violations) != 1 || routerStringAt(violations[0], "code", "") != "empty_plan" || !routerBoolAt(violations[0], "blocking", false) {
		t.Fatalf("zero violations on zero steps would read as approval, got %v", routerCodes(violations))
	}
}

func TestOrderRouterReconcileNeverScalesADownstreamOrderUp(t *testing.T) {
	router := routerTestRouter(t)
	fixture := routerFixture(t)
	plan := routerMustPlan(router.BuildExecutionPlan(routerDictAt(routerDictAt(fixture, "routes"), "multiHop"), nil))
	overfilled, err := router.ReconcileExecutionStep(plan, 0, 1000000)
	if err != nil {
		t.Fatalf("reconcile: %v", err)
	}
	if routerNumberAt(overfilled, "scale", 0) != 1 {
		t.Fatal("an overfill must not grow an order the safety check never saw")
	}
	if routerStringAt(overfilled, "verdict", "") != "proceed" {
		t.Fatalf("an overfill proceeds, got %v", overfilled["verdict"])
	}
	downstream := overfilled["resizedSteps"].([]map[string]any)[0]
	if routerNumberAt(downstream, "amount", 0) != routerNumberAt(downstream, "previousAmount", -1) {
		t.Fatal("a downstream order keeps its size on an overfill")
	}
}

func TestOrderRouterReconcileHaltsOnATotalMissAndAnOverToleranceShortfall(t *testing.T) {
	router := routerTestRouter(t)
	fixture := routerFixture(t)
	plan := routerMustPlan(router.BuildExecutionPlan(routerDictAt(routerDictAt(fixture, "routes"), "multiHop"), nil))
	nothing, _ := router.ReconcileExecutionStep(plan, 0, 0)
	if routerStringAt(nothing, "verdict", "") != "halt" || routerStringAt(nothing, "reason", "") != "nothing_filled" {
		t.Fatalf("nothing filled halts, got %v %v", nothing["verdict"], nothing["reason"])
	}
	// expectedOut of step 0 is 500 * 0.089 = 44.5 GROSS, less the 0.025176757619121304 USDT
	// fee the router itself predicted = 44.47482324238088. 2% of that is 0.8894964648476176.
	expectedOut := 44.47482324238088
	inside, _ := router.ReconcileExecutionStep(plan, 0, expectedOut-0.88)
	if routerStringAt(inside, "verdict", "") != "proceed" {
		t.Fatalf("a shortfall inside tolerance proceeds, got %v", inside["verdict"])
	}
	outside, _ := router.ReconcileExecutionStep(plan, 0, expectedOut-0.9)
	if routerStringAt(outside, "verdict", "") != "halt" || routerStringAt(outside, "reason", "") != "shortfall_exceeds_tolerance" {
		t.Fatalf("a shortfall past tolerance halts, got %v %v", outside["verdict"], outside["reason"])
	}
	if _, err := router.ReconcileExecutionStep(plan, 7, 1); routerErrorCode(err) != "BadRequest" {
		t.Fatalf("an out-of-range stepIndex is refused, got %v", err)
	}
}

func TestOrderRouterStreamUrlAndCloseCodes(t *testing.T) {
	router := routerTestRouter(t)
	streamer, err := NewOrderRouter(map[string]any{"apiKey": "k", "baseUrl": "https://example.test/api"})
	if err != nil {
		t.Fatalf("NewOrderRouter: %v", err)
	}
	url, err := streamer.StreamUrl("usdt", "btc", map[string]any{"amountIn": 0.001, "strategy": "split_capped", "maxVenues": 3.0, "exchanges": []any{"binance", "kraken"}, "certified": true})
	expected := "wss://example.test/api/stream/route?from=USDT&to=BTC&amountIn=0.001&strategy=split_capped&maxVenues=3&exchanges=binance%2Ckraken&certified=true"
	if err != nil || url != expected {
		t.Fatalf("stream url mismatch\n got %v\nwant %v (%v)", url, expected, err)
	}
	// includeQuotes is NOT defaulted: the endpoint's own default is false
	if strings.Contains(url, "includeQuotes") {
		t.Fatalf("includeQuotes is left to the endpoint default, got %v", url)
	}
	// a plain-http base becomes ws://, not wss://
	insecure, _ := NewOrderRouter(map[string]any{"apiKey": "k", "baseUrl": "http://localhost:8080"})
	plain, _ := insecure.StreamUrl("USDT", "BTC", map[string]any{"amountIn": 1.0})
	if !strings.HasPrefix(plain, "ws://localhost:8080/stream/route?") {
		t.Fatalf("http becomes ws, got %v", plain)
	}
	// a socket outlives the holdings it was opened with, so the service refuses both
	if _, err := streamer.StreamUrl("USDT", "BTC", map[string]any{"amountIn": 1.0, "balances": "binance.USDT:1000"}); routerErrorCode(err) != "BadRequest" {
		t.Fatalf("balances are refused on the stream, got %v", err)
	}
	if _, err := streamer.StreamUrl("USDT", "BTC", map[string]any{"amountIn": 1.0, "balanceMode": "require"}); routerErrorCode(err) != "BadRequest" {
		t.Fatalf("balanceMode is refused with them, got %v", err)
	}
	// the same exclusivity FetchRoute enforces — one parser server-side, one rule here
	if _, err := streamer.StreamUrl("USDT", "BTC", map[string]any{}); routerErrorCode(err) != "BadRequest" {
		t.Fatalf("neither amount is refused, got %v", err)
	}
	if _, err := streamer.StreamUrl("", "BTC", map[string]any{"amountIn": 1.0}); routerErrorCode(err) != "ArgumentsRequired" {
		t.Fatalf("an empty fromAsset is refused, got %v", err)
	}
	// close codes carry the same meaning the REST statuses do
	refusal := router.routerStreamCloseError(1008, map[string]any{"error": "exact_out_multi_hop_unsupported"})
	if routerErrorCode(refusal) != "BadRequest" || !strings.Contains(refusal.Error(), "exact_out_multi_hop_unsupported") {
		t.Fatalf("1008 is the same refusal a 400 is, got %v", refusal)
	}
	cold := router.routerStreamCloseError(1013, map[string]any{"error": "cache is cold", "bookCount": 12.0, "freshCount": 0.0, "minFreshBooksForReady": 1.0})
	if routerErrorCode(cold) != "ExchangeNotAvailable" || !strings.Contains(cold.Error(), "0 of 12 books fresh") {
		t.Fatalf("1013 is a cold cache, got %v", cold)
	}
	if router.routerStreamCloseError(1000, map[string]any{}) != nil {
		t.Fatalf("a clean close is not an error")
	}
	if routerErrorCode(router.routerStreamCloseError(1011, map[string]any{})) != "ExchangeNotAvailable" {
		t.Fatalf("an unexpected close raises")
	}
}

func TestOrderRouterBalancesEchoIsVerified(t *testing.T) {
	// /route declares its query without a JSON schema, so a server that predates the balances
	// feature answers byte-identically to one that never received any. It is the EMPTY wallet
	// that used to slip through, because the old check skipped itself whenever the balances
	// string was "".
	legacy, _ := routerRecordingRouterFull(t, map[string]any{"apiKey": "k"}, map[string]any{"hops": []any{}})
	if _, err := legacy.FetchRoute("USDT", "BTC", map[string]any{"amountIn": 10.0, "balances": "binance.USDT:1000"}); routerErrorCode(err) != "ExchangeError" {
		t.Fatalf("a non-empty wallet the server ignored, got %v", err)
	}
	legacyEmpty, _ := routerRecordingRouterFull(t, map[string]any{"apiKey": "k"}, map[string]any{"hops": []any{}})
	if _, err := legacyEmpty.FetchRoute("USDT", "BTC", map[string]any{"amountIn": 10.0, "balances": ""}); routerErrorCode(err) != "ExchangeError" {
		t.Fatalf("an EMPTY wallet the server ignored, got %v", err)
	}
	// a current server answering the empty wallet honestly is NOT an error
	current, _ := routerRecordingRouterFull(t, map[string]any{"apiKey": "k"}, map[string]any{"hops": []any{}, "balanceEntryCount": 0.0})
	route, err := current.FetchRoute("USDT", "BTC", map[string]any{"amountIn": 10.0, "balances": ""})
	if err != nil || routerStringAt(route, "clientRequestedTo", "") != "BTC" {
		t.Fatalf("the empty wallet routes, got %v %v", route, err)
	}
	// and a caller can still opt out with their eyes open
	opted, _ := routerRecordingRouterFull(t, map[string]any{"apiKey": "k"}, map[string]any{"hops": []any{}})
	if _, err := opted.FetchRoute("USDT", "BTC", map[string]any{"amountIn": 10.0, "balances": "", "requireBalancesApplied": false}); err != nil {
		t.Fatalf("the opt-out is honoured, got %v", err)
	}
	// a route with NO balances is never subject to the check
	noBalances, seen := routerRecordingRouterFull(t, map[string]any{"apiKey": "k"}, map[string]any{"hops": []any{}})
	if _, err := noBalances.FetchRoute("USDT", "BTC", map[string]any{"amountIn": 10.0}); err != nil || seen.method != "GET" {
		t.Fatalf("a route with no holdings stays a GET, got %v %v", seen.method, err)
	}
}

func TestOrderRouterFeeIsNotDoubleSubtracted(t *testing.T) {
	// THE REGRESSION THIS EXISTS FOR. Execute reports realisedOut NET of a fee charged in
	// the asset the step produced, because that is what the wallet receives. The router had
	// already done the same: hop 0 sells 500 DOGE at 0.089 for 44.5 gross, reports amountOut
	// 44.47482324238088 after a 0.025176757619121304 USDT fee, and hop 1's amountIn is that
	// net figure to the last digit. Measuring the expectation GROSS against a NET realised
	// amount reported a shortfall on a perfect fill and shrank hop 1 by the fee all over
	// again, stranding it in the bridge asset.
	router := routerTestRouter(t)
	fixture := routerFixture(t)
	route := routerDictAt(routerDictAt(fixture, "routes"), "multiHop")
	hops := routerListAt(route, "hops")
	hopZero := hops[0]
	hopOne := hops[1]
	plan := routerMustPlan(router.BuildExecutionPlan(route, nil))
	steps := routerListAt(plan, "steps")
	hopZeroFee := routerNumberAt(hopZero, "feeCost", 0)
	hopZeroOut := routerNumberAt(hopZero, "amountOut", 0)
	// the premise, asserted rather than assumed: the router's own numbers really are net
	if hopZeroOut != 500*0.089-hopZeroFee {
		t.Fatalf("the hop amountOut is net of its fee, got %v", hopZeroOut)
	}
	if routerNumberAt(hopOne, "amountIn", 0) != hopZeroOut {
		t.Fatalf("hop 1 was sized from the NET proceeds of hop 0, got %v", routerNumberAt(hopOne, "amountIn", 0))
	}
	legFee := routerNumberAt(routerListAt(hopZero, "legs")[0], "feeCost", 0)
	if routerNumberAt(steps[0], "expectedFeeCost", -1) != legFee {
		t.Fatalf("the step carries the predicted fee, got %v", routerNumberAt(steps[0], "expectedFeeCost", -1))
	}
	verdict, err := router.ReconcileExecutionStep(plan, 0, hopZeroOut)
	if err != nil {
		t.Fatalf("reconcile: %v", err)
	}
	if routerNumberAt(verdict, "expectedOut", 0) != hopZeroOut {
		t.Fatalf("expected equals what the router said the hop produces, got %v", routerNumberAt(verdict, "expectedOut", 0))
	}
	if routerNumberAt(verdict, "shortfall", -1) != 0 {
		t.Fatalf("a perfect fill is not a shortfall, got %v", routerNumberAt(verdict, "shortfall", -1))
	}
	if routerNumberAt(verdict, "scale", 0) != 1 {
		t.Fatalf("and does not resize anything, got %v", routerNumberAt(verdict, "scale", 0))
	}
	if routerStringAt(verdict, "verdict", "") != "proceed" {
		t.Fatalf("and proceeds, got %v", verdict["verdict"])
	}
	for _, entry := range routerListAt(verdict, "resizedSteps") {
		if routerNumberAt(entry, "amount", 0) != routerNumberAt(entry, "previousAmount", 0) {
			t.Fatalf("hop 1 keeps the size the router gave it, got %v", entry)
		}
	}
	// notionalQuote is what the order is worth to the VENUE and stays gross
	if routerNumberAt(steps[0], "notionalQuote", 0) != 44.5 {
		t.Fatalf("the order notional stays gross, got %v", routerNumberAt(steps[0], "notionalQuote", 0))
	}
	// a BUY produces base, and the predicted fee is quote-denominated
	if router.stepExpectedOut(steps[1]) != routerNumberAt(hopOne, "amountOut", 0) {
		t.Fatalf("a buy is unaffected, got %v", router.stepExpectedOut(steps[1]))
	}
	// a hand-built plan carries no expectedFeeCost, and behaves exactly as before
	handBuilt := map[string]any{"side": "sell", "amount": 10.0, "expectedPrice": 2.0}
	if router.stepExpectedOut(handBuilt) != 20 {
		t.Fatalf("a hand-built plan is unchanged, got %v", router.stepExpectedOut(handBuilt))
	}
}

func TestOrderRouterUnwindIsNeverAutomaticAndNeverNetsAcrossVenues(t *testing.T) {
	router := routerTestRouter(t)
	fixture := routerFixture(t)
	unwind := router.BuildUnwindPlan(routerDictAt(routerDictAt(fixture, "reports"), "haltedCrossVenue"))
	if unwind["requiresConfirmation"] != true || unwind["automatic"] != false {
		t.Fatal("an unwind plan is never automatic")
	}
	if routerNumberAt(unwind, "residualCount", 0) != 2 {
		t.Fatal("the mexc USDT and the binance SOL are separate positions")
	}
	steps := unwind["steps"].([]map[string]any)
	// the USDT sold on mexc and the USDT spent on binance are NOT the same money,
	// because this class never moves funds between venues
	if routerStringAt(steps[0], "exchangeId", "") != "binance" || routerStringAt(steps[1], "exchangeId", "") != "mexc" {
		t.Fatal("residuals are unwound in reverse execution order")
	}
	if routerStringAt(steps[1], "side", "") != "buy" {
		t.Fatal("leftover quote is spent buying the asset back")
	}
	if routerBoolAt(steps[1], "reachesFrom", false) != true {
		t.Fatal("buying DOGE back reaches the from-asset")
	}
	if routerStringAt(steps[0], "side", "") != "sell" || routerBoolAt(steps[0], "reachesFrom", true) != false {
		t.Fatal("selling SOL for USDT is not yet DOGE")
	}
}

func TestOrderRouterUnwindBuyNeverSpendsMoreThanTheResidualHolds(t *testing.T) {
	// The residual IS the budget. Sizing the buy at the expected price and then
	// pricing it slippage above that orders more quote than the venue is holding:
	// 44.5 USDT at 0.089 is 500 DOGE, but 500 DOGE at the 0.0892225 limit costs
	// 44.61125 - the venue rejects it for insufficient funds, or partially fills
	// and leaves the rest of the stranded money stranded on a halted route.
	router := routerTestRouter(t)
	fixture := routerFixture(t)
	unwind := router.BuildUnwindPlan(routerDictAt(routerDictAt(fixture, "reports"), "haltedCrossVenue"))
	steps := unwind["steps"].([]map[string]any)
	buy := steps[1]
	if routerStringAt(buy, "side", "") != "buy" {
		t.Fatal("the mexc leg is the buy")
	}
	residual := 44.5
	spend := routerNumberAt(buy, "amount", 0) * routerNumberAt(buy, "limitPrice", 0)
	if spend > residual+1e-9 {
		t.Fatalf("the buy spends %v of a %v residual", spend, residual)
	}
	// and it does not leave the residual pointlessly unspent either
	if spend < residual-1e-9 {
		t.Fatalf("the buy spends %v, short of the %v residual", spend, residual)
	}
	// the notional the safety cap sees must be that same real spend
	if !routerNumbersMatch(routerNumberAt(buy, "notionalQuote", 0), spend) {
		t.Fatal("notionalQuote is priced at the limit the order is placed at")
	}
	// the sell side is sized on the residual itself - there is no budget to run out of
	sell := steps[0]
	if routerStringAt(sell, "side", "") != "sell" {
		t.Fatal("the binance leg is the sell")
	}
	if !routerNumbersMatch(routerNumberAt(sell, "amount", 0), 0.2) {
		t.Fatal("the whole 0.2 SOL residual is sold")
	}
	if !routerNumbersMatch(routerNumberAt(sell, "notionalQuote", 0), 0.2*routerNumberAt(sell, "limitPrice", 0)) {
		t.Fatal("the sell notional is priced at its limit too")
	}
}

//  ---------------------------------------------------------------------------
//  Execute — stub venues only, and not one real order anywhere
//  ---------------------------------------------------------------------------

// orderRouterStubVenue is an IExchange whose unimplemented methods are promoted
// from a nil embedded interface: calling one that this test has not overridden
// panics, which is exactly the proof that the router never reaches for it.
type orderRouterStubVenue struct {
	IExchange
	mutex      sync.Mutex
	calls      []string
	fillRatio  float64
	failCreate bool
	features   map[string]any
	markets    map[string]any
	balanceFn  func() (Balances, error)
	// a queue of orders FetchOrder hands back, one per poll; empty means the
	// created order comes back closed on the first read
	fetchOrderResults []Order
	fetchOrderThrows  bool
	cancelThrows      bool
	createdStatus     string
	// the fee attached to the created order, as real venues report it
	feeToCharge Fee
	// per-trade fees attached to the created order, which is the ONLY shape the Go
	// typed Order can carry a per-trade cut in — it has no Fees list
	tradeFeesToCharge []Fee
	// every params map CreateOrder was called with, in call order
	paramsSeen []map[string]any
	// refuse this many CreateOrder calls, then behave: a venue that rejects and then relents
	failCreateTimes int
	// every CreateOrder times out, so the outcome of the placement is unknowable
	timeoutCreate bool
}

func newOrderRouterStubVenue(fillRatio float64, failCreate bool) *orderRouterStubVenue {
	markets := map[string]any{}
	markets["BTC/USDT"] = routerStubMarket()
	return &orderRouterStubVenue{
		calls:      []string{},
		fillRatio:  fillRatio,
		failCreate: failCreate,
		features:   map[string]any{"spot": map[string]any{"createOrder": map[string]any{"timeInForce": []any{"GTC", "IOC"}}}},
		markets:    markets,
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
	status := "closed"
	zero := 0.0
	return Order{Id: &id, Status: &status, Filled: &zero, Average: &zero, Cost: &zero}, nil
}

func (this *orderRouterStubVenue) CancelOrder(id string, options ...CancelOrderOptions) (Order, error) {
	this.record("cancelOrder:" + id)
	if this.cancelThrows {
		return Order{}, ExchangeError("stub refuses to cancel")
	}
	status := "canceled"
	return Order{Id: &id, Status: &status}, nil
}

func routerStubOrder(id string, status string, filled float64, average float64, cost float64) Order {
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
	log := make([]string, len(this.calls))
	copy(log, this.calls)
	return log
}

func (this *orderRouterStubVenue) LoadMarkets(params ...any) (map[string]MarketInterface, error) {
	this.record("loadMarkets")
	return map[string]MarketInterface{}, nil
}

func (this *orderRouterStubVenue) GetMarkets() map[string]any {
	return this.markets
}

func (this *orderRouterStubVenue) GetFeatures() map[string]any {
	return this.features
}

func (this *orderRouterStubVenue) AmountToPrecision(symbol *string, amount any) *string {
	formatted := strconv.FormatFloat(routerToNumber(amount, 0), 'f', -1, 64)
	return &formatted
}

func (this *orderRouterStubVenue) PriceToPrecision(symbol *string, price any) *string {
	formatted := strconv.FormatFloat(routerToNumber(price, 0), 'f', -1, 64)
	return &formatted
}

func (this *orderRouterStubVenue) FetchBalance(params ...any) (Balances, error) {
	this.record("fetchBalance")
	if this.balanceFn != nil {
		return this.balanceFn()
	}
	usdt := 1000.0
	btc := 1.0
	zero := 0.0
	return Balances{
		Free:  map[string]*float64{"USDT": &usdt, "BTC": &btc, "ZERO": &zero},
		Total: map[string]*float64{"USDT": &usdt, "BTC": &btc},
	}, nil
}

func (this *orderRouterStubVenue) CreateOrder(symbol string, typeVar string, side string, amount float64, options ...CreateOrderOptions) (Order, error) {
	opts := CreateOrderOptionsStruct{}
	for _, option := range options {
		option(&opts)
	}
	this.record("createOrder:" + typeVar + ":" + side + ":" + strconv.FormatFloat(amount, 'f', -1, 64))
	seen := map[string]any{}
	if opts.Params != nil {
		for key, value := range *opts.Params {
			seen[key] = value
		}
	}
	this.mutex.Lock()
	this.paramsSeen = append(this.paramsSeen, seen)
	relent := false
	if this.failCreateTimes > 0 {
		this.failCreateTimes = this.failCreateTimes - 1
		relent = true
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
	id := "stub-order"
	status := "closed"
	if this.createdStatus != "" {
		status = this.createdStatus
	}
	filled := amount * this.fillRatio
	average := 100.0
	if opts.Price != nil {
		average = *opts.Price
	}
	cost := filled * average
	order := Order{Id: &id, Status: &status, Filled: &filled, Average: &average, Cost: &cost}
	if value, ok := seen["clientOrderId"]; ok {
		// a real venue echoes the client order id it was given
		if text, isText := value.(string); isText {
			order.ClientOrderId = &text
		}
	}
	if this.feeToCharge.Currency != nil {
		order.Fee = this.feeToCharge
	}
	if len(this.tradeFeesToCharge) > 0 {
		trades := []Trade{}
		for i := 0; i < len(this.tradeFeesToCharge); i++ {
			trades = append(trades, Trade{Fee: this.tradeFeesToCharge[i]})
		}
		order.Trades = trades
	}
	return order, nil
}

func routerStubVenues(venues map[string]*orderRouterStubVenue) map[string]IExchange {
	widened := map[string]IExchange{}
	for id, venue := range venues {
		widened[id] = venue
	}
	return widened
}

func TestOrderRouterPlanAgeIsReportedAndRefusedOnlyWhenAsked(t *testing.T) {
	// A plan is a snapshot of a book. calculatedAt was carried on every plan and read by nothing,
	// so Execute would happily trade an hour-old plan at hour-old prices — and the notional cap,
	// computed from those same prices, was just as stale.
	router := routerTestRouter(t)
	route := routerOneLegRoute("buy", "BTC", "USDT", 0.2, 100)
	route["calculatedAt"] = 1000000.0
	plan := routerMustPlan(router.BuildExecutionPlan(route, nil))
	pinned := routerTestRouter(t)
	pinned.NowMs = func() float64 { return 1060000 } // the plan is exactly 60s old
	// this test deliberately runs the same plan several times to isolate the age check,
	// which is exactly what allowReexecution is for
	opts := func() map[string]any {
		return map[string]any{"strategy": "sequential", "usdRates": map[string]any{"USDT": 1.0}, "allowReexecution": true}
	}

	// Always reported, even with nothing enforced, and nothing is refused by default.
	report, err := pinned.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": newOrderRouterStubVenue(1, false)}), opts())
	if err != nil {
		t.Fatalf("execute: %v", err)
	}
	if routerNumberAt(report, "planAgeMs", 0) != 60000 {
		t.Fatalf("the age is on the report whether or not it is checked, got %v", report["planAgeMs"])
	}
	if routerStringAt(report["steps"].([]map[string]any)[0], "status", "") != "filled" {
		t.Fatal("nothing is refused by default")
	}

	// Enforced exactly, at whatever value is asked for.
	strict := newOrderRouterStubVenue(1, false)
	strictOpts := opts()
	strictOpts["maxPlanAgeMs"] = 30000.0
	if _, err := pinned.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": strict}), strictOpts); err == nil {
		t.Fatal("a stale plan must be refused under a limit")
	}
	if got := strict.callLog(); len(got) != 0 {
		t.Fatalf("refused before anything reached the venue, got %v", got)
	}
	wideOpts := opts()
	wideOpts["maxPlanAgeMs"] = 120000.0
	passed, err := pinned.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": newOrderRouterStubVenue(1, false)}), wideOpts)
	if err != nil {
		t.Fatalf("a limit the plan is inside of lets it through: %v", err)
	}
	if routerStringAt(passed["steps"].([]map[string]any)[0], "status", "") != "filled" {
		t.Fatal("a fresh-enough plan executes")
	}

	// An age that cannot be determined BLOCKS under an active limit.
	undated := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.2, 100), nil))
	undatedReport, err := pinned.Execute(undated, routerStubVenues(map[string]*orderRouterStubVenue{"stub": newOrderRouterStubVenue(1, false)}), opts())
	if err != nil {
		t.Fatalf("execute: %v", err)
	}
	if routerNumberAt(undatedReport, "planAgeMs", 0) != -1 {
		t.Fatalf("unknown is -1, never 0: 0 would read as fresh, got %v", undatedReport["planAgeMs"])
	}
	undatedOpts := opts()
	undatedOpts["maxPlanAgeMs"] = 30000.0
	if _, err := pinned.Execute(undated, routerStubVenues(map[string]*orderRouterStubVenue{"stub": newOrderRouterStubVenue(1, false)}), undatedOpts); err == nil {
		t.Fatal("an undatable plan must be refused under a limit")
	}
}

func TestOrderRouterBalancesShapes(t *testing.T) {
	// map[string]any{"mexc": map[string]any{"USDT": 100}} is the obvious thing to write, and
	// it used to be rendered with Go's debug formatter and shipped for the server to reject.
	router := routerTestRouter(t)
	nested, err := router.RouteQuery("USDT", "BTC", map[string]any{"balances": map[string]any{"mexc": map[string]any{"USDT": 100.0, "BTC": 0.5}}})
	if err != nil {
		t.Fatalf("a nested wallet renders: %v", err)
	}
	if !strings.Contains(nested, "mexc.BTC%3A0.5") || !strings.Contains(nested, "mexc.USDT%3A100") {
		t.Fatalf("both assets render, got %s", nested)
	}
	flat, err := router.RouteQuery("USDT", "BTC", map[string]any{"balances": map[string]any{"USDT": 100.0}})
	if err != nil || !strings.Contains(flat, "USDT%3A100") {
		t.Fatalf("a flat wallet renders, got %s %v", flat, err)
	}
	// the body renders balances FIRST, before the number shortcut every other param takes
	body, err := router.RouteBody("USDT", "BTC", map[string]any{"balances": map[string]any{"mexc": map[string]any{"USDT": 100.0}}, "amountIn": 20.0})
	if err != nil {
		t.Fatalf("body: %v", err)
	}
	if body["balances"] != "mexc.USDT:100" {
		t.Fatalf("rendered in the body too, got %v", body["balances"])
	}
	if _, err := router.RouteBody("USDT", "BTC", map[string]any{"balances": 12345.0}); routerErrorCode(err) != "BadRequest" {
		t.Fatalf("a number is not a wallet, got %v", err)
	}
	// and no route param is silently stringified any more
	if _, err := router.RouteQuery("USDT", "BTC", map[string]any{"bridges": map[string]any{"nope": true}}); routerErrorCode(err) != "BadRequest" {
		t.Fatalf("an unrenderable param is refused, got %v", err)
	}
}

func TestOrderRouterPlanShapingRefused(t *testing.T) {
	router := routerTestRouter(t)
	plan := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.2, 100), nil))
	venues := routerStubVenues(map[string]*orderRouterStubVenue{"stub": newOrderRouterStubVenue(1, false)})
	if _, err := router.Execute(plan, venues, map[string]any{"slippageBps": 1000.0, "usdRates": map[string]any{"USDT": 1.0}}); routerErrorCode(err) != "BadRequest" {
		t.Fatalf("shaping an already-built plan is refused, got %v", err)
	}
}

func TestOrderRouterCapNamesMissingHalf(t *testing.T) {
	router := routerTestRouter(t)
	plan := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.2, 100), nil))
	venues := routerStubVenues(map[string]*orderRouterStubVenue{"stub": newOrderRouterStubVenue(1, false)})
	_, err := router.Execute(plan, venues, map[string]any{"maxNotionalUsd": 25.0})
	if err == nil || !strings.Contains(err.Error(), "usdRates") {
		t.Fatalf("the refusal names the missing half, got %v", err)
	}
}

func TestOrderRouterExecutePlacesByDefault(t *testing.T) {
	// `Execute` is an imperative verb and ccxt's own CreateOrder needs no permission flag
	// beside it. A method that silently does nothing is the same failure this class guards
	// against everywhere else.
	router := routerTestRouter(t)
	plan := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.2, 100), nil))
	venue := newOrderRouterStubVenue(1, false)
	report, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": venue}), map[string]any{
		"usdRates":       map[string]any{"USDT": 1.0},
		"idempotencyKey": "default-is-live",
	})
	if err != nil {
		t.Fatalf("execute failed: %v", err)
	}
	if report["dryRun"] != false || report["strategy"] != "sequential" {
		t.Fatalf("execute places by default and sequential is the default strategy, got %v %v", report["dryRun"], report["strategy"])
	}
	if routerNumberAt(report, "ordersPlaced", -1) != 1 {
		t.Fatalf("one order placed, got %v", report["ordersPlaced"])
	}
	if routerStringAt(report["steps"].([]map[string]any)[0], "status", "") != "filled" {
		t.Fatal("the step filled")
	}
	if len(venue.callLog()) == 0 {
		t.Fatal("the venue was actually called")
	}
}

func TestOrderRouterRehearsalIsDryRun(t *testing.T) {
	// ONE knob. `dryRun` says whether; `strategy` says how, and the two are independent.
	router := routerTestRouter(t)
	plan := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.2, 100), nil))
	rehearsed := newOrderRouterStubVenue(1, false)
	report, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": rehearsed}), map[string]any{
		"strategy": "limit_protected",
		"dryRun":   true,
		"usdRates": map[string]any{"USDT": 1.0},
	})
	if err != nil {
		t.Fatalf("a rehearsal never fails: %v", err)
	}
	if report["dryRun"] != true || report["strategy"] != "limit_protected" {
		t.Fatalf("the strategy survives the rehearsal: how is not what, got %v %v", report["dryRun"], report["strategy"])
	}
	if routerNumberAt(report, "ordersPlaced", -1) != 0 || routerNumberAt(report, "wouldPlaceOrders", -1) != 1 {
		t.Fatalf("a rehearsal places nothing, got %v %v", report["ordersPlaced"], report["wouldPlaceOrders"])
	}
	if routerStringAt(report["steps"].([]map[string]any)[0], "status", "") != "planned" {
		t.Fatal("every step stays planned in a rehearsal")
	}
	if len(rehearsed.callLog()) != 0 {
		t.Fatalf("not one call reached the venue, got %v", rehearsed.callLog())
	}
	// only an exact true rehearses
	loose := newOrderRouterStubVenue(1, false)
	ran, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": loose}), map[string]any{
		"dryRun":         "true",
		"usdRates":       map[string]any{"USDT": 1.0},
		"idempotencyKey": "loose-dryrun",
	})
	if err != nil {
		t.Fatalf("execute failed: %v", err)
	}
	if ran["dryRun"] != false {
		t.Fatal("dryRun must be exactly true to rehearse")
	}
	if len(loose.callLog()) == 0 {
		t.Fatal("it traded")
	}
}

func TestOrderRouterDryRunIsNotAStrategy(t *testing.T) {
	router := routerTestRouter(t)
	plan := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.2, 100), nil))
	venue := newOrderRouterStubVenue(1, false)
	if _, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": venue}), map[string]any{
		"strategy": "dry_run",
		"usdRates": map[string]any{"USDT": 1.0},
	}); routerErrorCode(err) != "BadRequest" {
		t.Fatalf("dry_run is not a strategy, got %v", err)
	}
}

func TestOrderRouterRefusesToGoLiveWithoutAWayToValueTheTradeWhenACapIsSet(t *testing.T) {
	router := routerTestRouter(t)
	plan := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.2, 100), nil))
	venue := newOrderRouterStubVenue(1, false)
	_, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": venue}), map[string]any{"strategy": "sequential", "maxNotionalUsd": 25.0})
	if routerErrorCode(err) != "ExchangeError" {
		t.Fatalf("an unvaluable plan is refused, got %v", err)
	}
	for _, call := range venue.callLog() {
		if strings.Contains(call, "createOrder") {
			t.Fatalf("no order was placed, got %v", venue.callLog())
		}
	}
	// and with NO cap asked for, usdRates is not required: there is no cap to
	// evaluate, so demanding the inputs for one would be asking for something
	// nobody wanted
	uncapped := newOrderRouterStubVenue(1, false)
	report, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": uncapped}), map[string]any{"strategy": "sequential"})
	if err != nil {
		t.Fatalf("no cap means no usdRates are needed, got %v", err)
	}
	if got := routerStringAt(report["steps"].([]map[string]any)[0], "status", ""); got != "filled" {
		t.Fatalf("the step goes through, got %v", got)
	}
}

func TestOrderRouterRefusesToGoLiveAboveACapTheCallerSet(t *testing.T) {
	// 500 USD against a 25 USD guardrail. The refusal happens BEFORE any order goes
	// out, which is the property worth asserting — a cap checked after the fact is
	// an incident report, not a guardrail.
	router := routerTestRouter(t)
	plan := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 5, 100), nil))
	venue := newOrderRouterStubVenue(1, false)
	_, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": venue}), map[string]any{"strategy": "sequential", "usdRates": map[string]any{"USDT": 1.0}, "maxNotionalUsd": 25.0})
	if routerErrorCode(err) != "ExchangeError" {
		t.Fatalf("a 500 USD plan is refused under a 25 USD cap, got %v", err)
	}
	for _, call := range venue.callLog() {
		if strings.Contains(call, "createOrder") {
			t.Fatalf("no order was placed, got %v", venue.callLog())
		}
	}
	// the same 500 USD trade with no cap set goes through: that is the point of the
	// guardrail being opt-in
	uncapped := newOrderRouterStubVenue(1, false)
	report, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": uncapped}), map[string]any{"strategy": "sequential", "usdRates": map[string]any{"USDT": 1.0}})
	if err != nil {
		t.Fatalf("500 USD is a normal trade when nobody asked for a cap, got %v", err)
	}
	if got := routerStringAt(report["steps"].([]map[string]any)[0], "status", ""); got != "filled" {
		t.Fatalf("the step goes through, got %v", got)
	}
}

func TestOrderRouterSequentialPlacesIocLimitOrdersInPlanOrder(t *testing.T) {
	router := routerTestRouter(t)
	plan := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.2, 100), map[string]any{"slippageBps": 100.0}))
	venue := newOrderRouterStubVenue(1, false)
	report, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": venue}), map[string]any{"strategy": "sequential", "usdRates": map[string]any{"USDT": 1.0}})
	if err != nil {
		t.Fatalf("execute: %v", err)
	}
	if report["dryRun"] != false || routerNumberAt(report, "ordersPlaced", 0) != 1 {
		t.Fatalf("one order was placed, got %v %v", report["dryRun"], report["ordersPlaced"])
	}
	step := report["steps"].([]map[string]any)[0]
	if routerStringAt(step, "status", "") != "filled" || routerStringAt(step, "outAsset", "") != "BTC" || routerNumberAt(step, "outAmount", 0) != 0.2 || routerStringAt(step, "inAsset", "") != "USDT" {
		t.Fatalf("a filled buy produces base and consumes quote, got %v", step)
	}
	if got := venue.callLog(); len(got) != 1 || got[0] != "createOrder:limit:buy:0.2" {
		t.Fatalf("one IOC limit order, got %v", got)
	}
	if report["halted"] != false {
		t.Fatal("a fully filled single hop does not halt")
	}
}

func TestOrderRouterSequentialObeysTheHaltVerdict(t *testing.T) {
	router := routerTestRouter(t)
	plan := routerMustPlan(router.BuildExecutionPlan(routerTwoHopRoute(), nil))
	// hop 0 fills half: a 50% shortfall against a 2% tolerance
	venue := newOrderRouterStubVenue(0.5, false)
	report, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": venue}), map[string]any{"strategy": "sequential", "usdRates": map[string]any{"USDT": 1.0}})
	if err != nil {
		t.Fatalf("execute: %v", err)
	}
	if report["halted"] != true || routerStringAt(report, "haltReason", "") != "shortfall_exceeds_tolerance" || routerNumberAt(report, "haltStepIndex", -99) != 0 {
		t.Fatalf("a 50%% shortfall halts at step 0, got %v %v %v", report["halted"], report["haltReason"], report["haltStepIndex"])
	}
	if routerNumberAt(report, "ordersPlaced", 0) != 1 {
		t.Fatal("the second hop was never attempted")
	}
	if routerStringAt(report["steps"].([]map[string]any)[1], "status", "") != "skipped" {
		t.Fatal("the downstream step is marked skipped")
	}
	if len(venue.callLog()) != 1 {
		t.Fatalf("exactly one order reached the venue, got %v", venue.callLog())
	}
	// and the halted report is exactly what BuildUnwindPlan is for
	unwind := router.BuildUnwindPlan(report)
	if routerNumberAt(unwind, "residualCount", 0) != 1 {
		t.Fatalf("one residual, got %v", unwind["residualCount"])
	}
	step := unwind["steps"].([]map[string]any)[0]
	if routerStringAt(step, "side", "") != "sell" || routerBoolAt(step, "reachesFrom", false) != true {
		t.Fatal("the BTC bought on hop 0 goes back to USDT")
	}
}

func TestOrderRouterMarketOrderNeedsBothAMissingIocAndAnExplicitOptIn(t *testing.T) {
	router := routerTestRouter(t)
	plan := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.2, 100), nil))
	gtcOnly := map[string]any{"spot": map[string]any{"createOrder": map[string]any{"timeInForce": []any{"GTC"}}}}
	// a venue that advertises GTC only
	noIoc := newOrderRouterStubVenue(1, false)
	noIoc.features = gtcOnly
	refused, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": noIoc}), map[string]any{"strategy": "sequential", "usdRates": map[string]any{"USDT": 1.0}})
	if err != nil {
		t.Fatalf("execute: %v", err)
	}
	step := refused["steps"].([]map[string]any)[0]
	if routerStringAt(step, "status", "") != "failed" || routerStringAt(step, "errorCode", "") != "NotSupported" {
		t.Fatalf("a venue without IOC fails the step, got %v", step)
	}
	if len(noIoc.callLog()) != 0 {
		t.Fatalf("defaulting to a market order is the decision the caller did not delegate, got %v", noIoc.callLog())
	}
	allowed := newOrderRouterStubVenue(1, false)
	allowed.features = gtcOnly
	// the same plan again on purpose: this test is about the market-order opt-in, not about
	// idempotency, so the re-execution guard is explicitly waived
	placed, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": allowed}), map[string]any{"strategy": "sequential", "usdRates": map[string]any{"USDT": 1.0}, "allowMarketOrders": true, "allowReexecution": true})
	if err != nil {
		t.Fatalf("execute: %v", err)
	}
	if routerStringAt(placed["steps"].([]map[string]any)[0], "status", "") != "filled" {
		t.Fatal("an explicit opt-in permits the market order")
	}
	if got := allowed.callLog(); len(got) != 1 || got[0] != "createOrder:market:buy:0.2" {
		t.Fatalf("a market order was placed, got %v", got)
	}
	// ...but not under a cap. assertUnderCap values the order at the plan's LIMIT price and the
	// market call sends no price at all, so passing the check and then removing the price it was
	// computed from is a cap that silently disappears. Refused together.
	capped := newOrderRouterStubVenue(1, false)
	capped.features = gtcOnly
	underCap, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": capped}), map[string]any{"strategy": "sequential", "usdRates": map[string]any{"USDT": 1.0}, "allowMarketOrders": true, "maxNotionalUsd": 1000.0, "allowReexecution": true})
	if err != nil {
		t.Fatalf("execute: %v", err)
	}
	cappedStep := underCap["steps"].([]map[string]any)[0]
	if routerStringAt(cappedStep, "status", "") != "failed" || routerStringAt(cappedStep, "errorCode", "") != "NotSupported" {
		t.Fatalf("a market order under a cap must be refused, got %v", cappedStep)
	}
	if got := capped.callLog(); len(got) != 0 {
		t.Fatalf("refused BEFORE dispatch: a cap checked against a price that is then discarded is worse than no cap, got %v", got)
	}
	// a venue that says nothing about timeInForce is assumed to do IOC: a
	// rejected IOC is loud and cheap, an unintended market order is not
	unknown := newOrderRouterStubVenue(1, false)
	unknown.features = map[string]any{}
	assumed, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": unknown}), map[string]any{"strategy": "sequential", "usdRates": map[string]any{"USDT": 1.0}, "allowReexecution": true})
	if err != nil {
		t.Fatalf("execute: %v", err)
	}
	if routerStringAt(assumed["steps"].([]map[string]any)[0], "status", "") != "filled" {
		t.Fatal("an unknown timeInForce is assumed to do IOC")
	}
	if got := unknown.callLog(); len(got) != 1 || got[0] != "createOrder:limit:buy:0.2" {
		t.Fatalf("a limit order was placed, got %v", got)
	}
}

func TestOrderRouterParallelWithinHopContainsAFailingLeg(t *testing.T) {
	router := routerTestRouter(t)
	route := routerOneLegRoute("buy", "BTC", "USDT", 0.1, 100)
	hop := route["hops"].([]any)[0].(map[string]any)
	hop["legs"] = []any{
		map[string]any{"exchangeId": "good", "amount": 0.1, "averagePrice": 100.0, "effectivePrice": 100.0},
		map[string]any{"exchangeId": "bad", "amount": 0.1, "averagePrice": 100.0, "effectivePrice": 100.0},
		map[string]any{"exchangeId": "good2", "amount": 0.1, "averagePrice": 100.0, "effectivePrice": 100.0},
	}
	plan := routerMustPlan(router.BuildExecutionPlan(route, nil))
	good := newOrderRouterStubVenue(1, false)
	bad := newOrderRouterStubVenue(1, true)
	good2 := newOrderRouterStubVenue(1, false)
	report, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"good": good, "bad": bad, "good2": good2}), map[string]any{"strategy": "parallel_within_hop", "usdRates": map[string]any{"USDT": 1.0}})
	if err != nil {
		t.Fatalf("execute: %v", err)
	}
	steps := report["steps"].([]map[string]any)
	if routerStringAt(steps[0], "status", "") != "filled" || routerStringAt(steps[1], "status", "") != "failed" || routerStringAt(steps[2], "status", "") != "filled" {
		t.Fatalf("the sibling behind the failure still ran, got %v %v %v", steps[0]["status"], steps[1]["status"], steps[2]["status"])
	}
	reportErrors := report["errors"].([]map[string]any)
	if len(reportErrors) != 1 || routerStringAt(reportErrors[0], "exchangeId", "") != "bad" {
		t.Fatalf("exactly one leg failed, got %v", reportErrors)
	}
	if report["halted"] != true || routerStringAt(report, "haltReason", "") != "order_failed" {
		t.Fatal("a failed leg still halts the route after the hop settles")
	}
}

func TestOrderRouterBestEffortRefusesMultiHopAndDemandsItsAcknowledgements(t *testing.T) {
	router := routerTestRouter(t)
	venue := newOrderRouterStubVenue(1, false)
	venues := routerStubVenues(map[string]*orderRouterStubVenue{"stub": venue})
	multiHop := routerMustPlan(router.BuildExecutionPlan(routerTwoHopRoute(), nil))
	_, err := router.Execute(multiHop, venues, map[string]any{"strategy": "best_effort", "usdRates": map[string]any{"USDT": 1.0}, "acknowledgeDispersion": true, "maxOrders": 5.0})
	if routerErrorCode(err) != "NotSupported" {
		t.Fatalf("best_effort refuses multi-hop, got %v", err)
	}
	singleHop := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.2, 100), nil))
	_, err = router.Execute(singleHop, venues, map[string]any{"strategy": "best_effort", "usdRates": map[string]any{"USDT": 1.0}, "maxOrders": 5.0})
	if routerErrorCode(err) != "BadRequest" {
		t.Fatalf("best_effort requires acknowledgeDispersion, got %v", err)
	}
	_, err = router.Execute(singleHop, venues, map[string]any{"strategy": "best_effort", "usdRates": map[string]any{"USDT": 1.0}, "acknowledgeDispersion": true})
	if routerErrorCode(err) != "BadRequest" {
		t.Fatalf("best_effort requires a positive maxOrders, got %v", err)
	}
	if len(venue.callLog()) != 0 {
		t.Fatalf("none of the three refusals reached the venue, got %v", venue.callLog())
	}
}

func TestOrderRouterBestEffortStopsAtMaxOrdersAndNeverHalts(t *testing.T) {
	router := routerTestRouter(t)
	route := routerOneLegRoute("buy", "BTC", "USDT", 0.1, 100)
	hop := route["hops"].([]any)[0].(map[string]any)
	hop["legs"] = []any{
		map[string]any{"exchangeId": "a", "amount": 0.1, "averagePrice": 100.0, "effectivePrice": 100.0},
		map[string]any{"exchangeId": "b", "amount": 0.1, "averagePrice": 100.0, "effectivePrice": 100.0},
		map[string]any{"exchangeId": "c", "amount": 0.1, "averagePrice": 100.0, "effectivePrice": 100.0},
	}
	plan := routerMustPlan(router.BuildExecutionPlan(route, nil))
	c := newOrderRouterStubVenue(1, false)
	venues := routerStubVenues(map[string]*orderRouterStubVenue{"a": newOrderRouterStubVenue(1, false), "b": newOrderRouterStubVenue(0.01, false), "c": c})
	report, err := router.Execute(plan, venues, map[string]any{"strategy": "best_effort", "usdRates": map[string]any{"USDT": 1.0}, "acknowledgeDispersion": true, "maxOrders": 2.0})
	if err != nil {
		t.Fatalf("execute: %v", err)
	}
	if routerNumberAt(report, "ordersPlaced", 0) != 2 {
		t.Fatalf("maxOrders caps the order count, got %v", report["ordersPlaced"])
	}
	third := report["steps"].([]map[string]any)[2]
	if routerStringAt(third, "status", "") != "skipped" || routerStringAt(third, "errorCode", "") != "max_orders_reached" {
		t.Fatalf("the third leg is skipped, got %v", third)
	}
	if report["halted"] != false {
		t.Fatal("a 1% fill on leg b does not stop best_effort — that is the whole strategy")
	}
	if len(c.callLog()) != 0 {
		t.Fatalf("the capped leg never reached its venue, got %v", c.callLog())
	}
}

// The cap is a guardrail the CALLER sets, so the per-call value wins — there is no
// ceiling re-imposed behind their back. Both directions are asserted because the
// old implementation clamped one way only, and a guardrail that silently refuses to
// loosen is as surprising as one that silently refuses to tighten.
func TestOrderRouterPerCallCapOverridesTheClientLevelOneInBothDirections(t *testing.T) {
	client, err := NewOrderRouter(map[string]any{"apiKey": "k", "maxNotionalUsd": 100})
	if err != nil {
		t.Fatalf("NewOrderRouter: %v", err)
	}
	// 0.005 BTC at 100000 USDT is 500 USD
	plan := routerMustPlan(client.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.005, 100000), map[string]any{"slippageBps": 0.0}))
	markets := routerPermissiveStubMarkets()
	underClientCap := client.CheckExecutionPlanSafety(plan, markets, map[string]any{"usdRates": map[string]any{"USDT": 1.0}})
	if len(underClientCap) != 1 || routerStringAt(underClientCap[0], "code", "") != "notional_exceeds_cap" {
		t.Fatalf("500 USD trips the client cap of 100, got %v", routerCodes(underClientCap))
	}
	if routerNumberAt(underClientCap[0], "limit", 0) != 100 {
		t.Fatalf("the client cap is reported as given, got %v", underClientCap[0]["limit"])
	}
	// raised for this call
	if got := client.CheckExecutionPlanSafety(plan, markets, map[string]any{"usdRates": map[string]any{"USDT": 1.0}, "maxNotionalUsd": 1000.0}); len(got) != 0 {
		t.Fatalf("a per-call cap of 1000 lets it through, got %v", routerCodes(got))
	}
	// lowered for this call
	tightened := client.CheckExecutionPlanSafety(plan, markets, map[string]any{"usdRates": map[string]any{"USDT": 1.0}, "maxNotionalUsd": 10.0})
	if len(tightened) != 1 || routerNumberAt(tightened[0], "limit", 0) != 10 {
		t.Fatalf("a per-call cap of 10 binds, got %v", tightened)
	}
	// and the last check before an order goes out honours the same value
	step := routerContainer(routerListAt(plan, "steps")[0])
	if err := client.assertUnderCap(step, 0.005, 100000, map[string]any{"USDT": 1.0}, map[string]any{"maxNotionalUsd": 100.0}); err == nil {
		t.Fatal("500 USD against a 100 USD cap is refused at the last moment too")
	}
	if err := client.assertUnderCap(step, 0.005, 100000, map[string]any{"USDT": 1.0}, map[string]any{"maxNotionalUsd": 1000.0}); err != nil {
		t.Fatalf("and a per-call 1000 USD cap lets the same order out, got %v", err)
	}
	// with no cap anywhere it does not even ask for a rate
	uncapped := routerTestRouter(t)
	if err := uncapped.assertUnderCap(step, 0.005, 100000, map[string]any{}, map[string]any{}); err != nil {
		t.Fatalf("no cap means nothing to enforce, got %v", err)
	}
}

// best_effort must derive the hop count from the steps it is about to execute: a
// plan that travelled through JSON, was rebuilt from persisted steps, or is the
// tail of a halted route can be missing hopCount entirely.
func TestOrderRouterBestEffortDerivesTheHopCountFromTheSteps(t *testing.T) {
	router := routerTestRouter(t)
	complete := routerMustPlan(router.BuildExecutionPlan(routerTwoHopRoute(), nil))
	withoutHopCount := map[string]any{}
	for key, value := range complete {
		if key != "hopCount" {
			withoutHopCount[key] = value
		}
	}
	if _, present := withoutHopCount["hopCount"]; present {
		t.Fatal("the plan really has no hopCount")
	}
	if len(routerListAt(withoutHopCount, "steps")) != 2 {
		t.Fatal("and it really has two hops worth of steps")
	}
	venue := newOrderRouterStubVenue(0.1, false)
	_, err := router.Execute(withoutHopCount, routerStubVenues(map[string]*orderRouterStubVenue{"stub": venue}), map[string]any{"strategy": "best_effort", "usdRates": map[string]any{"USDT": 1.0}, "acknowledgeDispersion": true, "maxOrders": 5.0})
	if err == nil {
		t.Fatal("best_effort across a bridge is refused however the plan reached us")
	}
	if len(venue.callLog()) != 0 {
		t.Fatalf("not one order was placed, got %v", venue.callLog())
	}
}

// venueSupportsIoc must read the dictionary of booleans every real ccxt exchange
// declares. features.spot.createOrder.timeInForce is a dictionary, never a list:
// bit2c, bitbank, bithumb and coinone all say IOC: false, and reading it as a
// list answered "yes" for every one of them.
func TestOrderRouterVenueSupportsIocReadsADictionary(t *testing.T) {
	router := routerTestRouter(t)
	noIocFeatures := map[string]any{"spot": map[string]any{"createOrder": map[string]any{"timeInForce": map[string]any{"IOC": false, "FOK": false, "PO": false, "GTD": false, "GTC": true}}}}
	noIoc := newOrderRouterStubVenue(1, false)
	noIoc.features = noIocFeatures
	if router.venueSupportsIoc(noIoc) {
		t.Fatal("IOC: false means no")
	}
	withIoc := newOrderRouterStubVenue(1, false)
	withIoc.features = map[string]any{"spot": map[string]any{"createOrder": map[string]any{"timeInForce": map[string]any{"IOC": true, "FOK": true, "PO": true, "GTD": false, "GTC": true}}}}
	if !router.venueSupportsIoc(withIoc) {
		t.Fatal("IOC: true means yes")
	}
	// a dictionary that enumerates its values and omits IOC has said no
	silentAboutIoc := newOrderRouterStubVenue(1, false)
	silentAboutIoc.features = map[string]any{"spot": map[string]any{"createOrder": map[string]any{"timeInForce": map[string]any{"GTC": true}}}}
	if router.venueSupportsIoc(silentAboutIoc) {
		t.Fatal("a list of values without IOC means no")
	}
	// and a venue that says nothing at all is still assumed to do IOC
	silent := newOrderRouterStubVenue(1, false)
	silent.features = map[string]any{}
	if !router.venueSupportsIoc(silent) {
		t.Fatal("silence is still assumed to be yes")
	}
	// end to end: the documented market-order fallback is reachable again
	plan := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.2, 100), nil))
	refused, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": noIoc}), map[string]any{"strategy": "sequential", "usdRates": map[string]any{"USDT": 1.0}})
	if err != nil {
		t.Fatalf("execute: %v", err)
	}
	if routerStringAt(refused["steps"].([]map[string]any)[0], "errorCode", "") != "NotSupported" {
		t.Fatalf("the step refuses rather than sending an IOC, got %v", refused["steps"])
	}
	if len(noIoc.callLog()) != 0 {
		t.Fatalf("an IOC was never sent to a venue that cannot do one, got %v", noIoc.callLog())
	}
	allowed := newOrderRouterStubVenue(1, false)
	allowed.features = noIocFeatures
	// the same plan again on purpose: this test is about the market-order opt-in, not about
	// idempotency, so the re-execution guard is explicitly waived
	placed, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": allowed}), map[string]any{"strategy": "sequential", "usdRates": map[string]any{"USDT": 1.0}, "allowMarketOrders": true, "allowReexecution": true})
	if err != nil {
		t.Fatalf("execute: %v", err)
	}
	if routerStringAt(placed["steps"].([]map[string]any)[0], "status", "") != "filled" {
		t.Fatal("the opt-in reaches the market order")
	}
	if got := allowed.callLog(); len(got) != 1 || got[0] != "createOrder:market:buy:0.2" {
		t.Fatalf("a market order was placed, got %v", got)
	}
}

// A venue that cancels an order itself on the last poll — expiry, self-trade
// prevention, a post-only rejection of the remainder — has ENDED it, and the
// partial fill it carries is real.
// The poll loop advances its clock by pollIntervalMs, so 0 never reaches the timeout: it spins on
// FetchOrder forever with a real order resting on a real venue, and the timeout that exists to
// cancel that order never arrives. Refused BEFORE CreateOrder — refusing afterwards would leave the
// very order the loop could not clean up.
func TestOrderRouterLimitProtectedRefusesAZeroPollInterval(t *testing.T) {
	router := routerTestRouter(t)
	plan := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.0002, 100000), map[string]any{"slippageBps": 0.0}))
	for _, interval := range []float64{0.0, -1.0} {
		venue := newOrderRouterStubVenue(1, false)
		venue.createdStatus = "open"
		_, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": venue}), map[string]any{"strategy": "limit_protected", "usdRates": map[string]any{"USDT": 1.0}, "orderTimeoutMs": 4.0, "pollIntervalMs": interval})
		if err == nil {
			t.Fatalf("pollIntervalMs %v must be refused", interval)
		}
		if len(venue.callLog()) != 0 {
			t.Fatalf("nothing may reach the venue, got %v", venue.callLog())
		}
	}
	ok := newOrderRouterStubVenue(1, false)
	ok.createdStatus = "open"
	ok.fetchOrderResults = []Order{routerStubOrder("stub-order", "closed", 0.0002, 100000, 20)}
	report, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": ok}), map[string]any{"strategy": "limit_protected", "usdRates": map[string]any{"USDT": 1.0}, "orderTimeoutMs": 4.0, "pollIntervalMs": 1.0})
	if err != nil {
		t.Fatalf("an ordinary interval still works: %v", err)
	}
	if routerStringAt(report["steps"].([]map[string]any)[0], "status", "") != "filled" {
		t.Fatalf("an ordinary interval still fills, got %v", report["steps"])
	}
}

func TestOrderRouterLimitProtectedKeepsAVenueSideCancelFill(t *testing.T) {
	router := routerTestRouter(t)
	plan := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.0002, 100000), map[string]any{"slippageBps": 0.0}))
	venue := newOrderRouterStubVenue(1, false)
	venue.createdStatus = "open"
	venue.fetchOrderResults = []Order{
		routerStubOrder("stub-order", "open", 0, 0, 0),
		routerStubOrder("stub-order", "canceled", 0.0001, 100000, 10),
	}
	venue.cancelThrows = true
	report, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": venue}), map[string]any{"strategy": "limit_protected", "usdRates": map[string]any{"USDT": 1.0}, "orderTimeoutMs": 2.0, "pollIntervalMs": 1.0})
	if err != nil {
		t.Fatalf("execute: %v", err)
	}
	for _, call := range venue.callLog() {
		if call == "cancelOrder:stub-order" {
			t.Fatal("an order the venue already closed is not cancelled again")
		}
	}
	step := report["steps"].([]map[string]any)[0]
	if routerStringAt(step, "status", "") != "partial" {
		t.Fatalf("the fill is kept, got %v", step)
	}
	if !routerNumbersMatch(routerNumberAt(step, "filledAmount", 0), 0.0001) || !routerNumbersMatch(routerNumberAt(step, "outAmount", 0), 0.0001) {
		t.Fatalf("and it is the right size, got %v", step)
	}
	if routerStringAt(step, "orderId", "") != "stub-order" {
		t.Fatal("and the id is reported")
	}
	if len(report["openOrders"].([]map[string]any)) != 0 {
		t.Fatalf("nothing is open: the venue closed it, got %v", report["openOrders"])
	}
	// and the 0.0001 BTC that was actually bought reaches the unwind plan
	unwind := router.BuildUnwindPlan(report)
	if routerNumberAt(unwind, "residualCount", 0) != 1 {
		t.Fatalf("a real position must never be invisible to the unwind path, got %v", unwind["residualCount"])
	}
	if !routerNumbersMatch(routerNumberAt(routerListAt(unwind, "steps")[0], "amount", 0), 0.0001) {
		t.Fatal("the unwind sells exactly what was bought")
	}
}

// Every path between a successful CreateOrder and the final read leaves a real
// order on a real venue. The id must be captured the instant CreateOrder returns,
// and a failure after that must file an open order the caller can act on.
func TestOrderRouterOrderIdSurvivesAFailureAfterCreate(t *testing.T) {
	router := routerTestRouter(t)
	plan := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.0002, 100000), map[string]any{"slippageBps": 0.0}))
	venue := newOrderRouterStubVenue(1, false)
	venue.createdStatus = "open"
	venue.fetchOrderThrows = true
	report, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": venue}), map[string]any{"strategy": "limit_protected", "usdRates": map[string]any{"USDT": 1.0}, "orderTimeoutMs": 4.0, "pollIntervalMs": 1.0})
	if err != nil {
		t.Fatalf("execute: %v", err)
	}
	step := report["steps"].([]map[string]any)[0]
	// NOT "failed". A step whose id is known had CreateOrder RETURN, so an order exists; calling
	// that "failed" reads as "nothing happened" while openOrders, a few lines down, says the
	// opposite. One report must not carry both readings.
	if routerStringAt(step, "status", "") != "outcome_unknown" {
		t.Fatalf("a known id means an order exists, so the outcome is unknown rather than failed, got %v", step)
	}
	if routerStringAt(report, "haltReason", "") != "outcome_unknown" {
		t.Fatalf("the halt must name the ambiguity rather than claim an outright failure, got %v", report["haltReason"])
	}
	if routerStringAt(step, "orderId", "") != "stub-order" {
		t.Fatal("the id is captured the instant CreateOrder returns, not after the read")
	}
	openOrders := report["openOrders"].([]map[string]any)
	if len(openOrders) != 1 {
		t.Fatalf("a live order the caller cannot see is the worst outcome there is, got %v", openOrders)
	}
	if routerStringAt(openOrders[0], "orderId", "") != "stub-order" || routerStringAt(openOrders[0], "exchangeId", "") != "stub" || routerStringAt(openOrders[0], "reason", "") != "outcome_unknown" {
		t.Fatalf("and it names the order, the venue and why it may still be live, got %v", openOrders[0])
	}
	// the same holds for an immediate order, which has no poll loop at all
	other := newOrderRouterStubVenue(1, false)
	other.createdStatus = "open"
	okReport, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": other}), map[string]any{"strategy": "sequential", "usdRates": map[string]any{"USDT": 1.0}, "allowReexecution": true})
	if err != nil {
		t.Fatalf("execute: %v", err)
	}
	if routerStringAt(okReport["steps"].([]map[string]any)[0], "orderId", "") != "stub-order" {
		t.Fatal("an immediate order reports its id too")
	}
	// and an "immediate" order the venue reports as STILL OPEN is a resting
	// order — which is what a venue that silently drops timeInForce leaves you.
	// It is cancelled and re-read, so nothing is left resting to report.
	if !routerCallLogHas(other.callLog(), "cancelOrder:stub-order") {
		t.Fatal("a resting order is cancelled, not merely noted")
	}
	if stillOpen := okReport["openOrders"].([]map[string]any); len(stillOpen) != 0 {
		t.Fatalf("the cancel and the re-read settled it, got %v", stillOpen)
	}
}

func routerCallLogHas(log []string, call string) bool {
	for i := 0; i < len(log); i++ {
		if log[i] == call {
			return true
		}
	}
	return false
}

func TestOrderRouterARestingOrderIsCancelled(t *testing.T) {
	// A venue that silently drops timeInForce turns an immediate-or-cancel order
	// into a plain resting limit order. Recording it and continuing means the next
	// hop is sized on a fill that is still growing behind it, and the leftover
	// order stays live on a real venue after the route has returned and nobody is
	// watching it.
	router := routerTestRouter(t)
	strategies := []string{"sequential", "parallel_within_hop", "best_effort"}
	for _, strategy := range strategies {
		options := map[string]any{"strategy": strategy, "usdRates": map[string]any{"USDT": 1.0}}
		if strategy == "best_effort" {
			options["acknowledgeDispersion"] = true
			options["maxOrders"] = 4.0
		}
		// 1. the cancel works: the order is gone, the re-read is what gets reported
		venue := newOrderRouterStubVenue(1, false)
		venue.createdStatus = "open"
		venue.fetchOrderResults = []Order{routerStubOrder("stub-order", "canceled", 0.0001, 100000, 10)}
		plan := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.0002, 100000), map[string]any{"slippageBps": 0.0}))
		report, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": venue}), options)
		if err != nil {
			t.Fatalf("%s: execute: %v", strategy, err)
		}
		if !routerCallLogHas(venue.callLog(), "cancelOrder:stub-order") {
			t.Fatalf("%s: the resting order is cancelled", strategy)
		}
		if open := report["openOrders"].([]map[string]any); len(open) != 0 {
			t.Fatalf("%s: nothing is left resting, got %v", strategy, open)
		}
		step := report["steps"].([]map[string]any)[0]
		// the re-read is authoritative — the cancel and a fill crossed
		if !routerNumbersMatch(routerNumberAt(step, "filledAmount", 0), 0.0001) {
			t.Fatalf("%s: the fill observed AFTER the cancel is the one reported", strategy)
		}
		if routerStringAt(step, "status", "") != "partial" {
			t.Fatalf("%s: a real partial fill, not an unknown, got %v", strategy, routerStringAt(step, "status", ""))
		}
		// 2. the cancel fails: the order can still fill in full after this returns,
		//    so nothing downstream may be sized on what was observed
		stubborn := newOrderRouterStubVenue(1, false)
		stubborn.createdStatus = "open"
		stubborn.cancelThrows = true
		plan2 := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.0002, 100000), map[string]any{"slippageBps": 0.0}))
		failed, err := router.Execute(plan2, routerStubVenues(map[string]*orderRouterStubVenue{"stub": stubborn}), options)
		if err != nil {
			t.Fatalf("%s: execute: %v", strategy, err)
		}
		failedStep := failed["steps"].([]map[string]any)[0]
		if routerStringAt(failedStep, "status", "") != "outcome_unknown" {
			t.Fatalf("%s: an uncancellable resting order is never a settled step, got %v", strategy, routerStringAt(failedStep, "status", ""))
		}
		open := failed["openOrders"].([]map[string]any)
		if len(open) != 1 || routerStringAt(open[0], "orderId", "") != "stub-order" || routerStringAt(open[0], "reason", "") != "cancel_failed" {
			t.Fatalf("%s: the operator is told what is still live, got %v", strategy, open)
		}
		// 3. the cancel is accepted and the venue still calls it open: same rule
		ghost := newOrderRouterStubVenue(1, false)
		ghost.createdStatus = "open"
		ghost.fetchOrderResults = []Order{routerStubOrder("stub-order", "open", 0, 0, 0)}
		plan3 := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.0002, 100000), map[string]any{"slippageBps": 0.0}))
		ghosted, err := router.Execute(plan3, routerStubVenues(map[string]*orderRouterStubVenue{"stub": ghost}), options)
		if err != nil {
			t.Fatalf("%s: execute: %v", strategy, err)
		}
		ghostStep := ghosted["steps"].([]map[string]any)[0]
		if routerStringAt(ghostStep, "status", "") != "outcome_unknown" {
			t.Fatalf("%s: a cancel the venue ignored leaves the outcome unknown", strategy)
		}
		ghostOpen := ghosted["openOrders"].([]map[string]any)
		if len(ghostOpen) != 1 || routerStringAt(ghostOpen[0], "reason", "") != "still_open" {
			t.Fatalf("%s: and it is reported as still open, got %v", strategy, ghostOpen)
		}
	}
}

func TestOrderRouterUnknownStrategyIsRefusedEvenInDryRun(t *testing.T) {
	router := routerTestRouter(t)
	plan := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.2, 100), nil))
	if _, err := router.Execute(plan, map[string]IExchange{}, map[string]any{"strategy": "yolo"}); routerErrorCode(err) != "BadRequest" {
		t.Fatalf("an unknown strategy is refused, got %v", err)
	}
}

func TestOrderRouterAtomicIshDemandsTheWholeRoutePrefunded(t *testing.T) {
	router := routerTestRouter(t)
	plan := routerMustPlan(router.BuildExecutionPlan(routerTwoHopRoute(), nil))
	// hop 0 needs 20 USDT and hop 1 needs 0.2 BTC, both already sitting there
	funded := newOrderRouterStubVenue(1, false)
	rich, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": funded}), map[string]any{"strategy": "atomic_ish", "usdRates": map[string]any{"USDT": 1.0}})
	if err != nil {
		t.Fatalf("a pre-funded route runs end to end: %v", err)
	}
	if routerNumberAt(rich, "ordersPlaced", 0) != 2 {
		t.Fatalf("both hops ran, got %v", rich["ordersPlaced"])
	}
	broke := newOrderRouterStubVenue(1, false)
	broke.balanceFn = func() (Balances, error) {
		usdt := 1.0
		btc := 0.0
		return Balances{Free: map[string]*float64{"USDT": &usdt, "BTC": &btc}}, nil
	}
	_, err = router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": broke}), map[string]any{"strategy": "atomic_ish", "usdRates": map[string]any{"USDT": 1.0}, "allowReexecution": true})
	if routerErrorCode(err) != "InsufficientFunds" {
		t.Fatalf("an underfunded route is refused, got %v", err)
	}
}

//  ---------------------------------------------------------------------------
//  FetchRoute request shaping and FetchRouteWithBalances, with the transport
//  stubbed out — no network
//  ---------------------------------------------------------------------------

// routerRecording is what the stubbed transport saw on its last call: a route
// carrying holdings must reach the service as a POST body and never as a url.
type routerRecording struct {
	url    string
	method string
	body   map[string]any
}

func routerRecordingRouterFull(t *testing.T, config map[string]any, body map[string]any) (*OrderRouter, *routerRecording) {
	t.Helper()
	router, err := NewOrderRouter(config)
	if err != nil {
		t.Fatalf("NewOrderRouter: %v", err)
	}
	seen := &routerRecording{}
	router.Transport = func(url string, method string, requestBody map[string]any) (map[string]any, error) {
		seen.url = url
		seen.method = method
		seen.body = requestBody
		return body, nil
	}
	return router, seen
}

func routerRecordingRouter(t *testing.T, config map[string]any, body map[string]any) (*OrderRouter, *string) {
	t.Helper()
	router, seen := routerRecordingRouterFull(t, config, body)
	return router, &seen.url
}

func TestOrderRouterFetchRouteRefusesNeitherOrBothAmounts(t *testing.T) {
	router, lastUrl := routerRecordingRouter(t, map[string]any{"apiKey": "k"}, map[string]any{})
	if _, err := router.FetchRoute("USDT", "BTC", map[string]any{}); routerErrorCode(err) != "BadRequest" {
		t.Fatalf("neither amount is refused, got %v", err)
	}
	if _, err := router.FetchRoute("USDT", "BTC", map[string]any{"amountIn": 1.0, "amountOut": 1.0}); routerErrorCode(err) != "BadRequest" {
		t.Fatalf("both amounts are refused, got %v", err)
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
	// The service scrubs balances from its own logs, but the URL leaves the
	// process: a reverse proxy, an ALB and a CDN all log the full request line,
	// as do browser history and client-side tracing. This is the assertion that
	// keeps the wallet out of them.
	router, seen := routerRecordingRouterFull(t, map[string]any{"apiKey": "k", "baseUrl": "https://example.test/api"}, map[string]any{"hops": []any{}, "balancesApplied": "binance.BTC:1,binance.USDT:1000"})
	if _, err := router.FetchRoute("usdt", "btc", map[string]any{"amountIn": 10.0, "balances": "binance.USDT:1000,binance.BTC:1", "certified": true, "maxVenues": 2.0}); err != nil {
		t.Fatalf("fetchRoute: %v", err)
	}
	if seen.method != "POST" {
		t.Fatalf("a route carrying holdings is POSTed, got %v", seen.method)
	}
	if seen.url != "https://example.test/api/route" {
		t.Fatalf("no query string at all, got %v", seen.url)
	}
	if strings.Contains(seen.url, "balances") || strings.Contains(seen.url, "1000") {
		t.Fatalf("the holdings are not in the url, got %v", seen.url)
	}
	if seen.body["from"] != "USDT" || seen.body["to"] != "BTC" {
		t.Fatalf("the body carries from and to, got %v", seen.body)
	}
	if seen.body["balances"] != "binance.USDT:1000,binance.BTC:1" {
		t.Fatalf("the body carries the holdings, got %v", seen.body["balances"])
	}
	// numbers and booleans travel as themselves: the body is JSON, and the
	// service's own schema types amountIn as a number
	if seen.body["amountIn"] != 10.0 {
		t.Fatalf("amountIn stays a number, got %#v", seen.body["amountIn"])
	}
	if seen.body["certified"] != true {
		t.Fatalf("certified stays a bool, got %#v", seen.body["certified"])
	}
	if seen.body["maxVenues"] != 2.0 {
		t.Fatalf("maxVenues stays a number, got %#v", seen.body["maxVenues"])
	}
}

func TestOrderRouterFetchRouteEmptyBalancesStillPosted(t *testing.T) {
	// "" is what a caller gets from a venue with nothing in it. It is not "no
	// balances parameter" — the router reads it, and a check that treated it as
	// absent would put the NEXT non-empty value on the same code path back into
	// the url.
	// balanceEntryCount 0 is how a CURRENT server answers "you hold nothing": the echo itself
	// is empty, and only the presence of this field says the server understood.
	router, seen := routerRecordingRouterFull(t, map[string]any{"apiKey": "k", "baseUrl": "https://example.test/api"}, map[string]any{"hops": []any{}, "balanceEntryCount": 0.0})
	if _, err := router.FetchRoute("usdt", "btc", map[string]any{"amountIn": 10.0, "balances": ""}); err != nil {
		t.Fatalf("fetchRoute: %v", err)
	}
	if seen.method != "POST" {
		t.Fatalf("an empty holdings string is still holdings, got %v", seen.method)
	}
	if seen.body["balances"] != "" {
		t.Fatalf("and it reaches the body, got %#v", seen.body["balances"])
	}
}

func TestOrderRouterReadOnlyEndpointsHitTheirOwnPaths(t *testing.T) {
	config := map[string]any{"apiKey": "k", "baseUrl": "https://example.test/api"}
	router, seen := routerRecordingRouterFull(t, config, map[string]any{"status": "ok", "symbols": []any{"BTC/USDT"}, "exchanges": []any{map[string]any{"exchangeId": "binance"}}})
	if _, err := router.FetchHealth(); err != nil || seen.url != "https://example.test/api/health" {
		t.Fatalf("FetchHealth: %v %v", err, seen.url)
	}
	if _, err := router.FetchReadiness(); err != nil || seen.url != "https://example.test/api/ready" {
		t.Fatalf("FetchReadiness: %v %v", err, seen.url)
	}
	if _, err := router.FetchVersion(); err != nil || seen.url != "https://example.test/api/version" {
		t.Fatalf("FetchVersion: %v %v", err, seen.url)
	}
	symbols, err := router.FetchSymbols()
	if err != nil || len(symbols) != 1 || symbols[0] != "BTC/USDT" || seen.url != "https://example.test/api/symbols" {
		t.Fatalf("FetchSymbols: %v %v %v", err, symbols, seen.url)
	}
	venues, err := router.FetchExchangesStatus()
	if err != nil || len(venues) != 1 || seen.url != "https://example.test/api/exchanges/status" {
		t.Fatalf("FetchExchangesStatus: %v %v %v", err, venues, seen.url)
	}
	// BTC/USDT unencoded reads as two segments and reaches a route that does not exist
	if _, err := router.FetchCachedOrderBook("binance", "BTC/USDT"); err != nil || seen.url != "https://example.test/api/orderbook/binance/BTC%2FUSDT" {
		t.Fatalf("FetchCachedOrderBook: %v %v", err, seen.url)
	}
	if _, err := router.FetchCachedOrderBook("binance", ""); routerErrorCode(err) != "ArgumentsRequired" {
		t.Fatalf("an empty symbol is refused, got %v", err)
	}
}

func TestOrderRouterFetchRouteWithBalancesSkipsZerosAndSortsLargestFirst(t *testing.T) {
	router, lastUrl := routerRecordingRouter(t, map[string]any{"apiKey": "k"}, map[string]any{"hops": []any{}, "balancesApplied": "stub.BTC:1,stub.USDT:1000"})
	venues := routerStubVenues(map[string]*orderRouterStubVenue{"stub": newOrderRouterStubVenue(1, false)})
	route, err := router.FetchRouteWithBalances("USDT", "BTC", venues, map[string]any{"amountIn": 10.0})
	if err != nil {
		t.Fatalf("fetchRouteWithBalances: %v", err)
	}
	if route["balancesUsed"] != "stub.USDT:1000,stub.BTC:1" {
		t.Fatalf("largest first, and the ZERO holding is gone, got %v", route["balancesUsed"])
	}
	if len(route["balancesDropped"].([]map[string]any)) != 0 {
		t.Fatalf("nothing was dropped, got %v", route["balancesDropped"])
	}
	// the holdings reach the service in the BODY — never in the url. See the
	// dedicated test above for why that distinction is the whole point.
	if strings.Contains(*lastUrl, "balances") {
		t.Fatalf("the balances never reach the url, got %v", *lastUrl)
	}
}

func TestOrderRouterFetchRouteWithBalancesRefusesARouteTheRouterIgnored(t *testing.T) {
	silent, _ := routerRecordingRouter(t, map[string]any{"apiKey": "k"}, map[string]any{"hops": []any{}})
	venues := routerStubVenues(map[string]*orderRouterStubVenue{"stub": newOrderRouterStubVenue(1, false)})
	if _, err := silent.FetchRouteWithBalances("USDT", "BTC", venues, map[string]any{"amountIn": 10.0}); routerErrorCode(err) != "ExchangeError" {
		t.Fatalf("a router that never echoed balancesApplied is refused, got %v", err)
	}
	// and the caller can opt out with their eyes open
	opted, _ := routerRecordingRouter(t, map[string]any{"apiKey": "k"}, map[string]any{"hops": []any{}})
	route, err := opted.FetchRouteWithBalances("USDT", "BTC", venues, map[string]any{"amountIn": 10.0, "requireBalancesApplied": false})
	if err != nil {
		t.Fatalf("the opt-out works: %v", err)
	}
	if route["balancesUsed"] != "stub.USDT:1000,stub.BTC:1" {
		t.Fatalf("the balances were still built, got %v", route["balancesUsed"])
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
	route, err := router.FetchRouteWithBalances("USDT", "BTC", routerStubVenues(map[string]*orderRouterStubVenue{"stub": many}), map[string]any{"amountIn": 10.0})
	if err != nil {
		t.Fatalf("fetchRouteWithBalances: %v", err)
	}
	dropped := route["balancesDropped"].([]map[string]any)
	if len(dropped) != 6 {
		t.Fatalf("70 holdings trim to 64, got %d dropped", len(dropped))
	}
	if parts := strings.Split(route["balancesUsed"].(string), ","); len(parts) != OrderRouterMaxBalanceEntries {
		t.Fatalf("64 entries survive, got %d", len(parts))
	}
	for i := 0; i < len(dropped); i++ {
		if routerStringAt(dropped[i], "reason", "") != "entry_cap" {
			t.Fatalf("dropped for the entry cap, got %v", dropped[i])
		}
		if routerNumberAt(dropped[i], "amount", 0) > 6 {
			t.Fatalf("the six smallest holdings are the ones that went, got %v", dropped[i])
		}
	}
}

func TestOrderRouterFormatNumberNeverEmitsExponentNotation(t *testing.T) {
	router := routerTestRouter(t)
	cases := []struct {
		value    float64
		expected string
	}{
		{0.0000001, "0.0000001"},
		{0, "0"},
		{1000000, "1000000"},
		{0.5, "0.5"},
		{1e-15, "0"},
	}
	for _, testCase := range cases {
		got, err := router.FormatNumber(testCase.value)
		if err != nil {
			t.Fatalf("formatNumber(%v): %v", testCase.value, err)
		}
		if got != testCase.expected {
			t.Fatalf("formatNumber(%v) = %v, want %v", testCase.value, got, testCase.expected)
		}
	}
	if _, err := router.FormatNumber(1e21); routerErrorCode(err) != "BadRequest" {
		t.Fatalf("refused rather than rendered as 1e+21 in one language and not the others, got %v", err)
	}
}

// TestOrderRouterRealVenuesCarryThePrecisionSurface is the one test that pins
// the Go-specific hazard. AmountToPrecision and PriceToPrecision are NOT declared
// on IExchange — they are promoted from the embedded Exchange — so the router
// reaches them through a type assertion. If a future regeneration broke that
// promotion, every live step would fail with NotSupported and only this test
// would say why. It constructs real exchanges and touches no network.
func TestOrderRouterRealVenuesCarryThePrecisionSurface(t *testing.T) {
	router := routerTestRouter(t)
	for _, exchangeId := range []string{"binance", "kraken", "okx", "mexc"} {
		venue := CreateExchange(exchangeId, map[string]any{})
		if venue == nil {
			t.Fatalf("%s: CreateExchange returned nil", exchangeId)
		}
		if _, ok := venue.(orderRouterPrecision); !ok {
			t.Fatalf("%s: does not satisfy orderRouterPrecision, so Execute could never snap an order", exchangeId)
		}
		// and the IOC probe reads a real features block rather than an empty one
		if !router.venueSupportsIoc(venue) {
			t.Fatalf("%s: reads as unable to do IOC, which would push Execute toward a market order", exchangeId)
		}
	}
}

// TestOrderRouterNeverWithdraws is a source-level guard, not a behavioural one:
// the class must never reach a funds-transfer endpoint, and the cheapest way to
// keep that true forever is to fail the build the moment the token appears.
func TestOrderRouterNeverWithdraws(t *testing.T) {
	source, err := os.ReadFile("exchange_order_router.go")
	if err != nil {
		t.Fatalf("the router source is unreadable: %v", err)
	}
	if strings.Contains(strings.ToLower(string(source)), "withdraw") {
		t.Fatal("OrderRouter must never call a funds-transfer endpoint, and the token must not appear at all")
	}
}

// routerMustPlan unwraps BuildExecutionPlan's (plan, error) pair for the tests that expect the
// route to be coherent. The tests that expect a refusal read the error directly instead.
// Go only allows f(g()) when g supplies every argument, so this cannot take *testing.T and must
// panic instead of calling t.Fatalf; the panic still fails the test, with the offending call in
// the stack.
func routerMustPlan(plan map[string]any, err error) map[string]any {
	if err != nil {
		panic("BuildExecutionPlan: " + err.Error())
	}
	return plan
}

// ---------------------------------------------------------------------------
// the plan is checked against the client's OWN record of the question
// ---------------------------------------------------------------------------

func TestOrderRouterRefusesRouteThatDoesNotProduceTheRequestedAsset(t *testing.T) {
	// BuildExecutionPlan used to copy from, to, pair and side straight out of the server's JSON,
	// and the safety checks only tested internal consistency against whatever market that named.
	// So a compromised — or simply buggy — router response could steer real orders into any real
	// market and every check would pass it, under the 25 USD cap.
	router := routerTestRouter(t)
	route := routerOneLegRoute("buy", "BTC", "USDT", 0.1, 100)
	route["clientRequestedFrom"] = "USDT"
	route["clientRequestedTo"] = "ETH" // the caller wanted ETH; the route delivers BTC
	_, err := router.BuildExecutionPlan(route, nil)
	if err == nil || !strings.Contains(err.Error(), "produces BTC, not the requested ETH") {
		t.Fatalf("expected a produces-mismatch refusal, got %v", err)
	}
}

func TestOrderRouterRefusesRouteThatSpendsAnAssetTheCallerNeverOffered(t *testing.T) {
	router := routerTestRouter(t)
	route := routerOneLegRoute("buy", "BTC", "USDT", 0.1, 100)
	route["clientRequestedFrom"] = "EUR"
	route["clientRequestedTo"] = "BTC"
	_, err := router.BuildExecutionPlan(route, nil)
	if err == nil || !strings.Contains(err.Error(), "spends USDT, not the requested EUR") {
		t.Fatalf("expected a spends-mismatch refusal, got %v", err)
	}
}

func TestOrderRouterRefusesBridgedRouteWhoseHopsDoNotConnect(t *testing.T) {
	// Internal coherence, checked with or without a client stamp: hop 2 must spend exactly what
	// hop 1 produced, or the plan strands the proceeds of one order and funds the next from a
	// wallet nobody checked.
	router := routerTestRouter(t)
	route := routerTwoHopRoute()
	second := routerListAt(route, "hops")[1].(map[string]any)
	second["base"] = "DOGE"
	second["quote"] = "EUR"
	_, err := router.BuildExecutionPlan(route, nil)
	if err == nil || !strings.Contains(err.Error(), "spends DOGE but the previous hop produced BTC") {
		t.Fatalf("expected a chain-break refusal, got %v", err)
	}
}

func TestOrderRouterWellFormedRouteStillPlans(t *testing.T) {
	router := routerTestRouter(t)
	route := routerOneLegRoute("buy", "BTC", "USDT", 0.1, 100)
	route["clientRequestedFrom"] = "USDT"
	route["clientRequestedTo"] = "BTC"
	plan := routerMustPlan(router.BuildExecutionPlan(route, nil))
	if steps := routerListAt(plan, "steps"); len(steps) != 1 {
		t.Fatalf("expected 1 step, got %d", len(steps))
	}
}

func TestOrderRouterFixtureReconcileSequence(t *testing.T) {
	// ReconcileExecutionStep is pure and cannot remember across calls, so a hop's cumulative
	// shortfall lives on the steps themselves — written by applyResize. That interaction is only
	// visible across a SEQUENCE of calls, which reconcileCases (one call each) cannot express,
	// and it is exactly where the six ports could silently disagree.
	router := routerTestRouter(t)
	fixture := routerFixture(t)
	for _, testCase := range routerFixtureCases(t, fixture, "reconcileSequenceCases") {
		id := routerStringAt(testCase, "id", "")
		raw := routerListAt(testCase, "steps")
		steps := make([]map[string]any, 0, len(raw))
		for i := 0; i < len(raw); i++ {
			copied := map[string]any{}
			for key, value := range routerContainer(raw[i]) {
				copied[key] = value
			}
			steps = append(steps, copied)
		}
		calls := routerListAt(testCase, "calls")
		expectedScales := routerListAt(testCase, "expectedScales")
		for c := 0; c < len(calls); c++ {
			// the plan is rebuilt from the working steps on every call, exactly as Execute does
			// — PHP copies arrays on assignment, so a plan built once outside this loop would
			// mean six ports running six different tests
			plan := map[string]any{"steps": steps, "reconcileToleranceRatio": routerNumberAt(testCase, "reconcileToleranceRatio", 0)}
			reconciliation, err := router.ReconcileExecutionStep(plan, int(routerNumberAt(calls[c], "stepIndex", 0)), routerNumberAt(calls[c], "realisedOut", 0))
			if err != nil {
				t.Fatalf("reconcileSequenceCase %s call %d: %v", id, c, err)
			}
			if !routerNumbersMatch(routerNumberAt(reconciliation, "scale", 0), routerToNumber(expectedScales[c], math.NaN())) {
				t.Fatalf("reconcileSequenceCase %s call %d: scale %v", id, c, reconciliation["scale"])
			}
			router.applyResize(steps, reconciliation)
		}
		expectedAmounts := routerListAt(testCase, "expectedAmounts")
		for s := 0; s < len(steps); s++ {
			if !routerNumbersMatch(routerNumberAt(steps[s], "amount", 0), routerToNumber(expectedAmounts[s], math.NaN())) {
				t.Fatalf("reconcileSequenceCase %s step %d: amount %v", id, s, steps[s]["amount"])
			}
		}
	}
}

// ---------------------------------------------------------------------------
// idempotency (audit finding 35): Execute used to build fresh state on every
// call and consult nothing, so running the same plan twice placed every order
// twice — including the ones that had already filled.
// ---------------------------------------------------------------------------

func TestOrderRouterLiveRequiresAnIdentity(t *testing.T) {
	router := routerTestRouter(t)
	route := routerOneLegRoute("buy", "BTC", "USDT", 0.2, 100)
	route["requestId"] = ""
	plan := routerMustPlan(router.BuildExecutionPlan(route, nil))
	rates := map[string]any{"USDT": 1.0}
	live := map[string]any{"strategy": "sequential", "usdRates": rates}
	venue := newOrderRouterStubVenue(1, false)
	_, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": venue}), live)
	if err == nil || !strings.Contains(err.Error(), "carries no requestId") {
		t.Fatalf("a live plan with no identity must be refused, got %v", err)
	}
	if len(venue.callLog()) != 0 {
		t.Fatalf("refused before a single call reached the venue, got %v", venue.callLog())
	}
	// a rehearsal needs no identity: it places nothing
	dry, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": venue}), map[string]any{"strategy": "sequential", "dryRun": true, "usdRates": rates})
	if err != nil || dry["dryRun"] != true {
		t.Fatalf("a dry run needs no identity, got %v %v", dry["dryRun"], err)
	}
	// ...and a HAND-ASSEMBLED plan is a supported input: Execute takes any map of the plan
	// shape, and such a plan never went through a routing request, so requestId is the one
	// identity it cannot have. options idempotencyKey is how it supplies one.
	supplied := newOrderRouterStubVenue(1, false)
	keyed, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": supplied}), map[string]any{"strategy": "sequential", "usdRates": rates, "idempotencyKey": "hand-built-1"})
	if err != nil {
		t.Fatalf("a supplied idempotencyKey is an identity: %v", err)
	}
	if routerStringAt(keyed, "planId", "") != "hand-built-1" {
		t.Fatalf("the supplied key is the identity, got %v", keyed["planId"])
	}
	if routerStringAt(keyed["steps"].([]map[string]any)[0], "status", "") != "filled" {
		t.Fatal("and the plan executes")
	}
	if _, present := supplied.paramsSeen[0]["clientOrderId"]; present {
		t.Fatalf("no client order id is injected, got %v", supplied.paramsSeen[0])
	}
	// and the guard keys off it, exactly as it does off a requestId
	again := newOrderRouterStubVenue(1, false)
	_, err = router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": again}), map[string]any{"strategy": "sequential", "usdRates": rates, "idempotencyKey": "hand-built-1"})
	if err == nil || !strings.Contains(err.Error(), "already executed") {
		t.Fatalf("the same key must be refused a second time, got %v", err)
	}
	// an explicit key OVERRIDES a plan's requestId: passing one is a deliberate statement
	// about what this execution is, and the caller is closer to that than the plan is
	routed := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.2, 100), nil))
	overridden := newOrderRouterStubVenue(1, false)
	report, err := router.Execute(routed, routerStubVenues(map[string]*orderRouterStubVenue{"stub": overridden}), map[string]any{"strategy": "sequential", "usdRates": rates, "idempotencyKey": "override-1"})
	if err != nil {
		t.Fatalf("an explicit key overrides: %v", err)
	}
	if routerStringAt(report, "planId", "") != "override-1" {
		t.Fatalf("the option overrides the requestId, got %v", report["planId"])
	}
	if _, present := overridden.paramsSeen[0]["clientOrderId"]; present {
		t.Fatalf("and no client order id is injected, got %v", overridden.paramsSeen[0])
	}
}

func TestOrderRouterClientOrderIdIsNeverInjected(t *testing.T) {
	router := routerTestRouter(t)
	route := routerTwoHopRoute()
	route["requestId"] = "fixed-req"
	plan := routerMustPlan(router.BuildExecutionPlan(route, nil))
	// by default nothing is injected: each exchange's CreateOrder sends whatever identifier
	// it generates on its own
	bare := newOrderRouterStubVenue(1, false)
	report, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": bare}), map[string]any{"strategy": "sequential", "usdRates": map[string]any{"USDT": 1.0}})
	if err != nil {
		t.Fatalf("execute: %v", err)
	}
	if routerStringAt(report, "planId", "") != "fixed-req" {
		t.Fatalf("the report names the plan identity, got %v", report["planId"])
	}
	if len(bare.paramsSeen) != 2 {
		t.Fatalf("expected two orders, got %d", len(bare.paramsSeen))
	}
	for i := 0; i < 2; i++ {
		if _, present := bare.paramsSeen[i]["clientOrderId"]; present {
			t.Fatalf("no client order id is forced onto the order, got %v", bare.paramsSeen[i])
		}
	}
	results := report["steps"].([]map[string]any)
	if routerStringAt(results[0], "clientOrderId", "") != "" {
		t.Fatal("the report carries what the venue reported, which is nothing")
	}
	// a caller-supplied clientOrderId is forwarded as-is, alongside the caller's other params
	second := routerTestRouter(t)
	venue := newOrderRouterStubVenue(1, false)
	supplied, err := second.Execute(routerMustPlan(second.BuildExecutionPlan(route, nil)), routerStubVenues(map[string]*orderRouterStubVenue{"stub": venue}), map[string]any{
		"strategy":    "sequential",
		"usdRates":    map[string]any{"USDT": 1.0},
		"orderParams": map[string]any{"clientOrderId": "caller-supplied", "reduceOnly": true},
	})
	if err != nil {
		t.Fatalf("execute with orderParams: %v", err)
	}
	if routerStringAt(venue.paramsSeen[0], "clientOrderId", "") != "caller-supplied" ||
		routerStringAt(venue.paramsSeen[1], "clientOrderId", "") != "caller-supplied" {
		t.Fatalf("the caller's id travels untouched on every step, got %v", venue.paramsSeen)
	}
	if venue.paramsSeen[0]["reduceOnly"] != true {
		t.Fatal("the caller's other params still travel")
	}
	if routerStringAt(supplied["steps"].([]map[string]any)[0], "clientOrderId", "") != "caller-supplied" {
		t.Fatal("and the report says what the venue recorded")
	}
}

func TestOrderRouterReexecutionIsRefused(t *testing.T) {
	router := routerTestRouter(t)
	plan := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.2, 100), nil))
	options := map[string]any{"strategy": "sequential", "usdRates": map[string]any{"USDT": 1.0}}
	first := newOrderRouterStubVenue(1, false)
	report, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": first}), options)
	if err != nil {
		t.Fatalf("the first run places the order: %v", err)
	}
	if routerStringAt(report["steps"].([]map[string]any)[0], "status", "") != "filled" {
		t.Fatal("the first run fills")
	}
	again := newOrderRouterStubVenue(1, false)
	_, err = router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": again}), options)
	if err == nil || !strings.Contains(err.Error(), "already executed") {
		t.Fatalf("the second run must be refused, got %v", err)
	}
	if len(again.callLog()) != 0 {
		t.Fatalf("not one order was re-placed, got %v", again.callLog())
	}
	// a plan rebuilt from the same route is the same plan: the identity travels with it
	rebuiltRoute := routerOneLegRoute("buy", "BTC", "USDT", 0.2, 100)
	rebuiltRoute["requestId"] = routerStringAt(plan, "requestId", "")
	rebuilt := routerMustPlan(router.BuildExecutionPlan(rebuiltRoute, nil))
	third := newOrderRouterStubVenue(1, false)
	_, err = router.Execute(rebuilt, routerStubVenues(map[string]*orderRouterStubVenue{"stub": third}), options)
	if err == nil || !strings.Contains(err.Error(), "already executed") {
		t.Fatalf("a rebuilt plan with the same identity is refused too, got %v", err)
	}
	// ...and the legitimate retry path is explicit
	allowed := newOrderRouterStubVenue(1, false)
	retry, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": allowed}), map[string]any{"strategy": "sequential", "usdRates": map[string]any{"USDT": 1.0}, "allowReexecution": true})
	if err != nil {
		t.Fatalf("an explicit opt-in runs it again: %v", err)
	}
	if routerStringAt(retry["steps"].([]map[string]any)[0], "status", "") != "filled" || len(allowed.callLog()) == 0 {
		t.Fatal("and really does place the order")
	}
}

func TestOrderRouterDryRunDoesNotConsumeAPlan(t *testing.T) {
	router := routerTestRouter(t)
	rates := map[string]any{"USDT": 1.0}
	plan := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.2, 100), nil))
	if _, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": newOrderRouterStubVenue(1, false)}), map[string]any{"strategy": "sequential", "dryRun": true, "usdRates": rates}); err != nil {
		t.Fatalf("rehearsal: %v", err)
	}
	report, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": newOrderRouterStubVenue(1, false)}), map[string]any{"strategy": "sequential", "usdRates": rates})
	if err != nil {
		t.Fatalf("the rehearsal did not burn the plan: %v", err)
	}
	if routerStringAt(report["steps"].([]map[string]any)[0], "status", "") != "filled" {
		t.Fatal("the live run after a rehearsal fills")
	}
	// a run that FAILED still placed orders — or may have — so the retry is refused just the
	// same. The ledger records the attempt, not the outcome.
	failedPlan := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.2, 100), nil))
	broken := newOrderRouterStubVenue(1, true)
	failedReport, err := router.Execute(failedPlan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": broken}), map[string]any{"strategy": "sequential", "usdRates": rates})
	if err != nil {
		t.Fatalf("a contained failure is reported, not returned: %v", err)
	}
	if failedReport["halted"] != true {
		t.Fatal("the run halted")
	}
	retry := newOrderRouterStubVenue(1, false)
	_, err = router.Execute(failedPlan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": retry}), map[string]any{"strategy": "sequential", "usdRates": rates})
	if err == nil || !strings.Contains(err.Error(), "already executed") {
		t.Fatalf("a failed run still consumed the plan, got %v", err)
	}
	if len(retry.callLog()) != 0 {
		t.Fatalf("and the retry placed nothing, got %v", retry.callLog())
	}
}

func TestOrderRouterLedgerIsBounded(t *testing.T) {
	bounded := routerTestRouter(t)
	capacity := OrderRouterMaxExecutedPlanIds
	for i := 0; i < capacity; i++ {
		bounded.RecordExecutedPlan("plan-" + strconv.Itoa(i))
	}
	if len(bounded.ExecutedPlanIds) != capacity {
		t.Fatalf("the ledger fills to exactly the cap, got %v", len(bounded.ExecutedPlanIds))
	}
	if !bounded.HasExecutedPlan("plan-0") {
		t.Fatal("nothing is evicted before it is full")
	}
	// the cap holds no matter how far past it the process runs
	for i := capacity; i < capacity+100; i++ {
		bounded.RecordExecutedPlan("plan-" + strconv.Itoa(i))
	}
	if len(bounded.ExecutedPlanIds) != capacity {
		t.Fatalf("the ledger never grows past the cap, got %v", len(bounded.ExecutedPlanIds))
	}
	if len(bounded.executedPlanIdSet) != capacity {
		t.Fatalf("and the set never diverges from the slice, got %v", len(bounded.executedPlanIdSet))
	}
	// FIFO: the OLDEST 100 are the ones that went
	for i := 0; i < 100; i++ {
		if bounded.HasExecutedPlan("plan-" + strconv.Itoa(i)) {
			t.Fatalf("the oldest entries are evicted first, plan-%v survived", i)
		}
	}
	if !bounded.HasExecutedPlan("plan-100") || !bounded.HasExecutedPlan("plan-"+strconv.Itoa(capacity+99)) {
		t.Fatal("nothing newer than the evicted window went with them")
	}
	if bounded.ExecutedPlanIds[0] != "plan-100" {
		t.Fatalf("the slice is still in insertion order, got %v", bounded.ExecutedPlanIds[0])
	}
	// re-recording an id already held must not shuffle the eviction order, or a plan
	// re-executed in a loop could keep itself alive forever while newer ids fall out
	bounded.RecordExecutedPlan("plan-100")
	if len(bounded.ExecutedPlanIds) != capacity || bounded.ExecutedPlanIds[0] != "plan-100" {
		t.Fatal("a duplicate record adds nothing and does not move the entry in the queue")
	}
	// AND THE TRADEOFF, STATED AS A TEST: an evicted plan is no longer refused. This is the
	// documented weakening at the cap, not an accident — if this assertion ever has to
	// change, the comment on OrderRouterMaxExecutedPlanIds has to change with it.
	rates := map[string]any{"USDT": 1.0}
	opts := map[string]any{"strategy": "sequential", "usdRates": rates}
	plan := routerMustPlan(bounded.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.2, 100), nil))
	if _, err := bounded.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": newOrderRouterStubVenue(1, false)}), opts); err != nil {
		t.Fatalf("the first execution runs: %v", err)
	}
	refused := newOrderRouterStubVenue(1, false)
	_, err := bounded.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": refused}), opts)
	if err == nil || !strings.Contains(err.Error(), "already executed") {
		t.Fatalf("while remembered, the duplicate is refused, got %v", err)
	}
	if len(refused.callLog()) != 0 {
		t.Fatal("and it placed nothing")
	}
	for i := 0; i < capacity; i++ {
		bounded.RecordExecutedPlan("flush-" + strconv.Itoa(i))
	}
	if bounded.HasExecutedPlan(routerStringAt(plan, "requestId", "")) {
		t.Fatal("the plan has aged out of the ledger")
	}
	reexecuted := newOrderRouterStubVenue(1, false)
	report, err := bounded.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": reexecuted}), opts)
	if err != nil {
		t.Fatalf("an aged-out plan re-executes without the opt-in: %v", err)
	}
	if routerStringAt(report["steps"].([]map[string]any)[0], "status", "") != "filled" || len(reexecuted.callLog()) == 0 {
		t.Fatal("which means real orders — the bound costs a guarantee")
	}
}

// The one thing a caller cannot do from outside Execute: look at what just happened and decide
// not to continue. Before this hook the method was opaque from call to return.
func TestOrderRouterOnStepSeesEveryStepAndCanStopTheRoute(t *testing.T) {
	router := routerTestRouter(t)
	plan := routerMustPlan(router.BuildExecutionPlan(routerTwoHopRoute(), map[string]any{}))
	venue := newOrderRouterStubVenue(1, false)
	seen := []map[string]any{}
	report, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": venue}), map[string]any{
		"strategy": "sequential", "usdRates": map[string]any{"USDT": 1.0},
		"onStep": func(event map[string]any) string {
			seen = append(seen, event)
			if routerNumberAt(event, "stepIndex", -1) == 0 {
				return "halt"
			}
			return ""
		},
	})
	if err != nil {
		t.Fatalf("execute: %v", err)
	}
	if len(seen) != 1 {
		t.Fatalf("the hook is not called for steps that never ran, got %d", len(seen))
	}
	if routerNumberAt(seen[0], "stepIndex", -1) != 0 || routerStringAt(seen[0], "status", "") != "filled" {
		t.Fatalf("the event describes the step that just finished, got %v", seen[0])
	}
	steps := routerListAt(plan, "steps")
	if routerNumberAt(seen[0], "stepsRemaining", -1) != float64(len(steps)-1) {
		t.Fatalf("it says how much of the route is left, got %v", seen[0]["stepsRemaining"])
	}
	if _, present := seen[0]["reconciliation"]; !present {
		t.Fatal("the verdict it is judging is in the event")
	}
	if routerBoolAt(report, "halted", false) != true || routerStringAt(report, "haltReason", "") != "halted_by_on_step" {
		t.Fatalf("the hook stops the route and says so, got %v", report["haltReason"])
	}
	if routerNumberAt(report, "haltStepIndex", -1) != 0 {
		t.Fatalf("at the step it judged, got %v", report["haltStepIndex"])
	}
	results := report["steps"].([]map[string]any)
	if routerStringAt(results[1], "status", "") != "skipped" {
		t.Fatalf("the rest of the route is skipped, got %v", results[1]["status"])
	}
	if routerNumberAt(report, "ordersPlaced", 0) != 1 {
		t.Fatalf("the step after the halt was never placed, got %v", report["ordersPlaced"])
	}
	if len(routerCallsOfKind(venue.callLog(), "createOrder")) != 1 {
		t.Fatalf("and the venue saw exactly one order, got %v", venue.callLog())
	}
}

// The report is the ONLY account of orders that are already live. A panic raised by
// observability code must never destroy it.
func TestOrderRouterOnStepThatPanicsIsRecordedAndDoesNotTakeTheRunDown(t *testing.T) {
	router := routerTestRouter(t)
	plan := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.2, 100), map[string]any{}))
	venue := newOrderRouterStubVenue(1, false)
	report, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": venue}), map[string]any{
		"strategy": "sequential", "usdRates": map[string]any{"USDT": 1.0},
		"onStep": func(event map[string]any) string { panic(ExchangeError("hook is broken")) },
	})
	if err != nil {
		t.Fatalf("a panicking hook must not become an error from Execute: %v", err)
	}
	if routerBoolAt(report, "halted", false) != false {
		t.Fatal("the route finished")
	}
	if routerStringAt(report["steps"].([]map[string]any)[0], "status", "") != "filled" {
		t.Fatal("and the step that was placed is reported as placed")
	}
	found := false
	for _, entry := range report["errors"].([]map[string]any) {
		if strings.Index(routerStringAt(entry, "code", ""), "on_step_hook_failed") == 0 {
			found = true
		}
	}
	if !found {
		t.Fatalf("the broken hook is reported rather than swallowed, got %v", report["errors"])
	}
}

// The halt is a money decision made in one pure place precisely so it cannot be omitted. A hook
// that could wave it through would be a way to omit it.
func TestOrderRouterOnStepCanOnlyNarrow(t *testing.T) {
	router := routerTestRouter(t)
	plan := routerMustPlan(router.BuildExecutionPlan(routerTwoHopRoute(), map[string]any{}))
	starved := newOrderRouterStubVenue(0.1, false)
	report, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": starved}), map[string]any{
		"strategy": "sequential", "usdRates": map[string]any{"USDT": 1.0},
		"onStep": func(event map[string]any) string { return "continue" },
	})
	if err != nil {
		t.Fatalf("execute: %v", err)
	}
	if routerBoolAt(report, "halted", false) != true {
		t.Fatal("the reconciliation halted the route")
	}
	if routerStringAt(report, "haltReason", "") != "shortfall_exceeds_tolerance" {
		t.Fatalf("the reconciliation reason survives, it is not replaced by the hook, got %v", report["haltReason"])
	}
	if routerNumberAt(report, "ordersPlaced", 0) != 1 {
		t.Fatalf("the hook did not wave the route onward, got %v", report["ordersPlaced"])
	}
	if routerStringAt(report["steps"].([]map[string]any)[1], "status", "") != "skipped" {
		t.Fatal("the rest of the route is skipped")
	}
}

// A rejected order was not placed, so re-placing it cannot double-fill. Re-sending the original
// client order id would have the venue reject the retry as a duplicate of the very order it just
// refused, so each attempt carries its own.
func TestOrderRouterRetryFailedStepsUsesANewClientOrderIdAndNeverRetriesAnUnknownOutcome(t *testing.T) {
	router := routerTestRouter(t)
	plan := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.2, 100), map[string]any{}))
	relents := newOrderRouterStubVenue(1, false)
	relents.failCreateTimes = 1
	report, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": relents}), map[string]any{
		"strategy": "sequential", "usdRates": map[string]any{"USDT": 1.0},
		"retryFailedSteps": 2.0, "retryDelayMs": 0.0,
	})
	if err != nil {
		t.Fatalf("execute: %v", err)
	}
	step := report["steps"].([]map[string]any)[0]
	if routerStringAt(step, "status", "") != "filled" {
		t.Fatalf("the retry succeeded, got %v", step["status"])
	}
	if routerNumberAt(step, "attempt", -1) != 1 {
		t.Fatalf("the report says which attempt won, got %v", step["attempt"])
	}
	if len(relents.paramsSeen) != 2 {
		t.Fatalf("expected two placements, got %d", len(relents.paramsSeen))
	}
	for i := 0; i < 2; i++ {
		if _, present := relents.paramsSeen[i]["clientOrderId"]; present {
			t.Fatalf("no client order id is injected on any attempt, got %v", relents.paramsSeen[i])
		}
	}
	// the outcome the policy must NEVER touch
	unknown := newOrderRouterStubVenue(1, false)
	unknown.timeoutCreate = true
	plan2 := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.2, 100), map[string]any{}))
	second2, err := router.Execute(plan2, routerStubVenues(map[string]*orderRouterStubVenue{"stub": unknown}), map[string]any{
		"strategy": "sequential", "usdRates": map[string]any{"USDT": 1.0},
		"retryFailedSteps": 5.0, "retryDelayMs": 0.0,
	})
	if err != nil {
		t.Fatalf("execute: %v", err)
	}
	if routerStringAt(second2["steps"].([]map[string]any)[0], "status", "") != "outcome_unknown" {
		t.Fatalf("a timed-out placement is an unknown outcome, got %v", second2["steps"].([]map[string]any)[0])
	}
	if len(routerCallsOfKind(unknown.callLog(), "createOrder")) != 1 {
		t.Fatalf("an order whose outcome is unknown may already be live; it is never re-placed, got %v", unknown.callLog())
	}
}

// routerCallsOfKind selects the recorded calls of one kind from a stub's call log.
func routerCallsOfKind(log []string, kind string) []string {
	picked := []string{}
	for _, call := range log {
		if strings.Index(call, kind+":") == 0 {
			picked = append(picked, call)
		}
	}
	return picked
}

func TestOrderRouterLiveOptionIsRefused(t *testing.T) {
	// `live` used to gate execution and is gone. A call still carrying it was written against
	// the old contract, and the dangerous reading is the silent one: `live: false` meant
	// "place nothing" and now means nothing at all, so the orders would go out while the
	// caller believed they had opted out.
	router := routerTestRouter(t)
	plan := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.2, 100), nil))
	venue := newOrderRouterStubVenue(1, false)
	venues := routerStubVenues(map[string]*orderRouterStubVenue{"stub": venue})
	rates := map[string]any{"USDT": 1.0}
	if _, err := router.Execute(plan, venues, map[string]any{"live": false, "usdRates": rates}); routerErrorCode(err) != "BadRequest" {
		t.Fatalf("live: false is refused rather than trading behind the caller, got %v", err)
	}
	if _, err := router.Execute(plan, venues, map[string]any{"live": true, "usdRates": rates}); routerErrorCode(err) != "BadRequest" {
		t.Fatalf("and so is live: true — the option is gone, not redundant, got %v", err)
	}
	if len(venue.callLog()) != 0 {
		t.Fatalf("refused before a single call reached the venue, got %v", venue.callLog())
	}
}

func TestOrderRouterBalanceGenerationGuard(t *testing.T) {
	// Dropping the cache before dispatch is not enough on its own. A read that began before an
	// invalidation and lands after it describes holdings from before money moved, and
	// installing it as the cache would fund the next quote against a wallet that no longer
	// exists. The read still answers its own caller; it just does not become the cache.
	venue := newOrderRouterStubVenue(1, false)
	router, err := NewOrderRouter(map[string]any{
		"venues":        routerStubVenues(map[string]*orderRouterStubVenue{"stub": venue}),
		"trackBalances": true,
	})
	if err != nil {
		t.Fatalf("NewOrderRouter: %v", err)
	}
	usdt := 1000.0
	// the invalidation lands DURING the read, exactly as a concurrent execute would place it
	venue.balanceFn = func() (Balances, error) {
		router.InvalidateBalances()
		return Balances{Free: map[string]*float64{"USDT": &usdt}, Total: map[string]*float64{"USDT": &usdt}}, nil
	}
	rendered, err := router.LoadBalances(true)
	if err != nil {
		t.Fatalf("LoadBalances: %v", err)
	}
	if rendered == "" {
		t.Fatal("the caller still gets the wallet it asked for")
	}
	if router.BalancesAreLoaded() {
		t.Fatal("but it did not resurrect a snapshot the invalidation retired")
	}
	venue.balanceFn = nil
	if _, err := router.LoadBalances(true); err != nil {
		t.Fatalf("LoadBalances: %v", err)
	}
	if !router.BalancesAreLoaded() {
		t.Fatal("an undisturbed read still caches")
	}
	// a run that halts moved money too, so the cache goes with it
	plan := routerMustPlan(router.BuildExecutionPlan(routerOneLegRoute("buy", "BTC", "USDT", 0.2, 100), nil))
	broken := newOrderRouterStubVenue(1, true)
	if _, err := router.Execute(plan, routerStubVenues(map[string]*orderRouterStubVenue{"stub": broken}), map[string]any{"usdRates": map[string]any{"USDT": 1.0}, "idempotencyKey": "halted-drops-cache"}); err != nil {
		t.Fatalf("a contained failure is reported, not returned: %v", err)
	}
	if router.BalancesAreLoaded() {
		t.Fatal("a halted run moved money too, so the cache goes with it")
	}
}

func TestOrderRouterStreamUrlAppliesTheVenueFilter(t *testing.T) {
	// A router built with venues can only execute on those. A stream that quoted the rest would
	// hand back routes its own executor must refuse.
	router, err := NewOrderRouter(map[string]any{
		"venues": routerStubVenues(map[string]*orderRouterStubVenue{
			"stub":  newOrderRouterStubVenue(1, false),
			"other": newOrderRouterStubVenue(1, false),
		}),
		"baseUrl": "https://example.test/api",
	})
	if err != nil {
		t.Fatalf("NewOrderRouter: %v", err)
	}
	url, err := router.StreamUrl("USDT", "BTC", map[string]any{"amountIn": 1.0})
	if err != nil {
		t.Fatalf("StreamUrl: %v", err)
	}
	if !strings.Contains(url, "exchanges=other%2Cstub") {
		t.Fatalf("the held venues are the default filter, got %s", url)
	}
	explicitVenues, err := router.StreamUrl("USDT", "BTC", map[string]any{"amountIn": 1.0, "exchanges": []any{"kraken"}})
	if err != nil {
		t.Fatalf("StreamUrl: %v", err)
	}
	if !strings.Contains(explicitVenues, "kraken") || strings.Contains(explicitVenues, "stub") {
		t.Fatalf("an explicit exchanges parameter wins, got %s", explicitVenues)
	}
	bare := routerTestRouter(t)
	plain, err := bare.StreamUrl("USDT", "BTC", map[string]any{"amountIn": 1.0})
	if err != nil {
		t.Fatalf("StreamUrl: %v", err)
	}
	if strings.Contains(plain, "exchanges=") {
		t.Fatalf("a router holding nothing adds nothing, got %s", plain)
	}
}

func TestOrderRouterJoinBalancesSeparator(t *testing.T) {
	// asserted EXACTLY, not by substring: `USDT:100` is also a substring of the malformed
	// `.USDT:100` a port produced by hard-coding the separator, so a contains-check passes on
	// the broken spelling and ships it to a server that rejects that syntax.
	router := routerTestRouter(t)
	unqualified, err := router.joinBalances([]map[string]any{{"asset": "USDT", "amount": 100.0}})
	if err != nil {
		t.Fatalf("joinBalances: %v", err)
	}
	if unqualified != "USDT:100" {
		t.Fatalf("an unqualified holding carries no leading dot, got %s", unqualified)
	}
	qualified, err := router.joinBalances([]map[string]any{{"exchangeId": "mexc", "asset": "USDT", "amount": 100.0}})
	if err != nil {
		t.Fatalf("joinBalances: %v", err)
	}
	if qualified != "mexc.USDT:100" {
		t.Fatalf("a qualified one does, got %s", qualified)
	}
}

// userAgent is sent as User-Agent only when configured. Transport bypasses Request's
// http.Client, so this drives Request directly against a loopback httptest server —
// local to the process, nothing leaves the machine.
func TestOrderRouterUserAgentHeader(t *testing.T) {
	seen := ""
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seen = r.Header.Get("User-Agent")
		w.Header().Set("Content-Type", "application/json")
		w.Write([]byte("{\"status\":\"ok\"}"))
	}))
	defer server.Close()
	// the default leaves net/http's own User-Agent alone, never a blank or custom one
	router, err := NewOrderRouter(map[string]any{"baseUrl": server.URL})
	if err != nil {
		t.Fatal(err)
	}
	if router.UserAgent != "" {
		t.Fatalf("no User-Agent override by default, got %q", router.UserAgent)
	}
	if _, err := router.Request(server.URL+"/health", "GET", nil); err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(seen, "Go-http-client/") {
		t.Fatalf("the default request keeps net/http's User-Agent, got %q", seen)
	}
	configured, err := NewOrderRouter(map[string]any{"baseUrl": server.URL, "userAgent": "ccxt-mcp/1.0.0 (ccxt 4.0.0)"})
	if err != nil {
		t.Fatal(err)
	}
	if configured.UserAgent != "ccxt-mcp/1.0.0 (ccxt 4.0.0)" {
		t.Fatalf("the configured userAgent is stored, got %q", configured.UserAgent)
	}
	if _, err := configured.Request(server.URL+"/health", "GET", nil); err != nil {
		t.Fatal(err)
	}
	if seen != "ccxt-mcp/1.0.0 (ccxt 4.0.0)" {
		t.Fatalf("the configured userAgent is sent, got %q", seen)
	}
}

// the stream handshake carries the configured User-Agent too. The loopback server refuses
// the upgrade, so WatchRoute fails, but the server has already read the handshake headers.
func TestOrderRouterStreamUserAgentHeader(t *testing.T) {
	seen := "unset"
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seen = r.Header.Get("User-Agent")
		w.WriteHeader(http.StatusBadRequest)
	}))
	defer server.Close()
	router, err := NewOrderRouter(map[string]any{"baseUrl": server.URL, "userAgent": "ccxt-mcp/1.0.0 (ccxt 4.0.0)"})
	if err != nil {
		t.Fatal(err)
	}
	_, err = router.WatchRoute("USDT", "BTC", map[string]any{"amountIn": 10.0}, func(map[string]any) string { return "stop" })
	if err == nil {
		t.Fatal("the refused upgrade surfaces as an error")
	}
	if seen != "ccxt-mcp/1.0.0 (ccxt 4.0.0)" {
		t.Fatalf("the configured userAgent is sent on the handshake, got %q", seen)
	}
}
