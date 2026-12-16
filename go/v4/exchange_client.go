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
	"regexp"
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
	storeMu              sync.Mutex
	futures              map[string]*Future
	futuresSnapshot      map[string]*Future
	rejections           map[string]any
	lastPong             *int64
	dispatching          bool
	deferred             []deferredSettlement
	deferredResolveIndex map[string]int
	deferredIndexed      bool

	// connState, dials, and subscriptions manage the transport handle, once-only
	// dial, and subscription table.
	connState *connOwner

	dials *dialOwner

	subscriptions *subscriptionMap // map[string]any, owned by its own goroutine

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
	// Owner any 											// pointer to the exchange that created the client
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
			this.appendDeferredLocked(deferredSettlement{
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
		if idx, exists := this.findDeferredResolveLocked(hash); exists {
			this.deferred[idx].value = data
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
		rejectFuture(spent, retained)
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

// Reject rejects specific future or all
func (this *Client) Reject(err any, messageHash ...any) {
	// An absent SafeString hash is the same as omitting the optional hash.
	var key any
	if len(messageHash) > 0 {
		key = derefScalar(messageHash[0])
	}
	if key == nil || key == "" {
		this.storeMu.Lock()
		if len(this.futures) == 0 {
			this.storeMu.Unlock()
			return
		}
		if this.dispatching {
			for hash, future := range this.futures {
				delete(this.futures, hash)
				this.appendDeferredLocked(deferredSettlement{
					hash:     hash,
					future:   future,
					isReject: true,
					value:    err,
				})
			}
			this.futuresSnapshot = nil
			this.storeMu.Unlock()
			return
		}
		pending := make([]*Future, 0, len(this.futures))
		for hash, future := range this.futures {
			pending = append(pending, future)
			delete(this.futures, hash)
		}
		this.futuresSnapshot = nil
		this.storeMu.Unlock()
		for _, future := range pending {
			rejectFuture(future, err)
		}
		return
	}
	hash, ok := key.(string)
	if !ok {
		panic(fmt.Sprintf("messageHash must be a string, got %T: %v", messageHash[0], messageHash[0]))
	}
	this.storeMu.Lock()
	if future, exists := this.futures[hash]; exists {
		delete(this.futures, hash)
		this.futuresSnapshot = nil
		if this.dispatching {
			this.appendDeferredLocked(deferredSettlement{
				hash:     hash,
				future:   future,
				isReject: true,
				value:    err,
			})
			this.storeMu.Unlock()
			return
		}
		this.storeMu.Unlock()
		rejectFuture(future, err)
		return
	}
	// ts parity: an error arriving while no consumer future exists is retained
	// so the next NewFuture fails fast instead of the error being dropped
	if this.rejections == nil {
		this.rejections = make(map[string]any)
	}
	this.rejections[hash] = err
	this.storeMu.Unlock()
}

// rejectFuture rejects a taken future, unwrapping the reason like the map path did.
func rejectFuture(future any, err any) {
	if failure, ok := err.(error); ok {
		future.(*Future).Reject(failure)
		return
	}
	future.(*Future).Reject(err)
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
	// Set up defaults exactly like TypeScript constructor
	defaults := map[string]any{
		"Url":                   url,
		"OnMessageCallback":     onMessageCallback,
		"OnErrorCallback":       onErrorCallback,
		"OnCloseCallback":       onCloseCallback,
		"OnConnectedCallback":   onConnectedCallback,
		"Verbose":               false,
		"Protocols":             nil,
		"Options":               nil,
		"Futures":               make(map[string]*Future),
		"Rejections":            make(map[string]any),
		"Connected":             nil,
		"Error":                 nil,
		"ConnectionStarted":     nil,
		"ConnectionEstablished": nil,
		"IsConnected":           false,
		"ConnectionTimer":       nil,
		"ConnectionTimeout":     10000,
		"PingInterval":          nil,
		"Ping":                  nil,
		"MaxPingPongMisses":     2.0,
		"Connection":            nil,
		"StartedConnecting":     false,
		"gunzip":                false,
		"inflate":               false,
		"DecompressBinary":      true,
	}

	// Apply config overrides if provided
	finalConfig := defaults
	if len(config) > 0 {
		for key, value := range config[0] {
			if value != nil {
				finalConfig[key] = value
			}
		}
	}

	isConnected, _ := finalConfig["IsConnected"].(bool)
	gunzip, _ := finalConfig["gunzip"].(bool)
	inflate, _ := finalConfig["inflate"].(bool)
	initialFutures := make(map[string]*Future)
	if cfgFutures, ok := finalConfig["Futures"].(map[string]*Future); ok {
		for hash, future := range cfgFutures {
			initialFutures[hash] = future
		}
	}
	initialSnapshot := make(map[string]*Future, len(initialFutures))
	for hash, future := range initialFutures {
		initialSnapshot[hash] = future
	}
	var initialRejections map[string]any
	if cfgRejections, ok := finalConfig["Rejections"].(map[string]any); ok && len(cfgRejections) > 0 {
		initialRejections = make(map[string]any, len(cfgRejections))
		for hash, err := range cfgRejections {
			initialRejections[hash] = err
		}
	}
	// Create the client with all properties from TypeScript constructor
	c := &Client{
		Url:                   url,
		Futures:               initialSnapshot,
		futures:               initialFutures,
		futuresSnapshot:       initialSnapshot,
		rejections:            initialRejections,
		subscriptions:         newSubscriptionMap(),
		Verbose:               finalConfig["Verbose"].(bool),
		KeepAlive:             30000,
		MaxPingPongMisses:     finalConfig["MaxPingPongMisses"],
		IsConnected:           isConnected,
		OnConnectedCallback:   onConnectedCallback,
		OnMessageCallback:     onMessageCallback,
		OnErrorCallback:       onErrorCallback,
		OnCloseCallback:       onCloseCallback,
		ConnectionTimeout:     finalConfig["ConnectionTimeout"],
		ConnectionTimer:       finalConfig["ConnectionTimer"],
		PingInterval:          finalConfig["PingInterval"],
		Ping:                  finalConfig["Ping"],
		ConnectionEstablished: finalConfig["ConnectionEstablished"],
		Gunzip:                gunzip,
		Inflate:               inflate,
		Throttle:              finalConfig["Throttle"],
		ReadLoopClosed:        make(chan struct{}),
		Connected:             NewFuture(),
		Disconnected:          NewFuture(),
		DecompressBinary:      finalConfig["DecompressBinary"].(bool),
	}
	c.connState = newConnOwner()
	c.dials = newDialOwner()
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
	// fmt.Printf("%+v\n", args) // equivalent to console.dir with depth
}

func (this *Client) OnConnectionTimeout() {
	if !this.IsConnected {
		err := RequestTimeout("Connection to " + this.Url + " failed due to a connection timeout")
		this.OnError(err)
		// the conn owner drops the handle; a client without one is a no-op
		this.closeConnection()
		// ? this.Connection.Close(1006)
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
		// todo: exception types for server-side disconnects
		// this.Reset(NetworkError("connection closed by remote server, closing code " + event.code)) // TODO: what type is event?
		eventStr := fmt.Sprintf("%v", event)
		this.Reset(NetworkError("connection closed by remote server, closing code " + eventStr))
	}
	// if err, ok := this.Error.(ExchangeClosedByUser); ok {  // TODO: how to do this
	// 	this.Reset(err)
	// }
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

	future := NewFuture()
	ch := make(chan AsyncResult[bool])
	go func() {
		// ? if (isNode)
		if this.IsMock {
			// static ws tests: record the outgoing frame so the test can assert it,
			// non-json text frames (e.g. interactivebrokers 'sbd+...') are kept as the raw string
			var parsed any
			if err := json.Unmarshal([]byte(msgStr), &parsed); err == nil {
				this.mockSentMu.Lock()
				this.MockSentMessages = append(this.MockSentMessages, parsed)
				this.mockSentMu.Unlock()
			} else {
				this.mockSentMu.Lock()
				this.MockSentMessages = append(this.MockSentMessages, msgStr)
				this.mockSentMu.Unlock()
			}
			future.Resolve(true)
			ch <- AsyncResult[bool]{Value: true}
			return
		}
		// the write goes through the conn owner, which reports "no handle" itself so
		// the check and the write cannot straddle a close
		sent, err := this.writeText(msgStr)
		if !sent && err == nil {
			err = NetworkError("not connected to " + this.Url)
		}
		if err != nil {
			future.Reject(err)
			// the caller receives on ch (see Exchange.watch); without sending here
			// it would block forever when the connection is not established
			ch <- AsyncResult[bool]{Err: err}
			return
		}
		future.Resolve(true)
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

var (
	largeIntJSONRe          = regexp.MustCompile(`:(\d{15,}),`)
	largeIntJSONReplacement = []byte(`:"$1",`)
)

func hasLargeIntJSONBytes(b []byte) bool {
	for i := 0; i < len(b); {
		idx := bytes.IndexByte(b[i:], ':')
		if idx < 0 {
			return false
		}
		j := i + idx + 1
		start := j
		for j < len(b) && b[j] >= '0' && b[j] <= '9' {
			j++
		}
		if j-start >= 15 && j < len(b) && b[j] == ',' {
			return true
		}
		i = j
	}
	return false
}

func hasLargeIntJSONString(s string) bool {
	for i := 0; i < len(s); {
		idx := strings.IndexByte(s[i:], ':')
		if idx < 0 {
			return false
		}
		j := i + idx + 1
		start := j
		for j < len(s) && s[j] >= '0' && s[j] <= '9' {
			j++
		}
		if j-start >= 15 && j < len(s) && s[j] == ',' {
			return true
		}
		i = j
	}
	return false
}

func quoteLargeJSONIntsBytes(b []byte) []byte {
	if !hasLargeIntJSONBytes(b) {
		return b
	}
	return largeIntJSONRe.ReplaceAll(b, largeIntJSONReplacement)
}

func quoteLargeJSONIntsString(s string) string {
	if !hasLargeIntJSONString(s) {
		return s
	}
	return largeIntJSONRe.ReplaceAllString(s, `:"$1",`)
}

func isJsonEncodedObjectBytes(b []byte) bool {
	b = bytes.TrimSpace(b)
	n := len(b)
	if n < 2 {
		return false
	}
	return (b[0] == '{' && b[n-1] == '}') || (b[0] == '[' && b[n-1] == ']')
}

func parseJSONBytes(b []byte) any {
	var result any
	decoder := json.NewDecoder(bytes.NewReader(b))
	decoder.UseNumber()
	if err := decoder.Decode(&result); err != nil {
		return nil
	}
	return normalizeNumbers(result)
}

func parseJSONString(s string) any {
	var result any
	decoder := json.NewDecoder(strings.NewReader(s))
	decoder.UseNumber()
	if err := decoder.Decode(&result); err != nil {
		return nil
	}
	return normalizeNumbers(result)
}

func IsJSON(b []byte) bool {
	return json.Valid(b)
}

func (this *Client) dispatchDecoded(payload any, inBatch bool) {
	if inBatch {
		this.OnMessageCallback(this, payload)
		return
	}
	this.DispatchMessage(this, payload)
}

// onMessageBytes decodes raw frame bytes without an extra []byte -> string copy
// when the frame parses as JSON, and skips nested DispatchBatch when inBatch is true.
func (this *Client) onMessageBytes(data []byte, isBinary bool, inBatch bool) {
	rawBytes := data
	messageIsBinary := false
	if isBinary {
		if this.Gunzip {
			rawBytes, _ = gunzipData(data)
		} else if this.Inflate {
			// Would need to implement zlib inflation
			rawBytes = data
		} else if !this.DecompressBinary && !IsJSON(data) {
			// some exchanges send a regular json message as a binary frame, so json
			// is still read as text. text frames arrive here as strings, a utf-8 check
			// would turn the binary payloads that happen to be valid utf-8 into text
			messageIsBinary = true
		}
	}

	if messageIsBinary && !this.DecompressBinary {
		if this.Verbose {
			this.Log(time.Now(), "onMessage [binary]", data)
		}
		this.dispatchDecoded(data, inBatch)
		return
	}

	var parsedMessage any
	if isJsonEncodedObjectBytes(rawBytes) {
		// Replace large numbers with strings to prevent precision loss
		rawBytes = quoteLargeJSONIntsBytes(rawBytes)
		parsedMessage = parseJSONBytes(rawBytes)
		if parsedMessage == nil && this.Verbose {
			this.Log(time.Now(), "onMessage JSON.parse", "failed to parse message")
		}
	}

	if parsedMessage != nil {
		if this.Verbose {
			this.Log(time.Now(), "onMessage", parsedMessage)
		}
		this.dispatchDecoded(parsedMessage, inBatch)
		return
	}

	messageStr := string(rawBytes)
	if this.Verbose {
		this.Log(time.Now(), "onMessage", messageStr)
	}
	this.dispatchDecoded(messageStr, inBatch)
}

func (this *Client) OnMessage(messageEvent any) {
	// if we use onmessage we get MessageEvent objects
	// MessageEvent {isTrusted: true, data: "{"e":"depthUpdate","E":1581358737706,"s":"ETHBTC",…"0.06200000"]],"a":[["0.02261300","0.00000000"]]}", origin: "wss://stream.binance.com:9443", lastEventId: "", source: null, …}

	var message any
	if eventMap, ok := messageEvent.(map[string]any); ok {
		if data, exists := eventMap["data"]; exists {
			message = data
		}
	} else {
		message = messageEvent
	}

	if data, ok := message.([]byte); ok {
		this.onMessageBytes(data, true, false)
		return
	}

	var messageStr string
	if str, ok := message.(string); ok {
		messageStr = str
	} else {
		messageStr = fmt.Sprintf("%v", message)
	}

	// Try to parse as JSON
	var parsedMessage any
	if this.IsJsonEncodedObject(messageStr) {
		// Replace large numbers with strings to prevent precision loss
		messageStr = quoteLargeJSONIntsString(messageStr)

		parsedMessage = parseJSONString(messageStr)
		if parsedMessage == nil && this.Verbose {
			this.Log(time.Now(), "onMessage JSON.parse", "failed to parse message")
		}
	}

	if this.Verbose {
		if parsedMessage != nil {
			this.Log(time.Now(), "onMessage", parsedMessage)
		} else {
			this.Log(time.Now(), "onMessage", messageStr)
		}
		// unlimited depth
		// this.Log(time.Now(), "onMessage", util.inspect(message, false, null, true))
		// this.Log(time.Now(), "onMessage", JSON.stringify(message, null, 4))
	}
	if parsedMessage != nil {
		this.DispatchMessage(this, parsedMessage)
	} else {
		this.DispatchMessage(this, messageStr)
	}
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

// subscriptionMap is the client's subscription table: a plain map[string]any that only the
// goroutine below ever touches, so concurrent subscribe/handler/enqueue paths hand off a
// request instead of sharing the map.
type subscriptionMap struct {
	req chan subsOp
}

type subsKind int

const (
	subsHas subsKind = iota
	subsGet
	subsSet
	subsDel
	subsLoadOrStore
	subsKeys
	subsValues
	subsSnapshot
)

type subsOp struct {
	kind  subsKind
	key   string
	value any
	reply chan subsReply
}

type subsReply struct {
	value any
	ok    bool
}

func newSubscriptionMap() *subscriptionMap {
	subs := &subscriptionMap{req: make(chan subsOp)}
	go subs.own()
	return subs
}

// own is the only function that reads or writes the table; it never calls back out.
func (this *subscriptionMap) own() {
	data := map[string]any{}
	for op := range this.req {
		switch op.kind {
		case subsHas:
			_, ok := data[op.key]
			op.reply <- subsReply{ok: ok}
		case subsGet:
			op.reply <- subsReply{value: derefScalar(data[op.key])}
		case subsSet:
			data[op.key] = op.value
			op.reply <- subsReply{}
		case subsDel:
			delete(data, op.key)
			op.reply <- subsReply{}
		case subsLoadOrStore:
			if existing, ok := data[op.key]; ok {
				op.reply <- subsReply{value: existing, ok: true}
			} else {
				data[op.key] = op.value
				op.reply <- subsReply{value: op.value}
			}
		case subsKeys:
			keys := make([]string, 0, len(data))
			for key := range data {
				keys = append(keys, key)
			}
			op.reply <- subsReply{value: keys}
		case subsValues:
			values := make([]any, 0, len(data))
			for _, value := range data {
				values = append(values, value)
			}
			op.reply <- subsReply{value: values}
		case subsSnapshot:
			snapshot := make(map[string]any, len(data))
			for key, value := range data {
				snapshot[key] = value
			}
			op.reply <- subsReply{value: snapshot}
		}
	}
}

func (this *subscriptionMap) call(kind subsKind, key string, value any) subsReply {
	reply := make(chan subsReply)
	this.req <- subsOp{kind: kind, key: key, value: value, reply: reply}
	return <-reply
}

// subsTable returns the subscription owner NewClient created.
func (this *Client) subsTable() *subscriptionMap {
	return this.subscriptions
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
	return this.subsTable().call(subsHas, keyStr, nil).ok
}

// SubscriptionGet reads a subscription, unwrapping a pointer-carried value like GetValue.
func (this *Client) SubscriptionGet(key any) any {
	keyStr, ok := subsKey(key)
	if !ok {
		return nil
	}
	return this.subsTable().call(subsGet, keyStr, nil).value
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
	this.subsTable().call(subsSet, keyStr, value)
}

// SubscriptionDel removes a subscription, panicking on a non-string key like Remove.
func (this *Client) SubscriptionDel(key any) {
	keyStr, ok := subsKey(key)
	if !ok {
		panic("provided key is not a string")
	}
	this.subsTable().call(subsDel, keyStr, nil)
}

// SubscriptionLoadOrStore registers a subscription, reporting whether it was already there.
func (this *Client) SubscriptionLoadOrStore(key string, value any) (any, bool) {
	reply := this.subsTable().call(subsLoadOrStore, key, value)
	return reply.value, reply.ok
}

// SubscriptionKeys lists the subscription hashes.
func (this *Client) SubscriptionKeys() []string {
	keys, _ := this.subsTable().call(subsKeys, "", nil).value.([]string)
	return keys
}

// SubscriptionValues lists the stored subscriptions.
func (this *Client) SubscriptionValues() []any {
	values, _ := this.subsTable().call(subsValues, "", nil).value.([]any)
	return values
}

// SubscriptionsSnapshot copies the table for read-only iteration.
func (this *Client) SubscriptionsSnapshot() map[string]any {
	snapshot, _ := this.subsTable().call(subsSnapshot, "", nil).value.(map[string]any)
	return snapshot
}

// SubscriptionSafe reads a subscription like SafeValue: nil and the empty string are absent.
func (this *Client) SubscriptionSafe(key any) any {
	keyStr, ok := subsKey(key)
	if !ok {
		return nil
	}
	value := this.subsTable().call(subsGet, keyStr, nil).value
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
	this.DispatchBatch(func() { this.OnMessageCallback(client, message) })
}

const deferredResolveMapThreshold = 8

type deferredSettlement struct {
	hash     string
	future   *Future
	isReject bool
	value    any
	custom   func(*Future)
}

func (this *Client) findDeferredResolveLocked(hash string) (int, bool) {
	if this.deferredIndexed {
		idx, ok := this.deferredResolveIndex[hash]
		return idx, ok
	}
	for i := len(this.deferred) - 1; i >= 0; i-- {
		item := &this.deferred[i]
		if item.hash == hash {
			if !item.isReject && item.custom == nil {
				return i, true
			}
			return -1, false
		}
	}
	return -1, false
}

func (this *Client) appendDeferredLocked(item deferredSettlement) {
	idx := len(this.deferred)
	this.deferred = append(this.deferred, item)
	if this.deferredIndexed {
		if !item.isReject && item.custom == nil {
			this.deferredResolveIndex[item.hash] = idx
		} else {
			delete(this.deferredResolveIndex, item.hash)
		}
		return
	}
	if len(this.deferred) > deferredResolveMapThreshold {
		if this.deferredResolveIndex == nil {
			this.deferredResolveIndex = make(map[string]int, len(this.deferred)*2)
		}
		for i := range this.deferred {
			entry := &this.deferred[i]
			if !entry.isReject && entry.custom == nil {
				this.deferredResolveIndex[entry.hash] = i
			} else {
				delete(this.deferredResolveIndex, entry.hash)
			}
		}
		this.deferredIndexed = true
	}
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
	var small [4]deferredSettlement
	var queued []deferredSettlement

	this.storeMu.Lock()
	n := len(this.deferred)
	if n > 0 {
		if n <= len(small) {
			copy(small[:n], this.deferred)
			queued = small[:n]
			clear(this.deferred)
			this.deferred = this.deferred[:0]
		} else {
			queued = this.deferred
			this.deferred = nil
		}
	}
	if this.deferredIndexed {
		clear(this.deferredResolveIndex)
		this.deferredIndexed = false
	}
	this.dispatching = false
	this.storeMu.Unlock()

	for i := range queued {
		item := queued[i]
		if item.custom != nil {
			item.custom(item.future)
		} else if item.isReject {
			rejectFuture(item.future, item.value)
		} else {
			item.future.Resolve(item.value)
		}
	}
}

// DispatchBatch defers future settlements until the outermost dispatch returns.
func (this *Client) DispatchBatch(fn func()) {
	if !this.beginDispatchBatch() {
		fn()
		return
	}
	defer this.finishDispatchBatch()
	fn()
}

type wsMessageHandler interface {
	HandleMessage(client *Client, msg any)
}

type storeKind int

const (
	storeSettle storeKind = iota
)

type storeReply struct {
	value any
	ok    bool
	count int
}

// storeCall preserves compatibility for generated code that drops a pending
// future by hash without resolving or rejecting it (e.g. fetchPositionsSnapshot).
func (this *Client) storeCall(kind storeKind, hash string, value any) storeReply {
	if kind != storeSettle {
		return storeReply{}
	}
	this.storeMu.Lock()
	future, ok := this.futures[hash]
	if ok {
		delete(this.futures, hash)
		this.futuresSnapshot = nil
		if this.dispatching {
			if settle, valid := value.(func(*Future)); valid && settle != nil {
				this.appendDeferredLocked(deferredSettlement{
					hash:   hash,
					future: future,
					custom: settle,
				})
			}
			this.storeMu.Unlock()
			return storeReply{count: 1}
		}
	}
	this.storeMu.Unlock()
	return storeReply{value: future, ok: ok}
}

// connOwner is the one goroutine holding a client's transport handle: every
// hand-off, write, control frame and close goes through it, so no two paths touch
// the socket at once and the handle needs no lock.
type connOwner struct {
	req chan connOp
}

type connKind int

const (
	connAdopt connKind = iota
	connSend
	connPing
	connClose
	connRelease
	connCurrent
)

type connOp struct {
	kind  connKind
	conn  *websocket.Conn
	data  []byte
	reply chan connReply
}

type connReply struct {
	conn *websocket.Conn
	ok   bool
	err  error
}

func newConnOwner() *connOwner {
	owner := &connOwner{req: make(chan connOp)}
	go owner.own()
	return owner
}

// own is the only function that holds the handle; the write path blocks here, as
// it blocked on the old lock, and the read loop gets its own reference on adopt.
func (this *connOwner) own() {
	var conn *websocket.Conn
	for op := range this.req {
		switch op.kind {
		case connAdopt:
			if conn != nil && conn != op.conn {
				_ = conn.Close()
			}
			conn = op.conn
			op.reply <- connReply{conn: conn, ok: conn != nil}
		case connSend:
			if conn == nil {
				op.reply <- connReply{}
				continue
			}
			err := conn.WriteMessage(websocket.TextMessage, op.data)
			op.reply <- connReply{ok: err == nil, err: err}
		case connPing:
			if conn == nil {
				op.reply <- connReply{}
				continue
			}
			err := conn.WriteControl(websocket.PingMessage, nil, time.Now().Add(5*time.Second))
			op.reply <- connReply{ok: err == nil, err: err}
		case connClose:
			if conn == nil {
				op.reply <- connReply{}
				continue
			}
			closing := conn
			conn = nil
			op.reply <- connReply{ok: true, err: closing.Close()}
		case connRelease:
			if conn == nil || conn != op.conn {
				op.reply <- connReply{}
				continue
			}
			closing := conn
			conn = nil
			op.reply <- connReply{ok: true, err: closing.Close()}
		case connCurrent:
			op.reply <- connReply{conn: conn, ok: conn != nil}
		}
	}
}

func (this *connOwner) call(op connOp) connReply {
	op.reply = make(chan connReply)
	this.req <- op
	return <-op.reply
}

// connTable returns the conn owner NewClient created.
func (this *Client) connTable() *connOwner {
	return this.connState
}

// AdoptConnection hands a freshly dialed handle to the owner; the caller keeps at
// most a read reference and must not write or close it.
func (this *Client) AdoptConnection(conn *websocket.Conn) {
	this.connTable().call(connOp{kind: connAdopt, conn: conn})
}

// HasConnection reports whether the owner still holds a handle.
func (this *Client) HasConnection() bool {
	return this.connTable().call(connOp{kind: connCurrent}).ok
}

// writeText sends one text frame through the owner; ok is false with a nil error
// when there is no handle.
func (this *Client) writeText(message string) (bool, error) {
	reply := this.connTable().call(connOp{kind: connSend, data: []byte(message)})
	return reply.ok, reply.err
}

// writePing sends one control ping through the owner; ok is false when there is
// no handle, an error carries the transport failure.
func (this *Client) writePing() (bool, error) {
	reply := this.connTable().call(connOp{kind: connPing})
	return reply.ok, reply.err
}

// closeConnection drops the handle and closes it; ok is false when there was none.
func (this *Client) closeConnection() (bool, error) {
	reply := this.connTable().call(connOp{kind: connClose})
	return reply.ok, reply.err
}

// ReleaseConnection closes a handle the caller still refers to, but only while it
// is the current one: a handle the owner already replaced is left alone.
func (this *Client) ReleaseConnection(conn *websocket.Conn) {
	this.connTable().call(connOp{kind: connRelease, conn: conn})
}

// dialOwner is the one goroutine that may start a connection for a client: the
// once-only "started connecting" decision and the dial itself run on it, so
// neither needs a lock.
type dialOwner struct {
	req chan func()
}

func newDialOwner() *dialOwner {
	owner := &dialOwner{req: make(chan func())}
	go owner.own()
	return owner
}

func (this *dialOwner) own() {
	for fn := range this.req {
		fn()
	}
}

// run performs a dial request on the owner goroutine and returns when it is done.
func (this *dialOwner) run(fn func()) {
	done := make(chan struct{})
	this.req <- func() {
		defer close(done)
		fn()
	}
	<-done
}

// dialTable returns the dial owner NewClient created.
func (this *Client) dialTable() *dialOwner {
	return this.dials
}
