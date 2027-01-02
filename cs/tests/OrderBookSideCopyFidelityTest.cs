using ccxt.pro;

namespace Tests;

public partial class BaseTest
{
    private static List<object> cloneFidelityBids() => Row(Row(100.5m, 1.5m), Row(101.0m, 2.0m), Row(99.25m, 3.0m), Row(102.75m, 4.5m));

    private static void assertDescending(IOrderBookSide side, string label)
    {
        for (var i = 0; i + 1 < side.Count; i++)
            Assert(PriceAt(side, i) > PriceAt(side, i + 1), $"{label}: bids must stay descending, got {PriceAt(side, i)} before {PriceAt(side, i + 1)}");
    }

    public void testWsOrderBookSideCopyFidelity()
    {
        var bids = new Bids(cloneFidelityBids());
        var bidsCopy = bids.Copy();
        Assert(bidsCopy.Count == bids.Count, "Bids.Copy() must preserve depth");
        assertDescending(bidsCopy, "Bids.Copy()");

        var viaBase = ((IOrderBookSide)new Bids(cloneFidelityBids())).Copy();
        Assert(viaBase.Count == 4, "base-handle Bids copy must preserve depth");
        assertDescending(viaBase, "base-handle Bids copy");
        viaBase.storeArray(Row(100.0m, 5.0m));
        Assert(viaBase.Count == 5 && PriceAt(viaBase, 3) == 100.0m, "copied bid side must preserve side flag on storeArray");
        assertDescending(viaBase, "base-handle Bids copy after storeArray");

        var countedRows = Row(Row(100.5m, 1.5m, 3), Row(101.0m, 2.0m, 5), Row(99.25m, 3.0m, 1), Row(102.75m, 4.5m, 9));
        var countedViaBase = ((IOrderBookSide)new CountedBids(countedRows)).Copy();
        assertDescending(countedViaBase, "base-handle CountedBids copy");
        countedViaBase.storeArray(Row(100.0m, 5.0m, 2));
        assertDescending(countedViaBase, "base-handle CountedBids copy after storeArray");
        Assert(PriceAt(countedViaBase, 3) == 100.0m, "a counted delta at 100 must land at index 3 on a copied bid side");

        var countedCopy = new CountedAsks(countedRows).Copy();
        for (var i = 0; i < countedCopy.Count; i++)
            Assert(countedCopy[i] is SlimConcurrentList<object>, "counted rows must stay SlimConcurrentList<object> through Copy(), row " + i + " is " + countedCopy[i].GetType().Name);

        var src = new Bids(cloneFidelityBids());
        var deep = src.Copy();
        ((IList<object>)deep[0])[1] = 999m;
        Assert(Convert.ToDecimal(((IList<object>)src[0])[1]) != 999m, "Copy() must deep-copy rows, not share them");

        var book = new OrderBook(Dict("asks", Row(Row(103.0m, 1.0m), Row(104.5m, 2.0m), Row(103.5m, 3.0m)), "bids", cloneFidelityBids()));
        var bookCopy = book.Copy();
        assertDescending(bookCopy.bids, "OrderBook.Copy().bids");
        for (var i = 0; i + 1 < bookCopy.asks.Count; i++)
            Assert(PriceAt(bookCopy.asks, i) < PriceAt(bookCopy.asks, i + 1), "OrderBook.Copy().asks must stay in ascending price order");
        Assert(PriceAt(bookCopy.bids, 0) < PriceAt(bookCopy.asks, 0), "OrderBook.Copy() must not return a crossed book");
    }
}
