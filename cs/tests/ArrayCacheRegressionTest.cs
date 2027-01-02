using ccxt.pro;

namespace Tests;

// Hand-written (NOT transpiled) regression tests for the C#-only ArrayCache
// defects fixed alongside this file. They live here rather than in
// cs/tests/Generated/Base/Ws/test.cache.cs because that file is regenerated
// from ts/src/pro/test/base/test.cache.ts and build/cleanup.sh restores the
// whole cs/tests/Generated tree, so anything added there is thrown away.
//
// Every case below targets behaviour that the transpiled suite cannot reach:
//   * the upstream test only ever constructs `new ArrayCacheByTimestamp ()`
//     with NO maxSize (ts/src/pro/test/base/test.cache.ts:71 and :292), so the
//     bounded-eviction branch of ArrayCacheByTimestamp.append was completely
//     uncovered - which is exactly why it shipped broken (it deleted the
//     hashmap key but never removed the row, so the OHLCV cache grew without
//     bound and `Count == maxSize` never matched again).
//   * the transpiled suite compares values, never object identity, so it could
//     not see that the C# update path rebound a local instead of mutating the
//     cached object that consumers already hold a reference to.
//   * `getLimit` on an unseen symbol used the raw Dictionary indexer and threw
//     KeyNotFoundException where TS returns `limit`.
//
// If any of these are ever expressed upstream in TypeScript, the equivalent
// case belongs in ts/src/pro/test/base/test.cache.ts and can be dropped here.

public partial class BaseTest
{
    private static List<object> ohlcvRow(int timestamp, int open, int high, int low)
    {
        return new List<object>() { timestamp, open, high, low };
    }

    private static Dictionary<string, object> orderRow(string symbol, string id, params object[] extra)
    {
        var row = new Dictionary<string, object>() { { "symbol", symbol }, { "id", id } };
        for (var i = 0; i + 1 < extra.Length; i += 2)
        {
            row[extra[i].ToString()] = extra[i + 1];
        }
        return row;
    }

    public void testWsCacheRegressions()
    {
        testArrayCacheByTimestampEviction();
        testArrayCacheByTimestampInPlaceMerge();
        testArrayCacheByTimestampShorterUpdateDropsTail();
        testArrayCacheUnboundedWhenMaxSizeFalsy();
        testArrayCacheGetLimitMissingSymbol();
        testArrayCacheClearResetsBookkeeping();
        testArrayCacheBySymbolByIdMutatesStoredReference();
        testArrayCacheBySymbolBySideMutatesStoredReference();
        testArrayCacheBySymbolByIdSharedHashmap();
        testArrayCacheKeyScanPreservesConversions();
        testArrayCacheStringKeyFallbacks();
        testArrayCacheKeyedTailMiddleOldestAndEviction();
        testArrayCacheKeyedNonMergeableAndStaleHashmap();
    }

    private void testArrayCacheKeyScanPreservesConversions()
    {
        foreach (var variant in new[] { "id", "outcome", "side" })
        {
            ArrayCache cache = variant == "side" ? new ArrayCacheBySymbolBySide() :
                variant == "outcome" ? new ArrayCacheByOutcomeById(3) : new ArrayCacheBySymbolById(3);
            var keyField = variant == "outcome" ? "outcome" : "symbol";
            var subKey = variant == "side" ? "side" : "id";
            var numeric = new Dictionary<string, object> { { keyField, "A" }, { subKey, 1 }, { "retained", true } };
            var other = new Dictionary<string, object> { { keyField, "B" }, { subKey, "1" } };
            var tail = new Dictionary<string, object> { { keyField, "A" }, { subKey, "2" } };
            cache.append(numeric);
            cache.append(other);
            cache.append(tail);
            // Incoming numeric keys must retain SafeString's conversion rules.
            cache.append(new Dictionary<string, object> { { keyField, "B" }, { subKey, 1 }, { "updated", 1 } });
            Assert(object.ReferenceEquals(cache[0], numeric) && object.ReferenceEquals(cache[1], tail), "scan must match both fields and preserve order");
            Assert(object.ReferenceEquals(cache[2], other), "numeric update must keep the stored reference");
            cache.append(new Dictionary<string, object> { { keyField, "A" }, { subKey, "1" }, { "updated", 2 } });
            cache.append(new Dictionary<string, object> { { keyField, "A" }, { subKey, "1" }, { "updated", 3 } });
            Assert(cache.Count == 3 && object.ReferenceEquals(cache[2], numeric), "repeated tail update must not evict or duplicate");
            Assert((bool)numeric["retained"] && (int)numeric["updated"] == 3, "partial updates must keep fields and references");
            Assert(Convert.ToInt32(cache.getLimit(null, null)) == 3 && Convert.ToInt32(cache.getLimit("A", null)) == 2, "scan optimization must preserve update scopes");
        }
    }

    private sealed class CacheKeyProbe : ArrayCache
    {
        public static string ReadKey(object row, string field) => cacheStringKey(row, field);
    }

    private sealed class DerivedCacheRow : Dictionary<string, object> { }

    private void testArrayCacheStringKeyFallbacks()
    {
        var previousCulture = System.Globalization.CultureInfo.CurrentCulture;
        try
        {
            System.Globalization.CultureInfo.CurrentCulture = new System.Globalization.CultureInfo("fr-FR");
            foreach (var value in new object[] { "1", "", null, 1, 1L, 1.5, 1.5m, 1.5f, true, new object() })
            {
                var row = new Dictionary<string, object> { { "id", value } };
                foreach (var shape in new object[] { row, new System.Collections.ObjectModel.ReadOnlyDictionary<string, object>(row), new DerivedCacheRow { { "id", value } } })
                {
                    Assert(CacheKeyProbe.ReadKey(shape, "id") == ccxt.Exchange.SafeString(shape, "id"), "cache key conversion must match SafeString for " + shape.GetType() + "/" + value);
                    Assert(CacheKeyProbe.ReadKey(shape, "missing") == null, "missing fields must retain the null fallback");
                }
            }
            Assert(CacheKeyProbe.ReadKey(null, "id") == null, "null rows must retain the null fallback");
        }
        finally
        {
            System.Globalization.CultureInfo.CurrentCulture = previousCulture;
        }
    }

    // 1. THE CRITICAL ONE. ArrayCacheByTimestamp(3) fed 10 distinct timestamps
    // must hold exactly the last 3 rows, and the hashmap must shrink with them.
    // Before the fix the eviction branch read this[0] and dropped the hashmap
    // key but never called RemoveAt(0), so Count climbed past maxSize on the
    // first eviction and the `Count == maxSize` equality never matched again:
    // this asserted 3 but got 10, with a 10-entry hashmap.
    private void testArrayCacheByTimestampEviction()
    {
        var cache = new ArrayCacheByTimestamp(3);
        for (var i = 0; i < 10; i++)
        {
            cache.append(ohlcvRow(i * 100, i, i, i));
        }

        Assert(cache.Count == 3, "ArrayCacheByTimestamp(3) must evict: expected Count 3, got " + cache.Count);
        Assert(cache.hashmap.Count == 3, "ArrayCacheByTimestamp(3) hashmap must shrink with the rows: expected 3, got " + cache.hashmap.Count);

        // the surviving rows are the newest three, in insertion order
        for (var i = 0; i < 3; i++)
        {
            var expectedTimestamp = (7 + i) * 100;
            var row = cache[i] as List<object>;
            Assert(row != null, "evicting ArrayCacheByTimestamp must keep OHLCV rows intact");
            Assert(Convert.ToInt32(row[0]) == expectedTimestamp, "expected timestamp " + expectedTimestamp + " at index " + i + ", got " + row[0]);
            Assert(cache.hashmap.ContainsKey(expectedTimestamp.ToString()), "hashmap must still key the surviving row " + expectedTimestamp);
        }
        // and every evicted key is really gone, not stranded pointing at an orphan
        for (var i = 0; i < 7; i++)
        {
            Assert(!cache.hashmap.ContainsKey((i * 100).ToString()), "evicted timestamp " + (i * 100) + " must be removed from the hashmap");
        }

        // a bounded cache stays bounded across an update to an existing timestamp
        cache.append(ohlcvRow(900, 42, 42, 42));
        Assert(cache.Count == 3, "updating an existing timestamp must not grow a bounded cache, got " + cache.Count);
        Assert(cache.hashmap.Count == 3, "updating an existing timestamp must not grow the hashmap, got " + cache.hashmap.Count);
    }

    // 2. TS does `for (const prop in item) reference[prop] = item[prop]`, so the
    // candle already in the cache is mutated in place and anyone holding it
    // sees the update. The C# port swapped the slot for a brand new object, so
    // a consumer's reference silently went stale. Value equality could not
    // catch this - only holding the reference across the append can.
    private void testArrayCacheByTimestampInPlaceMerge()
    {
        var cache = new ArrayCacheByTimestamp();
        var first = ohlcvRow(100, 1, 2, 3);
        cache.append(first);
        cache.append(ohlcvRow(200, 5, 6, 7));

        cache.append(ohlcvRow(100, 11, 22, 33));

        Assert(cache.Count == 2, "updating an existing timestamp must not append a row, got " + cache.Count);
        Assert(object.ReferenceEquals(cache[0], first), "the cached candle object must be reused, not replaced");
        // the externally held reference must observe the update
        Assert(Convert.ToInt32(first[1]) == 11, "held reference must see the merged open, got " + first[1]);
        Assert(Convert.ToInt32(first[2]) == 22, "held reference must see the merged high, got " + first[2]);
        Assert(Convert.ToInt32(first[3]) == 33, "held reference must see the merged low, got " + first[3]);
        Assert(Convert.ToInt32(first[0]) == 100, "the timestamp must survive the merge, got " + first[0]);
        // the updated row keeps its position, it does not jump to the end
        var second = cache[1] as List<object>;
        Assert(Convert.ToInt32(second[0]) == 200, "an in-place update must not reorder the cache");
        Assert(object.ReferenceEquals(cache.hashmap["100"], first), "the hashmap must keep pointing at the live object");
    }

    // Incoming length wins: a shorter candle must drop the previous tail.
    // Price / amount / OHLCV slots are stored as Double.
    private void testArrayCacheByTimestampShorterUpdateDropsTail()
    {
        var cache = new ArrayCacheByTimestamp();
        cache.append(new List<object>() { 100.0, 1.0, 2.0, 3.0, 4.0, 5.0 });
        cache.append(new List<object>() { 200.0, 1.0, 2.0, 3.0, 4.0, 5.0 });
        cache.append(new List<object>() { 100.0, 9.0, 9.0 });
        var first = cache[0] as List<object>;
        Assert(first != null, "merged candle must stay a list");
        Assert(first.Count == 3, "shorter update must drop the stale OHLCV tail, got count " + first.Count);
        Assert(first[0] is double, "timestamp is stored as Double, got " + first[0].GetType());
        Assert(Convert.ToDouble(first[0]) == 100.0, "timestamp value must survive");
        Assert(Convert.ToDouble(first[1]) == 9.0, "open must take the incoming value");
        var keys = new object[] { first[0], (cache[1] as List<object>)[0] };
        Array.Sort(keys); // same Comparer<object> path as OrderBy — must not throw
    }

    // 6. `if (this.maxSize && ...)` in TS is a truthiness test, so 0/undefined
    // mean UNBOUNDED. maxSize legitimately arrives as 0 from a .filter()
    // copy-construction; treating it as "bound to zero" would empty the cache.
    private void testArrayCacheUnboundedWhenMaxSizeFalsy()
    {
        var zeroBounded = new ArrayCache(0);
        var unbounded = new ArrayCache();
        var zeroByTimestamp = new ArrayCacheByTimestamp(0);
        // ArrayCacheBySymbolById(0) is the sharp one: its eviction guard used to
        // omit the `!= 0` test entirely, so `Count == maxSize` matched on the
        // EMPTY list and RemoveAt(0) threw ArgumentOutOfRangeException on the
        // very first append.
        var zeroById = new ArrayCacheBySymbolById(0);
        for (var i = 0; i < 5; i++)
        {
            zeroBounded.append(orderRow("BTC/USDT", i.ToString(), "i", i));
            unbounded.append(orderRow("BTC/USDT", i.ToString(), "i", i));
            zeroByTimestamp.append(ohlcvRow(i * 100, i, i, i));
            zeroById.append(orderRow("BTC/USDT", i.ToString(), "i", i));
        }
        Assert(zeroBounded.Count == 5, "ArrayCache(0) is unbounded, expected 5 rows, got " + zeroBounded.Count);
        Assert(unbounded.Count == 5, "ArrayCache() is unbounded, expected 5 rows, got " + unbounded.Count);
        Assert(zeroByTimestamp.Count == 5, "ArrayCacheByTimestamp(0) is unbounded, expected 5 rows, got " + zeroByTimestamp.Count);
        Assert(zeroByTimestamp.hashmap.Count == 5, "ArrayCacheByTimestamp(0) must not evict hashmap keys, got " + zeroByTimestamp.hashmap.Count);
        Assert(zeroById.Count == 5, "ArrayCacheBySymbolById(0) is unbounded, expected 5 rows, got " + zeroById.Count);
    }

    // 4. TS reads a missing key as undefined and falls through to `return limit`.
    // The C# port indexed the Dictionary directly and threw KeyNotFoundException,
    // which surfaced as a hard crash the first time watchOrders was called for a
    // symbol that had not produced an update yet. getLimit returns Int64? (the box
    // the generated `limitVar` shadows read), so these assertions read Int64.
    private void testArrayCacheGetLimitMissingSymbol()
    {
        var cache = new ArrayCache();
        var limited = cache.getLimit("BTC/USDT", 5);
        Assert(limited != null && Convert.ToInt64(limited) == 5, "getLimit on an unseen symbol must return the limit, got " + limited);
        Assert(cache.getLimit("ETH/USDT", null) == null, "getLimit on an unseen symbol with no limit must return null");

        // same path through the nested (Set-valued) subclasses
        var byId = new ArrayCacheBySymbolById();
        var byIdLimited = byId.getLimit("BTC/USDT", 7);
        Assert(byIdLimited != null && Convert.ToInt64(byIdLimited) == 7, "ArrayCacheBySymbolById.getLimit on an unseen symbol must return the limit, got " + byIdLimited);

        var bySide = new ArrayCacheBySymbolBySide();
        var bySideLimited = bySide.getLimit("BTC/USDT", 9);
        Assert(bySideLimited != null && Convert.ToInt64(bySideLimited) == 9, "ArrayCacheBySymbolBySide.getLimit on an unseen symbol must return the limit, got " + bySideLimited);

        // a symbol that HAS produced updates still reports its own count, and the
        // stored `false` clear-flag written back by append must not be mistaken
        // for a truthy "please re-zero the counters" marker
        var counting = new ArrayCache();
        counting.append(orderRow("BTC/USDT", "1"));
        counting.append(orderRow("BTC/USDT", "2"));
        Assert(Convert.ToInt64(counting.getLimit("BTC/USDT", 10)) == 2, "getLimit must report the per-symbol update count");
        counting.append(orderRow("BTC/USDT", "3"));
        Assert(Convert.ToInt64(counting.getLimit("BTC/USDT", 10)) == 1, "getLimit must reset the per-symbol counter after it is read");

        // the static twins dispatch on the runtime cache type and throw NRE on a non-cache
        object boxed = new ArrayCacheByTimestamp();
        BaseCache.appendTo(boxed, ohlcvRow(100, 1, 1, 1));
        Assert(Convert.ToInt64(BaseCache.getLimitOf(boxed, null, 10)) == 1, "getLimitOf must dispatch to ArrayCacheByTimestamp.getLimit");
        var threw = false;
        try { BaseCache.getLimitOf(new List<object>(), "BTC/USDT", 5); } catch (NullReferenceException) { threw = true; }
        Assert(threw, "getLimitOf on a non-cache must throw NullReferenceException");
    }

    // 5. clear() dropped the rows but kept the hashmap, so the next append of a
    // previously seen key took the "update" branch, mutated an object that was
    // no longer in the list and never re-added the row - the item vanished (or,
    // for ById, RemoveAt(-1) threw ArgumentOutOfRangeException).
    private void testArrayCacheClearResetsBookkeeping()
    {
        var byTimestamp = new ArrayCacheByTimestamp();
        byTimestamp.append(ohlcvRow(100, 1, 2, 3));
        byTimestamp.append(ohlcvRow(200, 4, 5, 6));
        byTimestamp.clear();
        Assert(byTimestamp.Count == 0, "clear() must drop the rows");
        Assert(byTimestamp.hashmap.Count == 0, "clear() must drop the hashmap, got " + byTimestamp.hashmap.Count);

        byTimestamp.append(ohlcvRow(100, 7, 8, 9));
        Assert(byTimestamp.Count == 1, "re-appending a pre-clear timestamp must re-add the row, got " + byTimestamp.Count);
        var reAdded = byTimestamp[0] as List<object>;
        Assert(Convert.ToInt32(reAdded[0]) == 100 && Convert.ToInt32(reAdded[1]) == 7, "the re-appended row must carry the new values");

        var byId = new ArrayCacheBySymbolById();
        byId.append(orderRow("BTC/USDT", "abcdef", "i", 1));
        byId.clear();
        Assert(byId.Count == 0, "clear() must drop the rows");
        Assert(byId.hashmap.Count == 0, "clear() must drop the nested hashmap, got " + byId.hashmap.Count);

        byId.append(orderRow("BTC/USDT", "abcdef", "i", 2));
        Assert(byId.Count == 1, "re-appending a pre-clear order must re-add the row, got " + byId.Count);
        Assert(Convert.ToInt32((cache_get(byId[0], "i"))) == 2, "the re-appended order must carry the new values");

        // the update counters reset too, so getLimit does not report stale updates
        var counting = new ArrayCache();
        counting.append(orderRow("BTC/USDT", "1"));
        counting.append(orderRow("BTC/USDT", "2"));
        counting.clear();
        counting.append(orderRow("BTC/USDT", "3"));
        Assert(Convert.ToInt64(counting.getLimit("BTC/USDT", 10)) == 1, "clear() must reset the per-symbol update counters");
        Assert(counting.Count == 1, "clear() then append must leave exactly one row");
    }

    // 3 + 7. The stored order must be mutated in place (so a consumer's
    // reference stays live), moved to the end of the array, and fields the
    // update does not mention must survive the merge.
    private void testArrayCacheBySymbolByIdMutatesStoredReference()
    {
        var cache = new ArrayCacheBySymbolById();
        var stored = orderRow("BTC/USDT", "abcdef", "a", 1, "b", 2);
        cache.append(stored);
        cache.append(orderRow("ETH/USDT", "qwerty", "a", 9, "b", 9));

        // partial update: only "b" is mentioned
        cache.append(orderRow("BTC/USDT", "abcdef", "b", 99));

        Assert(cache.Count == 2, "updating an existing order must not append a row, got " + cache.Count);
        Assert(object.ReferenceEquals(cache[1], stored), "the updated order must be the SAME object, moved to the end");
        Assert(Convert.ToInt32(stored["b"]) == 99, "held reference must see the updated field, got " + stored["b"]);
        Assert(stored.ContainsKey("a") && Convert.ToInt32(stored["a"]) == 1, "a partial update must not drop unmentioned keys");
        Assert(Convert.ToInt32(cache_get(cache[0], "a")) == 9, "the untouched order must stay at the front");

        var bucket = cache.hashmap["BTC/USDT"] as Dictionary<string, object>;
        Assert(bucket != null, "the symbol bucket must exist");
        Assert(object.ReferenceEquals(bucket["abcdef"], stored), "the hashmap must keep pointing at the live order object");

        // bounded eviction keeps the array and the nested hashmap consistent
        var bounded = new ArrayCacheBySymbolById(3);
        for (var i = 0; i < 6; i++)
        {
            bounded.append(orderRow("BTC/USDT", i.ToString(), "i", i));
        }
        Assert(bounded.Count == 3, "ArrayCacheBySymbolById(3) must evict, got " + bounded.Count);
        var boundedBucket = bounded.hashmap["BTC/USDT"] as Dictionary<string, object>;
        Assert(boundedBucket.Count == 3, "the nested hashmap must shrink with the rows, got " + boundedBucket.Count);
        for (var i = 0; i < 3; i++)
        {
            Assert(!boundedBucket.ContainsKey(i.ToString()), "evicted order id " + i + " must be removed from the nested hashmap");
        }
        for (var i = 3; i < 6; i++)
        {
            Assert(boundedBucket.ContainsKey(i.ToString()), "surviving order id " + i + " must remain in the nested hashmap");
        }
    }

    // Same contract for the by-side variant used by watchPositions.
    private void testArrayCacheBySymbolBySideMutatesStoredReference()
    {
        var cache = new ArrayCacheBySymbolBySide();
        var stored = new Dictionary<string, object>() { { "symbol", "BTC/USDT" }, { "side", "long" }, { "contracts", 1 }, { "leverage", 10 } };
        cache.append(stored);
        cache.append(new Dictionary<string, object>() { { "symbol", "ETH/USDT" }, { "side", "long" }, { "contracts", 2 } });

        // partial update: "leverage" is not mentioned and must survive
        cache.append(new Dictionary<string, object>() { { "symbol", "BTC/USDT" }, { "side", "long" }, { "contracts", 5 } });

        Assert(cache.Count == 2, "updating an existing position must not append a row, got " + cache.Count);
        Assert(object.ReferenceEquals(cache[1], stored), "the updated position must be the SAME object, moved to the end");
        Assert(Convert.ToInt32(stored["contracts"]) == 5, "held reference must see the updated contracts, got " + stored["contracts"]);
        Assert(stored.ContainsKey("leverage") && Convert.ToInt32(stored["leverage"]) == 10, "a partial update must not drop unmentioned keys");

        var bucket = cache.hashmap["BTC/USDT"] as Dictionary<string, object>;
        Assert(bucket != null && object.ReferenceEquals(bucket["long"], stored), "the hashmap must keep pointing at the live position object");
    }

    // ArrayCacheBySymbolById used to redeclare `hashmap`, shadowing the base
    // ArrayCache field. Generated exchange code (pro/kraken, pro/bitmex,
    // pro/woofipro, pro/coinbaseexchange, pro/upbit) reads the cache back as
    // `(stored as ArrayCache).hashmap`, which therefore always saw an empty
    // dictionary. Reading through the base type must see the real data.
    private void testArrayCacheBySymbolByIdSharedHashmap()
    {
        var cache = new ArrayCacheBySymbolById();
        cache.append(orderRow("BTC/USDT", "abcdef", "i", 1));

        var asBase = cache as ArrayCache;
        Assert(asBase.hashmap.Count == 1, "the base ArrayCache.hashmap must be the one that gets populated, got " + asBase.hashmap.Count);
        Assert(asBase.hashmap.ContainsKey("BTC/USDT"), "the base ArrayCache.hashmap must carry the symbol bucket");

        var bySide = new ArrayCacheBySymbolBySide();
        bySide.append(new Dictionary<string, object>() { { "symbol", "BTC/USDT" }, { "side", "long" }, { "contracts", 1 } });
        Assert((bySide as ArrayCache).hashmap.ContainsKey("BTC/USDT"), "ArrayCacheBySymbolBySide must populate the base ArrayCache.hashmap too");
    }

    private void testArrayCacheKeyedTailMiddleOldestAndEviction()
    {
        // Capacity 1: repeated tail updates preserve identity, never evict, and keep both getLimit scopes accurate.
        var single = new ArrayCacheBySymbolById(1);
        var only = orderRow("BTC/USDT", "1", "amount", 5, "filled", 0);
        single.append(only);
        single.append(orderRow("BTC/USDT", "1", "filled", 2));
        single.append(orderRow("BTC/USDT", "1", "filled", 5));
        Assert(single.Count == 1 && single.ToArray().Length == 1, "capacity-1 tail updates must keep Count and Published at 1");
        Assert(object.ReferenceEquals(single[0], only) && object.ReferenceEquals(single.ToArray()[0], only), "capacity-1 tail update must keep stored reference");
        Assert(Convert.ToInt32(only["amount"]) == 5 && Convert.ToInt32(only["filled"]) == 5, "partial tail update must preserve unmentioned fields");
        Assert(Convert.ToInt64(single.getLimit("BTC/USDT", 10)) == 1 && Convert.ToInt64(single.getLimit(null, 10)) == 1, "repeated tail updates must count once per scope");
        single.append(orderRow("BTC/USDT", "1", "filled", 6));
        Assert(Convert.ToInt64(single.getLimit("BTC/USDT", 10)) == 1 && Convert.ToInt64(single.getLimit(null, 10)) == 1, "tail update after poll must reset and recount");

        // Capacity 4 with shared order id across symbols: tail, middle, oldest updates + wrap-around eviction + clear.
        var shared = new ArrayCacheBySymbolById(4);
        var rBtc = orderRow("BTC/USDT", "same", "keep", 1, "v", 1);
        var rEth = orderRow("ETH/USDT", "same", "keep", 2, "v", 2);
        var rSol = orderRow("SOL/USDT", "same", "keep", 3, "v", 3);
        var rXrp = orderRow("XRP/USDT", "same", "keep", 4, "v", 4);
        shared.append(rBtc);
        shared.append(rEth);
        shared.append(rSol);
        shared.append(rXrp);
        shared.append(orderRow("XRP/USDT", "same", "v", 40));
        shared.append(orderRow("XRP/USDT", "same", "v", 41));
        Assert(shared.Count == 4 && object.ReferenceEquals(shared[3], rXrp), "tail updates at maxSize must not evict or reorder");
        Assert(Convert.ToInt32(rXrp["keep"]) == 4 && Convert.ToInt32(rXrp["v"]) == 41, "tail partial updates must merge fields");

        var beforeReorder = shared.ToArray();
        shared.append(orderRow("SOL/USDT", "same", "v", 30));
        Assert(object.ReferenceEquals(beforeReorder[2], rSol) && object.ReferenceEquals(beforeReorder[3], rXrp), "prior snapshot must stay immutable across reorder");
        Assert(shared.Count == 4 && object.ReferenceEquals(shared[2], rXrp) && object.ReferenceEquals(shared[3], rSol), "middle update must move row to tail without eviction");
        Assert(object.ReferenceEquals(shared.ToArray()[3], rSol), "Published must reflect middle-to-tail move");

        shared.append(orderRow("BTC/USDT", "same", "v", 10));
        Assert(shared.Count == 4 && object.ReferenceEquals(shared[0], rEth) && object.ReferenceEquals(shared[3], rBtc), "oldest update must move row to tail without eviction");
        Assert(Convert.ToInt64(shared.getLimit("ETH/USDT", 10)) == 1 && Convert.ToInt64(shared.getLimit(null, 10)) == 4, "reorders must preserve per-symbol and global counts");

        shared.append(orderRow("DOGE/USDT", "same", "v", 5));
        Assert(shared.Count == 4 && !shared.hashmap.ContainsKey("ETH/USDT") && shared.hashmap.Count == 4, "eviction must drop emptied outer bucket");
        Assert(Convert.ToInt64(shared.getLimit("ETH/USDT", 10)) == 0, "evicted symbol count must drop to 0");
        shared.append(orderRow("ETH/USDT", "same", "v", 99));
        var reinserted = shared[3] as Dictionary<string, object>;
        Assert(reinserted != null && !reinserted.ContainsKey("keep") && Convert.ToInt32(reinserted["v"]) == 99, "re-inserting an evicted key must create a fresh row");

        shared.clear();
        Assert(shared.Count == 0 && shared.ToArray().Length == 0 && shared.hashmap.Count == 0, "clear must reset rows, Published, and hashmap");
        Assert(Convert.ToInt64(shared.getLimit(null, 10)) == 0 && Convert.ToInt64(shared.getLimit("BTC/USDT", 10)) == 10, "clear must reset getLimit scopes");
        shared.append(orderRow("BTC/USDT", "same", "v", 100));
        Assert(shared.Count == 1 && shared.ToArray().Length == 1 && Convert.ToInt64(shared.getLimit("BTC/USDT", 10)) == 1, "re-insert after clear must publish rows and counts");

        // ArrayCacheByOutcomeById: tail, middle, oldest updates and eviction.
        var byOutcome = new ArrayCacheByOutcomeById(3);
        var oYes = new Dictionary<string, object> { { "symbol", "MKT" }, { "outcome", "yes" }, { "id", "o1" }, { "keep", 1 } };
        var oNo = new Dictionary<string, object> { { "symbol", "MKT" }, { "outcome", "no" }, { "id", "o1" }, { "keep", 2 } };
        var oMaybe = new Dictionary<string, object> { { "symbol", "MKT" }, { "outcome", "maybe" }, { "id", "o1" }, { "keep", 3 } };
        byOutcome.append(oYes);
        byOutcome.append(oNo);
        byOutcome.append(oMaybe);
        byOutcome.append(new Dictionary<string, object> { { "symbol", "MKT" }, { "outcome", "maybe" }, { "id", "o1" }, { "v", 30 } });
        byOutcome.append(new Dictionary<string, object> { { "symbol", "MKT" }, { "outcome", "no" }, { "id", "o1" }, { "v", 20 } });
        byOutcome.append(new Dictionary<string, object> { { "symbol", "MKT" }, { "outcome", "yes" }, { "id", "o1" }, { "v", 10 } });
        Assert(byOutcome.Count == 3 && object.ReferenceEquals(byOutcome[0], oMaybe) && object.ReferenceEquals(byOutcome[1], oNo) && object.ReferenceEquals(byOutcome[2], oYes), "outcome cache must move updated rows to tail");
        Assert(Convert.ToInt32(oYes["keep"]) == 1 && Convert.ToInt32(oYes["v"]) == 10, "outcome partial update must preserve unmentioned fields");
        byOutcome.append(new Dictionary<string, object> { { "symbol", "MKT" }, { "outcome", "other" }, { "id", "o1" }, { "v", 40 } });
        Assert(byOutcome.Count == 3 && !byOutcome.hashmap.ContainsKey("maybe") && byOutcome.hashmap.Count == 3, "outcome eviction must drop emptied outer bucket");

        // ArrayCacheBySymbolBySide: tail, middle, oldest updates and snapshot immutability.
        var bySidePos = new ArrayCacheBySymbolBySide();
        var p1 = new Dictionary<string, object> { { "symbol", "BTC/USDT" }, { "side", "long" }, { "contracts", 1 }, { "lev", 5 } };
        var p2 = new Dictionary<string, object> { { "symbol", "BTC/USDT" }, { "side", "short" }, { "contracts", 2 } };
        var p3 = new Dictionary<string, object> { { "symbol", "ETH/USDT" }, { "side", "long" }, { "contracts", 3 } };
        var p4 = new Dictionary<string, object> { { "symbol", "ETH/USDT" }, { "side", "short" }, { "contracts", 4 } };
        bySidePos.append(p1);
        bySidePos.append(p2);
        bySidePos.append(p3);
        bySidePos.append(p4);
        bySidePos.append(new Dictionary<string, object> { { "symbol", "ETH/USDT" }, { "side", "short" }, { "contracts", 40 } });
        bySidePos.append(new Dictionary<string, object> { { "symbol", "ETH/USDT" }, { "side", "short" }, { "contracts", 41 } });
        Assert(bySidePos.Count == 4 && object.ReferenceEquals(bySidePos[3], p4) && Convert.ToInt32(p4["contracts"]) == 41, "bySide tail update must mutate in place");
        var sideSnap = bySidePos.ToArray();
        bySidePos.append(new Dictionary<string, object> { { "symbol", "BTC/USDT" }, { "side", "long" }, { "contracts", 10 } });
        Assert(object.ReferenceEquals(sideSnap[0], p1) && object.ReferenceEquals(bySidePos[0], p2) && object.ReferenceEquals(bySidePos[3], p1), "bySide oldest update must move row and keep prior snapshot intact");
        Assert(Convert.ToInt32(p1["lev"]) == 5 && Convert.ToInt32(p1["contracts"]) == 10, "bySide partial update must keep unmentioned fields");
        Assert(Convert.ToInt64(bySidePos.getLimit("BTC/USDT", 10)) == 2 && Convert.ToInt64(bySidePos.getLimit(null, 10)) == 4, "bySide getLimit scopes must stay accurate");
    }

    private void testArrayCacheKeyedNonMergeableAndStaleHashmap()
    {
        // Non-mergeable rows (ReadOnlyDictionary): tail replacement must publish a fresh snapshot.
        var roCache = new ArrayCacheBySymbolById(3);
        var ro1 = new System.Collections.ObjectModel.ReadOnlyDictionary<string, object>(orderRow("BTC/USDT", "1", "v", 1));
        var ro2 = new System.Collections.ObjectModel.ReadOnlyDictionary<string, object>(orderRow("BTC/USDT", "2", "v", 2));
        var ro3 = new System.Collections.ObjectModel.ReadOnlyDictionary<string, object>(orderRow("BTC/USDT", "3", "v", 3));
        roCache.append(ro1);
        roCache.append(ro2);
        roCache.append(ro3);
        var snapBeforeTail = roCache.ToArray();
        var repTail = orderRow("BTC/USDT", "3", "v", 30);
        roCache.append(repTail);
        Assert(roCache.Count == 3 && object.ReferenceEquals(roCache[2], repTail), "non-mergeable tail update must replace slot");
        Assert(object.ReferenceEquals(roCache.ToArray()[2], repTail) && object.ReferenceEquals(snapBeforeTail[2], ro3), "non-mergeable tail replacement must publish a fresh snapshot");
        var repOldest = orderRow("BTC/USDT", "1", "v", 10);
        roCache.append(repOldest);
        Assert(roCache.Count == 3 && object.ReferenceEquals(roCache[0], ro2) && object.ReferenceEquals(roCache[2], repOldest), "non-mergeable oldest update must replace and move to tail");

        // Non-mergeable tail replacement in ArrayCacheBySymbolBySide.
        var roSide = new ArrayCacheBySymbolBySide();
        var roPos = new System.Collections.ObjectModel.ReadOnlyDictionary<string, object>(new Dictionary<string, object> { { "symbol", "BTC/USDT" }, { "side", "long" }, { "contracts", 1 } });
        roSide.append(roPos);
        var snapSide = roSide.ToArray();
        var repPos = new Dictionary<string, object> { { "symbol", "BTC/USDT" }, { "side", "long" }, { "contracts", 2 } };
        roSide.append(repPos);
        Assert(roSide.Count == 1 && object.ReferenceEquals(roSide.ToArray()[0], repPos) && object.ReferenceEquals(snapSide[0], roPos), "bySide non-mergeable tail replacement must publish a fresh snapshot");

        // Stale hashmap entry (backing row removed directly): bounded cache must still enforce maxSize.
        var stale = new ArrayCacheBySymbolById(2);
        stale.append(orderRow("BTC/USDT", "1", "v", 1));
        stale.append(orderRow("BTC/USDT", "2", "v", 2));
        stale.RemoveAt(0);
        stale.append(orderRow("ETH/USDT", "3", "v", 3));
        stale.append(orderRow("BTC/USDT", "1", "v", 11));
        Assert(stale.Count == 2 && stale.ToArray().Length == 2, "stale hashmap insert at maxSize must evict oldest and stay bounded");
        Assert(Convert.ToInt32(cache_get(stale[1], "v")) == 11, "stale hashmap re-append must land at tail");

        // Externally replaced hashmap object: key-scan fallback must still locate and move the row without duplicating.
        var ethBucket = stale.hashmap["ETH/USDT"] as Dictionary<string, object>;
        ethBucket["3"] = orderRow("ETH/USDT", "3", "ext", 7);
        stale.append(orderRow("ETH/USDT", "3", "v", 33));
        Assert(stale.Count == 2 && stale.ToArray().Length == 2, "key-scan fallback must not duplicate row");
        Assert(Convert.ToInt32(cache_get(stale[1], "ext")) == 7 && Convert.ToInt32(cache_get(stale[1], "v")) == 33, "key-scan fallback must move updated row to tail");
    }

    private static object cache_get(object row, string key)
    {
        return (row as Dictionary<string, object>)[key];
    }
}
