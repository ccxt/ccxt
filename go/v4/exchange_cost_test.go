package ccxt

import "testing"

func TestToCostAcceptsEveryNumericLeafForm(t *testing.T) {
	for _, c := range []struct {
		name  string
		value any
		want  float64
	}{
		{"int", 5, 5}, {"int64", int64(20), 20}, {"int32", int32(3), 3},
		{"float64", 0.1, 0.1}, {"float32", float32(2.5), 2.5}, {"string", "1.5", 1.5},
	} {
		if got, ok := toCost(c.value); !ok || got != c.want {
			t.Errorf("%s: toCost(%v) = %v, %v; want %v, true", c.name, c.value, got, ok, c.want)
		}
	}
	for _, bad := range []any{nil, map[string]any{}} {
		if _, ok := toCost(bad); ok {
			t.Errorf("toCost(%T) reported ok; want false", bad)
		}
	}
}

func TestObjectLeafWithReturnTypeKeepsItsCost(t *testing.T) {
	for _, l := range []struct {
		name string
		leaf map[string]any
		want float64
	}{
		{"cost only, int", map[string]any{"cost": 2}, 2},
		{"cost with byLimit", map[string]any{"cost": 2, "byLimit": []any{[]any{50, 2}}}, 2},
		{"cost with returnType, int", map[string]any{"cost": 5, "returnType": "List"}, 5},
		{"cost with returnType, float", map[string]any{"cost": 0.5, "returnType": "Dict"}, 0.5},
	} {
		cost := 1.0
		if parsed, ok := toCost(l.leaf["cost"]); ok {
			cost = parsed
		}
		if cost != l.want {
			t.Errorf("%s: cost = %v; want %v", l.name, cost, l.want)
		}
	}
}
