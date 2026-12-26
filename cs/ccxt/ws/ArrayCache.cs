using ccxt;
namespace ccxt.pro;

public abstract class BaseCache : SlimConcurrentList<object>
{
    // Counters and published rows must describe the same receive window. The
    // receive loop owns mutations; this gate also coordinates caller consumption.
    protected readonly object cacheReadLock = new object();

    public abstract Int64? getLimit(object symbol, Int64? limit);

    public abstract void append(object item);

    public Int64? getLimitAndSnapshot(object symbol, Int64? limit, out IList<object> rows)
    {
        lock (this.cacheReadLock)
        {
            var count = this.getLimit(symbol, limit);
            rows = this.ToArray();
            return count;
        }
    }

    // typed entry points for receivers only known as object; a null or non-cache receiver
    // throws NullReferenceException, as the reflective callDynamically lookup did
    public static Int64? getLimitOf(object cache, object symbol, Int64? limit)
    {
        if (cache is BaseCache typed)
        {
            return typed.getLimit(symbol, limit);
        }
        throw new NullReferenceException();
    }

    public static void appendTo(object cache, object item)
    {
        if (cache is BaseCache typed)
        {
            typed.append(item);
            return;
        }
        throw new NullReferenceException();
    }

    // Add any custom properties or methods
    public int? maxSize;

    // ---- caller -> owner hand-off / owner -> caller publication -------------------
    // Items and counters are written only on the ws receive loop of the client that
    // owns the cache. A caller thread reads the published window and records how far
    // it has consumed; the loop honours that watermark on its next append. Every field
    // below has exactly one writer. cacheReadLock coordinates count consumption
    // with the corresponding row publication for getLimitAndSnapshot.
    protected readonly struct Window
    {
        public readonly int count;
        public readonly long seq;

        public Window(int count, long seq)
        {
            this.count = count;
            this.seq = seq;
        }
    }

    private Dictionary<string, long> consumedSeq = new Dictionary<string, long>();
    private long consumedAllSeq;
    private Dictionary<string, long> honouredSeq = new Dictionary<string, long>();
    protected long honouredAllSeq;
    private Dictionary<string, long> seqBySymbol = new Dictionary<string, long>();
    protected long seqAll;
    protected Dictionary<string, Window> countsView = new Dictionary<string, Window>();
    protected Window allView = new Window(0, 0);

    // caller side: the only writer of consumedSeq / consumedAllSeq
    protected void publishConsume(string symbol, long seq)
    {
        var next = new Dictionary<string, long>(this.consumedSeq);
        next[symbol] = seq;
        this.consumedSeq = next;
    }

    protected void publishConsumeAll(long seq)
    {
        this.consumedAllSeq = seq;
    }

    // owner side: true exactly once per caller watermark
    protected bool shouldResetSymbol(string symbol)
    {
        long wanted;
        if (!this.consumedSeq.TryGetValue(symbol, out wanted))
        {
            return false;
        }
        long honoured;
        this.honouredSeq.TryGetValue(symbol, out honoured);
        if (wanted <= honoured)
        {
            return false;
        }
        this.honouredSeq[symbol] = wanted;
        return true;
    }

    protected bool shouldResetAll()
    {
        if (this.consumedAllSeq <= this.honouredAllSeq)
        {
            return false;
        }
        this.honouredAllSeq = this.consumedAllSeq;
        return true;
    }

    protected long bumpSeq(string symbol)
    {
        long next;
        this.seqBySymbol.TryGetValue(symbol, out next);
        next += 1;
        this.seqBySymbol[symbol] = next;
        this.seqAll += 1;
        return next;
    }

    protected long seqOf(string symbol)
    {
        long seq;
        this.seqBySymbol.TryGetValue(symbol, out seq);
        return seq;
    }

    // owner side: freeze the consumed window for callers
    protected virtual void publishCounts()
    {
        this.allView = new Window(0, this.seqAll);
    }

    // owner side: freeze the item list for callers
    protected void publishItems()
    {
        this.Publish();
    }


    // public int? length;
    public BaseCache(object maxCapacity = null) : base()
    {
        // this.maxSize = maxSixe;
        this.maxSize = (maxCapacity == null) ? null : Convert.ToInt32(maxCapacity);

    }

    // ts/src/base/ws/Cache.ts guards eviction with `if (this.maxSize && ...)`, a
    // JS truthiness test, so a maxSize of 0 (or undefined) means "unbounded".
    // maxSize can legitimately be 0 when a cache is copy-constructed by .filter().
    protected bool isBounded
    {
        get { return (this.maxSize != null) && (this.maxSize != 0); }
    }

    /// <summary>
    /// Reads the usual string-valued dictionary key without allocating the
    /// temporary key list used by SafeString. Other shapes and conversions
    /// retain SafeString's behavior, including custom dictionary subclasses.
    /// </summary>
    protected static string cacheStringKey(object item, string field)
    {
        if (item != null && item.GetType() == typeof(Dictionary<string, object>))
        {
            var row = (Dictionary<string, object>)item;
            if (row.TryGetValue(field, out var value) && value is string text && text.Length > 0)
            {
                return text;
            }
        }
        return Exchange.SafeString(item, field);
    }

    // Mirrors the TS `for (const prop in item) reference[prop] = item[prop]`
    // update path: the *stored* object is mutated in place so that any external
    // reference handed out earlier (and the hashmap entry pointing at it) stays
    // live, instead of being silently rebound to a new object.
    // Returns false when the two values cannot be merged field-wise, so callers
    // can fall back to replacing the slot.
    protected static bool mergeInto(object reference, object item)
    {
        if (object.ReferenceEquals(reference, item))
        {
            return true;
        }
        if (reference == null || item == null)
        {
            return false;
        }
        var referenceDict = reference as IDictionary<string, object>;
        var itemDict = item as IDictionary<string, object>;
        if (referenceDict != null && itemDict != null && !referenceDict.IsReadOnly)
        {
            foreach (var pair in itemDict)
            {
                referenceDict[pair.Key] = pair.Value;
            }
            return true;
        }
        // OHLCV rows are lists, so "every prop of item" means every index of item.
        // Incoming length wins (a shorter candle must drop the previous tail).
        // Price / amount / OHLCV slots are stored as Double, so OrderBy's
        // Double.CompareTo never sees a mixed Int64.
        var referenceList = reference as IList<object>;
        var itemList = item as IList<object>;
        if (referenceList != null && itemList != null && !referenceList.IsReadOnly)
        {
            var itemCount = itemList.Count;
            for (var i = 0; i < itemCount; i++)
            {
                if (i < referenceList.Count)
                {
                    referenceList[i] = itemList[i];
                }
                else
                {
                    referenceList.Add(itemList[i]);
                }
            }
            while (referenceList.Count > itemCount)
            {
                referenceList.RemoveAt(referenceList.Count - 1);
            }
            return true;
        }
        return false;
    }

    public virtual void clear()
    {
        lock (this.cacheReadLock)
        {
            this.Clear();
            this.publishItems();
            this.publishCounts();
        }
    }
}

public class ArrayCache : BaseCache
{
    // Add any custom properties or methods
    // NOTE: this is the single hashmap of the whole family. ArrayCacheBySymbolById
    // and ArrayCacheBySymbolBySide deliberately do NOT redeclare it - a shadowing
    // field would leave this base one permanently empty, which is exactly what the
    // generated exchange code reads through `(stored as ArrayCache).hashmap`
    // (pro/kraken, pro/bitmex, pro/woofipro, pro/coinbaseexchange, pro/upbit).
    public Dictionary<string, object> hashmap = new Dictionary<string, object>();
    // true when the subclass counts DISTINCT ids/sides per symbol through
    // seenUpdatesBySymbol rather than every append. getLimit does not read it:
    // newUpdatesBySymbol carries the resolved count either way.
    protected bool nestedNewUpdatesBySymbol;
    // symbol -> number of updates since the last getLimit() read, always an int.
    // ArrayCacheBySymbolById / ...BySide keep their distinct id/side sets in
    // seenUpdatesBySymbol and write the set size back here, so getLimit never has
    // to type-pun a HashSet out of this map.
    protected Dictionary<string, int> newUpdatesBySymbol = new Dictionary<string, int>();
    // symbol -> the distinct ids (ById) or sides (BySide) seen in the current
    // window; empty for the plain ArrayCache, which counts every append.
    protected Dictionary<string, HashSet<object>> seenUpdatesBySymbol = new Dictionary<string, HashSet<object>>();
    // the same, but cleared only by the GLOBAL getLimit scope - the two poll
    // scopes are independent, so each needs its own memory of what it has seen
    protected Dictionary<string, HashSet<object>> seenUpdatesAll = new Dictionary<string, HashSet<object>>();
    protected int allNewUpdates;
    public ArrayCache(object maxSixe = null) : base(maxSixe)
    {

    }

    // Dropping the rows without dropping the bookkeeping leaves the hashmap
    // pointing at objects that are no longer in the list, so the next append of a
    // known key takes the "update" branch, mutates an orphan and never re-adds the
    // row - the item silently disappears. Reset the whole cache state together.
    public override void clear()
    {
        lock (this.cacheReadLock)
        {
            this.Clear();
            this.hashmap.Clear();
            this.newUpdatesBySymbol.Clear();
            this.seenUpdatesBySymbol.Clear();
            this.seenUpdatesAll.Clear();
            this.allNewUpdates = 0;
            this.publishItems();
            this.publishCounts();
        }
    }

    // owner side: freeze the per-symbol windows for callers
    protected override void publishCounts()
    {
        var view = new Dictionary<string, Window>(this.newUpdatesBySymbol.Count);
        foreach (var pair in this.newUpdatesBySymbol)
        {
            view[pair.Key] = new Window(pair.Value, this.seqOf(pair.Key));
        }
        this.countsView = view;
        this.allView = new Window(this.allNewUpdates, this.seqAll);
    }

    // Int64? (not object/int): the generated `limitVar` shadows receive this through
    // callDynamically and are declared Int64? -- every path must hand back an Int64 box or null,
    // and ToInt64Arg normalises the incoming object without turning a null limit into 0.
    public override Int64? getLimit(object symbol2, Int64? limit2)
    {
        lock (this.cacheReadLock)
        {
            return _getLimit(symbol2, limit2);
        }
    }

    private Int64? _getLimit(object symbol2, Int64? limit2)
    {
        int? newUpdatesValue = null;

        if (symbol2 == null)
        {
            var all = this.allView;
            newUpdatesValue = all.count;
            this.publishConsumeAll(all.seq);
        }
        else
        {
            var symbol = symbol2.ToString();
            Window window;
            // an absent key reads as "nothing new", exactly like the previous map miss
            if (this.countsView.TryGetValue(symbol, out window))
            {
                newUpdatesValue = window.count;
            }
            this.publishConsume(symbol, window.seq);
        }

        if (newUpdatesValue == null)
        {
            return limit2;
        }
        else if (limit2 != null)
        {
            return Math.Min((Int64)newUpdatesValue.Value, limit2.Value);
        }
        else
        {
            return newUpdatesValue;
        }
    }

    public override void append(object item)
    {
        lock (this.cacheReadLock)
        {
            _append(item);
        }
    }

    private void _append(object item)
    {
        // `while (Count >= maxSize)` rather than `== maxSize` so an oversized cache
        // heals itself instead of latching into unbounded growth
        while (this.isBounded && (this.Count >= this.maxSize))
        {
            this.RemoveAt(0);
        }
        this.Add(item);
        if (this.shouldResetAll())
        {
            // the global poll consumes only the global scope: the symbol-scoped
            // seen sets and counts belong to the symbol consumers
            this.allNewUpdates = 0;
            this.seenUpdatesAll = new Dictionary<string, HashSet<object>>();
        }

        var itemSymbol = Exchange.SafeString(item, "symbol");
        if (this.shouldResetSymbol(itemSymbol))
        {
            this.newUpdatesBySymbol[itemSymbol] = 0;
        }
        int previousUpdates = 0;
        var defaultValue = (this.newUpdatesBySymbol.TryGetValue(itemSymbol, out previousUpdates)) ? previousUpdates : 0;
        this.newUpdatesBySymbol[itemSymbol] = defaultValue + 1;
        this.allNewUpdates = this.allNewUpdates + 1;
        this.bumpSeq(itemSymbol);
        this.publishItems();
        this.publishCounts();
    }

}


public class ArrayCacheByTimestamp : BaseCache
{
    public Dictionary<string, object> hashmap = new Dictionary<string, object>();
    public HashSet<object> sizeTracker = new HashSet<object>();

    public int newUpdates = 0;


    public ArrayCacheByTimestamp(object maxSixe = null) : base(maxSixe)
    {
    }

    public override void clear()
    {
        lock (this.cacheReadLock)
        {
            this.Clear();
            this.hashmap.Clear();
            this.sizeTracker.Clear();
            this.newUpdates = 0;
            this.publishItems();
            this.publishCounts();
        }
    }

    // owner side: freeze the consumed candle window for callers
    protected override void publishCounts()
    {
        this.allView = new Window(this.newUpdates, this.seqAll);
    }

    // Int64? for the same reason as ArrayCache.getLimit: callDynamically feeds the generated
    // Int64? `limitVar` shadows, so every path hands back an Int64 box or null.
    public override Int64? getLimit(object symbol, Int64? limit2)
    {
        lock (this.cacheReadLock)
        {
            return _getLimit(symbol, limit2);
        }
    }

    private Int64? _getLimit(object symbol, Int64? limit2)
    {
        this.publishConsumeAll(this.seqAll);
        if (limit2 == null)
        {
            return this.allView.count;
        }
        return Math.Min((Int64)this.allView.count, limit2.Value);
    }

    public override void append(object item)
    {
        lock (this.cacheReadLock)
        {
            _append(item);
        }
    }
    private void _append(object item)
    {
        var firstValue = Exchange.SafeString(item, 0);
        object reference = null;
        if (this.hashmap.TryGetValue(firstValue, out reference))
        {
            // TS mutates the candle that is already cached so that consumers holding
            // a reference to it observe the update; only fall back to swapping the
            // slot when the row cannot be merged field-wise. The position is kept
            // either way, and the hashmap keeps pointing at the live object.
            if (!mergeInto(reference, item))
            {
                var index = this.IndexOf(reference);
                if (index >= 0)
                {
                    this[index] = item;
                }
                else
                {
                    this.Add(item);
                }
                this.hashmap[firstValue] = item;
            }
        }
        else
        {
            this.hashmap[firstValue] = item;
            // this used to read this[0] and drop the hashmap key without ever
            // removing the row, so the OHLCV cache grew without bound: Count
            // overshot maxSize once and the `== maxSize` test never matched again.
            while (this.isBounded && (this.Count >= this.maxSize))
            {
                var deletedReference = this[0];
                this.RemoveAt(0);
                this.hashmap.Remove(Exchange.SafeString(deletedReference, 0));
            }
            this.Add(item);
        }

        if (this.shouldResetAll())
        {
            this.sizeTracker.Clear();
        }
        this.sizeTracker.Add(firstValue);
        this.newUpdates = this.sizeTracker.Count;
        this.bumpSeq("timestamp");
        this.publishItems();
        this.publishCounts();
    }
}


public class ArrayCacheBySymbolById : ArrayCache
{
    public string keyField = "symbol"; // first nesting level (overridden by ArrayCacheByOutcomeById)
    // public Deque<int> index = new Queue<int>();
    public ArrayCacheBySymbolById(object maxSixe = null) : base(maxSixe)
    {
        this.nestedNewUpdatesBySymbol = true;
    }

    public override void append(object item)
    {
        lock (this.cacheReadLock)
        {
            _append(item);
        }
    }

    private void _append(object item)
    {
        var itemSymbol = Exchange.SafeString(item, this.keyField);
        var itemId = Exchange.SafeString(item, "id");
        object byIdValue = null;
        var byId = (this.hashmap.TryGetValue(itemSymbol, out byIdValue)) ? byIdValue as Dictionary<string, object> : null;
        if (byId == null)
        {
            byId = new Dictionary<string, object>();
        }
        this.hashmap[itemSymbol] = byId;
        object reference = null;
        if (byId.TryGetValue(itemId, out reference))
        {
            // copy the incoming fields onto the *stored* order rather than rebinding
            // a local, so the object in the list and in the hashmap is the one that
            // actually gets updated
            if (mergeInto(reference, item))
            {
                item = reference;
            }
            else
            {
                byId[itemId] = item;
            }
            // match on both the key field (e.g. symbol) and id - different symbols can
            // share an order id (binance uses per-symbol id sequences), and matching on
            // id alone would remove the wrong row, see ccxt/ccxt#26092
            var indexInt = this.FindIndex(x => (cacheStringKey(x, "id") == itemId) && (cacheStringKey(x, this.keyField) == itemSymbol));
            // move the order to the end of the array
            if (indexInt >= 0)
            {
                this.RemoveAt(indexInt);
            }
        }
        else
        {
            byId[itemId] = item;
        }

        while (this.isBounded && (this.Count >= this.maxSize))
        {
            var first = this[0];
            this.RemoveAt(0);
            var deletedSymbol = Exchange.SafeString(first, this.keyField);
            var deletedId = Exchange.SafeString(first, "id");
            object deletedBucketValue = null;
            if (this.hashmap.TryGetValue(deletedSymbol, out deletedBucketValue))
            {
                var secondHashMap = deletedBucketValue as Dictionary<string, object>;
                if (secondHashMap != null)
                {
                    secondHashMap.Remove(deletedId);
                    // drop the outer entry too once its last id is gone, otherwise the
                    // symbol keys accumulate forever on a long lived orders stream
                    if (secondHashMap.Count == 0)
                    {
                        this.hashmap.Remove(deletedSymbol);
                    }
                }
            }
            // the evicted id also leaves both seen scopes so single-scope pollers
            // stay bounded - the counts mean distinct ids within the retained window
            HashSet<object> evictedSymbolSeen = null;
            if (this.seenUpdatesBySymbol.TryGetValue(deletedSymbol, out evictedSymbolSeen) && evictedSymbolSeen.Remove(deletedId))
            {
                this.newUpdatesBySymbol[deletedSymbol] = this.newUpdatesBySymbol[deletedSymbol] - 1;
                if (evictedSymbolSeen.Count == 0)
                {
                    this.seenUpdatesBySymbol.Remove(deletedSymbol);
                }
            }
            HashSet<object> evictedAllSeen = null;
            if (this.seenUpdatesAll.TryGetValue(deletedSymbol, out evictedAllSeen) && evictedAllSeen.Remove(deletedId))
            {
                this.allNewUpdates = this.allNewUpdates - 1;
                if (evictedAllSeen.Count == 0)
                {
                    this.seenUpdatesAll.Remove(deletedSymbol);
                }
            }
        }
        this.Add(item);

        if (this.shouldResetAll())
        {
            // the global poll consumes only the global scope: the symbol-scoped
            // seen sets and counts belong to the symbol consumers
            this.allNewUpdates = 0;
            this.seenUpdatesAll = new Dictionary<string, HashSet<object>>();
        }

        HashSet<object> idSet = null;
        if (!this.seenUpdatesBySymbol.TryGetValue(itemSymbol, out idSet))
        {
            idSet = new HashSet<object>();
            this.seenUpdatesBySymbol[itemSymbol] = idSet;
        }

        if (this.shouldResetSymbol(itemSymbol))
        {
            idSet.Clear();
        }

        // in case an exchange updates the same order id twice
        idSet.Add(itemId);
        this.newUpdatesBySymbol[itemSymbol] = idSet.Count;
        // the global scope keeps its own seen sets: the symbol-scoped poll clears
        // the symbol set, and deriving the global count from that set double-counts
        // an id that updates again after a symbol poll
        HashSet<object> allIdSet = null;
        if (!this.seenUpdatesAll.TryGetValue(itemSymbol, out allIdSet))
        {
            allIdSet = new HashSet<object>();
            this.seenUpdatesAll[itemSymbol] = allIdSet;
        }
        var beforeAllLength = allIdSet.Count;
        allIdSet.Add(itemId);
        var afterAllLength = allIdSet.Count;
        var defaultAllNewUpdates = this.allNewUpdates;
        this.allNewUpdates = defaultAllNewUpdates + (afterAllLength - beforeAllLength);
        this.bumpSeq(itemSymbol);
        this.publishItems();
        this.publishCounts();
    }
}

public class ArrayCacheByOutcomeById : ArrayCacheBySymbolById
{
    public ArrayCacheByOutcomeById(object maxSixe = null) : base(maxSixe)
    {
        this.keyField = "outcome";
    }
}

public class ArrayCacheBySymbolBySide : ArrayCache
{
    // NOTE: no eviction here on purpose - the TS ArrayCacheBySymbolBySide takes no
    // maxSize at all and never trims. The parameter is kept only so the 55 existing
    // call sites keep compiling; it is intentionally not enforced.
    public ArrayCacheBySymbolBySide(int? maxSixe = null) : base(maxSixe)
    {
        this.nestedNewUpdatesBySymbol = true;
    }

    public override void append(object item)
    {
        lock (this.cacheReadLock)
        {
            _append(item);
        }
    }

    private void _append(object item)
    {
        var itemSymbol = Exchange.SafeString(item, "symbol");
        var itemSide = Exchange.SafeString(item, "side");
        object bySideValue = null;
        var bySide = (this.hashmap.TryGetValue(itemSymbol, out bySideValue)) ? bySideValue as Dictionary<string, object> : null;
        if (bySide == null)
        {
            bySide = new Dictionary<string, object>();
        }
        this.hashmap[itemSymbol] = bySide;
        object reference = null;
        if (bySide.TryGetValue(itemSide, out reference))
        {
            if (mergeInto(reference, item))
            {
                item = reference;
            }
            else
            {
                bySide[itemSide] = item;
            }
            var indexInt = this.FindIndex(x => cacheStringKey(x, "symbol") == itemSymbol && cacheStringKey(x, "side") == itemSide);
            // move to the end
            if (indexInt >= 0)
            {
                this.RemoveAt(indexInt);
            }
        }
        else
        {
            bySide[itemSide] = item;
        }
        this.Add(item);

        if (this.shouldResetAll())
        {
            // the global poll consumes only the global scope: the symbol-scoped
            // seen sets and counts belong to the symbol consumers
            this.allNewUpdates = 0;
            this.seenUpdatesAll = new Dictionary<string, HashSet<object>>();
        }

        HashSet<object> sideSet = null;
        if (!this.seenUpdatesBySymbol.TryGetValue(itemSymbol, out sideSet))
        {
            sideSet = new HashSet<object>();
            this.seenUpdatesBySymbol[itemSymbol] = sideSet;
        }

        if (this.shouldResetSymbol(itemSymbol))
        {
            sideSet.Clear();
        }

        sideSet.Add(itemSide);
        this.newUpdatesBySymbol[itemSymbol] = sideSet.Count;
        // independent global-scope memory, see ArrayCacheBySymbolById.append
        HashSet<object> allSideSet = null;
        if (!this.seenUpdatesAll.TryGetValue(itemSymbol, out allSideSet))
        {
            allSideSet = new HashSet<object>();
            this.seenUpdatesAll[itemSymbol] = allSideSet;
        }
        var beforeAllLength = allSideSet.Count;
        allSideSet.Add(itemSide);
        var afterAllLength = allSideSet.Count;
        var defaultAllNewUpdates = this.allNewUpdates;
        this.allNewUpdates = defaultAllNewUpdates + (afterAllLength - beforeAllLength);
        this.bumpSeq(itemSymbol);
        this.publishItems();
        this.publishCounts();
    }
}

public class ArrayCache<T> : SlimConcurrentList<T>
{
    public int? maxSize;
    private readonly struct Window
    {
        public readonly int count;
        public readonly long seq;
        public Window(int count, long seq)
        {
            this.count = count;
            this.seq = seq;
        }
    }
    private Dictionary<string, long> consumedSeq = new Dictionary<string, long>();
    private long consumedAllSeq;
    private Dictionary<string, long> honouredSeq = new Dictionary<string, long>();
    private long honouredAllSeq;
    private Dictionary<string, long> seqBySymbol = new Dictionary<string, long>();
    private long seqAll;
    private Dictionary<string, Window> countsView = new Dictionary<string, Window>();
    private Window allView = new Window(0, 0);
    private Dictionary<string, int> newUpdatesBySymbol = new Dictionary<string, int>();
    private int allNewUpdates;

    public ArrayCache(object maxCapacity = null) : base()
    {
        this.maxSize = (maxCapacity == null) ? null : Convert.ToInt32(maxCapacity);
    }

    private bool isBounded
    {
        get { return (this.maxSize != null) && (this.maxSize != 0); }
    }

    private void publishConsume(string symbol, long seq)
    {
        var next = new Dictionary<string, long>(this.consumedSeq);
        next[symbol] = seq;
        this.consumedSeq = next;
    }

    private bool shouldResetSymbol(string symbol)
    {
        if (!this.consumedSeq.TryGetValue(symbol, out long wanted))
            return false;
        this.honouredSeq.TryGetValue(symbol, out long honoured);
        if (wanted <= honoured)
            return false;
        this.honouredSeq[symbol] = wanted;
        return true;
    }

    private bool shouldResetAll()
    {
        if (this.consumedAllSeq <= this.honouredAllSeq)
            return false;
        this.honouredAllSeq = this.consumedAllSeq;
        return true;
    }

    private void bumpSeq(string symbol)
    {
        this.seqBySymbol.TryGetValue(symbol, out long next);
        this.seqBySymbol[symbol] = next + 1;
        this.seqAll += 1;
    }

    private void publishCounts()
    {
        var view = new Dictionary<string, Window>(this.newUpdatesBySymbol.Count);
        foreach (var pair in this.newUpdatesBySymbol)
        {
            this.seqBySymbol.TryGetValue(pair.Key, out long seq);
            view[pair.Key] = new Window(pair.Value, seq);
        }
        this.countsView = view;
        this.allView = new Window(this.allNewUpdates, this.seqAll);
    }

    public void clear()
    {
        this.Clear();
        this.newUpdatesBySymbol.Clear();
        this.allNewUpdates = 0;
        this.Publish();
        this.publishCounts();
    }

    public Int64? getLimit(object symbol2, Int64? limit2)
    {
        int? newUpdatesValue = null;
        if (symbol2 == null)
        {
            var all = this.allView;
            newUpdatesValue = all.count;
            this.consumedAllSeq = all.seq;
        }
        else
        {
            var symbol = symbol2.ToString();
            if (this.countsView.TryGetValue(symbol, out Window window))
            {
                newUpdatesValue = window.count;
            }
            this.publishConsume(symbol, window.seq);
        }
        if (newUpdatesValue == null)
            return limit2;
        if (limit2 != null)
            return Math.Min((Int64)newUpdatesValue.Value, limit2.Value);
        return newUpdatesValue;
    }

    public void append(T item)
    {
        while (this.isBounded && (this.Count >= this.maxSize))
        {
            this.RemoveAt(0);
        }
        this.Add(item);
        if (this.shouldResetAll())
        {
            this.allNewUpdates = 0;
        }
        var itemSymbol = Exchange.SafeString(item, "symbol");
        if (itemSymbol != null)
        {
            if (this.shouldResetSymbol(itemSymbol))
            {
                this.newUpdatesBySymbol[itemSymbol] = 0;
            }
            int previousUpdates = 0;
            this.newUpdatesBySymbol.TryGetValue(itemSymbol, out previousUpdates);
            this.newUpdatesBySymbol[itemSymbol] = previousUpdates + 1;
            this.bumpSeq(itemSymbol);
        }
        else
        {
            this.seqAll += 1;
        }
        this.allNewUpdates = this.allNewUpdates + 1;
        this.Publish();
        this.publishCounts();
    }

}
// }
