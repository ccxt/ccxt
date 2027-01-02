/* eslint-disable max-classes-per-file */
// @ts-nocheck
import { Int, Str, Dict, Dictionary, Num } from '../types.js';

interface CustomArray extends Array<any> {
    hashmap: Dictionary<any>;
}

class BaseCache extends Array {

    declare maxSize: Int

    constructor (maxSize: Int = undefined) {
        super ()
        Object.defineProperty (this, 'maxSize', {
            __proto__: null, // make it invisible
            value: maxSize,
            writable: true,
        })
    }

    clear (): void {
        this.length = 0
    }

    // these caches subclass Array, so the receiver is not a pristine array and
    // Array.prototype.shift / splice fall back to their generic paths; splice
    // additionally runs ArraySpeciesCreate, which constructs a throw-away cache
    // instance (running every defineProperty in the constructor) just to hold
    // the one removed element. Sliding the tail down by hand stays on the fast
    // path and allocates nothing.
    removeAt (index: Int): any {
        const last = this.length - 1
        const removed = this[index]
        for (let i = index; i < last; i++) {
            this[i] = this[i + 1]
        }
        this.length = last
        return removed
    }
}

class ArrayCache extends BaseCache implements CustomArray {

    declare hashmap: Dictionary<any>

    declare nestedNewUpdatesBySymbol: boolean

    declare newUpdatesBySymbol: Dictionary<number>

    declare seenUpdatesBySymbol: Dictionary<Set<any>>

    declare seenUpdatesAll: Dictionary<Set<any>>

    declare clearUpdatesBySymbol: Dictionary<boolean>

    declare allNewUpdates: number

    declare clearAllUpdates: boolean

    constructor (maxSize: Int = undefined) {
        super (maxSize);
        Object.defineProperty (this, 'nestedNewUpdatesBySymbol', {
            __proto__: null, // make it invisible
            value: false,
            writable: true,
        })
        Object.defineProperty (this, 'newUpdatesBySymbol', {
            __proto__: null, // make it invisible
            value: {},
            writable: true,
        })
        // the distinct ids/sides seen per key since the last getLimit (), kept by the
        // keyed subclasses; newUpdatesBySymbol only ever holds the resulting count
        Object.defineProperty (this, 'seenUpdatesBySymbol', {
            __proto__: null, // make it invisible
            value: {},
            writable: true,
        })
        // the same, but cleared only by the GLOBAL getLimit () scope - the two poll
        // scopes are independent, so each needs its own memory of what it has seen
        Object.defineProperty (this, 'seenUpdatesAll', {
            __proto__: null, // make it invisible
            value: {},
            writable: true,
        })
        Object.defineProperty (this, 'clearUpdatesBySymbol', {
            __proto__: null, // make it invisible
            value: {},
            writable: true,
        })
        Object.defineProperty (this, 'allNewUpdates', {
            __proto__: null, // make it invisible
            value: 0,
            writable: true,
        })
        Object.defineProperty (this, 'clearAllUpdates', {
            __proto__: null, // make it invisible
            value: false,
            writable: true,
        })
        Object.defineProperty (this, 'hashmap', {
            __proto__: null, // make it invisible
            value: {},
            writable: true,
            enumerable: false,
        })
    }

    getLimit (symbol: Str, limit: Int): Int {
        let newUpdatesValue: Int = undefined

        if (symbol === undefined) {
            newUpdatesValue = this.allNewUpdates
            this.clearAllUpdates = true
        } else {
            newUpdatesValue = this.newUpdatesBySymbol[symbol];
            this.clearUpdatesBySymbol[symbol] = true
        }

        if (newUpdatesValue === undefined) {
            return limit
        } else if (limit !== undefined) {
            return Math.min (newUpdatesValue, limit)
        } else {
            return newUpdatesValue;
        }
    }

    clear (): void {
        super.clear ()
        // the keyed subclasses find existing rows through the hashmap, so a clear ()
        // that only truncates the array leaves the hashmap claiming rows that are
        // gone - the next append then merges into an orphaned reference, and the
        // move-to-end scan below finds no row, so the row is silently lost. The
        // update counters have to go too, or getLimit () keeps reporting updates
        // for rows that no longer exist.
        this.hashmap = {}
        this.newUpdatesBySymbol = {}
        this.seenUpdatesBySymbol = {}
        this.seenUpdatesAll = {}
        this.clearUpdatesBySymbol = {}
        this.allNewUpdates = 0
        this.clearAllUpdates = false
    }

    append (item: Dict): void {
        // maxSize may be 0 when initialized by a .filter() copy-construction
        if (this.maxSize && (this.length === this.maxSize)) {
            this.removeAt (0)
        }
        this.push (item)
        if (this.clearAllUpdates) {
            this.clearAllUpdates = false
            // the global poll consumes only the global scope: the symbol-scoped
            // seen sets, counts and pending flags belong to the symbol consumers
            // and survive until their own polls clear them
            this.allNewUpdates = 0
            this.seenUpdatesAll = {}
        }
        if (this.clearUpdatesBySymbol[item.symbol]) {
            this.clearUpdatesBySymbol[item.symbol] = false
            this.newUpdatesBySymbol[item.symbol] = 0
        }
        this.newUpdatesBySymbol[item.symbol] = (this.newUpdatesBySymbol[item.symbol] || 0) + 1
        this.allNewUpdates = (this.allNewUpdates || 0) + 1
    }
}

class ArrayCacheByTimestamp extends BaseCache {

    declare hashmap: Dictionary<any>

    declare sizeTracker: Set<any>

    declare newUpdates: number

    declare clearUpdates: boolean

    constructor (maxSize: Int = undefined) {
        super (maxSize)
        Object.defineProperty (this, 'hashmap', {
            __proto__: null, // make it invisible
            value: {},
            writable: true,
        })
        Object.defineProperty (this, 'sizeTracker', {
            __proto__: null, // make it invisible
            value: new Set (),
            writable: true,
        })
        Object.defineProperty (this, 'newUpdates', {
            __proto__: null, // make it invisible
            value: 0,
            writable: true,
        })
        Object.defineProperty (this, 'clearUpdates', {
            __proto__: null, // make it invisible
            value: false,
            writable: true,
        })
    }

    getLimit (symbol: Str, limit: Int): Int {
        this.clearUpdates = true
        if (limit === undefined) {
            return this.newUpdates
        }
        return Math.min (this.newUpdates, limit)
    }

    clear (): void {
        super.clear ()
        // without this the hashmap still claims every timestamp it has ever seen,
        // so re-appending a known timestamp merges into a reference that is no
        // longer in the array and the candle is dropped
        this.hashmap = {}
        this.sizeTracker.clear ()
        this.newUpdates = 0
        this.clearUpdates = false
    }

    append (item: Num[]): void {
        if (item[0] in this.hashmap) {
            const reference = this.hashmap[item[0]]
            if (reference !== item) {
                // OHLCV rows are arrays, so a "for prop in item" merge only walks the
                // indices the incoming row happens to have - a shorter update then
                // leaves the previous row's trailing values in place, e.g.
                // [100,1,2,3,4,5] followed by [100,9,9] used to yield [100,9,9,3,4,5].
                // Iterate the incoming item and drop whatever it does not cover.
                for (let i = 0; i < item.length; i++) {
                    reference[i] = item[i]
                }
                reference.length = item.length
            }
        } else {
            this.hashmap[item[0]] = item
            if (this.maxSize && (this.length === this.maxSize)) {
                const deleteReference = this.removeAt (0)
                delete this.hashmap[deleteReference[0]]
            }
            this.push (item)
        }
        if (this.clearUpdates) {
            this.clearUpdates = false
            this.sizeTracker.clear ()
        }
        this.sizeTracker.add (item[0])
        this.newUpdates = this.sizeTracker.size
    }
}

function isEmptyObject (obj: Dict): boolean {
    for (const prop in obj) {
        if (prop !== undefined) {
            return false
        }
    }
    return true
}

// Shift rows down by one from `index` and write `item` at the tail in place.
function shiftDownAndWriteLast (cache: BaseCache, index: Int, last: Int, item: any): void {
    for (let i = index; i < last; i++) {
        cache[i] = cache[i + 1]
    }
    cache[last] = item
}

// Scan inward from both ends by reference identity, falling back to key/secondary
// matching only if the row was replaced externally, then shift in place.
function moveToEndByFields (cache: BaseCache, reference: Dict, primaryField: Str, secondaryField: Str, last: Int): boolean {
    let index = -1
    let lo = 0
    let hi = last - 1
    while (lo <= hi) {
        if (cache[hi] === reference) {
            index = hi
            break
        }
        if (cache[lo] === reference) {
            index = lo
            break
        }
        hi--
        lo++
    }
    if (index === -1) {
        const refPrimary = reference[primaryField]
        const refSecondary = reference[secondaryField]
        for (let i = 0; i <= last; i++) {
            const existing = cache[i]
            if ((existing[secondaryField] === refSecondary) && (existing[primaryField] === refPrimary)) {
                index = i
                break
            }
        }
    }
    if (index === -1) {
        return false
    }
    shiftDownAndWriteLast (cache, index, last, reference)
    return true
}

// Track distinct secondary keys independently for per-symbol and global getLimit () scopes.
function recordSeenUpdate (cache: ArrayCache, key: any, secondaryKey: any): void {
    if (cache.clearAllUpdates) {
        cache.clearAllUpdates = false
        cache.allNewUpdates = 0
        cache.seenUpdatesAll = {}
    }
    let idSet = cache.seenUpdatesBySymbol[key]
    if (idSet === undefined) {
        idSet = new Set ()
        cache.seenUpdatesBySymbol[key] = idSet
        if (cache.clearUpdatesBySymbol[key]) {
            cache.clearUpdatesBySymbol[key] = false
        }
    } else if (cache.clearUpdatesBySymbol[key]) {
        cache.clearUpdatesBySymbol[key] = false
        idSet.clear ()
    }
    idSet.add (secondaryKey)
    cache.newUpdatesBySymbol[key] = idSet.size
    let allIdSet = cache.seenUpdatesAll[key]
    if (allIdSet === undefined) {
        allIdSet = new Set ()
        cache.seenUpdatesAll[key] = allIdSet
    }
    const beforeAllLength = allIdSet.size
    allIdSet.add (secondaryKey)
    if (allIdSet.size !== beforeAllLength) {
        cache.allNewUpdates = (cache.allNewUpdates || 0) + 1
    }
}

class ArrayCacheBySymbolById extends ArrayCache {

    declare keyField: Str

    declare bucketCounts: Dictionary<number>

    constructor (maxSize: Int = undefined) {
        super (maxSize)
        this.nestedNewUpdatesBySymbol = true
        // non-enumerable so it stays invisible to array equality/iteration (this extends Array);
        // the item field used as the first nesting level, overridden by ArrayCacheByOutcomeById
        Object.defineProperty (this, 'keyField', {
            __proto__: null, // make it invisible
            value: 'symbol',
            writable: true,
        })
        Object.defineProperty (this, 'bucketCounts', {
            __proto__: null, // make it invisible
            value: undefined,
            writable: true,
        })
    }

    clear (): void {
        super.clear ()
        this.bucketCounts = undefined
    }

    append (item: Dict): void {
        const keyField = this.keyField
        const key = item[keyField]
        const itemId = item.id
        let byId = this.hashmap[key]
        let needsInsert = false
        if (byId === undefined) {
            byId = {}
            byId[itemId] = item
            this.hashmap[key] = byId
            needsInsert = true
        } else {
            const reference = byId[itemId]
            if (reference !== undefined) {
                if (reference !== item) {
                    for (const prop in item) {
                        reference[prop] = item[prop]
                    }
                }
                item = reference
                const last = this.length - 1
                if (last < 0) {
                    needsInsert = true
                } else if (this[last] !== reference) {
                    if (!moveToEndByFields (this, reference, keyField, 'id', last)) {
                        needsInsert = true
                    }
                }
            } else {
                byId[itemId] = item
                // track only multi-item buckets so single-item symbols pay zero count-map overhead
                let counts = this.bucketCounts
                if (counts === undefined) {
                    counts = Object.create (null)
                    this.bucketCounts = counts
                }
                counts[key] = (counts[key] || 1) + 1
                needsInsert = true
            }
        }
        if (needsInsert) {
            if (this.maxSize && (this.length === this.maxSize)) {
                const deleteReference = this[0]
                shiftDownAndWriteLast (this, 0, this.length - 1, item)
                const deleteKey = deleteReference[keyField]
                const deleteId = deleteReference.id
                const deleteById = this.hashmap[deleteKey]
                if (deleteById !== undefined) {
                    delete deleteById[deleteId]
                    const counts = this.bucketCounts
                    const prevCount = (counts !== undefined) ? counts[deleteKey] : undefined
                    if (prevCount === undefined) {
                        if (isEmptyObject (deleteById)) {
                            delete this.hashmap[deleteKey]
                        }
                    } else if (prevCount > 2) {
                        counts[deleteKey] = prevCount - 1
                    } else {
                        delete counts[deleteKey]
                    }
                }
                const seenBySymbol = this.seenUpdatesBySymbol[deleteKey]
                if (seenBySymbol !== undefined) {
                    if (seenBySymbol.delete (deleteId)) {
                        this.newUpdatesBySymbol[deleteKey] = this.newUpdatesBySymbol[deleteKey] - 1
                    }
                    if ((seenBySymbol.size === 0) && (deleteKey !== key)) {
                        delete this.seenUpdatesBySymbol[deleteKey]
                    }
                }
                if (!this.clearAllUpdates) {
                    const seenAll = this.seenUpdatesAll[deleteKey]
                    if (seenAll !== undefined) {
                        if (seenAll.delete (deleteId)) {
                            this.allNewUpdates = this.allNewUpdates - 1
                        }
                        if ((seenAll.size === 0) && (deleteKey !== key)) {
                            delete this.seenUpdatesAll[deleteKey]
                        }
                    }
                }
            } else {
                this.push (item)
            }
        }
        recordSeenUpdate (this, key, item.id)
    }
}

class ArrayCacheByOutcomeById extends ArrayCacheBySymbolById {

    constructor (maxSize: Int = undefined) {
        super (maxSize)
        this.keyField = 'outcome'
    }
}

class ArrayCacheBySymbolBySide extends ArrayCache {

    constructor () {
        super ()
        this.nestedNewUpdatesBySymbol = true
        Object.defineProperty (this, 'hashmap', {
            __proto__: null, // make it invisible
            value: {},
            writable: true,
        })
    }

    append (item: Dict): void {
        const symbol = item.symbol
        const side = item.side
        let bySide = this.hashmap[symbol]
        if (bySide === undefined) {
            bySide = {}
            bySide[side] = item
            this.hashmap[symbol] = bySide
            this.push (item)
        } else {
            const reference = bySide[side]
            if (reference !== undefined) {
                if (reference !== item) {
                    for (const prop in item) {
                        reference[prop] = item[prop]
                    }
                }
                item = reference
                const last = this.length - 1
                if (last < 0) {
                    this.push (reference)
                } else if (this[last] !== reference) {
                    if (!moveToEndByFields (this, reference, 'symbol', 'side', last)) {
                        this.push (reference)
                    }
                }
            } else {
                bySide[side] = item
                this.push (item)
            }
        }
        recordSeenUpdate (this, symbol, item.side)
    }
}

export {
    ArrayCache,
    ArrayCacheByTimestamp,
    ArrayCacheBySymbolById,
    ArrayCacheByOutcomeById,
    ArrayCacheBySymbolBySide,
};
