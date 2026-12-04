package ccxtpro

import (
	"sync"

	ccxt "github.com/ccxt/ccxt/go/v4"
)

// kucoinOptionsState owns the Kucoin pro client's public-path runtime state.
//
// The generated pro/kucoin.go used to keep this state in the exchange-wide
// Options map: the negotiation cache under Options["urls"], the UTA token
// under Options["utaToken"]/["utaTokenLastUpdate"], and the per-symbol depth
// under Options["orderBookLimits"]. Options is also read by the generic REST
// pipeline (fetch2Body -> HandleOptionIntegerAndParamsNullable -> SafeValue)
// from the negotiation helper's PublicPostBulletPublic goroutine, so writing
// it from negotiateBody while that helper reads it is a data race.
//
// Each pro client now owns one state value guarded by mu. The public path
// never writes Options; the generic pipeline keeps reading an Options map
// that the public path no longer mutates. The base Kucoin private-path writes
// (hf, uta) stay in Options and are out of scope for this fix.
type kucoinOptionsState struct {
	mu sync.Mutex

	// urls is the negotiation cache keyed by connectId ("public", "private",
	// "publicFutures", "privateFutures"). Values are *ccxt.Future. A nil entry
	// marks a token-expired URL and forces the next negotiation.
	urls map[string]any

	// utaToken is the unified-trading-account token and utaTokenLastUpdate the
	// wall-clock millisecond time it was fetched. A nil token means "fetch
	// again"; the last-update stamp is left in place when the token is cleared,
	// matching the generated client's previous behaviour.
	utaToken           *string
	utaTokenLastUpdate int64

	// orderBookLimits records the depth requested per symbol so a changed
	// limit rebuilds the book and an unchanged one reuses it.
	orderBookLimits map[string]any
}

// kucoinSeedOptionsState copies the config-time option values once, before any
// websocket goroutine exists. It does not make Options a runtime store: the
// public path only reads Options through the generic REST pipeline afterwards.
func (this *Kucoin) kucoinSeedOptionsState() {
	state := &this.optionsState
	state.mu.Lock()
	defer state.mu.Unlock()
	if state.urls == nil {
		state.urls = map[string]any{}
	}
	if state.orderBookLimits == nil {
		state.orderBookLimits = map[string]any{}
	}
	if state.utaToken == nil {
		if token := this.SafeString(this.Options, "utaToken"); token != nil {
			state.utaToken = token
		}
	}
	if lastUpdate := this.SafeInteger(this.Options, "utaTokenLastUpdate", 0); lastUpdate != nil {
		state.utaTokenLastUpdate = *lastUpdate
	}
}

// kucoinNegotiationFuture returns the cached negotiation future for connectId,
// creating and caching one with create when absent. A nil cache entry counts
// as absent: the token-expiry path stores nil instead of deleting, so the next
// negotiation starts a fresh helper.
func (this *Kucoin) kucoinNegotiationFuture(connectId string, create func() any) any {
	state := &this.optionsState
	state.mu.Lock()
	defer state.mu.Unlock()
	if state.urls == nil {
		state.urls = map[string]any{}
	}
	if future := state.urls[connectId]; future != nil {
		return future
	}
	future := create()
	state.urls[connectId] = future
	return future
}

// kucoinRejectNegotiationFuture drops the failed future for connectId and
// rejects its waiters, matching the generated helper's catch path.
func (this *Kucoin) kucoinRejectNegotiationFuture(connectId string, reason any) {
	state := &this.optionsState
	state.mu.Lock()
	var future any
	if state.urls != nil {
		future = state.urls[connectId]
		delete(state.urls, connectId)
	}
	state.mu.Unlock()
	if f, ok := future.(*ccxt.Future); ok && f != nil {
		f.Reject(reason)
	}
}

// kucoinClearNegotiationURL marks connectId's cached URL as expired without
// dropping the entry, matching the generated token-expiry branch.
func (this *Kucoin) kucoinClearNegotiationURL(connectId string) {
	state := &this.optionsState
	state.mu.Lock()
	defer state.mu.Unlock()
	if state.urls == nil {
		state.urls = map[string]any{}
	}
	state.urls[connectId] = nil
}

// kucoinUTAToken returns the current UTA token and its last-update stamp.
func (this *Kucoin) kucoinUTAToken() (*string, int64) {
	state := &this.optionsState
	state.mu.Lock()
	defer state.mu.Unlock()
	if state.utaToken == nil {
		return nil, state.utaTokenLastUpdate
	}
	token := *state.utaToken
	return &token, state.utaTokenLastUpdate
}

// kucoinStoreUTAToken records a fetched UTA token and the time it was fetched.
func (this *Kucoin) kucoinStoreUTAToken(token *string, updated int64) {
	state := &this.optionsState
	state.mu.Lock()
	defer state.mu.Unlock()
	state.utaTokenLastUpdate = updated
	if token == nil {
		state.utaToken = nil
		return
	}
	copied := *token
	state.utaToken = &copied
}

// kucoinClearUTAToken drops the cached UTA token; the last-update stamp stays.
func (this *Kucoin) kucoinClearUTAToken() {
	state := &this.optionsState
	state.mu.Lock()
	defer state.mu.Unlock()
	state.utaToken = nil
}

// kucoinOrderBookLimit returns the depth previously requested for symbol.
func (this *Kucoin) kucoinOrderBookLimit(symbol any) *int64 {
	state := &this.optionsState
	state.mu.Lock()
	defer state.mu.Unlock()
	return this.SafeInteger(state.orderBookLimits, symbol)
}

// kucoinStoreOrderBookLimit records the depth requested for symbol.
func (this *Kucoin) kucoinStoreOrderBookLimit(symbol any, limit *int64) {
	state := &this.optionsState
	state.mu.Lock()
	defer state.mu.Unlock()
	if state.orderBookLimits == nil {
		state.orderBookLimits = map[string]any{}
	}
	ccxt.AddElementToObject(state.orderBookLimits, symbol, limit)
}
