package ccxt

import (
	"encoding/json"
	"math"
	"reflect"
	"regexp"
	"slices"
	"sort"
)

// keysort sorts the keys of a map and returns a new map with the sorted keys.
// func (this *BaseExchange) Keysort(parameters2 any) map[string]any {
// 	parameters := parameters2.(map[string]any)
// 	keys := make([]string, 0, len(parameters))
// 	for k := range parameters {
// 		keys = append(keys, k)
// 	}
// 	sort.Strings(keys)

// 	outDict := make(map[string]any)
// 	for _, key := range keys {
// 		outDict[key] = parameters[key]
// 	}
// 	return outDict
// }

func (this *BaseExchange) Keysort(parameters2 any) map[string]any {
	var tempMap map[string]any

	switch v := parameters2.(type) {
	case map[string]any:
		tempMap = v

	default:
		// Unsupported type; return empty map
		return map[string]any{}
	}

	keys := make([]string, 0, len(tempMap))
	for k := range tempMap {
		keys = append(keys, k)
	}
	sort.Strings(keys)

	outDict := make(map[string]any, len(keys))
	for _, key := range keys {
		outDict[key] = tempMap[key]
	}
	return outDict
}

func (this *BaseExchange) Sort(input any) []any {
	list := []any{}

	switch v := input.(type) {
	case []string:
		for _, item := range v {
			list = append(list, item)
		}
	case []any:
		// typed-pointer elements (*string from SafeStringPtr) sort and return by value, as in JS
		for _, item := range v {
			list = append(list, derefScalar(item))
		}
	default:
		return []any{}
	}

	sort.Slice(list, func(i, j int) bool {
		return compareSortValues(list[i], list[j])
	})
	return list
}

// Omit returns a shallow copy of map a without the specified keys; non-map values are returned unchanged.
func (this *BaseExchange) Omit(a any, parameters ...any) any {
	a = derefScalar(a)
	m, ok := a.(map[string]any)
	if !ok {
		return a
	}
	var keys []string
	if len(parameters) == 1 {
		switch raw := parameters[0].(type) {
		case []string:
			keys = raw
		case []any:
			keys = make([]string, 0, len(raw))
			for _, v := range raw {
				if s, ok := derefScalar(v).(string); ok {
					keys = append(keys, s)
				}
			}
		default:
			if s, ok := derefScalar(raw).(string); ok {
				keys = []string{s}
			}
		}
	} else {
		keys = make([]string, 0, len(parameters))
		for _, v := range parameters {
			if s, ok := derefScalar(v).(string); ok {
				keys = append(keys, s)
			}
		}
	}
	outDict := make(map[string]any, len(m))
	for key, value := range m {
		if !slices.Contains(keys, key) {
			outDict[key] = value
		}
	}
	return outDict
}

// OmitDict is Omit for a map argument: a fresh map, or nil for a nil map (as Omit answers absent).
func (this *BaseExchange) OmitDict(a map[string]any, parameters ...any) map[string]any {
	res, _ := this.Omit(a, parameters...).(map[string]any)
	return res
}

func (this *BaseExchange) ToArray(a any) []any {
	// SafeList and friends can hand over a typed pointer
	a = derefScalar(a)
	if a == nil {
		return nil
	}

	// Check if `a` is a slice of `[]any`
	if slice, ok := a.([]any); ok {
		return slice
	}
	if rows, ok := a.([][]any); ok {
		outList := make([]any, len(rows))
		for i, row := range rows {
			outList[i] = row
		}
		return outList
	}

	// Check if `a` implements IArrayCache interface (handles all cache types)
	if cache, ok := a.(IArrayCache); ok {
		return cache.ToArray()
	}

	// Check if `a` is a map of `map[string]any`
	if m, ok := a.(map[string]any); ok {
		outList := make([]any, 0, len(m))
		for _, value := range m {
			outList = append(outList, value)
		}
		return outList
	}

	// Unsupported type
	return nil
}

// arrayConcat concatenates two slices. Elements are copied through reflection so any slice type
// works (e.g. ObjectKeys returns []string in Go, which a direct .([]any) assertion would panic on).
// TS `arrayConcat (a: any[], b: any[])` is always an array, so the Go twin reports `[]any`
// instead of boxing it back into `any` (nil when an operand is not a slice, as before).
func (this *BaseExchange) ArrayConcat(aa, bb any) []any {
	aa, bb = derefScalar(aa), derefScalar(bb)
	if aa != nil && bb != nil && reflect.TypeOf(aa).Kind() == reflect.Slice && reflect.TypeOf(bb).Kind() == reflect.Slice {
		va := reflect.ValueOf(aa)
		vb := reflect.ValueOf(bb)
		outList := make([]any, 0, va.Len()+vb.Len())
		for i := 0; i < va.Len(); i++ {
			outList = append(outList, va.Index(i).Interface())
		}
		for i := 0; i < vb.Len(); i++ {
			outList = append(outList, vb.Index(i).Interface())
		}
		return outList
	}
	return nil
}

// aggregate is a stub function that returns an empty slice.
// func (this *BaseExchange) Aggregate(bidasks any) []any {
// 	var outList []any
// 	return outList
// }

func (this *BaseExchange) Aggregate(bidasks any) []any {
	result := make(map[float64]float64)

	for _, pair := range bidasks.([][]any) {
		if len(pair) >= 2 {
			price := math.NaN()
			if f, err := ToSafeFloat(derefScalar(pair[0])); err == nil {
				price = f
			}
			volume := math.NaN()
			if f, err := ToSafeFloat(derefScalar(pair[1])); err == nil {
				volume = f
			}
			result[price] += volume
		}
	}

	// Convert map back to [][]any
	res := make([]any, 0, len(result))
	for price, volume := range result {
		res = append(res, []any{price, volume})
	}

	return res
}

func (this *BaseExchange) ExtractParams(str2 any) []any {
	str := derefScalar(str2).(string)
	// Compile the regular expression
	regex := regexp.MustCompile(`\{([^\}]+)\}`)

	// Find all matches
	matches := regex.FindAllStringSubmatch(str, -1)

	// Create a list to store the extracted parameters
	outList := make([]any, 0, len(matches))

	// Iterate over the matches and add the captured groups to the list
	for _, match := range matches {
		if len(match) > 1 {
			outList = append(outList, match[1])
		}
	}

	return outList
}

func Json(obj any) string {
	if obj == nil {
		return ""
	}

	// Check if the object is an error (Go's equivalent of an exception)
	if err, ok := obj.(error); ok {
		// Create an anonymous struct with the error type name
		errorObj := struct {
			Name string `json:"name"`
		}{
			Name: reflect.TypeOf(err).Name(),
		}
		// Serialize the error object to JSON
		jsonData, _ := json.Marshal(errorObj)
		return string(jsonData)
	}

	// Serialize the object to JSON
	jsonData, _ := json.Marshal(obj)
	return string(jsonData)
}
