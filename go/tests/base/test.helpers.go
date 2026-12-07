package base

import (
	"reflect"

	ccxt "github.com/ccxt/ccxt/go/v4"
)

func IsEqual(a, b interface{}) bool {
	for _, dst := range []*interface{}{&a, &b} {
		for *dst != nil {
			rv := reflect.ValueOf(*dst)
			if rv.Kind() == reflect.Ptr {
				if rv.IsNil() {
					*dst = nil
					break
				}
				if rv.Elem().Kind() == reflect.Struct {
					break
				}
				*dst = rv.Elem().Interface()
				continue
			}
			if (rv.Kind() == reflect.Map || rv.Kind() == reflect.Slice) && rv.IsNil() {
				*dst = nil
			}
			break
		}
	}
	if a == nil && b == nil {
		return true
	}
	if (a == true && b == false) || (a == false && b == true) {
		return false
	}
	if (a == true && b == true) || (a == false && b == false) {
		return true
	}
	switch aVal := a.(type) {
	case int:
		switch bVal := b.(type) {
		case int:
			return aVal == bVal
		case int64:
			return int64(aVal) == bVal
		case float64:
			return float64(aVal) == bVal
		}
	case uint8:
		switch bVal := b.(type) {
		case uint8:
			return aVal == bVal
		case int64:
			return int64(aVal) == bVal
		case float64:
			return float64(aVal) == bVal
		}
	case int64:
		switch bVal := b.(type) {
		case int:
			return aVal == int64(bVal)
		case int64:
			return aVal == bVal
		case float64:
			return float64(aVal) == bVal
		}
	case float64:
		switch bVal := b.(type) {
		case int:
			return aVal == float64(bVal)
		case int64:
			return aVal == float64(bVal)
		case float64:
			return aVal == bVal
		}
	case string:
		if bVal, ok := b.(string); ok {
			return aVal == bVal
		}
	}
	return false
}

func ReturnPanicError[T any](ch chan ccxt.AsyncResult[T]) {
	// recover() only stops a panic when called directly by the deferred function,
	// so this cannot delegate to ccxt.ReturnPanicError
	if r := recover(); r != nil {
		if r != "break" {
			ch <- ccxt.AsyncResult[T]{Err: ccxt.RecoveredError(r)}
		}
	}
}

func DerefScalar(v any) any {
	switch p := v.(type) {
	case *string:
		if p == nil {
			return nil
		}
		return *p
	case *int64:
		if p == nil {
			return nil
		}
		return *p
	case *float64:
		if p == nil {
			return nil
		}
		return *p
	case *bool:
		if p == nil {
			return nil
		}
		return *p
	case *int:
		if p == nil {
			return nil
		}
		return *p
	case *[]string:
		if p == nil {
			return nil
		}
		return *p
	case *[]any:
		if p == nil {
			return nil
		}
		return *p
	case *map[string]any:
		if p == nil {
			return nil
		}
		return *p
	case *any:
		if p == nil {
			return nil
		}
		return DerefScalar(*p)
	case map[string]any:
		if p == nil {
			return nil
		}
	case []any:
		if p == nil {
			return nil
		}
	case []string:
		if p == nil {
			return nil
		}
	}
	return v
}
