using ccxt.pro;

namespace Tests;

public partial class BaseTest
{
    public void testWsCacheSnapshotReads()
    {
        var exchange = new ccxt.Exchange();
        var cache = new ArrayCache(3);
        for (var i = 0; i < 3; i++) cache.append(orderRow("BTC/USDT", i.ToString(), "timestamp", 1000 + i));
        var snapshot = cache.ToArray();
        Assert(!ReferenceEquals(snapshot, cache), "ToArray on a ws cache must return its snapshot, not the live list");
        var viaFilterByArray = (IList<object>)exchange.filterByArray(cache, "symbol", null, false);
        Assert(!ReferenceEquals(viaFilterByArray, cache), "filterByArray on a ws cache must read its snapshot, not the live list");
        var viaFilter = exchange.filterBySinceLimit<object>(cache, 1000, null, "timestamp", false);
        Assert(viaFilter.Count == 3, "filterBySinceLimit on a ws cache: expected 3 rows, got " + viaFilter.Count);
        cache.append(orderRow("BTC/USDT", "3", "timestamp", 1003));
        Assert(snapshot.Length == 3, "a cache snapshot must not change when the cache appends, got " + snapshot.Length);
        Assert(viaFilterByArray.Count == 3, "a filterByArray snapshot must not change when the cache appends, got " + viaFilterByArray.Count);

        var live = new ArrayCache(50);
        var stop = false;
        var writer = Task.Run(() =>
        {
            for (var i = 0; i < 200000 && !stop; i++) live.append(orderRow("BTC/USDT", i.ToString(), "timestamp", 1000 + i));
        });
        try
        {
            for (var round = 0; round < 20000 && !writer.IsCompleted; round++)
            {
                exchange.filterBySinceLimit<object>(live, 1000, null, "timestamp", false);
                exchange.filterBySymbolSinceLimit<object>(live, "BTC/USDT", 1000, null, false);
                Assert(exchange.filterByArray(live, "symbol", null, false) is IList<object>, "filterByArray on a live cache must return a readable snapshot");
                foreach (var row in live.ToArray()) Assert(row != null, "a snapshot row must stay readable while the cache appends");
            }
        }
        finally { stop = true; writer.Wait(); }
    }
}
