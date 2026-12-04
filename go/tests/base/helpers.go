package base

import (
	"fmt"
	"reflect"
)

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
var PAD_WITH_ZERO int = 6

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

func Equals(a any, b any) bool {
	// Check if 'a' is a slice
	if reflect.TypeOf(a).Kind() == reflect.Slice {
		list1 := reflect.ValueOf(a)
		list2 := reflect.ValueOf(b)

		if list1.Len() != list2.Len() {
			return false
		}

		for i := 0; i < list1.Len(); i++ {
			item1 := list1.Index(i).Interface()
			item2 := list2.Index(i).Interface()
			// Recursive comparison
			if !Equals(item1, item2) {
				return false
			}
		}
		return true
	}

	// Check if 'a' is a map
	if reflect.TypeOf(a).Kind() == reflect.Map {
		map1 := reflect.ValueOf(a)
		map2 := reflect.ValueOf(b)

		if map1.Len() != map2.Len() {
			return false
		}

		for _, key := range map1.MapKeys() {
			value1 := map1.MapIndex(key).Interface()
			value2 := map2.MapIndex(key).Interface()
			// Check if the key exists in map2
			if !map2.MapIndex(key).IsValid() {
				return false
			}
			// Recursive comparison
			if !Equals(value1, value2) {
				return false
			}
		}
		return true
	}

	// Fallback comparison using reflect.DeepEqual for other types
	return reflect.DeepEqual(a, b)
}
