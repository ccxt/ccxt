import assert from 'assert';
import { ArrayCache, ArrayCacheBySymbolById, ArrayCacheByOutcomeById, ArrayCacheBySymbolBySide } from '../../../base/ws/Cache.js';

// native ts test, intentionally not transpiled: removeAt () is a js-only helper on
// BaseCache. The caches subclass Array, so the receiver is not a pristine array and
// Array.prototype.shift / splice fall back to their generic paths; the language ports
// carry no equivalent method, so the transpiled test.cache suite must not reference it.
// language-native siblings: python/ccxt/pro/test/base/test_cache_native.py,
// php/pro/test/base/test_cache_native.php, cs/tests/ArrayCacheRegressionTest.cs

function indexesOf (cache: any) {
    const result = [];
    for (let i = 0; i < cache.length; i++) {
        result.push (cache[i]['i']);
    }
    return result.join (',');
}

function testWsCacheNative () {

    // ----------------------------------------------------------------------------
    // removeAt () drops exactly one row, keeps the surviving order and returns the
    // removed row, so the move-to-end and eviction paths built on it stay correct

    const cache = new ArrayCache ();
    cache.append ({ 'symbol': 'BTC/USDT', 'i': 0 });
    cache.append ({ 'symbol': 'BTC/USDT', 'i': 1 });
    cache.append ({ 'symbol': 'BTC/USDT', 'i': 2 });
    cache.append ({ 'symbol': 'BTC/USDT', 'i': 3 });

    const removedMiddle = cache.removeAt (1);
    assert (removedMiddle['i'] === 1);
    const lengthAfterMiddle = cache.length;
    assert (lengthAfterMiddle === 3);
    assert (indexesOf (cache) === '0,2,3');

    const removedLast = cache.removeAt (2);
    assert (removedLast['i'] === 3);
    const lengthAfterLast = cache.length;
    assert (lengthAfterLast === 2);
    assert (indexesOf (cache) === '0,2');

    const removedFirst = cache.removeAt (0);
    assert (removedFirst['i'] === 0);
    const lengthAfterFirst = cache.length;
    assert (lengthAfterFirst === 1);
    assert (indexesOf (cache) === '2');

    // the cache is still a real array afterwards, callers slice and iterate it
    assert (Array.isArray (cache));
    const sliced = cache.slice ();
    assert (sliced.length === 1);
    assert (sliced[0]['i'] === 2);

    // ----------------------------------------------------------------------------
    // ArrayCacheBySymbolById: tail, middle, and head updates keep reference
    // identity, never evict at maxSize, and keep internal fields non-enumerable

    const byId = new ArrayCacheBySymbolById (5);
    const refs = [];
    for (let i = 0; i < 5; i++) {
        const row = { 'symbol': 'BTC/USDT', 'id': 'o' + i, 'i': i, 'keep': 'k' + i };
        refs.push (row);
        byId.append (row);
    }
    assert (Array.isArray (byId));
    assert.deepStrictEqual (Object.keys (byId), [ '0', '1', '2', '3', '4' ]);

    // tail-most update: O(1) in-place merge with unchanged order and identity
    byId.append ({ 'symbol': 'BTC/USDT', 'id': 'o4', 'i': 40 });
    assert.strictEqual (byId.length, 5);
    assert.strictEqual (byId[4], refs[4]);
    assert.strictEqual (byId[4]['keep'], 'k4');
    assert.strictEqual (indexesOf (byId), '0,1,2,3,40');

    // middle and oldest updates move in place without triggering eviction
    byId.append ({ 'symbol': 'BTC/USDT', 'id': 'o2', 'i': 20 });
    assert.strictEqual (byId[4], refs[2]);
    assert.strictEqual (indexesOf (byId), '0,1,3,40,20');
    byId.append ({ 'symbol': 'BTC/USDT', 'id': 'o0', 'i': 10 });
    assert.strictEqual (byId[4], refs[0]);
    assert.strictEqual (indexesOf (byId), '1,3,40,20,10');
    assert.deepStrictEqual (Object.keys (byId), [ '0', '1', '2', '3', '4' ]);
    assert.strictEqual (byId.slice (-2).length, 2);

    // single-symbol steady eviction keeps bucket; multi-symbol drops emptied buckets
    for (let i = 5; i < 12; i++) {
        byId.append ({ 'symbol': 'BTC/USDT', 'id': 'o' + i, 'i': i });
    }
    assert.strictEqual (byId.length, 5);
    assert.deepStrictEqual (Object.keys (byId.hashmap), [ 'BTC/USDT' ]);
    assert.strictEqual (Object.keys (byId.hashmap['BTC/USDT']).length, 5);
    for (let i = 0; i < 5; i++) {
        byId.append ({ 'symbol': 'S' + i + '/USDT', 'id': 's' + i, 'i': i });
    }
    assert.strictEqual (byId.hashmap['BTC/USDT'], undefined);
    assert.strictEqual (Object.keys (byId.hashmap).length, 5);
    byId.clear ();
    assert.strictEqual (byId.length, 0);
    byId.append ({ 'symbol': 'BTC/USDT', 'id': 'o1', 'i': 99 });
    assert.strictEqual (byId.length, 1);
    assert.strictEqual (byId[0]['i'], 99);

    // maxSize === 1: update, same-symbol eviction, and cross-symbol eviction
    const one = new ArrayCacheBySymbolById (1);
    const firstRef = { 'symbol': 'BTC/USDT', 'id': 'a', 'i': 1 };
    one.append (firstRef);
    one.append ({ 'symbol': 'BTC/USDT', 'id': 'a', 'i': 2 });
    assert.strictEqual (one[0], firstRef);
    assert.strictEqual (one[0]['i'], 2);
    one.append ({ 'symbol': 'BTC/USDT', 'id': 'b', 'i': 3 });
    assert.deepStrictEqual (Object.keys (one.hashmap['BTC/USDT']), [ 'b' ]);
    one.append ({ 'symbol': 'ETH/USDT', 'id': 'c', 'i': 4 });
    assert.deepStrictEqual (Object.keys (one.hashmap), [ 'ETH/USDT' ]);

    // stale hashmap entry and externally replaced row fallback
    const stale = new ArrayCacheBySymbolById (2);
    stale.append ({ 'symbol': 'ETH/USDT', 'id': 'e1', 'i': 1 });
    stale.append ({ 'symbol': 'SOL/USDT', 'id': 's1', 'i': 2 });
    stale.hashmap['BTC/USDT'] = { 'ghost': { 'symbol': 'BTC/USDT', 'id': 'ghost', 'i': 0 } };
    stale.append ({ 'symbol': 'BTC/USDT', 'id': 'ghost', 'i': 3 });
    assert.strictEqual (stale.length, 2);
    assert.strictEqual (indexesOf (stale), '2,3');
    assert.strictEqual (stale.hashmap['ETH/USDT'], undefined);
    stale[0] = { 'symbol': 'SOL/USDT', 'id': 's1', 'i': 99 };
    stale.append ({ 'symbol': 'SOL/USDT', 'id': 's1', 'i': 4 });
    assert.strictEqual (stale.length, 2);
    assert.strictEqual (indexesOf (stale), '3,4');

    // ArrayCacheByOutcomeById & ArrayCacheBySymbolBySide move-to-end and visibility
    const byOutcome = new ArrayCacheByOutcomeById (2);
    const yesRef = { 'symbol': 'MKT', 'outcome': 'yes', 'id': '1', 'i': 1 };
    byOutcome.append (yesRef);
    byOutcome.append ({ 'symbol': 'MKT', 'outcome': 'no', 'id': '1', 'i': 2 });
    byOutcome.append ({ 'symbol': 'MKT', 'outcome': 'yes', 'id': '1', 'i': 3 });
    assert.strictEqual (byOutcome[1], yesRef);
    assert.strictEqual (indexesOf (byOutcome), '2,3');
    assert.deepStrictEqual (Object.keys (byOutcome), [ '0', '1' ]);

    const bySide = new ArrayCacheBySymbolBySide ();
    const longRef = { 'symbol': 'BTC/USDT', 'side': 'long', 'i': 1 };
    bySide.append (longRef);
    bySide.append ({ 'symbol': 'ETH/USDT', 'side': 'short', 'i': 2 });
    bySide.append ({ 'symbol': 'BTC/USDT', 'side': 'long', 'i': 3 });
    assert.strictEqual (bySide[1], longRef);
    assert.strictEqual (indexesOf (bySide), '2,3');
    bySide.append ({ 'symbol': 'BTC/USDT', 'side': 'long', 'i': 4 });
    assert.strictEqual (bySide[1], longRef);
    assert.strictEqual (indexesOf (bySide), '2,4');
    assert.deepStrictEqual (Object.keys (bySide), [ '0', '1' ]);
}

export default testWsCacheNative;
