using System;
using System.Collections.Generic;
using System.Linq;

namespace Tests;

public partial class BaseTest
{
    private static ccxt.pro.OrderBook buildDeepBook(int levels)
    {
        var asks = new List<object>();
        var bids = new List<object>();
        for (var i = 0; i < levels; i++)
        {
            asks.Add(new List<object>() { 100000.0 + 2 * i, 1.0 });
            bids.Add(new List<object>() { 99999.0 - 2 * i, 1.0 });
        }
        return new ccxt.pro.OrderBook(new Dictionary<string, object>() { { "asks", asks }, { "bids", bids }, { "symbol", "BTC/USDT" }, { "nonce", 1L } });
    }

    // the rows are frozen when they are read, not after every delta: whoever reads sees every delta so far, what was
    // read before never changes, and a message of deltas does not copy the book for each of them
    public void testWsOrderBookLazyFreeze()
    {
        var book = buildDeepBook(50);
        var asks = book.asks;
        var expected = new SortedDictionary<double, double>();
        for (var i = 0; i < 50; i++)
        {
            expected[100000.0 + 2 * i] = 1.0;
        }
        var random = new Random(7);
        var held = new List<(ccxt.pro.IOrderBook copy, string rows)>();
        Func<IEnumerable<object>, string> describe = rows => string.Join(";", rows.Select(row => Convert.ToDouble(((IList<object>)row)[0]) + "x" + Convert.ToDouble(((IList<object>)row)[1])));
        for (var i = 0; i < 3000; i++)
        {
            var price = 100000.0 + random.Next(200);
            var amount = (double)random.Next(3);
            asks.storeArray(new List<object>() { price, amount });
            if (amount == 0)
                expected.Remove(price);
            else
                expected[price] = amount;
            if (i % 5 != 0)
                continue;
            var want = string.Join(";", expected.Select(level => level.Key + "x" + level.Value));
            Assert(describe(((ccxt.pro.OrderBookSide)asks).ToArray()) == want, "ToArray of a side must include every delta so far");
            Assert(describe(asks.GetData()) == want, "GetData of a side must include every delta so far");
            book.nonce = i;
            Assert(book.nonce == i, "a scalar slot must read back at once");
            var copy = book.Copy();
            Assert(copy.nonce == i && describe(copy.asks) == want, "Copy must include every delta so far");
            held.Add((copy, want));
        }
        foreach (var (copy, rows) in held)
        {
            Assert(describe(copy.asks) == rows, "a copy must not change after it was taken");
        }

        var good = new List<object>() { new List<object>() { 5.0, 1.0 } };
        var bad = new List<object>() { new List<object>() { "bad", "x" } };
        var failing = new List<Action<ccxt.pro.OrderBook>>()
        {
            kept => kept.update(new Dictionary<string, object>() { { "timestamp", 5000L }, { "asks", bad } }),
            kept => kept.reset(new Dictionary<string, object>() { { "asks", good }, { "bids", bad } }),
            kept => kept.update(new Dictionary<string, object>() { { "nonce", 2L }, { "timestamp", 5000L }, { "asks", good }, { "bids", bad } }),
        };
        // the asks that were replaced before the first malformed bid are read, next to the bids from before
        var asksLeft = new int[] { 11, 1, 1 };
        // update writes its slots before the reset, so they are read together with the new asks
        var slotsLeft = new (long nonce, long? timestamp)[] { (1, null), (1, null), (2, 5000) };
        for (var i = 0; i < failing.Count; i++)
        {
            var kept = buildDeepBook(10);
            kept.asks.storeArray(new List<object>() { 100001.0, 1.0 });
            var refused = false;
            try
            {
                failing[i](kept);
            }
            catch (FormatException)
            {
                refused = true;
            }
            var last = kept.Copy();
            Assert(refused && last.asks.Count == asksLeft[i] && last.bids.Count == 10 && last.nonce == slotsLeft[i].nonce && last.timestamp == slotsLeft[i].timestamp, "a malformed snapshot must not empty a side");
        }

        // a side that leaves its book keeps its last deltas, however it was replaced
        foreach (var indexer in new bool[] { false, true })
        {
            var home = buildDeepBook(10);
            var leaving = home.asks;
            leaving.storeArray(new List<object>() { 100001.0, 1.0 });
            var arriving = new ccxt.pro.Asks(new List<object>() { new List<object>() { 1.0, 1.0 }, new List<object>() { 2.0, 1.0 }, new List<object>() { 3.0, 1.0 } }, 2);
            if (indexer)
                ((IDictionary<string, object>)home)["asks"] = arriving;
            else
                home.asks = arriving;
            Assert(leaving.GetData().Count == 11, "a replaced side must keep its last delta");
            home.limit();
            Assert(arriving.GetData().Count == 2, "limit must trim what a side answers");
            arriving.storeArray(new List<object>() { 0.5, 1.0 });
            Assert(home.Copy().asks.Count == 2 && arriving.GetData().Count == 3, "a delta to the new side must be read back");
        }

        var deep = buildDeepBook(5000);
        var side = deep.asks;
        deep.Copy();
        var before = GC.GetAllocatedBytesForCurrentThread();
        for (var i = 0; i < 100; i++)
        {
            side.storeArray(new List<object>() { 100001.0 + 2 * i, 1.0 });
        }
        var perDelta = (GC.GetAllocatedBytesForCurrentThread() - before) / 100;
        Assert(perDelta < 8192, "a delta allocated " + perDelta + " bytes: the whole side was copied");
    }

    // two books that hold each other's sides, each with its own writer and reader: no deadlock, no torn rows
    public void testWsOrderBookSharedSides()
    {
        var a = buildDeepBook(20);
        var b = buildDeepBook(20);
        b.asks = a.asks;
        a.bids = b.bids;
        string failure = null;
        var clock = System.Diagnostics.Stopwatch.StartNew();
        Action<Action<long>> loop = work =>
        {
            try
            {
                for (long i = 1; clock.ElapsedMilliseconds < 700 && Volatile.Read(ref failure) == null; i++)
                    work(i);
            }
            catch (Exception e)
            {
                Volatile.Write(ref failure, e.ToString());
            }
        };
        var asks = a.asks;
        var threads = new List<Thread>()
        {
            new Thread(() => loop(i =>
            {
                a.nonce = i;
                asks.storeArray(new List<object>() { 100001.0, (double)(i % 2) });
                a.Copy();
            })),
            new Thread(() => loop(i =>
            {
                b.nonce = i;
                b.Copy();
            })),
            new Thread(() => loop(i =>
            {
                var count = a.Copy().asks.Count;
                if (count != 20 && count != 21)
                    throw new Exception("read " + count + " rows of 20 or 21");
                a.asks.GetData();
            })),
        };
        threads.ForEach(thread => { thread.IsBackground = true; thread.Start(); });
        foreach (var thread in threads)
        {
            Assert(thread.Join(10000), "two books that share sides must not block each other");
        }
        Assert(failure == null, failure);
    }

    // several readers at once: a read that starts after a mutation has finished sees it, and a new book is never empty
    public void testWsOrderBookFreezeRace()
    {
        string violation = null;
        var stop = false;
        long finished = 0;
        long reads = 0;
        var book = buildDeepBook(500);
        book.nonce = 0;
        var side = book.asks;
        ccxt.pro.OrderBook fresh = buildDeepBook(20);
        var threads = new List<Thread>();
        for (var r = 0; r < 3; r++)
        {
            threads.Add(new Thread(() =>
            {
                while (!Volatile.Read(ref stop) && Volatile.Read(ref violation) == null)
                {
                    var floor = Volatile.Read(ref finished);
                    var copy = book.Copy();
                    if (!(copy.nonce >= floor))
                        Volatile.Write(ref violation, "read nonce " + copy.nonce + " after " + floor + " was written");
                    if (Volatile.Read(ref fresh).Copy().asks.Count != 20)
                        Volatile.Write(ref violation, "a new book was read without its rows");
                    Interlocked.Increment(ref reads);
                }
            }) { IsBackground = true });
        }
        threads.ForEach(thread => thread.Start());
        var clock = System.Diagnostics.Stopwatch.StartNew();
        for (long i = 1; clock.ElapsedMilliseconds < 1500 && Volatile.Read(ref violation) == null; i++)
        {
            side.storeArray(new List<object>() { 100001.0 + 2 * (i % 300), (double)(i % 2) });
            book.nonce = i;
            Volatile.Write(ref finished, i);
            if (i % 20 == 0)
                Volatile.Write(ref fresh, buildDeepBook(20));
            Thread.SpinWait(200);
        }
        Volatile.Write(ref stop, true);
        threads.ForEach(thread => thread.Join());
        Assert(violation == null, violation);
        Assert(reads > 0, "the readers never ran");
    }
}
