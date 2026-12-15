package ccxt

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

func TestWSClientDrainsInboundBurstBeforeSettling(t *testing.T) {
	if observedLatest := runWSInboundBurst(t, 51); observedLatest != 50 {
		t.Fatalf("consumer observed seq %d, want 50 after draining the buffered burst", observedLatest)
	}
}

const firstFrameAfterBatch = 1024

func TestWSClientDrainBatchCapDoesNotStarveConsumer(t *testing.T) {
	if observedLatest := runWSInboundBurst(t, 1200); observedLatest >= firstFrameAfterBatch {
		t.Fatalf("consumer observed seq %d, want settlement before frame %d", observedLatest, firstFrameAfterBatch)
	}
}

func runWSInboundBurst(t *testing.T, count int) int64 {
	t.Helper()
	serverSentAll := make(chan error, 1)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var upgrader websocket.Upgrader
		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			serverSentAll <- err
			return
		}
		defer conn.Close()
		for i := 0; i < count; i++ {
			messageType := websocket.TextMessage
			if i%2 == 1 {
				messageType = websocket.BinaryMessage
			}
			if err := conn.WriteMessage(messageType, []byte(fmt.Sprintf(`{"seq":%d}`, i))); err != nil {
				serverSentAll <- err
				return
			}
		}
		serverSentAll <- nil
	}))
	defer server.Close()

	url := "ws" + strings.TrimPrefix(server.URL, "http")
	conn, _, err := websocket.DefaultDialer.Dial(url, nil)
	if err != nil {
		t.Fatal(err)
	}
	client := NewWSClient(url, nil, nil, nil, nil, "")
	client.AdoptConnection(conn)
	defer client.Close()

	frame0Entered := make(chan struct{})
	releaseFrame0 := make(chan struct{})
	consumerWoke := make(chan struct{})
	closed := make(chan struct{})
	canceled := t.Context().Done()
	seen := make([]int64, 0, count)
	var latest atomic.Int64
	client.OnMessageCallback = func(_ any, message any) {
		seq := message.(map[string]any)["seq"].(int64)
		seen = append(seen, seq)
		if seq == 0 {
			close(frame0Entered)
			select {
			case <-releaseFrame0:
			case <-canceled:
			}
			return
		}
		if seq == firstFrameAfterBatch {
			// Give the waiter the first batch boundary before advancing latest.
			select {
			case <-consumerWoke:
			case <-time.After(time.Second):
			}
		}
		latest.Store(seq)
		client.Resolve(seq, "book")
		if seq == 2 {
			// An eager settlement lets the consumer run inside this handler.
			select {
			case <-consumerWoke:
			case <-time.After(50 * time.Millisecond):
			}
		}
	}
	framesAtError := -1
	client.OnErrorCallback = func(ClientInterface, any) { framesAtError = len(seen) }
	client.OnCloseCallback = func(ClientInterface, any) { close(closed) }

	book := client.Future("book")
	var result AsyncResult[any]
	var observedLatest int64
	go func() {
		select {
		case result = <-book:
			observedLatest = latest.Load()
			close(consumerWoke)
		case <-canceled:
		}
	}()
	go client.handleMessages(conn)

	wait := func(ch <-chan struct{}, event string) {
		t.Helper()
		select {
		case <-ch:
		case <-time.After(5 * time.Second):
			t.Fatalf("timed out waiting for %s", event)
		}
	}
	wait(frame0Entered, "frame 0")
	select {
	case err := <-serverSentAll:
		if err != nil {
			t.Fatal(err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("timed out writing burst")
	}
	time.Sleep(30 * time.Millisecond)
	close(releaseFrame0)
	wait(consumerWoke, "book future")
	wait(closed, "connection close")
	if result.Err != nil || result.Value != int64(1) {
		t.Fatalf("book future settled with %v / %v, want seq 1", result.Value, result.Err)
	}
	if len(seen) != count || framesAtError != count {
		t.Fatalf("dispatched %d frames, %d before read error, want %d", len(seen), framesAtError, count)
	}
	for i, seq := range seen {
		if seq != int64(i) {
			t.Fatalf("frame %d: got seq %d", i, seq)
		}
	}
	return observedLatest
}
