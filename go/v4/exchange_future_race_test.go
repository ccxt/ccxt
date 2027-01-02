package ccxt

import (
	"errors"
	"runtime"
	"sync"
	"testing"
	"time"
)

func newFutures(n int) []*Future {
	futures := make([]*Future, n)
	for i := range futures {
		futures[i] = NewFuture()
	}
	return futures
}

func afterDelay(d time.Duration, fn func()) {
	go func() {
		time.Sleep(d)
		fn()
	}()
}

func awaitOutcomeWithin(t *testing.T, ch <-chan AsyncResult[any], d time.Duration) any {
	t.Helper()
	select {
	case received := <-ch:
		return outcomeOf(received)
	case <-time.After(d):
		t.Fatal("timed out")
		return nil
	}
}

func assertFutureVal(t *testing.T, ch <-chan AsyncResult[any], want any) {
	t.Helper()
	if got := awaitOutcomeWithin(t, ch, time.Second); got != want {
		t.Fatalf("expected %v, got %v", want, got)
	}
}

func assertFutureErr(t *testing.T, ch <-chan AsyncResult[any], wantMsg string) {
	t.Helper()
	got := awaitOutcomeWithin(t, ch, time.Second)
	err, ok := got.(error)
	if !ok {
		t.Fatalf("expected error, got %T: %v", got, got)
	}
	if wantMsg != "" && err.Error() != wantMsg {
		t.Fatalf("expected %q, got %q", wantMsg, err.Error())
	}
}

func assertFutureNoResolve(t *testing.T, ch <-chan AsyncResult[any], d time.Duration) {
	t.Helper()
	select {
	case received := <-ch:
		t.Fatalf("did not expect a result, got %v", outcomeOf(received))
	case <-time.After(d):
	}
}

func baselineGoroutines() int {
	runtime.GC()
	time.Sleep(50 * time.Millisecond)
	return runtime.NumGoroutine()
}

func TestFutureResolve(t *testing.T) {
	f := NewFuture()
	f.Resolve("test")
	assertFutureVal(t, f.Await(), "test")
}

func TestFutureResolveNil(t *testing.T) {
	f := NewFuture()
	f.Resolve()
	assertFutureVal(t, f.Await(), nil)
}

func TestFutureReject(t *testing.T) {
	f := NewFuture()
	f.Reject(errors.New("test error"))
	assertFutureErr(t, f.Await(), "test error")
}

func TestFutureAwaitBeforeResolve(t *testing.T) {
	f := NewFuture()
	ch := f.Await()
	afterDelay(10*time.Millisecond, func() { f.Resolve("delayed") })
	assertFutureVal(t, ch, "delayed")
}

func TestFutureAwaitAfterResolve(t *testing.T) {
	f := NewFuture()
	f.Resolve("immediate")
	assertFutureVal(t, f.Await(), "immediate")
}

func TestFutureAwaitBeforeReject(t *testing.T) {
	f := NewFuture()
	ch := f.Await()
	afterDelay(10*time.Millisecond, func() { f.Reject(errors.New("delayed error")) })
	assertFutureErr(t, ch, "delayed error")
}

func TestFutureAwaitAfterReject(t *testing.T) {
	f := NewFuture()
	f.Reject(errors.New("already rejected"))
	assertFutureErr(t, f.Await(), "already rejected")
}

func TestFutureResolveOnlyOnce(t *testing.T) {
	f := NewFuture()
	f.Resolve("first")
	f.Resolve("second")
	assertFutureVal(t, f.Await(), "first")
}

func TestFutureRejectOnlyOnce(t *testing.T) {
	f := NewFuture()
	f.Reject(errors.New("first error"))
	f.Reject(errors.New("second error"))
	assertFutureErr(t, f.Await(), "first error")
}

func TestFutureResolveAfterRejectIgnored(t *testing.T) {
	f := NewFuture()
	f.Reject(errors.New("rejected"))
	f.Resolve("too late")
	assertFutureErr(t, f.Await(), "")
}

func TestFutureRejectAfterResolveIgnored(t *testing.T) {
	f := NewFuture()
	f.Resolve("resolved")
	f.Reject(errors.New("too late"))
	assertFutureVal(t, f.Await(), "resolved")
}

func TestFutureMultipleAwaiters(t *testing.T) {
	f := NewFuture()
	const n = 10
	results := make([]any, n)
	var wg sync.WaitGroup
	wg.Add(n)
	for i := 0; i < n; i++ {
		go func(idx int) {
			defer wg.Done()
			results[idx] = outcomeOf(<-f.Await())
		}(i)
	}
	time.Sleep(10 * time.Millisecond)
	f.Resolve("shared")
	wg.Wait()
	for i, r := range results {
		if r != "shared" {
			t.Errorf("awaiter %d: expected 'shared', got %v", i, r)
		}
	}
}

func TestRaceWithPrecompletedFuture(t *testing.T) {
	f := newFutures(2)
	f[0].Resolve("immediate success")
	assertFutureVal(t, FutureRace(f).Await(), "immediate success")
}

func TestRaceSuccessAfter(t *testing.T) {
	f := newFutures(2)
	race := FutureRace(f)
	afterDelay(10*time.Millisecond, func() { f[0].Resolve("first") })
	assertFutureVal(t, race.Await(), "first")
}

func TestRaceSuccessBefore(t *testing.T) {
	f := newFutures(2)
	race := FutureRace(f)
	f[0].Resolve("first")
	assertFutureVal(t, race.Await(), "first")
}

func TestRaceReturnFirstException(t *testing.T) {
	f := NewFuture()
	race := FutureRace([]*Future{f})
	f.Reject(errors.New("Error in future1"))
	assertFutureErr(t, race.Await(), "Error in future1")
}

func TestRaceMixedOutcomes(t *testing.T) {
	f := newFutures(2)
	race := FutureRace(f)
	f[0].Resolve("first")
	afterDelay(50*time.Millisecond, func() { f[1].Reject(errors.New("Error in future2")) })
	assertFutureVal(t, race.Await(), "first")
}

func TestRaceRejectionWins(t *testing.T) {
	f := newFutures(2)
	race := FutureRace(f)
	f[0].Reject(errors.New("fast error"))
	assertFutureErr(t, race.Await(), "fast error")
}

func TestRaceAllReject(t *testing.T) {
	f := newFutures(2)
	race := FutureRace(f)
	afterDelay(10*time.Millisecond, func() { f[0].Reject(errors.New("error1")) })
	afterDelay(20*time.Millisecond, func() { f[1].Reject(errors.New("error2")) })
	assertFutureErr(t, race.Await(), "error1")
}

func TestRaceTimeout(t *testing.T) {
	f := NewFuture()
	assertFutureNoResolve(t, FutureRace([]*Future{f}).Await(), 100*time.Millisecond)
	f.Resolve("late")
}

func TestRaceCompletesWithinDeadline(t *testing.T) {
	f := newFutures(2)
	afterDelay(10*time.Millisecond, func() { f[0].Resolve("completed first") })
	assertFutureVal(t, FutureRace(f).Await(), "completed first")
}

func TestRaceSingleFuture(t *testing.T) {
	f := NewFuture()
	race := FutureRace([]*Future{f})
	afterDelay(10*time.Millisecond, func() { f.Resolve("only") })
	assertFutureVal(t, race.Await(), "only")
}

func TestRaceManyFuturesOneResolves(t *testing.T) {
	futures := newFutures(100)
	race := FutureRace(futures)
	futures[49].Resolve("winner")
	assertFutureVal(t, race.Await(), "winner")
	for _, f := range futures {
		f.Resolve("done")
	}
}

func TestRaceSecondFutureWins(t *testing.T) {
	f := newFutures(2)
	race := FutureRace(f)
	afterDelay(50*time.Millisecond, func() { f[0].Resolve("slow") })
	afterDelay(5*time.Millisecond, func() { f[1].Resolve("fast") })
	assertFutureVal(t, race.Await(), "fast")
}

func TestRaceEmptyFutures(t *testing.T) {
	assertFutureNoResolve(t, FutureRace([]*Future{}).Await(), 100*time.Millisecond)
}

func TestRaceConcurrentResolves(t *testing.T) {
	const n = 50
	futures := newFutures(n)
	race := FutureRace(futures)
	var wg sync.WaitGroup
	wg.Add(n)
	for i := 0; i < n; i++ {
		go func(idx int) { defer wg.Done(); futures[idx].Resolve(idx) }(i)
	}
	result := awaitOutcomeWithin(t, race.Await(), time.Second)
	idx, ok := result.(int)
	if !ok || idx < 0 || idx >= n {
		t.Fatalf("expected int in [0,%d), got %T: %v", n, result, result)
	}
	wg.Wait()
}

func TestRaceResultAwaitedMultipleTimes(t *testing.T) {
	f := newFutures(2)
	race := FutureRace(f)
	f[0].Resolve("value")
	assertFutureVal(t, race.Await(), "value")
	assertFutureVal(t, race.Await(), "value")
}

func TestRaceWithPrerejectedFuture(t *testing.T) {
	f := newFutures(2)
	f[0].Reject(errors.New("already failed"))
	assertFutureErr(t, FutureRace(f).Await(), "already failed")
}

func TestRacePrecompletedNotFirst(t *testing.T) {
	f := newFutures(2)
	f[1].Resolve("second was ready")
	assertFutureVal(t, FutureRace(f).Await(), "second was ready")
}

func TestRaceAllPreresolved(t *testing.T) {
	f := newFutures(2)
	f[0].Resolve("first")
	f[1].Resolve("second")
	assertFutureVal(t, FutureRace(f).Await(), "first")
}

func TestRaceWithVariousTypes(t *testing.T) {
	for _, tt := range []struct {
		name  string
		value any
	}{
		{"int", 42}, {"string", "hello"}, {"nil", nil}, {"slice", []int{1, 2, 3}},
		{"map", map[string]int{"a": 1}}, {"bool", true}, {"float", 3.14},
	} {
		t.Run(tt.name, func(t *testing.T) {
			f := NewFuture()
			race := FutureRace([]*Future{f})
			f.Resolve(tt.value)
			got := awaitOutcomeWithin(t, race.Await(), time.Second)
			if tt.value == nil && got != nil {
				t.Fatalf("expected nil, got %v", got)
			}
		})
	}
}

func TestRaceRepeatedOnSameFutures(t *testing.T) {
	f := newFutures(2)
	race1, race2 := FutureRace(f), FutureRace(f)
	f[0].Resolve("shared value")
	assertFutureVal(t, race1.Await(), "shared value")
	assertFutureVal(t, race2.Await(), "shared value")
}

func TestFutureRaceGoroutineLeak(t *testing.T) {
	const numFutures, iterations = 200, 50
	baseGoroutines := baselineGoroutines()
	for i := 0; i < iterations; i++ {
		futures := newFutures(numFutures)
		race := FutureRace(futures)
		futures[0].Resolve("trade_data")
		if result := outcomeOf(<-race.Await()); result != "trade_data" {
			t.Fatalf("expected trade_data, got %v", result)
		}
	}
	time.Sleep(100 * time.Millisecond)
	goroutines := baselineGoroutines()
	leaked := goroutines - baseGoroutines
	t.Logf("base goroutines: %d, current: %d, leaked: %d", baseGoroutines, goroutines, leaked)
	if leaked > numFutures*2 {
		t.Errorf("goroutine leak detected: %d goroutines above baseline (max allowed: %d)", leaked, numFutures*2)
	}
}

func TestFutureRaceGoroutineGrowthUnresolved(t *testing.T) {
	const numFutures, iterations = 200, 20
	baseGoroutines := baselineGoroutines()
	allFutures := make([][]*Future, iterations)
	for i := 0; i < iterations; i++ {
		futures := newFutures(numFutures)
		allFutures[i] = futures
		race := FutureRace(futures)
		futures[0].Resolve("data")
		<-race.Await()
	}
	time.Sleep(100 * time.Millisecond)
	goroutines := runtime.NumGoroutine()
	leaked := goroutines - baseGoroutines
	t.Logf("base goroutines: %d, current: %d, leaked: %d", baseGoroutines, goroutines, leaked)
	if leaked > iterations*5 {
		t.Errorf("goroutine leak detected: %d goroutines above baseline (max allowed: %d)", leaked, iterations*5)
	}
	for _, futures := range allFutures {
		for _, f := range futures {
			f.Resolve("cleanup")
		}
	}
}

func TestFutureRaceGoroutineCountIsConstant(t *testing.T) {
	before := baselineGoroutines()
	const n = 500
	futures := newFutures(n)
	_ = FutureRace(futures)
	runtime.Gosched()
	time.Sleep(10 * time.Millisecond)
	spawned := runtime.NumGoroutine() - before
	t.Logf("futures: %d, goroutines spawned: %d", n, spawned)
	if spawned > 10 {
		t.Errorf("expected O(1) goroutines, but %d were spawned for %d futures", spawned, n)
	}
	futures[0].Resolve("done")
}

func TestFutureSubscribersCleanedAfterResolve(t *testing.T) {
	f := NewFuture()
	for i := 0; i < 10; i++ {
		f.Await()
	}
	subCount := func() int { st := f.takeState(); n := len(st.subs); f.putState(st); return n }
	if got := subCount(); got != 10 {
		t.Fatalf("expected 10 subscribers before resolve, got %d", got)
	}
	f.Resolve("done")
	if got := subCount(); got != 0 {
		t.Errorf("expected 0 subscribers after resolve, got %d", got)
	}
}

func TestFutureConcurrentResolveRejectNoPanic(t *testing.T) {
	const goroutines = 100
	f := NewFuture()
	var wg sync.WaitGroup
	wg.Add(goroutines)
	for i := 0; i < goroutines; i++ {
		go func(idx int) {
			defer wg.Done()
			if idx%2 == 0 {
				f.Resolve(idx)
			} else {
				f.Reject(errors.New("err"))
			}
		}(i)
	}
	wg.Wait()
	awaitOutcomeWithin(t, f.Await(), time.Second)
}

func TestRaceConcurrentStress(t *testing.T) {
	const races, futuresPerRace = 50, 20
	var wg sync.WaitGroup
	wg.Add(races)
	for r := 0; r < races; r++ {
		go func() {
			defer wg.Done()
			futures := newFutures(futuresPerRace)
			race := FutureRace(futures)
			futures[futuresPerRace/2].Resolve("ok")
			select {
			case received := <-race.Await():
				if outcomeOf(received) != "ok" {
					panic("unexpected result")
				}
			case <-time.After(5 * time.Second):
				panic("timed out in stress test")
			}
			for _, f := range futures {
				f.Resolve("cleanup")
			}
		}()
	}
	wg.Wait()
}
