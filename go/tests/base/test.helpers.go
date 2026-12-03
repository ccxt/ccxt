package base

import (
	"encoding/json"
	"fmt"
	"math"
	"reflect"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"

	ccxt "github.com/ccxt/ccxt/go/v4"
)

// snapshotOrderBook serves reads of a live orderbook from one consistent
// frozen view so that assertions in generated test code never see data a ws
// goroutine is concurrently mutating, and never mix two moments across keys.
// In js, python and php the runtime cannot mutate the book during a
// synchronous assertion, Go can, so the test lane snapshots at this boundary.
// The snapshot struct replicates the ccxt orderbook structure field for
// field, asks, bids, timestamp, datetime, nonce, symbol and the prediction
// identity, filled from one ToMap call. Cached briefly
// per book, so one assertion cycle sees one moment and the next watch loop
// iteration gets a fresh view.
type bookSnapshot struct {
	Asks      [][]interface{}
	Bids      [][]interface{}
	Timestamp interface{}
	Datetime  interface{}
	Nonce     interface{}
	Symbol    interface{}
	// prediction identity, nil on regular books
	Outcome   interface{}
	OutcomeId interface{}
	Market    interface{}
}

type bookSnapshotEntry struct {
	snap bookSnapshot
	at   time.Time
}

func newBookSnapshot(book ccxt.OrderBookInterface) bookSnapshot {
	// one ToMap call captures the whole book, both sides copied lock
	// correct back to back together with the scalars
	m := book.ToMap()
	asks, _ := m["asks"].([][]interface{})
	bids, _ := m["bids"].([][]interface{})
	return bookSnapshot{
		Asks:      asks,
		Bids:      bids,
		Timestamp: m["timestamp"],
		Datetime:  m["datetime"],
		Nonce:     m["nonce"],
		Symbol:    m["symbol"],
		Outcome:   m["outcome"],
		OutcomeId: m["outcomeId"],
		Market:    m["market"],
	}
}

var bookSnapshotMutex sync.Mutex
var bookSnapshots = map[interface{}]bookSnapshotEntry{}

// one assertion cycle over a book completes well within the ttl, while
// consecutive watch loop iterations are network spaced and get a fresh view
const bookSnapshotTtl = 50 * time.Millisecond
const bookSnapshotPrune = time.Second

func snapshotOrderBook(collection interface{}, key interface{}, value interface{}) interface{} {
	book, isBook := collection.(ccxt.OrderBookInterface)
	if !isBook {
		return value
	}
	k, isString := key.(string)
	if !isString {
		return value
	}
	now := time.Now()
	bookSnapshotMutex.Lock()
	defer bookSnapshotMutex.Unlock()
	for cached, entry := range bookSnapshots {
		if now.Sub(entry.at) > bookSnapshotPrune {
			delete(bookSnapshots, cached)
		}
	}
	entry, found := bookSnapshots[collection]
	if !found || now.Sub(entry.at) > bookSnapshotTtl {
		entry = bookSnapshotEntry{snap: newBookSnapshot(book), at: now}
		bookSnapshots[collection] = entry
	}
	switch k {
	case "asks":
		return entry.snap.Asks
	case "bids":
		return entry.snap.Bids
	case "timestamp":
		return entry.snap.Timestamp
	case "datetime":
		return entry.snap.Datetime
	case "nonce":
		return entry.snap.Nonce
	case "symbol":
		return entry.snap.Symbol
	case "outcome":
		return entry.snap.Outcome
	case "outcomeId":
		return entry.snap.OutcomeId
	case "market":
		return entry.snap.Market
	}
	return value
}

func SafeValue(obj interface{}, key interface{}, defaultValue interface{}) interface{} {
	return snapshotOrderBook(obj, key, ccxt.SafeValue(obj, key, defaultValue))
}

func Add(a interface{}, b interface{}) interface{} {
	a = DerefScalar(a)
	b = DerefScalar(b)
	if (a == nil) || (b == nil) {
		return nil
	}
	switch aType := a.(type) {
	case int:
		if bType, ok := b.(int); ok {
			return aType + bType
		}
		aFloat := float64(aType)
		bFloat := math.NaN()
		if f, err := ccxt.ToSafeFloat(b); err == nil {
			bFloat = f
		}
		res := aFloat + bFloat
		if res == math.Trunc(res) {
			return int64(res)
		}
		return res
	case int64:
		if bType, ok := b.(int64); ok {
			return aType + bType
		}
		aFloat := float64(aType)
		bFloat := math.NaN()
		if f, err := ccxt.ToSafeFloat(b); err == nil {
			bFloat = f
		}
		res := aFloat + bFloat
		if res == math.Trunc(res) {
			return int64(res)
		}
		return res
	case float64:
		bType := math.NaN()
		if f, err := ccxt.ToSafeFloat(b); err == nil {
			bType = f
		}
		res := aType + bType
		if res == math.Trunc(res) {
			return int64(res)
		}
		return res
	case string:
		if bType, ok := b.(string); ok {
			return aType + bType
		}
	}
	return nil
}

func IsTrue(a interface{}) bool {
	return EvalTruthy(a)
}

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

func IsInteger(value interface{}) bool {
	value = DerefScalar(value)
	switch v := value.(type) {
	case int, int8, int16, int32, int64:
		return true
	case uint, uint8, uint16, uint32, uint64:
		return true
	case float32:
		return float64(v) == math.Trunc(float64(v))
	case float64:
		return v == math.Trunc(v)
	default:
		return false
	}
}

func getValue(collection any, key any) any {
	collection = DerefScalar(collection)
	key = DerefScalar(key)
	if collection == nil || key == nil {
		return nil
	}
	keyNum := -1
	keyStr, isStr := key.(string)
	if !isStr {
		switch k := key.(type) {
		case int:
			keyNum = k
		case int64:
			keyNum = int(k)
		case float64:
			keyNum = int(int64(k))
		case int32:
			keyNum = int(k)
		case int16:
			keyNum = int(k)
		case int8:
			keyNum = int(k)
		case uint:
			keyNum = int(k)
		case uint32:
			keyNum = int(k)
		case uint16:
			keyNum = int(k)
		case uint8:
			keyNum = int(k)
		case float32:
			keyNum = int(int64(k))
		default:
			return nil
		}
	}
	switch v := collection.(type) {
	case map[string]any:
		if !isStr {
			return nil
		}
		if val, ok := v[keyStr]; ok {
			return val
		}
	case map[string]*ccxt.Future:
		if future, ok := v[keyStr]; isStr && ok && future != nil {
			return future
		}
	case map[string]map[string]any:
		if !isStr {
			return nil
		}
		if val, ok := v[keyStr]; ok {
			return val
		}
	case []any:
		if keyNum >= 0 && keyNum < len(v) {
			return v[keyNum]
		}
	case []string:
		if keyNum >= 0 && keyNum < len(v) {
			return v[keyNum]
		}
	case []int64:
		if keyNum >= 0 && keyNum < len(v) {
			return v[keyNum]
		}
	case []float64:
		if keyNum >= 0 && keyNum < len(v) {
			return v[keyNum]
		}
	case []bool:
		if keyNum >= 0 && keyNum < len(v) {
			return v[keyNum]
		}
	case []int:
		if keyNum >= 0 && keyNum < len(v) {
			return v[keyNum]
		}
	case string:
		if keyNum >= 0 && keyNum < len(v) {
			return string(v[keyNum])
		}
	case map[string]map[string]*ccxt.ArrayCacheByTimestamp:
		if keyStr != "" {
			if innerMap, ok := v[keyStr]; ok {
				return innerMap
			}
		}
	case map[string]*ccxt.ArrayCacheByTimestamp:
		if keyStr != "" {
			if val, ok := v[keyStr]; ok {
				return val
			}
		}
	case map[string]*ccxt.ArrayCache:
		if keyStr != "" {
			if val, ok := v[keyStr]; ok {
				return val
			}
		}
	case map[string]*ccxt.ArrayCacheBySymbolBySide:
		if keyStr != "" {
			if val, ok := v[keyStr]; ok {
				return val
			}
		}
	default:
		if obs, ok := collection.(ccxt.IOrderBookSide); ok {
			return (obs.GetData())[keyNum]
		}
		if cache, ok := collection.(ccxt.IArrayCache); ok {
			data := cache.ToArray()
			if keyNum >= 0 && keyNum < len(data) {
				return data[keyNum]
			}
			return nil
		}
	}
	reflectValue := reflect.ValueOf(collection)
	if reflectValue.Kind() == reflect.Ptr {
		reflectValue = reflectValue.Elem()
	}
	if reflectValue.Kind() == reflect.Struct {
		stringKey := key.(string)
		stringKeyCapitalized := ccxt.Capitalize(stringKey)
		if fieldCapitalized := reflectValue.FieldByName(stringKeyCapitalized); fieldCapitalized.IsValid() {
			return fieldCapitalized.Interface()
		}
		if field := reflectValue.FieldByName(stringKey); field.IsValid() {
			return field.Interface()
		}
		return nil
	}
	switch reflectValue.Kind() {
	case reflect.Slice, reflect.Array:
		index := keyNum
		if isStr {
			parsed, err := strconv.ParseInt(keyStr, 10, 64)
			if err != nil {
				return nil
			}
			index = int(parsed)
		}
		if index < 0 || index >= reflectValue.Len() {
			return nil
		}
		return reflectValue.Index(index).Interface()
	case reflect.Map:
		keyStr, ok := key.(string)
		if !ok {
			return nil
		}
		reflectKeyValue := reflect.ValueOf(keyStr)
		if reflectValue.MapIndex(reflectKeyValue).IsValid() {
			return reflectValue.MapIndex(reflectKeyValue).Interface()
		}
		return nil
	default:
		return nil
	}
}

func GetValue(collection interface{}, key interface{}) interface{} {
	return snapshotOrderBook(collection, key, DerefScalar(getValue(collection, key)))
}

func Multiply(a, b interface{}) interface{} {
	a = DerefScalar(a)
	b = DerefScalar(b)
	if a == nil || b == nil {
		return nil
	}
	aVal := reflect.ValueOf(a)
	bVal := reflect.ValueOf(b)
	if !aVal.IsValid() || !bVal.IsValid() || !aVal.Type().ConvertibleTo(bVal.Type()) {
		return nil
	}
	aValConverted := aVal.Convert(bVal.Type())
	switch bVal.Kind() {
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64:
		return aValConverted.Int() * bVal.Int()
	case reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64:
		return aValConverted.Uint() * bVal.Uint()
	case reflect.Float32, reflect.Float64:
		res := ToFloat64(a) * ToFloat64(b)
		if IsInteger(res) {
			return int64(res)
		}
		return res
	default:
		return nil
	}
}

func Divide(a, b interface{}) interface{} {
	a = DerefScalar(a)
	b = DerefScalar(b)
	if a == nil || b == nil {
		return nil
	}
	aVal := reflect.ValueOf(a)
	bVal := reflect.ValueOf(b)
	if !aVal.IsValid() || !bVal.IsValid() || !aVal.Type().ConvertibleTo(bVal.Type()) {
		return nil
	}
	switch bVal.Kind() {
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64,
		reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64,
		reflect.Float32, reflect.Float64:
		aFloat := aVal.Convert(reflect.TypeOf(float64(0))).Float()
		bFloat := bVal.Convert(reflect.TypeOf(float64(0))).Float()
		if bFloat == 0.0 {
			return nil
		}
		res := aFloat / bFloat
		if IsInteger(res) {
			return int64(res)
		}
		return res
	default:
		return nil
	}
}

func Subtract(a, b interface{}) interface{} {
	a = DerefScalar(a)
	b = DerefScalar(b)
	if a == nil || b == nil {
		return nil
	}
	res := ToFloat64(a) - ToFloat64(b)
	if IsInteger(res) {
		return int64(res)
	}
	return res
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

func IsGreaterThan(a, b interface{}) bool {
	a = DerefScalar(a)
	b = DerefScalar(b)
	if a != nil && b == nil {
		return true
	}
	if a == nil || b == nil {
		return false
	}
	switch aVal := a.(type) {
	case int:
		switch bVal := b.(type) {
		case int:
			return aVal > bVal
		case int64:
			return int64(aVal) > bVal
		case float64:
			return float64(aVal) > bVal
		}
	case int64:
		switch bVal := b.(type) {
		case int:
			return aVal > int64(bVal)
		case int64:
			return aVal > bVal
		case float64:
			return float64(aVal) > bVal
		}
	case float64:
		switch bVal := b.(type) {
		case int:
			return aVal > float64(bVal)
		case int64:
			return aVal > float64(bVal)
		case float64:
			return aVal > bVal
		}
	}
	return false
}

func IsLessThan(a, b interface{}) bool {
	return !IsGreaterThan(a, b) && !IsEqual(a, b)
}

func IsGreaterThanOrEqual(a, b interface{}) bool {
	return IsGreaterThan(a, b) || IsEqual(a, b)
}

func IsLessThanOrEqual(a, b interface{}) bool {
	return IsLessThan(a, b) || IsEqual(a, b)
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

func ToFloat64(v interface{}) float64 {
	v = DerefScalar(v)
	var result float64 = math.NaN()
	val := reflect.ValueOf(v)
	switch val.Kind() {
	case reflect.Int, reflect.Int64:
		result = float64(val.Int())
	case reflect.Float64:
		result = val.Float()
	case reflect.String:
		result, err := strconv.ParseFloat(val.String(), 64)
		if err == nil {
			return result
		}
		result = math.NaN()
	}
	return result
}

func AppendToArray(slicePtr *interface{}, element interface{}) {
	if list, ok := (*slicePtr).([]interface{}); ok {
		*slicePtr = append(list, element)
	}
}

func AddElementToObject(arrayOrDict interface{}, stringOrInt interface{}, value interface{}) {
	stringOrInt = DerefScalar(stringOrInt)
	isUndefined := value == nil
	value = DerefScalar(value)
	switch obj := arrayOrDict.(type) {
	case []string:
		if index, ok := stringOrInt.(int); ok && index >= 0 && index < len(obj) {
			obj[index] = fmt.Sprintf("%v", value)
		}
	case []int:
		if index, ok := stringOrInt.(int); ok && index >= 0 && index < len(obj) {
			if v, ok := value.(int); ok {
				obj[index] = v
			}
		}
	case []any:
		if index, ok := stringOrInt.(int); ok && index >= 0 && index < len(obj) {
			obj[index] = value
		}
	case []int64:
		if index, ok := stringOrInt.(int); ok && index >= 0 && index < len(obj) {
			if v, ok := value.(int64); ok {
				obj[index] = v
			}
		}
	case []float64:
		if index, ok := stringOrInt.(int); ok && index >= 0 && index < len(obj) {
			if v, ok := value.(float64); ok {
				obj[index] = v
			}
		}
	case map[string]any:
		if obj == nil {
			return
		}
		if key, ok := stringOrInt.(string); ok {
			obj[key] = value
		}
	case map[string]map[string]any:
		if obj == nil {
			return
		}
		if book, ok := value.(map[string]any); ok {
			if key, ok := stringOrInt.(string); ok {
				obj[key] = book
			}
		}
	case map[string]map[string]*ccxt.ArrayCacheByTimestamp:
		if key, ok := stringOrInt.(string); ok {
			if v, ok := value.(map[string]*ccxt.ArrayCacheByTimestamp); ok {
				obj[key] = v
			} else if _, ok := value.(map[string]any); ok {
				obj[key] = make(map[string]*ccxt.ArrayCacheByTimestamp)
			}
		}
	case map[string]*ccxt.ArrayCacheByTimestamp:
		if key, ok := stringOrInt.(string); ok {
			if v, ok := value.(*ccxt.ArrayCacheByTimestamp); ok {
				obj[key] = v
			}
		}
	case map[string]*ccxt.ArrayCache:
		if key, ok := stringOrInt.(string); ok {
			if v, ok := value.(*ccxt.ArrayCache); ok {
				obj[key] = v
			}
		}
	case map[string]*ccxt.ArrayCacheBySymbolById:
		if key, ok := stringOrInt.(string); ok {
			if v, ok := value.(*ccxt.ArrayCacheBySymbolById); ok {
				obj[key] = v
			}
		}
	case map[string]*ccxt.ArrayCacheBySymbolBySide:
		if key, ok := stringOrInt.(string); ok {
			if v, ok := value.(*ccxt.ArrayCacheBySymbolBySide); ok {
				obj[key] = v
			}
		}
	default:
		if orderbook, ok := arrayOrDict.(ccxt.OrderBookInterface); ok {
			val := reflect.ValueOf(orderbook)
			if val.Kind() == reflect.Interface {
				val = val.Elem()
			}
			if val.Kind() == reflect.Ptr {
				val = val.Elem()
			}
			field := val.FieldByName(ccxt.Capitalize(DerefScalar(stringOrInt).(string)))
			if field.IsValid() && field.CanSet() {
				if value != nil {
					valueVal := reflect.ValueOf(value)
					fieldType := field.Type()
					if fieldType.Kind() == reflect.Ptr && !valueVal.Type().ConvertibleTo(fieldType) && valueVal.Type().ConvertibleTo(fieldType.Elem()) {
						ptr := reflect.New(fieldType.Elem())
						ptr.Elem().Set(valueVal.Convert(fieldType.Elem()))
						field.Set(ptr)
					} else if valueVal.Type().ConvertibleTo(fieldType) {
						field.Set(valueVal.Convert(fieldType))
					}
				} else if isUndefined {
					field.Set(reflect.Zero(field.Type()))
				}
			}
		}
	}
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

func GetIndexOf(str interface{}, target interface{}) int {
	str = DerefScalar(str)
	target = DerefScalar(target)
	switch v := str.(type) {
	case []string:
		t, ok := target.(string)
		if !ok {
			return -1
		}
		for i, s := range v {
			if s == t {
				return i
			}
		}
	case []int:
		t, ok := target.(int)
		if !ok {
			return -1
		}
		for i, n := range v {
			if n == t {
				return i
			}
		}
	case string:
		t, ok := target.(string)
		if !ok {
			return -1
		}
		return strings.Index(v, t)
	}
	return -1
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

func ToLower(v interface{}) string {
	switch s := v.(type) {
	case string:
		return strings.ToLower(s)
	case *string:
		if s != nil {
			return strings.ToLower(*s)
		}
	}
	return ""
}

func ToUpper(v interface{}) string {
	v = DerefScalar(v)
	if str, ok := v.(string); ok {
		return strings.ToUpper(str)
	}
	return ""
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

func StartsWith(v interface{}, prefix interface{}) bool {
	s, ok := v.(string)
	if !ok {
		if p, pok := v.(*string); pok && p != nil {
			s = *p
			ok = true
		}
	}
	if !ok {
		return false
	}
	return strings.HasPrefix(s, ToString(prefix))
}

func EndsWith(v interface{}, suffix interface{}) bool {
	s, ok := v.(string)
	if !ok {
		if p, pok := v.(*string); pok && p != nil {
			s = *p
			ok = true
		}
	}
	if !ok {
		return false
	}
	return strings.HasSuffix(s, ToString(suffix))
}

func Contains(v interface{}, substr interface{}) bool {
	s, ok := v.(string)
	if !ok {
		if p, pok := v.(*string); pok && p != nil {
			s = *p
			ok = true
		}
	}
	if !ok {
		return false
	}
	return strings.Contains(s, ToString(substr))
}

func StringArg(v interface{}) string {
	return ccxt.StringArg(v)
}

func Float64Arg(v interface{}) float64 {
	switch value := DerefScalar(v).(type) {
	case float64:
		return value
	case float32:
		return float64(value)
	case int:
		return float64(value)
	case int32:
		return float64(value)
	case int64:
		return float64(value)
	}
	panic(ccxt.ArgumentsRequired(fmt.Sprintf("expected a number argument, got %T: %v", v, v)))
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

func Split(str interface{}, sep interface{}) []string {
	s, ok := str.(string)
	if !ok {
		p, pok := str.(*string)
		if !pok || p == nil {
			return nil
		}
		s = *p
	}
	return strings.Split(s, ToString(sep))
}

func ObjectKeys(v interface{}) []string {
	if v == nil {
		return nil
	}
	rv := reflect.ValueOf(v)
	if rv.Kind() != reflect.Map || rv.Type().Key().Kind() != reflect.String || rv.IsNil() {
		return nil
	}
	keys := make([]string, 0, rv.Len())
	for _, k := range rv.MapKeys() {
		keys = append(keys, k.String())
	}
	return keys
}

func ObjectValues(v interface{}) []interface{} {
	if mapObject, ok := v.(map[string]interface{}); ok {
		values := make([]interface{}, 0, len(mapObject))
		for _, value := range mapObject {
			values = append(values, value)
		}
		return values
	}
	return nil
}

func JsonParse(jsonStr2 interface{}) interface{} {
	return ccxt.JsonParse(jsonStr2)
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

func Replace(input interface{}, old interface{}, new interface{}) string {
	input = DerefScalar(input)
	return strings.ReplaceAll(ToString(input), ToString(old), ToString(new))
}

func DateNow() string {
	return time.Now().Format(time.RFC3339)
}

func GetLength(v interface{}) int {
	v = DerefScalar(v)
	val := reflect.ValueOf(v)
	switch val.Kind() {
	case reflect.String:
		return len(val.String())
	case reflect.Array, reflect.Slice:
		return val.Len()
	default:
		return 0
	}
}

func GetArg(v []interface{}, index int, def interface{}) interface{} {
	return ccxt.GetArg(v, index, def)
}

func MapTyped(v any) map[string]any {
	if asMap, ok := DerefScalar(v).(map[string]any); ok {
		return asMap
	}
	return nil
}

func SafeStringPtr(v any) *string {
	if s, ok := DerefScalar(v).(string); ok {
		return &s
	}
	return nil
}

func TupleSlice[T any](value T, params map[string]any) []any {
	return ccxt.TupleSlice(value, params)
}

func SafeBoolPtr(v any) *bool {
	return ccxt.SafeBoolPtr(v)
}

func GetArgMap(args []any, index int, def map[string]any) map[string]any {
	return ccxt.GetArgMap(args, index, def)
}

func GetArgAnySlice(args []any, index int, def []any) []any {
	if len(args) > index && args[index] != nil {
		if res, ok := args[index].([]any); ok {
			return res
		}
	}
	return def
}

func GetArgStringSlice(args []any, index int, def []string) []string {
	return ccxt.GetArgStringSlice(args, index, def)
}

func GetArgString(args []any, index int, def string) string {
	return ccxt.GetArgString(args, index, def)
}

func GetArgBool(args []any, index int, def bool) bool {
	return ccxt.GetArgBool(args, index, def)
}

func GetArgInt64(args []any, index int, def int64) int64 {
	return ccxt.GetArgInt64(args, index, def)
}

func GetArgStringPtr(args []any, index int, def *string) *string {
	return ccxt.GetArgStringPtr(args, index, def)
}

func GetArgInt64Ptr(args []any, index int, def *int64) *int64 {
	return ccxt.GetArgInt64Ptr(args, index, def)
}

func Int64PtrTyped(v any) *int64 {
	return ccxt.Int64PtrTyped(v)
}

func GetArgFloat64Ptr(args []any, index int, def *float64) *float64 {
	return ccxt.GetArgFloat64Ptr(args, index, def)
}

func GetArgBoolPtr(args []any, index int, def *bool) *bool {
	return ccxt.GetArgBoolPtr(args, index, def)
}

// IsInstance reports whether value is a ccxt error of the constructor typ or of one of its subclasses.
func IsInstance(value interface{}, typ interface{}) bool {
	constructor := reflect.ValueOf(typ)
	if constructor.Kind() != reflect.Func {
		return false
	}
	parts := strings.Split(runtime.FuncForPC(constructor.Pointer()).Name(), ".")
	name := parts[len(parts)-1]
	if s, ok := value.(string); ok && strings.HasPrefix(s, "panic") {
		return strings.Contains(s, name)
	}
	ccxtErr, ok := value.(*ccxt.Error)
	if !ok || ccxtErr == nil {
		return false
	}
	for current, seen := ccxtErr.Type, 0; seen <= len(ccxt.ErrorParents); seen++ {
		if string(current) == name {
			return true
		}
		parent, hasParent := ccxt.ErrorParents[current]
		if !hasParent {
			return false
		}
		current = parent
	}
	return false
}

func promiseAll(tasksInterface interface{}) <-chan ccxt.AsyncResult[[]any] {
	return ccxt.PromiseAll(tasksInterface)
}

func PromiseAllTyped[T any, R ccxt.TypedOutcome[T]](tasks ...<-chan R) <-chan ccxt.AsyncResult[[]T] {
	return ccxt.PromiseAllTyped[T, R](tasks...)
}

func ParseInt(number interface{}) int64 {
	number = DerefScalar(number)
	switch v := number.(type) {
	case int:
		return int64(v)
	case int8:
		return int64(v)
	case int16:
		return int64(v)
	case int32:
		return int64(v)
	case int64:
		return v
	case uint:
		return int64(v)
	case uint8:
		return int64(v)
	case uint16:
		return int64(v)
	case uint32:
		return int64(v)
	// case uint64:
	// 	if v <= uint64(^int64(0)) {
	// 		return int64(v)
	// 	}
	case float32:
		return int64(v)
	case float64:
		return int64(v)
	case string:
		if i, err := strconv.ParseInt(v, 10, 64); err == nil {
			return i
		}
	}
	return math.MinInt64 // Default value if conversion is not possible
}

func mathAbs(a interface{}) interface{} {
	return math.Abs(ToFloat64(a))
}

func ParseJSON(input interface{}) interface{} {
	return ccxt.ParseJSON(input)
}

func OpNeg(value interface{}) interface{} {
	value = DerefScalar(value)
	val := reflect.ValueOf(value)
	switch val.Kind() {
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64:
		return -val.Int()
	case reflect.Float32, reflect.Float64:
		return -val.Float()
	case reflect.Complex64, reflect.Complex128:
		return -val.Complex()
	default:
		return nil
	}
}

func JsonStringify(obj interface{}) string {
	obj = DerefScalar(obj)
	if obj == nil {
		return ""
	}
	if err, ok := obj.(error); ok {
		errorObj := struct {
			Name string `json:"name"`
		}{
			Name: reflect.TypeOf(err).Name(),
		}
		jsonData, _ := json.Marshal(errorObj)
		return string(jsonData)
	}
	jsonData, _ := json.Marshal(obj)
	return string(jsonData)
}

func Capitalize(s string) string {
	return ccxt.Capitalize(s)
}

func CallInternalMethod(cache map[string]any, itf interface{}, name2 string, args ...interface{}) <-chan ccxt.AsyncResult[any] {
	return ccxt.CallInternalMethod(cache, itf, name2, args...)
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

func callDynamically(name2 interface{}, args ...interface{}) <-chan ccxt.AsyncResult[any] {
	panic("not implemented")
}

// StructToMap normalises a unified struct (ccxt.Ticker, ...) into its map shape so the
// static asserts compare it like the stored json.
var StructToMap = ccxt.StructToMap
