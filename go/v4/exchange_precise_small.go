package ccxt

import (
	"math/bits"
	"strings"
)

// smallDecimal is (hi:lo) / 10^decimals, an unsigned 128-bit integer with a sign.
// Decimals up to 19 significant digits and 19 fractional places compute without
// allocating; anything else falls back to PreciseStruct.
type smallDecimal struct {
	hi, lo   uint64
	decimals int
	neg      bool
}

// maxSmallDigits keeps any aligned sum or product below 10^38 < 2^128
const maxSmallDigits = 19

var smallPow10 = [...]uint64{1, 1e1, 1e2, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e11, 1e12, 1e13, 1e14, 1e15, 1e16, 1e17, 1e18, 1e19}

const smallDigits100 = "0001020304050607080910111213141516171819" +
	"2021222324252627282930313233343536373839" +
	"4041424344454647484950515253545556575859" +
	"6061626364656667686970717273747576777879" +
	"8081828384858687888990919293949596979899"

// trimSmall strips leading zeros and (when a decimal point is present) trailing
// fractional zeros so inputs over maxSmallDigits bytes can still use smallDecimal
func trimSmall(s string) (trimmed string, hasDigit, ok bool) {
	for s != "" && s[0] == '0' {
		hasDigit = true
		s = s[1:]
	}
	if len(s) <= maxSmallDigits {
		return s, hasDigit, true
	}
	dot := strings.IndexByte(s, '.')
	if dot < 0 {
		return "", false, false
	}
	for len(s) > dot+1 && s[len(s)-1] == '0' {
		hasDigit = true
		s = s[:len(s)-1]
	}
	if len(s) > maxSmallDigits+1 {
		return "", false, false
	}
	return s, hasDigit, true
}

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
	hasDigit := false
	if len(s) > maxSmallDigits {
		s, hasDigit, ok = trimSmall(s)
		if !ok {
			return d, false
		}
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
	if d.lo == 0 {
		d.neg = false
		d.decimals = 0
	}
	return d, digits > 0 || hasDigit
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
	if d.hi|d.lo == 0 {
		return d, true
	}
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

// alignSmall requires parsed operands (hi == 0, 0 <= decimals <= maxSmallDigits)
func alignSmall(a, b smallDecimal) (smallDecimal, smallDecimal) {
	if a.decimals < b.decimals {
		a.hi, a.lo = bits.Mul64(a.lo, smallPow10[b.decimals-a.decimals])
		a.decimals = b.decimals
	} else if a.decimals > b.decimals {
		b.hi, b.lo = bits.Mul64(b.lo, smallPow10[a.decimals-b.decimals])
		b.decimals = a.decimals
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
	if d.lo == 0 {
		return smallDecimal{}, true
	}
	distance := precision - d.decimals + other.decimals
	if distance < 0 {
		if distance <= -len(smallPow10) {
			return smallDecimal{}, true
		}
		return smallDecimal{0, (d.lo / smallPow10[-distance]) / other.lo, precision, d.neg != other.neg}, true
	}
	var n smallDecimal
	if distance < len(smallPow10) {
		n.hi, n.lo = bits.Mul64(d.lo, smallPow10[distance])
	} else {
		var ok bool
		n, ok = d.scaled(distance)
		if !ok {
			return d, false
		}
	}
	var hi, lo uint64
	if n.hi < other.lo {
		lo, _ = bits.Div64(n.hi, n.lo, other.lo)
	} else {
		hi = n.hi / other.lo
		lo, _ = bits.Div64(n.hi%other.lo, n.lo, other.lo)
	}
	return smallDecimal{hi, lo, precision, d.neg != other.neg}, true
}

// mod computes Euclidean remainder in [0, |other|), matching big.Int.Mod; other must not be zero
func (d smallDecimal) mod(other smallDecimal) smallDecimal {
	a, b := alignSmall(d, other)
	if b.hi == 0 {
		remHi := a.hi
		if remHi >= b.lo {
			remHi %= b.lo
		}
		_, rem := bits.Div64(remHi, a.lo, b.lo)
		if a.neg && rem != 0 {
			rem = b.lo - rem
		}
		return smallDecimal{0, rem, a.decimals, false}
	}
	// b was scaled past 2^64, so a was not scaled (a.hi == 0) and |a| < |b|
	if !a.neg || a.lo == 0 {
		return smallDecimal{0, a.lo, a.decimals, false}
	}
	lo, borrow := bits.Sub64(b.lo, a.lo, 0)
	return smallDecimal{b.hi - borrow, lo, a.decimals, false}
}

// text formats like PreciseStruct.String: no exponent, no trailing zeros, no negative zero
func (d smallDecimal) text() *string {
	res := "0"
	if d.hi|d.lo == 0 {
		return &res
	}
	var buf [64]byte // max non-zero output is 60 bytes ("-0." + 57 decimals)
	end := len(buf)
	pos := end
	if d.decimals < 0 {
		for i := d.decimals; i < 0; i++ {
			pos--
			buf[pos] = '0'
		}
	}
	for d.hi != 0 {
		var qHi, qLo, rem uint64
		if d.hi < 1e18 {
			qLo, rem = bits.Div64(d.hi, d.lo, 1e18)
		} else {
			qHi = d.hi / 1e18
			qLo, rem = bits.Div64(d.hi%1e18, d.lo, 1e18)
		}
		for i := 0; i < 9; i++ {
			q := rem / 100
			r := (rem - q*100) * 2
			pos -= 2
			buf[pos] = smallDigits100[r]
			buf[pos+1] = smallDigits100[r+1]
			rem = q
		}
		d.hi, d.lo = qHi, qLo
	}
	v := d.lo
	for v >= 100 {
		q := v / 100
		r := (v - q*100) * 2
		pos -= 2
		buf[pos] = smallDigits100[r]
		buf[pos+1] = smallDigits100[r+1]
		v = q
	}
	if v < 10 {
		pos--
		buf[pos] = byte('0' + v)
	} else {
		r := v * 2
		pos -= 2
		buf[pos] = smallDigits100[r]
		buf[pos+1] = smallDigits100[r+1]
	}
	if d.decimals > 0 {
		for d.decimals > 0 && buf[end-1] == '0' {
			end--
			d.decimals--
		}
		if d.decimals > 0 {
			n := end - pos
			if d.decimals < n {
				intLen := n - d.decimals
				copy(buf[pos-1:], buf[pos:pos+intLen])
				pos--
				buf[pos+intLen] = '.'
			} else {
				for i := n; i < d.decimals; i++ {
					pos--
					buf[pos] = '0'
				}
				pos -= 2
				buf[pos] = '0'
				buf[pos+1] = '.'
			}
		}
	}
	if d.neg {
		pos--
		buf[pos] = '-'
	}
	res = string(buf[pos:end])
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
