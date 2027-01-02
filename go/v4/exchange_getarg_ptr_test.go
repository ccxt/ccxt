package ccxt

import (
	"reflect"
	"testing"
)

func TestGetArgUnwrapsPointersDifferentially(t *testing.T) {
	def := any("DEFAULT")
	s, i, f, b := "BTC/USDT", int64(42), 3.14, true
	sl, m := []string{"BTC/USDT", "ETH/USDT"}, map[string]any{"recvWindow": int64(5000)}
	var a any = "anything"
	for _, c := range []struct {
		name             string
		ptr, plain, nilP any
	}{
		{"string", &s, s, (*string)(nil)},
		{"int64", &i, i, (*int64)(nil)},
		{"float64", &f, f, (*float64)(nil)},
		{"bool", &b, b, (*bool)(nil)},
		{"[]string", &sl, sl, (*[]string)(nil)},
		{"map[string]any", &m, m, (*map[string]any)(nil)},
		{"any", &a, a, (*any)(nil)},
	} {
		if gotPtr, gotPlain := GetArg([]any{c.ptr}, 0, def), GetArg([]any{c.plain}, 0, def); !reflect.DeepEqual(gotPtr, gotPlain) {
			t.Errorf("%s: present mismatch: pointer -> %#v, value -> %#v", c.name, gotPtr, gotPlain)
		}
		if gotNil := GetArg([]any{c.nilP}, 0, def); !reflect.DeepEqual(gotNil, def) {
			t.Errorf("%s: typed nil pointer -> %#v, want default %#v", c.name, gotNil, def)
		}
	}
}

func TestGetArgPointerToNilAny(t *testing.T) {
	def := any(123)
	var inner any
	for _, in := range []any{&inner, inner} {
		if got := GetArg([]any{in}, 0, def); !reflect.DeepEqual(got, def) {
			t.Errorf("%T -> %#v, want %#v", in, got, def)
		}
	}
}

func TestGetArgNonPointerSemanticsUnchanged(t *testing.T) {
	def := any("D")
	var nilSlice []any
	empty := []any{}
	for _, tc := range []struct {
		args []any
		idx  int
		want any
	}{
		{[]any{}, 0, def}, {[]any{nil}, 0, def}, {[]any{nilSlice}, 0, def},
		{[]any{"x", "y"}, 1, "y"}, {[]any{empty}, 0, empty},
	} {
		if got := GetArg(tc.args, tc.idx, def); !reflect.DeepEqual(got, tc.want) {
			t.Errorf("GetArg(%#v, %d) -> %#v, want %#v", tc.args, tc.idx, got, tc.want)
		}
	}
}
