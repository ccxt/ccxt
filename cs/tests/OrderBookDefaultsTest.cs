using ccxt.pro;

namespace Tests;

public partial class BaseTest
{
    public void testWsOrderBookNullSnapshotDefaults()
    {
        foreach (var (book, name) in new (OrderBook, string)[] { (new OrderBook(), "OrderBook"), (new IndexedOrderBook(), "IndexedOrderBook"), (new CountedOrderBook(), "CountedOrderBook") })
        {
            Assert(book["asks"] != null && book["bids"] != null && book.asks != null && book.bids != null, $"bare {name}() must build empty sides like ts snapshot = {{}} default");
            book.limit();
        }
        var indexedAsks = new IndexedAsks(Row(Row(101.0m, 1.0m, "a1"), Row(102.0m, 2.0m, "a2")));
        foreach (var (side, a, b, first, label) in new (OrderBookSide, List<object>, List<object>, decimal, string)[]
        {
            (new Asks(Row(Row(101.0m, 1.0m), Row(102.0m, 2.0m))), Row(105.0m, 3.0m), Row(103.0m, 4.0m), 103.0m, "Asks"),
            (new Bids(Row(Row(100.0m, 1.0m), Row(99.0m, 2.0m))), Row(95.0m, 3.0m), Row(98.0m, 4.0m), 98.0m, "Bids"),
            (new CountedAsks(Row(Row(101.0m, 1.0m, 1), Row(102.0m, 2.0m, 2))), Row(105.0m, 3.0m, 2), Row(103.0m, 4.0m, 1), 103.0m, "CountedAsks"),
            (new CountedBids(Row(Row(100.0m, 1.0m, 1), Row(99.0m, 2.0m, 2))), Row(95.0m, 3.0m, 2), Row(98.0m, 4.0m, 1), 98.0m, "CountedBids"),
            (indexedAsks, Row(105.0m, 3.0m, "a1"), Row(103.0m, 4.0m, "a3"), 103.0m, "IndexedAsks"),
            (new IndexedBids(Row(Row(100.0m, 1.0m, "b1"), Row(99.0m, 2.0m, "b2"))), Row(95.0m, 3.0m, "b1"), Row(98.0m, 4.0m, "b3"), 98.0m, "IndexedBids"),
        })
            assertStandaloneSideClear(side, a, b, first, label);
        indexedAsks.Clear();
        indexedAsks.storeArray(Row(105.0m, 0.0m, "a1"));
        Assert(indexedAsks.Count == 0 && indexedAsks._index.Count == 0 && indexedAsks.hashmap.Count == 0 && indexedAsks.Published.Length == 0, "IndexedAsks: delete of cleared id must stay empty");
    }

    private static void assertSideCount(OrderBookSide side, int count, string msg)
    {
        Assert(side.Count == count && side._index.Count == count && side.Published.Length == count, msg);
        if (side is IndexedOrderBookSide idx) Assert(idx.hashmap.Count == count, msg + " (hashmap)");
    }

    private void assertStandaloneSideClear(OrderBookSide side, List<object> deltaA, List<object> deltaB, decimal expectedFirstPrice, string label)
    {
        ((IOrderBookSide)side).clear();
        assertSideCount(side, 0, label + ": clear() must empty rows, _index, and Published");
        side.storeArray(new List<object>(deltaA));
        side.storeArray(new List<object>(deltaB));
        assertSideCount(side, 2, label + ": storeArray reuse after clear()");
        Assert(PriceAt(side, 0) == expectedFirstPrice, label + ": sort order after clear()");
        side.Clear();
        assertSideCount(side, 0, label + ": Clear() must empty rows, _index, and Published");
        side.storeArray(new List<object>(deltaB));
        Assert(side.Count == 1 && side._index.Count == 1 && side.Published.Length == 1, label + ": storeArray reuse after Clear()");
    }
}
