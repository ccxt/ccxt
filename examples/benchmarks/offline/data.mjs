// Deterministic coinbase data for the offline benchmark server.
//
// Everything comes from a seeded generator, so every language, every checkout and
// every machine is served the same bytes, and the book a client must end up with is
// known in advance (see `digest`).

export const SYMBOL_ID = 'BTC-USD';
// exchange time of the ws snapshot; l2 update number k is stamped WS_T0 + k ms, which
// lets a client read from the unified `timestamp` how many updates its book contains
export const WS_T0 = Date.UTC (2026, 0, 1);

const MID_TICKS = 10000000; // 100000.00 in ticks of 0.01
const SIZE_UNIT = 1e8;      // sizes have 8 decimals

function randomSource (seed) {
    let a = seed >>> 0;
    return () => { // mulberry32
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul (t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul (t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const priceString = (ticks) => (ticks / 100).toFixed (2);
const sizeString = (units) => (units / SIZE_UNIT).toFixed (8);

// A side is { 'dir': -1 | 1, 'ticks': [...], 'sizes': [...] }, best level first.
function makeSide (random, dir, levels) {
    const ticks = [];
    const sizes = [];
    let tick = MID_TICKS;
    for (let i = 0; i < levels; i++) {
        tick += dir * (1 + Math.floor (random () * 8));
        ticks.push (tick);
        sizes.push (randomSize (random));
    }
    return { dir, ticks, sizes };
}

const randomSize = (random) => 1 + Math.floor (random () * 2 * SIZE_UNIT);

// FNV-1a (32 bit) over `<side><cents>,<size * 1e8>;` of every level, best first, bids then
// asks. Every language computes the same thing over the book it ends up with.
export function digest (book) {
    let h = 0x811c9dc5;
    for (const [ name, side ] of [ [ 'b', book.bids ], [ 'a', book.asks ] ]) {
        for (let i = 0; i < side.ticks.length; i++) {
            const text = name + side.ticks[i] + ',' + side.sizes[i] + ';';
            for (let j = 0; j < text.length; j++) {
                h = Math.imul (h ^ text.charCodeAt (j), 0x01000193);
            }
        }
    }
    return (h >>> 0).toString (16).padStart (8, '0');
}

export function restBook (levels) {
    const random = randomSource (1);
    const book = { 'bids': makeSide (random, -1, levels), 'asks': makeSide (random, 1, levels) };
    const rows = (side) => side.ticks.map ((t, i) => ({ 'price': priceString (t), 'size': sizeString (side.sizes[i]) }));
    const body = JSON.stringify ({
        'pricebook': {
            'product_id': SYMBOL_ID,
            'bids': rows (book.bids),
            'asks': rows (book.asks),
            'time': new Date (WS_T0).toISOString (),
        },
    });
    return { body, 'digest': digest (book), 'levels': 2 * levels };
}

function level2Message (sequence, type, updates) {
    return JSON.stringify ({
        'channel': 'l2_data',
        'client_id': '',
        'timestamp': new Date (WS_T0 + sequence).toISOString (),
        'sequence_num': sequence,
        'events': [ { 'type': type, 'product_id': SYMBOL_ID, 'updates': updates } ],
    });
}

const level2Row = (side, ticks, units, eventTime) => ({
    'side': (side.dir < 0) ? 'bid' : 'offer',
    'event_time': eventTime,
    'price_level': priceString (ticks),
    'new_quantity': (units === 0) ? '0' : sizeString (units),
});

// One price level change, applied to the server's own copy of the book: 40% new size,
// 30% new price level, 30% removed level. Most of them near the top of the book.
function change (random, side) {
    const n = side.ticks.length;
    const near = Math.floor (-Math.log (1 - random ()) * 200);
    let i = (random () < 0.05) ? Math.floor (random () * n) : near;
    i = Math.min (Math.max (i, 1), n - 2);
    const kind = random ();
    const size = randomSize (random);
    if (kind >= 0.7 && n > 3) {
        const [ tick ] = side.ticks.splice (i, 1);
        side.sizes.splice (i, 1);
        return [ tick, 0 ];
    }
    const tick = side.ticks[i] + side.dir;
    if (kind >= 0.4 && tick !== side.ticks[i + 1]) {
        side.ticks.splice (i + 1, 0, tick);
        side.sizes.splice (i + 1, 0, size);
        return [ tick, size ];
    }
    side.sizes[i] = size;
    return [ side.ticks[i], size ];
}

export function level2Stream ({ levels, updates, changes }) {
    const random = randomSource (2);
    const book = { 'bids': makeSide (random, -1, levels), 'asks': makeSide (random, 1, levels) };
    const epoch = '1970-01-01T00:00:00Z';
    const rows = [];
    for (const side of [ book.bids, book.asks ]) {
        side.ticks.forEach ((t, i) => rows.push (level2Row (side, t, side.sizes[i], epoch)));
    }
    const snapshot = Buffer.from (level2Message (0, 'snapshot', rows));
    const messages = [];
    for (let k = 1; k <= updates; k++) {
        const eventTime = new Date (WS_T0 + k).toISOString ();
        const batch = [];
        for (let c = 0; c < changes; c++) {
            const side = (random () < 0.5) ? book.bids : book.asks;
            const [ tick, size ] = change (random, side);
            batch.push (level2Row (side, tick, size, eventTime));
        }
        messages.push (Buffer.from (level2Message (k, 'update', batch)));
    }
    return {
        snapshot,
        messages,
        // same time stamp as update k and no changes: wakes a client that started to wait
        // after update k had been handled
        'idle': (k) => Buffer.from (level2Message (k, 'update', [])),
        'digest': digest (book),
        'levels': book.bids.ticks.length + book.asks.ticks.length,
    };
}

function product (base, quote, price) {
    return {
        'product_id': base + '-' + quote,
        'price': price,
        'price_percentage_change_24h': '1.25',
        'volume_24h': '10967.87426597',
        'volume_percentage_change_24h': '14.5',
        'base_increment': '0.00000001',
        'quote_increment': '0.01',
        'quote_min_size': '1',
        'quote_max_size': '150000000',
        'base_min_size': '0.00000001',
        'base_max_size': '3400',
        'base_name': base + ' coin',
        'quote_name': quote,
        'watched': false,
        'is_disabled': false,
        'new': false,
        'status': 'online',
        'cancel_only': false,
        'limit_only': false,
        'post_only': false,
        'trading_disabled': false,
        'auction_mode': false,
        'product_type': 'SPOT',
        'quote_currency_id': quote,
        'base_currency_id': base,
        'fcm_trading_session_details': null,
        'mid_market_price': '',
        'alias': '',
        'alias_to': [],
        'base_display_symbol': base,
        'quote_display_symbol': quote,
        'view_only': false,
        'price_increment': '0.01',
        'display_name': base + '-' + quote,
        'product_venue': 'CBE',
    };
}

export function restBodies (levels, assets = 400) {
    const codes = [ 'BTC', 'ETH' ];
    for (let i = codes.length; i < assets; i++) {
        codes.push ('AST' + i.toString ().padStart (3, '0'));
    }
    const spot = [];
    for (const code of codes) {
        spot.push (product (code, 'USD', '100000'));
        spot.push (product (code, 'EUR', '90000'));
    }
    const rates = { 'USD': '1', 'EUR': '0.9' };
    codes.forEach ((code, i) => { rates[code] = (1 / (100000 - i)).toFixed (12); });
    const book = restBook (levels);
    return {
        'book': book,
        'spot': JSON.stringify ({ 'products': spot, 'num_products': spot.length }),
        'futures': JSON.stringify ({ 'products': [], 'num_products': 0 }),
        'fiat': JSON.stringify ({ 'data': [
            { 'id': 'USD', 'name': 'US Dollar', 'min_size': '0.01' },
            { 'id': 'EUR', 'name': 'Euro', 'min_size': '0.01' },
        ] }),
        'crypto': JSON.stringify ({ 'data': codes.map ((code, i) => ({
            'asset_id': '00000000-0000-4000-8000-' + i.toString ().padStart (12, '0'),
            'code': code,
            'name': code + ' coin',
            'color': '#0433FF',
            'sort_index': 100 + i,
            'exponent': 8,
            'type': 'crypto',
            'address_regex': '^[0-9a-zA-Z]{40}$',
        })) }),
        'rates': JSON.stringify ({ 'data': { 'currency': 'USD', 'rates': rates } }),
    };
}
