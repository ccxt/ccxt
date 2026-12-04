package base

import (
	"fmt"
	"math"
	"reflect"
	"strconv"

	ccxt "github.com/ccxt/ccxt/go/v4"
)

func EvalTruthy(val interface{}) bool {
	val = DerefScalar(val)
	if val == nil {
		return false
	}
	switch v := val.(type) {
	case int:
		return v != 0
	case int32:
		return v != 0
	case int64:
		return v != 0
	case uint:
		return v != 0
	case uint32:
		return v != 0
	case uint64:
		return v != 0
	case float32:
		return v != 0 && v == v
	case float64:
		return v != 0 && v == v
	case string:
		return v != ""
	case bool:
		return v
	case []any:
		return len(v) > 0
	case map[string]any:
		return len(v) > 0
	case []string:
		return len(v) > 0
	case []int64:
		return len(v) > 0
	case []float64:
		return len(v) > 0
	case []bool:
		return len(v) > 0
	case []int:
		return len(v) > 0
	default:
		return true
	}
}

func GetArrayLength(value interface{}) int {
	value = DerefScalar(value)
	if value == nil {
		return 0
	}
	switch v := value.(type) {
	case [][]any:
		return len(v)
	case []any:
		return len(v)
	case []string:
		return len(v)
	case []int64:
		return len(v)
	case []float64:
		return len(v)
	case []bool:
		return len(v)
	case []int:
		return len(v)
	case []map[string]any:
		return len(v)
	case string:
		return len(v)
	case ccxt.IOrderBookSide:
		return v.Len()
	case ccxt.IArrayCache:
		return len(v.ToArray())
	case any:
		if array, ok := value.([]any); ok {
			return len(array)
		}
		if arrayPtr, ok := value.(*[]any); ok {
			return len(*arrayPtr)
		}
		if interfacePtr, ok := value.(*any); ok {
			if array, ok := (*interfacePtr).([]any); ok {
				return len(array)
			}
			if arrayPtr, ok := (*interfacePtr).(*[]any); ok {
				return len(*arrayPtr)
			}
		}
	default:
		if obs, ok := value.(ccxt.IOrderBookSide); ok {
			return obs.Len()
		}
		if cache, ok := value.(ccxt.IArrayCache); ok {
			return len(cache.ToArray())
		}
	}
	return 0
}

func IsEqual(a, b interface{}) bool {
	a = DerefScalar(a)
	b = DerefScalar(b)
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

// DerefScalar gives the test code the plain value behind a maybe-undefined scalar pointer:
// a nil pointer (or a typed-nil container) reads as untyped nil, a non-nil pointer as its value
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

func InOp(dict interface{}, key interface{}) bool {
	dict = DerefScalar(dict)
	key = DerefScalar(key)
	if dict == nil || key == nil {
		return false
	}
	keyStr, isString := key.(string)
	if !isString {
		return false
	}
	switch v := dict.(type) {
	case map[string]any:
		_, ok := v[keyStr]
		return ok
	case map[string]map[string]any:
		_, ok := v[keyStr]
		return ok
	case map[string]*ccxt.Future:
		_, ok := v[keyStr]
		return ok
	case map[string]*ccxt.WSClient:
		_, ok := v[keyStr]
		return ok
	case ccxt.OrderBookInterface:
		switch keyStr {
		case "asks", "bids", "timestamp", "datetime", "nonce":
			return true
		case "outcome", "outcomeId", "market":
			return v.GetValue("outcome", nil) != nil
		case "symbol":
			return v.GetValue("outcome", nil) == nil
		}
	case map[string]map[string]*ccxt.ArrayCacheByTimestamp:
		_, ok := v[keyStr]
		return ok
	case map[string]*ccxt.ArrayCacheByTimestamp:
		_, ok := v[keyStr]
		return ok
	case map[string]*ccxt.ArrayCache:
		_, ok := v[keyStr]
		return ok
	case map[string]*ccxt.ArrayCacheBySymbolBySide:
		_, ok := v[keyStr]
		return ok
	}
	return false
}

func IsBool(v interface{}) bool {
	v = DerefScalar(v)
	if v == nil {
		return false
	}
	_, ok := v.(bool)
	return ok
}

func IsString(v interface{}) bool {
	switch s := v.(type) {
	case string:
		return true
	case *string:
		return s != nil
	}
	return false
}

func IsNumber(v interface{}) bool {
	val := reflect.ValueOf(v)
	for val.Kind() == reflect.Ptr || val.Kind() == reflect.Interface {
		if val.IsNil() {
			return false
		}
		val = val.Elem()
	}
	switch val.Kind() {
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64:
		return true
	case reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64:
		return true
	case reflect.Float32, reflect.Float64:
		return true
	}
	return false
}

func IsInt(v interface{}) bool {
	v = DerefScalar(v)
	if v == nil {
		return false
	}
	switch v.(type) {
	case int, int8, int16, int32, int64, uint, uint8, uint16, uint32, uint64:
		return true
	default:
		return false
	}
}

func ToString(v interface{}) string {
	v = DerefScalar(v)
	switch v := v.(type) {
	case string:
		return v
	case int, int8, int16, int32, int64:
		return fmt.Sprintf("%d", v)
	case uint, uint8, uint16, uint32, uint64:
		return fmt.Sprintf("%d", v)
	case float32:
		convertedValue := float64(v)
		if convertedValue == math.Trunc(convertedValue) {
			return fmt.Sprintf("%d", int(convertedValue))
		}
		return fmt.Sprintf("%f", v)
	case float64:
		if v == math.Trunc(v) {
			return fmt.Sprintf("%d", int(v))
		}
		return fmt.Sprintf("%f", v)
	case bool:
		return fmt.Sprintf("%t", v)
	default:
		val := reflect.ValueOf(v)
		switch val.Kind() {
		case reflect.Map:
			result := "{"
			for _, key := range val.MapKeys() {
				result += fmt.Sprintf("%v: %v, ", ToString(key.Interface()), ToString(val.MapIndex(key).Interface()))
			}
			if len(result) > 1 {
				result = result[:len(result)-2]
			}
			result += "}"
			return result
		case reflect.Slice, reflect.Array:
			result := "["
			for i := 0; i < val.Len(); i++ {
				result += fmt.Sprintf("%v, ", ToString(val.Index(i).Interface()))
			}
			if len(result) > 1 {
				result = result[:len(result)-2]
			}
			result += "]"
			return result
		case reflect.Func:
			return fmt.Sprintf("Function: %v", val.Type().String())
		default:
			return fmt.Sprintf("%v", v)
		}
	}
}

func IsArray(v interface{}) bool {
	v = DerefScalar(v)
	if v == nil {
		return false
	}
	switch v.(type) {
	case []any, [][]any, ccxt.IOrderBookSide, []map[string]any, ccxt.ListCache, []string, []bool,
		[]int, []int8, []int16, []int32, []int64, []float32, []float64, []uint, []uint8, []uint16, []uint32, []uint64:
		return true
	default:
		return false
	}
}

func GetArg(v []interface{}, index int, def interface{}) interface{} {
	return ccxt.GetArg(v, index, def)
}

func SafeStringPtr(v any) *string {
	if s, ok := DerefScalar(v).(string); ok {
		return &s
	}
	return nil
}

func PanicOnError(msg interface{}) interface{} {
	return ccxt.PanicOnError(msg)
}

func setDefaults(p interface{}) {
	val := reflect.ValueOf(p).Elem()
	typ := val.Type()
	for i := 0; i < val.NumField(); i++ {
		field := val.Field(i)
		fieldType := typ.Field(i)
		if value, ok := fieldType.Tag.Lookup("default"); ok {
			switch field.Kind() {
			case reflect.String:
				if field.String() == "" {
					field.SetString(value)
				}
			case reflect.Int:
				if field.Int() == 0 {
					if intValue, err := strconv.Atoi(value); err == nil {
						field.SetInt(int64(intValue))
					}
				}
			}
		}
	}
}

func Print(v ...interface{}) {
	fmt.Println(v...)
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

// StructToMap normalises a unified struct (ccxt.Ticker, ...) into its map shape so the
// static asserts compare it like the stored json.
var StructToMap = ccxt.StructToMap
