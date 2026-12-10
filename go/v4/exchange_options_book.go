package ccxt

import "sync"

// The exchange options are a *sync.Map (exchange_sync_map.go): reading and writing them is safe
// from any goroutine. The methods below are the map-shaped view the interfaces expose.
//
// A read-modify-write of an option (read a counter, add one, store it) is not atomic by
// itself: the source wraps such a sequence in lockId () / unlockId (). And a dictionary stored
// as an option is shared with every reader: replace it through Store, never write into it.

// optionsBookMu is embedded in BaseExchange.
type optionsBookMu struct {
	id sync.Mutex // LockId / UnlockId
}

// GetOptions returns a copy of the options as a plain map. Writing the copy changes nothing:
// use SetOption, or exchange.Options.Store.
func (this *BaseExchange) GetOptions() map[string]any {
	options := SafeMapToMap(this.Options)
	if options == nil {
		options = map[string]any{}
	}
	return options
}

// SetOptions replaces the options as a whole.
func (this *BaseExchange) SetOptions(options map[string]any) {
	if options == nil {
		options = map[string]any{}
	}
	SafeMapReplace(this.Options, options)
}

// SetOption stores one option.
func (this *BaseExchange) SetOption(key any, value any) {
	this.Options.Store(derefScalar(key), value)
}

// DeleteOption removes one option.
func (this *BaseExchange) DeleteOption(key any) {
	this.Options.Delete(derefScalar(key))
}

// LockId and UnlockId bracket a read-modify-write of the options (`this.lockId ()` /
// `this.unlockId ()` in the source), so that two goroutines cannot both read the same value
// and both store its successor. Not reentrant, and nothing may panic in between.
func (this *BaseExchange) LockId() {
	this.optionsBook.id.Lock()
}

func (this *BaseExchange) UnlockId() {
	this.optionsBook.id.Unlock()
}
