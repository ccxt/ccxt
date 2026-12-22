
namespace ccxt.pro;


using dict = IDictionary<string, object>;

public interface IOrderBook : IDictionary<string, object>
{
    IOrderBook limit();
    void reset(object snapshot = null);
    void reset(ccxt.PredictionOrderBook snapshot);
    IOrderBook Copy();
    public IOrderBook update(object snapshot);
    IAsks asks { get; set; }
    IBids bids { get; set; }

    String symbol { get; set; }

    long? nonce { get; set; }
    long? timestamp { get; set; }
    public IList<object> cache { get; set; }
}

public class OrderBook : Dictionary<string, object>, IDictionary<string, object>, IOrderBook
{
    // One store: this dictionary. asks / bids / symbol / nonce / timestamp
    // are typed views of the same slots, so book.asks and book["asks"] cannot
    // drift. Extra keys (datetime, outcome, …) live only in the indexer.

    private IList<object> _cache = new SlimConcurrentList<object>();

    // Owned by the ws receive loop: the frozen asks+bids pair as of the last message
    // step. Readers off the loop copy from here and never touch the live sides.
    internal sealed class BookRows
    {
        public static readonly BookRows Empty = new BookRows(Array.Empty<object>(), Array.Empty<decimal>(), Array.Empty<object>(), Array.Empty<decimal>(), 0, null, null, null, null, false, null, null, null);

        public readonly object[] asks;
        public readonly decimal[] askPrices;
        public readonly object[] bids;
        public readonly decimal[] bidPrices;
        // the book's scalar slots at the same step, so a copy never reads the live dict
        public readonly int depth;
        public readonly object nonce;
        public readonly object timestamp;
        public readonly object datetime;
        public readonly object symbol;
        public readonly bool hasOutcome;
        public readonly object outcome;
        public readonly object outcomeId;
        public readonly object market;

        public BookRows(object[] asks, decimal[] askPrices, object[] bids, decimal[] bidPrices, int depth, object nonce, object timestamp, object datetime, object symbol, bool hasOutcome, object outcome, object outcomeId, object market)
        {
            this.asks = asks;
            this.askPrices = askPrices;
            this.bids = bids;
            this.bidPrices = bidPrices;
            this.depth = depth;
            this.nonce = nonce;
            this.timestamp = timestamp;
            this.datetime = datetime;
            this.symbol = symbol;
            this.hasOutcome = hasOutcome;
            this.outcome = outcome;
            this.outcomeId = outcomeId;
            this.market = market;
        }
    }

    // Every mutator runs its body under the book lock and marks `published` as stale. The
    // first read after that freezes the asks+bids pair, under the same lock; until the next
    // mutation readers load it with a single atomic read. A message of many deltas thus
    // copies the rows once, and not once per delta.
    private readonly object bookLock = new object();

    // Owner-written, reader-loaded: the frozen pair plus the scalar slots as of the same
    // mutation step. Immutable, so a copy can be built from it on any thread.
    private BookRows published = BookRows.Empty;

    // Set by a mutation, cleared once `published` holds the state after it.
    private volatile bool stale = false;

    private object RunOwned(Func<object> work)
    {
        lock (this.bookLock)
        {
            return work();
        }
    }

    private protected void RunOwnedVoid(Action work)
    {
        lock (this.bookLock)
        {
            work();
        }
    }

    internal void RunOwnedSide(Action work)
    {
        this.RunOwnedVoid(work);
    }

    // The pair a caller copies from: one atomic load, so both halves always come from the
    // same publication and never from a half-applied delta.
    internal BookRows PublishedRows
    {
        get
        {
            this.FreezeRows();
            return System.Threading.Volatile.Read(ref this.published);
        }
    }

    // Owner publication point, after every mutation: the next reader gets the state as of here.
    internal void PublishRows()
    {
        this.stale = true;
    }

    // Brings `published` up to date. Waits for a delta in progress, so the pair is never taken
    // from a half-applied one. A reset freezes once between its sides, see ResetCore.
    internal void FreezeRows()
    {
        if (!this.stale)
        {
            return;
        }
        lock (this.bookLock)
        {
            if (this.stale)
            {
                this.FreezeRowsOwned();
                this.stale = false; // last: whoever sees it cleared skips the lock and loads `published`
            }
        }
    }

    // Freezes the pair into the field, under the lock.
    // The pair's row arrays are depth-bounded slices; the live sides keep every row, so a
    // delta past the trimmed tail still lands when the next message arrives.
    private void FreezeRowsOwned()
    {
        var askSide = this.asks as OrderBookSide;
        var bidSide = this.bids as OrderBookSide;
        if (askSide == null || bidSide == null)
        {
            return;
        }
        // refresh a side's frozen rows only when it changed, so a scalar-only republish
        // costs no row copy; reset clears the sides directly and marks them dirty
        if (askSide._dirty && askSide.owner == this)
        {
            askSide.Publish();
            askSide._dirty = false;
        }
        if (bidSide._dirty && bidSide.owner == this)
        {
            bidSide.Publish();
            bidSide._dirty = false;
        }
        object outcome;
        var hasOutcome = this.TryGetValue("outcome", out outcome) && outcome != null;
        var posted = new BookRows(
            SliceRows(askSide.FrozenRows, askSide._depth),
            SlicePrices(askSide.PublishedPrices, askSide._depth),
            SliceRows(bidSide.FrozenRows, bidSide._depth),
            SlicePrices(bidSide.PublishedPrices, bidSide._depth),
            askSide._depth,
            Exchange.SafeValue(this as dict, "nonce"),
            Exchange.SafeValue(this as dict, "timestamp"),
            Exchange.SafeValue(this as dict, "datetime"),
            Exchange.SafeValue(this as dict, "symbol"),
            hasOutcome,
            outcome,
            hasOutcome ? Exchange.SafeValue(this as dict, "outcomeId") : null,
            hasOutcome ? Exchange.SafeValue(this as dict, "market") : null);
        // one reference assignment: readers see either the previous pair or this one
        System.Threading.Volatile.Write(ref this.published, posted);
    }

    // Depth-bounded view for readers. The live lists keep every row, because a delta
    // past the trimmed tail must still find its row; only the published pair is capped.
    // A full-length or unbounded side hands its own array over: Publish() assigns a
    // fresh array on every mutation and never mutates a published one afterwards.
    private static object[] SliceRows(object[] rows, int depth)
    {
        if (rows == null)
        {
            return null;
        }
        if (depth <= 0 || rows.Length <= depth)
        {
            return rows;
        }
        var cut = new object[depth];
        Array.Copy(rows, cut, depth);
        return cut;
    }

    private static decimal[] SlicePrices(decimal[] prices, int depth)
    {
        if (prices == null)
        {
            return null;
        }
        if (depth <= 0 || prices.Length <= depth)
        {
            return prices;
        }
        var cut = new decimal[depth];
        Array.Copy(prices, cut, depth);
        return cut;
    }

    // the ported API treats Add as an upsert, so a duplicate key must not throw, and the
    // write goes through the owner like every other slot write
    public new void Add(string key, object value)
    {
        this.SetSlot(key, value);
    }

    // Generated handlers write the scalar slots (nonce/timestamp/datetime/symbol) through
    // the interface after the last delta; republish so a copy sees them. Owner-side only.
    object IDictionary<string, object>.this[string key]
    {
        get { return base[key]; }
        set { this.SetSlot(key, value); }
    }

    // Slot write: the store and the republish happen together on the owner, so no caller
    // mutates the store off the receive loop and every write reaches the publication.
    private void SetSlot(string key, object value)
    {
        this.RunOwnedVoid(() => this.SetSlotOwned(key, value));
    }

    private void SetSlotOwned(string key, object value)
    {
        if (value is OrderBookSide side && (key == "asks" || key == "bids"))
        {
            this.FreezeRows(); // the side that leaves keeps its last deltas
            side.Join(this);
        }
        base[key] = value;
        this.PublishRows();
    }

    public IList<object> cache
    {
        get
        {
            return _cache;
        }
        set
        {
            this.RunOwnedVoid(() => { _cache = value; });
        }
    }

    public IAsks asks
    {
        get
        {
            object value;
            if (!this.TryGetValue("asks", out value))
            {
                return null;
            }
            return value as IAsks;
        }
        set
        {
            this.RunOwnedVoid(() =>
            {
                this.SetSlotOwned("asks", value);
            });
        }
    }

    public IBids bids
    {
        get
        {
            object value;
            if (!this.TryGetValue("bids", out value))
            {
                return null;
            }
            return value as IBids;
        }
        set
        {
            this.RunOwnedVoid(() =>
            {
                this.SetSlotOwned("bids", value);
            });
        }
    }

    public String symbol
    {
        get
        {
            // read the publication, not the live store: a caller off the owner thread
            // must not read a dictionary the receive loop is writing
            object value = this.PublishedRows.symbol;
            if (value == null)
            {
                return null;
            }
            return value.ToString();
        }
        set
        {
            this.SetSlot("symbol", value);
        }
    }

    public long? nonce
    {
        get
        {
            object value = this.PublishedRows.nonce;
            if (value == null)
            {
                return null;
            }
            return Convert.ToInt64(value);
        }
        set
        {
            this.SetSlot("nonce", value);
        }
    }

    public long? timestamp
    {
        get
        {
            object value = this.PublishedRows.timestamp;
            if (value == null)
            {
                return null;
            }
            return Convert.ToInt64(value);
        }
        set
        {
            this.SetSlot("timestamp", value);
        }
    }

    public OrderBook(object snapshot = null, object depth2 = null)
    {
        var depth = (depth2 == null) ? Int32.MaxValue : Convert.ToInt32(depth2);

        var snapshotCopy = new Dictionary<string, object> { };
        if (snapshot != null)
        {
            snapshotCopy = new Dictionary<string, object>(snapshot as dict);
        }
        var rawAsks = Exchange.SafeValue(snapshotCopy, "asks", new SlimConcurrentList<object>());
        var rawBids = Exchange.SafeValue(snapshotCopy, "bids", new SlimConcurrentList<object>());
        var rawTimestamp = Exchange.SafeValue(snapshotCopy, "timestamp");
        var rawNonce = Exchange.SafeValue(snapshotCopy, "nonce");
        var rawSymbol = Exchange.SafeValue(snapshotCopy, "symbol");

        this.asks = (rawAsks is IAsks existingAsks) ? existingAsks : new Asks(rawAsks, depth);
        this.bids = (rawBids is IBids existingBids) ? existingBids : new Bids(rawBids, depth);
        this.timestamp = (rawTimestamp == null) ? null : Convert.ToInt64(rawTimestamp);
        this["datetime"] = Exchange.Iso8601(rawTimestamp);
        this.nonce = (rawNonce == null) ? null : Convert.ToInt64(rawNonce);
        this.symbol = (rawSymbol == null) ? null : rawSymbol.ToString();
        this.PublishRows();
    }

    public IOrderBook limit()
    {
        // Ported delivery contract: after watch* returns, the live book itself is
        // depth-bounded. The trim runs on the owner, inline when the caller is that
        // thread, so it never races the receive loop and needs no lock.
        this.RunOwnedVoid(() =>
        {
            (this.asks as OrderBookSide)?.TrimToDepth();
            (this.bids as OrderBookSide)?.TrimToDepth();
            this.PublishRows();
        });
        return this;
    }




    public IOrderBook update(object snapshot)
    {
        return (IOrderBook)this.RunOwned(() => this.UpdateOwned(snapshot));
    }

    private object UpdateOwned(object snapshot)
    {
        this.FreezeRows(); // the slots written below are not to be published if the first ask turns out malformed
        var snapshotNonce = Exchange.SafeValue(snapshot as dict, "nonce");
        if (snapshotNonce != null && this.nonce != null && (long)snapshotNonce <= this.nonce)
        {
            return this;
        }

        this["nonce"] = snapshotNonce;
        this["timestamp"] = Exchange.SafeValue(snapshot as dict, "timestamp", this["timestamp"]);
        this["datetime"] = Exchange.SafeValue(snapshot as dict, "datetime", this["datetime"]);
        this["symbol"] = Exchange.SafeString(snapshot as dict, "symbol", this.symbol);
        this.reset(snapshot);
        return null;
    }

    private void ResetCore(object snapshot = null)
    {
        var askSide = this.asks as OrderBookSide;
        this.FreezeRows(); // a cleared side is not to be read if the first row turns out malformed
        askSide._index.Clear();
        askSide.Clear();
        askSide.MarkDirty();

        var snapshotAsks = Exchange.SafeValue(snapshot as dict, "asks") as List<object>;
        if (snapshotAsks != null)
        {
            for (var i = 0; i < snapshotAsks.Count; i++)
            {
                this.asks.storeArray(snapshotAsks[i] as List<object>);
            }
        }

        var bidSide = this.bids as OrderBookSide;
        this.FreezeRows(); // likewise: until the first bid is stored, the new asks are read next to the old bids
        bidSide._index.Clear();
        bidSide.Clear();
        bidSide.MarkDirty();
        var snapshotBids = Exchange.SafeValue(snapshot as dict, "bids") as List<object>;
        if (snapshotBids != null)
        {
            for (var i = 0; i < snapshotBids.Count; i++)
            {
                this.bids.storeArray(snapshotBids[i] as List<object>);
            }
        }
        this["nonce"] = Exchange.SafeValue(snapshot as dict, "nonce", this["nonce"]);
        this["timestamp"] = Exchange.SafeValue(snapshot as dict, "timestamp", this["timestamp"]);
        this["datetime"] = Exchange.Iso8601(this["timestamp"]);
        this["symbol"] = Exchange.SafeValue(snapshot as dict, "symbol", this["symbol"]);
        // prediction-market identity — only attach when present, so crypto books are unchanged
        if ((snapshot as dict) != null && (snapshot as dict).ContainsKey("outcome"))
        {
            this["outcome"] = Exchange.SafeValue(snapshot as dict, "outcome");
            this["outcomeId"] = Exchange.SafeValue(snapshot as dict, "outcomeId");
            this["market"] = Exchange.SafeValue(snapshot as dict, "market");
        }
        // depth is trimmed by limit(), as the port does: reset only replays the
        // snapshot, so a delta that lands past the tail before the next limit() call
        // still finds the row it is meant to update
    }

    public void reset(object snapshot = null)
    {
        this.RunOwnedVoid(() =>
        {
            this.ResetCore(snapshot);
            this.PublishRows();
        });
    }

    private void ResetCore(ccxt.PredictionOrderBook snapshot)
    {
        var askSide = this.asks as OrderBookSide;
        this.FreezeRows(); // a cleared side is not to be read if the first row turns out malformed
        askSide._index.Clear();
        askSide.Clear();
        askSide.MarkDirty();
        if (snapshot.asks != null)
        {
            for (var i = 0; i < snapshot.asks.Count; i++)
            {
                var level = snapshot.asks[i];
                if (level == null) continue;
                var row = new List<object>(level.Count);
                for (var j = 0; j < level.Count; j++)
                {
                    row.Add(level[j]);
                }
                this.asks.storeArray(row);
            }
        }
        var bidSide = this.bids as OrderBookSide;
        this.FreezeRows(); // likewise: until the first bid is stored, the new asks are read next to the old bids
        bidSide._index.Clear();
        bidSide.Clear();
        bidSide.MarkDirty();
        if (snapshot.bids != null)
        {
            for (var i = 0; i < snapshot.bids.Count; i++)
            {
                var level = snapshot.bids[i];
                if (level == null) continue;
                var row = new List<object>(level.Count);
                for (var j = 0; j < level.Count; j++)
                {
                    row.Add(level[j]);
                }
                this.bids.storeArray(row);
            }
        }
        if (snapshot.nonce != null)
        {
            this["nonce"] = snapshot.nonce;
        }
        if (snapshot.timestamp != null)
        {
            this["timestamp"] = snapshot.timestamp;
        }
        this["datetime"] = Exchange.Iso8601(this["timestamp"]);
        this["outcome"] = snapshot.outcome;
        this["outcomeId"] = snapshot.outcomeId;
        this["market"] = snapshot.market;
    }

    public void reset(ccxt.PredictionOrderBook snapshot)
    {
        this.RunOwnedVoid(() =>
        {
            this.ResetCore(snapshot);
            this.PublishRows();
        });
    }

    public IOrderBook Copy()
    {
        // Built from the owner's last publication, never from the live book: this runs on
        // a caller thread while the receive loop keeps mutating the sides and slots.
        var rows = this.PublishedRows;
        var copy = new OrderBook(new Dictionary<string, object>());
        var askSide = new Asks(new List<object>(), rows.depth);
        askSide.LoadFromSnapshot(rows.asks, rows.askPrices);
        var bidSide = new Bids(new List<object>(), rows.depth);
        bidSide.LoadFromSnapshot(rows.bids, rows.bidPrices);
        copy.asks = askSide;
        copy.bids = bidSide;
        copy["nonce"] = rows.nonce;
        copy["timestamp"] = rows.timestamp;
        copy["datetime"] = rows.datetime;
        copy["symbol"] = rows.symbol;
        if (rows.hasOutcome)
        {
            copy["outcome"] = rows.outcome;
            copy["outcomeId"] = rows.outcomeId;
            copy["market"] = rows.market;
        }
        copy.PublishRows();
        return copy;
    }


}

public class CountedOrderBook : OrderBook
{
    public new CountedAsks asks
    {
        get { return base.asks as CountedAsks; }
        set { base.asks = value; }
    }
    public new CountedBids bids
    {
        get { return base.bids as CountedBids; }
        set { base.bids = value; }
    }

    public CountedOrderBook(object snapshot = null, object depth2 = null) : base(Exchange.Extend(snapshot ?? new Dictionary<string, object>(), new Dictionary<string, object> {
       {"asks", new CountedAsks(Exchange.SafeValue(snapshot ?? new Dictionary<string,object>(), "asks", new SlimConcurrentList<object>()), depth2)},
       {"bids", new CountedBids(Exchange.SafeValue(snapshot ?? new Dictionary<string,object>(), "bids", new SlimConcurrentList<object>()), depth2)}
    }), depth2)
    {
    }

    public IOrderBook limit()
    {
        // Ported delivery contract: after watch* returns, the live book itself is
        // depth-bounded. The trim runs on the owner, inline when the caller is that
        // thread, so it never races the receive loop and needs no lock.
        this.RunOwnedVoid(() =>
        {
            (this.asks as OrderBookSide)?.TrimToDepth();
            (this.bids as OrderBookSide)?.TrimToDepth();
            this.PublishRows();
        });
        return this;
    }




    public IOrderBook Copy()
    {
        // Built from the owner's last publication, never from the live book: this runs on
        // a caller thread while the receive loop keeps mutating the sides and slots.
        var rows = this.PublishedRows;
        var copy = new CountedOrderBook(new Dictionary<string, object>());
        var askSide = new CountedAsks(new List<object>(), rows.depth);
        askSide.LoadFromSnapshot(rows.asks, rows.askPrices);
        var bidSide = new CountedBids(new List<object>(), rows.depth);
        bidSide.LoadFromSnapshot(rows.bids, rows.bidPrices);
        copy.asks = askSide;
        copy.bids = bidSide;
        copy["nonce"] = rows.nonce;
        copy["timestamp"] = rows.timestamp;
        copy["datetime"] = rows.datetime;
        copy["symbol"] = rows.symbol;
        if (rows.hasOutcome)
        {
            copy["outcome"] = rows.outcome;
            copy["outcomeId"] = rows.outcomeId;
            copy["market"] = rows.market;
        }
        copy.PublishRows();
        return copy;
    }

}


public class IndexedOrderBook : OrderBook
{
    public new IndexedAsks asks
    {
        get { return base.asks as IndexedAsks; }
        set { base.asks = value; }
    }
    public new IndexedBids bids
    {
        get { return base.bids as IndexedBids; }
        set { base.bids = value; }
    }
    public IndexedOrderBook(object snapshot = null, object depth2 = null) : base(Exchange.Extend(snapshot ?? new Dictionary<string, object>(), new Dictionary<string, object> {
       {"asks", new IndexedAsks(Exchange.SafeValue(snapshot ?? new Dictionary<string,object>(), "asks", new SlimConcurrentList<object>()), depth2)},
       {"bids", new IndexedBids(Exchange.SafeValue(snapshot ?? new Dictionary<string,object>(), "bids", new SlimConcurrentList<object>()), depth2)}
    }), depth2)
    {
    }

    public IOrderBook limit()
    {
        // Ported delivery contract: after watch* returns, the live book itself is
        // depth-bounded. The trim runs on the owner, inline when the caller is that
        // thread, so it never races the receive loop and needs no lock.
        this.RunOwnedVoid(() =>
        {
            (this.asks as OrderBookSide)?.TrimToDepth();
            (this.bids as OrderBookSide)?.TrimToDepth();
            this.PublishRows();
        });
        return this;
    }




    public IOrderBook Copy()
    {
        // Built from the owner's last publication, never from the live book: this runs on
        // a caller thread while the receive loop keeps mutating the sides and slots.
        var rows = this.PublishedRows;
        var copy = new IndexedOrderBook(new Dictionary<string, object>());
        var askSide = new IndexedAsks(new List<object>(), rows.depth);
        askSide.LoadFromSnapshot(rows.asks, rows.askPrices);
        var bidSide = new IndexedBids(new List<object>(), rows.depth);
        bidSide.LoadFromSnapshot(rows.bids, rows.bidPrices);
        copy.asks = askSide;
        copy.bids = bidSide;
        copy["nonce"] = rows.nonce;
        copy["timestamp"] = rows.timestamp;
        copy["datetime"] = rows.datetime;
        copy["symbol"] = rows.symbol;
        if (rows.hasOutcome)
        {
            copy["outcome"] = rows.outcome;
            copy["outcomeId"] = rows.outcomeId;
            copy["market"] = rows.market;
        }
        copy.PublishRows();
        return copy;
    }

}
