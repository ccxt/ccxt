package ccxt

import (
	"fmt"
	"runtime"
	"sync"
	"sync/atomic"
	"weak"
)

// The exchange state that is read by every method and written at run time, from as many
// goroutines as the user starts on one exchange instance, is kept in sync.Map fields:
// Options, Markets, Markets_by_id, Currencies, Currencies_by_id, Balance and FundingRates
// are *sync.Map, the typed websocket caches are SyncMap[V].
//
// A *sync.Map field is created once (initSafeMaps) and never reassigned, so reading the field
// itself is not a race; `this.Markets = m` is printed as SafeMapReplace(this.Markets, m), which
// changes the entries in place. sync.Map has no `m[key]`, `len(m)` or `m == nil`, and cannot be
// handed to code that expects a map[string]any: the functions below are those operations, and
// the transpiler prints them (GO_SAFE_FIELDS in build/goTranspiler.ts).
//
// A value stored in one of these maps is shared with every reader. A stored dictionary or list
// must be replaced through Store, never written in place.

// initSafeMaps creates the sync.Map fields that are still nil.
func (this *BaseExchange) initSafeMaps() {
	for _, field := range []**sync.Map{&this.Options, &this.Markets, &this.Markets_by_id, &this.Currencies, &this.Currencies_by_id, &this.Balance, &this.FundingRates} {
		if *field == nil {
			*field = &sync.Map{}
		}
	}
}

// SafeMapGet returns the value stored under key, nil when there is none: `m[key]`.
func SafeMapGet(m *sync.Map, key any) any {
	if m == nil {
		return nil
	}
	value, _ := m.Load(derefScalar(key))
	return value
}

// SafeMapLen returns the number of entries: `len(m)`.
func SafeMapLen(m *sync.Map) int {
	count := 0
	if m != nil {
		m.Range(func(_, _ any) bool {
			count++
			return true
		})
	}
	return count
}

// SafeMapIsNil reports whether the dictionary holds nothing: `m == nil`. A sync.Map field is
// never reassigned, so a dictionary that was not loaded yet and an empty one read the same.
func SafeMapIsNil(m *sync.Map) bool {
	if m == nil {
		return true
	}
	empty := true
	m.Range(func(_, _ any) bool {
		empty = false
		return false
	})
	return empty
}

// SafeMapToMap returns a copy of the entries as a plain map, nil for a nil sync.Map. The copy
// belongs to the caller; changing it does not change the sync.Map.
func SafeMapToMap(m *sync.Map) map[string]any {
	if m == nil {
		return nil
	}
	result := map[string]any{}
	m.Range(func(key, value any) bool {
		if text, ok := key.(string); ok {
			result[text] = value
		}
		return true
	})
	return result
}

// The market and currency tables are read as a whole on hot paths (every safeMarket call), and
// copying a few thousand entries each time is too slow. SafeMapView answers one shared plain map
// per table instead, rebuilt after a write. A sync.Map cannot tell that it was written, so the
// writers of those tables say so: SafeMapReplace and SafeMapStore do, a direct m.Store does not.
// The views are kept beside the maps, keyed by a weak pointer, and dropped with them.
type safeMapView struct {
	version atomic.Uint64 // bumped after every write
	built   atomic.Pointer[safeMapBuiltView]
}

type safeMapBuiltView struct {
	version uint64
	entries map[string]any
}

var safeMapViews sync.Map // weak.Pointer[sync.Map] -> *safeMapView

func safeMapViewOf(m *sync.Map, create bool) *safeMapView {
	key := weak.Make(m)
	if view, ok := safeMapViews.Load(key); ok {
		return view.(*safeMapView)
	}
	if !create {
		return nil
	}
	view, loaded := safeMapViews.LoadOrStore(key, &safeMapView{})
	if !loaded {
		runtime.AddCleanup(m, func(dead weak.Pointer[sync.Map]) { safeMapViews.Delete(dead) }, key)
	}
	return view.(*safeMapView)
}

// safeMapWritten drops the view of m, if it has one.
func safeMapWritten(m *sync.Map) {
	if view := safeMapViewOf(m, false); view != nil {
		view.version.Add(1)
	}
}

// SafeMapView returns the entries as a plain map that is shared with every caller and must only
// be read, nil for a nil sync.Map. It is rebuilt after SafeMapReplace or SafeMapStore; a table
// that is also written through m.Store directly must be read with SafeMapToMap instead.
func SafeMapView(m *sync.Map) map[string]any {
	if m == nil {
		return nil
	}
	view := safeMapViewOf(m, true)
	version := view.version.Load()
	if built := view.built.Load(); built != nil && built.version == version {
		return built.entries
	}
	// a write that lands while the entries are copied bumps the version after it, so a view
	// that may have missed it is never served again
	entries := SafeMapToMap(m)
	view.built.Store(&safeMapBuiltView{version: version, entries: entries})
	return entries
}

// SafeMapStore sets the value of key and drops the view of m: `m[key] = value` for a table that
// is read through SafeMapView.
func SafeMapStore(m *sync.Map, key any, value any) {
	if m == nil {
		return
	}
	m.Store(derefScalar(key), value)
	safeMapWritten(m)
}

// SafeMapReplace makes the entries of m those of source: `m = source`. The new entries are
// stored before the stale ones are removed, so a key that is in both is there at every moment.
// source is a map[string]any, another *sync.Map or nil; nil empties m.
func SafeMapReplace(m *sync.Map, source any) {
	if m == nil {
		return
	}
	var entries map[string]any
	switch typed := source.(type) {
	case map[string]any:
		entries = typed
	case *sync.Map:
		if typed == m {
			return
		}
		entries = SafeMapToMap(typed)
	case nil:
	default:
		panic(fmt.Sprintf("SafeMapReplace: unsupported source %T", source))
	}
	for key, value := range entries {
		m.Store(key, value)
	}
	m.Range(func(key, _ any) bool {
		text, isText := key.(string)
		if _, kept := entries[text]; !isText || !kept {
			m.Delete(key)
		}
		return true
	})
	safeMapWritten(m)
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

// SyncMap is a sync.Map for a dictionary whose values have one Go type (the websocket caches:
// tickers, order books, trade caches): a sync.Map with typed dictionary operations. The zero
// value is ready to use.
//
// A value stored in it is shared with every reader. An order book or a cache object
// synchronizes itself; a stored plain map must be replaced through Store, never written in
// place.
type SyncMap[V any] struct {
	entries sync.Map    // string -> V
	set     atomic.Bool // false until the first write
}

// Get returns the value stored under key, the zero value of V when there is none: `m[key]`.
func (this *SyncMap[V]) Get(key any) V {
	value, _ := this.Load(key)
	return value
}

// Load returns the value stored under key and whether there is one: `v, ok := m[key]`.
func (this *SyncMap[V]) Load(key any) (V, bool) {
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
func (this *SyncMap[V]) Store(key any, value V) {
	text, ok := derefScalar(key).(string)
	if !ok {
		return
	}
	this.entries.Store(text, value)
	this.set.Store(true)
}

// Delete removes key: `delete(m, key)`.
func (this *SyncMap[V]) Delete(key any) {
	if text, ok := derefScalar(key).(string); ok {
		this.entries.Delete(text)
	}
}

// IsNil reports whether the dictionary was never assigned, or was assigned nil: `m == nil`.
func (this *SyncMap[V]) IsNil() bool {
	return !this.set.Load()
}

// Len returns the number of entries: `len(m)`.
func (this *SyncMap[V]) Len() int {
	count := 0
	this.entries.Range(func(_, _ any) bool {
		count++
		return true
	})
	return count
}

// Range calls visit for every entry until it returns false.
func (this *SyncMap[V]) Range(visit func(key string, value V) bool) {
	this.entries.Range(func(key, value any) bool {
		return visit(key.(string), value.(V))
	})
}

// ToMap returns a copy of the entries as a plain map, nil when IsNil. The copy belongs to the
// caller; changing it does not change the SyncMap.
func (this *SyncMap[V]) ToMap() map[string]V {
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
func (this *SyncMap[V]) Replace(source map[string]V) {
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
// typed cache; a *sync.Map is read by them directly.
type safeDictionary interface {
	loadAny(key string) (any, bool)
}

func (this *SyncMap[V]) loadAny(key string) (any, bool) {
	return this.entries.Load(key)
}
