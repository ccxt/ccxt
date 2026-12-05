package ccxt

import (
	"testing"
	"time"
)

func newNeverConnectedWSClient(url string) *WSClient {
	return &WSClient{Client: NewClient(url, nil, nil, nil, nil)}
}

// TestWSClientCloseWithoutConnectionResolves pins the never-connected close
// path. NewClient installs a pending Disconnected future, so a client that
// never dialed leaves HasConnection false and the old Close returned that
// future unresolved; BaseExchange.Close then waited on it forever and only
// rejected the pending Watch* futures after the wait.
func TestWSClientCloseWithoutConnectionResolves(t *testing.T) {
	ws := newNeverConnectedWSClient("ws://127.0.0.1:1")
	if ws.HasConnection() {
		t.Fatal("test client must not have a connection")
	}
	future := ws.Close()
	if future == nil {
		t.Fatal("Close returned a nil future")
	}
	select {
	case res := <-future.Await():
		if res.Err != nil {
			t.Fatalf("Disconnected resolved with error: %v", res.Err)
		}
	case <-time.After(time.Second):
		t.Fatal("Close returned a Disconnected future that never resolves")
	}
}

// TestWSClientCloseWithoutConnectionInitializesFuture covers a client whose
// Disconnected future was never installed. The old Close type-asserted the nil
// interface and panicked; Close must create the future and resolve it.
func TestWSClientCloseWithoutConnectionInitializesFuture(t *testing.T) {
	ws := newNeverConnectedWSClient("ws://127.0.0.1:1")
	ws.Disconnected = nil
	if ws.HasConnection() {
		t.Fatal("test client must not have a connection")
	}
	future := ws.Close()
	if future == nil {
		t.Fatal("Close returned a nil future")
	}
	select {
	case res := <-future.Await():
		if res.Err != nil {
			t.Fatalf("Disconnected resolved with error: %v", res.Err)
		}
	case <-time.After(time.Second):
		t.Fatal("Close returned a Disconnected future that never resolves")
	}
}

// TestBaseExchangeCloseNeverConnected pins the caller that hung: Close drains
// the ws registry and awaits every returned disconnection future before it
// rejects the client, so a never-connected client must not block the exchange.
func TestBaseExchangeCloseNeverConnected(t *testing.T) {
	url := "ws://127.0.0.1:1"
	ws := newNeverConnectedWSClient(url)
	ex := &BaseExchange{Clients: map[string]*WSClient{url: ws}}
	done := make(chan struct{})
	go func() {
		ex.Close()
		close(done)
	}()
	select {
	case <-done:
	case <-time.After(time.Second):
		t.Fatal("BaseExchange.Close blocked on a never-connected client")
	}
}
