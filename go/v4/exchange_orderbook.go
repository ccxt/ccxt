package ccxt

import (
	"fmt"
	"math"
	"reflect"
	"strings"
	"sync"
)

// type CustomOrderBookProp interface {
// 	cache []any
// }

type OrderBookInterface interface {
	Limit() OrderBookInterface
	Update(snapshot any) any
	Reset(optionalArgs ...any) any
	GetCache() []any
	AppendCache(message map[string]any)
	SetCache(cache any)
	GetNonce() any
	GetAsks() IOrderBookSide
	GetBids() IOrderBookSide
	GetValue(key string, defaultValue any) any
	ToMap() map[string]any
	Copy() OrderBookInterface
	SetTimestamp(timestamp *int64)
	SetDatetime(datetime *string)
	SetNonce(nonce *int64)
	SetSymbol(symbol *string)
	SetMaxTimestamp(maxTimestamp *string)
	ClearNonce()
	ClearTimestamp()
	ClearDatetime()
	Fields() *WsOrderBook
}

// WsOrderBook is safe for concurrent use through its methods: the frame handler, the snapshot
// fetch and the caller's goroutines all hold the same book. mu guards the fields below; the two
// sides synchronize themselves. Reading or writing a field directly (Fields ()) is not guarded.
type WsOrderBook struct {
	mu           sync.RWMutex
	Cache        any            `json:"-"`
	Asks         IOrderBookSide `json:"asks"`
	Bids         IOrderBookSide `json:"bids"`
	Timestamp    *int64         `json:"timestamp"`
	Datetime     any            `json:"datetime"`
	Nonce        *int64         `json:"nonce"`
	Symbol       string         `json:"symbol"`
	MaxTimestamp *string        `json:"maxTimestamp,omitempty"`
	// prediction-market identity (nil for crypto exchanges — omitted from the
	// json form then, matching the js/python/php/c#/java serializations)
	Outcome   any `json:"outcome,omitempty"`
	OutcomeId any `json:"outcomeId,omitempty"`
	Market    any `json:"market,omitempty"`
}

func strOrNil(s string) any {
	if s == "" {
		return nil
	}
	return s
}

func int64OrNil(v *int64) any {
	if v == nil {
		return nil
	}
	return *v
}

func (this *WsOrderBook) ToMap() map[string]any {
	this.mu.RLock()
	defer this.mu.RUnlock()
	result := map[string]any{
		"asks":      this.Asks.GetDataCopy(),
		"bids":      this.Bids.GetDataCopy(),
		"timestamp": int64OrNil(this.Timestamp),
		"datetime":  this.Datetime,
		"nonce":     int64OrNil(this.Nonce),
		"symbol":    strOrNil(this.Symbol),
	}
	// prediction-market identity — only present on prediction books
	if this.Outcome != nil {
		result["outcome"] = this.Outcome
		result["outcomeId"] = this.OutcomeId
		result["market"] = this.Market
	}
	return result
}

func (this *WsOrderBook) GetValue(key string, defaultValue any) any {
	this.mu.RLock()
	defer this.mu.RUnlock()
	switch key {
	case "nonce":
		return int64OrNil(this.Nonce)
	case "cache":
		return this.Cache
	case "asks":
		return this.Asks
	case "bids":
		return this.Bids
	case "timestamp":
		return int64OrNil(this.Timestamp)
	case "datetime":
		return this.Datetime
	case "symbol":
		return this.Symbol
	case "maxTimestamp":
		if this.MaxTimestamp == nil {
			return nil
		}
		return *this.MaxTimestamp
	case "outcome":
		return this.Outcome
	case "outcomeId":
		return this.OutcomeId
	case "market":
		return this.Market
	default:
		return defaultValue
	}
}

func NewWsOrderBook(snapshot any, depth any) *WsOrderBook {
	if depth == nil {
		depth = math.MaxInt32
	}
	if snapshot == nil {
		snapshot = make(map[string]any)
	}
	// Sanitize snapshot to ensure asks and bids are always [][]float64
	asks, bids := getAsksBids(snapshot)
	snapshotMap := snapshot.(map[string]any)
	var timestamp *int64
	var datetime any
	if ts, ok := SafeInt64(snapshotMap, "timestamp", nil).(int64); ok {
		timestamp = &ts
		datetime = Iso8601(ts)
	}

	return &WsOrderBook{
		Cache:     SafeValue(snapshotMap, "cache", []any{}),
		Asks:      NewAsks(asks, depth),
		Bids:      NewBids(bids, depth),
		Timestamp: timestamp,
		Datetime:  datetime,
		Nonce:     SafeInt64Typed(snapshotMap, "nonce"),
		Symbol:    SafeString(snapshotMap, "symbol", "").(string),
	}
}

func (this *WsOrderBook) Limit() OrderBookInterface {
	// Ensure child sides are depth-limited in-place and return the same pointer
	this.Asks.Limit()
	this.Bids.Limit()
	return this
}

func (this *WsOrderBook) Update(snapshot any) any {
	// mirrors the JS base OrderBook.update: bail out only when the incoming
	// snapshot is not newer than the current one, otherwise delegate everything
	// (nonce, timestamp, datetime, symbol) to reset(snapshot) below
	snapshotMap, ok := snapshot.(map[string]any)
	if !ok {
		return this
	}
	// the snapshot nonce may arrive as float64 / json.Number / string: read it as int64;
	// a non-numeric value reads nil and never masquerades as an older nonce
	snapshotNonce := SafeInt64Typed(snapshotMap, "nonce")
	this.mu.Lock()
	defer this.mu.Unlock()
	if snapshotNonce != nil && this.Nonce != nil && *snapshotNonce <= *this.Nonce {
		return this
	}

	return this.reset(snapshot)
}

func (this *WsOrderBook) Reset(optionalArgs ...any) any {
	this.mu.Lock()
	defer this.mu.Unlock()
	return this.reset(GetArg(optionalArgs, 0, nil))
}

// reset is Reset with mu held
func (this *WsOrderBook) reset(snapshot any) any {

	if snapshot == nil {
		snapshot = make(map[string]any)
	}
	asks, bids := resetRows(this.Asks, snapshot)
	snapshotMap := snapshot.(map[string]any)

	for i := range *this.Asks.GetIndex() {
		(*this.Asks.GetIndex())[i] = math.MaxFloat64
	}
	this.Asks.SetData([][]any{})
	this.Asks.SetLen(0)
	for _, ask := range asks {
		this.Asks.StoreArray(ask)
	}

	for i := range *this.Bids.GetIndex() {
		(*this.Bids.GetIndex())[i] = math.MaxFloat64
	}
	this.Bids.SetData([][]any{})
	this.Bids.SetLen(0)
	for _, bid := range bids {
		this.Bids.StoreArray(bid)
	}
	this.Nonce = SafeInt64Typed(snapshotMap, "nonce")
	if ts, ok := SafeInt64(snapshotMap, "timestamp", nil).(int64); ok {
		this.Timestamp = &ts
		this.Datetime = Iso8601(ts)
	} else {
		// the JS base reassigns timestamp/datetime from the snapshot unconditionally,
		// so a snapshot without a timestamp must clear any stale pointer value here
		this.Timestamp = nil
		this.Datetime = nil
	}
	this.Symbol = SafeString(snapshotMap, "symbol", "").(string)
	this.Outcome = SafeString(snapshotMap, "outcome", nil)
	this.OutcomeId = SafeString(snapshotMap, "outcomeId", nil)
	this.Market = SafeString(snapshotMap, "market", nil)

	return this
}

// GetCache returns the buffered deltas; a cache that is not a list reads as an empty (nil) list.
func (this *WsOrderBook) GetCache() []any {
	this.mu.RLock()
	defer this.mu.RUnlock()
	cache, _ := this.Cache.([]any)
	return cache
}

// AppendCache buffers a delta like AppendToArray did; a scalar pointer is stored as its value
// (every reader derefs it), so the cached elements never hold a Go pointer.
func (this *WsOrderBook) AppendCache(message map[string]any) {
	this.mu.Lock()
	defer this.mu.Unlock()
	// a new list every time: a reader that holds the previous one never sees it change
	previous, _ := this.Cache.([]any)
	cache := make([]any, len(previous), len(previous)+1)
	copy(cache, previous)
	this.Cache = append(cache, message)
}

func (this *WsOrderBook) SetCache(cache any) {
	this.mu.Lock()
	defer this.mu.Unlock()
	this.Cache = cache
}

// String returns a formatted string representation of the WsOrderBook struct
func (this *WsOrderBook) String() string {
	this.mu.RLock()
	defer this.mu.RUnlock()
	var result strings.Builder
	result.WriteString("WsOrderBook{")

	if this.Symbol != "" {
		result.WriteString(fmt.Sprintf(" Symbol:%s", this.Symbol))
	}

	if this.Timestamp != nil {
		result.WriteString(fmt.Sprintf(" Timestamp:%d", *this.Timestamp))
	}

	if this.Datetime != nil {
		result.WriteString(fmt.Sprintf(" Datetime:%v", this.Datetime))
	}

	if this.Nonce != nil {
		result.WriteString(fmt.Sprintf(" Nonce:%d", *this.Nonce))
	}

	result.WriteString(fmt.Sprintf(" Cache:%v", this.Cache))

	// Format Asks and Bids properly
	if this.Asks != nil {
		result.WriteString(fmt.Sprintf(" Asks:%s", this.Asks.String()))
	} else {
		result.WriteString(" Asks:nil")
	}

	if this.Bids != nil {
		result.WriteString(fmt.Sprintf(" Bids:%s", this.Bids.String()))
	} else {
		result.WriteString(" Bids:nil")
	}

	result.WriteString("}")
	return result.String()
}

func normalizeToFloat64SliceSlice(value any) [][]float64 {
	raw, ok := value.([]any)
	if !ok {
		return [][]float64{}
	}
	result := make([][]float64, 0, len(raw))
	for _, row := range raw {
		rowArr := listValueToTypedSlice(row)
		if rowArr == nil {
			continue
		}
		result = append(result, parseOrderBookEntryRow(rowArr))
	}
	return result
}

func getAsksBids(snapshot any) ([][]float64, [][]float64) {
	asks := normalizeToFloat64SliceSlice(SafeValue(snapshot, "asks", nil))
	bids := normalizeToFloat64SliceSlice(SafeValue(snapshot, "bids", nil))
	return asks, bids
}

// resetRows shapes the snapshot rows for the side's StoreArray: every row keeps its
// trailing columns (count, id or timestamp) the price/amount normalisation would drop.
func resetRows(side IOrderBookSide, snapshot any) ([]any, []any) {
	toAny := func(rows any) []any {
		v := reflect.ValueOf(rows)
		out := make([]any, v.Len())
		for i := range out {
			out[i] = v.Index(i).Interface()
		}
		return out
	}
	wide := func(rows [][]float64, raw any) []any {
		source := toAnyRows(raw)
		out := make([]any, 0, len(rows))
		for i := range rows {
			row := rows[i]
			if len(row) < 2 {
				continue
			}
			cells := []any{row[0], row[1]}
			if (i < len(source)) && (len(source[i]) > 2) {
				cells = append(cells, source[i][2:]...)
			}
			out = append(out, cells)
		}
		return out
	}
	switch side.(type) {
	case *IndexedOrderBookSide:
		asks, bids := getIndexedAsksBids(snapshot)
		return toAny(asks), toAny(bids)
	case *CountedOrderBookSide:
		asks, bids := getAsksBids(snapshot)
		conv := func(rows [][]float64) []any {
			out := make([]any, len(rows))
			for i, row := range rows {
				r := make([]any, len(row))
				for j, x := range row {
					r[j] = x
				}
				out[i] = r
			}
			return out
		}
		return conv(asks), conv(bids)
	}
	asks, bids := getAsksBids(snapshot)
	return wide(asks, SafeValue(snapshot, "asks", nil)), wide(bids, SafeValue(snapshot, "bids", nil))
}

func toAnyRows(rows any) [][]any {
	items := listValueToTypedSlice(rows)
	if items == nil {
		return [][]any{}
	}
	out := make([][]any, len(items))
	for i, item := range items {
		if cells := listValueToTypedSlice(item); cells != nil {
			out[i] = cells
		}
	}
	return out
}

func getIndexedAsksBids(snapshot any) ([][]any, [][]any) {
	asks := SafeValue(snapshot, "asks", nil)
	bids := SafeValue(snapshot, "bids", nil)
	// normalize the price and size and keep the id as is (3rd value in a bidask delta)
	// so that it can be used as a key in IndexedOrderBookSide
	if asks == nil || bids == nil {
		return [][]any{}, [][]any{}
	}
	// Normalize the price and size
	newAsks := make([][]any, len(asks.([]any)))
	newBids := make([][]any, len(bids.([]any)))
	for i := range asks.([]any) {
		newAsks[i] = []any{
			normalizeNumber(asks.([]any)[i].([]any)[0]),
			normalizeNumber(asks.([]any)[i].([]any)[1]),
			asks.([]any)[i].([]any)[2],
		}
	}
	for i := range bids.([]any) {
		newBids[i] = []any{
			normalizeNumber(bids.([]any)[i].([]any)[0]),
			normalizeNumber(bids.([]any)[i].([]any)[1]),
			bids.([]any)[i].([]any)[2],
		}
	}
	return newAsks, newBids
}

type CountedOrderBook struct {
	*WsOrderBook
}

func NewCountedOrderBook(snapshot any, depth any) *CountedOrderBook {
	if depth == nil {
		depth = math.MaxInt32
	}
	if snapshot == nil {
		snapshot = make(map[string]any)
	}
	// Sanitize snapshot to ensure asks and bids are always [][]float64
	asks, bids := getIndexedAsksBids(snapshot)
	snapshotMap := snapshot.(map[string]any)
	var timestamp *int64
	var datetime any
	if ts, ok := SafeInt64(snapshotMap, "timestamp", nil).(int64); ok {
		timestamp = &ts
		datetime = Iso8601(ts)
	}

	return &CountedOrderBook{
		WsOrderBook: &WsOrderBook{
			Cache:     SafeValue(snapshotMap, "cache", []any{}),
			Asks:      NewCountedAsks(asks, depth),
			Bids:      NewCountedBids(bids, depth),
			Timestamp: timestamp,
			Datetime:  datetime,
			Nonce:     SafeInt64Typed(snapshotMap, "nonce"),
			Symbol:    SafeString(snapshotMap, "symbol", "").(string),
		},
	}
}

func (this *CountedOrderBook) ToMap() map[string]any {
	this.mu.RLock()
	defer this.mu.RUnlock()
	return map[string]any{
		"asks":      this.Asks.GetDataCopy(),
		"bids":      this.Bids.GetDataCopy(),
		"timestamp": int64OrNil(this.Timestamp),
		"datetime":  this.Datetime,
		"nonce":     int64OrNil(this.Nonce),
		"symbol":    strOrNil(this.Symbol),
	}
}

// indexed by order ids (3rd value in a bidask delta)
type IndexedOrderBook struct {
	*WsOrderBook
}

func NewIndexedOrderBook(snapshot any, depth any) *IndexedOrderBook {
	if depth == nil {
		depth = math.MaxInt32
	}
	if snapshot == nil {
		snapshot = make(map[string]any)
	}
	// Sanitize snapshot to ensure asks and bids are always [][]float64
	asks, bids := getIndexedAsksBids(snapshot)
	snapshotMap := snapshot.(map[string]any)
	var timestamp *int64
	var datetime any
	if ts, ok := SafeInt64(snapshotMap, "timestamp", nil).(int64); ok {
		timestamp = &ts
		datetime = Iso8601(ts)
	}

	return &IndexedOrderBook{
		WsOrderBook: &WsOrderBook{
			Cache:     SafeValue(snapshotMap, "cache", []any{}),
			Asks:      NewIndexedAsks(asks, depth),
			Bids:      NewIndexedBids(bids, depth),
			Timestamp: timestamp,
			Datetime:  datetime,
			Nonce:     SafeInt64Typed(snapshotMap, "nonce"),
			Symbol:    SafeString(snapshotMap, "symbol", "").(string),
		},
	}
}

func (this *IndexedOrderBook) ToMap() map[string]any {
	this.mu.RLock()
	defer this.mu.RUnlock()
	return map[string]any{
		"asks":      this.Asks.GetDataCopy(),
		"bids":      this.Bids.GetDataCopy(),
		"timestamp": int64OrNil(this.Timestamp),
		"datetime":  this.Datetime,
		"nonce":     int64OrNil(this.Nonce),
		"symbol":    strOrNil(this.Symbol),
	}
}

func (this *WsOrderBook) Copy() OrderBookInterface {
	this.mu.RLock()
	defer this.mu.RUnlock()
	snapshot := make(map[string]any)
	if this.Outcome != nil {
		snapshot["outcome"] = this.Outcome
		snapshot["outcomeId"] = this.OutcomeId
		snapshot["market"] = this.Market
	} else {
		snapshot["symbol"] = this.Symbol
	}

	// Determine the concrete order-book variant from the side types, because
	// this method's receiver is *WsOrderBook; a *WsOrderBook is never a
	// *CountedOrderBook or *IndexedOrderBook, so interface{}(this).(*X) can
	// never succeed.
	var copy OrderBookInterface
	switch this.Asks.(type) {
	case *CountedOrderBookSide:
		copy = NewCountedOrderBook(snapshot, this.Asks.GetDepth())
	case *IndexedOrderBookSide:
		copy = NewIndexedOrderBook(snapshot, this.Asks.GetDepth())
	default:
		copy = NewWsOrderBook(snapshot, this.Asks.GetDepth())
	}

	var ob *WsOrderBook
	switch typed := copy.(type) {
	case *CountedOrderBook:
		ob = typed.WsOrderBook
	case *IndexedOrderBook:
		ob = typed.WsOrderBook
	case *WsOrderBook:
		ob = typed
	}

	// CopySide acquires each side's read lock internally for the whole
	// duration of the copy, so no concurrent StoreArray/Limit write (which
	// takes the write lock) can race with the map/slice reads here.
	ob.Asks = this.Asks.CopySide()
	ob.Bids = this.Bids.CopySide()
	ob.Nonce = this.Nonce
	ob.Timestamp = this.Timestamp
	ob.Datetime = this.Datetime
	return copy
}

// field setters: a nil pointer is a no-op, like AddElementToObject on a typed-nil Safe* result
func (this *WsOrderBook) SetTimestamp(timestamp *int64) {
	this.mu.Lock()
	defer this.mu.Unlock()
	if timestamp != nil {
		ts := *timestamp
		this.Timestamp = &ts
	}
}

func (this *WsOrderBook) SetDatetime(datetime *string) {
	this.mu.Lock()
	defer this.mu.Unlock()
	if datetime != nil {
		this.Datetime = *datetime
	}
}

func (this *WsOrderBook) SetNonce(nonce *int64) {
	this.mu.Lock()
	defer this.mu.Unlock()
	if nonce != nil {
		n := *nonce
		this.Nonce = &n
	}
}

func (this *WsOrderBook) SetSymbol(symbol *string) {
	this.mu.Lock()
	defer this.mu.Unlock()
	if symbol != nil {
		this.Symbol = *symbol
	}
}

func (this *WsOrderBook) SetMaxTimestamp(maxTimestamp *string) {
	this.mu.Lock()
	defer this.mu.Unlock()
	if maxTimestamp != nil {
		v := *maxTimestamp
		this.MaxTimestamp = &v
	}
}

// Fields exposes the book's own fields (Counted/Indexed books promote it from the embedded *WsOrderBook)
func (this *WsOrderBook) Fields() *WsOrderBook {
	return this
}

// ClearNonce, ClearTimestamp and ClearDatetime are `book['nonce'] = undefined` and its twins
func (this *WsOrderBook) ClearNonce() {
	this.mu.Lock()
	defer this.mu.Unlock()
	this.Nonce = nil
}

func (this *WsOrderBook) ClearTimestamp() {
	this.mu.Lock()
	defer this.mu.Unlock()
	this.Timestamp = nil
}

func (this *WsOrderBook) ClearDatetime() {
	this.mu.Lock()
	defer this.mu.Unlock()
	this.Datetime = nil
}

func (this *WsOrderBook) GetNonce() any {
	this.mu.RLock()
	defer this.mu.RUnlock()
	return int64OrNil(this.Nonce)
}

// GetAsks / GetBids answer the same side GetValue(book, "asks"|"bids") reads
func (this *WsOrderBook) GetAsks() IOrderBookSide {
	return this.Asks
}
func (this *WsOrderBook) GetBids() IOrderBookSide {
	return this.Bids
}

func (this *CountedOrderBook) Limit() OrderBookInterface {
	return this.WsOrderBook.Limit()
}
func (this *CountedOrderBook) Update(snapshot any) any {
	return this.WsOrderBook.Update(snapshot)
}
func (this *CountedOrderBook) Reset(optionalArgs ...any) any {
	return this.WsOrderBook.Reset(optionalArgs...)
}
func (this *CountedOrderBook) GetCache() []any {
	return this.WsOrderBook.GetCache()
}
func (this *CountedOrderBook) AppendCache(message map[string]any) {
	this.WsOrderBook.AppendCache(message)
}
func (this *CountedOrderBook) SetCache(cache any) {
	this.WsOrderBook.SetCache(cache)
}
func (this *CountedOrderBook) GetValue(key string, defaultValue any) any {
	return this.WsOrderBook.GetValue(key, defaultValue)
}
func (this *IndexedOrderBook) Limit() OrderBookInterface {
	return this.WsOrderBook.Limit()
}
func (this *IndexedOrderBook) Update(snapshot any) any {
	return this.WsOrderBook.Update(snapshot)
}
func (this *IndexedOrderBook) Reset(optionalArgs ...any) any {
	return this.WsOrderBook.Reset(optionalArgs...)
}
func (this *IndexedOrderBook) GetCache() []any {
	return this.WsOrderBook.GetCache()
}
func (this *IndexedOrderBook) AppendCache(message map[string]any) {
	this.WsOrderBook.AppendCache(message)
}
func (this *IndexedOrderBook) SetCache(cache any) {
	this.WsOrderBook.SetCache(cache)
}
func (this *IndexedOrderBook) GetValue(key string, defaultValue any) any {
	return this.WsOrderBook.GetValue(key, defaultValue)
}
