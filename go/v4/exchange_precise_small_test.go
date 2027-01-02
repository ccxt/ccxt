package ccxt

import (
	"fmt"
	"math"
	"math/big"
	"math/rand"
	"regexp"
	"strings"
	"testing"
)

var plainDecimal = regexp.MustCompile(`^-?([0-9]+\.?[0-9]*|\.[0-9]+)$`)

func checkPreciseAgainstRat(t *testing.T, a, b string, precision int) {
	t.Helper()
	x, _ := new(big.Rat).SetString(a)
	y, _ := new(big.Rat).SetString(b)
	format := func(r *big.Rat) string {
		return strings.TrimSuffix(strings.TrimRight(r.FloatString(len(a)+len(b)+max(precision, 0)), "0"), ".")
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
	wants := []bool{order > 0, order >= 0, order < 0, order <= 0, order == 0, order == 0}
	for i, got := range []bool{StringGt(a, b), StringGe(a, b), StringLt(a, b), StringLe(a, b), StringEq(a, b), StringEquals(a, b)} {
		if got != wants[i] {
			t.Errorf("comparison %d of (%q, %q) = %v, want %v", i, a, b, got, wants[i])
		}
	}
	if y.Sign() == 0 {
		if got := StringDiv(a, b, precision); got != nil {
			t.Errorf("StringDiv(%q, %q) = %q, want nil", a, b, *got)
		}
		return
	}
	commonDenom := new(big.Int).Mul(x.Denom(), y.Denom())
	modRem := new(big.Int).Mod(new(big.Int).Mul(x.Num(), y.Denom()), new(big.Int).Mul(y.Num(), x.Denom()))
	check("StringMod", StringMod(a, b), format(new(big.Rat).SetFrac(modRem, commonDenom)))
	quotient := new(big.Rat).Quo(x, y)
	if precision >= 0 {
		unit := new(big.Int).Exp(big.NewInt(10), big.NewInt(int64(precision)), nil)
		scaled := new(big.Int).Mul(quotient.Num(), unit)
		check("StringDiv", StringDiv(a, b, precision), format(new(big.Rat).SetFrac(scaled.Quo(scaled, quotient.Denom()), unit)))
	} else {
		scale := new(big.Int).Exp(big.NewInt(10), big.NewInt(int64(-precision)), nil)
		q := new(big.Int).Quo(quotient.Num(), new(big.Int).Mul(quotient.Denom(), scale))
		check("StringDiv", StringDiv(a, b, precision), new(big.Int).Mul(q, scale).String())
	}
}

func FuzzPreciseMatchesRat(f *testing.F) {
	for _, pair := range [][2]string{
		{"65000.12", "0.00012300"}, {"-1", "3"}, {"-0.00", "0"}, {".5", "-5."}, {"1.50", "1.5"}, {"0.3", "-0.3"},
		{"0.333333333333333333", "100"}, {"0.0000000123456789012", "-1"},
		{"0.05000000000000000000", "98.563118795289000000"}, {"123", "0.01"},
		{"9999999999999999999", "0.9999999999999999999"}, {"9999999999999999999", "0.0000000000000000001"},
		{"-99999999999999999999", "10000000000000000000"}, {"18446744073709551616", "18446744073709551615"},
		{"340282366920938463", "0.340282366920938464"}, {"340282366920938463463374607431768211456", "-1"},
	} {
		f.Add(pair[0], pair[1], int8(18))
		f.Add(pair[1], pair[0], int8(40))
		f.Add(pair[0], pair[1], int8(-2))
	}
	f.Fuzz(func(t *testing.T, a, b string, precision int8) {
		if len(a) > 60 || len(b) > 60 || !plainDecimal.MatchString(a) || !plainDecimal.MatchString(b) {
			t.Skip()
		}
		checkPreciseAgainstRat(t, a, b, min(max(int(precision), -20), 60))
	})
}

func TestPreciseMatchesRatOnRandomDecimals(t *testing.T) {
	r := rand.New(rand.NewSource(1))
	random := func() string {
		digits := fmt.Sprintf("%020d%d", r.Uint64(), r.Intn(1000))[r.Intn(20):]
		if r.Intn(3) == 0 {
			digits += strings.Repeat("0", r.Intn(8))
		}
		point, prefix := r.Intn(len(digits)+1), []string{"", "", "-"}[r.Intn(3)]
		if point == 0 && r.Intn(2) == 0 {
			return prefix + "0." + digits
		}
		return prefix + digits[:point] + "." + digits[point:]
	}
	for i := 0; i < 20000 && !t.Failed(); i++ {
		checkPreciseAgainstRat(t, random(), random(), r.Intn(35)-10)
	}
}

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
		{"two dots trailing zeros", StringAdd("1.2.30000000000000000000", "0"), "0.123"},
		{"sign inside", StringAdd("1-2", "0"), "1"},
		{"text", StringAdd("abc", "1"), "1"},
		{"divide by text", StringDiv("1", "abc"), nil},
		{"divide by zero", StringDiv("1", "-0.00"), nil},
		{"default precision", StringDiv("1", "3"), "0.333333333333333333"},
		{"chained default precision", StringMul(StringDiv("1", "3"), "100"), "33.3333333333333333"},
		{"leading zero 19 decimals", StringAdd("0.0000000123456789012", "1"), "1.0000000123456789012"},
		{"trailing fractional zeros", StringAdd("98.563118795289000000", "1.5"), "100.063118795289"},
		{"no decimals", StringDiv("-7", "2", 0), "-3"},
		{"truncate positive precision", StringDiv("123.456789", "1", 2), "123.45"},
		{"truncate negative dividend", StringDiv("-123.456789", "1", 2), "-123.45"},
		{"negative precision", StringDiv("12345", "1", -2), "12300"},
		{"negative precision fast text trailing zeros", StringDiv("123", "0.01", -1), "12300"},
		{"negative precision negative quotient", StringDiv("-10", "0.03", -2), "-300"},
		{"negative precision rounds to zero", StringDiv("-1", "0.03", -2), "0"},
		{"negative precision max width", StringDiv("9999999999999999999", ".0000000000000000001", -37), "90000000000000000000000000000000000000"},
		{"negative precision underflow", StringDiv("12345", "1", -20), "0"},
		{"negative precision MinInt", StringDiv("1", "1", math.MinInt), "0"},
		{"zero dividend huge precision", StringDiv("0", "1", 100000), "0"},
		{"zero dividend negative precision", StringDiv("0", "1", -100000), "0"},
		{"negative quotient below the precision", StringDiv("-1", "3000", 2), "0"},
		{"large precision", StringDiv("1", "3", 45), "0." + strings.Repeat("3", 45)},
		{"longest fixed-width result", StringDiv("-.0000000000000000001", "3", 57), "-0." + strings.Repeat("0", 19) + strings.Repeat("3", 38)},
		{"wide quotient", StringDiv("999999999999999999", "0.000000000000000001"), "999999999999999999000000000000000000"},
		{"mod", StringMod("5.5", "2"), "1.5"},
		{"mod negative dividend", StringMod("-5.5", "2"), "0.5"},
		{"mod negative divisor", StringMod("5.5", "-2"), "1.5"},
		{"mod both negative", StringMod("-5.5", "-2"), "0.5"},
		{"mod exact negative", StringMod("-6", "2"), "0"},
		{"mod wide scaled divisor", StringMod("-0.000000000000000001", "999999999999999999"), "999999999999999998.999999999999999999"},
		{"or", StringOr("4", "3"), "7"},
	} {
		if derefScalar(c.got) != c.want {
			t.Errorf("%s: got %v, want %v", c.name, derefScalar(c.got), c.want)
		}
	}
}

func TestParseSmallBounds(t *testing.T) {
	for _, tc := range []struct {
		want bool
		vals []string
	}{
		{true, []string{
			"0", "-0", "0.", "-0.", "0.333333333333333333", "-0.333333333333333333",
			"0.0000000123456789012", "1.333333333333333333", "9999999999999999999",
			"1234567890123456789.", "00000000000000000001", "000000000000000000001.5",
			"0.05000000000000000000", "98.563118795289000000",
			"0.0000000000000000000000", ".0000000000000000000000",
		}},
		{false, []string{
			"", "-", ".", "-.", "+1.5", "1e-5", "0..", "0a",
			"99999999999999999999", "18446744073709551615", "12345678901234567890.0",
			"0.00000000000000000001", "00000000000000000000.00000000000000000001",
			"1.2.30000000000000000000", "1.5e20000000000000000000",
		}},
	} {
		for _, s := range tc.vals {
			if _, ok := parseSmall(s); ok != tc.want {
				t.Errorf("parseSmall(%q) = %v, want %v", s, ok, tc.want)
			}
		}
	}
}

func TestPreciseNonStringOperands(t *testing.T) {
	var absentString *string
	var absentInt *int64
	number := 1.5
	strOp := func(fn func(a, b any) *string) func(a, b any) any {
		return func(a, b any) any { return derefScalar(fn(a, b)) }
	}
	boolOp := func(fn func(a, b any) bool) func(a, b any) any { return func(a, b any) any { return fn(a, b) } }
	for i, f := range []func(a, b any) any{
		strOp(StringMul), strOp(func(a, b any) *string { return StringDiv(a, b) }), strOp(StringAdd), strOp(StringSub),
		strOp(StringMax), strOp(StringMin), strOp(StringMod), strOp(StringOr),
		boolOp(StringGt), boolOp(StringGe), boolOp(StringLt), boolOp(StringLe), boolOp(StringEq), boolOp(StringEquals),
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
		if recoverPanic(func() { f("1", 1.5) }) == nil {
			t.Errorf("operation %d accepted a float64 operand", i)
		}
	}
}
