package ccxt

import (
	"runtime"
	"sync"
	"testing"
	"time"
)

// ---------------------------------------------------------------------------
// Regression tests for the ws future resolve races
// https://github.com/ccxt/ccxt/issues/29586 (lost wakeup, consumer hangs)
// ---------------------------------------------------------------------------

// lostWakeupTimeout is how long a consumer may take to wake before the wakeup
// counts as lost. An overloaded machine can deliver a wakeup well over 100 ms
// late, so it is far longer than any stall; it is only spent on a real loss.
const lostWakeupTimeout = 10 * time.Second

func testResolveClient() *Client {
	// the futures, rejections and pong state live in the client's own owner
	// goroutine, which NewClient starts before it returns the client
	return NewClient("", nil, nil, nil, nil)
}

// Await checks resolved state and appends its subscriber under one lock, so
// a concurrent Resolve can never notify an empty subscriber list and strand
// the consumer. Before the fix the check and the append used two different
// mutexes and a resolve landing in the gap hung the consumer forever.
func TestFutureAwaitConcurrentResolveNeverHangs(t *testing.T) {
	prev := runtime.GOMAXPROCS(4)
	defer runtime.GOMAXPROCS(prev)
	const iters = 100000
	for i := 0; i < iters; i++ {
		fut := NewFuture()
		got := make(chan struct{})
		go func() {
			<-fut.Await()
			close(got)
		}()
		fut.Resolve(i)
		select {
		case <-got:
		case <-time.After(lostWakeupTimeout):
			t.Fatalf("lost wakeup: consumer hung at iteration %d", i)
		}
	}
}

// FutureRace subscribes under the same lock as its resolved check, a resolve
// landing between the two would otherwise never wake the racer.
func TestFutureRaceConcurrentResolveNeverHangs(t *testing.T) {
	prev := runtime.GOMAXPROCS(4)
	defer runtime.GOMAXPROCS(prev)
	const iters = 20000
	for i := 0; i < iters; i++ {
		futs := []*Future{NewFuture(), NewFuture(), NewFuture()}
		done := make(chan struct{})
		go func() {
			<-FutureRace(futs).Await()
			close(done)
		}()
		futs[i%3].Resolve(i)
		select {
		case <-done:
		case <-time.After(lostWakeupTimeout):
			t.Fatalf("FutureRace lost a wakeup at iteration %d", i)
		}
	}
}

func TestClientRejectAbsentHash(t *testing.T) {
	for _, hash := range []any{nil, (*string)(nil), ""} {
		client := testResolveClient()
		first := client.Future("ticker")
		second := client.Future("trades")
		err := NewError("NetworkError", "unmatched subscription")
		client.Reject(err, hash)
		for _, pending := range []<-chan AsyncResult[any]{first, second} {
			select {
			case result := <-pending:
				if result.Err != err {
					t.Fatalf("hash %T: got %v, want %v", hash, result.Err, err)
				}
			case <-time.After(time.Second):
				t.Fatalf("hash %T left a watcher pending", hash)
			}
		}
	}
}

func TestClientConcurrentSubscriptionGroup(t *testing.T) {
	client := testResolveClient()
	const key = "channels"
	var wg sync.WaitGroup
	for _, channel := range []string{"ticker", "trades", "orderbook", "candles"} {
		wg.Add(1)
		go func() {
			defer wg.Done()
			group := SubscriptionGroup(client, key)
			SafeMapStore(group, channel, channel)
			if SafeMapToMap(group)[channel] != channel {
				t.Errorf("missing own channel %s", channel)
			}
		}()
	}
	wg.Wait()
	if got := SafeMapToMap(SubscriptionGroup(client, key)); len(got) != 4 {
		t.Fatalf("lost concurrent subscriptions: %v", got)
	}
}

// An error rejected while no consumer future exists is retained, ts parity,
// and fails the next NewFuture fast, drained exactly once.
func TestClientRejectRetainedWithoutWaiter(t *testing.T) {
	client := testResolveClient()
	hash := "ticker:BTC/USDT"
	client.Reject(NewError("NetworkError", "boom"), hash)
	f := client.NewFuture(hash)
	select {
	case received := <-f.Await():
		v := outcomeOf(received)
		if _, isErr := v.(error); !isErr {
			t.Fatalf("expected retained error, got %v", v)
		}
	case <-time.After(100 * time.Millisecond):
		t.Fatalf("retained rejection was not delivered")
	}
	// drained once: the next consumer is not poisoned by the old error
	f2 := client.NewFuture(hash)
	select {
	case received := <-f2.Await():
		v := outcomeOf(received)
		t.Fatalf("stale rejection served twice: %v", v)
	case <-time.After(30 * time.Millisecond):
	}
	client.Resolve("fresh", hash)
	if v := outcomeOf(<-f2.Await()); v != "fresh" {
		t.Fatalf("expected fresh, got %v", v)
	}
}

// NewFuture and Reject touch the same rejections map, which one owner goroutine
// now holds alone; concurrent consumer and reject traffic must stay clean.
func TestClientRejectionsAccessRaceClean(t *testing.T) {
	client := testResolveClient()
	var wg sync.WaitGroup
	for g := 0; g < 4; g++ {
		wg.Add(2)
		go func() {
			defer wg.Done()
			for i := 0; i < 3000; i++ {
				client.NewFuture("h")
				client.Resolve(i, "h")
			}
		}()
		go func() {
			defer wg.Done()
			for i := 0; i < 3000; i++ {
				client.Reject(NewError("NetworkError", "x"), "h")
			}
		}()
	}
	wg.Wait()
}
