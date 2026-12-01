package ccxt

import (
	"fmt"
	"math"
	"reflect"
	"sort"
	"strconv"
)

func numericSortValue(v any) (float64, bool) {
	// bid/ask levels carry typed pointers from the Safe* accessors
	switch t := derefScalar(v).(type) {
	case int:
		return float64(t), true
	case int8:
		return float64(t), true
	case int16:
		return float64(t), true
	case int32:
		return float64(t), true
	case int64:
		return float64(t), true
	case uint:
		return float64(t), true
	case uint8:
		return float64(t), true
	case uint16:
		return float64(t), true
	case uint32:
		return float64(t), true
	case uint64:
		return float64(t), true
	case float32:
		return float64(t), true
	case float64:
		return t, true
	}
	return 0, false
}

// numeric values must sort numerically: the previous fmt.Sprintf comparison ordered
// int64 tiers as 1, 10, 2, ... which scrambled leverage tier ladders and any other
// sortBy over a numeric field once it crossed a digit-count boundary
func compareSortValues(a any, b any) bool {
	aF, aOk := numericSortValue(a)
	bF, bOk := numericSortValue(b)
	if aOk && bOk {
		return aF < bF
	}
	return fmt.Sprintf("%v", derefScalar(a)) < fmt.Sprintf("%v", derefScalar(b))
}

func (this *BaseExchange) SortBy(array any, value1 any, desc2 ...any) []any {
	var desc bool
	var defaultValue any = "a"
	if len(desc2) > 0 {
		desc = desc2[0].(bool)
	}
	// ts parity: sortBy must not mutate the caller's slice (array.slice().sort(...))
	// a typed-nil container reads like untyped nil (same panic / nil path)
	input := derefScalar(array).([]any)
	list := make([]any, len(input))
	copy(list, input)

	if str, ok := value1.(string); ok {
		sort.Slice(list, func(i, j int) bool {
			a := list[i].(map[string]any)[str]
			b := list[j].(map[string]any)[str]
			return compareSortValues(a, b)
		})
		if desc {
			for i := len(list)/2 - 1; i >= 0; i-- {
				opp := len(list) - 1 - i
				list[i], list[opp] = list[opp], list[i]
			}
		}
		return list
	} else {
		value := value1.(int)
		sort.Slice(list, func(i, j int) bool {
			var a, b any
			if reflect.TypeOf(list[i]).Kind() == reflect.Slice {
				a = list[i].([]any)[value]
			} else {
				a = defaultValue
			}
			if reflect.TypeOf(list[j]).Kind() == reflect.Slice {
				b = list[j].([]any)[value]
			} else {
				b = defaultValue
			}
			return compareSortValues(a, b)
		})
		if desc {
			// for i := len(list)/2 - 1; i >= 0; i-- {
			// 	opp := len(list) - 1 - i
			// 	list[i], list[opp] = list[opp], list[i]
			// }
			for i := 0; i < len(list)/2; i++ {
				opp := len(list) - 1 - i
				list[i], list[opp] = list[opp], list[i]
			}
		}
		return list
	}
}

func (this *BaseExchange) SortBy2(array any, key1 any, key2 any, desc2 ...any) []any {
	var desc bool
	if len(desc2) > 0 {
		desc = desc2[0].(bool)
	}
	// ts parity: sortBy2 must not mutate the caller's slice (array.slice().sort(...))
	// a typed-nil container reads like untyped nil (same panic / nil path)
	input := derefScalar(array).([]any)
	list := make([]any, len(input))
	copy(list, input)

	if str, ok := key1.(string); ok {
		key2Str, _ := key2.(string)
		sort.Slice(list, func(i, j int) bool {
			a1 := list[i].(map[string]any)[str]
			a2 := list[i].(map[string]any)[key2Str]
			b1 := list[j].(map[string]any)[str]
			b2 := list[j].(map[string]any)[key2Str]
			if !compareSortValues(a1, b1) && !compareSortValues(b1, a1) {
				return compareSortValues(a2, b2)
			}
			return compareSortValues(a1, b1)
		})
		if desc {
			for i := len(list)/2 - 1; i >= 0; i-- {
				opp := len(list) - 1 - i
				list[i], list[opp] = list[opp], list[i]
			}
		}
		return list
	}
	return nil
}

// func (this *BaseExchange) FilterBy(aa any, key any, value any) []any {
// 	var targetA []any
// 	if aaArr, ok := aa.([]any); ok {
// 		targetA = aaArr
// 	} else {
// 		for _, v := range aa.(map[string]any) {
// 			targetA = append(targetA, v)
// 		}
// 	}
// 	var outList []any
// 	for _, elem := range targetA {
// 		if elem.(map[string]any)[key.(string)] == value {
// 			outList = append(outList, elem)
// 		}
// 	}
// 	return outList
// }

func (this *BaseExchange) FilterBy(aa any, key any, value any) []any {
	var targetA []any

	// Safe* accessors store typed pointers, so both sides need normalising
	aa = derefScalar(aa)
	key = derefScalar(key)
	value = derefScalar(value)
	switch v := aa.(type) {
	case []any:
		targetA = v
	case map[string]any:
		for _, item := range v {
			targetA = append(targetA, item)
		}
	default:
		// unsupported type
		return nil
	}

	outList := []any{}
	for _, elem := range targetA {
		if m, ok := elem.(map[string]any); ok {
			if derefScalar(m[key.(string)]) == value {
				outList = append(outList, m)
			}
		}
	}
	return outList
}

func (this *BaseExchange) Extend(aa any, bb ...any) map[string]any {
	return ExtendMap(aa, bb...)
}

// func ExtendMap(aa any, bb ...any) map[string]any {
// 	a := aa.(map[string]any)
// 	outDict := make(map[string]any)
// 	for key, value := range a {
// 		outDict[key] = value
// 	}
// 	if len(bb) > 0 {
// 		b, ok := bb[0].(map[string]any)
// 		if ok {
// 			for key, value := range b {
// 				outDict[key] = value
// 			}
// 		}
// 	}
// 	return outDict
// }

func ExtendMap(aa any, bb ...any) map[string]any {
	outDict := make(map[string]any)

	// Handle first map (aa)
	switch a := derefScalar(aa).(type) {
	case map[string]any:
		for key, value := range a {
			outDict[key] = value
		}
	}

	// Handle optional second map (bb[0])
	if len(bb) > 0 {
		switch b := derefScalar(bb[0]).(type) {
		case map[string]any:
			for key, value := range b {
				outDict[key] = value
			}
		}
	}

	return outDict
}

// DeepExtend2 always returns the merged dict (a non-map obj panics on the assertion below, so no
// other type can escape), hence the concrete map[string]any return instead of `any`.
func (this *BaseExchange) DeepExtend2(objs ...any) map[string]any {
	outDict := make(map[string]any)
	for _, obj := range objs {
		if derefScalar(obj) == nil {
			obj = make(map[string]any)
		}
		if reflect.TypeOf(obj).Kind() == reflect.Map {
			for key, value := range obj.(map[string]any) {
				if derefScalar(value) != nil && reflect.TypeOf(value).Kind() == reflect.Map {
					if _, exists := outDict[key]; exists {
						outDict[key] = this.DeepExtend2(outDict[key], value)
					} else {
						outDict[key] = this.DeepExtend2(value)
					}
				} else {
					outDict[key] = value
				}
			}
		} else {
			outDict = obj.(map[string]any)
		}
	}
	return outDict
}

func (this *BaseExchange) DeepExtend(objs ...any) map[string]any {
	var outObj any

	for _, x := range objs {
		if derefScalar(x) == nil {
			continue
		}

		var dictX map[string]any

		switch v := x.(type) {
		case map[string]any:
			dictX = v
		default:
			outObj = x
			continue
		}

		if outObj == nil {
			outObj = make(map[string]any)
		}
		if _, ok := outObj.(map[string]any); !ok {
			outObj = make(map[string]any)
		}

		for k, v2 := range dictX {
			v1 := outObj.(map[string]any)[k]
			if derefScalar(v1) != nil && derefScalar(v2) != nil &&
				reflect.TypeOf(v1).Kind() == reflect.Map &&
				reflect.TypeOf(v2).Kind() == reflect.Map {

				// Recursively merge
				outObj.(map[string]any)[k] = this.DeepExtend(v1, v2)
			} else {
				// if v2 != nil {
				// 	outObj.(map[string]any)[k] = v2
				// } else {
				// 	outObj.(map[string]any)[k] = v1
				// }
				outObj.(map[string]any)[k] = v2 // always take v2
			}
		}
	}

	return outObj.(map[string]any)
}

func (this *BaseExchange) InArray(elem any, list any) bool {
	// Safe* accessors hand over typed pointers; DeepEqual(*string, string) is never true
	elem = derefScalar(elem)
	list = derefScalar(list)
	// Ensure the list is not nil and is of a slice type
	if list == nil || reflect.TypeOf(list).Kind() != reflect.Slice {
		return false
	}

	// Use reflection to iterate over the slice
	listValue := reflect.ValueOf(list)
	for i := 0; i < listValue.Len(); i++ {
		listElem := derefScalar(listValue.Index(i).Interface())

		// Handle number comparison
		if eFloat, eOk := numericSortValue(elem); eOk {
			if lFloat, lOk := numericSortValue(listElem); lOk && eFloat == lFloat {
				return true
			}
			continue
		}
		// For non-numeric values, use DeepEqual
		if reflect.DeepEqual(listElem, elem) {
			return true
		}
	}

	return false
}

// func (this *BaseExchange) InArray(elem any, list any) bool {
// 	// Ensure the list is not nil and is of a slice type
// 	if list == nil || reflect.TypeOf(list).Kind() != reflect.Slice {
// 		return false
// 	}

// 	// Use reflection to iterate over the slice
// 	listValue := reflect.ValueOf(list)
// 	for i := 0; i < listValue.Len(); i++ {
// 		if reflect.DeepEqual(listValue.Index(i).Interface(), elem) {
// 			return true
// 		}
// 	}

// 	return false
// }

func (this *BaseExchange) IsArray(a any) bool {
	// return reflect.TypeOf(a).Kind() == reflect.Slice
	switch a.(type) {
	case []any:
		return true
	case []string:
		return true
	case []int:
		return true
	case []int64:
		return true
	case []float64:
		return true
	case []map[string]any:
		return true
	}
	return false
}

func (this *BaseExchange) IndexBy(a any, key any) map[string]any {
	outDict := make(map[string]any)
	var targetX []any

	// Check if `a` is a slice of `[]any` or a map
	if aArr, ok := a.([]any); ok {
		targetX = aArr
	} else if aMap, ok := a.(map[string]any); ok {
		for _, v := range aMap {
			targetX = append(targetX, v)
		}
	} else {
		return outDict // Unsupported type
	}

	// Process the slice `targetX`
	for _, elem := range targetX {
		switch v := elem.(type) {
		case map[string]any:
			// Handle map entries
			if val, ok := v[ToString(key)]; ok {
				outDict[ToString(val)] = v
			}
		case []any:
			// Handle slices of []any
			if idx, ok := key.(int); ok && idx >= 0 && idx < len(v) {
				if keyStr, ok := v[idx].(string); ok {
					outDict[keyStr] = v
				}
			}
		case []string:
			// Handle slices of []string
			if idx, ok := key.(int); ok && idx >= 0 && idx < len(v) {
				outDict[v[idx]] = v
			}
		case []int:
			// Handle slices of []int
			if idx, ok := key.(int); ok && idx >= 0 && idx < len(v) {
				outDict[fmt.Sprintf("%d", v[idx])] = v
			}
		}
	}

	return outDict
}

func (this *BaseExchange) GroupBy(trades any, key2 any) map[string]any {
	key := derefScalar(key2).(string)
	outDict := make(map[string]any)
	// a typed-nil container reads like untyped nil (same panic / nil path)
	list := derefScalar(trades).([]any)
	for _, elem := range list {
		elemDict := elem.(map[string]any)
		if val, ok := elemDict[key]; ok {
			val = derefScalar(val)
			if val == nil {
				continue
			}
			elem2 := val.(string)
			if list2, exists := outDict[elem2]; exists {
				list2 = append(list2.([]any), elem)
				outDict[elem2] = list2
			} else {
				outDict[elem2] = []any{elem}
			}
		}
	}
	return outDict
}

// OmitZero mirrors TS omitZero (stringNumber: string | undefined): string | undefined. The result is
// the string itself, or a nil pointer for an absent, empty or numerically zero string. A non-string
// operand (outside the TS signature) keeps its value as its NumberToString text, and nil when zero.
func (this *BaseExchange) OmitZero(value any) *string {
	// Safe* accessors pass typed pointers; the type switch must see the value
	value = derefScalar(value)
	switch v := value.(type) {
	case nil:
		return nil
	case string:
		if v == "" {
			return nil
		}
		// a parsable zero is omitted; an unparsable string is kept as it is
		if parsed, err := strconv.ParseFloat(v, 64); (err == nil) && (parsed == 0) {
			return nil
		}
		return &v
	case float64:
		if v == 0.0 {
			return nil
		}
	case int64:
		if v == 0 {
			return nil
		}
	}
	return this.NumberToString(value)
}

func (this *BaseExchange) Sum(args ...any) any {
	var res any = 0.0
	for _, arg := range args {
		res = this.sumValues(res, arg)
	}
	return res
}

func (this *BaseExchange) sumValues(a, b any) any {
	a = derefScalar(a)
	b = derefScalar(b)
	if a == nil || b == nil {
		return nil
	}
	if ai, ok := a.(int); ok {
		if bi, ok := b.(int); ok {
			return ai + bi
		}
	}
	if ai, ok := a.(int64); ok {
		if bi, ok := b.(int64); ok {
			return ai + bi
		}
	}
	af, errA := ToSafeFloat(a)
	if errA != nil {
		return nil
	}
	bf := math.NaN()
	if f, err := ToSafeFloat(b); err == nil {
		bf = f
	}
	res := af + bf
	if res == math.Trunc(res) {
		return int64(res)
	}
	return res
}
