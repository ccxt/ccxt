package ccxt

import (
	"errors"
	"strings"
	"testing"
	"time"
)

// outcomeOf folds one async result back into the single value tests compare: the error, else the value.
func outcomeOf(r AsyncResult[any]) any {
	if r.Err != nil {
		return r.Err
	}
	return r.Value
}

func receiveWithin(t *testing.T, ch <-chan AsyncResult[any]) (AsyncResult[any], bool) {
	t.Helper()
	select {
	case r, ok := <-ch:
		return r, ok
	case <-time.After(2 * time.Second):
		t.Fatal("timed out waiting for an async result")
	}
	return AsyncResult[any]{}, false
}

func TestErrorFamilyHierarchy(t *testing.T) {
	cases := []struct {
		name   string
		value  error
		family map[ErrorType]bool
		want   bool
	}{
		{"BadRequest is ExchangeError", BadRequest("x"), ExchangeErrorFamily, true},
		{"BadRequest is BadRequest", BadRequest("x"), BadRequestFamily, true},
		{"BadSymbol is BadRequest", BadSymbol("x"), BadRequestFamily, true},
		{"ExchangeError is not BadRequest", ExchangeError("x"), BadRequestFamily, false},
		{"MarginModeAlreadySet is NoChange", MarginModeAlreadySet("x"), NoChangeFamily, true},
		{"MarginModeAlreadySet is OperationRejected", MarginModeAlreadySet("x"), OperationRejectedFamily, true},
		{"MarginModeAlreadySet is ExchangeError", MarginModeAlreadySet("x"), ExchangeErrorFamily, true},
		{"MarginModeAlreadySet is not InvalidOrder", MarginModeAlreadySet("x"), InvalidOrderFamily, false},
		{"NetworkError is not ExchangeError", NetworkError("x"), ExchangeErrorFamily, false},
		{"RequestTimeout is NetworkError", RequestTimeout("x"), NetworkErrorFamily, true},
		{"RequestTimeout is OperationFailed", RequestTimeout("x"), OperationFailedFamily, true},
		{"unknown type is not ExchangeError", NewError("Exception", "x"), ExchangeErrorFamily, false},
	}
	for _, c := range cases {
		if got := c.family[c.value.(*Error).Type]; got != c.want {
			t.Errorf("%s: family test = %v, want %v", c.name, got, c.want)
		}
	}
	// every family holds exactly the types whose parent chain reaches its root
	families := map[ErrorType]map[ErrorType]bool{"ExchangeError": ExchangeErrorFamily, "OperationFailed": OperationFailedFamily, "NoChange": NoChangeFamily, "BadSymbol": BadSymbolFamily}
	for root, family := range families {
		for typ := range ErrorParents {
			descends := false
			for current, seen := typ, 0; seen <= len(ErrorParents); seen++ {
				if current == root {
					descends = true
					break
				}
				current = ErrorParents[current]
			}
			if family[typ] != descends {
				t.Errorf("%sFamily[%s] = %v, want %v", root, typ, family[typ], descends)
			}
		}
	}
}

func TestErrorParentsTopLevel(t *testing.T) {
	for _, name := range []ErrorType{"ExchangeError", "OperationFailed", "UnsubscribeError"} {
		if parent := ErrorParents[name]; parent != "BaseError" {
			t.Errorf("ErrorParents[%s] = %q, want BaseError", name, parent)
		}
	}
	if parent := ErrorParents["MarginModeAlreadySet"]; parent != "NoChange" {
		t.Errorf("ErrorParents[MarginModeAlreadySet] = %q, want NoChange", parent)
	}
	if _, ok := ErrorParents["BaseError"]; ok {
		t.Error("BaseError is the root and has no parent")
	}
}

func runCore(body func()) <-chan AsyncResult[any] {
	ch := make(chan AsyncResult[any], 1)
	go func() {
		defer close(ch)
		defer ReturnPanicError(ch)
		body()
		ch <- AsyncResult[any]{Value: "done"}
	}()
	return ch
}

func TestReturnPanicErrorSendsOriginalError(t *testing.T) {
	original := InvalidOrder("bad order")
	r, ok := receiveWithin(t, runCore(func() { panic(original) }))
	if !ok || r.Err != original {
		t.Fatalf("expected the original error value, got %#v (ok=%v)", r.Err, ok)
	}
	if kept, _ := r.Err.(*Error); kept == nil || !InvalidOrderFamily[kept.Type] || NetworkErrorFamily[kept.Type] {
		t.Fatalf("error lost its ccxt type: %v", r.Err)
	}
}

func TestReturnPanicErrorWrapsNonError(t *testing.T) {
	r, ok := receiveWithin(t, runCore(func() { panic("boom message") }))
	if !ok || r.Err == nil {
		t.Fatalf("expected an error, got %#v", r)
	}
	if !strings.Contains(r.Err.Error(), "boom message") {
		t.Fatalf("message lost: %v", r.Err)
	}
}

func TestReturnPanicErrorBreakSendsNothing(t *testing.T) {
	r, ok := receiveWithin(t, runCore(func() { panic("break") }))
	if ok {
		t.Fatalf("break must send nothing, got %#v", r)
	}
}

func resolvedTask(v any) <-chan AsyncResult[any] {
	ch := make(chan AsyncResult[any], 1)
	ch <- AsyncResult[any]{Value: v}
	close(ch)
	return ch
}

func failedTask(err error, delay time.Duration) <-chan AsyncResult[any] {
	ch := make(chan AsyncResult[any], 1)
	go func() {
		time.Sleep(delay)
		ch <- AsyncResult[any]{Err: err}
		close(ch)
	}()
	return ch
}

func TestPromiseAllValues(t *testing.T) {
	fut := NewFuture()
	fut.Resolve("future")
	r := <-PromiseAllTyped[any, AsyncResult[any]](resolvedTask(1), fut.Await())
	values := r.Value
	if r.Err != nil || len(values) != 2 || values[0] != 1 || values[1] != "future" {
		t.Fatalf("unexpected result %#v", r)
	}
	typed := make(chan EndpointResult[map[string]any], 1)
	typed <- EndpointResult[map[string]any]{Value: map[string]any{"ok": true}}
	close(typed)
	rt := <-PromiseAllTyped[map[string]any, EndpointResult[map[string]any]](typed)
	if rt.Err != nil || len(rt.Value) != 1 || rt.Value[0]["ok"] != true {
		t.Fatalf("unexpected typed result %#v", rt)
	}
}

func TestPromiseAllFirstFailureByIndex(t *testing.T) {
	first := NetworkError("first")
	second := ExchangeError("second")
	// the index-1 task fails later than the index-2 one; index order still wins
	r := <-PromiseAllTyped[any, AsyncResult[any]](resolvedTask(1), failedTask(first, 50*time.Millisecond), failedTask(second, 0))
	if r.Err != first {
		t.Fatalf("expected the first failure by index, got %#v", r.Err)
	}
}

func TestFutureRejectDeliversErr(t *testing.T) {
	original := AuthenticationError("denied")
	f := NewFuture()
	f.Reject(original)
	r := <-f.Await()
	if r.Err != original || r.Value != nil {
		t.Fatalf("expected {Err: original}, got %#v", r)
	}
	g := NewFuture()
	g.Reject("text reason")
	if r := <-g.Await(); r.Err == nil || !strings.Contains(r.Err.Error(), "text reason") {
		t.Fatalf("non-error reason must become an error keeping its text, got %#v", r)
	}
}

func expectPanic(t *testing.T, want error, fn func()) {
	t.Helper()
	defer func() {
		r := recover()
		if r == nil {
			t.Fatalf("expected a panic with %v", want)
		}
		if err, ok := r.(error); !ok || err != want {
			t.Fatalf("expected panic value %#v, got %#v", want, r)
		}
	}()
	fn()
}

func TestPanicOnErrorOutcomes(t *testing.T) {
	original := OrderNotFound("gone")
	expectPanic(t, original, func() { PanicOnError(AsyncResult[any]{Err: original}) })
	expectPanic(t, original, func() { PanicOnError(EndpointResult[[]any]{Err: original}) })
	expectPanic(t, original, func() { PanicOnError(original) })
	expectPanic(t, original, func() { PanicOnError([]any{1, []any{"ok", original}, errors.New("later")}) })
	if v := PanicOnError(AsyncResult[any]{Value: "v"}); v != "v" {
		t.Fatalf("AsyncResult value not returned: %v", v)
	}
	if v := PanicOnError(EndpointResult[[]any]{Raw: "raw"}); v != "raw" {
		t.Fatalf("EndpointResult raw not returned: %v", v)
	}
	if v := PanicOnError("plain"); v != "plain" {
		t.Fatalf("plain value not returned: %v", v)
	}
}

func TestEndpointResultChecked(t *testing.T) {
	original := BadRequest("no")
	expectPanic(t, original, func() { EndpointResult[string]{Err: original}.Checked() })
	if v := (EndpointResult[string]{Value: "ok"}).Checked(); v != "ok" {
		t.Fatalf("Checked value = %q", v)
	}
}
