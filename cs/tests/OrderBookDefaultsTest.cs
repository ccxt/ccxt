namespace Tests;

// native cs test: the ts orderbook constructors default snapshot to {} — the
// cs transpile lost that default on IndexedOrderBook (snapshot = null piped
// raw into Exchange.Extend -> NullReferenceException), which stayed latent
// behind the bitmex ArgumentOutOfRange family until #29749 killed it and the
// bitmex orderBookL2 arm's bare this.indexedOrderBook() call started blowing
// on every snapshot. CountedOrderBook was already guarded; this locks the
// js parity in for all three ctors.

public partial class BaseTest
{
    public void testWsOrderBookNullSnapshotDefaults()
    {
        var plain = new ccxt.pro.OrderBook();
        Assert(plain["asks"] != null && plain["bids"] != null, "bare OrderBook() must build empty sides like the ts snapshot = {} default");
        plain.limit();

        var indexed = new ccxt.pro.IndexedOrderBook();
        Assert(indexed.asks != null && indexed.bids != null, "bare IndexedOrderBook() must build empty sides like the ts snapshot = {} default");
        indexed.limit();

        var counted = new ccxt.pro.CountedOrderBook();
        Assert(counted.asks != null && counted.bids != null, "bare CountedOrderBook() must build empty sides like the ts snapshot = {} default");
        counted.limit();

        assertStandaloneSideClear(
            new ccxt.pro.Asks(new List<object>() { new List<object>() { 101.0m, 1.0m }, new List<object>() { 102.0m, 2.0m } }),
            new List<object>() { 105.0m, 3.0m }, new List<object>() { 103.0m, 4.0m }, 103.0m, "Asks");
        assertStandaloneSideClear(
            new ccxt.pro.Bids(new List<object>() { new List<object>() { 100.0m, 1.0m }, new List<object>() { 99.0m, 2.0m } }),
            new List<object>() { 95.0m, 3.0m }, new List<object>() { 98.0m, 4.0m }, 98.0m, "Bids");
        assertStandaloneSideClear(
            new ccxt.pro.CountedAsks(new List<object>() { new List<object>() { 101.0m, 1.0m, 1 }, new List<object>() { 102.0m, 2.0m, 2 } }),
            new List<object>() { 105.0m, 3.0m, 2 }, new List<object>() { 103.0m, 4.0m, 1 }, 103.0m, "CountedAsks");
        assertStandaloneSideClear(
            new ccxt.pro.CountedBids(new List<object>() { new List<object>() { 100.0m, 1.0m, 1 }, new List<object>() { 99.0m, 2.0m, 2 } }),
            new List<object>() { 95.0m, 3.0m, 2 }, new List<object>() { 98.0m, 4.0m, 1 }, 98.0m, "CountedBids");
        var indexedAsks = new ccxt.pro.IndexedAsks(new List<object>() { new List<object>() { 101.0m, 1.0m, "a1" }, new List<object>() { 102.0m, 2.0m, "a2" } });
        assertStandaloneSideClear(
            indexedAsks,
            new List<object>() { 105.0m, 3.0m, "a1" }, new List<object>() { 103.0m, 4.0m, "a3" }, 103.0m, "IndexedAsks");
        indexedAsks.Clear();
        indexedAsks.storeArray(new List<object>() { 105.0m, 0.0m, "a1" });
        Assert(indexedAsks.Count == 0 && indexedAsks._index.Count == 0 && indexedAsks.hashmap.Count == 0 && indexedAsks.Published.Length == 0,
            "IndexedAsks: delete of cleared id must stay empty");
        assertStandaloneSideClear(
            new ccxt.pro.IndexedBids(new List<object>() { new List<object>() { 100.0m, 1.0m, "b1" }, new List<object>() { 99.0m, 2.0m, "b2" } }),
            new List<object>() { 95.0m, 3.0m, "b1" }, new List<object>() { 98.0m, 4.0m, "b3" }, 98.0m, "IndexedBids");
    }

    private void assertStandaloneSideClear(ccxt.pro.OrderBookSide side, List<object> deltaA, List<object> deltaB, decimal expectedFirstPrice, string label)
    {
        ((ccxt.pro.IOrderBookSide)side).clear();
        Assert(side.Count == 0 && side._index.Count == 0 && side.Published.Length == 0, label + ": clear() must empty rows, _index, and Published");
        if (side is ccxt.pro.IndexedOrderBookSide indexed1)
        {
            Assert(indexed1.hashmap.Count == 0, label + ": clear() must empty hashmap");
        }
        side.storeArray(new List<object>(deltaA));
        side.storeArray(new List<object>(deltaB));
        Assert(side.Count == 2 && side._index.Count == 2 && side.Published.Length == 2, label + ": storeArray reuse after clear()");
        Assert(Convert.ToDecimal(((IList<object>)side[0])[0]) == expectedFirstPrice, label + ": sort order after clear()");
        if (side is ccxt.pro.IndexedOrderBookSide indexed2)
        {
            Assert(indexed2.hashmap.Count == 2, label + ": hashmap repopulated after clear()");
        }
        side.Clear();
        Assert(side.Count == 0 && side._index.Count == 0 && side.Published.Length == 0, label + ": Clear() must empty rows, _index, and Published");
        if (side is ccxt.pro.IndexedOrderBookSide indexed3)
        {
            Assert(indexed3.hashmap.Count == 0, label + ": Clear() must empty hashmap");
        }
        side.storeArray(new List<object>(deltaB));
        Assert(side.Count == 1 && side._index.Count == 1 && side.Published.Length == 1, label + ": storeArray reuse after Clear()");
    }
}
