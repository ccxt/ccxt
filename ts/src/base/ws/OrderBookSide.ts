/* eslint-disable max-classes-per-file */
// @ts-nocheck
import { Int, IndexType } from '../types.js';
// ----------------------------------------------------------------------------
//
// Upto 10x faster after initializing memory for the floating point array
// Author: github.com/frosty00
// Email: carlo.revelli@berkeley.edu
//

/**
 *
 * @param array
 * @param x
 */
function bisectLeft (array: Float64Array, x: number): number {
    let low = 0
    let high = array.length - 1
    while (low <= high) {
        const mid = (low + high) >>> 1;
        if (array[mid] - x < 0) low = mid + 1;
        else high = mid - 1;
    }
    return low;
}

/**
 * Shift rows one slot up from `index` to make room, then the caller writes the
 * new row at `index`. Deliberately a plain loop rather than copyWithin: these
 * classes extend Array, and copyWithin on a subclass runs the generic spec
 * algorithm instead of V8's fast element path, which costs ~4.6x here. push()
 * grows the array without leaving the hole that `this.length++` would.
 *
 * @param self the order book side
 * @param index slot to free up
 */
function shiftRowsUp (self: Array<any>, index: Int): void {
    const length = self.length;
    self.push (self[length - 1]);
    for (let i = length - 1; i > index; i--) {
        self[i] = self[i - 1];
    }
}

/**
 * Shift rows one slot down over `index`, dropping it. Counterpart of
 * shiftRowsUp, same reasoning.
 *
 * @param self the order book side
 * @param index slot to remove
 */
function shiftRowsDown (self: Array<any>, index: Int): void {
    const length = self.length;
    for (let i = index; i < length - 1; i++) {
        self[i] = self[i + 1];
    }
    self.pop ();
}

// Copy the index into a larger Float64Array and fill the unused tail with MAX_VALUE.
function growIndex (index: Float64Array, size: number): Float64Array {
    const existing = Array.from (index);
    existing.length = size;
    existing.fill (Number.MAX_VALUE, index.length);
    return new Float64Array (existing);
}

// Load a strictly sorted prefix of finite numeric levels directly into an empty side;
// return the next index for storeArray to finish from on any non-monotonic/special row.
function storeSorted (self: OrderBookSide, deltas: Array<(IndexType | undefined)[]>, copy: boolean, counted: boolean): number {
    const n = deltas.length;
    const side = self.side;
    let idx = self.index;
    let limit = idx.length - 1;
    let prev = -Infinity;
    let i = 0;
    for (; i < n; i++) {
        const delta = copy ? deltas[i].slice () : deltas[i];
        const price = delta[0];
        if (!delta[1] || (counted && !delta[2]) || typeof price !== 'number') {
            self.storeArray (delta);
            return i + 1;
        }
        const index_price = side ? -price : price;
        if (!(index_price > prev && index_price < Number.MAX_VALUE)) {
            self.storeArray (delta);
            return i + 1;
        }
        idx[i] = index_price;
        self.push (delta);
        prev = index_price;
        if (i >= limit) {
            idx = growIndex (idx, (i + 1) * 2);
            self.index = idx;
            limit = idx.length - 1;
        }
    }
    return i;
}

// every index slot past the live rows holds Number.MAX_VALUE, that is why the
// index moves below can stop at the row count instead of the end of the buffer
const SIZE = 1024
const SEED = new Float64Array (new Array (SIZE).fill (Number.MAX_VALUE))

interface IOrderBookSide<T> extends Array<T> {
    store(price: IndexType | undefined, size: IndexType | undefined): void;
    storeArray(array: (IndexType | undefined)[]): void;
    limit(): void;
    clear(): void;
}

class OrderBookSide extends Array implements IOrderBookSide<any> {

    declare index: Float64Array

    declare depth: number

    declare side: boolean

    constructor (deltas: Array<(IndexType | undefined)[]> = [], depth: Int = undefined) {
        super ()
        // a string-keyed dictionary of price levels / ids / indices
        Object.defineProperty (this, 'index', {
            __proto__: null, // make it invisible
            value: new Float64Array (SEED),
            writable: true,
        })
        Object.defineProperty (this, 'depth', {
            __proto__: null, // make it invisible
            value: depth || Number.MAX_SAFE_INTEGER,
            writable: true,
        })
        // sort upon initiation
        this.length = 0
        this.storeArrays (deltas, true)  // copy=true: slice is muy importante
    }

    storeArrays (deltas: Array<(IndexType | undefined)[]>, copy: boolean = false): void {
        const n = deltas.length
        let i = 0
        if (this.length === 0 && n > 0 && this.storeArray === OrderBookSide.prototype.storeArray) {
            i = storeSorted (this, deltas, copy, false)
        }
        for (; i < n; i++) {
            this.storeArray (copy ? deltas[i].slice () : deltas[i])
        }
    }

    storeArray (delta: (IndexType | undefined)[]): void {
        const price = delta[0]
        const size = delta[1]
        const index_price = this.side ? -price : price
        const index = bisectLeft (this.index, index_price)
        if (size) {
            if (this.index[index] === index_price) {
                this[index][1] = size
            } else {
                this.index.copyWithin (index + 1, index, this.length)
                this.index[index] = index_price
                shiftRowsUp (this, index)
                this[index] = delta
                // in the rare case of very large orderbooks being sent
                if (this.length > this.index.length - 1) {
                    this.index = growIndex (this.index, this.length * 2)
                }
            }
        } else if (this.index[index] === index_price) {
            this.index.copyWithin (index, index + 1, this.length)
            this.index[this.length - 1] = Number.MAX_VALUE
            shiftRowsDown (this, index)
        }
    }

    // index an incoming delta in the string-price-keyed dictionary
    store (price: IndexType | undefined, size: IndexType | undefined): void {
        this.storeArray ([ price, size ])
    }

    // replace stored orders with new values
    limit (): void {
        if (this.length > this.depth) {
            for (let i = this.depth; i < this.length; i++) {
                this.index[i] = Number.MAX_VALUE
            }
            this.length = this.depth
        }
    }

    clear (): void {
        this.index.fill (Number.MAX_VALUE, 0, this.length)
        this.length = 0
    }

    copy (): OrderBookSide {
        return new (this.constructor as any) (this, this.depth)
    }
}

// ----------------------------------------------------------------------------
// overwrites absolute volumes at price levels
// or deletes price levels based on order counts (3rd value in a bidask delta)
// this class stores vector arrays of values indexed by price

class CountedOrderBookSide extends OrderBookSide {

    storeArrays (deltas: Array<(IndexType | undefined)[]>, copy: boolean = false): void {
        const n = deltas.length
        let i = 0
        if (this.length === 0 && n > 0 && this.storeArray === CountedOrderBookSide.prototype.storeArray) {
            i = storeSorted (this, deltas, copy, true)
        }
        for (; i < n; i++) {
            this.storeArray (copy ? deltas[i].slice () : deltas[i])
        }
    }

    store (price: IndexType | undefined, size: IndexType | undefined): void {
        throw new Error ('CountedOrderBookSide.store() is not supported, use storeArray([price, size, count]) instead')
    }

    storeArray (delta: (IndexType | undefined)[]): void {
        const price = delta[0]
        const size = delta[1]
        const count = delta[2]
        const index_price = this.side ? -price : price
        const index = bisectLeft (this.index, index_price)
        if (size && count) {
            if (this.index[index] === index_price) {
                const entry = this[index]
                entry[1] = size
                entry[2] = count
            } else {
                this.index.copyWithin (index + 1, index, this.length)
                this.index[index] = index_price
                shiftRowsUp (this, index)
                this[index] = delta
                // in the rare case of very large orderbooks being sent
                if (this.length > this.index.length - 1) {
                    this.index = growIndex (this.index, this.length * 2)
                }
            }
        } else if (this.index[index] === index_price) {
            this.index.copyWithin (index, index + 1, this.length)
            this.index[this.length - 1] = Number.MAX_VALUE
            shiftRowsDown (this, index)
        }
    }
}

// ----------------------------------------------------------------------------
// stores vector arrays indexed by id (3rd value in a bidask delta array)

class IndexedOrderBookSide extends Array implements IOrderBookSide<any> {

    declare index: Float64Array

    declare depth: number

    declare hashmap: Map<any, any>

    declare side: boolean

    constructor (deltas: Array<(IndexType | undefined)[]> = [], depth: Int = Number.MAX_SAFE_INTEGER) {
        super ()
        // a string-keyed dictionary of price levels / ids / indices
        Object.defineProperty (this, 'hashmap', {
            __proto__: null, // make it invisible
            value: new Map (),
            writable: true,
        })
        Object.defineProperty (this, 'index', {
            __proto__: null, // make it invisible
            value: new Float64Array (SEED),
            writable: true,
        })
        Object.defineProperty (this, 'depth', {
            __proto__: null, // make it invisible
            value: depth || Number.MAX_SAFE_INTEGER,
            writable: true,
        })
        // sort upon initiation. storeArray maintains length itself; assigning
        // the loop counter to it instead let a no-op delta (a zero size for an
        // id that is not in the book) advance the length past the number of
        // rows actually stored, leaving a hole that limit() then dereferenced
        this.length = 0
        this.storeArrays (deltas, true)  // copy=true: slice is muy importante
    }

    storeArrays (deltas: Array<(IndexType | undefined)[]>, copy: boolean = false): void {
        const n = deltas.length
        let i = 0
        if (this.length === 0 && n > 0 && this.hashmap.size === 0 && this.storeArray === IndexedOrderBookSide.prototype.storeArray) {
            const side = this.side
            const hashmap = this.hashmap
            let idx = this.index
            let limit = idx.length - 1
            let prev = -Infinity
            let prevId: any = undefined
            for (; i < n; i++) {
                const delta = copy ? deltas[i].slice () : deltas[i]
                const price = delta[0]
                const id = delta[2]
                if (!delta[1] || typeof price !== 'number' || hashmap.has (id)) {
                    this.storeArray (delta)
                    i++
                    break
                }
                const index_price = side ? -price : price
                const ordered = index_price < Number.MAX_VALUE && (
                    index_price > prev ||
                    (index_price === prev && (typeof id === 'string' || typeof id === 'number') && typeof id === typeof prevId && prevId < id)
                )
                if (!ordered) {
                    this.storeArray (delta)
                    i++
                    break
                }
                hashmap.set (id, index_price)
                idx[i] = index_price
                this.push (delta)
                prev = index_price
                prevId = id
                if (i >= limit) {
                    idx = growIndex (idx, (i + 1) * 2)
                    this.index = idx
                    limit = idx.length - 1
                }
            }
        }
        for (; i < n; i++) {
            this.storeArray (copy ? deltas[i].slice () : deltas[i])
        }
    }

    store (price: IndexType | undefined, size: IndexType | undefined): void {
        throw new Error ('IndexedOrderBook.store() is not supported, use storeArray([price, size, id]) instead')
    }

    storeArray (delta: (IndexType | undefined)[]): void {
        const price = delta[0]
        const size = delta[1]
        const id = delta[2]
        let index_price
        if (price !== undefined) {
            index_price = this.side ? -price : price
        } else {
            index_price = undefined
        }
        if (size) {
            if (this.hashmap.has (id)) {
                const old_price = this.hashmap.get (id)
                index_price = index_price || old_price
                // in case price is not sent
                delta[0] = Math.abs (index_price)
                if (index_price === old_price) {
                    // find index by price and advance till the id is found,
                    // bounded so a stale hashmap entry degrades to a clean
                    // reinsert below instead of walking off the live region
                    let index = bisectLeft (this.index, index_price)
                    while (index < this.length && this[index][2] !== id) {
                        index++
                    }
                    if (index < this.length) {
                        this.index[index] = index_price
                        this[index] = delta
                        return
                    }
                } else {
                    // remove old price from index
                    // find index by price and advance till the id is found,
                    // bounded, a stale hashmap entry has nothing to remove
                    let old_index = bisectLeft (this.index, old_price)
                    while (old_index < this.length && this[old_index][2] !== id) {
                        old_index++
                    }
                    if (old_index < this.length) {
                        this.index.copyWithin (old_index, old_index + 1, this.length)
                        this.index[this.length - 1] = Number.MAX_VALUE
                        shiftRowsDown (this, old_index)
                    }
                }
            }
            // insert new price level
            this.hashmap.set (id, index_price)
            // find index by price to insert
            let index = bisectLeft (this.index, index_price)
            // if several with the same price order by id
            while (index < this.length && this.index[index] === index_price && this[index][2] < id) {
                index++
            }
            // insert new price level into index
            this.index.copyWithin (index + 1, index, this.length)
            this.index[index] = index_price
            shiftRowsUp (this, index)
            this[index] = delta
            // in the rare case of very large orderbooks being sent
            if (this.length > this.index.length - 1) {
                this.index = growIndex (this.index, this.length * 2)
            }
        } else if (this.hashmap.has (id)) {
            const old_price = this.hashmap.get (id)
            let index = bisectLeft (this.index, old_price)
            while (index < this.length && this[index][2] !== id) {
                index++
            }
            if (index < this.length) {
                this.index.copyWithin (index, index + 1, this.length)
                this.index[this.length - 1] = Number.MAX_VALUE
                shiftRowsDown (this, index)
            }
            this.hashmap.delete (id)
        }
    }

    // replace stored orders with new values
    limit (): void {
        if (this.length > this.depth) {
            for (let i = this.depth; i < this.length; i++) {
                // the hashmap is keyed by id, deleting by this.index[i], a
                // price, never matched anything: trimmed ids leaked and the
                // next delta for one of them walked off the live region and
                // threw, delete by the trimmed row's id instead
                this.hashmap.delete (this[i][2])
                this.index[i] = Number.MAX_VALUE
            }
            this.length = this.depth
        }
    }

    clear (): void {
        this.index.fill (Number.MAX_VALUE, 0, this.length)
        this.length = 0
        this.hashmap.clear ()
    }

    copy (): OrderBookSide {
        return new (this.constructor as any) (this, this.depth)
    }
}

// ----------------------------------------------------------------------------
// a more elegant syntax is possible here, but native inheritance is portable

class Asks extends OrderBookSide { get side (): boolean { return false }}
class Bids extends OrderBookSide { get side (): boolean { return true }}
class CountedAsks extends CountedOrderBookSide { get side (): boolean { return false }}
class CountedBids extends CountedOrderBookSide { get side (): boolean { return true }}
class IndexedAsks extends IndexedOrderBookSide { get side (): boolean { return false }}
class IndexedBids extends IndexedOrderBookSide { get side (): boolean { return true }}

// ----------------------------------------------------------------------------

export {

    // basic
    Asks,
    Bids,
    OrderBookSide,

    // count-based
    CountedAsks,
    CountedBids,
    CountedOrderBookSide,

    // order-id based
    IndexedAsks,
    IndexedBids,
    IndexedOrderBookSide,
    IOrderBookSide

};
