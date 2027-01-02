package ccxt

import (
	"runtime"
	"sync"
	"testing"
	"time"
)

func testResolveClient() *Client { return NewClient("", nil, nil, nil, nil) }

func assertResolveNeverHangs(t *testing.T, iters int, label string, step func(i int, done chan struct{})) {
	t.Helper()
	prev := runtime.GOMAXPROCS(4)
	defer runtime.GOMAXPROCS(prev)
	for i := 0; i < iters; i++ {
		done := make(chan struct{})
		step(i, done)
		select {
		case <-done:
		case <-time.After(100 * time.Millisecond):
			t.Fatalf("%s lost wakeup at iteration %d", label, i)
		}
	}
}

func TestFutureAwaitConcurrentResolveNeverHangs(t *testing.T) {
	assertResolveNeverHangs(t, 100000, "Future.Await", func(i int, done chan struct{}) {
		fut := NewFuture()
		go func() { <-fut.Await(); close(done) }()
		fut.Resolve(i)
	})
}

func TestFutureRaceConcurrentResolveNeverHangs(t *testing.T) {
	assertResolveNeverHangs(t, 20000, "FutureRace", func(i int, done chan struct{}) {
		futs := []*Future{NewFuture(), NewFuture(), NewFuture()}
		go func() { <-FutureRace(futs).Await(); close(done) }()
		futs[i%3].Resolve(i)
	})
}

func TestClientRejectAbsentHash(t *testing.T) {
	for _, hash := range []any{nil, (*string)(nil), ""} {
		client := testResolveClient()
		first, second := client.Future("ticker"), client.Future("trades")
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

func TestClientRejectRetainedWithoutWaiter(t *testing.T) {
	client, hash := testResolveClient(), "ticker:BTC/USDT"
	client.Reject(NewError("NetworkError", "boom"), hash)
	f := client.NewFuture(hash)
	select {
	case received := <-f.Await():
		if v := outcomeOf(received); func() bool { _, ok := v.(error); return !ok }() {
			t.Fatalf("expected retained error, got %v", v)
		}
	case <-time.After(100 * time.Millisecond):
		t.Fatalf("retained rejection was not delivered")
	}
	f2 := client.NewFuture(hash)
	select {
	case received := <-f2.Await():
		t.Fatalf("stale rejection served twice: %v", outcomeOf(received))
	case <-time.After(30 * time.Millisecond):
	}
	client.Resolve("fresh", hash)
	if v := outcomeOf(<-f2.Await()); v != "fresh" {
		t.Fatalf("expected fresh, got %v", v)
	}
}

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
