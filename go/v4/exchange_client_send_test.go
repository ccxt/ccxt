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
			watch := ex.Watch
			var hash any = "ticker"
			if name == "WatchMultiple" {
				watch = ex.WatchMultiple
				hash = []string{"ticker"}
			}
			subscribe := func(client *WSClient) error {
				t.Helper()
				// Skip dialing but leave the socket absent. The failed write settles
				// the watch after throttling, without sleeps or network traffic.
				client.StartedConnecting = true
				client.Connected.(*Future).Resolve(true)
				defer client.Reject(errors.New("test complete"))
				select {
				case result := <-watch(client.Url, hash, "subscribe"):
					return result.Err
				case <-time.After(2 * time.Second):
					t.Fatal("watch did not settle")
					return nil
				}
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

// Send must not block forever when the client is not connected. The nil
// Connection branch previously rejected the internal future but never sent on
// the returned channel, so callers doing `<-client.SendAsync(msg)` (see Exchange.watch)
// would hang indefinitely after a disconnect.
func TestClientSendNotConnectedDoesNotBlock(t *testing.T) {
	client := NewClient("wss://example.invalid", nil, nil, nil, nil)
	// a freshly constructed client has a nil Connection

	ch := client.SendAsync(map[string]any{"op": "subscribe"})

	select {
	case received := <-ch:
		if received.Err == nil {
			t.Fatalf("expected an error on the channel, got %v", received.Value)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("Send blocked: nothing was sent on the channel when not connected")
	}
}
