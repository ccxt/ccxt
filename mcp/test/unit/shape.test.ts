import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shapeResult } from '../../ts/shape.js';
import { ArgError } from '../../ts/tools/common.js';

// symbol-keyed map, like fetchFundingRates / fetchTickers
const rates: Record<string, any> = {
    'A/USDT:USDT': { 'symbol': 'A/USDT:USDT', 'fundingRate': 0.0001, 'nextFundingDatetime': '2026-11-08T16:00:00.000Z', 'markPrice': 1 },
    'B/USDT:USDT': { 'symbol': 'B/USDT:USDT', 'fundingRate': -0.003, 'nextFundingDatetime': '2026-11-08T16:00:00.000Z', 'markPrice': 2 },
    'C/USDT:USDT': { 'symbol': 'C/USDT:USDT', 'fundingRate': undefined, 'nextFundingDatetime': undefined, 'markPrice': 3 },
    'D/USDT:USDT': { 'symbol': 'D/USDT:USDT', 'fundingRate': 0.002, 'nextFundingDatetime': '2026-11-08T16:00:00.000Z', 'markPrice': 4 },
};

test ('no options leaves the result untouched', () => {
    const shaped = shapeResult (rates, {});
    assert.equal (shaped.data, rates);
    assert.deepEqual (shaped.meta, {});
});

test ('sortBy descending + limit on a symbol-keyed map keeps keys, order and reports totals', () => {
    const shaped = shapeResult (rates, { 'sortBy': '-fundingRate', 'limit': 2 });
    assert.deepEqual (Object.keys (shaped.data), [ 'D/USDT:USDT', 'A/USDT:USDT' ]);
    assert.equal (shaped.meta.matched, 4);
    assert.deepEqual (shaped.meta.window, { 'offset': 0, 'count': 2 });
    assert.ok (shaped.meta.notice.includes ('"offset": 2'));
    assert.equal (shaped.meta.hasMore, undefined, 'hasMore is reserved for next_page pagination');
    assert.equal (shaped.meta.total, undefined);
    assert.equal (shaped.meta.sortedBy, '-fundingRate');
});

test ('ascending sort puts entries missing the field last', () => {
    const shaped = shapeResult (rates, { 'sortBy': 'fundingRate' });
    assert.deepEqual (Object.keys (shaped.data), [ 'B/USDT:USDT', 'A/USDT:USDT', 'D/USDT:USDT', 'C/USDT:USDT' ]);
    assert.equal (shaped.meta.window, undefined, 'everything returned');
    const descending = shapeResult (rates, { 'sortBy': '-fundingRate' });
    assert.deepEqual (Object.keys (descending.data).pop (), 'C/USDT:USDT', 'missing values sink in both directions');
});

test ('fields projects each entry of a map', () => {
    const shaped = shapeResult (rates, { 'fields': [ 'fundingRate' ], 'sortBy': 'fundingRate', 'limit': 1 });
    assert.deepEqual (shaped.data, { 'B/USDT:USDT': { 'fundingRate': -0.003 } });
});

test ('offset walks a sorted list slice by slice', () => {
    const second = shapeResult (rates, { 'sortBy': 'fundingRate', 'limit': 2, 'offset': 2, 'fields': [ 'fundingRate' ] });
    assert.deepEqual (Object.keys (second.data), [ 'D/USDT:USDT', 'C/USDT:USDT' ]);
    assert.deepEqual (second.meta.window, { 'offset': 2, 'count': 2 });
    assert.equal (second.meta.notice, undefined, 'last slice — nothing further to point at');
    assert.throws (() => shapeResult (rates, { 'offset': -1 }), ArgError);
});

test ('fields keeps nulls and reports names that exist on no entry', () => {
    const shaped = shapeResult (rates, { 'sortBy': '-markPrice', 'offset': 1, 'limit': 1, 'fields': [ 'fundingRate', 'nextFundingDatetime', 'nope' ] });
    assert.deepEqual (shaped.data, { 'C/USDT:USDT': { 'fundingRate': null, 'nextFundingDatetime': null } });
    assert.deepEqual (shaped.meta.unknownFields, [ 'nope' ]);
    assert.deepEqual (shaped.meta.fields, [ 'fundingRate', 'nextFundingDatetime' ]);
});

test ('fields found only after the first 20 entries survive sorting and projection', () => {
    const rows = Array.from ({ 'length': 20 }, (_, i) => ({ 'symbol': 'COIN' + i, 'price': i }));
    const option = { 'symbol': 'OPT', 'price': 100, 'optionType': 'call' };
    const shaped = shapeResult ([ ...rows, option ], { 'sortBy': '-price', 'limit': 1, 'fields': [ 'optionType', 'nope' ] });
    assert.deepEqual (shaped.data, [ { 'symbol': 'OPT', 'optionType': 'call' } ]);
    assert.deepEqual (shaped.meta.unknownFields, [ 'nope' ]);
});

test ('array rows keep symbol when projecting, and numeric strings sort numerically', () => {
    const rows = [ { 'symbol': 'X', 'v': '10' }, { 'symbol': 'Y', 'v': '9' }, { 'symbol': 'Z', 'v': '100' } ];
    const shaped = shapeResult (rows, { 'sortBy': '-v', 'fields': [ 'v' ] });
    assert.deepEqual (shaped.data, [ { 'symbol': 'Z', 'v': '100' }, { 'symbol': 'X', 'v': '10' }, { 'symbol': 'Y', 'v': '9' } ]);
    assert.deepEqual (shaped.meta.fields, [ 'symbol', 'v' ]);
});

test ('a single structure only takes fields; sortBy/limit are ignored with a notice', () => {
    const single = { 'symbol': 'BTC/USDT:USDT', 'fundingRate': 0.0001, 'markPrice': 50000, 'interval': '8h' };
    const shaped = shapeResult (single, { 'fields': [ 'fundingRate' ], 'limit': 5 });
    assert.deepEqual (shaped.data, { 'fundingRate': 0.0001 });
    assert.ok (shaped.meta.notice.includes ('single structure'));
});

test ('sortBy on a field that is null everywhere says so instead of "not present"', () => {
    const allNull = { 'A': { 'symbol': 'A', 'x': null, 'y': 1 }, 'B': { 'symbol': 'B', 'x': null, 'y': 2 } };
    assert.throws (() => shapeResult (allNull, { 'sortBy': 'x' }), (error: any) => error instanceof ArgError && error.message.includes ('null on every entry'));
});

test ('unknown sortBy / fields fail with the available field names', () => {
    assert.throws (() => shapeResult (rates, { 'sortBy': '-funding' }), (error: any) => error instanceof ArgError && error.hint.includes ('fundingRate'));
    assert.throws (() => shapeResult (rates, { 'fields': [ 'nope' ] }), (error: any) => error instanceof ArgError && error.hint.includes ('markPrice'));
    assert.throws (() => shapeResult (rates, { 'limit': 0 }), ArgError);
});

test ('an empty symbol-keyed map is a list with no entries, not a single structure', () => {
    const shaped = shapeResult ({}, { 'sortBy': '-fundingRate', 'limit': 5 });
    assert.deepEqual (shaped.data, {});
    assert.equal (shaped.meta.matched, 0);
    assert.equal (shaped.meta.notice, undefined);
});

test ('a balance shapes its per-currency entries, not the free/used/total aggregates', () => {
    const balance = {
        'BTC': { 'free': 1, 'used': 0, 'total': 1 },
        'ETH': { 'free': 0, 'used': 2, 'total': 2 },
        'free': { 'BTC': 1, 'ETH': 0 },
        'used': { 'BTC': 0, 'ETH': 2 },
        'total': { 'BTC': 1, 'ETH': 2 },
        'timestamp': 1,
        'datetime': '1970-01-01T00:00:00.001Z',
    };
    const shaped = shapeResult (balance, { 'fields': [ 'free' ], 'sortBy': '-total' });
    assert.deepEqual (shaped.data, { 'ETH': { 'free': 0 }, 'BTC': { 'free': 1 } });
    assert.ok (shaped.meta.balance.includes ('aggregates'));
});

test ('the optional debt aggregate is not counted as a currency', () => {
    const balance = {
        'BTC': { 'free': 1, 'used': 1, 'total': 2, 'debt': 0.5 },
        'free': { 'BTC': 1 }, 'used': { 'BTC': 1 }, 'total': { 'BTC': 2 }, 'debt': { 'BTC': 0.5 },
    };
    const shaped = shapeResult (balance, { 'fields': [ 'debt' ], 'sortBy': '-debt' });
    assert.equal (shaped.meta.matched, 1);
    assert.deepEqual (shaped.data, { 'BTC': { 'debt': 0.5 } });
});

test ('empty strings sort last like missing values', () => {
    const rows = [ { 'v': 'b' }, { 'v': '' }, { 'v': 'a' } ];
    assert.deepEqual (shapeResult (rows, { 'sortBy': 'v' }).data.map ((row: any) => row.v), [ 'a', 'b', '' ]);
});

test ('a sorted map with integer-like keys reports its order in meta.keyOrder', () => {
    const shaped = shapeResult ({ '10': { 'v': 1 }, '2': { 'v': 3 }, 'a': { 'v': 2 } }, { 'sortBy': '-v' });
    assert.deepEqual (shaped.meta.keyOrder, [ '2', 'a', '10' ]);
});

test ('an offset past the end says so', () => {
    const shaped = shapeResult (rates, { 'offset': 10 });
    assert.equal (Object.keys (shaped.data).length, 0);
    assert.ok (shaped.meta.notice.includes ('past the end'));
});

test ('sortBy/fields on array rows (OHLCV) explain why they do not apply', () => {
    assert.throws (() => shapeResult ([ [ 1, 2, 3, 4, 5, 6 ], [ 2, 2, 3, 4, 5, 6 ] ], { 'sortBy': 'close' }), (error: any) => error instanceof ArgError && error.message.includes ('OHLCV'));
});

test ('fields on a scalar result is reported as ignored', () => {
    const shaped = shapeResult (42, { 'fields': [ 'x' ] });
    assert.equal (shaped.data, 42);
    assert.ok (shaped.meta.notice.includes ('ignored'));
});
