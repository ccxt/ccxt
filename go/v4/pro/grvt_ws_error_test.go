package ccxtpro

import (
	"testing"
	"time"

	ccxt "github.com/ccxt/ccxt/go/v4"
)

const (
	btcSubscription = "BTC_USDT_Perp@500"
	ethSubscription = "ETH_USDT_Perp@500"
	btcMessageHash  = "ticker::BTC/USDT:USDT"
	ethMessageHash  = "ticker::ETH/USDT:USDT"
)

func grvtErrorFrame(id int64) map[string]any {
	return map[string]any{
		"jsonrpc": "2.0",
		"error":   map[string]any{"code": 3030, "message": "interval invalid"},
		"id":      id,
		"method":  "subscribe",
	}
}

func grvtSetup() (*Grvt, *ccxt.WSClient) {
	ex := NewGrvt(map[string]any{})
	return ex, ex.Client("wss://unused.invalid/ws")
}

func assertGrvtRejected(t *testing.T, label string, ch <-chan ccxt.AsyncResult[any]) {
	t.Helper()
	select {
	case result := <-ch:
		if result.Err == nil {
			t.Fatalf("%s: expected future to be rejected, got %+v", label, result)
		}
	case <-time.After(2 * time.Second):
		t.Fatalf("%s: watching future was not rejected", label)
	}
}

func TestGrvtHandleErrorMessageRejectsMatchingSubscription(t *testing.T) {
	ex, client := grvtSetup()
	client.SubscriptionSet(btcSubscription, map[string]any{"id": int64(7), "messageHashes": []any{btcMessageHash}})
	future := client.Future(btcMessageHash)
	if !ex.HandleErrorMessage(client, grvtErrorFrame(7)) {
		t.Fatal("expected the error frame to be handled")
	}
	assertGrvtRejected(t, "btc", future)
	if client.SubscriptionHas(btcSubscription) {
		t.Fatal("failed subscription should be dropped so a retry re-sends it")
	}
	if rejections := client.GetRejections(); len(rejections) != 0 {
		t.Fatalf("error was stored under a key nobody awaits: %v", rejections)
	}
}

func TestGrvtHandleErrorMessageDoesNotRejectUnrelatedFutures(t *testing.T) {
	ex, client := grvtSetup()
	client.SubscriptionSet(btcSubscription, map[string]any{"id": int64(7), "messageHashes": []any{btcMessageHash}})
	client.SubscriptionSet(ethSubscription, map[string]any{"id": int64(9), "messageHashes": []any{ethMessageHash}})
	btcFuture, ethFuture := client.Future(btcMessageHash), client.Future(ethMessageHash)
	if !ex.HandleErrorMessage(client, grvtErrorFrame(7)) {
		t.Fatal("expected the error frame to be handled")
	}
	assertGrvtRejected(t, "btc", btcFuture)
	select {
	case result := <-ethFuture:
		t.Fatalf("unrelated subscription must stay pending, got %+v", result)
	case <-time.After(100 * time.Millisecond):
	}
	if !client.SubscriptionHas(ethSubscription) {
		t.Fatal("unrelated subscription must not be dropped")
	}
}

func TestGrvtHandleErrorMessageRejectsMultiSymbolSubscriptionOnce(t *testing.T) {
	ex, client := grvtSetup()
	sub := map[string]any{"id": int64(7), "messageHashes": []any{btcMessageHash, ethMessageHash}}
	client.SubscriptionSet(btcSubscription, sub)
	client.SubscriptionSet(ethSubscription, sub)
	btcFuture, ethFuture := client.Future(btcMessageHash), client.Future(ethMessageHash)
	if !ex.HandleErrorMessage(client, grvtErrorFrame(7)) {
		t.Fatal("expected the error frame to be handled")
	}
	assertGrvtRejected(t, "btc", btcFuture)
	assertGrvtRejected(t, "eth", ethFuture)
	if client.SubscriptionHas(btcSubscription) || client.SubscriptionHas(ethSubscription) {
		t.Fatal("every subscription sharing the failed request id should be dropped")
	}
	if rejections := client.GetRejections(); len(rejections) != 0 {
		t.Fatalf("error was stored under a key nobody awaits: %v", rejections)
	}
}

func TestGrvtHandleErrorMessageDoesNotRetainDuplicateRejection(t *testing.T) {
	ex, client := grvtSetup()
	client.SubscriptionSet(btcSubscription, map[string]any{"id": int64(7), "messageHashes": []string{btcMessageHash, btcMessageHash}})
	future := client.Future(btcMessageHash)
	if !ex.HandleErrorMessage(client, grvtErrorFrame(7)) {
		t.Fatal("expected the error frame to be handled")
	}
	assertGrvtRejected(t, "btc", future)
	if rejections := client.GetRejections(); len(rejections) != 0 {
		t.Fatalf("duplicate rejection would fail the next watch: %v", rejections)
	}
}

func TestGrvtHandleErrorMessageIgnoresNonErrorFrames(t *testing.T) {
	if NewGrvt(map[string]any{}).HandleErrorMessage(nil, map[string]any{"jsonrpc": "2.0", "id": 1, "result": map[string]any{}}) {
		t.Fatal("a frame without an error object must not be handled")
	}
}
