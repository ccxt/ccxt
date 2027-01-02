package ccxt

import (
	"testing"
	"time"
)

func TestDispatchMessageSettlesAfterHandlerReturns(t *testing.T) {
	client := NewClient("", nil, nil, nil, nil)
	first, second := client.NewFuture("first"), client.NewFuture("second")
	type observation struct {
		secondPending bool
		rewatched     *Future
	}
	observed := make(chan observation, 1)
	go func() {
		<-first.Await()
		observed <- observation{client.FutureHas("second"), client.NewFuture("second")}
	}()
	client.OnMessageCallback = func(any, any) {
		client.Resolve("a", "first")
		select {
		case got := <-observed:
			observed <- got
		case <-time.After(200 * time.Millisecond):
		}
		client.Resolve("b", "second")
	}
	client.DispatchMessage(client, "frame")
	var got observation
	select {
	case got = <-observed:
	case <-time.After(5 * time.Second):
		t.Fatal("the waiter on the first hash was never woken")
	}
	if got.secondPending || got.rewatched == second {
		t.Fatalf("unexpected eager settle observation: pending=%v sameFuture=%v", got.secondPending, got.rewatched == second)
	}
	select {
	case result := <-second.Await():
		if result.Err != nil || result.Value != "b" {
			t.Fatalf("second future settled with %v / %v, want b", result.Value, result.Err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("the second future was never settled")
	}
}
