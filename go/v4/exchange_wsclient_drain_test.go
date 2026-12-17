package ccxt

import (
	"bytes"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

func TestWSClientDrainsInboundBurstBeforeSettling(t *testing.T) {
	settledSeq, observedLatest := runWSInboundBurst(t, 51)
	if observedLatest != 50 {
		t.Fatalf("consumer observed seq %d, want 50 after draining the buffered burst", observedLatest)
	}
	if settledSeq != 50 {
		t.Fatalf("book future settled with seq %d, want 50 (latest-wins in batch)", settledSeq)
	}
}

const firstFrameAfterBatch = 1024

func TestWSClientDrainBatchCapDoesNotStarveConsumer(t *testing.T) {
	settledSeq, observedLatest := runWSInboundBurst(t, 1200)
	if observedLatest >= firstFrameAfterBatch {
		t.Fatalf("consumer observed seq %d, want settlement before frame %d", observedLatest, firstFrameAfterBatch)
	}
	if settledSeq < 1 || settledSeq > observedLatest {
		t.Fatalf("book future settled with seq %d, want in [1, %d]", settledSeq, observedLatest)
	}
}

func runWSInboundBurst(t *testing.T, count int) (int64, int64) {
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
	if result.Err != nil {
		t.Fatalf("book future failed with %v", result.Err)
	}
	settledSeq, ok := result.Value.(int64)
	if !ok {
		t.Fatalf("book future settled with %T (%v), want int64", result.Value, result.Value)
	}
	if len(seen) != count || framesAtError != count {
		t.Fatalf("dispatched %d frames, %d before read error, want %d", len(seen), framesAtError, count)
	}
	for i, seq := range seen {
		if seq != int64(i) {
			t.Fatalf("frame %d: got seq %d", i, seq)
		}
	}
	return settledSeq, observedLatest
}

func TestWSClientBatchLatestWinsFreshObjectResolve(t *testing.T) {
	t.Run("DirectBatch", func(t *testing.T) {
		client := NewClient("", nil, nil, nil, nil)
		tickerFut := client.NewFuture("ticker")

		// Cover many distinct hashes in one batch as well as repeated updates.
		const numHashes = 12
		hashFuts := make([]*Future, numHashes)
		for i := 0; i < numHashes; i++ {
			hashFuts[i] = client.NewFuture(fmt.Sprintf("h%d", i))
		}
		race01 := FutureRace([]*Future{hashFuts[0], hashFuts[1]})
		race10 := FutureRace([]*Future{hashFuts[1], hashFuts[0]})

		if !client.beginDispatchBatch() {
			t.Fatal("expected to begin dispatch batch")
		}
		for seq := 1; seq <= 5; seq++ {
			client.Resolve(map[string]any{"seq": seq, "tag": fmt.Sprintf("v%d", seq)}, "ticker")
		}
		for i := 0; i < numHashes; i++ {
			h := fmt.Sprintf("h%d", i)
			client.Resolve(map[string]any{"hash": h, "ver": 1}, h)
		}
		// Update earlier and later hashes after all 12 are queued.
		client.Resolve(map[string]any{"hash": "h5", "ver": 2}, "h5")
		client.Resolve(map[string]any{"hash": "h11", "ver": 2}, "h11")
		client.Resolve(map[string]any{"hash": "h0", "ver": 2}, "h0")
		client.Resolve(map[string]any{"hash": "h0", "ver": 3}, "h0")
		client.finishDispatchBatch()

		res := <-tickerFut.Await()
		if res.Err != nil {
			t.Fatalf("ticker future failed: %v", res.Err)
		}
		m, ok := res.Value.(map[string]any)
		if !ok || m["seq"] != 5 || m["tag"] != "v5" {
			t.Fatalf("ticker future settled with %#v, want final fresh object seq=5/v5", res.Value)
		}

		for i := 0; i < numHashes; i++ {
			r := <-hashFuts[i].Await()
			if r.Err != nil {
				t.Fatalf("h%d failed: %v", i, r.Err)
			}
			wantVer := 1
			switch i {
			case 0:
				wantVer = 3
			case 5, 11:
				wantVer = 2
			}
			gotMap, ok := r.Value.(map[string]any)
			if !ok || gotMap["ver"] != wantVer {
				t.Fatalf("h%d settled with %#v, want ver=%d", i, r.Value, wantVer)
			}
		}

		// FIFO settlement order across distinct hashes: h0 was first-resolved before h1,
		// so h0 must settle first even though h0 was updated after h1.
		for idx, race := range []*Future{race01, race10} {
			r := <-race.Await()
			gotMap, ok := r.Value.(map[string]any)
			if !ok || gotMap["hash"] != "h0" || gotMap["ver"] != 3 {
				t.Fatalf("race %d settled with %#v, want h0 ver=3 first (FIFO order)", idx, r.Value)
			}
		}
	})

	t.Run("LoopbackFreshObjects", func(t *testing.T) {
		const count = 20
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
				if err := conn.WriteMessage(websocket.TextMessage, []byte(fmt.Sprintf(`{"seq":%d}`, i))); err != nil {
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
		closed := make(chan struct{})
		canceled := t.Context().Done()
		client.OnMessageCallback = func(_ any, message any) {
			seq := message.(map[string]any)["seq"].(int64)
			if seq == 0 {
				close(frame0Entered)
				select {
				case <-releaseFrame0:
				case <-canceled:
				}
				return
			}
			freshTicker := map[string]any{"seq": seq, "tag": fmt.Sprintf("frame-%d", seq)}
			client.Resolve(freshTicker, "ticker")
		}
		client.OnErrorCallback = func(ClientInterface, any) {}
		client.OnCloseCallback = func(ClientInterface, any) { close(closed) }

		tickerCh := client.Future("ticker")
		go client.handleMessages(conn)

		select {
		case <-frame0Entered:
		case <-time.After(5 * time.Second):
			t.Fatal("timed out waiting for frame 0")
		}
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

		var res AsyncResult[any]
		select {
		case res = <-tickerCh:
		case <-time.After(5 * time.Second):
			t.Fatal("timed out waiting for ticker future")
		}
		select {
		case <-closed:
		case <-time.After(5 * time.Second):
			t.Fatal("timed out waiting for connection close")
		}
		if res.Err != nil {
			t.Fatalf("ticker future failed: %v", res.Err)
		}
		m, ok := res.Value.(map[string]any)
		if !ok || m["seq"] != int64(count-1) || m["tag"] != fmt.Sprintf("frame-%d", count-1) {
			t.Fatalf("ticker future settled with %#v, want final fresh object seq=%d", res.Value, count-1)
		}
	})
}

func TestClientBatchWriteOnceRejectPreservation(t *testing.T) {
	t.Run("ResolveThenRejectSameBatch", func(t *testing.T) {
		client := NewClient("", nil, nil, nil, nil)
		f := client.NewFuture("h")
		laterErr := NetworkError("later error")

		if !client.beginDispatchBatch() {
			t.Fatal("expected to begin dispatch batch")
		}
		client.Resolve(map[string]any{"seq": 1}, "h")
		client.Resolve(map[string]any{"seq": 2}, "h")
		client.Reject(laterErr, "h")
		client.finishDispatchBatch()

		res := <-f.Await()
		if res.Err != nil {
			t.Fatalf("later Reject clobbered deferred Resolve: err=%v", res.Err)
		}
		m, ok := res.Value.(map[string]any)
		if !ok || m["seq"] != 2 {
			t.Fatalf("future settled with %#v, want seq=2", res.Value)
		}
		rejections := client.GetRejections()
		if rejections["h"] != laterErr {
			t.Fatalf("retained rejection = %v, want %v", rejections["h"], laterErr)
		}
		next := client.NewFuture("h")
		nextRes := <-next.Await()
		if nextRes.Err != laterErr {
			t.Fatalf("next future error = %v, want %v", nextRes.Err, laterErr)
		}
	})

	t.Run("RejectThenResolveSameBatch", func(t *testing.T) {
		client := NewClient("", nil, nil, nil, nil)
		f := client.NewFuture("h")
		firstErr := NetworkError("first error")

		if !client.beginDispatchBatch() {
			t.Fatal("expected to begin dispatch batch")
		}
		client.Reject(firstErr, "h")
		client.Resolve(map[string]any{"seq": 99}, "h")
		client.finishDispatchBatch()

		res := <-f.Await()
		if res.Err != firstErr {
			t.Fatalf("later Resolve overwrote deferred Reject: got value=%v err=%v, want err=%v", res.Value, res.Err, firstErr)
		}
	})

	t.Run("ResolveThenBroadcastRejectSameBatch", func(t *testing.T) {
		client := NewClient("", nil, nil, nil, nil)
		fResolved := client.NewFuture("resolved")
		fPending := client.NewFuture("pending")
		discErr := NetworkError("disconnect")

		if !client.beginDispatchBatch() {
			t.Fatal("expected to begin dispatch batch")
		}
		client.Resolve("ok", "resolved")
		client.Reject(discErr)
		client.finishDispatchBatch()

		r1 := <-fResolved.Await()
		if r1.Err != nil || r1.Value != "ok" {
			t.Fatalf("resolved future got value=%v err=%v, want ok", r1.Value, r1.Err)
		}
		r2 := <-fPending.Await()
		if r2.Err != discErr {
			t.Fatalf("pending future got err=%v, want %v", r2.Err, discErr)
		}
	})
}

func TestClientLargeIntQuotingParity(t *testing.T) {
	assertPayloads := func(t *testing.T, deliver func(input any, isBinary bool) any) {
		t.Helper()
		// 15-digit integer after ':' followed by ',' must be quoted to string.
		if got := deliver(`{"id":123456789012345,"ok":true}`, false).(map[string]any); got["id"] != "123456789012345" || got["ok"] != true {
			t.Fatalf("15-digit int: got %#v", got)
		}
		// 19-digit integer beyond float64 precision must be preserved verbatim as string.
		if got := deliver(`{"id":9007199254740993123,"ok":true}`, false).(map[string]any); got["id"] != "9007199254740993123" {
			t.Fatalf("19-digit int: got %#v", got)
		}
		// Already-quoted 15+ digit string must stay a valid string (never double-quoted).
		if got := deliver(`{"id":"123456789012345","ok":true}`, false).(map[string]any); got["id"] != "123456789012345" {
			t.Fatalf("already-quoted int: got %#v", got)
		}
		// Multiple matches, 14-digit boundary, and trailing 15-digit int before '}' (not ',').
		multi := deliver(`{"a":123456789012345,"b":9876543210987654,"c":12345678901234,"d":111111111111111}`, false).(map[string]any)
		if multi["a"] != "123456789012345" || multi["b"] != "9876543210987654" || multi["c"] != int64(12345678901234) || multi["d"] != int64(111111111111111) {
			t.Fatalf("multi/boundary: got %#v", multi)
		}
		// Normal JSON without 15+ digit ints stays untouched with normalized int64/float64.
		normal := deliver(`{"e":"depthUpdate","E":1234567890,"p":95000.5,"seq":42}`, false).(map[string]any)
		if normal["E"] != int64(1234567890) || normal["p"] != 95000.5 || normal["seq"] != int64(42) {
			t.Fatalf("normal JSON: got %#v", normal)
		}
		// Earlier colon without 15 digits must not prevent matching a later large int.
		later := deliver(`{"s":"a:b","id":123456789012345,"ok":true}`, false).(map[string]any)
		if later["s"] != "a:b" || later["id"] != "123456789012345" {
			t.Fatalf("later large int: got %#v", later)
		}
		// Binary JSON frame must follow the same quoting rules.
		bin := deliver([]byte(`{"id":123456789012345,"n":7}`), true).(map[string]any)
		if bin["id"] != "123456789012345" || bin["n"] != int64(7) {
			t.Fatalf("binary JSON large int: got %#v", bin)
		}
		// Plain non-JSON text passes through as string.
		if got := deliver("pong", false); got != "pong" {
			t.Fatalf("plain text: got %#v, want pong", got)
		}
	}

	t.Run("DirectOnMessage", func(t *testing.T) {
		var received any
		client := NewClient("", func(_ any, msg any) { received = msg }, nil, nil, nil)
		assertPayloads(t, func(input any, _ bool) any {
			received = nil
			client.OnMessage(input)
			return received
		})
		// Non-JSON binary frame with DecompressBinary=false stays raw []byte.
		client.DecompressBinary = false
		raw := []byte{0x01, 0x02, 0x03}
		client.OnMessage(raw)
		if got, ok := received.([]byte); !ok || !bytes.Equal(got, raw) {
			t.Fatalf("raw binary: got %T (%v), want %v", received, received, raw)
		}
	})

	t.Run("LoopbackWire", func(t *testing.T) {
		type wireMsg struct {
			msgType int
			data    []byte
		}
		sendCh := make(chan wireMsg, 1)
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			var upgrader websocket.Upgrader
			conn, err := upgrader.Upgrade(w, r, nil)
			if err != nil {
				return
			}
			defer conn.Close()
			for m := range sendCh {
				if err := conn.WriteMessage(m.msgType, m.data); err != nil {
					return
				}
			}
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

		receivedCh := make(chan any, 1)
		closed := make(chan struct{})
		client.OnMessageCallback = func(_ any, msg any) { receivedCh <- msg }
		client.OnErrorCallback = func(ClientInterface, any) {}
		client.OnCloseCallback = func(ClientInterface, any) { close(closed) }
		go client.handleMessages(conn)

		assertPayloads(t, func(input any, isBinary bool) any {
			var data []byte
			msgType := websocket.TextMessage
			if isBinary {
				msgType = websocket.BinaryMessage
				data = input.([]byte)
			} else {
				data = []byte(input.(string))
			}
			sendCh <- wireMsg{msgType: msgType, data: data}
			select {
			case got := <-receivedCh:
				return got
			case <-time.After(5 * time.Second):
				t.Fatal("timed out waiting for wire frame")
				return nil
			}
		})
		// With DecompressBinary=false, a valid UTF-8 binary frame stays []byte while a text frame stays string.
		client.DecompressBinary = false
		rawUTF8 := []byte("raw-utf8")
		sendCh <- wireMsg{msgType: websocket.BinaryMessage, data: rawUTF8}
		select {
		case got := <-receivedCh:
			if b, ok := got.([]byte); !ok || !bytes.Equal(b, rawUTF8) {
				t.Fatalf("loopback raw binary: got %T (%v), want %v", got, got, rawUTF8)
			}
		case <-time.After(5 * time.Second):
			t.Fatal("timed out waiting for raw binary frame")
		}
		sendCh <- wireMsg{msgType: websocket.TextMessage, data: []byte("pong")}
		select {
		case got := <-receivedCh:
			if got != "pong" {
				t.Fatalf("loopback text with DecompressBinary=false: got %#v, want pong", got)
			}
		case <-time.After(5 * time.Second):
			t.Fatal("timed out waiting for text frame")
		}
		close(sendCh)
		select {
		case <-closed:
		case <-time.After(5 * time.Second):
			t.Fatal("timed out waiting for loopback close")
		}
	})
}

func TestClientDispatchMessageReentrancyInBatch(t *testing.T) {
	var client *Client
	client = NewClient("", func(_ any, msg any) {
		client.Resolve(msg, "h")
	}, nil, nil, nil)
	f := client.NewFuture("h")
	if !client.beginDispatchBatch() {
		t.Fatal("expected to begin outer dispatch batch")
	}
	client.DispatchMessage(client, "v1")
	client.OnMessage("v2")
	select {
	case res := <-f.Await():
		t.Fatalf("future settled before outer batch finished: %#v", res)
	default:
	}
	client.finishDispatchBatch()
	res := <-f.Await()
	if res.Err != nil || res.Value != "v2" {
		t.Fatalf("future settled with value=%v err=%v, want v2", res.Value, res.Err)
	}

	f2 := client.NewFuture("h")
	client.OnMessage("v3")
	res2 := <-f2.Await()
	if res2.Err != nil || res2.Value != "v3" {
		t.Fatalf("standalone OnMessage settled with value=%v err=%v, want v3", res2.Value, res2.Err)
	}
}

func TestClientConcurrentStoreOperationsRaceFree(t *testing.T) {
	client := NewClient("wss://example.invalid", nil, nil, nil, nil)
	var wg sync.WaitGroup
	for g := 0; g < 8; g++ {
		wg.Add(1)
		go func(id int) {
			defer wg.Done()
			for i := 0; i < 400; i++ {
				hash := fmt.Sprintf("h:%d", i%16)
				switch id % 4 {
				case 0:
					client.NewFuture(hash)
				case 1:
					began := client.beginDispatchBatch()
					client.Resolve(i, hash)
					client.Resolve(i+1, hash)
					if began {
						client.finishDispatchBatch()
					}
				case 2:
					if i%5 == 0 {
						client.Reject(NetworkError("err"), hash)
					}
					_ = client.GetRejections()
					client.SetLastPong(int64(i))
					_ = client.GetLastPong()
				default:
					futs := client.GetFutures()
					_ = len(futs)
					for range futs {
						break
					}
					_ = client.FutureHas(hash)
					_ = client.FutureGet(hash)
					_ = client.FutureTyped(hash)
					_ = client.FutureKeys()
					_ = client.PendingFutureCount()
				}
			}
		}(g)
	}
	wg.Wait()
}
