package ccxt

// WebSocket transport for streaming (pro) exchanges.
// supports
// 	- concurrent subscriptions,
// 	- automatic JSON encoding/decoding
// 	- graceful shutdown.
// Higher-level exchange code decides which messages belong to which subscription;
// the client only multiplexes frames to a per-channel inbox.
//

import (
	"bytes"
	"compress/gzip"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

type ClientInterface interface {
	Resolve(data any, subHash any) any
	Future(messageHash string) <-chan AsyncResult[any]
	ReusableFuture(messageHash string) *Future
	Reject(err any, messageHash ...any)
	SendAsync(message any) <-chan AsyncResult[bool]
	Reset(err any)
	OnPong()
	GetError() error
	SetError(err error)
	GetUrl() string
	SubscriptionHas(key any) bool
	SubscriptionGet(key any) any
	SubscriptionDict(key any) map[string]any
	SubscriptionFuture(key string) *Future
	SubscriptionSet(key any, value any)
	SubscriptionDel(key any)
	SubscriptionLoadOrStore(key string, value any) (any, bool)
	SubscriptionKeys() []string
	SubscriptionValues() []any
	SubscriptionsSnapshot() map[string]any
	SubscriptionSafe(key any) any
	GetRejections() map[string]any
	GetLastPong() *int64
	SetLastPong(lastPong any)
	GetKeepAlive() int64
	SetKeepAlive(keepAlive *int64)
	GetFutures() map[string]*Future
	FutureHas(key any) bool
	FutureGet(key any) any
	FutureTyped(key any) *Future
	FutureKeys() []string
}

// Client is a thin wrapper around a single ws:// or wss:// connection.
// Subscriptions are identified by an arbitrary hash string
// Each Subscribe call returns a receive-only channel that the caller reads updates from.
type Client struct {
	Url string

	// Futures is the lazily published immutable snapshot of the pending futures;
	// readers access it via GetFutures(), and a published map is never mutated.
	Futures map[string]*Future

	// storeMu guards futures, futuresSnapshot, Futures, rejections, lastPong, and
	// deferred batch settlements. It is never held across callbacks or Future
	// channel operations.
	storeMu         sync.Mutex
	futures         map[string]*Future
	futuresSnapshot map[string]*Future
	rejections      map[string]any
	lastPong        *int64
	dispatching     bool
	deferred        []deferredSettlement

	// connMu guards conn, writeMu serializes outbound writes (never held across
	// Close, which runs outside both locks), dialMu serializes once-only dialing,
	// and subsMu guards subscriptions.
	connMu        sync.Mutex
	writeMu       sync.Mutex
	conn          *websocket.Conn
	dialMu        sync.Mutex
	subsMu        sync.Mutex
	subscriptions map[string]any

	ReadLoopClosed chan struct{}

	Error SafeBox[error] // last error, nil if connection considered healthy; set by the read loop, read by callers

	Connected             any   // *Future             		// signal channel for connection established
	Disconnected          any   // *Future             	// future for disconnection
	KeepAlive             int64 // ping-pong rate in milliseconds, 0 disables it
	ConnectionTimeout     any   // e.g. *time.Timer or context.CancelFunc
	Verbose               bool  // default false
	DecompressBinary      bool
	IsMock                bool       // static ws tests: transport is stubbed, sends are recorded
	MockSentMessages      []any      // frames recorded in mock mode; read via MockSent
	mockSentMu            sync.Mutex // guards MockSentMessages: each send records on its own goroutine
	ConnectionTimer       any        // e.g. *time.Timer or custom timer
	MaxPingPongMisses     any        // int or counter type
	PingInterval          any        // time.Duration recommended
	ConnectionEstablished any        // signal or state variable
	Gunzip                bool
	Inflate               bool
	URL                   string // URL string
	IsConnected           bool
	OnConnectedCallback   func(client ClientInterface, message any) // callback function signature - adjust as needed
	OnMessageCallback     func(client any, message any)             // example callback with message
	OnErrorCallback       func(client ClientInterface, err any)     // error callback
	OnCloseCallback       func(client ClientInterface, err any)     // connection closed callback
	Ping                  any                                       // e.g. timer or pong/ping state
	Throttle              any                                       // throttling mechanism (rate limiter, etc.)
}

func (this *Client) Resolve(data any, subHash any) any {
	hash, ok := subsKey(subHash)
	if !ok {
		panic(fmt.Sprintf("subHash must be a string, got %T: %v", subHash, subHash))
	}

	this.storeMu.Lock()
	if future, exists := this.futures[hash]; exists {
		delete(this.futures, hash)
		this.futuresSnapshot = nil
		if this.dispatching {
			this.deferred = append(this.deferred, deferredSettlement{
				hash:   hash,
				future: future,
				value:  data,
			})
			this.storeMu.Unlock()
			return data
		}
		this.storeMu.Unlock()
		future.Resolve(data)
		return data
	}
	if this.dispatching {
		for i := len(this.deferred) - 1; i >= 0; i-- {
			if this.deferred[i].hash == hash {
				if !this.deferred[i].isReject {
					this.deferred[i].value = data
				}
				break
			}
		}
	}
	this.storeMu.Unlock()
	return data
}

func (this *Client) Future(messageHash string) <-chan AsyncResult[any] {
	future := this.NewFuture(messageHash)
	return future.Await()
}

func (this *Client) ReusableFuture(messageHash string) *Future {
	future := this.NewFuture(messageHash)
	return future
}

func (this *Client) NewFuture(messageHash string) *Future {
	// a retained rejection fails this consumer fast and is drained once, so
	// the spent future never reaches the pending futures map
	this.storeMu.Lock()
	if retained, ok := this.rejections[messageHash]; ok {
		delete(this.rejections, messageHash)
		this.storeMu.Unlock()
		spent := NewFuture()
		spent.Reject(retained)
		return spent
	}
	if this.futures == nil {
		this.futures = make(map[string]*Future)
	}
	future, ok := this.futures[messageHash]
	if !ok {
		future = NewFuture()
		this.futures[messageHash] = future
		this.futuresSnapshot = nil
	}
	this.storeMu.Unlock()
	return future
}

func (this *Client) takeRejectLocked(hash string, future *Future, err any, pending []*Future) []*Future {
	delete(this.futures, hash)
	this.futuresSnapshot = nil
	if this.dispatching {
		this.deferred = append(this.deferred, deferredSettlement{
			hash:     hash,
			future:   future,
			isReject: true,
			value:    err,
		})
		return pending
	}
	return append(pending, future)
}

// Reject rejects specific future or all
func (this *Client) Reject(err any, messageHash ...any) {
	// An absent SafeString hash is the same as omitting the optional hash.
	var key any
	if len(messageHash) > 0 {
		key = derefScalar(messageHash[0])
	}
	var pending []*Future
	if key == nil || key == "" {
		this.storeMu.Lock()
		if !this.dispatching && len(this.futures) > 0 {
			pending = make([]*Future, 0, len(this.futures))
		}
		for hash, future := range this.futures {
			pending = this.takeRejectLocked(hash, future, err, pending)
		}
		this.storeMu.Unlock()
	} else {
		hash, ok := key.(string)
		if !ok {
			panic(fmt.Sprintf("messageHash must be a string, got %T: %v", messageHash[0], messageHash[0]))
		}
		var one [1]*Future
		this.storeMu.Lock()
		if future, exists := this.futures[hash]; exists {
			pending = this.takeRejectLocked(hash, future, err, one[:0])
		} else {
			// ts parity: an error arriving while no consumer future exists is retained
			// so the next NewFuture fails fast instead of the error being dropped
			if this.rejections == nil {
				this.rejections = make(map[string]any)
			}
			this.rejections[hash] = err
		}
		this.storeMu.Unlock()
	}
	for _, future := range pending {
		future.Reject(err)
	}
}

// Close terminates the underlying websocket connection (if any)
func (this *Client) Close() error {
	closed, err := this.closeConnection()
	if !closed {
		return nil
	}
	this.IsConnected = false

	// Signal disconnection
	this.Disconnected.(*Future).Resolve(true)

	return err
}

// NewClient creates a new WebSocket client with the given URL and callbacks
// Matches the TypeScript constructor exactly with all the same properties
func NewClient(url string, onMessageCallback func(client any, err any), onErrorCallback func(client ClientInterface, err any), onCloseCallback func(client ClientInterface, err any), onConnectedCallback func(client ClientInterface, err any), config ...map[string]any) *Client {
	initialSnapshot := make(map[string]*Future)
	c := &Client{
		Url:                 url,
		Futures:             initialSnapshot,
		futures:             make(map[string]*Future),
		futuresSnapshot:     initialSnapshot,
		subscriptions:       make(map[string]any),
		KeepAlive:           30000,
		MaxPingPongMisses:   2.0,
		OnConnectedCallback: onConnectedCallback,
		OnMessageCallback:   onMessageCallback,
		OnErrorCallback:     onErrorCallback,
		OnCloseCallback:     onCloseCallback,
		ConnectionTimeout:   10000,
		ReadLoopClosed:      make(chan struct{}),
		Connected:           NewFuture(),
		Disconnected:        NewFuture(),
		DecompressBinary:    true,
	}
	if len(config) > 0 {
		for key, value := range config[0] {
			if value == nil {
				continue
			}
			switch key {
			case "Verbose":
				if v, ok := value.(bool); ok {
					c.Verbose = v
				}
			case "IsConnected":
				if v, ok := value.(bool); ok {
					c.IsConnected = v
				}
			case "MaxPingPongMisses":
				c.MaxPingPongMisses = value
			case "ConnectionTimeout":
				c.ConnectionTimeout = value
			case "ConnectionTimer":
				c.ConnectionTimer = value
			case "PingInterval":
				c.PingInterval = value
			case "Ping":
				c.Ping = value
			case "ConnectionEstablished":
				c.ConnectionEstablished = value
			case "gunzip":
				if v, ok := value.(bool); ok {
					c.Gunzip = v
				}
			case "inflate":
				if v, ok := value.(bool); ok {
					c.Inflate = v
				}
			case "Throttle":
				c.Throttle = value
			case "DecompressBinary":
				if v, ok := value.(bool); ok {
					c.DecompressBinary = v
				}
			}
		}
	}
	return c
}

func (this *Client) OnPong() {
	this.SetLastPong(time.Now().UnixMilli())
	if this.Verbose {
		log.Println(time.Now(), "onPong")
	}
}

func (this *Client) Reset(err any) {
	// Stop any active timers/intervals
	if t, ok := this.ConnectionTimer.(*time.Timer); ok {
		t.Stop()
	}
	if tk, ok := this.PingInterval.(*time.Ticker); ok {
		tk.Stop()
	}
	// Clear error and close connection
	_ = this.Close()
	// Reject all pending futures with provided error (or generic)
	if err == nil {
		err = "connection reset"
	}
	this.Reject(err)
}

func (this *Client) Log(args ...any) {
	fmt.Println(args...)
}

func (this *Client) OnConnectionTimeout() {
	if !this.IsConnected {
		err := RequestTimeout("Connection to " + this.Url + " failed due to a connection timeout")
		this.OnError(err)
		// closeConnection drops the handle; a client without one is a no-op
		this.closeConnection()
	}
}

func (this *Client) SetConnectionTimeout() {
	if this.ConnectionTimeout != nil && this.ConnectionTimeout != false {
		if timeout, ok := this.ConnectionTimeout.(int); ok {
			this.ConnectionTimer = time.AfterFunc(time.Duration(timeout)*time.Millisecond, this.OnConnectionTimeout)
		}
	}
}

func (this *Client) ClearConnectionTimeout() {
	if this.ConnectionTimer != nil && this.ConnectionTimer != false {
		if timer, ok := this.ConnectionTimer.(*time.Timer); ok {
			timer.Stop()
		}
		this.ConnectionTimer = nil
	}
}

func (this *Client) OnError(err any) {
	if this.Verbose {
		this.Log(time.Now(), "onError", err)
	}
	// Convert error to appropriate type if needed
	if errStr, ok := err.(string); ok {
		err = NetworkError(errStr)
	}
	failure := err.(error)
	this.Error.Set(failure)
	this.Reset(failure)
	if this.OnErrorCallback != nil {
		this.OnErrorCallback(this, failure)
	}
}

func (this *Client) OnClose(event any) {
	if this.Verbose {
		this.Log(time.Now(), "onClose", event)
	}
	if this.Error.Get() == nil {
		eventStr := fmt.Sprintf("%v", event)
		this.Reset(NetworkError("connection closed by remote server, closing code " + eventStr))
	}
	if this.Disconnected != nil {
		this.Disconnected.(*Future).Resolve(true)
	}
	this.OnCloseCallback(this, event) // TODO: What to do with event? parameter is error
}

func (this *Client) SendAsync(message any) <-chan AsyncResult[bool] {
	var msgStr string
	if str, ok := message.(string); ok {
		msgStr = str
	} else {
		msgBytes, _ := json.Marshal(message)
		msgStr = string(msgBytes)
	}

	if this.Verbose {
		this.Log(time.Now(), "sending", msgStr)
	}

	ch := make(chan AsyncResult[bool])
	go func() {
		if this.IsMock {
			// static ws tests: record the outgoing frame so the test can assert it,
			// non-json text frames (e.g. interactivebrokers 'sbd+...') are kept as the raw string
			var recorded any
			if err := json.Unmarshal([]byte(msgStr), &recorded); err != nil {
				recorded = msgStr
			}
			this.mockSentMu.Lock()
			this.MockSentMessages = append(this.MockSentMessages, recorded)
			this.mockSentMu.Unlock()
			ch <- AsyncResult[bool]{Value: true}
			return
		}
		// writeText reads conn under connMu and reports ok=false with nil error when absent
		sent, err := this.writeText(msgStr)
		if !sent && err == nil {
			err = NetworkError("not connected to " + this.Url)
		}
		if err != nil {
			// the caller receives on ch (see Exchange.watch); without sending here
			// it would block forever when the connection is not established
			ch <- AsyncResult[bool]{Err: err}
			return
		}
		ch <- AsyncResult[bool]{Value: true}
	}()

	return ch
}

// MockSent returns a copy of the frames recorded in mock mode.
func (this *Client) MockSent() []any {
	this.mockSentMu.Lock()
	defer this.mockSentMu.Unlock()
	return append([]any(nil), this.MockSentMessages...)
}

func gunzipData(data []byte) ([]byte, error) {
	r, err := gzip.NewReader(bytes.NewReader(data))
	if err != nil {
		return nil, err
	}
	defer r.Close()

	var out bytes.Buffer
	if _, err := io.Copy(&out, r); err != nil {
		return nil, err
	}
	return out.Bytes(), nil
}

func IsJSON(b []byte) bool {
	return json.Valid(b)
}

func (this *Client) OnMessage(messageEvent any) {
	var messageStr string
	switch data := messageEvent.(type) {
	case string:
		messageStr = data
	case []byte:
		if this.Gunzip {
			gunzipOut, _ := gunzipData(data)
			messageStr = string(gunzipOut)
		} else if this.Inflate {
			// Would need to implement zlib inflation
			messageStr = string(data)
		} else if !this.DecompressBinary && !IsJSON(data) {
			// Some exchanges send regular JSON as a binary frame, so JSON stays text.
			// Text frames arrive as strings so valid UTF-8 binary payloads stay []byte.
			if this.Verbose {
				this.Log(time.Now(), "onMessage [binary]", data)
			}
			this.DispatchMessage(this, data)
			return
		} else {
			messageStr = string(data)
		}
	default:
		messageStr = fmt.Sprintf("%v", messageEvent)
	}

	var parsedMessage any
	if this.IsJsonEncodedObject(messageStr) {
		parsedMessage = (*BaseExchange)(nil).ParseJson(messageStr)
		if parsedMessage == nil && this.Verbose {
			this.Log(time.Now(), "onMessage JSON.parse", "failed to parse message")
		}
	}

	var payload any = messageStr
	if parsedMessage != nil {
		payload = parsedMessage
	}
	if this.Verbose {
		this.Log(time.Now(), "onMessage", payload)
	}
	this.DispatchMessage(this, payload)
}

func (this *Client) IsJsonEncodedObject(str string) bool {
	str = strings.TrimSpace(str)
	return (strings.HasPrefix(str, "{") && strings.HasSuffix(str, "}")) ||
		(strings.HasPrefix(str, "[") && strings.HasSuffix(str, "]"))
}

func (this *Client) GetError() error {
	return this.Error.Get()
}

func (this *Client) SetError(err error) {
	this.Error.Set(err)
}

func (this *Client) GetUrl() string {
	return this.Url
}

// subsKey normalizes a subscription key like the table helpers did: pointers are unwrapped
// and anything but a string cannot address the table.
func subsKey(key any) (string, bool) {
	if keyStr, ok := key.(string); ok {
		return keyStr, true
	}
	keyStr, ok := derefScalar(key).(string)
	return keyStr, ok
}

// SubscriptionHas reports membership; a nil or non-string key is never a member.
func (this *Client) SubscriptionHas(key any) bool {
	keyStr, ok := subsKey(key)
	if !ok {
		return false
	}
	this.subsMu.Lock()
	_, exists := this.subscriptions[keyStr]
	this.subsMu.Unlock()
	return exists
}

// SubscriptionGet reads a subscription, unwrapping a pointer-carried value like GetValue.
func (this *Client) SubscriptionGet(key any) any {
	keyStr, ok := subsKey(key)
	if !ok {
		return nil
	}
	this.subsMu.Lock()
	value := derefScalar(this.subscriptions[keyStr])
	this.subsMu.Unlock()
	return value
}

// SubscriptionGroup shares a mutable channel table, not a plain map owned by one watcher.
func SubscriptionGroup(client ClientInterface, key string) *sync.Map {
	value, _ := client.SubscriptionLoadOrStore(key, new(sync.Map))
	group, ok := value.(*sync.Map)
	if !ok {
		panic(fmt.Sprintf("subscription group %q already holds %T", key, value))
	}
	return group
}

// SubscriptionString reads a subscription key as a *string without copying the table.
func SubscriptionString(client ClientInterface, key any, defaultValue ...any) *string {
	if client != nil {
		if value := client.SubscriptionSafe(key); value != nil {
			switch v := value.(type) {
			case string:
				return &v
			case int:
				s := strconv.Itoa(v)
				return &s
			case int8:
				s := strconv.FormatInt(int64(v), 10)
				return &s
			case int16:
				s := strconv.FormatInt(int64(v), 10)
				return &s
			case int32:
				s := strconv.FormatInt(int64(v), 10)
				return &s
			case int64:
				s := strconv.FormatInt(v, 10)
				return &s
			case uint:
				s := strconv.FormatUint(uint64(v), 10)
				return &s
			case uint8:
				s := strconv.FormatUint(uint64(v), 10)
				return &s
			case uint16:
				s := strconv.FormatUint(uint64(v), 10)
				return &s
			case uint32:
				s := strconv.FormatUint(uint64(v), 10)
				return &s
			case uint64:
				s := strconv.FormatUint(v, 10)
				return &s
			case float32:
				s := strconv.FormatFloat(float64(v), 'f', -1, 32)
				return &s
			case float64:
				s := strconv.FormatFloat(v, 'f', -1, 64)
				return &s
			case json.Number:
				s := string(v)
				return &s
			}
		}
	}
	if defVal := safeOptionalDefault(defaultValue); defVal != nil {
		v := fmt.Sprint(defVal)
		return &v
	}
	return nil
}

// SubscriptionBool reads a subscription key as a *bool without copying the table.
func SubscriptionBool(client ClientInterface, key any, defaultValue ...any) *bool {
	if client != nil {
		if v, ok := client.SubscriptionSafe(key).(bool); ok {
			return &v
		}
	}
	if defVal := safeOptionalDefault(defaultValue); defVal != nil {
		if d, ok := defVal.(bool); ok {
			return &d
		}
	}
	return nil
}

// SubscriptionDict reads a subscription that holds a dictionary, nil otherwise.
func (this *Client) SubscriptionDict(key any) map[string]any {
	if asMap, ok := this.SubscriptionGet(key).(map[string]any); ok {
		return asMap
	}
	return nil
}

// SubscriptionFuture reads a subscription that holds a *Future, nil otherwise.
func (this *Client) SubscriptionFuture(key string) *Future {
	if fut, ok := this.SubscriptionGet(key).(*Future); ok {
		return fut
	}
	return nil
}

// SubscriptionSet stores a subscription; a nil or non-string key stores nothing.
func (this *Client) SubscriptionSet(key any, value any) {
	keyStr, ok := subsKey(key)
	if !ok {
		return
	}
	this.subsMu.Lock()
	if this.subscriptions == nil {
		this.subscriptions = make(map[string]any)
	}
	this.subscriptions[keyStr] = value
	this.subsMu.Unlock()
}

// SubscriptionDel removes a subscription, panicking on a non-string key like Remove.
func (this *Client) SubscriptionDel(key any) {
	keyStr, ok := subsKey(key)
	if !ok {
		panic("provided key is not a string")
	}
	this.subsMu.Lock()
	delete(this.subscriptions, keyStr)
	this.subsMu.Unlock()
}

// SubscriptionLoadOrStore registers a subscription, reporting whether it was already there.
func (this *Client) SubscriptionLoadOrStore(key string, value any) (any, bool) {
	this.subsMu.Lock()
	if existing, ok := this.subscriptions[key]; ok {
		this.subsMu.Unlock()
		return existing, true
	}
	if this.subscriptions == nil {
		this.subscriptions = make(map[string]any)
	}
	this.subscriptions[key] = value
	this.subsMu.Unlock()
	return value, false
}

// SubscriptionKeys lists the subscription hashes.
func (this *Client) SubscriptionKeys() []string {
	this.subsMu.Lock()
	keys := make([]string, 0, len(this.subscriptions))
	for key := range this.subscriptions {
		keys = append(keys, key)
	}
	this.subsMu.Unlock()
	return keys
}

// SubscriptionValues lists the stored subscriptions.
func (this *Client) SubscriptionValues() []any {
	this.subsMu.Lock()
	values := make([]any, 0, len(this.subscriptions))
	for _, value := range this.subscriptions {
		values = append(values, value)
	}
	this.subsMu.Unlock()
	return values
}

// SubscriptionsSnapshot copies the table for read-only iteration.
func (this *Client) SubscriptionsSnapshot() map[string]any {
	this.subsMu.Lock()
	snapshot := make(map[string]any, len(this.subscriptions))
	for key, value := range this.subscriptions {
		snapshot[key] = value
	}
	this.subsMu.Unlock()
	return snapshot
}

// SubscriptionSafe reads a subscription like SafeValue: nil and the empty string are absent.
func (this *Client) SubscriptionSafe(key any) any {
	value := this.SubscriptionGet(key)
	if value == nil || value == "" {
		return nil
	}
	return value
}

// GetRejections copies the retained rejections for read-only inspection.
func (this *Client) GetRejections() map[string]any {
	this.storeMu.Lock()
	snapshot := make(map[string]any, len(this.rejections))
	for hash, err := range this.rejections {
		snapshot[hash] = err
	}
	this.storeMu.Unlock()
	return snapshot
}

func (this *Client) GetLastPong() *int64 {
	this.storeMu.Lock()
	lp := this.lastPong
	this.storeMu.Unlock()
	return lp
}

func (this *Client) SetLastPong(lastPong any) {
	this.storeMu.Lock()
	switch v := lastPong.(type) {
	case int64:
		lp := v
		this.lastPong = &lp
	case *int64:
		this.lastPong = v
	case nil:
		this.lastPong = nil
	}
	this.storeMu.Unlock()
}

func (this *Client) SetKeepAlive(keepAlive *int64) {
	if keepAlive == nil {
		this.KeepAlive = 0
		return
	}
	this.KeepAlive = *keepAlive
}

func (this *Client) GetKeepAlive() int64 {
	return this.KeepAlive
}

// GetFutures returns a lazily built immutable snapshot of the pending futures;
// the returned map is never mutated after publication, so generated ws code can
// read or iterate it without a lock.
func (this *Client) GetFutures() map[string]*Future {
	this.storeMu.Lock()
	if this.futuresSnapshot == nil {
		snapshot := make(map[string]*Future, len(this.futures))
		for hash, future := range this.futures {
			snapshot[hash] = future
		}
		this.futuresSnapshot = snapshot
		this.Futures = snapshot
	}
	snapshot := this.futuresSnapshot
	this.storeMu.Unlock()
	return snapshot
}

// FutureHas reports whether a future is pending for the hash; a nil or non-string key is never pending.
func (this *Client) FutureHas(key any) bool {
	keyStr, ok := subsKey(key)
	if !ok {
		return false
	}
	this.storeMu.Lock()
	_, found := this.futures[keyStr]
	this.storeMu.Unlock()
	return found
}

// FutureGet is the pending future for the hash, an untyped nil when none (never a typed-nil *Future).
func (this *Client) FutureGet(key any) any {
	keyStr, ok := subsKey(key)
	if !ok {
		return nil
	}
	this.storeMu.Lock()
	future, found := this.futures[keyStr]
	this.storeMu.Unlock()
	if found {
		return future
	}
	return nil
}

// FutureTyped is FutureGet with a static *Future result: nil exactly when FutureGet answers nil.
func (this *Client) FutureTyped(key any) *Future {
	keyStr, ok := subsKey(key)
	if !ok {
		return nil
	}
	this.storeMu.Lock()
	future := this.futures[keyStr]
	this.storeMu.Unlock()
	return future
}

// FutureKeys lists the hashes of the pending futures.
func (this *Client) FutureKeys() []string {
	this.storeMu.Lock()
	keys := make([]string, 0, len(this.futures))
	for hash := range this.futures {
		keys = append(keys, hash)
	}
	this.storeMu.Unlock()
	return keys
}

// AwaitExistingFuture is the pending consumer channel for a hash, nil when none.
func (this *Client) AwaitExistingFuture(messageHash string) <-chan AsyncResult[any] {
	this.storeMu.Lock()
	future, ok := this.futures[messageHash]
	this.storeMu.Unlock()
	if !ok {
		return nil
	}
	return future.Await()
}

// PendingFutureCount reports how many futures are waiting for a message.
func (this *Client) PendingFutureCount() int {
	this.storeMu.Lock()
	count := len(this.futures)
	this.storeMu.Unlock()
	return count
}

// DispatchMessage runs the frame handler without waking waiters partway through it.
func (this *Client) DispatchMessage(client any, message any) {
	if !this.beginDispatchBatch() {
		this.OnMessageCallback(client, message)
		return
	}
	defer this.finishDispatchBatch()
	this.OnMessageCallback(client, message)
}

type deferredSettlement struct {
	hash     string
	future   *Future
	isReject bool
	value    any
}

func (this *Client) beginDispatchBatch() bool {
	this.storeMu.Lock()
	if this.dispatching {
		this.storeMu.Unlock()
		return false
	}
	this.dispatching = true
	this.storeMu.Unlock()
	return true
}

func (this *Client) finishDispatchBatch() {
	this.storeMu.Lock()
	queued := this.deferred
	this.deferred = nil
	this.dispatching = false
	this.storeMu.Unlock()

	for _, item := range queued {
		if item.isReject {
			item.future.Reject(item.value)
		} else {
			item.future.Resolve(item.value)
		}
	}
}

type storeKind int

const storeSettle storeKind = iota

// storeCall preserves compatibility for generated code that drops a pending
// future by hash without resolving or rejecting it (e.g. fetchPositionsSnapshot).
func (this *Client) storeCall(_ storeKind, hash string, _ any) {
	this.storeMu.Lock()
	if _, ok := this.futures[hash]; ok {
		delete(this.futures, hash)
		this.futuresSnapshot = nil
	}
	this.storeMu.Unlock()
}

// AdoptConnection installs a freshly dialed handle, closing any different prior
// handle outside connMu and writeMu; the caller keeps at most a read reference
// and must not write or close it.
func (this *Client) AdoptConnection(conn *websocket.Conn) {
	this.connMu.Lock()
	prev := this.conn
	this.conn = conn
	this.connMu.Unlock()
	if prev != nil && prev != conn {
		_ = prev.Close()
	}
}

// HasConnection reports whether the client still holds a transport handle.
func (this *Client) HasConnection() bool {
	this.connMu.Lock()
	has := this.conn != nil
	this.connMu.Unlock()
	return has
}

// writeText sends one text frame serialized by writeMu; ok is false with a nil
// error when there is no handle.
func (this *Client) writeText(message string) (bool, error) {
	this.connMu.Lock()
	c := this.conn
	this.connMu.Unlock()
	if c == nil {
		return false, nil
	}
	this.writeMu.Lock()
	defer this.writeMu.Unlock()
	err := c.WriteMessage(websocket.TextMessage, []byte(message))
	return err == nil, err
}

// writePing sends one control ping serialized by writeMu; ok is false when there
// is no handle, and an error carries the transport failure.
func (this *Client) writePing() (bool, error) {
	this.connMu.Lock()
	c := this.conn
	this.connMu.Unlock()
	if c == nil {
		return false, nil
	}
	this.writeMu.Lock()
	defer this.writeMu.Unlock()
	err := c.WriteControl(websocket.PingMessage, nil, time.Now().Add(5*time.Second))
	return err == nil, err
}

// closeConnection drops the handle under connMu and closes it outside both
// locks; ok is false when there was none.
func (this *Client) closeConnection() (bool, error) {
	this.connMu.Lock()
	closing := this.conn
	this.conn = nil
	this.connMu.Unlock()
	if closing == nil {
		return false, nil
	}
	return true, closing.Close()
}

// ReleaseConnection closes a handle the caller still refers to (outside both
// locks), but only while it is the current one: a handle already replaced is
// left alone.
func (this *Client) ReleaseConnection(conn *websocket.Conn) {
	this.connMu.Lock()
	if this.conn == nil || this.conn != conn {
		this.connMu.Unlock()
		return
	}
	this.conn = nil
	this.connMu.Unlock()
	_ = conn.Close()
}
