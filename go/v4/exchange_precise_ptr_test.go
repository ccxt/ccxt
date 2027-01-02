package ccxt

import "testing"

func strPtr(s string) *string { return &s }

func TestPreciseStringArithReturnsPointerToSameValue(t *testing.T) {
	for _, c := range []struct {
		name string
		got  *string
		want string
	}{
		{"StringMul", StringMul("3", "4"), "12"}, {"StringDiv", StringDiv("12", "4"), "3"},
		{"StringAdd", StringAdd("3", "4"), "7"}, {"StringSub", StringSub("4", "3"), "1"},
		{"StringMax", StringMax("3", "4"), "4"}, {"StringMin", StringMin("3", "4"), "3"},
		{"StringAbs", StringAbs("-3"), "3"}, {"StringNeg", StringNeg("3"), "-3"},
		{"StringMod", StringMod("7", "4"), "3"},
	} {
		if c.got == nil || *c.got != c.want {
			t.Errorf("%s: got %v, want %q", c.name, derefScalar(c.got), c.want)
		}
	}
}

func TestPreciseStringArithNilInNilOut(t *testing.T) {
	var nilPtr *string
	binOps := []struct {
		name string
		fn   func(a, b any) *string
	}{
		{"StringMul", StringMul}, {"StringDiv", func(a, b any) *string { return StringDiv(a, b) }},
		{"StringAdd", StringAdd}, {"StringSub", StringSub}, {"StringMax", StringMax},
		{"StringMin", StringMin}, {"StringMod", StringMod}, {"StringOr", StringOr},
	}
	for _, a := range []any{nil, nilPtr} {
		for _, op := range binOps {
			if got := op.fn(a, "4"); got != nil {
				t.Errorf("%s(absent, \"4\") = %q, want nil", op.name, *got)
			}
			if got := op.fn("4", a); got != nil {
				t.Errorf("%s(\"4\", absent) = %q, want nil", op.name, *got)
			}
		}
		for _, op := range []struct {
			name string
			fn   func(any) *string
		}{{"StringAbs", StringAbs}, {"StringNeg", StringNeg}} {
			if got := op.fn(a); got != nil {
				t.Errorf("%s(absent) = %q, want nil", op.name, *got)
			}
		}
	}
}

func TestPreciseStringDivByZeroIsAbsent(t *testing.T) {
	if got := StringDiv("1", "0"); got != nil {
		t.Errorf("StringDiv(\"1\", \"0\") = %q, want nil", *got)
	}
}

func TestPreciseStringArithAcceptsPointerOperands(t *testing.T) {
	got := StringMul(strPtr("3"), strPtr("4"))
	if got == nil || *got != "12" {
		t.Fatalf("StringMul(ptr, ptr) = %v, want 12", got)
	}
	if chained := StringAdd(got, "1"); chained == nil || *chained != "13" {
		t.Fatalf("StringAdd(StringMul(...), \"1\") = %v, want 13", chained)
	}
}

func TestPreciseStringPredicatesStayBool(t *testing.T) {
	var nilPtr *string
	if !StringGt("4", "3") || !StringLe("3", "3") || !StringEq("3", strPtr("3")) {
		t.Error("expected true for valid comparisons")
	}
	for _, a := range []any{nil, nilPtr} {
		for _, fn := range []func(a, b any) bool{StringGt, StringLt, StringGe, StringLe, StringEq, StringEquals} {
			if fn(a, "3") || fn("3", a) {
				t.Error("predicate with an absent operand = true, want false")
			}
		}
	}
}

func TestPreciseStringResultFlowsThroughShims(t *testing.T) {
	ptr := StringMul("3", "4")
	if ptr == nil || *ptr != "12" || derefScalar(ptr) != "12" {
		t.Errorf("StringMul(\"3\", \"4\") = %v, want \"12\"", ptr)
	}
	if StringMul(nil, "4") != nil {
		t.Error("StringMul(nil, \"4\") != nil, want nil")
	}
}
