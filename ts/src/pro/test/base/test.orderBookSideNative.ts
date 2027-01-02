// NO_AUTO_TRANSPILE
import assert from 'assert';
import { Asks, Bids, CountedAsks, CountedBids, IndexedAsks, IndexedBids } from '../../../base/ws/OrderBookSide.js';
import { OrderBook, CountedOrderBook, IndexedOrderBook } from '../../../base/ws/OrderBook.js';

// native ts test, intentionally not transpiled: the js order book sides move only the
// live part of the price index and skip the slots past it. ReferenceSide moves the whole
// buffer with splice instead, both must agree on rows, index, ids and thrown errors

const MAX = Number.MAX_VALUE;

class ReferenceSide {
    index: number[] = new Array (1024).fill (MAX);

    rows: any[] = [];

    ids = new Map ();

    kind: string;

    sign: number;

    depth: number;

    constructor (kind: string, isBid: boolean, depth: number) {
        this.kind = kind;
        this.sign = isBid ? -1 : 1;
        this.depth = depth;
    }

    find (price: any): number {
        let low = 0;
        let high = this.index.length - 1;
        while (low <= high) {
            const mid = Math.floor ((low + high) / 2);
            if (this.index[mid] < price) {
                low = mid + 1;
            } else {
                high = mid - 1;
            }
        }
        return low;
    }

    findId (price: any, id: any): number {
        let i = this.find (price);
        while (i < this.rows.length && this.rows[i][2] !== id) {
            i++;
        }
        return i;
    }

    insert (i: number, price: any, row: any[]) {
        this.index.splice (i, 0, Number (price));
        this.index.pop ();
        if (i > this.rows.length) {
            // only Infinity sorts after the unused slots, it lands past the buffer
            this.rows.push (this.rows[this.rows.length - 1]);
            this.rows[i] = row;
        } else {
            this.rows.splice (i, 0, row);
        }
        if (this.rows.length > this.index.length - 1) {
            this.index = this.index.concat (new Array (this.rows.length * 2 - this.index.length).fill (MAX));
        }
    }

    remove (i: number) {
        this.index.splice (i, 1);
        this.index.push (MAX);
        this.rows.splice (i, 1);
    }

    storeArray (row: any[]) {
        const [ price, size, count ] = row;
        if (this.kind === 'indexed') {
            this.storeById (row);
            return;
        }
        const indexPrice = (this.sign < 0) ? -price : price;
        const i = this.find (indexPrice);
        const found = this.index[i] === indexPrice;
        const keep = (this.kind === 'counted') ? (size && count) : size;
        if (keep && found) {
            this.rows[i][1] = size;
            if (this.kind === 'counted') {
                this.rows[i][2] = count;
            }
        } else if (keep) {
            this.insert (i, indexPrice, row);
        } else if (found) {
            this.remove (i);
        }
    }

    storeById (row: any[]) {
        const [ sent, size, id ] = row;
        let price = (this.sign < 0 && sent !== undefined) ? -sent : sent;
        const old = this.ids.get (id);
        if (this.ids.has (id)) {
            if (size) {
                price = price || old;
                row[0] = Math.abs (price);
            }
            const at = this.findId (old, id);
            if (at < this.rows.length) {
                if (size && price === old) {
                    this.index[at] = Number (price);
                    this.rows[at] = row;
                    return;
                }
                this.remove (at);
            }
        }
        if (!size) {
            this.ids.delete (id);
            return;
        }
        this.ids.set (id, price);
        let i = this.find (price);
        while (i < this.rows.length && this.index[i] === price && this.rows[i][2] < id) {
            i++;
        }
        this.insert (i, price, row);
    }

    limit () {
        for (let i = this.depth; i < this.rows.length; i++) {
            if (this.kind === 'indexed') {
                this.ids.delete (this.rows[i][2]);
            }
            this.index[i] = MAX;
        }
        this.rows.length = Math.min (this.rows.length, this.depth);
    }
}

const SIDES: any[] = [
    [ 'plain', Asks, Bids ],
    [ 'counted', CountedAsks, CountedBids ],
    [ 'indexed', IndexedAsks, IndexedBids ],
];

const BOOKS: any[] = [
    [ 'plain', OrderBook ],
    [ 'counted', CountedOrderBook ],
    [ 'indexed', IndexedOrderBook ],
];

function attempt (action: () => void): string {
    try {
        action ();
    } catch (e) {
        return (e as Error).name;
    }
    return '';
}

function assertSame (side: any, reference: ReferenceSide, message: string) {
    assert.deepStrictEqual (Array.from (side), Array.from (reference.rows), message + ' rows');
    // as plain arrays, typed arrays are compared by the bits of a NaN
    assert.deepStrictEqual (Array.from (side.index), reference.index, message + ' index');
    if (reference.kind === 'indexed') {
        assert.deepStrictEqual (side.hashmap, reference.ids, message + ' ids');
    }
}

function checkAllSides (name: string, deltas: any[][], depth: number = Number.MAX_SAFE_INTEGER, every = 5) {
    for (const [ kind, AsksClass, BidsClass ] of SIDES) {
        for (const SideClass of [ AsksClass, BidsClass ]) {
            const message = name + ' ' + SideClass.name;
            const side = new SideClass ([], depth);
            const reference = new ReferenceSide (kind, SideClass === BidsClass, depth);
            for (let i = 0; i < deltas.length; i++) {
                const error = attempt (() => side.storeArray (deltas[i].slice ()));
                const expected = attempt (() => reference.storeArray (deltas[i].slice ()));
                assert.strictEqual (error, expected, message);
                if (i % 7 === 6) {
                    assert.strictEqual (attempt (() => side.limit ()), attempt (() => reference.limit ()), message);
                }
                if (i % every === 0) {
                    assertSame (side, reference, message + ' delta ' + i.toString ());
                }
            }
            assertSame (side, reference, message);
        }
    }
}

function checkBulkAndCopy (name: string, deltas: any[][], depth: number = Number.MAX_SAFE_INTEGER) {
    for (const [ kind, AsksClass, BidsClass ] of SIDES) {
        for (const SideClass of [ AsksClass, BidsClass ]) {
            const message = 'bulk ' + name + ' ' + SideClass.name;
            const isBid = SideClass === BidsClass;
            const reference = new ReferenceSide (kind, isBid, depth);
            let expected = '';
            for (let i = 0; i < deltas.length; i++) {
                expected = attempt (() => reference.storeArray (deltas[i].slice ()));
                if (expected) {
                    break;
                }
            }
            let side: any;
            const error = attempt (() => {
                side = new SideClass (deltas.map ((d) => d.slice ()), depth);
            });
            assert.strictEqual (error, expected, message);
            if (!expected) {
                assertSame (side, reference, message);
                const copied = side.copy ();
                const copyRef = new ReferenceSide (kind, isBid, depth);
                for (let i = 0; i < side.length; i++) {
                    copyRef.storeArray (side[i].slice ());
                }
                assertSame (copied, copyRef, message + ' copy');
            }
        }
    }
}

function checkOrderBookResets () {
    const bigAsks = Array.from ({ 'length': 1200 }, (_, i) => [ 2000 + i * 0.5, 1 + (i % 5), 1 + i ]);
    const bigBids = Array.from ({ 'length': 1200 }, (_, i) => [ 1999 - i * 0.5, 1 + (i % 5), 1 + i ]);
    const smallAsks = Array.from ({ 'length': 20 }, (_, i) => [ 3000 + i, 2, 1 + i ]);
    const smallBids = Array.from ({ 'length': 20 }, (_, i) => [ 2999 - i, 2, 1 + i ]);
    for (const [ kind, BookClass ] of BOOKS) {
        const book = new BookClass ({ 'asks': bigAsks, 'bids': bigBids });
        assert.strictEqual (book.asks.index.length, 2048, kind + ' grown asks cap');
        // reset a grown book to a smaller sorted snapshot, then verify sentinel tail and #31766 id cleanup
        const aliasAsk = [ 3000, 7, 1 ];
        const aliasBid = [ 2999, 7, 1 ];
        book.reset ({
            'asks': [ aliasAsk ].concat (smallAsks.slice (1)),
            'bids': [ aliasBid ].concat (smallBids.slice (1)),
        });
        assert.strictEqual (book.asks[0], aliasAsk, kind + ' reset preserves ask row reference');
        assert.strictEqual (book.bids[0], aliasBid, kind + ' reset preserves bid row reference');
        assert.strictEqual (book.asks.length, 20, kind + ' reset asks length');
        assert.strictEqual (book.bids.length, 20, kind + ' reset bids length');
        for (let i = 20; i < book.asks.index.length; i++) {
            assert.strictEqual (book.asks.index[i], MAX, kind + ' asks sentinel tail');
            assert.strictEqual (book.bids.index[i], MAX, kind + ' bids sentinel tail');
        }
        if (kind === 'indexed') {
            assert.strictEqual (book.asks.hashmap.size, 20, 'indexed reset clears old ask ids');
            assert.strictEqual (book.bids.hashmap.size, 20, 'indexed reset clears old bid ids');
            // omitted price on a dropped id from the earlier 1200-row snapshot must not resurrect it
            book.asks.storeArray ([ undefined, 5, 500 ]);
            assert.strictEqual (book.asks.hashmap.get (500), undefined);
        }
        // per-instance storeArray override must still run on reset
        let calls = 0;
        const orig = book.asks.storeArray.bind (book.asks);
        book.asks.storeArray = (d: any) => {
            calls++;
            orig (d);
        };
        book.reset ({ 'asks': smallAsks, 'bids': smallBids });
        assert.strictEqual (calls, smallAsks.length, kind + ' storeArray override');
    }
}

function checkSideClear () {
    for (const [ kind, AsksClass, BidsClass ] of SIDES) {
        for (const SideClass of [ AsksClass, BidsClass ]) {
            const isBid = SideClass === BidsClass;
            const message = 'clear ' + SideClass.name;
            const grown = Array.from ({ 'length': 1200 }, (_, i) => [ isBid ? (1999 - i * 0.5) : (2000 + i * 0.5), 1 + (i % 5), 1 + i ]);
            const side = new SideClass (grown);
            assert.strictEqual (side.index.length, 2048, message + ' grown cap');
            side.clear ();
            assert.strictEqual (side.length, 0, message + ' length');
            for (let i = 0; i < side.index.length; i++) {
                assert.strictEqual (side.index[i], MAX, message + ' sentinel ' + i.toString ());
            }
            if (kind === 'indexed') {
                assert.strictEqual (side.hashmap.size, 0, message + ' hashmap');
                // omitted price or zero size for a cleared id must not resurrect or leave entries
                side.storeArray ([ undefined, 5, 500 ]);
                side.storeArray ([ isBid ? 1749.5 : 2249.5, 0, 500 ]);
                assert.strictEqual (side.length, 0, message + ' stale id no-op');
                assert.strictEqual (side.hashmap.size, 0, message + ' stale id hashmap');
                side.storeArray ([ isBid ? 1500 : 2500, 3, 500 ]);
                assert.strictEqual (side.length, 1, message + ' reused id length');
                assert.strictEqual (side.hashmap.size, 1, message + ' reused id hashmap');
                side.clear ();
            }
            side.clear ();
            assert.strictEqual (side.length, 0, message + ' idempotent length');
            const first = isBid ? [ 100, 2, 1 ] : [ 200, 2, 1 ];
            const second = isBid ? [ 110, 3, 2 ] : [ 190, 3, 2 ];
            side.storeArray (first.slice ());
            side.storeArray (second.slice ());
            assert.strictEqual (side.length, 2, message + ' storeArray reuse length');
            assert.strictEqual (side[0][0], second[0], message + ' storeArray reuse best');
            assert.strictEqual (side[1][0], first[0], message + ' storeArray reuse second');
            for (let i = 2; i < side.index.length; i++) {
                assert.strictEqual (side.index[i], MAX, message + ' storeArray sentinel tail');
            }
            side.clear ();
            const batch = Array.from ({ 'length': 20 }, (_, i) => [ isBid ? (2999 - i) : (3000 + i), 2, 1 + i ]);
            side.storeArrays (batch, true);
            assert.strictEqual (side.length, 20, message + ' storeArrays reuse length');
            assert.strictEqual (side[0][0], batch[0][0], message + ' storeArrays reuse best');
            assert.strictEqual (side[19][0], batch[19][0], message + ' storeArrays reuse tail');
            for (let i = 20; i < side.index.length; i++) {
                assert.strictEqual (side.index[i], MAX, message + ' storeArrays sentinel tail');
            }
            if (kind === 'indexed') {
                assert.strictEqual (side.hashmap.size, 20, message + ' storeArrays hashmap');
            }
        }
    }
}

function testWsOrderBookSideNative () {

    // a fixed seed keeps a failure reproducible
    let seed = 42;
    const random = (n: number) => {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        return Math.floor (seed / 65536) % n;
    };
    // the third value is a count (0 deletes) or an id
    const randomDeltas = (n: number, prices: number, special: any[] = []) => Array.from ({ 'length': n }, () => {
        const price = (special.length && random (5) === 0) ? special[random (special.length)] : (1 + random (prices)) / 2;
        return [ price, random (3) * (1 + random (5)), random (prices) ];
    });

    // snapshots growing past the 1024 slots of the initial index, and past the next buffer
    const sorted = Array.from ({ 'length': 2100 }, (_, i) => [ 1 + i / 2, 1 + i, 1 + i ]);
    checkAllSides ('sorted', sorted, undefined, 100);
    checkAllSides ('reversed', sorted.slice ().reverse (), undefined, 100);
    checkAllSides ('grown then random', sorted.concat (randomDeltas (300, 4200)), undefined, 100);
    checkAllSides ('limited to the initial buffer', sorted, 1023, 100);

    // bulk constructor + copy paths: sorted, reversed, boundary, fallback mid/end, zero-heavy, mixed same-price ids
    checkBulkAndCopy ('sorted 2100', sorted);
    checkBulkAndCopy ('reversed 2100', sorted.slice ().reverse ());
    checkBulkAndCopy ('exact 1024', sorted.slice (0, 1024));
    checkBulkAndCopy ('zero heavy 2000', Array.from ({ 'length': 2000 }, (_, i) => [ 1 + i, (i % 4 === 0) ? 1 : 0, 1 + i ]));
    const dupAtEnd = sorted.slice (0, 1200).map ((r) => r.slice ());
    dupAtEnd[1199][0] = dupAtEnd[1198][0];
    checkBulkAndCopy ('dup at end', dupAtEnd);
    const zeroMid = sorted.slice (0, 1200).map ((r) => r.slice ());
    zeroMid[600][1] = 0;
    checkBulkAndCopy ('zero mid', zeroMid);
    checkBulkAndCopy ('zero count mid', [
        [ 10, 1, 1 ], [ 11, 1, 0 ], [ 12, 1, 1 ],
    ]);
    checkBulkAndCopy ('reused id higher price', [
        [ 10, 1, 'a' ], [ 11, 2, 'a' ], [ 12, 3, 'b' ],
    ]);
    checkBulkAndCopy ('same price mixed ids', [
        [ 100, 1, 1 ], [ 100, 2, 2 ], [ 100, 3, '10' ], [ 100, 4, 'a' ], [ 100, 5, 'b' ], [ 100, 6, 1 ],
    ]);
    checkBulkAndCopy ('special prices', [
        [ -1, 1, 'a' ], [ -0, 1, 'b' ], [ 0, 1, 'c' ], [ '10', 1, 'd' ], [ NaN, 1, 'e' ], [ 20, 1, 'f' ],
    ]);
    checkOrderBookResets ();
    checkSideClear ();

    // few distinct prices: duplicates, updates, deletes and ids that change price
    for (const prices of [ 4, 40, 400 ]) {
        checkAllSides ('random', randomDeltas (400, prices));
        checkAllSides ('random limited', randomDeltas (400, prices), 5);
    }
    for (const special of [ undefined, 0, '3', '2.5', NaN ]) {
        checkAllSides ('special ' + String (special), randomDeltas (150, 20, [ special ]));
        checkAllSides ('special limited ' + String (special), randomDeltas (150, 20, [ special ]), 6);
    }
    // Infinity as an ask lands past the end and doubles the buffer, so only a few of them
    for (const special of [ Infinity, -Infinity ]) {
        const deltas = randomDeltas (60, 20);
        deltas[20][0] = special;
        deltas[45][0] = special;
        checkAllSides ('special ' + String (special), deltas);
        checkAllSides ('special limited ' + String (special), deltas, 6);
    }
}

export default testWsOrderBookSideNative;
