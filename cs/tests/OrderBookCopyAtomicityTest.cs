using System.Diagnostics;
using ccxt.pro;

namespace Tests;

public partial class BaseTest
{
    private const decimal ContendedPrice = 1874.39m, ContendedAmount = 130.428m;
    private const int CopyRaceDepth = 20, CopyRaceReaders = 4, CopyRaceBudgetMs = 2000;

    private static OrderBook buildUncrossedBook(int depth)
    {
        var asks = new List<object>();
        var bids = new List<object>();
        for (var i = 0; i < depth; i++)
        {
            asks.Add(Row(ContendedPrice + 0.10m * i, 12.0m));
            bids.Add(Row(ContendedPrice - 0.10m * (i + 1), 12.0m));
        }
        return new OrderBook(Dict("asks", asks, "bids", bids, "symbol", "BTC/USDT:USDT", "nonce", 1L));
    }

    public void testWsOrderBookCopyAtomicity()
    {
        var book = buildUncrossedBook(CopyRaceDepth);
        Assert(PriceAt(book.bids, 0) < PriceAt(book.asks, 0), "fixture book must start uncrossed");
        var askSide = book.asks;
        var bidSide = book.bids;
        var stop = false;
        string violation = null;
        long copies = 0;
        Exception writerFailure = null;

        var writer = new Thread(() =>
        {
            try
            {
                while (!Volatile.Read(ref stop))
                {
                    askSide.storeArray(Row(ContendedPrice, 0m));
                    bidSide.storeArray(Row(ContendedPrice, ContendedAmount));
                    Thread.SpinWait(20);
                    bidSide.storeArray(Row(ContendedPrice, 0m));
                    askSide.storeArray(Row(ContendedPrice, ContendedAmount));
                    Thread.SpinWait(20);
                }
            }
            catch (Exception ex) { writerFailure = ex; }
        }) { IsBackground = true };
        writer.Start();

        var sw = Stopwatch.StartNew();
        var readers = Enumerable.Range(0, CopyRaceReaders).Select(_ => new Thread(() =>
        {
            while (sw.ElapsedMilliseconds < CopyRaceBudgetMs && Volatile.Read(ref violation) == null)
            {
                var snapshot = book.Copy();
                Interlocked.Increment(ref copies);
                if (snapshot.asks.Count == 0 || snapshot.bids.Count == 0) continue;
                var bestAsk = PriceAt(snapshot.asks, 0);
                var bestBid = PriceAt(snapshot.bids, 0);
                if (bestBid >= bestAsk)
                {
                    Interlocked.CompareExchange(ref violation, $"torn snapshot: bids[0][0] ({bestBid}) should be < than asks[0][0] ({bestAsk})", null);
                    break;
                }
                for (var j = 0; j < snapshot.asks.Count; j++)
                    if (PriceAt(snapshot.asks, j) == bestBid)
                    {
                        Interlocked.CompareExchange(ref violation, $"torn snapshot: best bid {bestBid} is also present in the copied asks at index {j}", null);
                        break;
                    }
            }
        }) { IsBackground = true }).ToList();
        foreach (var r in readers) r.Start();
        foreach (var r in readers) r.Join();
        sw.Stop();
        Volatile.Write(ref stop, true);
        writer.Join(5000);

        if (writerFailure != null) throw new Exception("order book writer thread failed: " + writerFailure);
        Assert(violation == null, (violation ?? "") + " -- OrderBook.Copy() must snapshot asks and bids atomically");
        Assert(Interlocked.Read(ref copies) > 0, "copy loop observed no snapshots, the race was never exercised");
    }

    public void testWsOrderBookSingleStore()
    {
        var book = buildUncrossedBook(CopyRaceDepth);
        Assert(ReferenceEquals(book.asks, book["asks"]) && ReferenceEquals(book.bids, book["bids"]), "book sides must match dictionary entries");
        Assert(Equals(book.nonce, book["nonce"]) && Equals(book.symbol, book["symbol"]), "book.nonce and symbol must match dictionary entries");
        Assert(Equals(book.timestamp, book["timestamp"] == null ? null : Convert.ToInt64(book["timestamp"])), "book.timestamp must match dictionary entry");
        var snapshot = book.Copy();
        Assert(ReferenceEquals(snapshot.asks, snapshot["asks"]) && ReferenceEquals(snapshot.bids, snapshot["bids"]) && Equals(snapshot.nonce, snapshot["nonce"]), "Copy() fields must match dictionary entries");
        var replacement = new Asks(Row(Row(1m, 1m)));
        book.asks = replacement;
        Assert(ReferenceEquals(book["asks"], replacement), "setting book.asks must update book[\"asks\"]");
        var other = new Asks(Row(Row(2m, 2m)));
        book["asks"] = other;
        Assert(ReferenceEquals(book.asks, other), "setting book[\"asks\"] must update book.asks");
    }
}
