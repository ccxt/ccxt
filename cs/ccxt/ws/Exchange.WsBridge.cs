namespace ccxt;

using System.Net.WebSockets;
using System.Collections.Concurrent;
using System.Collections.Generic;

public partial class BaseExchange
{

    private Dictionary<string, long[]> wsBackoffState = new Dictionary<string, long[]>();

    // a store of a fresh dictionary into a ws cache keeps the cache concurrent
    private IDictionary<string, object> wrapWsCache(IDictionary<string, object> value)
    {
        if (value == null || value is ConcurrentDictionary<string, object>)
        {
            return value;
        }
        return new ConcurrentDictionary<string, object>(value);
    }

    private IDictionary<string, IDictionary<string, object>> wrapWsCache(IDictionary<string, IDictionary<string, object>> value)
    {
        if (value == null || value is ConcurrentDictionary<string, IDictionary<string, object>>)
        {
            return value;
        }
        return new ConcurrentDictionary<string, IDictionary<string, object>>(value);
    }

    // safeDict on a typed-row cache: the row itself (a stored row is never an empty-string box)
    public IDictionary<string, object> safeDict(IDictionary<string, IDictionary<string, object>> rows, object key, object defaultValue = null)
    {
        IDictionary<string, object> row = null;
        return (rows != null && key != null && rows.TryGetValue(key.ToString(), out row) && row != null) ? row : defaultValue as IDictionary<string, object>;
    }

    // exponential reconnect backoff with rng-free jitter, mirrors ts/src/base/Exchange.ts
    // calculateWsBackoffDelay, see https://github.com/ccxt/ccxt/issues/23525
    public int calculateWsBackoffDelay(string url)
    {
        lock (this.wsBackoffState)
        {
            return this.calculateWsBackoffDelayOwned(url);
        }
    }

    private int calculateWsBackoffDelayOwned(string url)
    {
        var wsOptions = this.safeDict(this.options, "ws", new Dictionary<string, object>());
        var backoff = this.safeDict(wsOptions, "backoff", new Dictionary<string, object>());
        var baseDelay = this.safeInteger(backoff, "base", 1000) ?? 1000;
        var factor = this.safeInteger(backoff, "factor", 2) ?? 2;
        var maxDelay = this.safeInteger(backoff, "max", 60000) ?? 60000;
        var stableAfter = this.safeInteger(backoff, "stableAfter", 30000) ?? 30000;
        var now = this.milliseconds();
        // the caller holds the wsBackoffState lock
        long attempts = 0;
        long lastAttempt = 0;
        if (this.wsBackoffState.TryGetValue(url, out var history))
        {
            attempts = history[0];
            lastAttempt = history[1];
        }
        if ((lastAttempt > 0) && ((now - lastAttempt) > stableAfter))
        {
            attempts = 0; // the previous connection was healthy long enough, start fresh
        }
        this.wsBackoffState[url] = new long[] { attempts + 1, now };
        if (attempts == 0)
        {
            return 0; // first dial or recovered, connect immediately
        }
        var delay = baseDelay;
        var capped = Math.Min(attempts, 20); // overflow guard
        for (long i = 1; i < capped; i++)
        {
            delay = delay * factor;
        }
        var jitterMillis = now % 1000; // rng-free jitter
        var jittered = (long)(delay * (0.8 + (jitterMillis / 2500.0))); // 0.8x .. 1.2x
        return (int)Math.Min(jittered, maxDelay); // the ceiling holds regardless of jitter
    }

    public ConcurrentDictionary<string, WebSocketClient> clients = new ConcurrentDictionary<string, WebSocketClient>();
    public static ClientWebSocket ws = null;

    public ccxt.pro.OrderBook orderBook(object snapshot = null, object depth = null)
    {
        var book = new ccxt.pro.OrderBook(snapshot, depth);
        return book;
    }

    public ccxt.pro.IndexedOrderBook indexedOrderBook(object snapshot = null, object depth = null)
    {
        var book = new ccxt.pro.IndexedOrderBook(snapshot, depth);
        return book;
    }

    public ccxt.pro.CountedOrderBook countedOrderBook(object snapshot = null, object depth = null)
    {
        var book = new ccxt.pro.CountedOrderBook(snapshot, depth);
        return book;
    }

    // Typed reads of this.orderbooks. Every value stored into the map is constructed by
    // orderBook() / indexedOrderBook() / countedOrderBook() (or read back from the same
    // map), so a returned slot always holds a ccxt.pro.IOrderBook — the ws transpiler
    // rewrites `this.safeValue(this.orderbooks, symbol)` and `this.orderbooks[symbol]`
    // to these so generated locals can name the type without changing the box.
    public ccxt.pro.IOrderBook getOrderBook(IDictionary<string, object> orderbooks, object key)
    {
        return (orderbooks != null && key is string symbol && orderbooks.TryGetValue(symbol, out var book)) ? book as ccxt.pro.IOrderBook : null;
    }

    public ccxt.pro.IOrderBook safeOrderBook(object orderbooks, object key, object defaultValue = null)
    {
        return safeValueN(orderbooks, new List<object> { key }, defaultValue) as ccxt.pro.IOrderBook;
    }

    public virtual void onClose(WebSocketClient client, object error = null)
    {
        if (client.error == null)
        {
            // server disconnected a working connection. unregister first: reset
            // runs the callers' continuations inline, and a caller retrying from
            // its catch must get a fresh client from exchange.client(url), not
            // this one, which nothing would ever settle again
            this.CleanupClients(client, error);
            client.reset(error ?? new NetworkError("connection closed by remote server"));
        }
    }

    public virtual void onError(WebSocketClient client, object error = null)
    {
        this.CleanupClients(client, error);
    }

    private protected void CleanupClients(WebSocketClient client, object error = null)
    {
        // detach the client that errored, by reference: a reconnect may have
        // installed a healthy replacement under the same url in the meantime.
        // runs before the client rejects its futures (see WebSocketClient.onError
        // and onClose above), so a caller's inline retry never gets it back.
        // see https://github.com/ccxt/ccxt/issues/30463
        ((ICollection<KeyValuePair<string, WebSocketClient>>)this.clients)
            .Remove(new KeyValuePair<string, WebSocketClient>(client.url, client));
    }

    public virtual void handleMessage(WebSocketClient client, IDictionary<string, object> messageContent)
    {
        // Console.WriteLine("handleMessage");
        // Console.WriteLine(messageContent);
    }

    // a venue overrides the handler that takes the frame shape it receives, see routeMessage
    public virtual void handleTextMessage(WebSocketClient client, string messageContent)
    {
    }

    public virtual void handleListMessage(WebSocketClient client, IList<object> messageContent)
    {
    }

    public virtual void handleBinaryMessage(WebSocketClient client, object messageContent)
    {
    }

    // hands a parsed frame to the handler that takes its shape: text, json array, raw bytes or json object
    private void routeMessage(WebSocketClient client, object messageContent)
    {
        if (messageContent is string textContent)
        {
            handleTextMessage(client, textContent);
        }
        else if (messageContent is IList<object> listContent)
        {
            handleListMessage(client, listContent);
        }
        else if (messageContent is byte[])
        {
            handleBinaryMessage(client, messageContent);
        }
        else
        {
            handleMessage(client, messageContent as IDictionary<string, object>);
        }
    }

    public virtual object ping(WebSocketClient client)
    {
        // Console.WriteLine("ping");
        return null;
    }

    public WebSocketClient client(object url2)
    {
        var url = url2.ToString();
        var result = this.checkWsProxySettings() as List<object>;
        string proxy = (result != null) ? (result[0] ?? result[1] ?? result[2])?.ToString() : null;
        return this.clients.GetOrAdd(url, (url) =>
        {
            IDictionary<string, object> ws = this.safeDict(this.options, "ws", new Dictionary<string, object>() { });
            var wsOptions = this.safeValue(ws, "options", new Dictionary<string, object>() { });
            wsOptions = this.deepExtend(this.streaming, wsOptions);
            var keepAliveValue = this.safeInteger(wsOptions, "keepAlive", 30000) ?? 30000;
            var keepAlive = keepAliveValue;
            var decompressBinary = this.safeBool(this.options, "decompressBinary", true) as bool? ?? true;
            // only hand the client a ping delegate when the exchange overrides ping(); a null
            // delegate tells the client to rely on the runtime keepalive instead
            var pingMethod = this.GetType().GetMethod("ping", new Type[] { typeof(WebSocketClient) });
            var hasCustomPing = pingMethod != null && pingMethod.DeclaringType != typeof(BaseExchange) && pingMethod.DeclaringType != typeof(Exchange);
            WebSocketClient.pingDelegate pingHandler = hasCustomPing ? (c) => ping(c) : null;
            var client = new WebSocketClient(url, proxy,
                (c, message) => routeMessage(c, message),
                pingHandler,
                (c, error) => onClose(c, error),
                (c, error) =>
                {
                    // an override of onError (a venue's or a user's) may throw before
                    // it reaches base.onError: unregister the errored client anyway,
                    // or every later watch call reuses it and fails with its old
                    // error instead of reconnecting. removal is by reference, so the
                    // second pass after a base.onError that already ran is a no-op
                    try
                    {
                        onError(c, error);
                    }
                    finally
                    {
                        CleanupClients(c, error);
                    }
                },
                this.verbose, keepAlive, decompressBinary, this.validateServerSsl);

            var wsHeaders = this.safeValue(wsOptions, "headers", new Dictionary<string, object>() { });
            // iterate through headers
            if (wsHeaders != null)
            {
                var headers = wsHeaders as Dictionary<string, object>;
                foreach (var key in headers.Keys)
                {
                    client.webSocket.Options.SetRequestHeader(key, headers[key].ToString());
                }
            }

            var wsCookies = this.safeDict(ws, "cookies", new Dictionary<string, object>() { }) as Dictionary<string, object>;
            if (wsCookies != null && wsCookies.Count > 0)
            {
                var cookieString = string.Join("; ", wsCookies.Select(kvp => $"{kvp.Key}={kvp.Value}"));
                client.webSocket.Options.SetRequestHeader("Cookie", cookieString);
            }

            return client;
        });
    }

    public virtual async Task sendWsMessage(string url, IDictionary<string, object> message)
    {
        var client = this.client(url);
        var backoffDelay = client.startedConnecting ? 0 : this.calculateWsBackoffDelay(url);
        await client.connect(backoffDelay);
        await client.send(message);
    }

    public async Task<object> watch(object url2, object messageHash2, object message = null, object subscribeHash2 = null, object subscription = null)
    {
        var url = url2.ToString();
        var messageHash = messageHash2.ToString();
        var subscribeHash = subscribeHash2?.ToString();
        var client = this.client(url);
        var backoffDelay = 0;

        Future existingFuture = null;
        // one hand-off: an already pending future is answered without touching the
        // client's table, a missing one is attached below
        if (subscribeHash == null)
        {
            existingFuture = client.getFuture(messageHash);
        }
        if (existingFuture != null)
        {
            return await existingFuture;
        }
        var future = client.future(messageHash);
        // TryGetValue followed by TryAdd is not atomic and dotnet runs watch calls on
        // real threads, so two concurrent calls for the same hash could both observe a
        // missing subscription and both send, duplicating subscribe messages upstream,
        // see https://github.com/ccxt/ccxt/issues/23490 - claim the hash atomically
        // like watchMultiple already does and send only when this call won the claim,
        // js stores null subscribe hashes under a literal undefined key, mirror that
        var subscriptionClaimKey = subscribeHash ?? "undefined";
        // the client owns the claim table: it answers which keys this call won, and
        // the release below hands the same key back
        bool subscriptionClaimed = client.claimSubscriptions(new List<string> { subscriptionClaimKey }, subscription).Count > 0;
        if (!client.startedConnecting)
        {
            // count real dials only, see https://github.com/ccxt/ccxt/pull/29627
            backoffDelay = this.calculateWsBackoffDelay(url);
        }
        var connected = client.connect(backoffDelay);
        if (subscriptionClaimed)
        {
            await connected;
            if (message != null)
            {
                try
                {
                    await client.send(message);
                }
                catch (Exception ex)
                {
                    client.releaseSubscriptions(new List<string> { subscriptionClaimKey });
                    future.reject(ex);
                    // future.SetException(ex); check this out
                }

            }
        }
        return await future;
    }

    // the generator proves T from every resolve that can meet the watched hash
    public async Task<T> watch<T>(object url2, object messageHash2, object message = null, object subscribeHash2 = null, object subscription = null)
    {
        return (T)(await this.watch(url2, messageHash2, message, subscribeHash2, subscription));
    }

    // the generator proves T from the TypeScript cache annotation of the caller
    public async Task<T> watchMultiple<T>(object url2, object messageHashes2, object message = null, object subscribeHashes2 = null, object subscription = null)
    {
        return (T)(await this.watchMultiple(url2, messageHashes2, message, subscribeHashes2, subscription));
    }

    public async Task<object> watchMultiple(object url2, object messageHashes2, object message = null, object subscribeHashes2 = null, object subscription = null)
    {
        var url = url2.ToString();
        // the hashes can arrive as List<object> or as a typed List<string>
        var messageHashes = (messageHashes2 as System.Collections.IEnumerable).Cast<object>().Select(obj => obj.ToString()).ToList();
        // subscribeHashes is optional (e.g. the subscribe messages were already sent by the caller)
        var subscribeHashes = (subscribeHashes2 as System.Collections.IEnumerable)?.Cast<object>().Select(obj => obj.ToString()).ToList();

        var client = this.client(url);

        var future = Future.race(messageHashes.Select(subHash => client.future(subHash)).ToArray());

        var missingSubscriptions = new List<string>();

        if (subscribeHashes != null)
        {
            // one hand-off for the whole batch: the client answers the keys this
            // call won, so a second watch on an already-claimed hash sends nothing
            missingSubscriptions = client.claimSubscriptions(subscribeHashes, subscription);
        }

        var backoffDelay2 = 0;
        if (!client.startedConnecting)
        {
            // count real dials only, see https://github.com/ccxt/ccxt/pull/29627
            backoffDelay2 = this.calculateWsBackoffDelay(url);
        }
        var connected = client.connect(backoffDelay2);

        if (subscribeHashes == null || missingSubscriptions.Count > 0)
        {
            await connected;
            if (message != null)
            {
                try
                {
                    await client.send(message);
                }
                catch (Exception ex)
                {
                    client.releaseSubscriptions(missingSubscriptions);
                    future.reject(ex); // check this out
                }
            }
        }

        return await future;
    }
}

public partial class Exchange
{
    public async virtual Task loadOrderBook(WebSocketClient client, object messageHash, object symbol, Int64? limit = null, IDictionary<string, object> parameters = null)
    {
        parameters ??= new Dictionary<string, object>();
        if (!(this.orderbooks != null && symbol is string symbolKey && this.orderbooks.ContainsKey(symbolKey)))
        {
            (client).reject(new ExchangeError(this.id + " loadOrderBook() orderbook is not initiated"), messageHash);
            return;
        }
        Int64? maxRetries = this.handleOptionInteger("watchOrderBook", "snapshotMaxRetries", 3);
        Int64 maxTries = maxRetries ?? 3;
        int tries = 0;
        Exception error = null;
        try
        {
            var stored = this.getOrderBook(this.orderbooks, symbol);
            while (tries < maxTries)
            {
                var cache = stored.cache;
                Dictionary<string, object> orderBook = ccxt.BaseExchange.FromOrderBook(await this.FetchRestOrderBookSafe(symbol, limit, parameters));
                object indexValue = this.getCacheIndex(orderBook, cache);
                Int64 index = indexValue == null ? -1 : Convert.ToInt64(indexValue);
                if (index >= 0)
                {
                    stored.reset(orderBook);
                    this.handleBookDeltas(stored, (IList<object>)arraySlice(cache, index));
                    stored.cache.Clear();
                    client.resolve(stored, messageHash);
                    return;
                }
                tries++;
            }
            error = new ExchangeError(this.id + " nonce is behind the cache after " + ((object)maxRetries).ToString() + " tries.");
        }
        catch (Exception e)
        {
            error = e;
        }
        (client).reject(error, messageHash);
        // close the dropped connection, otherwise its receive and ping loops keep running
        // (Close() sets client.error itself, so onClose skips it)
        _ = client.Close();
        this.CleanupClients(client, error);
        ((System.Collections.Generic.IDictionary<string, object>)this.orderbooks)[(string)symbol] = this.orderBook();
    }
}
