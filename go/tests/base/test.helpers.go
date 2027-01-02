package base

import (
	"reflect"

	ccxt "github.com/ccxt/ccxt/go/v4"
)

func asInt64(v any) (int64, bool) {
	switch n := v.(type) {
	case int:
		return int64(n), true
	case int64:
		return n, true
	case uint8:
		return int64(n), true
	}
	return 0, false
}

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
	if ab, ok := a.(bool); ok {
		bb, ok := b.(bool)
		return ok && ab == bb
	}
	if as, ok := a.(string); ok {
		bs, ok := b.(string)
		return ok && as == bs
	}
	if ai, aok := asInt64(a); aok {
		if bi, bok := asInt64(b); bok {
			return ai == bi
		}
		bf, bok := b.(float64)
		return bok && float64(ai) == bf
	}
	if af, aok := a.(float64); aok {
		if bi, bok := asInt64(b); bok {
			return af == float64(bi)
		}
		bf, bok := b.(float64)
		return bok && af == bf
	}
	return false
}

func ReturnPanicError[T any](ch chan ccxt.AsyncResult[T]) {
	if r := recover(); r != nil && r != "break" {
		ch <- ccxt.AsyncResult[T]{Err: ccxt.RecoveredError(r)}
	}
}

func derefPtr[T any](p *T) any {
	if p == nil {
		return nil
	}
	return *p
}

func DerefScalar(v any) any {
	switch p := v.(type) {
	case *string:
		return derefPtr(p)
	case *int64:
		return derefPtr(p)
	case *float64:
		return derefPtr(p)
	case *bool:
		return derefPtr(p)
	case *int:
		return derefPtr(p)
	case *[]string:
		return derefPtr(p)
	case *[]any:
		return derefPtr(p)
	case *map[string]any:
		return derefPtr(p)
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
