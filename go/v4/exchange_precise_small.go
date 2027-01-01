package ccxt

import "math/bits"

// smallDecimal is (hi:lo) / 10^decimals, an unsigned 128-bit integer with a sign.
// Decimals of up to 18 digits, so nearly every price and amount, are computed on
// it without allocating; anything else takes the big.Int path of PreciseStruct.
type smallDecimal struct {
	hi, lo   uint64
	decimals int
	neg      bool
}

// maxSmallDigits keeps an aligned or multiplied pair below 10^36, which fits 128 bits
const maxSmallDigits = 18

var smallPow10 = [...]uint64{1, 1e1, 1e2, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e11, 1e12, 1e13, 1e14, 1e15, 1e16, 1e17, 1e18, 1e19}

// parseSmall reads [-]digits[.digits]; false means the big.Int path has to decide,
// also for absent, malformed or non-string operands
func parseSmall(operand any) (d smallDecimal, ok bool) {
	var s string
	switch v := operand.(type) {
	case string:
		s = v
	case *string:
		if v == nil {
			return d, false
		}
		s = *v
	default:
		return d, false
	}
	if s != "" && s[0] == '-' {
		d.neg = true
		s = s[1:]
	}
	if len(s) > maxSmallDigits+1 {
		return d, false
	}
	digits := len(s)
	for i := 0; i < len(s); i++ {
		if c := s[i]; c >= '0' && c <= '9' {
			d.lo = d.lo*10 + uint64(c-'0')
		} else if c == '.' && digits == len(s) {
			d.decimals = len(s) - i - 1
			digits--
		} else {
			return d, false
		}
	}
	d.neg = d.neg && d.lo != 0
	return d, digits > 0 && digits <= maxSmallDigits
}

func parseSmallPair(a, b any) (x, y smallDecimal, ok bool) {
	if x, ok = parseSmall(a); ok {
		y, ok = parseSmall(b)
	}
	return x, y, ok
}

// scaled multiplies the integer by 10^n, false on overflow
func (d smallDecimal) scaled(n int) (smallDecimal, bool) {
	d.decimals += n
	for n > 0 {
		step := min(n, len(smallPow10)-1)
		carry, lo := bits.Mul64(d.lo, smallPow10[step])
		over, hi := bits.Mul64(d.hi, smallPow10[step])
		hi, c := bits.Add64(hi, carry, 0)
		if over != 0 || c != 0 {
			return d, false
		}
		d.hi, d.lo = hi, lo
		n -= step
	}
	return d, true
}

func alignSmall(a, b smallDecimal) (smallDecimal, smallDecimal) {
	if a.decimals < b.decimals {
		a, _ = a.scaled(b.decimals - a.decimals)
	} else {
		b, _ = b.scaled(a.decimals - b.decimals)
	}
	return a, b
}

func (d smallDecimal) add(other smallDecimal) smallDecimal {
	a, b := alignSmall(d, other)
	var carry uint64
	if a.neg == b.neg {
		a.lo, carry = bits.Add64(a.lo, b.lo, 0)
		a.hi, _ = bits.Add64(a.hi, b.hi, carry)
		return a
	}
	if a.hi < b.hi || (a.hi == b.hi && a.lo < b.lo) {
		a, b = b, a
	}
	a.lo, carry = bits.Sub64(a.lo, b.lo, 0)
	a.hi, _ = bits.Sub64(a.hi, b.hi, carry)
	return a
}

func (d smallDecimal) sub(other smallDecimal) smallDecimal {
	other.neg = !other.neg
	return d.add(other)
}

func (d smallDecimal) sign() int {
	if d.hi|d.lo == 0 {
		return 0
	}
	if d.neg {
		return -1
	}
	return 1
}

func (d smallDecimal) mul(other smallDecimal) smallDecimal {
	hi, lo := bits.Mul64(d.lo, other.lo)
	return smallDecimal{hi, lo, d.decimals + other.decimals, d.neg != other.neg}
}

// div truncates toward zero; other must not be zero
func (d smallDecimal) div(other smallDecimal, precision int) (smallDecimal, bool) {
	distance := precision - d.decimals + other.decimals
	if distance < 0 {
		return d, false
	}
	n, ok := d.scaled(distance)
	if !ok {
		return d, false
	}
	hi := n.hi / other.lo
	lo, _ := bits.Div64(n.hi%other.lo, n.lo, other.lo)
	return smallDecimal{hi, lo, precision, d.neg != other.neg}, true
}

// text formats like PreciseStruct.String: no exponent, no trailing zeros, no negative zero
func (d smallDecimal) text() *string {
	res := "0"
	if d.sign() == 0 {
		return &res
	}
	var buffer [64]byte // div yields at most 56 decimals for a non-zero result
	pos := len(buffer)
	for i := d.decimals; i < 0; i++ {
		pos--
		buffer[pos] = '0'
	}
	// digits from the right, up to and including the units
	for i := 0; d.hi|d.lo != 0 || i <= d.decimals; i++ {
		var digit uint64
		if d.hi == 0 {
			d.lo, digit = d.lo/10, d.lo%10
		} else {
			rest := d.hi % 10
			d.hi /= 10
			d.lo, digit = bits.Div64(rest, d.lo, 10)
		}
		if i == d.decimals && pos < len(buffer) {
			pos--
			buffer[pos] = '.'
		}
		if digit != 0 || pos < len(buffer) || i >= d.decimals {
			pos--
			buffer[pos] = byte('0' + digit)
		}
	}
	if d.neg {
		pos--
		buffer[pos] = '-'
	}
	res = string(buffer[pos:])
	return &res
}

// compareSmall returns the sign of a - b, false when an operand is not small
func compareSmall(a, b any) (int, bool) {
	x, y, ok := parseSmallPair(a, b)
	if !ok {
		return 0, false
	}
	return x.sub(y).sign(), true
}
