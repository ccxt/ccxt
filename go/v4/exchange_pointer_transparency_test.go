package ccxt

import (
	"fmt"
	"math"
	"reflect"
	"testing"
)

// Differential pointer-transparency checks: f((*T)(nil)) == f(nil) and f(&v) == f(v).
func sameResult(a, b any) bool {
	if a == nil && b == nil {
		return true
	}
	if af, aok := a.(float64); aok {
		if bf, bok := b.(float64); bok {
			return (math.IsNaN(af) && math.IsNaN(bf)) || af == bf
		}
	}
	return reflect.DeepEqual(a, b) || fmt.Sprintf("%#v", a) == fmt.Sprintf("%#v", b)
}

func observe(f func() any) (res any) {
	defer func() {
		if r := recover(); r != nil {
			res = fmt.Sprintf("PANIC: %v", r)
		}
	}()
	return f()
}

type ptChecker struct {
	t     *testing.T
	cells int
}

func (c *ptChecker) cell(helper, group, variant string, ptrCall, plainCall func() any) {
	c.t.Helper()
	c.cells++
	if got, want := observe(ptrCall), observe(plainCall); !sameResult(got, want) {
		c.t.Errorf("%s [%s / %s]: pointer form -> %#v, value form -> %#v", helper, group, variant, got, want)
	}
}

type ptGroup struct {
	name     string
	vals     []any
	typedNil any
	ptrOf    func(any) any
	others   []any
}

func makePtGroup[T any](name string, vals, others []any) ptGroup {
	var nilP *T
	return ptGroup{name: name, vals: vals, typedNil: nilP, ptrOf: func(v any) any { x := v.(T); return &x }, others: others}
}

func ptGroups() []ptGroup {
	return []ptGroup{
		makePtGroup[int64]("int64", []any{int64(7), int64(0)}, []any{int64(3), "2"}),
		makePtGroup[string]("string", []any{"abc", ""}, []any{"xyz", "2"}),
		makePtGroup[float64]("float64", []any{2.5, 0.0}, []any{1.5, "2"}),
		makePtGroup[bool]("bool", []any{true, false}, []any{true, "2"}),
	}
}

func variantName(v any) string { return fmt.Sprintf("%#v", v) }

type unaryShim struct {
	name string
	call func(v any) any
}

func unaryShims() []unaryShim {
	var p *PreciseStruct
	return []unaryShim{
		{"StringAbs", func(v any) any { return StringAbs(v) }},
		{"StringNeg", func(v any) any { return StringNeg(v) }},
		{"(*PreciseStruct).StringAbs", func(v any) any { return p.StringAbs(v) }},
		{"(*PreciseStruct).StringNeg", func(v any) any { return p.StringNeg(v) }},
		{"NewPrecise", func(v any) any { return NewPrecise(v).ToString() }},
		{"GetArg", func(v any) any { return GetArg([]any{v}, 0, "DEFAULT") }},
		{"getValueFromList", func(v any) any { return getValueFromList([]any{v}, []any{0}, "DEFAULT") }},
	}
}

type binaryShim struct {
	name string
	call func(a, b any) any
}

func binaryShims() []binaryShim {
	var p *PreciseStruct
	return []binaryShim{
		{"StringMul", func(a, b any) any { return StringMul(a, b) }},
		{"StringDiv", func(a, b any) any { return StringDiv(a, b) }},
		{"StringSub", func(a, b any) any { return StringSub(a, b) }},
		{"StringAdd", func(a, b any) any { return StringAdd(a, b) }},
		{"StringOr", func(a, b any) any { return StringOr(a, b) }},
		{"StringGt", func(a, b any) any { return StringGt(a, b) }},
		{"StringEq", func(a, b any) any { return StringEq(a, b) }},
		{"StringMax", func(a, b any) any { return StringMax(a, b) }},
		{"StringEquals", func(a, b any) any { return StringEquals(a, b) }},
		{"StringMin", func(a, b any) any { return StringMin(a, b) }},
		{"StringLt", func(a, b any) any { return StringLt(a, b) }},
		{"StringLe", func(a, b any) any { return StringLe(a, b) }},
		{"StringGe", func(a, b any) any { return StringGe(a, b) }},
		{"StringMod", func(a, b any) any { return StringMod(a, b) }},
		{"(*PreciseStruct).StringMul", func(a, b any) any { return p.StringMul(a, b) }},
		{"(*PreciseStruct).StringDiv", func(a, b any) any { return p.StringDiv(a, b) }},
		{"(*PreciseStruct).StringSub", func(a, b any) any { return p.StringSub(a, b) }},
		{"(*PreciseStruct).StringAdd", func(a, b any) any { return p.StringAdd(a, b) }},
		{"(*PreciseStruct).StringOr", func(a, b any) any { return p.StringOr(a, b) }},
		{"(*PreciseStruct).StringGt", func(a, b any) any { return p.StringGt(a, b) }},
		{"(*PreciseStruct).StringEq", func(a, b any) any { return p.StringEq(a, b) }},
		{"(*PreciseStruct).StringMax", func(a, b any) any { return p.StringMax(a, b) }},
		{"(*PreciseStruct).StringEquals", func(a, b any) any { return p.StringEquals(a, b) }},
		{"(*PreciseStruct).StringMin", func(a, b any) any { return p.StringMin(a, b) }},
		{"(*PreciseStruct).StringLt", func(a, b any) any { return p.StringLt(a, b) }},
		{"(*PreciseStruct).StringLe", func(a, b any) any { return p.StringLe(a, b) }},
		{"(*PreciseStruct).StringGe", func(a, b any) any { return p.StringGe(a, b) }},
		{"(*PreciseStruct).StringMod", func(a, b any) any { return p.StringMod(a, b) }},
	}
}

type keyedShim struct {
	name string
	call func(obj, key any) any
}

func safeShims() []keyedShim {
	const d = "DEFAULT"
	return []keyedShim{
		{"SafeValue", func(o, k any) any { return SafeValue(o, k, d) }},
		{"SafeValueN", func(o, k any) any { return SafeValueN(o, []any{k}, d) }},
		{"SafeString", func(o, k any) any { return SafeString(o, k, d) }},
		{"SafeString2", func(o, k any) any { return SafeString2(o, k, "unused", d) }},
		{"SafeStringN", func(o, k any) any { return SafeStringN(o, []any{k}, d) }},
		{"SafeStringLowerN", func(o, k any) any { return SafeStringLowerN(o, []any{k}, d) }},
		{"SafeStringUpperN", func(o, k any) any { return SafeStringUpperN(o, []any{k}, d) }},
		{"SafeInteger", func(o, k any) any { return SafeInteger(o, k, d) }},
		{"SafeIntegerN", func(o, k any) any { return SafeIntegerN(o, []any{k}, d) }},
		{"SafeInteger2", func(o, k any) any { return SafeInteger2(o, k, "unused", d) }},
		{"SafeInt64", func(o, k any) any { return SafeInt64(o, k, d) }},
		{"SafeFloat", func(o, k any) any { return SafeFloat(o, k, d) }},
		{"SafeFloat2", func(o, k any) any { return SafeFloat2(o, k, "unused", d) }},
		{"SafeFloatN", func(o, k any) any { return SafeFloatN(o, []any{k}, d) }},
		{"SafeBool", func(o, k any) any { return SafeBool(o, k, d) }},
		{"SafeTimestamp", func(o, k any) any { return SafeTimestamp(o, k, d) }},
		{"SafeTimestampN", func(o, k any) any { return SafeTimestampN(o, []any{k}, d) }},
		{"SafeIntegerProduct", func(o, k any) any { return SafeIntegerProduct(o, k, int64(2), d) }},
	}
}

func derefTyped[T any](fn func(any, any) *T) func(any, any) any {
	return func(m, k any) any {
		if r := fn(m, k); r != nil {
			return *r
		}
		return nil
	}
}

func typedShims() []keyedShim {
	return []keyedShim{
		{"SafeStringTyped", derefTyped(SafeStringTyped)},
		{"SafeInt64Typed", derefTyped(SafeInt64Typed)},
		{"SafeFloatTyped", derefTyped(SafeFloatTyped)},
		{"SafeBoolTyped", derefTyped(SafeBoolTyped)},
	}
}

func ptDictFor(stored any) map[string]any {
	return map[string]any{
		"7": stored, "0": stored, "abc": stored, "": stored,
		"2.5": stored, "true": stored, "false": stored, "k": stored,
	}
}

func checkKeyedShims(t *testing.T, label string, shims []keyedShim) {
	t.Helper()
	c := &ptChecker{t: t}
	for _, s := range shims {
		for _, g := range ptGroups() {
			nilP, d := g.typedNil, ptDictFor("V")
			c.cell(s.name+"/obj", g.name, "absent container", func() any { return s.call(nilP, "k") }, func() any { return s.call(nil, "k") })
			c.cell(s.name+"/key", g.name, "absent key", func() any { return s.call(d, nilP) }, func() any { return s.call(d, nil) })
			c.cell(s.name+"/val", g.name, "absent stored value", func() any { return s.call(ptDictFor(nilP), "k") }, func() any { return s.call(ptDictFor(nil), "k") })
			for _, v := range g.vals {
				ptr, vn := g.ptrOf(v), variantName(v)
				c.cell(s.name+"/obj", g.name, "present container &"+vn, func() any { return s.call(ptr, "k") }, func() any { return s.call(v, "k") })
				c.cell(s.name+"/key", g.name, "present key &"+vn, func() any { return s.call(d, ptr) }, func() any { return s.call(d, v) })
				c.cell(s.name+"/val", g.name, "present stored value &"+vn, func() any { return s.call(ptDictFor(ptr), "k") }, func() any { return s.call(ptDictFor(v), "k") })
			}
		}
	}
	t.Logf("%s: %d helpers, %d differential cells", label, len(shims), c.cells)
}

func TestPointerTransparencyUnaryShims(t *testing.T) {
	c := &ptChecker{t: t}
	for _, s := range unaryShims() {
		for _, g := range ptGroups() {
			c.cell(s.name, g.name, "absent: typed nil vs untyped nil", func() any { return s.call(g.typedNil) }, func() any { return s.call(nil) })
			for _, v := range g.vals {
				ptr := g.ptrOf(v)
				c.cell(s.name, g.name, "present: &"+variantName(v), func() any { return s.call(ptr) }, func() any { return s.call(v) })
			}
		}
	}
	t.Logf("unary shims: %d helpers, %d differential cells", len(unaryShims()), c.cells)
}

func TestPointerTransparencyBinaryShims(t *testing.T) {
	c := &ptChecker{t: t}
	for _, s := range binaryShims() {
		for _, g := range ptGroups() {
			nilP := g.typedNil
			for _, other := range g.others {
				on := variantName(other)
				c.cell(s.name, g.name, "absent@1 vs other="+on, func() any { return s.call(nilP, other) }, func() any { return s.call(nil, other) })
				c.cell(s.name, g.name, "absent@2 vs other="+on, func() any { return s.call(other, nilP) }, func() any { return s.call(other, nil) })
				for _, v := range g.vals {
					ptr, vn := g.ptrOf(v), variantName(v)
					c.cell(s.name, g.name, "present@1 &"+vn+" vs other="+on, func() any { return s.call(ptr, other) }, func() any { return s.call(v, other) })
					c.cell(s.name, g.name, "present@2 &"+vn+" vs other="+on, func() any { return s.call(other, ptr) }, func() any { return s.call(other, v) })
				}
			}
			for _, v := range g.vals {
				ptr := g.ptrOf(v)
				c.cell(s.name, g.name, "present@both &"+variantName(v), func() any { return s.call(ptr, ptr) }, func() any { return s.call(v, v) })
				c.cell(s.name, g.name, "absent@both", func() any { return s.call(nilP, nilP) }, func() any { return s.call(nil, nil) })
			}
		}
	}
	t.Logf("binary shims: %d helpers, %d differential cells", len(binaryShims()), c.cells)
}

func TestPointerTransparencySafeFamily(t *testing.T) {
	checkKeyedShims(t, "Safe* family", safeShims())
}

func TestPointerTransparencyTypedAccessors(t *testing.T) {
	checkKeyedShims(t, "typed accessors", typedShims())
}

func TestPointerTransparencyNestedAnyPointer(t *testing.T) {
	c := &ptChecker{t: t}
	for _, s := range unaryShims() {
		for _, g := range ptGroups() {
			var inner any
			c.cell(s.name, g.name+"/*any", "absent: *any(nil inner) vs untyped nil", func() any { return s.call(&inner) }, func() any { return s.call(nil) })
			for _, v := range g.vals {
				var boxed any = g.ptrOf(v)
				c.cell(s.name, g.name+"/*any", "present: *any(&"+variantName(v)+")", func() any { return s.call(&boxed) }, func() any { return s.call(v) })
			}
		}
	}
	t.Logf("nested *any: %d differential cells", c.cells)
}
