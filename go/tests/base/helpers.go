package base

import "fmt"

const (
	TRUNCATE   = 0
	ROUND      = 1
	ROUND_UP   = 2
	ROUND_DOWN = 3
	// DECIMAL_PLACES     = 2
	// SIGNIFICANT_DIGITS = 3
	// TICK_SIZE          = 4
	// NO_PADDING         = 5
	// PAD_WITH_ZERO      = 6
)

var DECIMAL_PLACES int = 2
var SIGNIFICANT_DIGITS int = 3
var TICK_SIZE int = 4
var NO_PADDING = 5
var PAD_WITH_ZERO = 6

// support two arg signature
func assert(condition bool, message2 ...any) {
	Assert(condition, message2...)
}

func Assert(condition bool, message2 ...any) {

	// Convert the message to string
	message := ""
	if len(message2) > 0 {
		message = fmt.Sprint(message2...)
	}

	// If condition is false, throw an error with the message
	if !condition {
		errorMessage := "Assertion failed"
		if message != "" {
			errorMessage += ": " + message
		}
		panic(errorMessage)
	}
}
