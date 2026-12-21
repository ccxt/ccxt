package ccxt

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

const firstFrameAfterBatch = 1024

type wsM = map[string]any

func waitChan[T any](t *testing.T, ch <-chan T, what string) T {
	t.Helper()
	select {
	case v := <-ch:
		return v
	case <-time.After(5 * time.Second):
		t.Fatalf("timed out waiting for %s", what)
		var zero T
		return zero
	}
}

func checkEq(t *testing.T, got, want any, what string) {
	t.Helper()
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("%s: got %#v, want %#v", what, got, want)
	}
}

func awaitVal(t *testing.T, f *Future) any {
	t.Helper()
	r := waitChan(t, f.Await(), "future")
	checkEq(t, r.Err, nil, "future err")
	return r.Value
}

func inBatch(t *testing.T, c *Client, fn func()) {
	t.Helper()
	checkEq(t, c.beginDispatchBatch(), true, "beginDispatchBatch")
	fn()
	c.finishDispatchBatch()
}

func startWSLoopback(t *testing.T, serve func(*websocket.Conn) error) (*WSClient, *websocket.Conn, <-chan error, <-chan struct{}) {
	t.Helper()
	done, closed := make(chan error, 1), make(chan struct{})
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		conn, err := (&websocket.Upgrader{}).Upgrade(w, r, nil)
		if err != nil {
			done <- err
			return
		}
		defer conn.Close()
		done <- serve(conn)
	}))
	t.Cleanup(srv.Close)
	url := "ws" + strings.TrimPrefix(srv.URL, "http")
	conn, _, err := websocket.DefaultDialer.Dial(url, nil)
	checkEq(t, err, nil, "dial")
	client := NewWSClient(url, nil, func(ClientInterface, any) {}, func(ClientInterface, any) { close(closed) }, nil, "")
	client.AdoptConnection(conn)
	t.Cleanup(func() { client.Close() })
	return client, conn, done, closed
}

func TestWSClientInboundBurstDrain(t *testing.T) {
	settled, observed := runWSInboundBurst(t, 51)
	checkEq(t, observed, int64(50), "observed latest")
	checkEq(t, settled, wsM{"seq": int64(50), "tag": "frame-50"}, "settled fresh object")
	settledCap, observedCap := runWSInboundBurst(t, 1200)
	s, ok := settledCap["seq"].(int64)
	if observedCap >= firstFrameAfterBatch || !ok || s < 1 || s > observedCap {
		t.Fatalf("settled=%#v observed=%d, want 1 <= settled <= observed < %d", settledCap, observedCap, firstFrameAfterBatch)
	}
}

func runWSInboundBurst(t *testing.T, count int) (wsM, int64) {
	t.Helper()
	types := [2]int{websocket.TextMessage, websocket.BinaryMessage}
	client, conn, sentAll, closed := startWSLoopback(t, func(c *websocket.Conn) error {
		for i := range count {
			if err := c.WriteMessage(types[i%2], fmt.Appendf(nil, `{"seq":%d}`, i)); err != nil {
				return err
			}
		}
		return nil
	})
	entered, release, woke := make(chan struct{}), make(chan struct{}), make(chan struct{})
	canceled := t.Context().Done()
	seen, framesAtErr := make([]int64, 0, count), -1
	var latest atomic.Int64
	client.OnMessageCallback = func(_ any, message any) {
		seq := message.(wsM)["seq"].(int64)
		seen = append(seen, seq)
		if seq == 0 {
			close(entered)
			select {
			case <-release:
			case <-canceled:
			}
			return
		}
		if seq == firstFrameAfterBatch {
			select {
			case <-woke:
			case <-time.After(time.Second):
			}
		}
		latest.Store(seq)
		client.Resolve(wsM{"seq": seq, "tag": fmt.Sprintf("frame-%d", seq)}, "book")
		if seq == 2 {
			select {
			case <-woke:
			case <-time.After(50 * time.Millisecond):
			}
		}
	}
	client.OnErrorCallback = func(ClientInterface, any) { framesAtErr = len(seen) }
	book := client.Future("book")
	var result AsyncResult[any]
	var observed int64
	go func() {
		select {
		case result = <-book:
			observed = latest.Load()
			close(woke)
		case <-canceled:
		}
	}()
	go client.handleMessages(conn)
	waitChan(t, entered, "frame 0")
	checkEq(t, waitChan(t, sentAll, "burst write"), nil, "server write")
	time.Sleep(30 * time.Millisecond)
	close(release)
	waitChan(t, woke, "book future")
	waitChan(t, closed, "close")
	checkEq(t, result.Err, nil, "book future err")
	checkEq(t, [2]int{len(seen), framesAtErr}, [2]int{count, count}, "dispatched/pre-error count")
	for i, seq := range seen {
		checkEq(t, seq, int64(i), "frame order")
	}
	return result.Value.(wsM), observed
}

func TestWSClientBatchLatestWinsAndReject(t *testing.T) {
	c := NewClient("", nil, nil, nil, nil)
	ticker, futs := c.NewFuture("ticker"), make([]*Future, 12)
	for i := range futs {
		futs[i] = c.NewFuture(fmt.Sprintf("h%d", i))
	}
	races := []*Future{FutureRace([]*Future{futs[0], futs[1]}), FutureRace([]*Future{futs[1], futs[0]})}
	inBatch(t, c, func() {
		for seq := 1; seq <= 5; seq++ {
			c.Resolve(wsM{"seq": seq, "tag": fmt.Sprintf("v%d", seq)}, "ticker")
		}
		for i := range futs {
			h := fmt.Sprintf("h%d", i)
			c.Resolve(wsM{"hash": h, "ver": 1}, h)
		}
		for _, u := range [][2]any{{"h5", 2}, {"h11", 2}, {"h0", 2}, {"h0", 3}} {
			c.Resolve(wsM{"hash": u[0], "ver": u[1]}, u[0])
		}
	})
	checkEq(t, awaitVal(t, ticker), wsM{"seq": 5, "tag": "v5"}, "ticker")
	want := map[int]int{0: 3, 5: 2, 11: 2}
	for i, f := range futs {
		checkEq(t, awaitVal(t, f), wsM{"hash": fmt.Sprintf("h%d", i), "ver": max(1, want[i])}, "hash ver")
	}
	for _, r := range races {
		checkEq(t, awaitVal(t, r), wsM{"hash": "h0", "ver": 3}, "FIFO race")
	}
	e1, e2, e3 := NetworkError("later"), NetworkError("first"), NetworkError("disconnect")
	f1, f2, f3, f4 := c.NewFuture("a"), c.NewFuture("b"), c.NewFuture("c"), c.NewFuture("d")
	inBatch(t, c, func() {
		c.Resolve(wsM{"seq": 1}, "a")
		c.Resolve(wsM{"seq": 2}, "a")
		c.Reject(e1, "a")
		c.Reject(e2, "b")
		c.Resolve(wsM{"seq": 99}, "b")
		c.Resolve("ok", "c")
		c.Reject(e3)
	})
	checkEq(t, awaitVal(t, f1), wsM{"seq": 2}, "resolve-then-reject")
	checkEq(t, c.GetRejections()["a"], e1, "retained rejection")
	checkEq(t, waitChan(t, c.NewFuture("a").Await(), "next err").Err, e1, "next err")
	checkEq(t, waitChan(t, f2.Await(), "f2 err").Err, e2, "reject-then-resolve")
	checkEq(t, awaitVal(t, f3), "ok", "resolve-then-broadcast")
	checkEq(t, waitChan(t, f4.Await(), "f4 err").Err, e3, "broadcast reject")
	c.OnMessageCallback = func(_ any, msg any) { c.Resolve(msg, "r") }
	fr := c.NewFuture("r")
	inBatch(t, c, func() {
		c.DispatchMessage(c, "v1")
		c.OnMessage("v2")
		checkEq(t, len(fr.Await()), 0, "settled early")
	})
	checkEq(t, awaitVal(t, fr), "v2", "reentrant")
	fr2 := c.NewFuture("r")
	c.OnMessage("v3")
	checkEq(t, awaitVal(t, fr2), "v3", "standalone")
}

func TestClientOnMessageDecoding(t *testing.T) {
	cases := []struct{ in, want any }{
		{`{"id":123456789012345,"ok":true}`, wsM{"id": int64(123456789012345), "ok": true}},
		{`{"id":9007199254740993123,"ok":true}`, wsM{"id": int64(9007199254740993123), "ok": true}},
		{`{"a":9223372036854775808,"b":12345678901234567890}`, wsM{"a": "9223372036854775808", "b": "12345678901234567890"}},
		{`{"id":"123456789012345","ok":true}`, wsM{"id": "123456789012345", "ok": true}},
		{`{"a":123456789012345,"b":9876543210987654,"c":12345678901234,"d":111111111111111}`, wsM{"a": int64(123456789012345), "b": int64(9876543210987654), "c": int64(12345678901234), "d": int64(111111111111111)}},
		{`{"e":"depthUpdate","E":1234567890,"p":95000.5,"seq":42}`, wsM{"e": "depthUpdate", "E": int64(1234567890), "p": 95000.5, "seq": int64(42)}},
		{[]byte(`{"id":123456789012345,"n":7}`), wsM{"id": int64(123456789012345), "n": int64(7)}},
		{"pong", "pong"},
	}
	run := func(t *testing.T, deliver func(any) any) {
		for _, tc := range cases {
			checkEq(t, deliver(tc.in), tc.want, fmt.Sprintf("%v", tc.in))
		}
	}
	t.Run("DirectOnMessage", func(t *testing.T) {
		var got any
		c := NewClient("", func(_ any, msg any) { got = msg }, nil, nil, nil)
		deliver := func(in any) any { got = nil; c.OnMessage(in); return got }
		run(t, deliver)
		c.DecompressBinary = false
		checkEq(t, deliver([]byte{1, 2, 3}), []byte{1, 2, 3}, "raw binary")
	})
	t.Run("LoopbackWire", func(t *testing.T) {
		sendCh, recvCh := make(chan any, 1), make(chan any, 1)
		c, conn, _, closed := startWSLoopback(t, func(ws *websocket.Conn) error {
			for m := range sendCh {
				typ, data := websocket.TextMessage, []byte(nil)
				if b, ok := m.([]byte); ok {
					typ, data = websocket.BinaryMessage, b
				} else {
					data = []byte(m.(string))
				}
				if err := ws.WriteMessage(typ, data); err != nil {
					return err
				}
			}
			return nil
		})
		c.OnMessageCallback = func(_ any, msg any) { recvCh <- msg }
		go c.handleMessages(conn)
		deliver := func(in any) any { sendCh <- in; return waitChan(t, recvCh, "wire frame") }
		run(t, deliver)
		c.DecompressBinary = false
		checkEq(t, deliver([]byte("raw-utf8")), []byte("raw-utf8"), "loopback raw binary")
		checkEq(t, deliver("pong"), "pong", "loopback text")
		close(sendCh)
		waitChan(t, closed, "close")
	})
}

func TestClientConcurrentStoreOperationsRaceFree(t *testing.T) {
	c := NewClient("wss://example.invalid", nil, nil, nil, nil)
	var wg sync.WaitGroup
	for g := range 8 {
		wg.Go(func() {
			for i := range 400 {
				h := fmt.Sprintf("h:%d", i%16)
				switch g % 4 {
				case 0:
					c.NewFuture(h)
				case 1:
					began := c.beginDispatchBatch()
					c.Resolve(i, h)
					c.Resolve(i+1, h)
					if began {
						c.finishDispatchBatch()
					}
				case 2:
					if i%5 == 0 {
						c.Reject(NetworkError("err"), h)
					}
					_, _ = c.GetRejections(), c.GetLastPong()
					c.SetLastPong(int64(i))
				default:
					for range c.GetFutures() {
						break
					}
					c.SubscriptionSet(h, i)
					_, _ = c.SubscriptionLoadOrStore(h, i)
					_, _, _ = c.SubscriptionHas(h), c.SubscriptionsSnapshot(), c.MockSent()
					c.SubscriptionDel(h)
					_ = c.HasConnection()
					c.ReleaseConnection(nil)
					_, _, _, _, _ = c.FutureHas(h), c.FutureGet(h), c.FutureTyped(h), c.FutureKeys(), c.PendingFutureCount()
				}
			}
		})
	}
	wg.Wait()
}

func TestWSClientResetAndKeepAliveTimeout(t *testing.T) {
	errCh := make(chan any, 4)
	client, conn, _, closed := startWSLoopback(t, func(c *websocket.Conn) error {
		for {
			if _, _, err := c.ReadMessage(); err != nil {
				return nil
			}
		}
	})
	client.OnErrorCallback = func(_ ClientInterface, err any) { errCh <- err }
	client.IsConnected = true
	go client.handleMessages(conn)

	// Reset stops timers and rejects pending futures without closing the socket.
	client.KeepAlive = 60_000
	client.SetPingInterval()
	resetFut := client.NewFuture("before-reset")
	client.Reset(NetworkError("desync"))
	checkEq(t, waitChan(t, resetFut.Await(), "reset future").Err, NetworkError("desync"), "reset err")
	checkEq(t, client.HasConnection(), true, "reset must keep socket open")

	// Keepalive timeout (default 2 misses) delivers RequestTimeout and closes the socket.
	client.KeepAlive = 30
	timeoutFut := client.NewFuture("before-timeout")
	client.SetLastPong(time.Now().UnixMilli() - 200)
	client.OnPingInterval()
	gotErr := waitChan(t, errCh, "keepalive error")
	futErr := waitChan(t, timeoutFut.Await(), "timeout future").Err
	if !strings.Contains(fmt.Sprint(gotErr), "RequestTimeout") || !strings.Contains(fmt.Sprint(futErr), "RequestTimeout") {
		t.Fatalf("expected RequestTimeout, got cb=%v fut=%v", gotErr, futErr)
	}
	checkEq(t, client.HasConnection(), false, "keepalive timeout must close socket")
	waitChan(t, closed, "close")
}
