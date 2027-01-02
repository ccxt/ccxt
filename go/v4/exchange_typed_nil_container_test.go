package ccxt

import (
	"encoding/json"
	"testing"
)

func TestTypedNilContainerReadsAsAbsent(t *testing.T) {
	var nilMap map[string]any
	var nilList []any
	ex := &BaseExchange{}
	for name, v := range map[string]any{"map": nilMap, "list": nilList, "untyped": nil} {
		if derefScalar(v) != nil || GetArg([]any{v}, 0, "def") != "def" || SafeValue(map[string]any{"k": v}, "k", "def") != "def" {
			t.Errorf("%s: derefScalar/GetArg/SafeValue differed from absent", name)
		}
		if ex.SafeDict(map[string]any{"k": v}, "k") != nil || ex.SafeList(map[string]any{"k": v}, "k") != nil {
			t.Errorf("%s: SafeDict/SafeList != nil", name)
		}
		if ex.Omit(v, "k") != nil || ex.Clone(v) != nil || ex.ArrayConcat(v, []any{1}) != nil {
			t.Errorf("%s: Omit/Clone/ArrayConcat differ from absent", name)
		}
		if got, _ := json.Marshal(map[string]any{"fee": v}); string(got) != `{"fee":null}` {
			t.Errorf("%s: json = %s", name, got)
		}
	}
}

func TestEmptyContainerStaysPresent(t *testing.T) {
	if derefScalar(map[string]any{}) == nil || derefScalar([]any{}) == nil {
		t.Errorf("empty map/list read as absent")
	}
	ex := &BaseExchange{}
	if noMatch := ex.FilterBy([]any{map[string]any{"a": "x"}}, "a", "y"); noMatch == nil || len(noMatch) != 0 {
		t.Errorf("FilterBy no-match = %#v, want an empty list", noMatch)
	}
	if sorted := ex.Sort([]string{}); sorted == nil || len(sorted) != 0 {
		t.Errorf("Sort of an empty list = %#v, want an empty list", sorted)
	}
	if orders := ConvertOrderRequestListToArray(nil); orders == nil || len(orders) != 0 {
		t.Errorf("ConvertOrderRequestListToArray(nil) = %#v, want an empty list", orders)
	}
}

func outcome(f func() any) (res any) {
	defer func() {
		if recover() != nil {
			res = "panic"
		}
	}()
	return f()
}

func TestTypedNilContainerSinksMatchUntyped(t *testing.T) {
	ex := &BaseExchange{}
	var nilMap map[string]any
	var nilList []any
	for name, f := range map[string]func(v any) any{
		"SortBy":          func(v any) any { return ex.SortBy(v, "a") },
		"SortBy2":         func(v any) any { return ex.SortBy2(v, "a", "b") },
		"GroupBy":         func(v any) any { return ex.GroupBy(v, "a") },
		"ArraySlice":      func(v any) any { return ex.ArraySlice(v, 0) },
		"Rawencode":       func(v any) any { return ex.Rawencode(v) },
		"Urlencode":       func(v any) any { return ex.Urlencode(v) },
		"UrlencodeNested": func(v any) any { return ex.UrlencodeNested(v) },
	} {
		want, _ := json.Marshal(outcome(func() any { return f(nil) }))
		for kind, v := range map[string]any{"map": nilMap, "list": nilList} {
			if got, _ := json.Marshal(outcome(func() any { return f(v) })); string(got) != string(want) {
				t.Errorf("%s(typed-nil %s) = %s, untyped nil = %s", name, kind, got, want)
			}
		}
	}
}
