package ccxt

import (
	"errors"
	"testing"
	"time"
)

func TestWatchThrottlesSubscriptions(t *testing.T) {
	for _, name := range []string{"Watch", "WatchMultiple"} {
		t.Run(name, func(t *testing.T) {
			ex := &Exchange{}
			ex.DerivedExchange = ex
			ex.initSafeMaps()
			ex.EnableRateLimit = true
			watch, hash := ex.Watch, any("ticker")
			if name == "WatchMultiple" {
				watch, hash = ex.WatchMultiple, []string{"ticker"}
			}
			subscribe := func(client *WSClient) error {
				t.Helper()
				client.StartedConnecting = true
				client.Connected.(*Future).Resolve(true)
				defer client.Reject(errors.New("test complete"))
				result, _ := receiveWithin(t, watch(client.Url, hash, "subscribe"))
				return result.Err
			}
			ex.Options.Store("ws", map[string]any{"cost": 3})
			client := ex.Client("wss://example.invalid/default")
			limiter, ok := client.Throttle.(*Throttler)
			if !ok {
				t.Fatalf("default throttle = %T, want *Throttler", client.Throttle)
			}
			if err := subscribe(client); err == nil {
				t.Fatal("expected the disconnected write to fail")
			}
			state := <-limiter.state
			limiter.state <- state
			if state.Tokens != -3 {
				t.Errorf("tokens after subscription = %v, want -3", state.Tokens)
			}
			denied := errors.New("throttle denied subscription")
			ex.Options.Store("ws", map[string]any{"cost": 3, "Throttle": func(cost any) error {
				if cost != 3 {
					t.Errorf("callback cost = %v, want 3", cost)
				}
				return denied
			}})
			if err := subscribe(ex.Client("wss://example.invalid/custom")); err != denied {
				t.Errorf("watch error = %v, want %v", err, denied)
			}
		})
	}
}

func TestClientSendNotConnectedDoesNotBlock(t *testing.T) {
	client := NewClient("wss://example.invalid", nil, nil, nil, nil)
	select {
	case received := <-client.SendAsync(map[string]any{"op": "subscribe"}):
		if received.Err == nil {
			t.Fatalf("expected an error on the channel, got %v", received.Value)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("Send blocked: nothing was sent on the channel when not connected")
	}
}
