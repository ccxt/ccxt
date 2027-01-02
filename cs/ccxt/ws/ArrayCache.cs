using ccxt;
namespace ccxt.pro;

public abstract class BaseCache : SlimConcurrentList<object>
{
    public abstract Int64? getLimit(object symbol, Int64? limit);

    public abstract void append(object item);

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
    // below has exactly one writer, so no lock is needed to keep them consistent.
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

    protected long bumpSymbolSeq(string symbol)
    {
        long next;
        this.seqBySymbol.TryGetValue(symbol, out next);
        next += 1;
        this.seqBySymbol[symbol] = next;
        return next;
    }

    protected long bumpSeq(string symbol)
    {
        var next = this.bumpSymbolSeq(symbol);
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
        if (field != null && item != null && item.GetType() == typeof(Dictionary<string, object>))
        {
            var row = (Dictionary<string, object>)item;
            if (!row.TryGetValue(field, out var value) || value == null)
            {
                return null;
            }
            if (value is string text)
            {
                return text.Length > 0 ? text : null;
            }
            return Exchange.SafeStringValue(value);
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
        if (reference.GetType() == typeof(Dictionary<string, object>) && item.GetType() == typeof(Dictionary<string, object>))
        {
            var referenceMap = (Dictionary<string, object>)reference;
            var itemMap = (Dictionary<string, object>)item;
            foreach (var pair in itemMap)
            {
                referenceMap[pair.Key] = pair.Value;
            }
            return true;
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
        this.Clear();
        this.publishItems();
        this.publishCounts();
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
        this.Clear();
        this.hashmap.Clear();
        this.newUpdatesBySymbol.Clear();
        this.seenUpdatesBySymbol.Clear();
        this.seenUpdatesAll.Clear();
        this.allNewUpdates = 0;
        this.publishItems();
        this.publishCounts();
    }

    // owner side: freeze the per-symbol windows for callers
    protected void publishSymbolCounts()
    {
        var view = new Dictionary<string, Window>(this.newUpdatesBySymbol.Count);
        foreach (var pair in this.newUpdatesBySymbol)
        {
            view[pair.Key] = new Window(pair.Value, this.seqOf(pair.Key));
        }
        this.countsView = view;
    }

    protected override void publishCounts()
    {
        this.publishSymbolCounts();
        this.allView = new Window(this.allNewUpdates, this.seqAll);
    }

    // Int64? (not object/int): the generated `limitVar` shadows receive this through
    // callDynamically and are declared Int64? -- every path must hand back an Int64 box or null,
    // and ToInt64Arg normalises the incoming object without turning a null limit into 0.
    public override Int64? getLimit(object symbol2, Int64? limit2)
    {
        return _getLimit(symbol2, limit2);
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
        _append(item);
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
            this.seenUpdatesAll.Clear();
        }

        var itemSymbol = cacheStringKey(item, "symbol");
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

    protected int findKeyedRowIndex(object reference, string primaryField, string primaryKey, string secondaryField, string secondaryKey)
    {
        int last = this.Count - 1;
        if (reference != null)
        {
            // Scan inward from both ends so newest and oldest updates resolve in O(1).
            for (int hi = last, lo = 0; hi >= lo; hi--, lo++)
            {
                if (object.ReferenceEquals(this[hi], reference))
                {
                    return hi;
                }
                if (hi > lo && object.ReferenceEquals(this[lo], reference))
                {
                    return lo;
                }
            }
        }
        // Fallback when hashmap points to an externally replaced object.
        for (int i = 0; i <= last; i++)
        {
            var row = this[i];
            if (cacheStringKey(row, secondaryField) == secondaryKey && cacheStringKey(row, primaryField) == primaryKey)
            {
                return i;
            }
        }
        return -1;
    }

    protected void evictKeyedToCapacity(string primaryField, string secondaryField, ref bool evictedSymbolScope, ref bool evictedAllScope)
    {
        while (this.isBounded && (this.Count >= this.maxSize))
        {
            var first = this[0];
            this.RemoveAt(0);
            var deletedKey = cacheStringKey(first, primaryField);
            var deletedSubKey = cacheStringKey(first, secondaryField);
            object deletedBucketValue = null;
            if (this.hashmap.TryGetValue(deletedKey, out deletedBucketValue))
            {
                var secondHashMap = deletedBucketValue as Dictionary<string, object>;
                if (secondHashMap != null)
                {
                    secondHashMap.Remove(deletedSubKey);
                    // Drop empty outer buckets so short-lived keys do not accumulate.
                    if (secondHashMap.Count == 0)
                    {
                        this.hashmap.Remove(deletedKey);
                    }
                }
            }
            // Remove evicted keys from both seen scopes so counts reflect the retained window.
            HashSet<object> evictedSymbolSeen = null;
            if (this.seenUpdatesBySymbol.TryGetValue(deletedKey, out evictedSymbolSeen) && evictedSymbolSeen.Remove(deletedSubKey))
            {
                this.newUpdatesBySymbol[deletedKey] = this.newUpdatesBySymbol[deletedKey] - 1;
                evictedSymbolScope = true;
                if (evictedSymbolSeen.Count == 0)
                {
                    this.seenUpdatesBySymbol.Remove(deletedKey);
                }
            }
            HashSet<object> evictedAllSeen = null;
            if (this.seenUpdatesAll.TryGetValue(deletedKey, out evictedAllSeen) && evictedAllSeen.Remove(deletedSubKey))
            {
                this.allNewUpdates = this.allNewUpdates - 1;
                evictedAllScope = true;
                if (evictedAllSeen.Count == 0)
                {
                    this.seenUpdatesAll.Remove(deletedKey);
                }
            }
        }
    }

    protected void appendKeyed(object item, string primaryField, string secondaryField, bool enforceMaxSize)
    {
        var itemKey = cacheStringKey(item, primaryField);
        var itemSubKey = cacheStringKey(item, secondaryField);
        object bucketValue = null;
        var bucket = (this.hashmap.TryGetValue(itemKey, out bucketValue)) ? bucketValue as Dictionary<string, object> : null;
        if (bucket == null)
        {
            bucket = new Dictionary<string, object>();
            this.hashmap[itemKey] = bucket;
        }

        bool itemsChanged = true;
        bool evictedSymbolScope = false;
        bool evictedAllScope = false;
        object reference = null;
        if (bucket.TryGetValue(itemSubKey, out reference))
        {
            bool merged = mergeInto(reference, item);
            if (merged)
            {
                item = reference;
            }
            else
            {
                bucket[itemSubKey] = item;
            }

            int index = this.findKeyedRowIndex(reference, primaryField, itemKey, secondaryField, itemSubKey);
            if (index >= 0)
            {
                int last = this.Count - 1;
                if (index == last)
                {
                    if (!merged)
                    {
                        this[last] = item;
                    }
                    else
                    {
                        // Keep the current published array when slot order and references are unchanged.
                        var published = this.Published;
                        itemsChanged = (published.Length != this.Count) || !object.ReferenceEquals(published[last], item);
                    }
                }
                else
                {
                    this.RemoveAt(index);
                    this.Add(item);
                }
            }
            else
            {
                // Stale hashmap entry with no backing row: insert with normal capacity enforcement.
                if (enforceMaxSize)
                {
                    this.evictKeyedToCapacity(primaryField, secondaryField, ref evictedSymbolScope, ref evictedAllScope);
                }
                this.Add(item);
            }
        }
        else
        {
            bucket[itemSubKey] = item;
            if (enforceMaxSize)
            {
                this.evictKeyedToCapacity(primaryField, secondaryField, ref evictedSymbolScope, ref evictedAllScope);
            }
            this.Add(item);
        }

        bool allChanged = evictedAllScope;
        if (this.shouldResetAll())
        {
            this.allNewUpdates = 0;
            this.seenUpdatesAll.Clear();
            allChanged = true;
        }

        HashSet<object> subKeySet = null;
        if (!this.seenUpdatesBySymbol.TryGetValue(itemKey, out subKeySet))
        {
            subKeySet = new HashSet<object>();
            this.seenUpdatesBySymbol[itemKey] = subKeySet;
        }

        bool symbolChanged = evictedSymbolScope;
        if (this.shouldResetSymbol(itemKey))
        {
            subKeySet.Clear();
            symbolChanged = true;
        }

        if (subKeySet.Add(itemSubKey))
        {
            this.newUpdatesBySymbol[itemKey] = subKeySet.Count;
            this.bumpSymbolSeq(itemKey);
            symbolChanged = true;
        }

        HashSet<object> allSubKeySet = null;
        if (!this.seenUpdatesAll.TryGetValue(itemKey, out allSubKeySet))
        {
            allSubKeySet = new HashSet<object>();
            this.seenUpdatesAll[itemKey] = allSubKeySet;
        }
        if (allSubKeySet.Add(itemSubKey))
        {
            this.allNewUpdates += 1;
            this.seqAll += 1;
            allChanged = true;
        }

        if (itemsChanged)
        {
            this.publishItems();
        }
        if (symbolChanged)
        {
            this.publishSymbolCounts();
        }
        if (allChanged)
        {
            this.allView = new Window(this.allNewUpdates, this.seqAll);
        }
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
        this.Clear();
        this.hashmap.Clear();
        this.sizeTracker.Clear();
        this.newUpdates = 0;
        this.publishItems();
        this.publishCounts();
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
        return _getLimit(symbol, limit2);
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
        _append(item);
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
    public ArrayCacheBySymbolById(object maxSixe = null) : base(maxSixe)
    {
        this.nestedNewUpdatesBySymbol = true;
    }

    public override void append(object item)
    {
        this.appendKeyed(item, this.keyField, "id", true);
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
    // maxSize is kept for existing call sites and is intentionally not enforced.
    public ArrayCacheBySymbolBySide(int? maxSixe = null) : base(maxSixe)
    {
        this.nestedNewUpdatesBySymbol = true;
    }

    public override void append(object item)
    {
        this.appendKeyed(item, "symbol", "side", false);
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
