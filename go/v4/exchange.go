package ccxt

import (
	"crypto/rand"
	"crypto/tls"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	j "encoding/json"
	"errors"
	"fmt"
	"math"
	"math/big"
	random2 "math/rand"
	"net"
	"net/http"
	"net/url"
	"reflect"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	starkfelt "github.com/NethermindEth/juno/core/felt"
	"golang.org/x/net/proxy"
)

type BaseExchange struct {
	wsBackoffState wsBackoffBook // per-url reconnect attempts + lastAttempt, see CalculateWsBackoffDelay
	// markets loading is one owner goroutine: callers hand a request over the channel
	// and receive the loaded book back on their own reply channel
	marketsLoadRequests chan marketsLoadRequest
	// the aux tables (base/quote currencies, transactions, the method cache) are
	// owned by one goroutine: callers hand a request over the channel and get a copy back
	auxTablesRequests chan auxTablesRequest
	Itf               any
	DerivedExchange   IDerivedExchange
	cacheLoaded       bool
	Version           string
	Id                string
	Name              string
	Options           *sync.Map // thread-safe: exchange_sync_map.go
	// the market and currency tables are thread-safe dictionaries (exchange_safe_map.go,
	// exchange_markets_book.go). Their values are map[string]any rows / []any lists, as the TS
	// types declare them (markets: Dictionary<any>, markets_by_id: Dictionary<any>).
	Markets              *sync.Map
	Markets_by_id        *sync.Map
	Currencies           *sync.Map
	Currencies_by_id     *sync.Map
	Has                  map[string]any
	Api                  map[string]any
	TransformedApi       map[string]any
	requestIds           map[string]int64
	lastNonce            int64
	lastNonceSet         bool
	requestBook          requestBookMu
	optionsBook          optionsBookMu
	RequiredCredentials  map[string]any
	HttpExceptions       map[string]any
	Timeframes           map[string]any
	Features             map[string]any
	Exceptions           map[string]any
	Precision            map[string]any
	Urls                 map[string]any // config-time writes only (SetSandboxMode, EnableDemoTrading)
	UserAgents           map[string]any
	Timeout              int64
	MAX_VALUE            float64
	RateLimit            float64
	RollingWindowSize    float64 // set to 0.0 to use leaky bucket rate limiter
	RateLimiterAlgorithm string
	TokenBucket          map[string]any
	Throttler            *Throttler
	NewUpdates           bool
	Alias                bool
	Verbose              bool
	UserAgent            string
	EnableRateLimit      bool
	ValidateServerSsl    bool // false disables tls certificate and hostname verification for REST and WS
	Url                  string
	Hostname             string
	ReloadingMarkets     bool
	MarketsLoading       bool
	Outcomes             any
	Outcomes_by_id       any
	Events               any
	Events_by_slug       any
	ReloadingEvents      bool
	EventsLoading        any
	Symbols              SafeBox[[]string]
	Codes                SafeBox[[]string]
	Ids                  SafeBox[[]string]
	CommonCurrencies     map[string]any
	PrecisionMode        int
	Limits               map[string]interface{}
	Fees                 map[string]interface{}
	Status               map[string]interface{}
	ReduceFees           bool

	AccountsById map[string]any
	Accounts     []any

	// timestamps
	LastRestRequestTimestamp int64
	// the last request/response fields below are plain fields (exchange_request_book.go)
	LastRequestHeaders    any
	Last_request_headers  any
	Last_response_headers any
	LastResponseHeaders   any
	Last_http_response    *string
	LastRequestBody       any
	Last_request_body     any
	Last_request_url      any
	LastRequestUrl        string
	Headers               map[string]any
	ReturnResponseHeaders bool

	// type check this
	Number any
	// keys: plain strings, so `this.ApiKey + ":" + this.Secret` is a native Go concat and an
	// absent key is "" rather than a nil box.
	Secret        string
	ApiKey        string
	Password      string
	Uid           string
	AccountId     string
	Token         string
	Login         string
	PrivateKey    string
	WalletAddress string
	Twofa         string

	httpClient   *http.Client
	lastProxyURL string
	// ValidateServerSsl value the current httpClient transport was built for
	transportValidatesServerSsl bool

	HttpProxy            interface{}
	Http_proxy           interface{}
	HttpProxyCallback    interface{}
	Http_proxy_callback  interface{}
	HttpsProxy           interface{}
	Https_proxy          interface{}
	HttpsProxyCallback   interface{}
	Https_proxy_callback interface{}
	Proxy                interface{}
	ProxyUrl             interface{}
	ProxyUrlCallback     interface{}
	Proxy_url            interface{}
	Proxy_url_callback   interface{}
	SocksProxy           interface{}
	Socks_proxy          interface{}
	SocksProxyCallback   interface{}
	Socks_proxy_callback interface{}

	WsProxy        interface{}
	Ws_proxy       interface{}
	WssProxy       interface{}
	Wss_proxy      interface{}
	WsSocksProxy   interface{}
	Ws_socks_proxy interface{}

	HttpProxyAgentModule         any // or any if you don't have a type yet
	HttpsProxyAgentModule        any
	SocksProxyAgentModule        any
	SocksProxyAgentModuleChecked bool
	ProxyDictionaries            map[string]any
	ProxiesModulesLoading        chan struct{} // or something to represent a Promise/future

	SubstituteCommonCurrencyCodes bool

	// WS - thread-safe string-keyed caches (exchange_safe_map.go), one per exchange instance: the
	// frame handlers of every connection write them while the caller's goroutines read them.
	// Ohlcvs holds one book per symbol, and a book is the plain map of its timeframes.
	Ohlcvs         SyncMap[map[string]any]
	Trades         SyncMap[WsArrayCache]
	Tickers        SyncMap[Ticker]
	Orders         WsArrayCache // cache object, not a map
	MyTrades       WsArrayCache // cache object, not a map
	Orderbooks     SyncMap[OrderBookInterface]
	Liquidations   WsArrayCache // *ArrayCache, nil until first use
	FundingRates   *sync.Map
	Bidsasks       SyncMap[Ticker]
	TriggerOrders  WsArrayCache // *ArrayCache
	MyLiquidations WsArrayCache // *ArrayCache, nil until first use

	PaddingMode int

	Countries map[string]interface{}
	Certified bool
	Pro       bool

	MinFundingAddressLength int
	NetworkAliases          map[string]any
	MaxEntriesPerRequest    int

	// tests only
	FetchResponse      any
	FetchResponseByUrl any

	IsSandboxModeEnabled  bool
	FetchHistoryCacheSize int
	FetchHistoryCache     *ConcurrentListForRequests

	// ws
	WsClients map[string]*WSClient // one websocket client per URL
	// the venue frame handler, resolved on the first frame
	wsHandler SafeBox[func(client any, message any)]
	// ownersStarted guards startOwners (markets load and aux tables only); it is set in the
	// constructing goroutine, before the exchange is handed to any other
	ownersStarted bool
	// thread-safe; entries stay boxed because TS `balance` is a Dict of Dicts
	Balance         *sync.Map
	Positions       WsArrayCache          // one cache object, nil until a handler creates it
	PositionsByType SyncMap[WsArrayCache] // one cache per account type / subaccount
	// the ws client registry, a plain map keyed by url
	Clients     map[string]*WSClient
	wsClientsMu sync.Mutex
	newUpdates  bool
	streaming   map[string]any

	// urls views: `urls` holds a Dict per section in the TS base (`urls: { api: Dict }`) and is
	// written only at config time, so these name the dictionaries it holds (RefreshUrlsViews
	// re-derives them after every write) and a read is the dictionary's own map index.
	UrlsApi         map[string]any            // urls["api"], exactly as stored
	UrlsApiSections map[string]map[string]any // urls["api"] entries that are dictionaries
	// the string leaves of UrlsApi / UrlsApiSections, as *string (an absent or non-string entry reads nil)
	UrlsApiStrings        map[string]*string
	UrlsApiSectionStrings map[string]map[string]*string

	// exceptions views derived once at options init from this.Exceptions
	ExceptionsFlat      map[string]func(...any) error
	ExceptionsExact     map[string]func(...any) error
	ExceptionsBroad     map[string]func(...any) error
	ExceptionsWs        map[string]any
	ExceptionsWsExact   map[string]func(...any) error
	ExceptionsWsBroad   map[string]func(...any) error
	ExceptionsBySection map[string]map[string]map[string]func(...any) error

	// typed currency row views re-derived after every Currencies / Currencies_by_id write
	CurrenciesMap     SafeBox[map[string]map[string]any]
	CurrenciesByIdMap SafeBox[map[string]map[string]any]
}

// Exchange is the thin, public REST exchange type. All shared infrastructure lives in the
// embedded BaseExchange. Prediction-market exchanges (PredictionExchange) embed BaseExchange
// as an independent sibling instead of embedding Exchange, so the two hierarchies stay
// decoupled while sharing the same base via method promotion.
type Exchange struct {
	BaseExchange
}

const (
	DECIMAL_PLACES     int = 2
	SIGNIFICANT_DIGITS int = 3
	TICK_SIZE          int = 4
)

const TRUNCATE = 0

const (
	NO_PADDING        = 5
	PAD_WITH_ZERO int = 6
)

// var ROUND int = 0

func (this *BaseExchange) InitParent(userConfig map[string]any, exchangeConfig map[string]any, itf any) {
	// this = &Exchange{}
	this.startOwners()
	this.FetchHistoryCache = NewConcurrentListForRequests()
	describeValues := this.Describe()
	if userConfig == nil {
		userConfig = map[string]any{}
	}

	extendedProperties := this.DeepExtend(describeValues, exchangeConfig)
	extendedProperties = this.DeepExtend(extendedProperties, userConfig)
	this.Itf = itf
	// this.id = SafeString(extendedProperties, "id", "").(string)
	// this.Id = this.id333
	// this.itf = itf

	// warmup itf cache

	limit := 10000
	// Initialize WebSocket data structures: plain maps, mutated by the exchange's own ws loop
	this.Trades.Replace(map[string]WsArrayCache{})
	this.PositionsByType.Replace(map[string]WsArrayCache{})
	this.Tickers.Replace(map[string]Ticker{})
	this.Orderbooks.Replace(map[string]OrderBookInterface{})
	this.Ohlcvs.Replace(map[string]map[string]any{})
	this.Orders = NewArrayCache(limit)
	this.TriggerOrders = NewArrayCache(limit)
	this.MyTrades = NewArrayCache(limit)
	this.PublishTransactions(map[string]any{})
	// the liquidation caches start empty: every reader creates the ArrayCache on nil
	this.Liquidations = nil
	this.MyLiquidations = nil
	this.Clients = make(map[string]*WSClient)
	SafeMapReplace(this.Balance, map[string]any{})

	// beforeNs := time.Now().UnixNano()
	// this.WarmUpCache(this.Itf)
	// afterNs := time.Now().UnixNano()
	// fmt.Println("Warmup cache took: ", afterNs-beforeNs)

	SafeMapReplace(this.Currencies, map[string]any{})
	SafeMapReplace(this.FundingRates, map[string]any{})
	this.Bidsasks.Replace(map[string]Ticker{})
	this.ProxyDictionaries = make(map[string]any)
	this.AccountsById = make(map[string]any)
	this.Accounts = make([]any, 0)

	this.initializeProperties(extendedProperties)
	this.RefreshUrlsViews()
	this.RefreshCurrenciesViews()
	this.AfterConstruct(userConfig)

	this.streaming = this.SafeDict(extendedProperties, "streaming", map[string]any{}).(map[string]any)
	this.transformApiNew(this.Api)
	transport := newDualStackTransport()
	transport.TLSClientConfig = this.tlsClientConfig()
	this.transportValidatesServerSsl = this.ValidateServerSsl

	this.httpClient = &http.Client{
		Timeout:   30 * time.Second,
		Transport: transport,
	}
}

// tlsClientConfig returns the tls config every REST transport and WS dialer
// uses, nil keeps the Go defaults (full certificate and hostname verification)
func (this *BaseExchange) tlsClientConfig() *tls.Config {
	if this.ValidateServerSsl {
		return nil
	}
	return &tls.Config{InsecureSkipVerify: true} //nolint:gosec // opt-in via ValidateServerSsl = false
}

// SetValidateServerSsl enables or disables tls certificate and hostname verification
// for REST and WS; a flip after construction rebuilds the transport on the next request
func (this *BaseExchange) SetValidateServerSsl(validate bool) {
	this.ValidateServerSsl = validate
}

// startOwners creates the owner goroutine behind each request channel. It runs from Init or
// InitParent, before the exchange is handed to any other goroutine. A venue's Describe() can
// read the tables first, so an accessor that finds its channel nil starts the owners too: both
// run in the constructing goroutine, so no second owner can race the first.
func (this *BaseExchange) startOwners() {
	this.initSafeMaps()
	if this.ownersStarted {
		return
	}
	this.ownersStarted = true

	this.marketsLoadRequests = make(chan marketsLoadRequest)
	go this.ownMarketsLoad(this.marketsLoadRequests)

	this.auxTablesRequests = make(chan auxTablesRequest)
	go this.ownAuxTables(this.auxTablesRequests)
}

func (this *BaseExchange) Init(userConfig map[string]any) {
	if this.FetchHistoryCache == nil {
		this.FetchHistoryCache = NewConcurrentListForRequests()
	}
	this.startOwners()

	// to do
}

// Dual-stack (IPv4 + IPv6) networking helpers for the hand-written Go base.
// Every HTTP transport and WebSocket dialer constructed by the base exchange
// must dial with network "tcp" so that Go's Happy Eyeballs (RFC 8305)
// implementation can race IPv4 and IPv6 and pick whichever works. Hard-coding
// a single-stack network like tcp4 (or leaving dialing to components that do)
// breaks IPv6-only hosts, so these helpers centralize the dialer/transport
// construction in one place (same file as the exchange HTTP client setup).

// newDualStackDialer returns a *net.Dialer whose Dial/DialContext methods are
// intended to be called with network "tcp" (the http.Transport and
// websocket.Dialer defaults), which dials dual-stack via Happy Eyeballs.
// The deprecated net.Dialer.DualStack field is intentionally not set: since
// Go 1.20 dual-stack is always enabled when dialing "tcp".
//
// FallbackDelay controls Fast Fallback (Happy Eyeballs): a zero value means
// the 300ms default, and a negative value disables Fast Fallback entirely.
// 1ns is the smallest positive time.Duration, so it starts racing the other
// address family as soon as possible. Never set this to a negative value.
func newDualStackDialer() *net.Dialer {
	return &net.Dialer{
		Timeout:       30 * time.Second,
		KeepAlive:     30 * time.Second,
		FallbackDelay: 1 * time.Nanosecond,
	}
}

// newDualStackTransport returns an *http.Transport with an explicit
// dual-stack DialContext. Never dial with a single-stack network such as
// tcp4 — always use "tcp".
func newDualStackTransport() *http.Transport {
	return &http.Transport{
		Proxy: http.ProxyFromEnvironment,
		// network "tcp" → dual-stack Happy Eyeballs
		DialContext:           newDualStackDialer().DialContext,
		ForceAttemptHTTP2:     false, // keep HTTP/1.1 semantics of the previous bare Transport
		MaxIdleConns:          100,
		IdleConnTimeout:       90 * time.Second,
		TLSHandshakeTimeout:   10 * time.Second,
		ExpectContinueTimeout: 1 * time.Second,
	}
}

func NewExchange() ICoreExchange {
	exchange := &Exchange{}
	exchange.Init(map[string]any{})
	return exchange
}

// WarmUpCache publishes the reflection method table for this exchange object; the aux
// owner builds it once and every later caller gets the same table.
func (this *BaseExchange) WarmUpCache() {
	this.methodsFor(this.Itf)
}

func (this *BaseExchange) InitThrottler() {
	this.Throttler = NewThrottler(this.TokenBucket)
}

// marketsLoadRequest is one loadMarkets call handed to the load owner; the reply
// channel is buffered, so the owner never blocks on a caller that stopped listening.
type marketsLoadRequest struct {
	params []any
	reload bool
	reply  chan AsyncResult[map[string]any]
}

/*
*
  - @method
  - @name Exchange#loadMarkets
  - @description Loads and prepares the markets for trading.
  - @param {boolean} param.reload - If true, the markets will be reloaded from the exchange.
  - @param {object} params - Additional exchange-specific parameters for the request.
  - @throws An error if the markets cannot be loaded or prepared.
*/
func (this *BaseExchange) LoadMarketsAsync(reload bool, params map[string]any) <-chan AsyncResult[map[string]any] {
	reply := make(chan AsyncResult[map[string]any], 1)
	this.marketsLoadChannel() <- marketsLoadRequest{params: []any{reload, params}, reload: reload, reply: reply}
	result := <-reply
	out := make(chan AsyncResult[map[string]any], 1)
	out <- result
	close(out)
	return out
}

// marketsLoadChannel returns the load owner's request channel, created by startOwners at
// construction, so a request send can never race the start.
func (this *BaseExchange) marketsLoadChannel() chan marketsLoadRequest {
	if this.marketsLoadRequests == nil {
		this.startOwners()
	}
	return this.marketsLoadRequests
}

// ownMarketsLoad is the only goroutine that runs a load: requests queue on the
// channel, so concurrent callers serialize here instead of inside a mutex.
func (this *BaseExchange) ownMarketsLoad(requests <-chan marketsLoadRequest) {
	loaded := false
	for request := range requests {
		if loaded && !request.reload {
			request.reply <- AsyncResult[map[string]any]{Value: SafeMapView(this.Markets)}
			continue
		}
		result := this.loadMarketsOwned(request.params)
		// a failed load still counts as loaded, matching the pre-owner behaviour
		loaded = true
		request.reply <- result
	}
}

func (this *BaseExchange) loadMarketsOwned(params []any) (result AsyncResult[map[string]any]) {
	defer func() {
		if recovered := recover(); recovered != nil {
			result = AsyncResult[map[string]any]{Err: RecoveredError(recovered)}
		}
	}()
	loaded := <-this.LoadMarketsHelperAsync(params...)
	result = AsyncResult[map[string]any]{Err: loaded.Err}
	if loaded.Err == nil && loaded.Value != nil {
		result.Value = loaded.Value
	}
	return
}

func (this *BaseExchange) LoadMarketsHelperAsync(params ...any) <-chan AsyncResult[map[string]any] {
	ch := make(chan AsyncResult[map[string]any])

	go func() {
		defer close(ch)
		defer func() {
			if r := recover(); r != nil {
				ch <- AsyncResult[map[string]any]{Err: RecoveredError(r)}
			}
		}()
		reload := GetArg(params, 0, false).(bool)
		params := GetArg(params, 1, map[string]any{})
		if !reload {
			if !SafeMapIsNil(this.Markets) {
				if SafeMapIsNil(this.Markets_by_id) {
					this.SetMarkets(SafeMapView(this.Markets), nil) // returns SafeMapView(this.Markets)
					ch <- AsyncResult[map[string]any]{Value: SafeMapView(this.Markets)}
					return
				}
				ch <- AsyncResult[map[string]any]{Value: SafeMapView(this.Markets)}
				return
			}
		}

		var currencies any = nil
		hasFetchCurrencies := this.Has["fetchCurrencies"]
		if has, isBool := hasFetchCurrencies.(bool); isBool && has {
			// a nil currencies map stays untyped nil: SetMarkets reads it as "not fetched"
			if fetchedCurrencies := (<-this.DerivedExchange.FetchCurrenciesAsync(params)).Value; fetchedCurrencies != nil {
				currencies = fetchedCurrencies
			}
			this.SetOption("cachedCurrencies", currencies)
		}

		fetched := <-this.DerivedExchange.FetchMarketsAsync(params)
		if fetched.Err != nil {
			panic(fetched.Err)
		}
		markets := MarketInterfacesToList(fetched.Value)

		this.DeleteOption("cachedCurrencies")

		this.SetMarkets(markets, currencies) // returns SafeMapView(this.Markets) (panics when unset)
		// prediction exchanges build an outcome lookup from the loaded markets via the
		// PredictionExchange.SetMarkets override. Go has no virtual dispatch, so the base
		// SetMarkets above bypasses it — invoke setOutcomesFromMarkets on the concrete
		// instance when it implements it (non-prediction exchanges do not, so they are
		// unaffected). Mirrors the TS override that runs inside setMarkets.
		if pred, ok := this.Itf.(interface{ SetOutcomesFromMarkets() }); ok {
			pred.SetOutcomesFromMarkets()
		}

		ch <- AsyncResult[map[string]any]{Value: SafeMapView(this.Markets)}
	}()
	return ch
}

func (this *BaseExchange) Throttle(cost any) <-chan bool {
	// to do
	ch := make(chan bool)
	go func() {
		defer close(ch)
		task := <-this.Throttler.Throttle(cost)
		ch <- task
	}()
	return ch
}

// base fetchMarkets (ts/src/base/Exchange.ts): the loaded markets as a list, [] before loadMarkets
func (this *BaseExchange) FetchMarketsAsync(optionalArgs ...any) <-chan AsyncResult[[]MarketInterface] {
	ch := make(chan AsyncResult[[]MarketInterface], 1)
	go func() {
		defer close(ch)
		defer ReturnPanicError(ch)
		if SafeMapIsNil(this.Markets) {
			ch <- AsyncResult[[]MarketInterface]{Value: []MarketInterface{}}
			return
		}
		ch <- AsyncResult[[]MarketInterface]{Value: MarketInterfacesFromList(this.ToArray(SafeMapView(this.Markets)))}
	}()
	return ch
}

func (this *BaseExchange) FetchCurrenciesAsync(optionalArgs ...any) <-chan AsyncResult[map[string]any] {
	ch := make(chan AsyncResult[map[string]any], 1)
	go func() {
		defer close(ch)
		// as before the retype: no value is sent, the receiver reads the zero (nil) result
	}()
	return ch
}

func (this *BaseExchange) Sleep(milliseconds any) <-chan bool {
	var duration time.Duration

	// Type assertion to handle various types for milliseconds
	ch := make(chan bool)
	go func() {
		// derefScalar: generated callers may pass typed pointers (SafeInteger's *int64)
		switch v := derefScalar(milliseconds).(type) {
		case int:
			duration = time.Duration(v) * time.Millisecond
		case int64:
			duration = time.Duration(v) * time.Millisecond
		case float64:
			duration = time.Duration(v * float64(time.Millisecond))
		case time.Duration:
			// If already a time.Duration, use it directly
			duration = v
		default:
			// never leave the channel unserved: a silent return deadlocks the caller
			close(ch)
			return
		}

		// Sleep for the specified duration
		time.Sleep(duration)
		ch <- true
	}()
	return ch
}

func (this *BaseExchange) Log(args ...any) {
	// convert to str and print
	fmt.Println(args...)
}

func (this *BaseExchange) ConvertToBigInt(data any) *string {
	bigValue := parseStarknetBigInt(data)
	if bigValue == nil {
		return nil
	}
	s := bigValue.String()
	return &s
}

// CreateSafeDictionary returns a plain dictionary: helpers read map[string]any
// natively, so the safe dictionary is not a concurrent-map producer any more.
func (this *BaseExchange) CreateSafeDictionary(isWs ...bool) map[string]any {
	return map[string]any{}
}

// error related functions

type ErrorType string

type Error struct {
	Type    ErrorType
	Message string
	Stack   string
}

func (e *Error) Error() string {
	// the goroutine dump stays in e.Stack — appending it here buries the actual message
	// under ~40 lines of runtime frames on every error a user prints
	return fmt.Sprintf("[ccxtError]::[%s]::[%s]", e.Type, e.Message)
}

func NewError(errType string, message ...any) *Error {
	msg := ""
	if len(message) > 0 {
		msg = fmt.Sprint(GetArg(message, 0, nil))
		// ReturnPanicError appends "\nStack trace:\n<goroutine dump>" to the recovered
		// message (and the old Error() format appended "]\nStack:") — strip any such tail
		// out of Message; RecoveredError sets the Stack field itself
		msgParts := strings.Split(msg, "]\nStack:")
		msg = msgParts[0]
		msgParts = strings.Split(msg, "]\nStack trace:")
		msg = msgParts[0]
		msgParts = strings.Split(msg, "\nStack trace:")
		msg = msgParts[0]
	}
	return &Error{Type: ErrorType(errType), Message: msg}
}

func Exception(v ...any) error {
	return NewError("Exception", v...)
}

func IsError(res any) bool {
	resStr, ok := res.(string)
	if ok {
		return strings.HasPrefix(resStr, "panic:")
	}
	return false
}

func CreateReturnError(res any) error {
	resStr := res.(string)
	resStr = strings.ReplaceAll(resStr, "panic:", "")
	if strings.Contains(resStr, "ccxtError") {
		// resStr = strings.ReplaceAll(resStr, "ccxtError", "")
		splitted := strings.Split(resStr, "::")
		s1 := splitted[1]
		s2 := splitted[2]
		exceptionName := s1[1 : len(s1)-1]
		message := s2[1 : len(s2)-1]
		return CreateError(exceptionName, message, res)

	}
	return Exception(resStr)
}

// emd of error related functions

func ToSafeFloat(v any) (float64, error) {
	switch v := derefScalar(v).(type) {
	case float64:
		return v, nil
	case float32:
		return float64(v), nil
	case int:
		return float64(v), nil
	case int64:
		return float64(v), nil
	case string:
		return strconv.ParseFloat(v, 64)
	default:
		return 0, errors.New("cannot convert to float")
	}
}

// json converts an object to a JSON string; a value JSON cannot encode panics
func (this *BaseExchange) Json(object any) string {
	jsonBytes, err := j.Marshal(object)
	if err != nil {
		panic(ExchangeError(this.Id + " json() cannot encode the value: " + err.Error()))
	}
	return string(jsonBytes)
}

// ParseNumber answers the number a string/number box carries: nil when v is absent or empty
// or not numeric, else a pointer to it. The optional default is converted the same way.
func (this *BaseExchange) ParseNumber(v any, a ...any) *float64 {
	v = derefScalar(v)
	if (v == nil) || (v == "") {
		// return default value if exists
		if len(a) > 0 {
			return toFloat64Ptr(safeOptionalDefault(a))
		}
		return nil
	}
	f, err := ToSafeFloat(v)
	if err == nil {
		return &f
	}
	return nil
}

func (this *BaseExchange) ValueIsDefined(v any) bool {
	v = derefScalar(v) // a typed pointer is judged by the value it carries; typed nil is undefined
	if v == nil {
		return false
	}
	if str, ok := v.(string); ok {
		return str != ""
	}
	val := reflect.ValueOf(v)
	switch val.Kind() {
	case reflect.Ptr, reflect.Map, reflect.Slice, reflect.Chan, reflect.Func, reflect.Interface:
		return !val.IsNil()
	}
	return true
}

func (this *BaseExchange) ConvertToSafeDictionary(data map[string]any) map[string]any {
	return data
}

// ReadDhParam reads a PEM-encoded DH parameters file (DER SEQUENCE { INTEGER prime, INTEGER generator }) and returns the prime as a hex string
func (this *BaseExchange) ReadDhParam(path any) string {
	pem := this.ReadFile(path)
	cleaned := regexp.MustCompile(`-----[^-]+-----|\s`).ReplaceAllString(pem, "")
	der, err := base64.StdEncoding.DecodeString(cleaned)
	if err != nil {
		panic(ExchangeError(this.Id + " readDhParam() invalid base64 in the DH_param file: " + err.Error()))
	}
	r := dhDerReader{der: der, id: this.Id}
	if r.readByte() != 0x30 {
		panic(ExchangeError(this.Id + " readDhParam() expected SEQUENCE while reading DH_param file"))
	}
	r.readLen()
	prime := r.readInt()
	r.readInt() // generator
	return prime
}

type dhDerReader struct {
	der []byte
	pos int
	id  string
}

func (r *dhDerReader) readByte() int {
	if r.pos >= len(r.der) {
		panic(ExchangeError(r.id + " readDhParam() unexpected end of the DH_param file"))
	}
	b := int(r.der[r.pos])
	r.pos++
	return b
}

func (r *dhDerReader) readLen() int {
	length := r.readByte()
	if length&0x80 != 0 {
		n := length & 0x7f
		length = 0
		for i := 0; i < n; i++ {
			length = (length << 8) | r.readByte()
		}
	}
	return length
}

func (r *dhDerReader) readInt() string {
	if r.readByte() != 0x02 {
		panic(ExchangeError(r.id + " readDhParam() expected INTEGER while reading DH_param file"))
	}
	length := r.readLen()
	if r.pos+length > len(r.der) {
		panic(ExchangeError(r.id + " readDhParam() unexpected end of the DH_param file"))
	}
	hexValue := hex.EncodeToString(r.der[r.pos : r.pos+length])
	r.pos += length
	return strings.TrimPrefix(hexValue, "00") // strip sign byte
}

// ModPow returns (base ^ exponent) mod modulus; arguments may be *big.Int, integers, decimal or 0x-prefixed hex strings, result is a decimal string (same form as ConvertToBigInt)
func (this *BaseExchange) ModPow(base any, exponent any, modulus any) any {
	b := parseStarknetBigInt(base)
	e := parseStarknetBigInt(exponent)
	m := parseStarknetBigInt(modulus)
	if b == nil || e == nil || m == nil || m.Sign() == 0 {
		panic(ExchangeError(this.Id + " modPow() invalid arguments"))
	}
	return new(big.Int).Exp(b, e, m).String()
}

// BigToBytes returns big-endian two's complement bytes, same as java's BigInteger.toByteArray () expected by IBKR
func (this *BaseExchange) BigToBytes(value any) []byte {
	v := parseStarknetBigInt(value)
	if v == nil {
		panic(ExchangeError(this.Id + " bigToBytes() invalid value"))
	}
	hexValue := v.Text(16)
	if len(hexValue)%2 == 1 {
		hexValue = "0" + hexValue
	}
	if first, _ := strconv.ParseInt(hexValue[0:1], 16, 64); first >= 8 {
		hexValue = "00" + hexValue // prepend the sign byte
	}
	return this.Base16ToBinary(hexValue)
}

// a present option value of another type is a user error: panic instead of coercing
func (this *BaseExchange) CheckOptionString(methodName any, optionName string, value any) *string {
	if value = derefScalar(value); value == nil {
		return nil
	}
	if s, ok := value.(string); ok {
		return &s
	}
	panic(BadRequest(this.Id + " " + optionMethodLabel(methodName) + " option " + optionName + " must be a string"))
}

func (this *BaseExchange) CheckOptionBool(methodName any, optionName string, value any) *bool {
	if value = derefScalar(value); value == nil {
		return nil
	}
	t, f := true, false
	switch v := value.(type) {
	case bool:
		return &v
	case string:
		if v == "true" {
			return &t
		} else if v == "false" {
			return &f
		}
	case int:
		if v == 1 {
			return &t
		} else if v == 0 {
			return &f
		}
	case int64:
		if v == 1 {
			return &t
		} else if v == 0 {
			return &f
		}
	case float64:
		if v == 1 {
			return &t
		} else if v == 0 {
			return &f
		}
	}
	panic(BadRequest(this.Id + " " + optionMethodLabel(methodName) + " option " + optionName + " must be a boolean"))
}

// any JS number box (int, int64, float64) with an integral value reads as int64; fractions, strings and others panic
func (this *BaseExchange) CheckOptionInteger(methodName string, optionName string, value any) *int64 {
	switch v := derefScalar(value).(type) {
	case nil:
		return nil
	case int64:
		return &v
	case int:
		n := int64(v)
		return &n
	case float64:
		if v == math.Trunc(v) && !math.IsInf(v, 0) {
			n := int64(v)
			return &n
		}
	}
	panic(BadRequest(this.Id + " " + methodName + "() option " + optionName + " must be an integer"))
}

func optionMethodLabel(methodName any) string {
	if methodName = derefScalar(methodName); methodName == nil {
		return "exchange-wide"
	}
	return fmt.Sprint(methodName) + "()"
}

// RefreshUrlsViews re-derives the typed urls views after a write of urls or of one of its
// entries (options init, SetSandboxMode, EnableDemoTrading). urls is written at config time
// only, so the generated reads are plain map indexes on these views.
func (this *BaseExchange) RefreshUrlsViews() {
	this.UrlsApi, _ = this.Urls["api"].(map[string]any)
	this.UrlsApiSections = nil
	this.UrlsApiStrings = nil
	this.UrlsApiSectionStrings = nil
	if this.UrlsApi == nil {
		return
	}
	sections := make(map[string]map[string]any, len(this.UrlsApi))
	leaves := make(map[string]*string, len(this.UrlsApi))
	sectionLeaves := make(map[string]map[string]*string, len(this.UrlsApi))
	for key, value := range this.UrlsApi {
		leaves[key] = nil
		if leaf, ok := value.(string); ok {
			leaves[key] = &leaf
		}
		if section, _ := value.(map[string]any); section != nil {
			sections[key] = section
			sectionLeaves[key] = make(map[string]*string, len(section))
			for entry, leaf := range section {
				sectionLeaves[key][entry] = nil
				if text, ok := leaf.(string); ok {
					sectionLeaves[key][entry] = &text
				}
			}
		}
	}
	this.UrlsApiSections = sections
	this.UrlsApiStrings = leaves
	this.UrlsApiSectionStrings = sectionLeaves
}

func currencyValueIsPlain(v any) bool {
	switch p := v.(type) {
	case *string, *int64, *float64, *bool, *int, *[]string, *[]any, *map[string]any, *any:
		return false
	case map[string]any:
		return p != nil
	case []any:
		return p != nil
	case []string:
		return p != nil
	}
	return true
}

func plainCurrencyRow(v any) map[string]any {
	row, ok := v.(map[string]any)
	if !ok || row == nil {
		return nil
	}
	var plain map[string]any
	for key, value := range row {
		if currencyValueIsPlain(value) {
			continue
		}
		if plain == nil {
			plain = make(map[string]any, len(row))
			for k, e := range row {
				plain[k] = e
			}
		}
		plain[key] = derefScalar(value)
	}
	if plain != nil {
		return plain
	}
	return row
}

func currencyTableView(raw map[string]any) map[string]map[string]any {
	if raw == nil {
		return nil
	}
	view := make(map[string]map[string]any, len(raw))
	for key, value := range raw {
		view[key] = plainCurrencyRow(value)
	}
	return view
}

func (this *BaseExchange) CallDynamically(name2 any, args ...any) <-chan AsyncResult[any] {
	return this.callInternal(name2.(string), args...)
}

// clone creates a deep copy of the input object. It supports arrays, slices, and maps.
func (this *BaseExchange) Clone(object any) any {
	if derefScalar(object) == nil {
		return nil
	}
	if m, ok := object.(map[string]any); ok {
		if m == nil {
			return nil
		}
		return this.CloneMap(m)
	}
	result := this.DeepCopy(reflect.ValueOf(object))
	if !result.IsValid() {
		return nil
	}
	return result.Interface()
}

func (this *BaseExchange) CloneMap(object map[string]any) map[string]any {
	if object == nil {
		return nil
	}
	copied := make(map[string]any, len(object))
	for key, val := range object {
		if val == nil {
			copied[key] = nil
			continue
		}
		dv := this.DeepCopy(reflect.ValueOf(val))
		if dv.IsValid() {
			copied[key] = dv.Interface()
		} else {
			copied[key] = nil
		}
	}
	return copied
}

func (this *BaseExchange) DeepCopy(value reflect.Value) reflect.Value {
	if !value.IsValid() {
		// zero / invalid reflect.Value – preserve as-is (callers use IsValid to detect nil)
		return value
	}
	switch value.Kind() {
	case reflect.Interface:
		// unwrap the interface; if it holds nil, return a typed nil of the same interface type
		if value.IsNil() {
			return reflect.Zero(value.Type())
		}
		inner := this.DeepCopy(value.Elem())
		result := reflect.New(value.Type()).Elem()
		result.Set(inner)
		return result
	case reflect.Array, reflect.Slice:
		// Create a new slice/array of the same type and length
		copy := reflect.MakeSlice(value.Type(), value.Len(), value.Cap())
		for i := 0; i < value.Len(); i++ {
			copy.Index(i).Set(this.DeepCopy(value.Index(i)))
		}
		return copy
	case reflect.Map:
		// Create a new map of the same type
		copy := reflect.MakeMap(value.Type())
		for _, key := range value.MapKeys() {
			copiedVal := this.DeepCopy(value.MapIndex(key))
			if !copiedVal.IsValid() {
				// nil interface value: store as zero of the map's element type so the key is preserved
				copiedVal = reflect.Zero(value.Type().Elem())
			}
			copy.SetMapIndex(key, copiedVal)
		}
		return copy
	default:
		// For other types, just return the value
		return reflect.ValueOf(value.Interface())
	}
}

type IArrayCache interface {
	ToArray() []any
}

func (this *BaseExchange) ArraySlice(array any, first any, second ...any) []any {
	// limits/indices arrive as typed pointers from the Safe* accessors
	array = derefScalar(array)
	first = derefScalar(first)
	// If the incoming object implements IArrayCache convert it first.
	if cache, ok := array.(IArrayCache); ok {
		return this.ArraySlice(cache.ToArray(), first, second...)
	}

	firstInt := reflect.ValueOf(first).Convert(reflect.TypeOf(0)).Interface().(int)
	parsedArray := reflect.ValueOf(array)

	if parsedArray.Kind() != reflect.Slice {
		return nil
	}

	length := parsedArray.Len()
	if len(second) == 0 {
		if firstInt < 0 {
			index := length + firstInt
			if index < 0 {
				index = 0
			}
			return this.sliceToInterface(parsedArray.Slice(index, length))
		}
		return this.sliceToInterface(parsedArray.Slice(firstInt, length))
	}

	secondInt := reflect.ValueOf(GetArg(second, 0, nil)).Convert(reflect.TypeOf(0)).Interface().(int)
	return this.sliceToInterface(parsedArray.Slice(firstInt, secondInt))
}

func (this *BaseExchange) sliceToInterface(value reflect.Value) []any {
	length := value.Len()
	result := make([]any, length)
	for i := 0; i < length; i++ {
		result[i] = value.Index(i).Interface()
	}
	return result
}

// ParseTimeframe mirrors TS parseTimeframe: seconds as int64; a missing or malformed
// timeframe throws NotSupported (TS throws) instead of returning an absent value.
func (this *BaseExchange) ParseTimeframe(timeframe any) int64 {
	str, ok := derefScalar(timeframe).(string)
	if !ok {
		panic(NotSupported("timeframe is required"))
	}
	if len(str) < 2 {
		panic(NotSupported("timeframe " + str + " is not supported"))
	}
	amount, err := strconv.ParseFloat(str[:len(str)-1], 64)
	if err != nil {
		panic(NotSupported("timeframe " + str + " is not supported"))
	}
	unit := str[len(str)-1:]
	var scale float64
	switch unit {
	case "y":
		scale = 60 * 60 * 24 * 365
	case "M":
		scale = 60 * 60 * 24 * 30
	case "w":
		scale = 60 * 60 * 24 * 7
	case "d":
		scale = 60 * 60 * 24
	case "h":
		scale = 60 * 60
	case "m":
		scale = 60
	case "s":
		scale = 1
	default:
		panic(NotSupported("timeframe unit " + unit + " is not supported"))
	}
	return int64(amount * scale)
}

func Totp(secret any) string {
	return ""
}

func (this *BaseExchange) ParseJson(input any) any {
	input = derefScalar(input)
	jsonString, ok := input.(string)
	if !ok {
		return nil
	}
	result := any(nil)
	decoder := json.NewDecoder(strings.NewReader(jsonString))
	decoder.UseNumber()
	if err := decoder.Decode(&result); err != nil {
		return nil
	}
	return normalizeNumbers(result)
}

func normalizeNumbers(data any) any {
	switch v := data.(type) {
	case map[string]any:
		for key, val := range v {
			v[key] = normalizeNumbers(val)
		}
		return v
	case []any:
		for i, val := range v {
			v[i] = normalizeNumbers(val)
		}
		return v
	case json.Number:
		numStr := v.String()
		if i, err := strconv.ParseInt(numStr, 10, 64); err == nil {
			return i
		}
		if f, err := strconv.ParseFloat(numStr, 64); err == nil {
			if strconv.FormatFloat(f, 'g', -1, 64) == numStr {
				return f
			}
		}
		return numStr
	default:
		return v
	}
}

// type Dict map[string]any

func (this *BaseExchange) transformApiNew(api Dict, paths ...string) {
	if api == nil {
		return
	}

	if paths == nil {
		paths = []string{}
	}

	for key, value := range api {
		if isHttpMethod(key) {
			var endpoints []string
			if dictValue, ok := value.(map[string]any); ok {
				for endpoint := range dictValue {
					endpoints = append(endpoints, endpoint)
				}
			} else {
				if listValue, ok := value.([]any); ok {
					for _, item := range listValue {
						if s, ok := item.(string); ok {
							endpoints = append(endpoints, s)
						}
					}
				}
			}

			for _, endpoint := range endpoints {
				cost := 1.0
				if dictValue, ok := value.(map[string]any); ok {
					if config, ok := dictValue[endpoint]; ok {
						if dictConfig, ok := config.(map[string]any); ok {
							if rl, success := dictConfig["cost"]; success {
								if parsed, ok := toCost(rl); ok {
									cost = parsed
								}
							}
						} else if config != nil {
							if parsed, ok := toCost(config); ok {
								cost = parsed
							}
						}
					}
				}

				pattern := `[^a-zA-Z0-9]`
				rgx := regexp.MustCompile(pattern)
				result := rgx.Split(endpoint, -1)

				pathParts := append(paths, key)
				for _, part := range result {
					if len(part) > 0 {
						pathParts = append(pathParts, part)
					}
				}

				for i, part := range pathParts {
					pathParts[i] = strings.Title(part)
				}
				path := strings.Join(pathParts, "")
				if len(path) > 0 {
					path = strings.ToLower(string(path[0])) + path[1:]
				}

				apiObj := append([]string{}, paths...)

				this.TransformedApi[path] = map[string]any{
					"method": strings.ToUpper(key),
					"path":   endpoint,
					"api":    apiObj,
					"cost":   cost,
				}
			}
		} else {
			if nestedDict, ok := value.(map[string]any); ok {
				this.transformApiNew(nestedDict, append(paths, key)...)
			}
		}
	}
}

func isHttpMethod(key string) bool {
	// Add your implementation of HTTP method check
	httpMethods := []string{"GET", "POST", "PUT", "DELETE", "PATCH"}
	for _, method := range httpMethods {
		if strings.EqualFold(method, key) {
			return true
		}
	}
	return false
}

func parseCost(costStr string) float64 {
	// Add your implementation for parsing cost
	var cost float64
	fmt.Sscanf(costStr, "%f", &cost)
	return cost
}

// toCost reads an api-leaf rate limit cost, which reaches Go as whatever numeric
// type the transpiler emitted for it: a bare `1` is an int, `0.1` a float64, and
// a value carried through a map may arrive as a string. Type-asserting float64
// alone silently fell back to a cost of 1 for every integer cost declared inside
// an object leaf (e.g. binance dapiPublic depth {"cost": 2, "byLimit": ...}).
func toCost(value any) (float64, bool) {
	switch typed := value.(type) {
	case float64:
		return typed, true
	case float32:
		return float64(typed), true
	case int:
		return float64(typed), true
	case int32:
		return float64(typed), true
	case int64:
		return float64(typed), true
	case string:
		return parseCost(typed), true
	}
	return 0, false
}

func (this *BaseExchange) FixStringifiedJsonMembers(a any) string {
	aStr := a.(string)
	aStr = strings.ReplaceAll(aStr, "\\", "")
	aStr = strings.ReplaceAll(aStr, "\"{", "{")
	aStr = strings.ReplaceAll(aStr, "}\"", "}")
	return aStr
}
func (this *BaseExchange) IsEmpty(a any) bool {
	if a == nil {
		return true
	}
	v := reflect.ValueOf(a)

	switch v.Kind() {

	case reflect.Array, reflect.Slice, reflect.Map:
		return v.Len() == 0

	case reflect.Struct:
		return v.IsZero()

	case reflect.Ptr:
		if v.IsNil() {
			return true
		}
		// Recursively check the value the pointer points to
		return this.IsEmpty(v.Elem().Interface())

	default:
		return false
	}
}

// suffix carried by every transpiled channel-returning (async) method; the plain
// name is the typed sync method. Mirrors GO_ASYNC_SUFFIX in build/goTranspiler.ts.
const asyncMethodSuffix = "Async"

func (this *BaseExchange) CallInternal(name2 string, args ...any) <-chan AsyncResult[any] {
	return this.callInternal(name2, args...)
}

func (this *BaseExchange) callInternal(name2 string, args ...any) <-chan AsyncResult[any] {
	name := name2
	if len(name) > 0 {
		name = strings.ToUpper(name[:1]) + name[1:]
	}
	ch := make(chan AsyncResult[any])
	go func() {
		defer close(ch)
		defer func() {
			if r := recover(); r != nil {
				ch <- AsyncResult[any]{Err: RecoveredError(r)}
			}
		}()

		methods := this.methodsFor(this.Itf)
		// dynamic callers name the unified method (fetchTicker); try the Async trampoline first.
		cachedMethod, found := methods[name+asyncMethodSuffix]
		if !found {
			cachedMethod, found = methods[name]
		}
		if !found {
			panic(name + " :method not found")
		}

		cachedMap := cachedMethod.(map[string]any)
		methodValue := cachedMap["methodValue"].(reflect.Value)
		methodType := cachedMap["methodType"].(reflect.Type)
		numIn := cachedMap["numIn"].(int)
		isVariadic := cachedMap["isVariadic"].(bool)

		var in []reflect.Value
		for k := 0; k < numIn-1; k++ {
			paramType := methodType.In(k + 1)
			raw := any(nil)
			if k < len(args) {
				raw = derefScalar(args[k])
			}
			if paramType.Kind() == reflect.String {
				if k < len(args) {
					if val, ok := raw.(string); ok {
						in = append(in, reflect.ValueOf(val).Convert(paramType))
						continue
					}
					panic(ArgumentsRequired(fmt.Sprintf("expected a string argument, got %T: %v", args[k], args[k])))
				}
				panic(ArgumentsRequired("expected a string argument, got <nil>: <nil>"))
			} else if paramType.Kind() == reflect.Bool {
				if k < len(args) && args[k] != nil && raw != nil {
					if val, ok := raw.(bool); ok {
						in = append(in, reflect.ValueOf(val).Convert(paramType))
						continue
					}
					panic(ArgumentsRequired(fmt.Sprintf("expected a boolean argument, got %T: %v", args[k], args[k])))
				}
				if !isVariadic {
					in = append(in, reflect.Zero(paramType))
					continue
				}
				panic(ArgumentsRequired("expected a boolean argument, got <nil>: <nil>"))
			} else if paramType.Kind() == reflect.Int64 {
				if k < len(args) {
					if raw != nil {
						rv := reflect.ValueOf(raw)
						if rv.Kind() == reflect.Int || rv.Kind() == reflect.Int32 || rv.Kind() == reflect.Int64 {
							in = append(in, reflect.ValueOf(rv.Int()).Convert(paramType))
							continue
						}
						if f, ok := raw.(float64); ok && (f == math.Trunc(f)) && (math.Abs(f) < 9.2e18) {
							in = append(in, reflect.ValueOf(int64(f)).Convert(paramType))
							continue
						}
					}
					panic(ArgumentsRequired(fmt.Sprintf("expected an integer argument, got %T: %v", args[k], args[k])))
				}
				panic(ArgumentsRequired("expected an integer argument, got <nil>: <nil>"))
			} else if paramType.Kind() == reflect.Float64 && k < len(args) && args[k] != nil {
				f := math.NaN()
				if parsed, err := ToSafeFloat(raw); err == nil {
					f = parsed
				}
				in = append(in, reflect.ValueOf(f).Convert(paramType))
			} else if paramType.Kind() == reflect.Float64 {
				if k < len(args) {
					panic(ArgumentsRequired(fmt.Sprintf("expected a number argument, got %T: %v", args[k], args[k])))
				}
				panic(ArgumentsRequired("expected a number argument, got <nil>: <nil>"))
			} else if paramType.Kind() == reflect.Ptr && paramType.Elem().Kind() == reflect.String {
				if k < len(args) && args[k] != nil && !goArgIsEmptyList(args[k]) {
					if p, ok := args[k].(*string); ok {
						in = append(in, reflect.ValueOf(p))
						continue
					}
					if raw != nil {
						if s, ok := raw.(string); ok {
							in = append(in, reflect.ValueOf(&s))
							continue
						}
						panic(ArgumentsRequired(fmt.Sprintf("expected a string argument, got %T: %v", args[k], args[k])))
					}
				}
				in = append(in, reflect.Zero(paramType))
			} else if paramType.Kind() == reflect.Ptr && paramType.Elem().Kind() == reflect.Int64 {
				if k < len(args) && args[k] != nil && !goArgIsEmptyList(args[k]) {
					if p, ok := args[k].(*int64); ok {
						in = append(in, reflect.ValueOf(p))
						continue
					}
					if raw != nil {
						rv := reflect.ValueOf(raw)
						if rv.Kind() == reflect.Int || rv.Kind() == reflect.Int32 || rv.Kind() == reflect.Int64 || rv.Kind() == reflect.Int16 || rv.Kind() == reflect.Int8 {
							v := rv.Int()
							in = append(in, reflect.ValueOf(&v))
							continue
						}
						if rv.Kind() == reflect.Uint || rv.Kind() == reflect.Uint32 || rv.Kind() == reflect.Uint64 {
							v := int64(rv.Uint())
							in = append(in, reflect.ValueOf(&v))
							continue
						}
						if f, ok := raw.(float64); ok && (f == math.Trunc(f)) && (math.Abs(f) < 9.2e18) {
							v := int64(f)
							in = append(in, reflect.ValueOf(&v))
							continue
						}
						panic(ArgumentsRequired(fmt.Sprintf("expected an integer argument, got %T: %v", args[k], args[k])))
					}
				}
				in = append(in, reflect.Zero(paramType))
			} else if paramType.Kind() == reflect.Map {
				if k < len(args) && args[k] != nil {
					if raw != nil {
						argValue := reflect.ValueOf(raw)
						if argValue.Type().AssignableTo(paramType) {
							in = append(in, argValue)
							continue
						}
					}
				}
				in = append(in, reflect.MakeMap(paramType))
			} else if k < len(args) && args[k] != nil && raw != nil {
				argValue := reflect.ValueOf(args[k])
				if paramType.Kind() == reflect.Slice && argValue.Kind() == reflect.Slice && argValue.Type() != paramType && argValue.Type().Elem().Kind() == reflect.Interface {
					// decoded JSON lists arrive as []any: rebuild them as the typed slice the method declares
					typed := reflect.MakeSlice(paramType, argValue.Len(), argValue.Len())
					for j := 0; j < argValue.Len(); j++ {
						item := argValue.Index(j).Elem()
						if item.IsValid() && item.Type().ConvertibleTo(paramType.Elem()) {
							typed.Index(j).Set(item.Convert(paramType.Elem()))
						}
					}
					argValue = typed
				}
				in = append(in, argValue)
			} else {
				in = append(in, reflect.Zero(paramType))
			}
		}

		if isVariadic && len(args) >= numIn-1 {
			variadicType := methodType.In(numIn - 1).Elem()
			for k := numIn - 1; k < len(args); k++ {
				if args[k] == nil || derefScalar(args[k]) == nil {
					in = append(in, reflect.Zero(variadicType))
				} else {
					in = append(in, reflect.ValueOf(args[k]))
				}
			}
		}

		res := methodValue.Call(in)
		if len(res) > 0 && res[0].Kind() == reflect.Chan {
			resultChan := res[0]
			for {
				val, ok := resultChan.Recv()
				if !ok {
					break
				}
				out := val.Interface()
				if outcome, isOutcome := out.(UntypedOutcome); isOutcome {
					ch <- AsyncResult[any]{Value: DynamicValue(outcome.Untyped()), Err: outcome.Failure()}
				} else {
					ch <- AsyncResult[any]{Value: out}
				}
			}
			return
		}
		if len(res) > 0 {
			ch <- AsyncResult[any]{Value: res[0].Interface()}
		} else {
			ch <- AsyncResult[any]{}
		}
	}()
	return ch
}

func (this *BaseExchange) BinaryLength(binary any) int {
	switch v := binary.(type) {
	case []byte:
		return len(v)
	case string:
		return len(v)
	default:
		panic(fmt.Sprintf("unsupported binary: %v", reflect.TypeOf(binary)))
	}
}

func (this *BaseExchange) RandomBytes(length any) string {
	var byteLength int

	// Handle different types for the length parameter
	switch v := length.(type) {
	case int:
		byteLength = v
	case int32:
		byteLength = int(v)
	case int64:
		byteLength = int(v)
	case float32:
		byteLength = int(v)
	case float64:
		byteLength = int(v)
	default:
		panic(fmt.Sprintf("unsupported length type: %v", reflect.TypeOf(length)))
	}

	if byteLength <= 0 {
		panic("length must be greater than 0")
	}

	x := make([]byte, byteLength)
	_, err := rand.Read(x)
	if err != nil {
		panic(fmt.Sprintf("failed to generate random bytes: %v", err))
	}

	return hex.EncodeToString(x)
}

func (this *BaseExchange) IsJsonEncodedObject(str string) bool {
	return strings.HasPrefix(str, "{") || strings.HasPrefix(str, "[")
}

func (this *BaseExchange) StringToCharsArray(value any) []string {
	value = derefScalar(value)
	// Attempt to assert the input to a string type
	str, ok := value.(string)
	if !ok {
		panic(fmt.Sprintf("unsupported type: %v, expected string", reflect.TypeOf(value)))
	}

	// Initialize a slice to hold the characters
	chars := make([]string, len(str))

	// Loop through each character in the string and add it to the slice
	for i, char := range str {
		chars[i] = string(char)
	}

	return chars
}

func (this *BaseExchange) GetMarket(symbol string) MarketInterface {
	markets := SafeMapView(this.Markets)
	if markets == nil {
		panic("Markets not loaded, please call LoadMarkets() first")
	}
	market, ok := markets[symbol].(map[string]any)
	if !ok {
		return NewMarketInterface(nil)
	}
	return NewMarketInterface(market)
}

func (this *BaseExchange) GetMarketsList() []MarketInterface {
	var markets []MarketInterface
	for key := range SafeMapView(this.Markets) {
		marketMap, _ := SafeMapGet(this.Markets, key).(map[string]any)
		markets = append(markets, NewMarketInterface(marketMap))
	}
	return markets
}

func (this *BaseExchange) GetCurrency(currencyId string) Currency {
	currency, ok := this.Currencies.Load(currencyId)
	if !ok {
		return NewCurrency(nil)
	}
	row, _ := currency.(map[string]any)
	return NewCurrency(row)
}

func (this *BaseExchange) GetCurrenciesList() []Currency {
	var currencies []Currency
	for _, currency := range SafeMapView(this.Currencies) {
		row, _ := currency.(map[string]any)
		currencies = append(currencies, NewCurrency(row))
	}
	return currencies
}

func (this *BaseExchange) SetProperty(obj any, property any, defaultValue any) {
	// Convert property to string
	propName, ok := property.(string)
	if !ok {
		// fmt.Println("Property should be a string")
		return
	}

	// Get the reflection object for the obj
	val := reflect.ValueOf(obj).Elem()

	// Get the field by name
	field := val.FieldByName(propName)

	// Check if the field exists and is settable
	if field.IsValid() && field.CanSet() {
		// only set when the value is assignable to the field type — the test harness can pass a
		// plain value for a typed field and reflect.Set panics on a mismatch
		valueReflect := reflect.ValueOf(defaultValue)
		if valueReflect.IsValid() && valueReflect.Type().AssignableTo(field.Type()) {
			field.Set(valueReflect)
		}
	} else {
		// fmt.Printf("Field '%s' is either invalid or cannot be set\n", propName)
	}
}

func (this *BaseExchange) ExceptionMessage(exc any, includeStack ...any) string {
	include := true
	if len(includeStack) > 0 {
		include = includeStack[0].(bool)
	}

	var message string

	if include {
		message = fmt.Sprintf("[%T] %+v", exc, exc)
	} else {
		message = fmt.Sprintf("[%T] %v", exc, exc)
	}

	length := len(message)
	if length > 100000 {
		length = 100000
	}

	return message[:length]
}

func (this *BaseExchange) GetProperty(obj any, property any, defaultValue ...any) any {
	// Convert property to string
	propName, ok := property.(string)
	if !ok {
		// fmt.Println("Property should be a string")
		if len(defaultValue) > 0 {
			return defaultValue[0]
		}
		return nil
	}

	// Get the reflection object for the obj
	val := reflect.ValueOf(obj).Elem()

	// Get the field by name
	field := val.FieldByName(propName)

	// Check if the field exists and can be accessed
	if field.IsValid() && field.CanInterface() {
		// Return the field value as an any
		return field.Interface()
	} else {
		// fmt.Printf("Field '%s' is either invalid or cannot be accessed\n", propName)
		if len(defaultValue) > 0 {
			return defaultValue[0]
		}
		return nil
	}
}

func (this *BaseExchange) Unique(obj any) []any {
	var list []any

	switch v := obj.(type) {
	case []string:
		for _, item := range v {
			list = append(list, item)
		}
	case []any:
		list = v
	default:
		return []any{}
	}

	uniqueMap := make(map[any]bool)
	uniqueList := []any{}
	for _, item := range list {
		if !uniqueMap[item] {
			uniqueMap[item] = true
			uniqueList = append(uniqueList, item)
		}
	}
	return uniqueList
}

func (this *BaseExchange) RetrieveStarkAccount(sig any, account any, hash any) any {
	return nil // to do
}

func (this *BaseExchange) StarknetEncodeStructuredData(a any, b any, c any, d any) any {
	return nil // to do
}

func (this *BaseExchange) StarknetSign(a any, b any) any {
	return nil // to do
}

func (this *BaseExchange) ExtendedStarknetSign(a any, b any) any {
	msgHash := parseStarknetBigInt(a)
	privateKey := parseStarknetBigInt(b)
	if msgHash == nil || privateKey == nil {
		panic(AuthenticationError(this.Id + " extendedStarknetSign() invalid msgHash or privateKey"))
	}
	r, s, err := starknetSign(msgHash, privateKey)
	if err != nil {
		panic(AuthenticationError(this.Id + " extendedStarknetSign() failed: " + err.Error()))
	}
	return this.Json([]any{r.String(), s.String()})
}

func (this *BaseExchange) ExtendedStarknetGetSelectorFromName(a string) string {
	return starknetGetSelectorFromName(a).String()
}

func (this *BaseExchange) ExtendedStarknetComputePoseidonHashOnElements(values []any) string {
	if values == nil {
		panic(ExchangeError(this.Id + " extendedStarknetComputePoseidonHashOnElements() requires an array"))
	}
	felts := make([]*starkfelt.Felt, 0, len(values))
	for _, value := range values {
		bigValue := parseStarknetBigInt(value)
		if bigValue == nil {
			panic(ExchangeError(this.Id + " extendedStarknetComputePoseidonHashOnElements() invalid felt value"))
		}
		felts = append(felts, new(starkfelt.Felt).SetBigInt(bigValue))
	}
	hash := starknetPoseidonArray(felts...)
	return hash.BigInt(new(big.Int)).String()
}

func parseStarknetBigInt(value any) *big.Int {
	switch v := derefScalar(value).(type) {
	case nil:
		return nil
	case *big.Int:
		return new(big.Int).Set(v)
	case big.Int:
		return new(big.Int).Set(&v)
	case string:
		text := strings.TrimSpace(v)
		if text == "" {
			return nil
		}
		base := 10
		if strings.HasPrefix(text, "0x") || strings.HasPrefix(text, "0X") {
			base = 16
			text = text[2:]
		}
		result := new(big.Int)
		if _, ok := result.SetString(text, base); ok {
			return result
		}
	case int:
		return big.NewInt(int64(v))
	case int8:
		return big.NewInt(int64(v))
	case int16:
		return big.NewInt(int64(v))
	case int32:
		return big.NewInt(int64(v))
	case int64:
		return big.NewInt(v)
	case uint:
		return new(big.Int).SetUint64(uint64(v))
	case uint8:
		return new(big.Int).SetUint64(uint64(v))
	case uint16:
		return new(big.Int).SetUint64(uint64(v))
	case uint32:
		return new(big.Int).SetUint64(uint64(v))
	case uint64:
		return new(big.Int).SetUint64(v)
	case float32:
		return big.NewInt(int64(v))
	case float64:
		return big.NewInt(int64(v))
	}
	return nil
}

func (this *BaseExchange) GetZKContractSignatureObjAsync(seed any, params any) <-chan AsyncResult[string] {
	ch := make(chan AsyncResult[string])

	go func() {
		defer close(ch)
		defer ReturnPanicError(ch)

		ch <- AsyncResult[string]{Err: Exception("Apex currently does not support create order in Go language")}
	}()
	return ch
}

func (this *BaseExchange) GetZKTransferSignatureObjAsync(seed any, params any) <-chan AsyncResult[string] {
	ch := make(chan AsyncResult[string])

	go func() {
		defer close(ch)
		defer ReturnPanicError(ch)

		ch <- AsyncResult[string]{Err: Exception("Apex currently does not support transfer asset in Go language")}
	}()
	return ch
}

func (this *BaseExchange) LoadDydxProtosAsync() <-chan AsyncResult[bool] {
	ch := make(chan AsyncResult[bool])

	go func() {
		defer close(ch)
		defer ReturnPanicError(ch)

		ch <- AsyncResult[bool]{Err: Exception("Dydx currently does not support transfer asset in Go language")}
	}()
	return ch
}

func (this *BaseExchange) ToDydxLong(numStr any) any {
	return nil
}

func (this *BaseExchange) RetrieveDydxCredentials(entropy any) any {
	return nil
}

func (this *BaseExchange) EncodeDydxTxForSimulation(
	message any,
	memo any,
	sequence any,
	publicKey any) any {
	return nil
}

func (this *BaseExchange) EncodeDydxTxForSigning(
	message any,
	memo any,
	chainId any,
	account any,
	authenticators any,
	fee any) (string, map[string]any) {
	return "", nil
}

func (this *BaseExchange) EncodeDydxTxRaw(signDoc any, signature any) any {
	return nil
}

func (this *BaseExchange) ExtendExchangeOptions(options2 any) {
	options := options2.(map[string]any)
	SafeMapReplace(this.Options, this.Extend(SafeMapToMap(this.Options), options))
}

// func (this *BaseExchange) Init(userConfig map[string]any) {
// }

func (this *BaseExchange) RandNumber(size any) int64 {
	// Try casting any to int
	intSize, ok := size.(int)
	if !ok {
		fmt.Println("Invalid size type; expected int")
		return 0
	}

	random2.Seed(time.Now().UnixNano())
	number := ""

	for i := 0; i < intSize; i++ {
		digit := random2.Intn(10) // Random digit 0-9
		number += strconv.Itoa(digit)
	}

	result, err := strconv.ParseInt(number, 10, 64)
	if err != nil {
		fmt.Println("Error converting string to int64:", err)
		return 0
	}

	return result
}

func (this *BaseExchange) UpdateProxySettings() {
	proxyUrl := this.ForceString(this.CheckProxyUrlSettings(nil, nil, nil, nil))
	proxies := this.CheckProxySettings(nil, "", nil, nil)
	httProxy := this.SafeString(proxies, 0)
	httpsProxy := this.SafeString(proxies, 1)
	socksProxy := this.SafeString(proxies, 2)

	hasHttProxyDefined := (httProxy != nil) || (httpsProxy != nil) || (socksProxy != nil)
	// same pick as the ts fetch path: the first non-empty agent proxy, else socksProxy
	anyProxySet := socksProxy
	if httProxy != nil && *httProxy != "" {
		anyProxySet = httProxy
	} else if httpsProxy != nil && *httpsProxy != "" {
		anyProxySet = httpsProxy
	}
	this.CheckConflictingProxies(anyProxySet, proxyUrl)

	if hasHttProxyDefined {
		proxyUrlStr := ""
		if httProxy != nil {
			proxyUrlStr = *httProxy
		} else if httpsProxy != nil {
			proxyUrlStr = *httpsProxy
		}
		// rebuild the transport only when the proxy URL changes, otherwise a
		// fresh transport (and connection pool) is created on every request
		if proxyUrlStr != this.lastProxyURL || this.httpClient.Transport == nil || this.transportValidatesServerSsl != this.ValidateServerSsl {
			proxyURLParsed, _ := url.Parse(proxyUrlStr)
			this.httpClient.Transport = &http.Transport{
				Proxy:               http.ProxyURL(proxyURLParsed),
				DialContext:         newDualStackDialer().DialContext, // dual-stack dial to the proxy
				MaxConnsPerHost:     8,                                // hard ceiling per target host
				MaxIdleConnsPerHost: 4,                                // reuse pool
				IdleConnTimeout:     90 * time.Second,
				TLSClientConfig:     this.tlsClientConfig(),
			}
			this.lastProxyURL = proxyUrlStr
			this.transportValidatesServerSsl = this.ValidateServerSsl
		}
	} else if this.transportValidatesServerSsl != this.ValidateServerSsl {
		// no proxy: ValidateServerSsl was flipped after construction, rebuild the direct transport
		transport := newDualStackTransport()
		transport.TLSClientConfig = this.tlsClientConfig()
		this.httpClient.Transport = transport
		this.lastProxyURL = ""
		this.transportValidatesServerSsl = this.ValidateServerSsl
	}
}

func (this *BaseExchange) callEndpointAsync(endpointName string, args ...any) <-chan AsyncResult[any] {
	parameters := GetArg(args, 0, nil)
	ch := make(chan AsyncResult[any])
	go func() {
		defer close(ch)
		defer ReturnPanicError(ch)
		if val, ok := this.TransformedApi[endpointName]; ok {
			endPointData := val.(map[string]any)
			method := endPointData["method"].(string)
			path := endPointData["path"].(string)
			api := endPointData["api"]
			var cost float64 = 1
			if valCost, ok := endPointData["cost"]; ok {
				if parsed, ok := toCost(valCost); ok {
					cost = parsed
				}
			}
			ch <- <-this.Fetch2Async(path, api, method, parameters, map[string]any{"cost": cost})
		} else {
			ch <- AsyncResult[any]{}
		}
	}()
	return ch
}

// CallEndpointAsync is the exported pass-through used by implicit-API files that are
// generated into sibling packages (e.g. go/v4/prediction) and therefore cannot reach
// the unexported callEndpointAsync
func (this *BaseExchange) CallEndpointAsync(endpointName string, args ...any) <-chan AsyncResult[any] {
	return this.callEndpointAsync(endpointName, args...)
}

// SendWsMessageAsync waits for the write without registering a subscription or waiting for a reply.
func (this *BaseExchange) SendWsMessageAsync(url any, message map[string]any) <-chan AsyncResult[any] {
	ch := make(chan AsyncResult[any], 1)
	go func() {
		defer close(ch)
		defer ReturnPanicError(ch)
		client := this.Client(url)
		if client == nil {
			ch <- AsyncResult[any]{Err: NetworkError(this.Id + " could not create a WebSocket client")}
			return
		}
		connected, err := client.ConnectWithBackoff(func() int {
			return this.CalculateWsBackoffDelay(client.GetUrl())
		})
		if err == nil {
			err = (<-connected.Await()).Err
		}
		if err == nil && this.EnableRateLimit && client.Throttle != nil {
			options := SafeValue(this.Options, "ws", map[string]any{})
			cost := SafeValue(options, "cost", 1)
			switch throttle := client.Throttle.(type) {
			case *Throttler:
				<-throttle.Throttle(cost)
			case func(any) error:
				err = throttle(cost)
			}
		}
		if err == nil {
			err = (<-client.SendAsync(message)).Err
		}
		ch <- AsyncResult[any]{Err: err}
	}()
	return ch
}

// returns a future (implemented as a channel) that will be resolved by client.Resolve(data, messageHash)
//
// Signature in the generated code varies (2-5 parameters), therefore the variadic form is used and parsed internally
//   - url (string) – WS endpoint
//   - messageHash (string)
//   - [message]      subscribe payload (optional)
//   - [subscribeHash] key for "subscriptions" map (optional)
//   - [subscription]  arbitrary value stored in subscriptions (optional)
func (this *BaseExchange) Watch(args ...any) <-chan AsyncResult[any] {
	url := GetArgString(args, 0, "")
	messageHash := GetArgString(args, 1, "")
	var message any
	subscribeHash := GetArgString(args, 3, messageHash)
	var subscription any

	if len(args) >= 3 {
		message = args[2]
	}

	if len(args) >= 5 {
		subscription = args[4]
	}

	client := this.Client(url)
	//
	//  watchOrderBook ---- future ----+---------------+----→ user
	//                                 |               |
	//                                 ↓               ↑
	//                                 |               |
	//                              connect ......→ resolve
	//                                 |               |
	//                                 ↓               ↑
	//                                 |               |
	//                             subscribe -----→ receive
	//
	if len(args) < 4 || derefScalar(args[3]) == nil {
		// the client store hands back the pending consumer channel, nil when none
		if pending := client.AwaitExistingFuture(messageHash); pending != nil {
			return pending
		}
	}
	// read and write subscription, this is done before connecting the client
	// to avoid race conditions when other parts of the code read or write to the client.subscriptions
	var subValue any = true
	if subscription != nil {
		subValue = subscription
	}
	// Frame handlers can start routing as soon as the pending future is visible.
	_, alreadySubscribed := client.SubscriptionLoadOrStore(subscribeHash, subValue)
	future := client.NewFuture(messageHash)
	// we intentionally do not use await here to avoid unhandled exceptions
	// the policy is to make sure that 100% of promises are resolved or rejected
	// either with a call to client.resolve or client.reject with
	//  a proper exception class instance
	// the client dial owner runs the first-dial decision, so counting real dials
	// only (see https://github.com/ccxt/ccxt/pull/29627) needs no lock
	connected, err := client.ConnectWithBackoff(func() int {
		return this.CalculateWsBackoffDelay(url)
	})
	if err != nil {
		if !alreadySubscribed {
			client.SubscriptionDel(subscribeHash)
		}
		future.Reject(err)
		return future.Await()
	}
	// the following is executed only if the catch-clause does not
	// catch any connection-level exceptions from the client
	// (connection established successfully)
	if !alreadySubscribed {
		go func() {
			if err := (<-connected.Await()).Err; err != nil {
				client.SubscriptionDel(subscribeHash)
				future.Reject(err)
				return
			}
			options := SafeValue(this.Options, "ws", make(map[string]any))
			cost := SafeValue(options, "cost", 1)
			if message != nil {
				if this.EnableRateLimit && client.Throttle != nil {
					// add cost here |
					//               |
					//               V
					if throttleFunc, ok := client.Throttle.(func(any) error); ok {
						if err := throttleFunc(cost); err != nil {
							client.OnError(err)
							return
						}
					}
				}
				if err := (<-client.SendAsync(message)).Err; err != nil {
					client.OnError(err)
					client.SubscriptionDel(subscribeHash)
				}
			}
		}()
	}
	return future.Await()
}

// ------------------- WS helper wrappers (parity with TS) ------------------

// OrderBook returns a new mutable order-book using our Go implementation.
func (this *BaseExchange) OrderBook(optionalArgs ...any) *WsOrderBook {
	snapshot := GetArg(optionalArgs, 0, map[string]any{})
	depth := GetArg(optionalArgs, 1, math.MaxInt32)
	orderBook := NewWsOrderBook(snapshot, depth)
	return orderBook
}

// IndexedOrderBook and CountedOrderBook share the same implementation for now.
func (this *BaseExchange) IndexedOrderBook(optionalArgs ...any) *IndexedOrderBook {
	snapshot := GetArg(optionalArgs, 0, map[string]any{})
	depth := GetArg(optionalArgs, 1, 9007199254740991)
	orderBook := NewIndexedOrderBook(snapshot, depth)
	return orderBook
}

func (this *BaseExchange) CountedOrderBook(optionalArgs ...any) *CountedOrderBook {
	snapshot := GetArg(optionalArgs, 0, map[string]any{})
	depth := GetArg(optionalArgs, 1, 9007199254740991)
	orderBook := NewCountedOrderBook(snapshot, depth)
	return orderBook
}

// func (this *BaseExchange) setOwner(cli *WSClient) {
// 	if this.DerivedExchange != nil {
// 		cli.Owner = this.DerivedExchange.(*Exchange)
// 	} else {
// 		cli.Owner = this
// 	}
// }

func (this *BaseExchange) SetProxyAgents(httpProxy any, httpsProxy any, socksProxy any) (any, error) {
	var transport *http.Transport

	// Handle HTTP proxy
	if httpProxy != "" {
		proxyURL, err := url.Parse(httpProxy.(string))
		if err != nil {
			return nil, BadRequest(this.Id + " invalid HTTP proxy URL: " + err.Error())
		}
		transport = &http.Transport{
			Proxy:       http.ProxyURL(proxyURL),
			DialContext: newDualStackDialer().DialContext, // dual-stack dial to the proxy
		}
	} else if httpsProxy != "" {
		// Handle HTTPS proxy
		proxyURL, err := url.Parse(httpsProxy.(string))
		if err != nil {
			return nil, BadRequest(this.Id + " invalid HTTPS proxy URL: " + err.Error())
		}
		transport = &http.Transport{
			Proxy:       http.ProxyURL(proxyURL),
			DialContext: newDualStackDialer().DialContext, // dual-stack dial to the proxy
		}
	} else if socksProxy != "" {
		// Handle SOCKS proxy
		proxyURL, err := url.Parse(socksProxy.(string))
		if err != nil {
			return nil, BadRequest(this.Id + " invalid SOCKS proxy URL: " + err.Error())
		}

		// Create SOCKS5 dialer
		dialer, err := proxy.SOCKS5("tcp", proxyURL.Host, nil, proxy.Direct)
		if err != nil {
			return nil, BadRequest(this.Id + " failed to create SOCKS5 dialer: " + err.Error())
		}

		transport = &http.Transport{
			Dial: dialer.Dial,
		}
	}
	if transport != nil {
		transport.TLSClientConfig = this.tlsClientConfig()
	}

	return transport, nil
}

func (this *BaseExchange) GetHttpAgentIfNeeded(url string) (any, error) {
	// if isNode { // TODO: implement this
	if len(url) >= 5 && url[:5] == "ws://" {
		if this.HttpProxy == nil {
			return nil, NotSupported(this.Id + " to use proxy with non-ssl ws:// urls, at first run `await exchange.loadHttpProxyAgent()` method")
		}
		return this.HttpProxy, nil
	}
	// }
	return nil, nil // no agent needed
}

func (this *BaseExchange) Ping(client ClientInterface) any {
	return nil
}

func (this *BaseExchange) HandleMessage(client ClientInterface, message any) {
	// stub to override
}

func (this *BaseExchange) OnConnected(client ClientInterface, message any) {
	// for user hooks
	// fmt.Println('Connected to', client.url)
}

func (this *BaseExchange) OnError(client ClientInterface, err any) {
	this.wsClientDeleteIfErrored(client.GetUrl())
	client.SetError(fmt.Errorf("%v", err))
}

func (this *BaseExchange) OnClose(client ClientInterface, err any) {
	if client.GetError() != nil {
		// connection closed due to an error, do nothing
	} else {
		this.wsClientDelete(client.GetUrl())
	}
}

// Client returns (and caches) a *WSClient for the given WS URL.
func (this *BaseExchange) Client(url any) *WSClient {
	// callers reach this through generated WS code where the url is a
	// pointer-carried string; normalize once so the assertions below hold
	url = derefScalar(url)
	// get-or-create: one client per URL
	return this.wsClientGetOrCreate(url.(string), func() *WSClient { return this.newWsClient(url) })
}

// newWsClient builds one ws client for url.
func (this *BaseExchange) newWsClient(url any) *WSClient {
	// TODO: what to do with errors
	// TODO: add options to NewWSClient
	wsOptions := SafeValue(this.Options, "ws", map[string]any{})
	// proxy agents
	proxies := this.CheckWsProxySettings()
	var httpProxy, httpsProxy, socksProxy string
	if proxySlice, ok := proxies.([]any); ok {
		httpProxy, _ = proxySlice[0].(string)
		httpsProxy, _ = proxySlice[1].(string)
		socksProxy, _ = proxySlice[2].(string)
	}

	chosenAgent, err := this.SetProxyAgents(httpProxy, httpsProxy, socksProxy)
	if err != nil {
		return nil //, err
	}
	httpProxyAgent, err := this.GetHttpAgentIfNeeded(url.(string))
	if err != nil {
		return nil //, err
	}
	var finalAgent any
	if chosenAgent != nil {
		finalAgent = chosenAgent
	} else if httpProxyAgent != nil {
		finalAgent = httpProxyAgent
	}

	options := DeepExtend(
		this.streaming,
		map[string]any{
			"Log":      this.Log,
			"Ping":     this.DerivedExchange.Ping,
			"Verbose":  this.Verbose,
			"Throttle": NewThrottler(this.TokenBucket),
			"Options": map[string]any{
				"Agent":             finalAgent,
				"ValidateServerSsl": this.ValidateServerSsl,
			},
			"DecompressBinary": *this.SafeBool(this.Options, "decompressBinary", true),
		},
		wsOptions,
	)
	var proxyUrl string = this.getWsProxy()
	client := NewWSClient(url.(string), this.WsDispatch, this.DerivedExchange.OnError, this.DerivedExchange.OnClose, this.DerivedExchange.OnConnected, proxyUrl, options)
	// the streaming / ws options may override the default ping-pong rate
	if keepAlive := this.SafeInteger(options, "keepAlive"); keepAlive != nil {
		client.SetKeepAlive(keepAlive)
	}

	return client
}

func (this *BaseExchange) getWsProxy() string {
	proxies := this.CheckWsProxySettings()
	var proxyUrl string
	if proxySlice, ok := proxies.([]any); ok {
		httpProxy, _ := proxySlice[0].(string)
		httpsProxy, _ := proxySlice[1].(string)
		socksProxy, _ := proxySlice[2].(string)
		if httpProxy != "" {
			proxyUrl = httpProxy
		} else if httpsProxy != "" {
			proxyUrl = httpsProxy
		} else if socksProxy != "" {
			proxyUrl = socksProxy
		}
	}
	return proxyUrl
}

func (this *BaseExchange) WatchMultiple(args ...any) <-chan AsyncResult[any] {
	url := GetArgString(args, 0, "")
	messageHashes := NewStringArray(GetArg(args, 1, nil))
	var message any
	var subscribeHashes []string
	var subscription any

	if len(args) >= 3 {
		message = args[2]
	}
	if len(args) >= 4 {
		subscribeHashes = NewStringArray(GetArg(args, 3, nil))
	} else {
		subscribeHashes = messageHashes
	}
	if len(args) >= 5 {
		subscription = args[4]
	}

	client := this.Client(url)
	//
	//  watchOrderBook ---- future ----+---------------+----→ user
	//                                 |               |
	//                                 ↓               ↑
	//                                 |               |
	//                              connect ......→ resolve
	//                                 |               |
	//                                 ↓               ↑
	//                                 |               |
	//                             subscribe -----→ receive
	//
	// read and write subscription, this is done before connecting the client
	// to avoid race conditions when other parts of the code read or write to the client.subscriptions
	missingSubscriptions := []string{}
	for _, hashStr := range subscribeHashes {
		var subValue any = subscription
		if subscription == nil {
			subValue = make(chan AsyncResult[any])
		}
		// atomically register the subscription; only track it as missing if it was newly added
		if _, loaded := client.SubscriptionLoadOrStore(hashStr, subValue); !loaded {
			missingSubscriptions = append(missingSubscriptions, hashStr)
		}
	}
	futures := make([]*Future, len(messageHashes))
	for i, messageHash := range messageHashes {
		futures[i] = client.NewFuture(messageHash)
	}
	future := FutureRace(futures)
	// we intentionally do not use await here to avoid unhandled exceptions
	// the policy is to make sure that 100% of promises are resolved or rejected
	// either with a call to client.resolve or client.reject with
	//  a proper exception class instance
	// the client dial owner runs the first-dial decision, so counting real dials
	// only (see https://github.com/ccxt/ccxt/pull/29627) needs no lock
	connected, err := client.ConnectWithBackoff(func() int {
		return this.CalculateWsBackoffDelay(url)
	})
	if err != nil {
		future.Reject(err)
		for _, h := range missingSubscriptions {
			client.SubscriptionDel(h)
		}
		return future.Await()
	}
	// the following is executed only if the catch-clause does not
	// catch any connection-level exceptions from the client
	// (connection established successfully)
	if subscribeHashes == nil || len(missingSubscriptions) > 0 {
		go func() {
			if err := (<-connected.Await()).Err; err != nil {
				for _, subscribeHash := range missingSubscriptions {
					client.SubscriptionDel(subscribeHash)
				}
				future.Reject(err)
				return
			}
			options := SafeValue(this.Options, "ws", make(map[string]any))
			cost := SafeValue(options, "cost", 1)
			if message != nil {
				if this.EnableRateLimit && client.Throttle != nil {
					// add cost here |
					//               |
					//               V
					if throttleFunc, ok := client.Throttle.(func(any) error); ok {
						if err := throttleFunc(cost); err != nil {
							client.OnError(err)
						}
					}
				}
				if err := (<-client.SendAsync(message)).Err; err != nil {
					for _, subscribeHash := range missingSubscriptions {
						client.SubscriptionDel(subscribeHash)
					}
					future.Reject(err)
				}
			}
		}()
	}
	return future.Await()
}

// WatchMap is Watch for a subscription whose resolved value the caller reads as a dictionary: the
// coercion the generated send used to inline at every call site is applied here once.
func (this *BaseExchange) WatchMap(args ...any) <-chan AsyncResult[map[string]any] {
	return watchResolvedMap(this.Watch(args...))
}

func (this *BaseExchange) WatchMultipleMap(args ...any) <-chan AsyncResult[map[string]any] {
	return watchResolvedMap(this.WatchMultiple(args...))
}

// WatchList and WatchMultipleList are the list-valued twins of the two above.
func (this *BaseExchange) WatchList(args ...any) <-chan AsyncResult[[]any] {
	return watchResolvedList(this.Watch(args...))
}

func (this *BaseExchange) WatchMultipleList(args ...any) <-chan AsyncResult[[]any] {
	return watchResolvedList(this.WatchMultiple(args...))
}

// resolvedMapValue is the coercion a dictionary-valued ws core applied at its send: a map passes,
// an absent value stays absent, any other shape is the same error.
func resolvedMapValue(value any) map[string]any {
	switch v := value.(type) {
	case map[string]any:
		return v
	case nil:
		return nil
	default:
		panic(ExchangeError("resolved value is not map[string]any"))
	}
}

func resolvedListValue(value any) []any {
	switch v := value.(type) {
	case []any:
		return v
	case IArrayCache:
		return v.ToArray()
	case nil:
		return nil
	default:
		panic(ExchangeError("resolved value is not []any"))
	}
}

// watchResolvedMap narrows a watch result to the shape its core declares; a wrong shape reaches the
// receiver as the Err the core would have panicked with (ReturnPanicError keeps the semantics).
func watchResolvedMap(in <-chan AsyncResult[any]) <-chan AsyncResult[map[string]any] {
	out := make(chan AsyncResult[map[string]any], 1)
	go func() {
		defer close(out)
		defer ReturnPanicError(out)
		if r, ok := <-in; ok {
			out <- AsyncResult[map[string]any]{Value: resolvedMapValue(r.Value), Err: r.Err}
		}
	}()
	return out
}

func watchResolvedList(in <-chan AsyncResult[any]) <-chan AsyncResult[[]any] {
	out := make(chan AsyncResult[[]any], 1)
	go func() {
		defer close(out)
		defer ReturnPanicError(out)
		if r, ok := <-in; ok {
			out <- AsyncResult[[]any]{Value: resolvedListValue(r.Value), Err: r.Err}
		}
	}()
	return out
}

// Spawn starts an async call on its own goroutine and hands back a *Future.
// The goroutine is the root of its stack, so every panic is recovered here and rejects the
// Future with the error value ("break" resolves nil); a failed outcome rejects with its Err.
func (this *BaseExchange) Spawn(method any, args ...any) *Future {
	future := NewFuture()

	go func() {
		defer func() {
			if r := recover(); r != nil {
				if r == "break" {
					// transpiler loop-control marker, not a failure, mirrors ReturnPanicError
					future.Resolve(nil)
					return
				}
				future.Reject(RecoveredError(r))
			}
		}()
		// a void or synchronous callee returns no channel: its value (nil included) passes through;
		// a typed-nil channel is "nothing to await" rather than a receive that blocks forever
		var response any
		var failure error
		switch awaited := CallDynamically(method, args...).(type) {
		case <-chan AsyncResult[any]:
			if awaited != nil {
				r := <-awaited
				response, failure = r.Value, r.Err
			}
		case chan AsyncResult[any]:
			if awaited != nil {
				r := <-awaited
				response, failure = r.Value, r.Err
			}
		case *Future:
			if awaited != nil {
				r := <-awaited.Await()
				response, failure = r.Value, r.Err
			}
		default:
			// typed cores (<-chan EndpointResult[T]) yield their untyped payload and failure
			if v := reflect.ValueOf(awaited); v.Kind() == reflect.Chan && !v.IsNil() {
				if val, ok := v.Recv(); ok {
					response = val.Interface()
					if outcome, isOutcome := response.(UntypedOutcome); isOutcome {
						response, failure = outcome.Untyped(), outcome.Failure()
					}
				}
			} else if v.Kind() != reflect.Chan {
				response = awaited
			}
			// a typed-nil channel (e.g. LoadOrderBookAsync) is nothing to await: resolve nil
		}
		if failure != nil {
			future.Reject(failure)
		} else if err, ok := response.(error); ok {
			future.Reject(err)
		} else {
			future.Resolve(response)
		}
	}()
	return future
}

func (this *BaseExchange) Delay(timeout any, method any, args ...any) {
	var timeoutMs int64
	// generated callers may pass a typed pointer (SafeInteger's *int64); nil means no delay
	switch v := derefScalar(timeout).(type) {
	case nil:
		timeoutMs = 0
	case int:
		timeoutMs = int64(v)
	case int64:
		timeoutMs = v
	default:
		panic(fmt.Sprintf("timeout must be int or int64, got %T", timeout))
	}
	time.AfterFunc(time.Duration(timeoutMs)*time.Millisecond, func() {
		this.Spawn(method, args...)
	})
}

// LoadOrderBook lives on *Exchange (not *BaseExchange): it calls FetchRestOrderBookSafe, one of the
// 62 symbol-based methods that hang off *Exchange. Only regular WS venues (whose core embeds Exchange)
// use it; prediction venues embed BaseExchange and never call it.
// synchronous: it returns a nil channel (nothing to await, Spawn resolves nil); failures panic into Spawn
func (this *Exchange) LoadOrderBookAsync(client ClientInterface, messageHash string, symbol any, optionalArgs ...any) <-chan AsyncResult[bool] {
	// generated callers pass *string symbol (and *int64 limit); unwrap symbol before map lookup
	symbol = derefScalar(symbol)
	limit := GetArg(optionalArgs, 0, nil)
	params := GetArg(optionalArgs, 1, map[string]any{})
	maxRetries := this.HandleOption("watchOrderBook", "snapshotMaxRetries", 3)
	tries := 0
	symbolKey, _ := symbol.(string)
	if stored, exists := this.Orderbooks.Load(symbolKey); exists {
		for tries < maxRetries.(int) {
			fetched := <-this.FetchRestOrderBookSafeAsync(symbolKey, limit, params)
			if fetched.Err != nil {
				panic(fetched.Err)
			}
			orderBook := StructBox(fetched.Value, OrderBookToMap)
			if this.ApplyOrderBookSnapshot(stored, orderBook) {
				client.Resolve(stored, messageHash)
				return nil
			}
			tries++
		}
		errorMsg := fmt.Sprintf("%s nonce is behind the cache after %v tries.", this.Id, maxRetries)
		err := ExchangeError(errorMsg)
		client.Reject(err, messageHash)
		// close the dropped connection, otherwise its read and ping loops keep running
		if client.GetError() == nil {
			client.SetError(fmt.Errorf("%v", err))
		}
		if wsClient, ok := client.(*WSClient); ok {
			wsClient.Close()
		}
		this.wsClientDeleteIfSame(client.GetUrl(), client)
		// clear the orderbook and its cache - issue https://github.com/ccxt/ccxt/issues/26753 (parity with the other ports, see #29399)
		this.Orderbooks.Store(symbolKey, this.OrderBook())
	} else {
		client.Reject(ExchangeError(this.Id+" loadOrderBook() orderbook is not initiated"), messageHash)
		return nil
	}
	// TODO: don't know where this fits
	// catch (e) {
	// 	client.reject (e, messageHash);
	// 	await this.loadOrderBook (client, messageHash, symbol, limit, params);
	// }
	return nil
}

func (this *BaseExchange) Close(cleanInstanceData ...any) []error {
	// a derived exchange stops its own background loops here (e.g. scheduled keep-alive requests);
	// dispatched through Itf so the derived override runs, not the BaseExchange no-op
	if derived, ok := this.Itf.(interface{ BeforeClose() any }); ok {
		derived.BeforeClose()
	} else {
		this.BeforeClose()
	}
	// ##### language-specific cleanup of WS & REST resources #####
	// [WS]
	// every registered client is closed and the registry is cleared
	clients := this.wsClientDrain()
	errs := make([]error, 0)
	for _, c := range clients {
		if future := c.Close(); future != nil {
			if errVal := (<-future.Await()).Err; errVal != nil {
				errs = append(errs, errVal)
			}

			userClosedError := ExchangeClosedByUser()
			c.OnError(userClosedError)
		}
	}
	firstArg := GetArg(cleanInstanceData, 0, nil)
	shouldClean, _ := firstArg.(bool)
	if shouldClean {
		this.CleanWsData()
	}
	// [REST]
	if shouldClean {
		this.CleanRestData()
	}
	return errs
}

// ---------------- Connection lifecycle helpers ----------------

func CallDynamically(fn any, args ...any) any {
	v := reflect.ValueOf(fn)
	in := make([]reflect.Value, len(args))
	for i, a := range args {
		r := reflect.ValueOf(a)
		if !r.IsValid() {
			r = reflect.Zero(reflect.TypeOf((*any)(nil)).Elem())
		}
		in[i] = r
	}
	out := v.Call(in)
	if len(out) > 0 {
		return out[0].Interface()
	}
	return nil
}

func (this *BaseExchange) Crc32(str any, signed2 bool) int64 {
	// signed := false
	// if len(signed2) > 0 {
	// 	if b, ok := signed2[0].(bool); ok {
	// 		signed = b
	// 	}
	// }
	return Crc32(str.(string), signed2)
}

func (this *BaseExchange) IsBinaryMessage(message any) bool {
	if _, ok := message.([]byte); ok {
		return true
	}
	return false
}

// MEXC PushDataV3ApiWrapper. Keys are protobuf field numbers; only the
// wrapper's body is a oneof. Optional scalars retain explicit zero values.
type mexcProtoFields map[uint64]struct {
	name string
	kind int
	sub  mexcProtoFields
}

const (
	pbString = iota + 1
	pbOptString
	pbInt32
	pbOptInt32
	pbInt64
	pbOptInt64
	pbBool
	pbList
	pbBody
)

var (
	mexcLevel  = mexcProtoFields{1: {"price", pbString, nil}, 2: {"quantity", pbString, nil}}
	mexcDepths = mexcProtoFields{
		1: {"asks", pbList, mexcLevel}, 2: {"bids", pbList, mexcLevel},
		3: {"eventType", pbString, nil}, 4: {"version", pbString, nil},
	}
	mexcDeals = mexcProtoFields{
		1: {"deals", pbList, mexcProtoFields{
			1: {"price", pbString, nil}, 2: {"quantity", pbString, nil},
			3: {"tradeType", pbInt32, nil}, 4: {"time", pbInt64, nil},
		}},
		2: {"eventType", pbString, nil},
	}
	mexcBookTicker = mexcProtoFields{
		1: {"bidPrice", pbString, nil}, 2: {"bidQuantity", pbString, nil},
		3: {"askPrice", pbString, nil}, 4: {"askQuantity", pbString, nil},
	}
	mexcMiniTicker = mexcProtoFields{
		1: {"symbol", pbString, nil}, 2: {"price", pbString, nil}, 3: {"rate", pbString, nil},
		4: {"zonedRate", pbString, nil}, 5: {"high", pbString, nil}, 6: {"low", pbString, nil},
		7: {"volume", pbString, nil}, 8: {"quantity", pbString, nil},
		9: {"lastCloseRate", pbString, nil}, 10: {"lastCloseZonedRate", pbString, nil},
		11: {"lastCloseHigh", pbString, nil}, 12: {"lastCloseLow", pbString, nil},
	}
	mexcPushData = mexcProtoFields{
		1: {"channel", pbString, nil}, 3: {"symbol", pbOptString, nil}, 4: {"symbolId", pbOptString, nil},
		5: {"createTime", pbOptInt64, nil}, 6: {"sendTime", pbOptInt64, nil},
		301: {"publicDeals", pbBody, mexcDeals},
		302: {"publicIncreaseDepths", pbBody, mexcDepths},
		303: {"publicLimitDepths", pbBody, mexcDepths},
		304: {"privateOrders", pbBody, mexcProtoFields{
			1: {"id", pbString, nil}, 2: {"clientId", pbString, nil}, 3: {"price", pbString, nil},
			4: {"quantity", pbString, nil}, 5: {"amount", pbString, nil}, 6: {"avgPrice", pbString, nil},
			7: {"orderType", pbInt32, nil}, 8: {"tradeType", pbInt32, nil}, 9: {"isMaker", pbBool, nil},
			10: {"remainAmount", pbString, nil}, 11: {"remainQuantity", pbString, nil},
			12: {"lastDealQuantity", pbOptString, nil}, 13: {"cumulativeQuantity", pbString, nil},
			14: {"cumulativeAmount", pbString, nil}, 15: {"status", pbInt32, nil}, 16: {"createTime", pbInt64, nil},
			17: {"market", pbOptString, nil}, 18: {"triggerType", pbOptInt32, nil},
			19: {"triggerPrice", pbOptString, nil}, 20: {"state", pbOptInt32, nil}, 21: {"ocoId", pbOptString, nil},
			22: {"routeFactor", pbOptString, nil}, 23: {"symbolId", pbOptString, nil}, 24: {"marketId", pbOptString, nil},
			25: {"marketCurrencyId", pbOptString, nil}, 26: {"currencyId", pbOptString, nil},
		}},
		305: {"publicBookTicker", pbBody, mexcBookTicker},
		306: {"privateDeals", pbBody, mexcProtoFields{
			1: {"price", pbString, nil}, 2: {"quantity", pbString, nil}, 3: {"amount", pbString, nil},
			4: {"tradeType", pbInt32, nil}, 5: {"isMaker", pbBool, nil}, 6: {"isSelfTrade", pbBool, nil},
			7: {"tradeId", pbString, nil}, 8: {"clientOrderId", pbString, nil}, 9: {"orderId", pbString, nil},
			10: {"feeAmount", pbString, nil}, 11: {"feeCurrency", pbString, nil}, 12: {"time", pbInt64, nil},
		}},
		307: {"privateAccount", pbBody, mexcProtoFields{
			1: {"vcoinName", pbString, nil}, 2: {"coinId", pbString, nil}, 3: {"balanceAmount", pbString, nil},
			4: {"balanceAmountChange", pbString, nil}, 5: {"frozenAmount", pbString, nil},
			6: {"frozenAmountChange", pbString, nil}, 7: {"type", pbString, nil}, 8: {"time", pbInt64, nil},
		}},
		308: {"publicSpotKline", pbBody, mexcProtoFields{
			1: {"interval", pbString, nil}, 2: {"windowStart", pbInt64, nil}, 3: {"openingPrice", pbString, nil},
			4: {"closingPrice", pbString, nil}, 5: {"highestPrice", pbString, nil}, 6: {"lowestPrice", pbString, nil},
			7: {"volume", pbString, nil}, 8: {"amount", pbString, nil}, 9: {"windowEnd", pbInt64, nil},
		}},
		309: {"publicMiniTicker", pbBody, mexcMiniTicker},
		310: {"publicMiniTickers", pbBody, mexcProtoFields{1: {"items", pbList, mexcMiniTicker}}},
		311: {"publicBookTickerBatch", pbBody, mexcProtoFields{1: {"items", pbList, mexcBookTicker}}},
		312: {"publicIncreaseDepthsBatch", pbBody, mexcProtoFields{
			1: {"items", pbList, mexcDepths}, 2: {"eventType", pbString, nil},
		}},
		313: {"publicAggreDepths", pbBody, mexcProtoFields{
			1: {"asks", pbList, mexcLevel}, 2: {"bids", pbList, mexcLevel}, 3: {"eventType", pbString, nil},
			4: {"fromVersion", pbString, nil}, 5: {"toVersion", pbString, nil},
		}},
		314: {"publicAggreDeals", pbBody, mexcDeals},
		315: {"publicAggreBookTicker", pbBody, mexcBookTicker},
	}
)

type mexcProtoReader []byte

func (r *mexcProtoReader) varint() uint64 {
	v, n := binary.Uvarint(*r)
	if n <= 0 {
		panic("failed to unmarshal proto message: invalid varint")
	}
	*r = (*r)[n:]
	return v
}

func (r *mexcProtoReader) take(n uint64) mexcProtoReader {
	if n > uint64(len(*r)) {
		panic("failed to unmarshal proto message: truncated field")
	}
	b := (*r)[:n]
	*r = (*r)[n:]
	return b
}

// Match the old protojson -> JSON map: decimal strings for int64, float64
// for int32, and omitted defaults unless a scalar has explicit presence.
func (r mexcProtoReader) decode(fields mexcProtoFields, dst map[string]any) map[string]any {
	if dst == nil {
		dst = make(map[string]any)
	}
	var body string
	for len(r) > 0 {
		tag := r.varint()
		if tag < 8 || tag > math.MaxUint32 {
			panic("failed to unmarshal proto message: invalid tag")
		}
		f := fields[tag>>3]
		var value any
		switch tag & 7 {
		case 0:
			n := r.varint()
			switch f.kind {
			case pbInt32, pbOptInt32:
				if int32(n) != 0 || f.kind == pbOptInt32 {
					value = float64(int32(n))
				}
			case pbInt64, pbOptInt64:
				if n != 0 || f.kind == pbOptInt64 {
					value = strconv.FormatInt(int64(n), 10)
				}
			case pbBool:
				if n != 0 {
					value = true
				}
			default:
				continue
			}
		case 2:
			b := r.take(r.varint())
			switch f.kind {
			case pbString, pbOptString:
				if !utf8.Valid(b) {
					panic("failed to unmarshal proto message: invalid UTF-8")
				}
				if len(b) != 0 || f.kind == pbOptString {
					value = string(b)
				}
			case pbList:
				items, _ := dst[f.name].([]any)
				value = append(items, b.decode(f.sub, nil))
			case pbBody:
				if body != "" && body != f.name {
					delete(dst, body)
				}
				body = f.name
				previous, _ := dst[body].(map[string]any)
				value = b.decode(f.sub, previous)
			default:
				continue
			}
		case 1:
			r.take(8)
			continue
		case 5:
			r.take(4)
			continue
		default:
			panic("failed to unmarshal proto message: invalid wire type")
		}
		if value == nil {
			delete(dst, f.name)
		} else {
			dst[f.name] = value
		}
	}
	return dst
}

func (this *BaseExchange) DecodeProtoMsg(message any) map[string]any {
	return mexcProtoReader(message.([]byte)).decode(mexcPushData, nil)
}

func (this *BaseExchange) Uuid5(namespace any, name any) string {
	return ""
}

// FetchOutcome is a default stub so every exchange satisfies IDerivedExchange.
// Prediction exchanges override it (kalshi resolves a single outcome on demand).
func (this *BaseExchange) FetchOutcomeAsync(outcomeSymbol string) <-chan AsyncResult[PredictionOutcome] {
	ch := make(chan AsyncResult[PredictionOutcome])
	go func() {
		defer close(ch)
		defer ReturnPanicError(ch)
		_ = outcomeSymbol
		panic(NotSupported(this.Id + " fetchOutcome() is not supported yet"))
	}()
	return ch
}

// FetchOutcomes is a default stub so every exchange satisfies IDerivedExchange.
// The prediction base provides the real fallback (a per-outcome fetchOutcome loop) and
// kalshi/polymarket override it with batched by-id requests.
func (this *BaseExchange) FetchOutcomesAsync(outcomeSymbols []string) <-chan AsyncResult[map[string]PredictionOutcome] {
	ch := make(chan AsyncResult[map[string]PredictionOutcome])
	go func() {
		defer close(ch)
		defer ReturnPanicError(ch)
		_ = outcomeSymbols
		panic(NotSupported(this.Id + " fetchOutcomes() is not supported yet"))
	}()
	return ch
}

// SignEvmTransaction is a default stub so every exchange satisfies IDerivedExchange.
// EVM prediction exchanges (limitless, myriad) override it — it needs the noble crypto imports.
func (this *BaseExchange) SignEvmTransaction(tx map[string]any, privateKey string) string {
	_ = tx
	_ = privateKey
	panic(NotSupported(this.Id + " signEvmTransaction() is not supported yet"))
}

// FetchEvents is a default stub so every exchange satisfies IDerivedExchange.
// Prediction exchanges (PredictionExchange and its derivatives) override it.
func (this *BaseExchange) FetchEventsAsync(optionalArgs ...any) <-chan AsyncResult[[]PredictionEvent] {
	ch := make(chan AsyncResult[[]PredictionEvent])
	go func() {
		defer close(ch)
		defer ReturnPanicError(ch)
		queries := GetArg(optionalArgs, 0, nil)
		_ = queries
		params := GetArg(optionalArgs, 1, map[string]any{})
		_ = params
		panic(NotSupported(this.Id + " fetchEvents() is not supported yet"))
	}()
	return ch
}

// ############ Requests data ############

// ConcurrentListForRequests keeps the fetch history on one owner goroutine: a write
// is handed over as a request and a read is answered by that goroutine, so items is
// only touched in own() and no caller takes a lock.
type ConcurrentListForRequests struct {
	requests chan fetchCacheRequest
}

// fetchCacheRequest is one access handed to the owner: a write carries the item and
// the cap, a read carries a reply channel.
type fetchCacheRequest struct {
	item  map[string]any
	limit int
	read  bool
	reply chan []map[string]any
}

func NewConcurrentListForRequests() *ConcurrentListForRequests {
	list := &ConcurrentListForRequests{requests: make(chan fetchCacheRequest)}
	go list.own()
	return list
}

// own is the only place items is read or written.
func (list *ConcurrentListForRequests) own() {
	items := []map[string]any{}
	for request := range list.requests {
		if !request.read {
			items = append(items, request.item)
			if request.limit > 0 && len(items) > request.limit {
				items = items[1:] // drop the oldest, the cache is capped
			}
			continue
		}
		snapshot := make([]map[string]any, len(items))
		copy(snapshot, items)
		request.reply <- snapshot
	}
}

// Add hands one item to the owner; the send returns once the owner has received it,
// so a read issued afterwards from this goroutine sees it.
func (list *ConcurrentListForRequests) Add(item map[string]any, limit int) {
	list.requests <- fetchCacheRequest{item: item, limit: limit}
}

func (list *ConcurrentListForRequests) GetAll() []map[string]any {
	reply := make(chan []map[string]any, 1)
	list.requests <- fetchCacheRequest{read: true, reply: reply}
	return <-reply
}

func (e *BaseExchange) AddFetchCache(item map[string]any) {
	e.FetchHistoryCache.Add(item, e.FetchHistoryCacheSize)
}
func (e *BaseExchange) GetFetchCache() []map[string]any {
	return e.FetchHistoryCache.GetAll()
}

// #########################################

// wsBackoffBook counts the reconnect attempts of every url. Connections of different urls
// reconnect from their own goroutines, so the count is read and advanced under one lock.
type wsBackoffBook struct {
	mu    sync.Mutex
	state map[string][2]int64 // url -> attempts, lastAttempt
}

// nextAttempt answers how many attempts were made before this one and records this one
func (this *wsBackoffBook) nextAttempt(url string, now int64, stableAfter int64) int64 {
	this.mu.Lock()
	defer this.mu.Unlock()
	if this.state == nil {
		this.state = map[string][2]int64{}
	}
	state := this.state[url]
	attempts, lastAttempt := state[0], state[1]
	if lastAttempt > 0 && (now-lastAttempt) > stableAfter {
		attempts = 0 // the previous connection was healthy long enough, start fresh
	}
	this.state[url] = [2]int64{attempts + 1, now}
	return attempts
}

// CalculateWsBackoffDelay implements exponential reconnect backoff with rng-free jitter,
// mirroring ts/src/base/Exchange.ts calculateWsBackoffDelay, see https://github.com/ccxt/ccxt/issues/23525
func (this *BaseExchange) CalculateWsBackoffDelay(url string) int {
	wsOptions := SafeValue(this.Options, "ws", map[string]interface{}{})
	backoff := SafeValue(wsOptions, "backoff", map[string]interface{}{})
	base := *this.SafeInteger(backoff, "base", 1000)
	factor := *this.SafeInteger(backoff, "factor", 2)
	maxDelay := *this.SafeInteger(backoff, "max", 60000)
	stableAfter := *this.SafeInteger(backoff, "stableAfter", 30000)
	now := this.Milliseconds()
	attempts := this.wsBackoffState.nextAttempt(url, now, stableAfter)
	if attempts == 0 {
		return 0 // first dial or recovered, connect immediately
	}
	delay := base
	capped := attempts
	if capped > 20 {
		capped = 20 // overflow guard
	}
	for i := int64(1); i < capped; i++ {
		delay = delay * factor
	}
	jitterMillis := now % 1000                                               // rng-free jitter
	jittered := int64(float64(delay) * (0.8 + float64(jitterMillis)/2500.0)) // 0.8x .. 1.2x
	if jittered > maxDelay {
		jittered = maxDelay // the ceiling holds regardless of jitter
	}
	return int(jittered)
}

// auxTables holds the base/quote currency tables, the transactions cache and the
// reflection method table that used to be concurrent maps. One owner goroutine applies
// every edit to a copy and publishes it, so a reader only ever sees a complete table.
type auxTables struct {
	baseCurrencies  map[string]any
	quoteCurrencies map[string]any
	transactions    map[string]any
	methods         map[string]any
	methodsItf      any
}

// auxTablesRequest is one access handed to the owner: edit runs on a fresh copy, read on
// the published one, so no edit is ever half-visible.
type auxTablesRequest struct {
	edit  func(*auxTables) any
	read  func(*auxTables) any
	reply chan any
}

func auxTablesNext(current *auxTables) *auxTables {
	next := &auxTables{}
	*next = *current
	return next
}

func (this *BaseExchange) auxTablesChannel() chan auxTablesRequest {
	if this.auxTablesRequests == nil {
		this.startOwners()
	}
	return this.auxTablesRequests
}

func (this *BaseExchange) ownAuxTables(requests <-chan auxTablesRequest) {
	current := &auxTables{}
	for request := range requests {
		if request.edit == nil {
			request.reply <- request.read(current)
			continue
		}
		next := auxTablesNext(current)
		value := request.edit(next)
		current = next
		request.reply <- value
	}
}

// auxTablesSend is the only way in: the request is queued on the owner and answered
// before it returns, so a completed write is visible to the next read.
func (this *BaseExchange) auxTablesSend(request auxTablesRequest) any {
	request.reply = make(chan any, 1)
	this.auxTablesChannel() <- request
	return <-request.reply
}

func (this *BaseExchange) auxTablesRead(read func(*auxTables) any) any {
	return this.auxTablesSend(auxTablesRequest{read: read})
}

func (this *BaseExchange) auxTablesEdit(edit func(*auxTables) any) any {
	return this.auxTablesSend(auxTablesRequest{edit: edit})
}

// the table is handed to the owner, which then holds the only copy of record
func (this *BaseExchange) publishAuxTable(slot func(*auxTables, map[string]any), table map[string]any) {
	this.auxTablesEdit(func(next *auxTables) any {
		slot(next, table)
		return nil
	})
}

func (this *BaseExchange) PublishBaseCurrencies(table map[string]any) {
	this.publishAuxTable(func(next *auxTables, published map[string]any) { next.baseCurrencies = published }, table)
}

func (this *BaseExchange) PublishQuoteCurrencies(table map[string]any) {
	this.publishAuxTable(func(next *auxTables, published map[string]any) { next.quoteCurrencies = published }, table)
}

func (this *BaseExchange) PublishTransactions(table map[string]any) {
	this.publishAuxTable(func(next *auxTables, published map[string]any) { next.transactions = published }, table)
}

// auxTablesMap reads one published table; the owner never edits a published table in
// place, it publishes a replacement, so the pointer stays valid for its holder.
func (this *BaseExchange) auxTablesMap(read func(*auxTables) map[string]any) map[string]any {
	table, _ := this.auxTablesRead(func(current *auxTables) any { return read(current) }).(map[string]any)
	return table
}

func (this *BaseExchange) BaseCurrenciesTable() map[string]any {
	return this.auxTablesMap(func(current *auxTables) map[string]any { return current.baseCurrencies })
}

func (this *BaseExchange) QuoteCurrenciesTable() map[string]any {
	return this.auxTablesMap(func(current *auxTables) map[string]any { return current.quoteCurrencies })
}

// auxSameItf compares exchange objects; an uncomparable value never matches, so the
// method table is rebuilt instead of trusted.
func auxSameItf(published any, itf any) bool {
	if (published == nil) || (itf == nil) {
		return false
	}
	publishedType := reflect.TypeOf(published)
	return (publishedType == reflect.TypeOf(itf)) && publishedType.Comparable() && (published == itf)
}

// reflectedMethods reads the method set of one exchange object into a lookup table.
func reflectedMethods(itf any) map[string]any {
	baseValue := reflect.ValueOf(itf)
	if !baseValue.IsValid() {
		return map[string]any{}
	}
	baseType := baseValue.Type()
	methods := map[string]any{}

	for i := 0; i < baseType.NumMethod(); i++ {
		method := baseType.Method(i)
		name := method.Name
		cacheKey := fmt.Sprintf("%s", name)

		methodValue := baseValue.MethodByName(name)
		methodType := method.Type

		methods[cacheKey] = map[string]any{
			"method":      method,
			"methodValue": methodValue,
			"methodType":  methodType,
			"numIn":       methodType.NumIn(),
			"isVariadic":  methodType.IsVariadic(),
		}
	}
	return methods
}

// methodsFor returns the method table published for itf, building it on the owner the
// first time that object is seen, so no caller can observe a partial table.
func (this *BaseExchange) methodsFor(itf any) map[string]any {
	if itf == nil {
		return nil
	}
	table, _ := this.auxTablesEdit(func(next *auxTables) any {
		if auxSameItf(next.methodsItf, itf) {
			return next.methods
		}
		next.methods = reflectedMethods(itf)
		next.methodsItf = itf
		return next.methods
	}).(map[string]any)
	return table
}
