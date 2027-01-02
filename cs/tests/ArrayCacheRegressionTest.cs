using System.Collections.ObjectModel;
using System.Globalization;
using ccxt.pro;

namespace Tests;

// Hand-written regression tests for C#-only ArrayCache behaviour not covered by transpiled test.cache.cs.
public partial class BaseTest
{
    private static List<object> ohlcvRow(int ts, int o, int h, int l) => Row(ts, o, h, l);
    private static object cache_get(object row, string key) => ((Dictionary<string, object>)row)[key];

    private static Dictionary<string, object> orderRow(string symbol, string id, params object[] extra)
    {
        var row = Dict("symbol", symbol, "id", id);
        for (var i = 0; i + 1 < extra.Length; i += 2) row[extra[i].ToString()] = extra[i + 1];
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
    }

    private void testArrayCacheKeyScanPreservesConversions()
    {
        foreach (var variant in new[] { "id", "outcome", "side" })
        {
            ArrayCache cache = variant == "side" ? new ArrayCacheBySymbolBySide() : variant == "outcome" ? new ArrayCacheByOutcomeById(3) : new ArrayCacheBySymbolById(3);
            var keyField = variant == "outcome" ? "outcome" : "symbol";
            var subKey = variant == "side" ? "side" : "id";
            var numeric = Dict(keyField, "A", subKey, 1, "retained", true);
            var other = Dict(keyField, "B", subKey, "1");
            var tail = Dict(keyField, "A", subKey, "2");
            cache.append(numeric); cache.append(other); cache.append(tail);
            cache.append(Dict(keyField, "B", subKey, 1, "updated", 1));
            Assert(ReferenceEquals(cache[0], numeric) && ReferenceEquals(cache[1], tail), "scan must match both fields and preserve order");
            Assert(ReferenceEquals(cache[2], other), "numeric update must keep the stored reference");
            cache.append(Dict(keyField, "A", subKey, "1", "updated", 2));
            cache.append(Dict(keyField, "A", subKey, "1", "updated", 3));
            Assert(cache.Count == 3 && ReferenceEquals(cache[2], numeric), "repeated tail update must not evict or duplicate");
            Assert((bool)numeric["retained"] && (int)numeric["updated"] == 3, "partial updates must keep fields and references");
            Assert(Convert.ToInt32(cache.getLimit(null, null)) == 3 && Convert.ToInt32(cache.getLimit("A", null)) == 2, "scan optimization must preserve update scopes");
        }
    }

    private sealed class CacheKeyProbe : ArrayCache { public static string ReadKey(object row, string field) => cacheStringKey(row, field); }
    private sealed class DerivedCacheRow : Dictionary<string, object> { }

    private void testArrayCacheStringKeyFallbacks()
    {
        var previousCulture = CultureInfo.CurrentCulture;
        try
        {
            CultureInfo.CurrentCulture = new CultureInfo("fr-FR");
            foreach (var value in new object[] { "1", "", null, 1, 1L, 1.5, 1.5m, 1.5f, true, new object() })
            {
                var row = Dict("id", value);
                foreach (var shape in new object[] { row, new ReadOnlyDictionary<string, object>(row), new DerivedCacheRow { { "id", value } } })
                {
                    Assert(CacheKeyProbe.ReadKey(shape, "id") == ccxt.Exchange.SafeString(shape, "id"), "cache key conversion must match SafeString for " + shape.GetType() + "/" + value);
                    Assert(CacheKeyProbe.ReadKey(shape, "missing") == null, "missing fields must retain the null fallback");
                }
            }
            Assert(CacheKeyProbe.ReadKey(null, "id") == null, "null rows must retain the null fallback");
        }
        finally { CultureInfo.CurrentCulture = previousCulture; }
    }

    private void testArrayCacheByTimestampEviction()
    {
        var cache = new ArrayCacheByTimestamp(3);
        for (var i = 0; i < 10; i++) cache.append(ohlcvRow(i * 100, i, i, i));
        Assert(cache.Count == 3 && cache.hashmap.Count == 3, $"ArrayCacheByTimestamp(3) must evict rows and hashmap, got {cache.Count}/{cache.hashmap.Count}");
        for (var i = 0; i < 3; i++)
        {
            var expectedTs = (7 + i) * 100;
            var row = cache[i] as List<object>;
            Assert(row != null && Convert.ToInt32(row[0]) == expectedTs, $"expected timestamp {expectedTs} at index {i}, got {row?[0]}");
            Assert(cache.hashmap.ContainsKey(expectedTs.ToString()), "hashmap must still key surviving row " + expectedTs);
        }
        for (var i = 0; i < 7; i++)
            Assert(!cache.hashmap.ContainsKey((i * 100).ToString()), "evicted timestamp " + (i * 100) + " must be removed from hashmap");
        cache.append(ohlcvRow(900, 42, 42, 42));
        Assert(cache.Count == 3 && cache.hashmap.Count == 3, "updating an existing timestamp must not grow a bounded cache");
    }

    private void testArrayCacheByTimestampInPlaceMerge()
    {
        var cache = new ArrayCacheByTimestamp();
        var first = ohlcvRow(100, 1, 2, 3);
        cache.append(first); cache.append(ohlcvRow(200, 5, 6, 7)); cache.append(ohlcvRow(100, 11, 22, 33));
        Assert(cache.Count == 2 && ReferenceEquals(cache[0], first), "cached candle must be reused in place without appending");
        Assert(Convert.ToInt32(first[0]) == 100 && Convert.ToInt32(first[1]) == 11 && Convert.ToInt32(first[2]) == 22 && Convert.ToInt32(first[3]) == 33, "held reference must see merged values");
        Assert(Convert.ToInt32(((List<object>)cache[1])[0]) == 200, "in-place update must not reorder the cache");
        Assert(ReferenceEquals(cache.hashmap["100"], first), "hashmap must keep pointing at the live object");
    }

    private void testArrayCacheByTimestampShorterUpdateDropsTail()
    {
        var cache = new ArrayCacheByTimestamp();
        cache.append(Row(100.0, 1.0, 2.0, 3.0, 4.0, 5.0));
        cache.append(Row(200.0, 1.0, 2.0, 3.0, 4.0, 5.0));
        cache.append(Row(100.0, 9.0, 9.0));
        var first = cache[0] as List<object>;
        Assert(first != null && first.Count == 3, "shorter update must drop stale OHLCV tail, got " + first?.Count);
        Assert(first[0] is double && Convert.ToDouble(first[0]) == 100.0 && Convert.ToDouble(first[1]) == 9.0, "merged candle must keep Double timestamp and incoming open");
        Array.Sort(new object[] { first[0], ((List<object>)cache[1])[0] });
    }

    private void testArrayCacheUnboundedWhenMaxSizeFalsy()
    {
        var zeroBounded = new ArrayCache(0);
        var unbounded = new ArrayCache();
        var zeroByTimestamp = new ArrayCacheByTimestamp(0);
        var zeroById = new ArrayCacheBySymbolById(0);
        for (var i = 0; i < 5; i++)
        {
            zeroBounded.append(orderRow("BTC/USDT", i.ToString(), "i", i));
            unbounded.append(orderRow("BTC/USDT", i.ToString(), "i", i));
            zeroByTimestamp.append(ohlcvRow(i * 100, i, i, i));
            zeroById.append(orderRow("BTC/USDT", i.ToString(), "i", i));
        }
        foreach (var (c, name) in new (BaseCache, string)[] { (zeroBounded, "ArrayCache(0)"), (unbounded, "ArrayCache()"), (zeroByTimestamp, "ArrayCacheByTimestamp(0)"), (zeroById, "ArrayCacheBySymbolById(0)") })
            Assert(c.Count == 5, $"{name} is unbounded, expected 5 rows, got {c.Count}");
        Assert(zeroByTimestamp.hashmap.Count == 5, "ArrayCacheByTimestamp(0) must not evict hashmap keys, got " + zeroByTimestamp.hashmap.Count);
    }

    private void testArrayCacheGetLimitMissingSymbol()
    {
        var cache = new ArrayCache();
        Assert(cache.getLimit("ETH/USDT", null) == null, "getLimit on unseen symbol with no limit must return null");
        foreach (var (c, limit, name) in new (ArrayCache, int, string)[] { (cache, 5, "ArrayCache"), (new ArrayCacheBySymbolById(), 7, "ArrayCacheBySymbolById"), (new ArrayCacheBySymbolBySide(), 9, "ArrayCacheBySymbolBySide") })
        {
            var res = c.getLimit("BTC/USDT", limit);
            Assert(res != null && Convert.ToInt64(res) == limit, $"{name}.getLimit on unseen symbol must return {limit}, got {res}");
        }
        var counting = new ArrayCache();
        counting.append(orderRow("BTC/USDT", "1")); counting.append(orderRow("BTC/USDT", "2"));
        Assert(Convert.ToInt64(counting.getLimit("BTC/USDT", 10)) == 2, "getLimit must report per-symbol update count");
        counting.append(orderRow("BTC/USDT", "3"));
        Assert(Convert.ToInt64(counting.getLimit("BTC/USDT", 10)) == 1, "getLimit must reset per-symbol counter after read");

        object boxed = new ArrayCacheByTimestamp();
        BaseCache.appendTo(boxed, ohlcvRow(100, 1, 1, 1));
        Assert(Convert.ToInt64(BaseCache.getLimitOf(boxed, null, 10)) == 1, "getLimitOf must dispatch to ArrayCacheByTimestamp.getLimit");
        var threw = false;
        try { BaseCache.getLimitOf(new List<object>(), "BTC/USDT", 5); } catch (NullReferenceException) { threw = true; }
        Assert(threw, "getLimitOf on a non-cache must throw NullReferenceException");
    }

    private void testArrayCacheClearResetsBookkeeping()
    {
        var byTs = new ArrayCacheByTimestamp();
        byTs.append(ohlcvRow(100, 1, 2, 3)); byTs.append(ohlcvRow(200, 4, 5, 6)); byTs.clear();
        Assert(byTs.Count == 0 && byTs.hashmap.Count == 0, "clear() must drop rows and hashmap");
        byTs.append(ohlcvRow(100, 7, 8, 9));
        var reAdded = byTs[0] as List<object>;
        Assert(byTs.Count == 1 && Convert.ToInt32(reAdded[0]) == 100 && Convert.ToInt32(reAdded[1]) == 7, "re-appending pre-clear timestamp must re-add with new values");

        var byId = new ArrayCacheBySymbolById();
        byId.append(orderRow("BTC/USDT", "abcdef", "i", 1)); byId.clear();
        Assert(byId.Count == 0 && byId.hashmap.Count == 0, "clear() must drop rows and nested hashmap");
        byId.append(orderRow("BTC/USDT", "abcdef", "i", 2));
        Assert(byId.Count == 1 && Convert.ToInt32(cache_get(byId[0], "i")) == 2, "re-appending pre-clear order must re-add with new values");

        var counting = new ArrayCache();
        counting.append(orderRow("BTC/USDT", "1")); counting.append(orderRow("BTC/USDT", "2")); counting.clear();
        counting.append(orderRow("BTC/USDT", "3"));
        Assert(Convert.ToInt64(counting.getLimit("BTC/USDT", 10)) == 1 && counting.Count == 1, "clear() must reset per-symbol update counters");
    }

    private void testArrayCacheBySymbolByIdMutatesStoredReference()
    {
        var cache = new ArrayCacheBySymbolById();
        var stored = orderRow("BTC/USDT", "abcdef", "a", 1, "b", 2);
        cache.append(stored); cache.append(orderRow("ETH/USDT", "qwerty", "a", 9, "b", 9));
        cache.append(orderRow("BTC/USDT", "abcdef", "b", 99));
        Assert(cache.Count == 2 && ReferenceEquals(cache[1], stored), "updated order must be same object moved to end");
        Assert(Convert.ToInt32(stored["b"]) == 99 && stored.ContainsKey("a") && Convert.ToInt32(stored["a"]) == 1, "partial update must merge without dropping unmentioned keys");
        Assert(Convert.ToInt32(cache_get(cache[0], "a")) == 9, "untouched order must stay at the front");
        var bucket = cache.hashmap["BTC/USDT"] as Dictionary<string, object>;
        Assert(bucket != null && ReferenceEquals(bucket["abcdef"], stored), "hashmap must keep pointing at live order");

        var bounded = new ArrayCacheBySymbolById(3);
        for (var i = 0; i < 6; i++) bounded.append(orderRow("BTC/USDT", i.ToString(), "i", i));
        var boundedBucket = bounded.hashmap["BTC/USDT"] as Dictionary<string, object>;
        Assert(bounded.Count == 3 && boundedBucket.Count == 3, "ArrayCacheBySymbolById(3) must evict rows and nested hashmap");
        for (var i = 0; i < 6; i++)
            Assert(boundedBucket.ContainsKey(i.ToString()) == (i >= 3), $"order id {i} hashmap presence mismatch after eviction");
    }

    private void testArrayCacheBySymbolBySideMutatesStoredReference()
    {
        var cache = new ArrayCacheBySymbolBySide();
        var stored = Dict("symbol", "BTC/USDT", "side", "long", "contracts", 1, "leverage", 10);
        cache.append(stored); cache.append(Dict("symbol", "ETH/USDT", "side", "long", "contracts", 2));
        cache.append(Dict("symbol", "BTC/USDT", "side", "long", "contracts", 5));
        Assert(cache.Count == 2 && ReferenceEquals(cache[1], stored), "updated position must be same object moved to end");
        Assert(Convert.ToInt32(stored["contracts"]) == 5 && stored.ContainsKey("leverage") && Convert.ToInt32(stored["leverage"]) == 10, "partial update must merge without dropping leverage");
        var bucket = cache.hashmap["BTC/USDT"] as Dictionary<string, object>;
        Assert(bucket != null && ReferenceEquals(bucket["long"], stored), "hashmap must keep pointing at live position");
    }

    private void testArrayCacheBySymbolByIdSharedHashmap()
    {
        var byId = new ArrayCacheBySymbolById();
        byId.append(orderRow("BTC/USDT", "abcdef", "i", 1));
        var asBase = byId as ArrayCache;
        Assert(asBase.hashmap.Count == 1 && asBase.hashmap.ContainsKey("BTC/USDT"), "base ArrayCache.hashmap must carry symbol bucket");
        var bySide = new ArrayCacheBySymbolBySide();
        bySide.append(Dict("symbol", "BTC/USDT", "side", "long", "contracts", 1));
        Assert((bySide as ArrayCache).hashmap.ContainsKey("BTC/USDT"), "ArrayCacheBySymbolBySide must populate base ArrayCache.hashmap too");
    }
}
