package ccxt

import (
	"fmt"
	"sync"
	"sync/atomic"
)

// Thread-safe containers for the exchange state that is read by every method and written at
// run time, from as many goroutines as the user starts on one exchange instance: the options,
// the market and currency tables and the lists derived from them.
//
// The fields of BaseExchange are declared with these types, by value: their zero value is
// ready to use, they are never nil, and nothing can reach the data without going through the
// methods below. There is no plain map left to write by mistake.

// SafeMap is a string-keyed dictionary that is safe for concurrent use: a sync.Map with the
// operations the exchange code needs.
//
// A value stored in it is shared with every reader. A stored dictionary or list must be
// replaced through Store, never written in place.
type SafeMap struct {
	entries  sync.Map                        // string -> any
	set      atomic.Bool                     // false until the first write: the dictionary was never assigned (a nil map)
	version  atomic.Uint64                   // bumped after every write
	snapshot atomic.Pointer[safeMapSnapshot] // the last Snapshot, valid while its version is the current one
}

type safeMapSnapshot struct {
	version uint64
	entries map[string]any
}

// NewSafeMap returns a SafeMap holding a copy of source.
func NewSafeMap(source map[string]any) *SafeMap {
	result := &SafeMap{}
	result.Replace(source)
	return result
}

// Get returns the value stored under key, nil when there is none: `m[key]`.
func (this *SafeMap) Get(key string) any {
	value, _ := this.entries.Load(key)
	return value
}

// Load returns the value stored under key and whether there is one: `v, ok := m[key]`.
func (this *SafeMap) Load(key string) (any, bool) {
	return this.entries.Load(key)
}

// Store sets the value of key: `m[key] = value`. A pointer to a scalar is stored as its value;
// a key that is not a string is ignored.
func (this *SafeMap) Store(key any, value any) {
	text, ok := derefScalar(key).(string)
	if !ok {
		return
	}
	this.entries.Store(text, derefScalar(value))
	this.set.Store(true)
	this.version.Add(1)
}

// Delete removes key: `delete(m, key)`.
func (this *SafeMap) Delete(key any) {
	if text, ok := derefScalar(key).(string); ok {
		this.entries.Delete(text)
		this.version.Add(1)
	}
}

// IsNil reports whether the dictionary was never assigned, or was assigned nil: `m == nil`.
func (this *SafeMap) IsNil() bool {
	return !this.set.Load()
}

// Len returns the number of entries: `len(m)`.
func (this *SafeMap) Len() int {
	count := 0
	this.entries.Range(func(_, _ any) bool {
		count++
		return true
	})
	return count
}

// Range calls visit for every entry until it returns false.
func (this *SafeMap) Range(visit func(key string, value any) bool) {
	this.entries.Range(func(key, value any) bool {
		return visit(key.(string), value)
	})
}

// ToMap returns a copy of the entries as a plain map, nil when IsNil. The copy belongs to the
// caller; changing it does not change the SafeMap.
func (this *SafeMap) ToMap() map[string]any {
	if this.IsNil() {
		return nil
	}
	result := map[string]any{}
	this.entries.Range(func(key, value any) bool {
		result[key.(string)] = value
		return true
	})
	return result
}

// Snapshot returns the entries as a plain map that is shared with every caller and must only
// be read, nil when IsNil. It is built once per write, so reading a table that rarely changes
// (the markets) through it costs nothing; use ToMap for a map to change.
func (this *SafeMap) Snapshot() map[string]any {
	if this.IsNil() {
		return nil
	}
	version := this.version.Load()
	if cached := this.snapshot.Load(); cached != nil && cached.version == version {
		return cached.entries
	}
	// a write that lands while the entries are copied bumps the version after it, so a
	// snapshot that may have missed it is never served again
	entries := this.ToMap()
	if entries == nil {
		return nil
	}
	this.snapshot.Store(&safeMapSnapshot{version: version, entries: entries})
	return entries
}

// Replace makes the entries those of source: `m = source`. The new entries are stored before
// the stale ones are removed, so a key that is in both is there at every moment. source is a
// map[string]any, another SafeMap or nil; nil makes the dictionary IsNil again.
func (this *SafeMap) Replace(source any) {
	var entries map[string]any
	switch typed := source.(type) {
	case map[string]any:
		entries = typed
	case *SafeMap:
		if typed == this {
			return
		}
		entries = typed.Snapshot()
	case nil:
	default:
		panic(fmt.Sprintf("SafeMap.Replace: unsupported source %T", source))
	}
	for key, value := range entries {
		this.entries.Store(key, derefScalar(value))
	}
	this.entries.Range(func(key, _ any) bool {
		if _, kept := entries[key.(string)]; !kept {
			this.entries.Delete(key)
		}
		return true
	})
	this.set.Store(entries != nil)
	this.version.Add(1)
}

// SafeBox holds one value that is replaced as a whole (a sorted list, a derived view) and is
// safe for concurrent use. The value handed out is shared with every reader and must not be
// written.
type SafeBox[T any] struct {
	current atomic.Pointer[T]
}

// Get returns the current value, the zero value of T when none was set.
func (this *SafeBox[T]) Get() T {
	if current := this.current.Load(); current != nil {
		return *current
	}
	var zero T
	return zero
}

// Set replaces the value.
func (this *SafeBox[T]) Set(value T) {
	this.current.Store(&value)
}

// SafeTable is SafeMap for a dictionary whose values have one Go type (the websocket caches:
// tickers, order books, trade caches): a sync.Map with typed dictionary operations. The zero
// value is ready to use.
//
// A value stored in it is shared with every reader. An order book or a cache object
// synchronizes itself; a stored plain map must be replaced through Store, never written in
// place.
type SafeTable[V any] struct {
	entries sync.Map    // string -> V
	set     atomic.Bool // false until the first write
}

// Get returns the value stored under key, the zero value of V when there is none: `m[key]`.
func (this *SafeTable[V]) Get(key any) V {
	value, _ := this.Load(key)
	return value
}

// Load returns the value stored under key and whether there is one: `v, ok := m[key]`.
func (this *SafeTable[V]) Load(key any) (V, bool) {
	var zero V
	text, ok := derefScalar(key).(string)
	if !ok {
		return zero, false
	}
	value, found := this.entries.Load(text)
	if !found {
		return zero, false
	}
	return value.(V), true
}

// Store sets the value of key: `m[key] = value`. A key that is not a string is ignored.
func (this *SafeTable[V]) Store(key any, value V) {
	text, ok := derefScalar(key).(string)
	if !ok {
		return
	}
	this.entries.Store(text, value)
	this.set.Store(true)
}

// Delete removes key: `delete(m, key)`.
func (this *SafeTable[V]) Delete(key any) {
	if text, ok := derefScalar(key).(string); ok {
		this.entries.Delete(text)
	}
}

// IsNil reports whether the dictionary was never assigned, or was assigned nil: `m == nil`.
func (this *SafeTable[V]) IsNil() bool {
	return !this.set.Load()
}

// Len returns the number of entries: `len(m)`.
func (this *SafeTable[V]) Len() int {
	count := 0
	this.entries.Range(func(_, _ any) bool {
		count++
		return true
	})
	return count
}

// Range calls visit for every entry until it returns false.
func (this *SafeTable[V]) Range(visit func(key string, value V) bool) {
	this.entries.Range(func(key, value any) bool {
		return visit(key.(string), value.(V))
	})
}

// ToMap returns a copy of the entries as a plain map, nil when IsNil. The copy belongs to the
// caller; changing it does not change the SafeTable.
func (this *SafeTable[V]) ToMap() map[string]V {
	if this.IsNil() {
		return nil
	}
	result := map[string]V{}
	this.entries.Range(func(key, value any) bool {
		result[key.(string)] = value.(V)
		return true
	})
	return result
}

// Replace makes the entries those of source: `m = source`; nil makes it IsNil again.
func (this *SafeTable[V]) Replace(source map[string]V) {
	for key, value := range source {
		this.entries.Store(key, value)
	}
	this.entries.Range(func(key, _ any) bool {
		if _, kept := source[key.(string)]; !kept {
			this.entries.Delete(key)
		}
		return true
	})
	this.set.Store(source != nil)
}

// safeDictionary is what the safe readers (SafeValueN and everything built on it) need from a
// thread-safe dictionary.
type safeDictionary interface {
	loadAny(key string) (any, bool)
}

func (this *SafeMap) loadAny(key string) (any, bool) {
	return this.entries.Load(key)
}

func (this *SafeTable[V]) loadAny(key string) (any, bool) {
	return this.entries.Load(key)
}
