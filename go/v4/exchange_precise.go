package ccxt

import (
	"fmt"
	"math"
	"math/big"
	"strconv"
	"strings"
)

type PreciseStruct struct {
	Decimals int
	integer  *big.Int
}

var Precise = &PreciseStruct{}

// powers of ten up to 10^128, shared between goroutines: never written after init
var precisePow10Table = func() []*big.Int {
	table := make([]*big.Int, 129)
	table[0] = big.NewInt(1)
	for i := 1; i < len(table); i++ {
		table[i] = new(big.Int).Mul(table[i-1], big.NewInt(10))
	}
	return table
}()

func precisePow10(exponent int) *big.Int {
	if exponent >= 0 && exponent < len(precisePow10Table) {
		return precisePow10Table[exponent]
	}
	return new(big.Int).Exp(big.NewInt(10), big.NewInt(int64(exponent)), nil)
}

// newPrecise is NewPrecise(integer.String(), decimals) without the round trip through text
func newPrecise(integer *big.Int, decimals int) *PreciseStruct {
	if decimals == math.MinInt32 {
		decimals = 0 // NewPrecise reads this value as "not given"
	}
	return &PreciseStruct{Decimals: decimals, integer: integer}
}

func NewPrecise(number2 any, dec2 ...int) *PreciseStruct {
	var dec int
	if len(dec2) > 0 {
		dec = dec2[0]
	} else {
		dec = math.MinInt32
	}

	// a maybe-undefined operand may arrive as a pointer; format the pointed-at value
	number2 = derefScalar(number2)
	number, isString := number2.(string)
	if !isString {
		number = fmt.Sprintf("%v", number2)
	}
	p := &PreciseStruct{}

	if dec == math.MinInt32 {
		modified := 0
		numberLowerCase := strings.ToLower(number)
		if strings.Contains(numberLowerCase, "e") {
			parts := strings.Split(numberLowerCase, "e")
			number = parts[0]
			modified, _ = strconv.Atoi(parts[1])
		}
		decimalIndex := strings.Index(number, ".")
		var newDecimals int
		if decimalIndex > -1 {
			newDecimals = len(number) - decimalIndex - 1
		} else {
			newDecimals = 0
		}
		p.Decimals = newDecimals
		integerString := strings.Replace(number, ".", "", -1)
		p.integer = new(big.Int)
		p.integer.SetString(integerString, 10)
		p.Decimals = newDecimals - modified
	} else {
		p.integer = new(big.Int)
		p.integer.SetString(number, 10)
		p.Decimals = dec
	}

	return p
}

func (p *PreciseStruct) Mul(other *PreciseStruct) *PreciseStruct {
	integer := new(big.Int).Mul(p.integer, other.integer)
	decimals := p.Decimals + other.Decimals
	return newPrecise(integer, decimals)
}

func (p *PreciseStruct) Div(other *PreciseStruct, precision2 ...int) *PreciseStruct {
	precision := 18
	if len(precision2) > 0 {
		precision = precision2[0]
	}
	distance := precision - p.Decimals + other.Decimals
	var numerator *big.Int

	if distance == 0 {
		numerator = p.integer
	} else if distance < 0 {
		exponent := precisePow10(-distance)
		// Quo truncates toward zero, matching JS BigInt division (big.Int.Div is Euclidean and rounds toward -inf for negatives)
		numerator = new(big.Int).Quo(p.integer, exponent)
	} else {
		exponent := precisePow10(distance)
		numerator = new(big.Int).Mul(p.integer, exponent)
	}
	result := new(big.Int).Quo(numerator, other.integer)
	return newPrecise(result, precision)
}

func (p *PreciseStruct) Add(other *PreciseStruct) *PreciseStruct {
	if p.Decimals == other.Decimals {
		integerResult := new(big.Int).Add(p.integer, other.integer)
		return newPrecise(integerResult, p.Decimals)
	} else {
		var smaller, bigger *PreciseStruct
		if p.Decimals < other.Decimals {
			smaller = p
			bigger = other
		} else {
			smaller = other
			bigger = p
		}
		exponent := bigger.Decimals - smaller.Decimals
		normalized := new(big.Int).Mul(smaller.integer, precisePow10(exponent))
		result := new(big.Int).Add(normalized, bigger.integer)
		return newPrecise(result, bigger.Decimals)
	}
}

func (p *PreciseStruct) Mod(other *PreciseStruct) *PreciseStruct {
	rationizerNumerator := int(math.Max(float64(-p.Decimals+other.Decimals), 0))
	numerator := new(big.Int).Mul(p.integer, precisePow10(rationizerNumerator))
	rationizerDenominator := int(math.Max(float64(-other.Decimals+p.Decimals), 0))
	denominator := new(big.Int).Mul(other.integer, precisePow10(rationizerDenominator))
	result := new(big.Int).Mod(numerator, denominator)
	return newPrecise(result, rationizerDenominator+other.Decimals)
}

func (p *PreciseStruct) Sub(other *PreciseStruct) *PreciseStruct {
	negative := newPrecise(new(big.Int).Neg(other.integer), other.Decimals)
	return p.Add(negative)
}

func (p *PreciseStruct) Or(other *PreciseStruct) *PreciseStruct {
	integer := new(big.Int).Or(p.integer, other.integer)
	decimals := p.Decimals + other.Decimals
	return newPrecise(integer, decimals)
}

func (p *PreciseStruct) Neg() *PreciseStruct {
	return newPrecise(new(big.Int).Neg(p.integer), p.Decimals)
}

func (p *PreciseStruct) Min(other *PreciseStruct) *PreciseStruct {
	if p.Lt(other) {
		return p
	}
	return other
}

func (p *PreciseStruct) Max(other *PreciseStruct) *PreciseStruct {
	if p.Gt(other) {
		return p
	}
	return other
}

func (p *PreciseStruct) Gt(other *PreciseStruct) bool {
	sum := p.Sub(other)
	return sum.integer.Cmp(big.NewInt(0)) > 0
}

func (p *PreciseStruct) Ge(other *PreciseStruct) bool {
	sum := p.Sub(other)
	return sum.integer.Cmp(big.NewInt(0)) >= 0
}

func (p *PreciseStruct) Lt(other *PreciseStruct) bool {
	return other.Gt(p)
}

func (p *PreciseStruct) Le(other *PreciseStruct) bool {
	return other.Ge(p)
}

func (p *PreciseStruct) Abs() *PreciseStruct {
	var result *big.Int
	if p.integer.Cmp(big.NewInt(0)) < 0 {
		result = new(big.Int).Mul(p.integer, big.NewInt(-1))
	} else {
		result = p.integer
	}
	return newPrecise(result, p.Decimals)
}

func (p *PreciseStruct) Reduce() *PreciseStruct {
	str := p.integer.String()
	start := len(str) - 1
	if start == 0 {
		if str == "0" {
			p.Decimals = 0
		}
		return p
	}
	i := start
	for ; i >= 0; i-- {
		if str[i] != '0' {
			break
		}
	}
	difference := int64(start - i)
	if difference == 0 {
		return p
	}
	p.Decimals -= int(difference)
	p.integer = new(big.Int)
	p.integer.SetString(str[:i+1], 10)
	return p
}

func (p *PreciseStruct) Equals(other *PreciseStruct) bool {
	p.Reduce()
	other.Reduce()
	return p.integer.Cmp(other.integer) == 0 && p.Decimals == other.Decimals
}

func (p *PreciseStruct) String() string {
	p.Reduce()
	sign := ""
	var abs *big.Int
	if p.integer.Cmp(big.NewInt(0)) < 0 {
		sign = "-"
		abs = new(big.Int).Mul(p.integer, big.NewInt(-1))
	} else {
		abs = p.integer
	}
	digits := fmt.Sprintf("%0*s", max(p.Decimals, 0), abs.String())
	index := len(digits) - p.Decimals
	if p.Decimals <= 0 {
		return sign + digits + strings.Repeat("0", -p.Decimals)
	} else if index == 0 {
		return sign + "0." + digits
	}
	return sign + digits[:index] + "." + digits[index:]
}

func preciseSingle(a any) *PreciseStruct {
	if a = derefScalar(a); a == nil {
		return nil
	}
	return NewPrecise(a.(string))
}

func precisePair(a, b any) (*PreciseStruct, *PreciseStruct) {
	a, b = derefScalar(a), derefScalar(b)
	if a == nil || b == nil {
		return nil, nil
	}
	return NewPrecise(a.(string)), NewPrecise(b.(string))
}

func StringMul(string1, string2 any) *string {
	if x, y, ok := parseSmallPair(string1, string2); ok {
		return x.mul(y).text()
	}
	pa, pb := precisePair(string1, string2)
	if pa == nil {
		return nil
	}
	res := pa.Mul(pb).String()
	return &res
}

func StringDiv(string1, string2 any, precision ...int) *string {
	if x, y, ok := parseSmallPair(string1, string2); ok {
		if y.lo == 0 {
			return nil
		}
		places := 18
		if len(precision) > 0 {
			places = precision[0]
		}
		if res, ok := x.div(y, places); ok {
			return res.text()
		}
	}
	pa, pb := precisePair(string1, string2)
	if pa == nil || pb.integer.Cmp(big.NewInt(0)) == 0 {
		return nil
	}
	res := pa.Div(pb, precision...).String()
	return &res
}

func StringSub(string1, string2 any) *string {
	if x, y, ok := parseSmallPair(string1, string2); ok {
		return x.sub(y).text()
	}
	pa, pb := precisePair(string1, string2)
	if pa == nil {
		return nil
	}
	res := pa.Sub(pb).String()
	return &res
}

// func (this *PreciseStruct) stringSub(string1, string2 any) string {
// 	return StringSub(string1, string2)
// }

func StringAdd(string1, string2 any) *string {
	if x, y, ok := parseSmallPair(string1, string2); ok {
		return x.add(y).text()
	}
	pa, pb := precisePair(string1, string2)
	if pa == nil {
		return nil
	}
	res := pa.Add(pb).String()
	return &res
}

func StringOr(string1, string2 any) *string {
	pa, pb := precisePair(string1, string2)
	if pa == nil {
		return nil
	}
	res := pa.Or(pb).String()
	return &res
}

func StringGt(a, b any) bool {
	if order, ok := compareSmall(a, b); ok {
		return order > 0
	}
	pa, pb := precisePair(a, b)
	if pa == nil {
		return false
	}
	return pa.Gt(pb)
}

func StringEq(a, b any) bool {
	if order, ok := compareSmall(a, b); ok {
		return order == 0
	}
	pa, pb := precisePair(a, b)
	if pa == nil {
		return false
	}
	return pa.Equals(pb)
}

func StringMax(a, b any) *string {
	if x, y, ok := parseSmallPair(a, b); ok {
		if x.sub(y).sign() > 0 {
			return x.text()
		}
		return y.text()
	}
	pa, pb := precisePair(a, b)
	if pa == nil {
		return nil
	}
	res := pa.Max(pb).String()
	return &res
}

func StringEquals(a, b any) bool {
	if order, ok := compareSmall(a, b); ok {
		return order == 0
	}
	pa, pb := precisePair(a, b)
	if pa == nil {
		return false
	}
	return pa.Equals(pb)
}

func StringMin(string1, string2 any) *string {
	if x, y, ok := parseSmallPair(string1, string2); ok {
		if x.sub(y).sign() < 0 {
			return x.text()
		}
		return y.text()
	}
	pa, pb := precisePair(string1, string2)
	if pa == nil {
		return nil
	}
	res := pa.Min(pb).String()
	return &res
}

func StringLt(a, b any) bool {
	if order, ok := compareSmall(a, b); ok {
		return order < 0
	}
	pa, pb := precisePair(a, b)
	if pa == nil {
		return false
	}
	return pa.Lt(pb)
}

func StringAbs(a any) *string {
	if x, ok := parseSmall(a); ok {
		x.neg = false
		return x.text()
	}
	pa := preciseSingle(a)
	if pa == nil {
		return nil
	}
	res := pa.Abs().String()
	return &res
}

func StringNeg(a any) *string {
	if x, ok := parseSmall(a); ok {
		x.neg = !x.neg
		return x.text()
	}
	pa := preciseSingle(a)
	if pa == nil {
		return nil
	}
	res := pa.Neg().String()
	return &res
}

func StringLe(a, b any) bool {
	if order, ok := compareSmall(a, b); ok {
		return order <= 0
	}
	pa, pb := precisePair(a, b)
	if pa == nil {
		return false
	}
	return pa.Le(pb)
}

func StringGe(a, b any) bool {
	if order, ok := compareSmall(a, b); ok {
		return order >= 0
	}
	pa, pb := precisePair(a, b)
	if pa == nil {
		return false
	}
	return pa.Ge(pb)
}

func StringMod(a, b any) *string {
	pa, pb := precisePair(a, b)
	if pa == nil {
		return nil
	}
	res := pa.Mod(pb).String()
	return &res
}

func (p *PreciseStruct) ToString() string {
	p.Reduce()
	// mirrors ts/src/base/Precise.ts toString: pad with zeros only when every digit is fractional
	digits := p.integer.String()
	sign := ""
	if strings.HasPrefix(digits, "-") {
		sign = "-"
		digits = digits[1:]
	}
	decimals := p.Decimals
	if decimals <= 0 {
		return sign + digits + strings.Repeat("0", -decimals)
	}
	if len(digits) <= decimals {
		return sign + "0." + strings.Repeat("0", decimals-len(digits)) + digits
	}
	index := len(digits) - decimals
	return sign + digits[:index] + "." + digits[index:]
}

// wrappers

func (e *PreciseStruct) StringMul(string1, string2 any) *string {
	return StringMul(string1, string2)
}

func (e *PreciseStruct) StringDiv(string1, string2 any, precision ...int) *string {
	return StringDiv(string1, string2, precision...)
}

func (e *PreciseStruct) StringSub(string1, string2 any) *string {
	return StringSub(string1, string2)
}

func (e *PreciseStruct) StringAdd(string1, string2 any) *string {
	return StringAdd(string1, string2)
}

func (e *PreciseStruct) StringOr(string1, string2 any) *string {
	return StringOr(string1, string2)
}

func (e *PreciseStruct) StringGt(a, b any) bool {
	return StringGt(a, b)
}

func (e *PreciseStruct) StringEq(a, b any) bool {
	return StringEq(a, b)
}

func (e *PreciseStruct) StringMax(a, b any) *string {
	return StringMax(a, b)
}

func (e *PreciseStruct) StringEquals(a, b any) bool {
	return StringEquals(a, b)
}

func (e *PreciseStruct) StringMin(string1, string2 any) *string {
	return StringMin(string1, string2)
}

func (e *PreciseStruct) StringLt(a, b any) bool {
	return StringLt(a, b)
}

func (e *PreciseStruct) StringAbs(a any) *string {
	return StringAbs(a)
}

func (e *PreciseStruct) StringNeg(a any) *string {
	return StringNeg(a)
}

func (e *PreciseStruct) StringLe(a, b any) bool {
	return StringLe(a, b)
}

func (e *PreciseStruct) StringGe(a, b any) bool {
	return StringGe(a, b)
}

func (e *PreciseStruct) StringMod(a, b any) *string {
	return StringMod(a, b)
}
