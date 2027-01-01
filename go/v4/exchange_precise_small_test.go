package ccxt

import (
	"fmt"
	"math/big"
	"math/rand"
	"regexp"
	"strings"
	"testing"
)

var plainDecimal = regexp.MustCompile(`^-?([0-9]+\.?[0-9]*|\.[0-9]+)$`)

// checkPreciseAgainstRat compares the String* functions with exact rational arithmetic
func checkPreciseAgainstRat(t *testing.T, a, b string, precision int) {
	t.Helper()
	x, _ := new(big.Rat).SetString(a)
	y, _ := new(big.Rat).SetString(b)
	format := func(r *big.Rat) string {
		s := strings.TrimRight(r.FloatString(len(a)+len(b)+precision), "0")
		return strings.TrimSuffix(s, ".")
	}
	order := x.Cmp(y)
	higher, lower := x, y
	if order < 0 {
		higher, lower = y, x
	}
	check := func(name string, got *string, want string) {
		t.Helper()
		if got == nil || *got != want {
			t.Errorf("%s(%q, %q) precision %d = %v, want %q", name, a, b, precision, derefScalar(got), want)
		}
	}
	check("StringMul", StringMul(a, b), format(new(big.Rat).Mul(x, y)))
	check("StringAdd", StringAdd(a, b), format(new(big.Rat).Add(x, y)))
	check("StringSub", StringSub(a, b), format(new(big.Rat).Sub(x, y)))
	check("StringMax", StringMax(a, b), format(higher))
	check("StringMin", StringMin(a, b), format(lower))
	check("StringAbs", StringAbs(a), format(new(big.Rat).Abs(x)))
	check("StringNeg", StringNeg(a), format(new(big.Rat).Neg(x)))
	for i, got := range []bool{StringGt(a, b), StringGe(a, b), StringLt(a, b), StringLe(a, b), StringEq(a, b), StringEquals(a, b)} {
		if want := []bool{order > 0, order >= 0, order < 0, order <= 0, order == 0, order == 0}[i]; got != want {
			t.Errorf("comparison %d of (%q, %q) = %v, want %v", i, a, b, got, want)
		}
	}
	if y.Sign() == 0 {
		if got := StringDiv(a, b, precision); got != nil {
			t.Errorf("StringDiv(%q, %q) = %q, want nil", a, b, *got)
		}
		return
	}
	// truncated toward zero after `precision` decimals
	quotient := new(big.Rat).Quo(x, y)
	unit := new(big.Int).Exp(big.NewInt(10), big.NewInt(int64(precision)), nil)
	scaled := new(big.Int).Mul(quotient.Num(), unit)
	check("StringDiv", StringDiv(a, b, precision), format(new(big.Rat).SetFrac(scaled.Quo(scaled, quotient.Denom()), unit)))
}

func FuzzPreciseMatchesRat(f *testing.F) {
	for _, pair := range [][2]string{
		{"65000.12", "0.00012300"}, {"-1", "3"}, {"-0.00", "0"}, {".5", "-5."}, {"1.50", "1.5"}, {"0.3", "-0.3"},
		// around 18 digits, 2^64 and 2^128, where the fixed-width path ends
		{"999999999999999999", "0.999999999999999999"}, {"999999999999999999", "0.000000000000000001"},
		{"-9999999999999999999", "1000000000000000000"}, {"18446744073709551616", "18446744073709551615"},
		{"340282366920938463", "0.340282366920938464"}, {"340282366920938463463374607431768211456", "-1"},
	} {
		f.Add(pair[0], pair[1], uint8(18))
		f.Add(pair[1], pair[0], uint8(40))
	}
	f.Fuzz(func(t *testing.T, a, b string, precision uint8) {
		if len(a) > 60 || len(b) > 60 || !plainDecimal.MatchString(a) || !plainDecimal.MatchString(b) {
			t.Skip()
		}
		checkPreciseAgainstRat(t, a, b, int(precision)%60)
	})
}

func TestPreciseMatchesRatOnRandomDecimals(t *testing.T) {
	r := rand.New(rand.NewSource(1))
	random := func() string {
		digits := fmt.Sprintf("%020d%d", r.Uint64(), r.Intn(1000))[r.Intn(20):]
		if r.Intn(3) == 0 {
			digits += strings.Repeat("0", r.Intn(6))
		}
		point := r.Intn(len(digits) + 1)
		return []string{"", "", "-"}[r.Intn(3)] + digits[:point] + "." + digits[point:]
	}
	for i := 0; i < 20000 && !t.Failed(); i++ {
		checkPreciseAgainstRat(t, random(), random(), r.Intn(25))
	}
}

// operands and precisions which the fixed-width path has to leave to big.Int or answer the same way
func TestPreciseUnusualOperands(t *testing.T) {
	for _, c := range []struct {
		name string
		got  *string
		want any
	}{
		{"exponent", StringMul("1.5e-3", "2E3"), "3"},
		{"positive exponent", StringAdd("1e20", "0.5"), "100000000000000000000.5"},
		{"plus sign", StringAdd("+1.5", "1"), "2.5"},
		{"empty", StringAdd("", "1.5"), "1.5"},
		{"only a dot", StringAdd(".", "-"), "0"},
		{"two dots", StringAdd("1.2.3", "0"), "0.123"},
		{"sign inside", StringAdd("1-2", "0"), "1"},
		{"text", StringAdd("abc", "1"), "1"},
		{"divide by text", StringDiv("1", "abc"), nil},
		{"divide by zero", StringDiv("1", "-0.00"), nil},
		{"default precision", StringDiv("1", "3"), "0.333333333333333333"},
		{"no decimals", StringDiv("-7", "2", 0), "-3"},
		{"negative precision", StringDiv("12345", "1", -2), "12300"},
		{"negative quotient below the precision", StringDiv("-1", "3000", 2), "0"},
		{"large precision", StringDiv("1", "3", 45), "0." + strings.Repeat("3", 45)},
		{"longest fixed-width result", StringDiv("-.000000000000000001", "3", 56), "-0." + strings.Repeat("0", 18) + strings.Repeat("3", 38)},
		{"wide quotient", StringDiv("999999999999999999", "0.000000000000000001"), "999999999999999999000000000000000000"},
		{"mod", StringMod("5.5", "2"), "1.5"},
		{"or", StringOr("4", "3"), "7"},
	} {
		if derefScalar(c.got) != c.want {
			t.Errorf("%s: got %v, want %v", c.name, derefScalar(c.got), c.want)
		}
	}
}

// an absent operand wins over one of a wrong type, which panics otherwise
func TestPreciseNonStringOperands(t *testing.T) {
	var absentString *string
	var absentInt *int64
	number := 1.5
	for i, f := range []func(a, b any) any{
		func(a, b any) any { return derefScalar(StringMul(a, b)) },
		func(a, b any) any { return derefScalar(StringDiv(a, b)) },
		func(a, b any) any { return derefScalar(StringAdd(a, b)) },
		func(a, b any) any { return derefScalar(StringSub(a, b)) },
		func(a, b any) any { return derefScalar(StringMax(a, b)) },
		func(a, b any) any { return derefScalar(StringMin(a, b)) },
		func(a, b any) any { return derefScalar(StringMod(a, b)) },
		func(a, b any) any { return derefScalar(StringOr(a, b)) },
		func(a, b any) any { return StringGt(a, b) },
		func(a, b any) any { return StringGe(a, b) },
		func(a, b any) any { return StringLt(a, b) },
		func(a, b any) any { return StringLe(a, b) },
		func(a, b any) any { return StringEq(a, b) },
		func(a, b any) any { return StringEquals(a, b) },
	} {
		var want any
		if i >= 8 {
			want = false
		}
		for _, absent := range []any{nil, absentString, absentInt} {
			for _, other := range []any{1.5, int64(2), true, &number, "1"} {
				if x, y := f(absent, other), f(other, absent); x != want || y != want {
					t.Errorf("operation %d with %T and %T = %v, %v, want %v", i, absent, other, x, y, want)
				}
			}
		}
		func() {
			defer func() {
				if recover() == nil {
					t.Errorf("operation %d accepted a float64 operand", i)
				}
			}()
			f("1", 1.5)
		}()
	}
}
