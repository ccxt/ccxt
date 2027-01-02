package ccxt

import (
	"errors"
	"testing"
)

func newOwnedBaseExchange() *BaseExchange          { return &BaseExchange{} }
func newTestWSClient(url string) *WSClient         { return NewWSClient(url, nil, nil, nil, nil, "") }
func wsClientBuilder(c *WSClient) func() *WSClient { return func() *WSClient { return c } }

func assertClientRegistered(t *testing.T, ex *BaseExchange, url string, want bool, msg string) {
	t.Helper()
	if _, ok := ex.Clients[url]; ok != want {
		t.Fatal(msg)
	}
}

func TestWsClientRegistryOwnsOneClientPerUrl(t *testing.T) {
	ex, builds := newOwnedBaseExchange(), 0
	build := func() *WSClient { builds++; return newTestWSClient("wss://a") }
	first, second := ex.wsClientGetOrCreate("wss://a", build), ex.wsClientGetOrCreate("wss://a", build)
	if first == nil || first != second || builds != 1 || ex.Clients["wss://a"] != first {
		t.Fatalf("unexpected get-or-create: first=%v second=%v builds=%d", first, second, builds)
	}
}

func TestWsClientRegistryDeleteIfSame(t *testing.T) {
	ex := newOwnedBaseExchange()
	kept, other := newTestWSClient("wss://b"), newTestWSClient("wss://b")
	ex.wsClientGetOrCreate("wss://b", wsClientBuilder(kept))
	ex.wsClientDeleteIfSame("wss://b", other)
	assertClientRegistered(t, ex, "wss://b", true, "delete-if-same must keep an entry held by another client")
	ex.wsClientDeleteIfSame("wss://b", kept)
	assertClientRegistered(t, ex, "wss://b", false, "delete-if-same must remove the registered client")
}

func TestWsClientRegistryDeleteIfErrored(t *testing.T) {
	ex, client := newOwnedBaseExchange(), newTestWSClient("wss://e")
	ex.wsClientGetOrCreate("wss://e", wsClientBuilder(client))
	ex.wsClientDeleteIfErrored("wss://e")
	assertClientRegistered(t, ex, "wss://e", true, "a healthy client must stay registered")
	client.SetError(errors.New("boom"))
	ex.wsClientDeleteIfErrored("wss://e")
	assertClientRegistered(t, ex, "wss://e", false, "an errored client must be dropped")
}

func TestWsClientRegistryDrainHandsBackEveryClient(t *testing.T) {
	ex, want := newOwnedBaseExchange(), map[string]*WSClient{}
	for _, url := range []string{"wss://c", "wss://d"} {
		client := newTestWSClient(url)
		want[url] = client
		ex.wsClientGetOrCreate(url, wsClientBuilder(client))
	}
	drained := ex.wsClientDrain()
	if len(drained) != len(want) {
		t.Fatalf("drained %d clients, want %d", len(drained), len(want))
	}
	for _, client := range drained {
		if want[client.Url] != client {
			t.Fatalf("drained a client for an unexpected url %s", client.Url)
		}
	}
	if left := len(ex.Clients); left != 0 {
		t.Fatalf("drain must clear the registry, %d entries left", left)
	}
}

func TestWsClientRegistryTypedReadsKeepNil(t *testing.T) {
	ex := newOwnedBaseExchange()
	var missing ClientInterface
	if entry := ex.wsClients()["wss://none"]; entry != nil {
		missing = entry
	}
	if missing != nil || SafeValue(ex.Clients, "wss://none", nil) != nil {
		t.Fatalf("a missing client must read as nil")
	}
	assertClientRegistered(t, ex, "wss://none", false, "Clients map must answer absent for a missing client")
	client := newTestWSClient("wss://f")
	ex.wsClientGetOrCreate("wss://f", wsClientBuilder(client))
	if got, _ := SafeValue(ex.Clients, "wss://f", nil).(*WSClient); got != client {
		t.Fatalf("SafeValue must answer the registered client")
	}
	assertClientRegistered(t, ex, "wss://f", true, "Clients map must see the registered client")
	if ex.wsClientGetOrCreate("wss://g", wsClientBuilder(nil)) != nil {
		t.Fatalf("a failed build must answer nil")
	}
	assertClientRegistered(t, ex, "wss://g", false, "a failed build must not be registered")
}
