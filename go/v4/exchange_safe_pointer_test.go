package ccxt

import (
	"reflect"
	"testing"
)

func newSafePtrExchange() *BaseExchange { return &BaseExchange{} }

func assertPtrEq[T comparable](t *testing.T, label string, got *T, want T) {
	t.Helper()
	if got == nil || *got != want {
		t.Errorf("%s: got %v, want %v", label, got, want)
	}
}

func TestSafeStringReturnsPointer(t *testing.T) {
	this := newSafePtrExchange()
	dict := map[string]any{"symbol": "BTC/USDT"}
	assertPtrEq(t, "present key", this.SafeString(dict, "symbol"), "BTC/USDT")
	if absent := this.SafeString(dict, "missing"); absent != nil {
		t.Errorf("absent key: got %v, want nil", absent)
	}
}

func TestSafeStringTypedNilIsNotUntypedNil(t *testing.T) {
	absent := newSafePtrExchange().SafeString(map[string]any{}, "missing")
	if absent != nil {
		t.Fatalf("expected nil *string")
	}
	if any(absent) == nil {
		t.Errorf("any(typed nil) should be non-nil in Go; the trap must stay real")
	}
	if derefScalar(any(absent)) != nil {
		t.Errorf("derefScalar must map the typed nil back to untyped nil")
	}
}

func TestSafeStringPresentEmptyStringMatchesToday(t *testing.T) {
	if got := newSafePtrExchange().SafeString(map[string]any{"k": ""}, "k"); got != nil {
		t.Errorf("present empty string: got %v, want nil (pre-existing quirk)", got)
	}
}

func TestSafeIntegerReturnsPointer(t *testing.T) {
	this := newSafePtrExchange()
	dict := map[string]any{"ts": int64(1700000000000), "zero": int64(0)}
	assertPtrEq(t, "present int", this.SafeInteger(dict, "ts"), int64(1700000000000))
	assertPtrEq(t, "present zero", this.SafeInteger(dict, "zero"), int64(0))
	if absent := this.SafeInteger(dict, "missing"); absent != nil {
		t.Errorf("absent key: got %v, want nil", absent)
	}
}

func TestSafeFloatReturnsPointer(t *testing.T) {
	this := newSafePtrExchange()
	dict := map[string]any{"price": 1.5, "zero": 0.0}
	assertPtrEq(t, "present float", this.SafeFloat(dict, "price"), 1.5)
	assertPtrEq(t, "present zero", this.SafeFloat(dict, "zero"), 0.0)
	if absent := this.SafeFloat(dict, "missing"); absent != nil {
		t.Errorf("absent key: got %v, want nil", absent)
	}
}

func TestSafeBoolReturnsPointer(t *testing.T) {
	this := newSafePtrExchange()
	dict := map[string]any{"ok": false}
	if got := this.SafeBool(dict, "ok"); derefScalar(got) != false || derefScalar(got) == nil {
		t.Errorf("present false: got %#v, want false", got)
	}
	if absent := this.SafeBool(dict, "missing"); derefScalar(absent) != nil {
		t.Errorf("absent key: got %#v, want nil", absent)
	}
}

func TestSafeDictReturnsPointer(t *testing.T) {
	this := newSafePtrExchange()
	inner := map[string]any{"a": int64(1)}
	dict := map[string]any{"info": inner}
	if got := derefScalar(this.SafeDict(dict, "info")); !reflect.DeepEqual(got, inner) {
		t.Errorf("present dict: got %#v, want %#v", got, inner)
	}
	if absent := this.SafeDict(dict, "missing"); derefScalar(absent) != nil {
		t.Errorf("absent key: got %#v, want nil", absent)
	}
}

func TestSafePointerIsNotTruthy(t *testing.T) {
	this := newSafePtrExchange()
	if got := derefScalar(this.SafeString(map[string]any{}, "missing")); got != nil {
		t.Errorf("derefScalar(absent pointer) = %#v, want nil", got)
	}
	present := this.SafeString(map[string]any{"k": "10"}, "k")
	assertPtrEq(t, "present", present, "10")
	if derefScalar(present) != "10" {
		t.Errorf("derefScalar(&\"10\") = %#v, want \"10\"", derefScalar(present))
	}
	if StringLe(present, "20") != StringLe("10", "20") || StringLe("5", present) != StringLe("5", "10") {
		t.Errorf("StringLe pointer mismatch")
	}
	assertPtrEq(t, "SafeInteger(&7)", this.SafeInteger(map[string]any{"k": int64(7)}, "k"), int64(7))
}

func TestSafeStringNumericDefaultStillSurfaces(t *testing.T) {
	this := newSafePtrExchange()
	assertPtrEq(t, "numeric default", this.SafeString(map[string]any{}, "k", 0), "0")
	assertPtrEq(t, "int default", this.SafeInteger(map[string]any{}, "k", 5), int64(5))
	assertPtrEq(t, "float default", this.SafeFloat(map[string]any{}, "k", 2), 2.0)
}
