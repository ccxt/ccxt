// NO_AUTO_TRANSPILE
import assert from 'assert';
import { Asks, Bids, CountedAsks, CountedBids, IndexedAsks, IndexedBids } from '../../../base/ws/OrderBookSide.js';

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
