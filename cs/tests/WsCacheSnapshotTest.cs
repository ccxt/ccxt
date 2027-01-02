using System.Collections.Generic;
using System.Threading.Tasks;
using ccxt.pro;

namespace Tests;

// A ws cache is a SlimConcurrentList<object> written by the receive loop. Its ToArray()
// snapshot, filterByArray, and the generic filterBy*SinceLimit family must read the published
// snapshot, never the live list, or an off-loop reader races the writer.
public partial class BaseTest
{
    public void testWsCacheSnapshotReads()
    {
        var exchange = new ccxt.Exchange();
        var cache = new ArrayCache(3);
        for (var i = 0; i < 3; i++)
        {
            cache.append(orderRow("BTC/USDT", i.ToString(), "timestamp", 1000 + i));
        }
        var snapshot = cache.ToArray();
        Assert(!ReferenceEquals(snapshot, cache), "ToArray on a ws cache must return its snapshot, not the live list");
        var viaFilterByArray = (IList<object>)exchange.filterByArray(cache, "symbol", null, false);
        Assert(!ReferenceEquals(viaFilterByArray, cache), "filterByArray on a ws cache must read its snapshot, not the live list");
        var viaFilter = exchange.filterBySinceLimit<object>(cache, 1000, null, "timestamp", false);
        Assert(viaFilter.Count == 3, "filterBySinceLimit on a ws cache: expected 3 rows, got " + viaFilter.Count);
        cache.append(orderRow("BTC/USDT", "3", "timestamp", 1003));
        Assert(snapshot.Length == 3, "a cache snapshot must not change when the cache appends, got " + snapshot.Length);
        Assert(viaFilterByArray.Count == 3, "a filterByArray snapshot must not change when the cache appends, got " + viaFilterByArray.Count);

        // concurrent writer: every read goes through the published array, so no read throws
        var live = new ArrayCache(50);
        var stop = false;
        var writer = Task.Run(() =>
        {
            for (var i = 0; i < 200000 && !stop; i++)
            {
                live.append(orderRow("BTC/USDT", i.ToString(), "timestamp", 1000 + i));
            }
        });
        try
        {
            for (var round = 0; round < 20000 && !writer.IsCompleted; round++)
            {
                exchange.filterBySinceLimit<object>(live, 1000, null, "timestamp", false);
                exchange.filterBySymbolSinceLimit<object>(live, "BTC/USDT", 1000, null, false);
                var filtered = (IList<object>)exchange.filterByArray(live, "symbol", null, false);
                var rows = live.ToArray();
                for (var j = 0; j < rows.Length; j++)
                {
                    Assert(rows[j] != null, "a snapshot row must stay readable while the cache appends");
                }
                Assert(filtered != null, "filterByArray on a live cache must return a readable snapshot");
            }
        }
        finally
        {
            stop = true;
            writer.Wait();
        }
        testWsKeyedCacheSnapshotReads(exchange);
    }

    private void testWsKeyedCacheSnapshotReads(ccxt.Exchange exchange)
    {
        var cache = new ArrayCacheBySymbolById(4);
        for (var i = 0; i < 4; i++)
        {
            cache.append(orderRow("BTC/USDT", i.ToString(), "timestamp", 1000 + i, "v", i));
        }
        var snapBeforeReorder = cache.ToArray();
        cache.append(orderRow("BTC/USDT", "0", "v", 100));
        Assert(snapBeforeReorder.Length == 4 && (snapBeforeReorder[0] as Dictionary<string, object>)["id"].ToString() == "0", "keyed snapshot must stay immutable when oldest order moves to tail");
        Assert((cache.ToArray()[3] as Dictionary<string, object>)["id"].ToString() == "0", "published snapshot must reflect moved order at tail");

        var live = new ArrayCacheBySymbolById(50);
        var stop = false;
        var writer = Task.Run(() =>
        {
            for (var i = 0; i < 100000 && !stop; i++)
            {
                // Mix fresh inserts/evictions, tail updates, recent updates, and oldest updates.
                string id = (i % 4 == 0) ? i.ToString() : (i % 4 == 1) ? Math.Max(0, i - 1).ToString() : (i % 4 == 2) ? Math.Max(0, i - 10).ToString() : Math.Max(0, i - 45).ToString();
                live.append(orderRow((i % 2 == 0) ? "BTC/USDT" : "ETH/USDT", id, "timestamp", 1000 + i));
            }
        });
        try
        {
            for (var round = 0; round < 20000 && !writer.IsCompleted; round++)
            {
                exchange.filterBySinceLimit<object>(live, 1000, null, "timestamp", false);
                exchange.filterBySymbolSinceLimit<object>(live, "BTC/USDT", 1000, null, false);
                var filtered = (IList<object>)exchange.filterByArray(live, "symbol", null, false);
                var rows = live.ToArray();
                for (var j = 0; j < rows.Length; j++)
                {
                    Assert(rows[j] != null, "keyed snapshot row must stay readable while the cache updates");
                }
                Assert(filtered != null && rows.Length <= 50, "keyed snapshot must stay bounded and readable");
                if ((round & 63) == 0)
                {
                    _ = live.getLimit("BTC/USDT", 50);
                    _ = live.getLimit(null, 50);
                }
            }
        }
        finally
        {
            stop = true;
            writer.Wait();
        }
    }
}
