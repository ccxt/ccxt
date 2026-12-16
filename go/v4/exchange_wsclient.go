package ccxt

// WebSocket transport for streaming ("pro") exchanges.
// ----------------------------------------------------
// This is intentionally minimal: it supports concurrent subscriptions,
// automatic JSON encoding/decoding and graceful shutdown.  Higher-level
// exchange code decides which messages belong to which subscription;
// the client only multiplexes frames to a per-channel inbox.
//
// The implementation uses github.com/gorilla/websocket – ensure that
// dependency is present in go.mod (go get if needed).

import (
	"crypto/tls"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/gorilla/websocket"
)

// WSClient is a thin wrapper around a single ws:// or wss:// connection.
// Subscriptions are identified by an arbitrary hash string (often equal to the
// messageHash used in the JS/C# layers).  Each Subscribe call returns a
// receive-only channel that the caller reads updates from.

// newWSDialer returns a websocket.Dialer with an explicit dual-stack
// NetDialContext (network "tcp", Happy Eyeballs). Never use tcp4.
func newWSDialer(proxyFunc func(*http.Request) (*url.URL, error)) websocket.Dialer {
	return websocket.Dialer{
		Proxy:             proxyFunc,
		HandshakeTimeout:  10 * time.Second,
		EnableCompression: false,
		NetDialContext:    newDualStackDialer().DialContext,
	}
}

type WSClient struct {
	*Client

	ConnectionStarted int64
	Protocols         any
	Options           map[string]any
	StartedConnecting bool
	ProxyUrl          string
}

// NewWSClient dials the given URL and starts the read-loop.
func NewWSClient(url string, onMessageCallback func(client any, err any), onErrorCallback func(client ClientInterface, err any), onCloseCallback func(client ClientInterface, err any), onConnectedCallback func(client ClientInterface, err any), proxyUrl string, config ...map[string]any) *WSClient {
	// Call NewClient to do exactly the same initialization
	client := NewClient(url, onMessageCallback, onErrorCallback, onCloseCallback, onConnectedCallback, config...)

	// Wrap the Client in a WSClient
	wsClient := &WSClient{
		Client:   client,
		ProxyUrl: proxyUrl,
	}
	wsClient.StartedConnecting = false

	if len(config) > 0 {
		opt, ok := config[0]["options"]
		if ok {
			if options, ok := opt.(map[string]any); ok {
				wsClient.Options = options
			}
		} else {
			wsClient.Options = config[0]
		}
	}

	return wsClient
}

// validatesServerSsl reads ValidateServerSsl from the client options, Exchange.Client
// nests it under "Options" while NewWSClient keeps the whole config map
func (this *WSClient) validatesServerSsl() bool {
	if this.Options == nil {
		return true
	}
	if validate, ok := this.Options["ValidateServerSsl"].(bool); ok {
		return validate
	}
	if nested, ok := this.Options["Options"].(map[string]any); ok {
		if validate, ok := nested["ValidateServerSsl"].(bool); ok {
			return validate
		}
	}
	return true
}

func (this *WSClient) CreateConnection() error {
	if this.Verbose {
		this.Log(time.Now(), "connecting to", this.Url)
	}
	this.ConnectionStarted = Milliseconds()
	this.SetConnectionTimeout()

	var proxy func(*http.Request) (*url.URL, error)
	if this.ProxyUrl != "" {
		urlproxyURL, _ := url.Parse(this.ProxyUrl)
		proxy = http.ProxyURL(urlproxyURL)
	} else {
		proxy = http.ProxyFromEnvironment
	}
	// Create WebSocket dialer (dual-stack: NetDialContext dials network "tcp"
	// via Happy Eyeballs, so IPv4 and IPv6 are both attempted)
	dialer := newWSDialer(proxy)
	if !this.validatesServerSsl() {
		dialer.TLSClientConfig = &tls.Config{InsecureSkipVerify: true} //nolint:gosec // opt-in via ValidateServerSsl = false
	}

	// Set up headers for protocols
	headers := http.Header{}
	if this.Protocols != nil {
		if protocols, ok := this.Protocols.([]string); ok {
			headers.Set("Sec-WebSocket-Protocol", strings.Join(protocols, ", "))
		}
	}

	// read from options headers if present
	if this.Options != nil {
		if headersOption, ok := this.Options["headers"]; ok {
			if headersMap, ok := headersOption.(map[string]any); ok {
				for key, value := range headersMap {
					if strValue, ok := value.(string); ok {
						headers.Set(key, strValue)
					}
				}
			}
		}
	}

	// Connect to WebSocket
	conn, _, err := dialer.Dial(this.Url, headers)
	if err != nil {
		return err
	}
	// the conn owner holds the handle from here on: writes and the close go through it
	this.AdoptConnection(conn)

	// handle connection pong here:
	conn.SetPongHandler(func(string) error {
		this.OnPong()
		return nil
	})

	// Start event handling goroutines
	go this.handleOpen()
	go this.handleMessages(conn)

	return nil
}

// Handle WebSocket open event
func (this *WSClient) handleOpen() {
	this.OnOpen()
}

const (
	wsInboundBufferSize = 1024
	wsMaxDrainBatch     = 1024
)

type wsInboundFrame struct {
	messageType int
	data        []byte
}

func (this *WSClient) dispatchInboundFrame(frame wsInboundFrame) {
	switch frame.messageType {
	case websocket.TextMessage:
		this.onMessageBytes(frame.data, false, true)
	case websocket.BinaryMessage:
		this.onMessageBytes(frame.data, true, true)
	}
}

func (this *WSClient) dispatchInboundBatch(frame wsInboundFrame, inbound <-chan wsInboundFrame) {
	if !this.beginDispatchBatch() {
		this.dispatchInboundBatchFrames(frame, inbound)
		return
	}
	defer this.finishDispatchBatch()
	this.dispatchInboundBatchFrames(frame, inbound)
}

func (this *WSClient) dispatchInboundBatchFrames(frame wsInboundFrame, inbound <-chan wsInboundFrame) {
	this.dispatchInboundFrame(frame)
	// Drain ready frames without blocking, capped so continuous traffic cannot starve waiters.
	for drained := 1; drained < wsMaxDrainBatch; drained++ {
		select {
		case queued, ok := <-inbound:
			if !ok {
				return
			}
			this.dispatchInboundFrame(queued)
		default:
			return
		}
	}
}

// A single reader buffers frames while this loop dispatches them in wire order.
func (this *WSClient) handleMessages(conn *websocket.Conn) {
	defer func() {
		this.OnClose(nil)
		this.ReleaseConnection(conn)
	}()

	inbound := make(chan wsInboundFrame, wsInboundBufferSize)
	done := make(chan struct{})
	defer close(done)
	errCh := make(chan error, 1)
	go func() {
		defer close(inbound)
		defer close(errCh)
		for {
			messageType, data, err := conn.ReadMessage()
			if err != nil {
				errCh <- err
				return
			}
			select {
			case inbound <- wsInboundFrame{messageType: messageType, data: data}:
			case <-done:
				return
			}
		}
	}()

	for frame := range inbound {
		this.dispatchInboundBatch(frame, inbound)
	}
	if err, ok := <-errCh; ok && err != nil {
		this.OnError(NetworkError(err))
	}
}

// ConnectWithBackoff performs the once-only dial decision on the client's dial owner;
// estimate runs only when this call starts the socket, so counting real dials needs no lock.
func (this *WSClient) ConnectWithBackoff(estimate func() int) (*Future, error) {
	var dialErr error
	delay := 0
	this.Client.dialTable().run(func() {
		if this.StartedConnecting {
			return
		}
		this.StartedConnecting = true
		if estimate != nil {
			delay = estimate()
		}
		if delay <= 0 {
			dialErr = this.CreateConnection()
		}
	})
	if delay > 0 {
		go func() {
			time.Sleep(time.Duration(delay) * time.Millisecond)
			this.Client.dialTable().run(func() { _ = this.CreateConnection() })
		}()
	}
	if dialErr != nil {
		return nil, dialErr
	}
	return this.Connected.(*Future), nil
}

func (this *WSClient) SetPingInterval() {
	if this.KeepAlive > 0 {
		ticker := time.NewTicker(time.Duration(this.KeepAlive) * time.Millisecond)
		this.PingInterval = ticker
		go func() {
			defer ticker.Stop() // Ensure ticker is stopped when goroutine exits
			for {
				select {
				case <-ticker.C:
					this.OnPingInterval()
				case <-this.Disconnected.(*Future).Await(): // Exit when client is disconnected
					return
				}
			}
		}()
	}
}

func (this *WSClient) OnPingInterval() {
	if this.KeepAlive > 0 {
		if this.IsConnected {
			now := time.Now().UnixNano() / int64(time.Millisecond)
			lastPong := this.GetLastPong()
			var lastPongVal int64
			if lastPong == nil {
				lastPongVal = now
				this.SetLastPong(now)
			} else {
				lastPongVal = *lastPong
			}
			maxPingPongMisses := float64(2.0)
			if this.MaxPingPongMisses != nil {
				if misses, ok := this.MaxPingPongMisses.(float64); ok {
					maxPingPongMisses = misses
				}
			}
			if (lastPongVal + this.KeepAlive*int64(maxPingPongMisses)) < now {
				err := RequestTimeout("Connection to " + this.Url + " timed out due to a ping-pong keepalive missing on time")
				this.OnError(err)
			} else {
				var message any
				if this.Ping != nil {
					if pingFunc, ok := this.Ping.(func(*WSClient) any); ok {
						message = pingFunc(this)
					}
					if pingFunc, ok := this.Ping.(func(any) any); ok { // todo: type Ping() function properly inside derived files
						message = pingFunc(this)
					}
					if pingFunc, ok := this.Ping.(func(ClientInterface) any); ok {
						message = pingFunc(this)
					}
				}
				if message != nil {
					go func() {
						if err := (<-this.SendAsync(message)).Err; err != nil {
							this.OnError(err)
						}
					}()
				} else {
					// the conn owner serializes this control frame with the message
					// writes; no handle means the connection is already gone
					if this.HasConnection() {
						if this.Verbose {
							this.Log(time.Now(), "sending connection ping")
						}
						_, err := this.writePing()
						if err != nil {
							// a swallowed ping failure only surfaced two keepAlive
							// periods later as a misattributed pong-miss timeout,
							// route the transport death promptly instead, see
							// https://github.com/ccxt/ccxt/issues/22075 for the
							// python cousin of this pattern
							this.OnError(NetworkError(err))
						}
					}
				}
			}
		}
	}
}

func (this *WSClient) OnOpen() {
	if this.Verbose {
		this.Log(time.Now(), "onOpen")
	}
	this.ConnectionEstablished = Milliseconds()
	this.IsConnected = true
	// Signal connected channel
	this.Connected.(*Future).Resolve(true)
	this.ClearConnectionTimeout()
	this.SetPingInterval()
	if this.OnConnectedCallback != nil {
		this.OnConnectedCallback(this, nil)
	}
}

func (this *WSClient) Close() *Future {
	if this.HasConnection() {
		if this.Disconnected == nil {
			this.Disconnected = NewFuture()
		}
		// the conn owner closes the handle and drops it, so the next HasConnection
		// reads false without a reader having to observe a nil
		this.closeConnection()
	}
	return this.Disconnected.(*Future)
}

func (this *WSClient) Resolve(data any, subHash any) any {
	return this.Client.Resolve(data, subHash)
}

func (this *WSClient) Future(messageHash string) <-chan AsyncResult[any] {
	return this.Client.Future(messageHash)
}

func (this *WSClient) Reject(err any, messageHash ...any) {
	this.Client.Reject(err, messageHash...)
}

func (this *WSClient) SendAsync(message any) <-chan AsyncResult[bool] {
	return this.Client.SendAsync(message)
}

func (this *WSClient) Reset(err any) {
	this.Client.Reset(err)
}

func (this *WSClient) OnPong() {
	this.Client.OnPong()
}

func (this *WSClient) GetError() error {
	return this.Client.GetError()
}

func (this *WSClient) SetError(err error) {
	this.Client.SetError(err)
}

func (this *WSClient) GetUrl() string {
	return this.Client.GetUrl()
}

func (this *WSClient) GetLastPong() *int64 {
	return this.Client.GetLastPong()
}
func (this *WSClient) SetLastPong(lastPong any) {
	this.Client.SetLastPong(lastPong)
}
func (this *WSClient) GetKeepAlive() int64 {
	return this.Client.GetKeepAlive()
}
func (this *WSClient) SetKeepAlive(keepAlive *int64) {
	this.Client.SetKeepAlive(keepAlive)
}
func (this *WSClient) GetFutures() map[string]*Future {
	return this.Client.GetFutures()
}

// AsClient normalizes the two client implementations to the embedded *Client —
// generated code passes whichever the transport produced (*Client offline mocks,
// *WSClient live/ws) into base helpers typed against *Client, and a hard type
// assertion on the wrong one panics at runtime
func AsClient(client any) *Client {
	if typed, ok := client.(*Client); ok {
		return typed
	}
	if typed, ok := client.(*WSClient); ok {
		return typed.Client
	}
	panic("AsClient: unsupported client implementation")
}
