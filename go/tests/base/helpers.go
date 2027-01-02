package base

import "fmt"

const (
	TRUNCATE   = 0
	ROUND      = 1
	ROUND_UP   = 2
	ROUND_DOWN = 3
)

var (
	DECIMAL_PLACES     = 2
	SIGNIFICANT_DIGITS = 3
	TICK_SIZE          = 4
	NO_PADDING         = 5
	PAD_WITH_ZERO      = 6
)

func assert(condition bool, message2 ...any) { Assert(condition, message2...) }

func Assert(condition bool, message2 ...any) {
	if condition {
		return
	}
	if msg := fmt.Sprint(message2...); msg != "" {
		panic("Assertion failed: " + msg)
	}
	panic("Assertion failed")
}
