package ccxt

// ---------------------------------------------------------------------------
// WS cache ownership
//
// Ohlcvs, Trades, Orderbooks, FundingRates, Balance, Tickers, Bidsasks and
// PositionsByType are outer maps written by WS frame handlers and read by user
// Watch* goroutines. The cache objects inside them are owner-based, but the
// outer map header is not, so two concurrent subscriptions on one instance can
// crash with "concurrent map read and map write". The accessors below own the
// outer maps behind one per-instance RWMutex. Every write copies the outer map
// (and, for the two-level Ohlcvs/Balance caches, the inner dictionary) and swaps
// it in; published maps are immutable, so Get* may return them directly.
//
// Generated code is rewritten by build/go-ws-cache-ownership.ts.
// ---------------------------------------------------------------------------

func wsCacheKey(key any) string {
	return optionKey(key)
}

func cloneMapOf[V any](source map[string]V) map[string]V {
	if source == nil {
		return nil
	}
	copied := make(map[string]V, len(source))
	for k, v := range source {
		copied[k] = v
	}
	return copied
}

// ---- Ohlcvs ----------------------------------------------------------------

func (this *BaseExchange) GetOhlcvs(key any) map[string]any {
	this.wsCacheMu.RLock()
	value := this.Ohlcvs[wsCacheKey(key)]
	this.wsCacheMu.RUnlock()
	return value
}

// GetOhlcvsMapEntry is the comma-ok form of GetOhlcvs.
func (this *BaseExchange) GetOhlcvsMapEntry(key any) (map[string]any, bool) {
	this.wsCacheMu.RLock()
	value, ok := this.Ohlcvs[wsCacheKey(key)]
	this.wsCacheMu.RUnlock()
	return value, ok
}

func (this *BaseExchange) SetOhlcvs(key any, value map[string]any) {
	k := wsCacheKey(key)
	this.wsCacheMu.Lock()
	next := cloneMapOf(this.Ohlcvs)
	if next == nil {
		next = map[string]map[string]any{}
	}
	next[k] = cloneStringAnyMap(value)
	this.Ohlcvs = next
	this.wsCacheMu.Unlock()
}

func (this *BaseExchange) SetOhlcvsEntry(key any, subKey any, value any) {
	k := wsCacheKey(key)
	sk := wsCacheKey(subKey)
	this.wsCacheMu.Lock()
	next := cloneMapOf(this.Ohlcvs)
	if next == nil {
		next = map[string]map[string]any{}
	}
	nested := cloneStringAnyMap(next[k])
	if nested == nil {
		nested = map[string]any{}
	}
	nested[sk] = derefScalar(value)
	next[k] = nested
	this.Ohlcvs = next
	this.wsCacheMu.Unlock()
}

func (this *BaseExchange) GetOhlcvsEntry(key any, subKey any) any {
	k := wsCacheKey(key)
	sk := wsCacheKey(subKey)
	this.wsCacheMu.RLock()
	value := derefScalar(this.Ohlcvs[k][sk])
	this.wsCacheMu.RUnlock()
	return value
}

func (this *BaseExchange) DeleteOhlcvs(key any) {
	k := wsCacheKey(key)
	this.wsCacheMu.Lock()
	if _, exists := this.Ohlcvs[k]; exists {
		next := cloneMapOf(this.Ohlcvs)
		delete(next, k)
		this.Ohlcvs = next
	}
	this.wsCacheMu.Unlock()
}

func (this *BaseExchange) DeleteOhlcvsEntry(key any, subKey any) {
	k := wsCacheKey(key)
	sk := wsCacheKey(subKey)
	this.wsCacheMu.Lock()
	if nested, exists := this.Ohlcvs[k]; exists {
		if _, ok := nested[sk]; ok {
			next := cloneMapOf(this.Ohlcvs)
			copied := cloneStringAnyMap(nested)
			delete(copied, sk)
			next[k] = copied
			this.Ohlcvs = next
		}
	}
	this.wsCacheMu.Unlock()
}

func (this *BaseExchange) OhlcvsSnapshot() map[string]map[string]any {
	this.wsCacheMu.RLock()
	snapshot := cloneMapOf(this.Ohlcvs)
	this.wsCacheMu.RUnlock()
	return snapshot
}

func (this *BaseExchange) ReplaceOhlcvs(value map[string]map[string]any) {
	this.wsCacheMu.Lock()
	this.Ohlcvs = cloneMapOf(value)
	this.wsCacheMu.Unlock()
}

// ---- Trades ----------------------------------------------------------------

func (this *BaseExchange) GetTrades(key any) WsArrayCache {
	this.wsCacheMu.RLock()
	value := this.Trades[wsCacheKey(key)]
	this.wsCacheMu.RUnlock()
	return value
}

// GetTradesMapEntry is the comma-ok form of GetTrades.
func (this *BaseExchange) GetTradesMapEntry(key any) (WsArrayCache, bool) {
	this.wsCacheMu.RLock()
	value, ok := this.Trades[wsCacheKey(key)]
	this.wsCacheMu.RUnlock()
	return value, ok
}

func (this *BaseExchange) SetTrades(key any, value WsArrayCache) {
	k := wsCacheKey(key)
	this.wsCacheMu.Lock()
	next := cloneMapOf(this.Trades)
	if next == nil {
		next = map[string]WsArrayCache{}
	}
	next[k] = value
	this.Trades = next
	this.wsCacheMu.Unlock()
}

func (this *BaseExchange) DeleteTrades(key any) {
	k := wsCacheKey(key)
	this.wsCacheMu.Lock()
	if _, exists := this.Trades[k]; exists {
		next := cloneMapOf(this.Trades)
		delete(next, k)
		this.Trades = next
	}
	this.wsCacheMu.Unlock()
}

func (this *BaseExchange) TradesSnapshot() map[string]WsArrayCache {
	this.wsCacheMu.RLock()
	snapshot := cloneMapOf(this.Trades)
	this.wsCacheMu.RUnlock()
	return snapshot
}

func (this *BaseExchange) ReplaceTrades(value map[string]WsArrayCache) {
	this.wsCacheMu.Lock()
	this.Trades = cloneMapOf(value)
	this.wsCacheMu.Unlock()
}

// ---- Orderbooks ------------------------------------------------------------

func (this *BaseExchange) GetOrderbook(key any) OrderBookInterface {
	this.wsCacheMu.RLock()
	value := this.Orderbooks[wsCacheKey(key)]
	this.wsCacheMu.RUnlock()
	return value
}

// GetOrderbookMapEntry is the comma-ok form of GetOrderbook.
func (this *BaseExchange) GetOrderbookMapEntry(key any) (OrderBookInterface, bool) {
	this.wsCacheMu.RLock()
	value, ok := this.Orderbooks[wsCacheKey(key)]
	this.wsCacheMu.RUnlock()
	return value, ok
}

func (this *BaseExchange) SetOrderbook(key any, value OrderBookInterface) {
	k := wsCacheKey(key)
	this.wsCacheMu.Lock()
	next := cloneMapOf(this.Orderbooks)
	if next == nil {
		next = map[string]OrderBookInterface{}
	}
	next[k] = value
	this.Orderbooks = next
	this.wsCacheMu.Unlock()
}

func (this *BaseExchange) DeleteOrderbook(key any) {
	k := wsCacheKey(key)
	this.wsCacheMu.Lock()
	if _, exists := this.Orderbooks[k]; exists {
		next := cloneMapOf(this.Orderbooks)
		delete(next, k)
		this.Orderbooks = next
	}
	this.wsCacheMu.Unlock()
}

func (this *BaseExchange) OrderbooksSnapshot() map[string]OrderBookInterface {
	this.wsCacheMu.RLock()
	snapshot := cloneMapOf(this.Orderbooks)
	this.wsCacheMu.RUnlock()
	return snapshot
}

func (this *BaseExchange) ReplaceOrderbooks(value map[string]OrderBookInterface) {
	this.wsCacheMu.Lock()
	this.Orderbooks = cloneMapOf(value)
	this.wsCacheMu.Unlock()
}

// ---- FundingRates ----------------------------------------------------------

func (this *BaseExchange) GetFundingRate(key any) any {
	this.wsCacheMu.RLock()
	value := this.FundingRates[wsCacheKey(key)]
	this.wsCacheMu.RUnlock()
	return value
}

// GetFundingRateMapEntry is the comma-ok form of GetFundingRate.
func (this *BaseExchange) GetFundingRateMapEntry(key any) (any, bool) {
	this.wsCacheMu.RLock()
	value, ok := this.FundingRates[wsCacheKey(key)]
	this.wsCacheMu.RUnlock()
	return value, ok
}

func (this *BaseExchange) SetFundingRate(key any, value any) {
	k := wsCacheKey(key)
	this.wsCacheMu.Lock()
	next := cloneMapOf(this.FundingRates)
	if next == nil {
		next = map[string]any{}
	}
	next[k] = value
	this.FundingRates = next
	this.wsCacheMu.Unlock()
}

func (this *BaseExchange) DeleteFundingRate(key any) {
	k := wsCacheKey(key)
	this.wsCacheMu.Lock()
	if _, exists := this.FundingRates[k]; exists {
		next := cloneMapOf(this.FundingRates)
		delete(next, k)
		this.FundingRates = next
	}
	this.wsCacheMu.Unlock()
}

func (this *BaseExchange) FundingRatesSnapshot() map[string]any {
	this.wsCacheMu.RLock()
	snapshot := cloneMapOf(this.FundingRates)
	this.wsCacheMu.RUnlock()
	return snapshot
}

func (this *BaseExchange) ReplaceFundingRates(value map[string]any) {
	this.wsCacheMu.Lock()
	this.FundingRates = cloneMapOf(value)
	this.wsCacheMu.Unlock()
}

// ---- Balance ---------------------------------------------------------------

func (this *BaseExchange) GetBalance(key any) any {
	this.wsCacheMu.RLock()
	value := this.Balance[wsCacheKey(key)]
	this.wsCacheMu.RUnlock()
	return value
}

// GetBalanceMapEntry is the comma-ok form of GetBalance.
func (this *BaseExchange) GetBalanceMapEntry(key any) (any, bool) {
	this.wsCacheMu.RLock()
	value, ok := this.Balance[wsCacheKey(key)]
	this.wsCacheMu.RUnlock()
	return value, ok
}

func (this *BaseExchange) SetBalance(key any, value any) {
	k := wsCacheKey(key)
	this.wsCacheMu.Lock()
	next := cloneMapOf(this.Balance)
	if next == nil {
		next = map[string]any{}
	}
	if nested, ok := value.(map[string]any); ok {
		next[k] = cloneStringAnyMap(nested)
	} else {
		next[k] = value
	}
	this.Balance = next
	this.wsCacheMu.Unlock()
}

func (this *BaseExchange) SetBalanceEntry(key any, subKey any, value any) {
	k := wsCacheKey(key)
	sk := wsCacheKey(subKey)
	this.wsCacheMu.Lock()
	next := cloneMapOf(this.Balance)
	if next == nil {
		next = map[string]any{}
	}
	nested, _ := next[k].(map[string]any)
	nested = cloneStringAnyMap(nested)
	if nested == nil {
		nested = map[string]any{}
	}
	nested[sk] = derefScalar(value)
	next[k] = nested
	this.Balance = next
	this.wsCacheMu.Unlock()
}

func (this *BaseExchange) GetBalanceEntry(key any, subKey any) any {
	k := wsCacheKey(key)
	sk := wsCacheKey(subKey)
	this.wsCacheMu.RLock()
	nested, _ := this.Balance[k].(map[string]any)
	value := derefScalar(nested[sk])
	this.wsCacheMu.RUnlock()
	return value
}

func (this *BaseExchange) DeleteBalance(key any) {
	k := wsCacheKey(key)
	this.wsCacheMu.Lock()
	if _, exists := this.Balance[k]; exists {
		next := cloneMapOf(this.Balance)
		delete(next, k)
		this.Balance = next
	}
	this.wsCacheMu.Unlock()
}

func (this *BaseExchange) DeleteBalanceEntry(key any, subKey any) {
	k := wsCacheKey(key)
	sk := wsCacheKey(subKey)
	this.wsCacheMu.Lock()
	if current, exists := this.Balance[k]; exists {
		if nested, ok := current.(map[string]any); ok {
			if _, present := nested[sk]; present {
				next := cloneMapOf(this.Balance)
				copied := cloneStringAnyMap(nested)
				delete(copied, sk)
				next[k] = copied
				this.Balance = next
			}
		}
	}
	this.wsCacheMu.Unlock()
}

func (this *BaseExchange) BalanceSnapshot() map[string]any {
	this.wsCacheMu.RLock()
	snapshot := cloneMapOf(this.Balance)
	this.wsCacheMu.RUnlock()
	return snapshot
}

func (this *BaseExchange) ReplaceBalance(value map[string]any) {
	this.wsCacheMu.Lock()
	this.Balance = cloneMapOf(value)
	this.wsCacheMu.Unlock()
}

// ---- Tickers / Bidsasks ----------------------------------------------------

func (this *BaseExchange) GetTicker(key any) Ticker {
	this.wsCacheMu.RLock()
	value := this.Tickers[wsCacheKey(key)]
	this.wsCacheMu.RUnlock()
	return value
}

// GetTickerMapEntry is the comma-ok form of GetTicker.
func (this *BaseExchange) GetTickerMapEntry(key any) (Ticker, bool) {
	this.wsCacheMu.RLock()
	value, ok := this.Tickers[wsCacheKey(key)]
	this.wsCacheMu.RUnlock()
	return value, ok
}

func (this *BaseExchange) SetTicker(key any, value Ticker) {
	k := wsCacheKey(key)
	this.wsCacheMu.Lock()
	next := cloneMapOf(this.Tickers)
	if next == nil {
		next = map[string]Ticker{}
	}
	next[k] = value
	this.Tickers = next
	this.wsCacheMu.Unlock()
}

func (this *BaseExchange) DeleteTicker(key any) {
	k := wsCacheKey(key)
	this.wsCacheMu.Lock()
	if _, exists := this.Tickers[k]; exists {
		next := cloneMapOf(this.Tickers)
		delete(next, k)
		this.Tickers = next
	}
	this.wsCacheMu.Unlock()
}

func (this *BaseExchange) TickersSnapshot() map[string]Ticker {
	this.wsCacheMu.RLock()
	snapshot := cloneMapOf(this.Tickers)
	this.wsCacheMu.RUnlock()
	return snapshot
}

func (this *BaseExchange) ReplaceTickers(value map[string]Ticker) {
	this.wsCacheMu.Lock()
	this.Tickers = cloneMapOf(value)
	this.wsCacheMu.Unlock()
}

func (this *BaseExchange) GetBidsask(key any) Ticker {
	this.wsCacheMu.RLock()
	value := this.Bidsasks[wsCacheKey(key)]
	this.wsCacheMu.RUnlock()
	return value
}

// GetBidsaskMapEntry is the comma-ok form of GetBidsask.
func (this *BaseExchange) GetBidsaskMapEntry(key any) (Ticker, bool) {
	this.wsCacheMu.RLock()
	value, ok := this.Bidsasks[wsCacheKey(key)]
	this.wsCacheMu.RUnlock()
	return value, ok
}

func (this *BaseExchange) SetBidsask(key any, value Ticker) {
	k := wsCacheKey(key)
	this.wsCacheMu.Lock()
	next := cloneMapOf(this.Bidsasks)
	if next == nil {
		next = map[string]Ticker{}
	}
	next[k] = value
	this.Bidsasks = next
	this.wsCacheMu.Unlock()
}

func (this *BaseExchange) DeleteBidsask(key any) {
	k := wsCacheKey(key)
	this.wsCacheMu.Lock()
	if _, exists := this.Bidsasks[k]; exists {
		next := cloneMapOf(this.Bidsasks)
		delete(next, k)
		this.Bidsasks = next
	}
	this.wsCacheMu.Unlock()
}

func (this *BaseExchange) BidsasksSnapshot() map[string]Ticker {
	this.wsCacheMu.RLock()
	snapshot := cloneMapOf(this.Bidsasks)
	this.wsCacheMu.RUnlock()
	return snapshot
}

func (this *BaseExchange) ReplaceBidsasks(value map[string]Ticker) {
	this.wsCacheMu.Lock()
	this.Bidsasks = cloneMapOf(value)
	this.wsCacheMu.Unlock()
}

// ---- PositionsByType -------------------------------------------------------

func (this *BaseExchange) GetPositionCache(key any) WsArrayCache {
	this.wsCacheMu.RLock()
	value := this.PositionsByType[wsCacheKey(key)]
	this.wsCacheMu.RUnlock()
	return value
}

// GetPositionCacheMapEntry is the comma-ok form of GetPositionCache.
func (this *BaseExchange) GetPositionCacheMapEntry(key any) (WsArrayCache, bool) {
	this.wsCacheMu.RLock()
	value, ok := this.PositionsByType[wsCacheKey(key)]
	this.wsCacheMu.RUnlock()
	return value, ok
}

func (this *BaseExchange) SetPositionCache(key any, value WsArrayCache) {
	k := wsCacheKey(key)
	this.wsCacheMu.Lock()
	next := cloneMapOf(this.PositionsByType)
	if next == nil {
		next = map[string]WsArrayCache{}
	}
	next[k] = value
	this.PositionsByType = next
	this.wsCacheMu.Unlock()
}

func (this *BaseExchange) DeletePositionCache(key any) {
	k := wsCacheKey(key)
	this.wsCacheMu.Lock()
	if _, exists := this.PositionsByType[k]; exists {
		next := cloneMapOf(this.PositionsByType)
		delete(next, k)
		this.PositionsByType = next
	}
	this.wsCacheMu.Unlock()
}

func (this *BaseExchange) PositionsByTypeSnapshot() map[string]WsArrayCache {
	this.wsCacheMu.RLock()
	snapshot := cloneMapOf(this.PositionsByType)
	this.wsCacheMu.RUnlock()
	return snapshot
}

func (this *BaseExchange) ReplacePositionsByType(value map[string]WsArrayCache) {
	this.wsCacheMu.Lock()
	this.PositionsByType = cloneMapOf(value)
	this.wsCacheMu.Unlock()
}
func (this *BaseExchange) HasOhlcvs(key any) bool {
	this.wsCacheMu.RLock()
	_, ok := this.Ohlcvs[wsCacheKey(key)]
	this.wsCacheMu.RUnlock()
	return ok
}

func (this *BaseExchange) HasTrades(key any) bool {
	this.wsCacheMu.RLock()
	_, ok := this.Trades[wsCacheKey(key)]
	this.wsCacheMu.RUnlock()
	return ok
}

func (this *BaseExchange) HasOrderbook(key any) bool {
	this.wsCacheMu.RLock()
	_, ok := this.Orderbooks[wsCacheKey(key)]
	this.wsCacheMu.RUnlock()
	return ok
}

func (this *BaseExchange) HasFundingRate(key any) bool {
	this.wsCacheMu.RLock()
	_, ok := this.FundingRates[wsCacheKey(key)]
	this.wsCacheMu.RUnlock()
	return ok
}

func (this *BaseExchange) HasBalance(key any) bool {
	this.wsCacheMu.RLock()
	_, ok := this.Balance[wsCacheKey(key)]
	this.wsCacheMu.RUnlock()
	return ok
}

func (this *BaseExchange) HasTicker(key any) bool {
	this.wsCacheMu.RLock()
	_, ok := this.Tickers[wsCacheKey(key)]
	this.wsCacheMu.RUnlock()
	return ok
}

func (this *BaseExchange) HasBidsask(key any) bool {
	this.wsCacheMu.RLock()
	_, ok := this.Bidsasks[wsCacheKey(key)]
	this.wsCacheMu.RUnlock()
	return ok
}

func (this *BaseExchange) HasPositionCache(key any) bool {
	this.wsCacheMu.RLock()
	_, ok := this.PositionsByType[wsCacheKey(key)]
	this.wsCacheMu.RUnlock()
	return ok
}

func (this *BaseExchange) HasOhlcvsEntry(key any, subKey any) bool {
	this.wsCacheMu.RLock()
	_, ok := this.Ohlcvs[wsCacheKey(key)][wsCacheKey(subKey)]
	this.wsCacheMu.RUnlock()
	return ok
}

func (this *BaseExchange) HasBalanceEntry(key any, subKey any) bool {
	this.wsCacheMu.RLock()
	nested, _ := this.Balance[wsCacheKey(key)].(map[string]any)
	_, ok := nested[wsCacheKey(subKey)]
	this.wsCacheMu.RUnlock()
	return ok
}
