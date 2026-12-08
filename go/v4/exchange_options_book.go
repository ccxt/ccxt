package ccxt

import "sync"

// Options book: the exchange options are read by every unified method and written at run
// time (request counters, stream bookkeeping, cached lookups, ...), from as many goroutines
// as the user starts on one exchange instance.
//
// The Options field stays a plain map, but a published map is never written in place:
//
//   - GetOptions () answers the current map. It is a snapshot: later writes do not show in it,
//     and it must not be written
//   - SetOption () / DeleteOption () copy the map, change the copy and publish it
//   - SetOptions () publishes a whole new map
//
// optionsBookMu.mu guards the field itself, so that publishing and reading are synchronized.
// The transpiler emits these calls for every `this.options` access (build/goTranspiler.ts,
// goThreadSafeOptions), so no generated code touches the field.
//
// A copy keeps reads lock-free once they hold the snapshot, which is what matters: options are
// read on every call and seldom written. A value stored in the options (a nested dictionary)
// follows the same rule: replace it through SetOption (), never write into it.
//
// A read-modify-write of an option (read a counter, add one, store it) is not atomic by
// itself: the source wraps such a sequence in lockId () / unlockId ().

// optionsBookMu is embedded in BaseExchange.
type optionsBookMu struct {
	mu sync.RWMutex // guards the Options field
	id sync.Mutex   // LockId / UnlockId
}

// GetOptions returns the current options. The map is a snapshot and must not be written:
// use SetOption.
func (this *BaseExchange) GetOptions() map[string]any {
	this.optionsBook.mu.RLock()
	options := this.Options
	this.optionsBook.mu.RUnlock()
	return options
}

// SetOptions replaces the options as a whole.
func (this *BaseExchange) SetOptions(options map[string]any) {
	this.optionsBook.mu.Lock()
	this.Options = options
	this.optionsBook.mu.Unlock()
}

// SetOption stores one option: the published map is copied, never written in place, so a
// goroutine that is reading the previous map is not disturbed.
func (this *BaseExchange) SetOption(key any, value any) {
	text, ok := derefScalar(key).(string)
	if !ok {
		return // options have string keys only
	}
	this.optionsBook.mu.Lock()
	defer this.optionsBook.mu.Unlock()
	copied := make(map[string]any, len(this.Options)+1)
	for k, v := range this.Options {
		copied[k] = v
	}
	copied[text] = derefScalar(value)
	this.Options = copied
}

// DeleteOption removes one option, the same way SetOption stores one.
func (this *BaseExchange) DeleteOption(key any) {
	text, ok := derefScalar(key).(string)
	if !ok {
		return
	}
	this.optionsBook.mu.Lock()
	defer this.optionsBook.mu.Unlock()
	if _, present := this.Options[text]; !present {
		return
	}
	copied := make(map[string]any, len(this.Options))
	for k, v := range this.Options {
		if k != text {
			copied[k] = v
		}
	}
	this.Options = copied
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
