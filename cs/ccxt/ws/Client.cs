using System.Text;

namespace ccxt;

using System;
using System.Buffers;
using System.Net.WebSockets;
using System.Collections;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.IO.Compression;
using System.Net;


public partial class BaseExchange
{
    public class WebSocketClient
    {
        public string url; // Replace with your WebSocket server URL
        public ClientWebSocket webSocket = new ClientWebSocket();

        // ---- single owner ----
        // futures / subscriptions / rejections / error / the connect latch are plain fields
        // touched by one owner loop only; settlements run on the caller, so the hand-off is it.
        private readonly Dictionary<string, Future> futuresState = new Dictionary<string, Future>();
        private readonly Dictionary<string, object> subscriptionsState = new Dictionary<string, object>();
        private readonly Dictionary<string, object> rejectionsState = new Dictionary<string, object>();
        private bool isConnectedState = false;
        private bool startedConnectingState = false;
        private object errorState = null;
        private Task connectTaskState = null;

        public OwnedTable<Future> futures;
        public OwnedTable<object> subscriptions;
        public OwnedTable<object> rejections;

        public bool verbose = false;

        public bool isConnected
        {
            get { lock (this.settleLock) { return this.isConnectedState; } }
            set { lock (this.settleLock) { this.isConnectedState = value; } }
        }

        public bool startedConnecting
        {
            get { lock (this.settleLock) { return this.startedConnectingState; } }
            set { lock (this.settleLock) { this.startedConnectingState = value; } }
        }

        // mirrors js Client.error: null while live, the terminal error once retired.
        public object error
        {
            get { lock (this.settleLock) { return this.errorState; } }
            set { lock (this.settleLock) { this.errorState = value; } }
        }

        private readonly CancellationTokenSource connectCancellation = new CancellationTokenSource();

        public TaskCompletionSource<bool> connected = null;

        public delegate void handleMessageDelegate(WebSocketClient client, object messageContent);

        public delegate void onCloseDelegate(WebSocketClient client, object error = null);

        public delegate void onErrorDelegate(WebSocketClient client, object error = null);

        public handleMessageDelegate handleMessage = null;

        public onCloseDelegate onClose = null;

        public onErrorDelegate onErrorCallback = null;

        public delegate object pingDelegate(WebSocketClient client);

        public pingDelegate ping = null;

        public object lastPong = null;

        public object keepAlive = 30000;

        public int maxPingPongMisses = 3;

        // true when the runtime itself sends PING frames and aborts the socket on a missing
        // PONG (.NET 9+ KeepAliveTimeout); the ping loop then leaves stale detection to it
        public bool runtimeDetectsStale = false;

        public Int64? connectionEstablished;

        public bool decompressBinary = true;

        public bool isMock = false; // static ws tests: transport is stubbed, sends are recorded

        public List<object> mockSentMessages = new List<object>(); // frames recorded in mock mode

        public WebSocketClient(string url, string proxy, handleMessageDelegate handleMessage, pingDelegate ping = null, onCloseDelegate onClose = null, onErrorDelegate onError = null, bool isVerbose = false, Int64 keepA = 30000, bool decompressBinary = true, bool validateServerSsl = true)
        {
            this.url = url;
            var tcs = new TaskCompletionSource<bool>();
            this.connected = tcs;
            this.ping = ping;
            this.handleMessage = handleMessage;
            this.verbose = isVerbose;
            this.onClose = onClose;
            this.onErrorCallback = onError;
            this.keepAlive = keepA;
            this.decompressBinary = decompressBinary;
            this.futures = new OwnedTable<Future>(this.futuresState, this.settleLock);
            this.subscriptions = new OwnedTable<object>(this.subscriptionsState, this.settleLock);
            this.rejections = new OwnedTable<object>(this.rejectionsState, this.settleLock);
            if (this.ping == null)
            {
                // the exchange has no application-level ping, so let the runtime keep the
                // connection alive. Options are only read at connect time, hence the constructor.
                // before .NET 9 this sends unsolicited PONG frames; on .NET 9+ KeepAliveTimeout
                // (not in netstandard, hence reflection) switches it to real PING frames and the
                // runtime aborts the socket itself when the PONG does not arrive in time
                var keepAliveSpan = TimeSpan.FromMilliseconds(Convert.ToInt64(this.keepAlive));
                this.webSocket.Options.KeepAliveInterval = keepAliveSpan;
                var keepAliveTimeoutProperty = this.webSocket.Options.GetType().GetProperty("KeepAliveTimeout");
                if (keepAliveTimeoutProperty != null && keepAliveTimeoutProperty.CanWrite)
                {
                    keepAliveTimeoutProperty.SetValue(this.webSocket.Options, keepAliveSpan);
                    this.runtimeDetectsStale = true;
                }
            }
            else
            {
                this.webSocket.Options.KeepAliveInterval = TimeSpan.Zero; // Disable unsolicited PONG. https://learn.microsoft.com/en-us/dotnet/fundamentals/networking/websockets?#compression
            }
            if (proxy != null)
            {
                var webProxy = new WebProxy(proxy);
                webSocket.Options.Proxy = webProxy;
            }
            if (!validateServerSsl)
            {
                System.Net.Security.RemoteCertificateValidationCallback acceptAll = (sender, certificate, chain, errors) => true;
#if NETSTANDARD2_0
                // the netstandard2.0 surface lacks the property, but .NET Core 2.1+ runtimes have it
                var callbackProperty = typeof(ClientWebSocketOptions).GetProperty("RemoteCertificateValidationCallback");
                if (callbackProperty == null)
                {
                    throw new NotSupported("validateServerSsl = false is not supported for websockets on this runtime");
                }
                callbackProperty.SetValue(webSocket.Options, acceptAll);
#else
                webSocket.Options.RemoteCertificateValidationCallback = acceptAll;
#endif
            }
        }

        // ---- settle state ----
        // per-client lock guards this client's settle state without contending across connections.
        private readonly object settleLock = new object();

        static WebSocketClient()
        {
            Task.Factory.StartNew(sendLoop, CancellationToken.None, TaskCreationOptions.LongRunning, TaskScheduler.Default);
        }

        // public face of the settle dictionaries: every member runs under the client's settle lock.
        // the js object shape is kept whole (generic and non-generic) so the generated tiers read it.
        public sealed class OwnedTable<TValue> : IDictionary<string, TValue>, System.Collections.IDictionary where TValue : class
        {
            private readonly Dictionary<string, TValue> state;
            private readonly object syncRoot;

            public OwnedTable(Dictionary<string, TValue> state, object syncRoot = null)
            {
                this.state = state;
                this.syncRoot = syncRoot ?? new object();
            }

            public TValue this[string key]
            {
                get { lock (this.syncRoot) { return this.state[key]; } }
                set { lock (this.syncRoot) { this.state[key] = value; } }
            }

            public ICollection<string> Keys
            {
                get { lock (this.syncRoot) { return new List<string>(this.state.Keys); } }
            }

            public ICollection<TValue> Values
            {
                get { lock (this.syncRoot) { return new List<TValue>(this.state.Values); } }
            }

            public int Count
            {
                get { lock (this.syncRoot) { return this.state.Count; } }
            }

            public bool IsReadOnly
            {
                get { return false; }
            }

            // concurrent-dictionary TryAdd semantics: false when the key is taken
            public bool TryAdd(string key, TValue value)
            {
                lock (this.syncRoot)
                {
                    if (this.state.ContainsKey(key))
                    {
                        return false;
                    }
                    this.state[key] = value;
                    return true;
                }
            }

            // remove-and-return in one step, so an absent key stays distinguishable
            // from a present key whose value is null
            public TValue take(string key)
            {
                lock (this.syncRoot)
                {
                    if (!this.state.TryGetValue(key, out TValue value))
                    {
                        return null;
                    }
                    this.state.Remove(key);
                    return value;
                }
            }

            public void Add(string key, TValue value)
            {
                lock (this.syncRoot)
                {
                    this.state.Add(key, value);
                }
            }

            public bool ContainsKey(string key)
            {
                lock (this.syncRoot)
                {
                    return this.state.ContainsKey(key);
                }
            }

            public bool Remove(string key)
            {
                lock (this.syncRoot)
                {
                    return this.state.Remove(key);
                }
            }

            public bool TryGetValue(string key, out TValue value)
            {
                lock (this.syncRoot)
                {
                    return this.state.TryGetValue(key, out value);
                }
            }

            public void Add(KeyValuePair<string, TValue> item)
            {
                this.Add(item.Key, item.Value);
            }

            public bool Contains(KeyValuePair<string, TValue> item)
            {
                return this.ContainsKey(item.Key);
            }

            public void CopyTo(KeyValuePair<string, TValue>[] array, int arrayIndex)
            {
                List<KeyValuePair<string, TValue>> snapshot;
                lock (this.syncRoot)
                {
                    snapshot = new List<KeyValuePair<string, TValue>>(this.state);
                }
                snapshot.CopyTo(array, arrayIndex);
            }

            public bool Remove(KeyValuePair<string, TValue> item)
            {
                return this.Remove(item.Key);
            }

            public void Clear()
            {
                lock (this.syncRoot)
                {
                    this.state.Clear();
                }
            }

            public IEnumerator<KeyValuePair<string, TValue>> GetEnumerator()
            {
                List<KeyValuePair<string, TValue>> snapshot;
                lock (this.syncRoot)
                {
                    snapshot = new List<KeyValuePair<string, TValue>>(this.state);
                }
                return snapshot.GetEnumerator();
            }

            IEnumerator IEnumerable.GetEnumerator()
            {
                return this.GetEnumerator();
            }

            // one snapshot serves the non-generic reads so an enumerator never touches the live table
            private Hashtable snapshotTable()
            {
                List<KeyValuePair<string, TValue>> snapshot;
                lock (this.syncRoot)
                {
                    snapshot = new List<KeyValuePair<string, TValue>>(this.state);
                }
                var table = new Hashtable();
                foreach (var pair in snapshot)
                {
                    table[pair.Key] = pair.Value;
                }
                return table;
            }

            object System.Collections.IDictionary.this[object key]
            {
                get
                {
                    lock (this.syncRoot)
                    {
                        return this.state.TryGetValue((string)key, out TValue found) ? found : null;
                    }
                }
                set
                {
                    lock (this.syncRoot)
                    {
                        this.state[(string)key] = (TValue)value;
                    }
                }
            }

            System.Collections.ICollection System.Collections.IDictionary.Keys
            {
                get { return this.snapshotTable().Keys; }
            }

            System.Collections.ICollection System.Collections.IDictionary.Values
            {
                get { return this.snapshotTable().Values; }
            }

            bool System.Collections.IDictionary.IsFixedSize
            {
                get { return false; }
            }

            bool System.Collections.ICollection.IsSynchronized
            {
                get { return false; }
            }

            object System.Collections.ICollection.SyncRoot
            {
                get { return this; }
            }

            void System.Collections.ICollection.CopyTo(Array array, int index)
            {
                this.snapshotTable().CopyTo(array, index);
            }

            bool System.Collections.IDictionary.Contains(object key)
            {
                lock (this.syncRoot)
                {
                    return this.state.ContainsKey((string)key);
                }
            }

            void System.Collections.IDictionary.Add(object key, object value)
            {
                lock (this.syncRoot)
                {
                    this.state.Add((string)key, (TValue)value);
                }
            }

            void System.Collections.IDictionary.Remove(object key)
            {
                lock (this.syncRoot)
                {
                    this.state.Remove((string)key);
                }
            }

            System.Collections.IDictionaryEnumerator System.Collections.IDictionary.GetEnumerator()
            {
                return this.snapshotTable().GetEnumerator();
            }
        }
#nullable enable

        // ---- settle api ----
        public Future getFuture(string messageHash)
        {
            if (messageHash == null)
            {
                return null;
            }
            lock (this.settleLock)
            {
                return this.futuresState.TryGetValue(messageHash, out Future existing) ? existing : null;
            }
        }

        // the subscription value under a key; null when absent, null or an empty string
        public object getSubscription(string messageHash)
        {
            if (messageHash == null)
            {
                return null;
            }
            lock (this.settleLock)
            {
                if (this.subscriptionsState.TryGetValue(messageHash, out object existing) && existing != null && existing.ToString().Length > 0)
                {
                    return existing;
                }
                return null;
            }
        }

        // claims the keys this call won; a key already claimed under the same
        // subscription value stays claimed and is not reported back
        public List<string> claimSubscriptions(List<string> keys, object subscription)
        {
            if (keys == null)
            {
                return new List<string>();
            }
            var value = subscription ?? true;
            lock (this.settleLock)
            {
                var won = new List<string>();
                foreach (var key in keys)
                {
                    if (key == null)
                    {
                        continue;
                    }
                    if (!this.subscriptionsState.ContainsKey(key))
                    {
                        this.subscriptionsState[key] = value;
                        won.Add(key);
                    }
                }
                return won;
            }
        }

        public void releaseSubscriptions(List<string> keys)
        {
            if (keys == null)
            {
                return;
            }
            lock (this.settleLock)
            {
                foreach (var key in keys)
                {
                    if (key != null)
                    {
                        this.subscriptionsState.Remove(key);
                    }
                }
            }
        }

        public Future future(object messageHash2)
        {
            var messageHash = messageHash2 as string ?? messageHash2.ToString();
            Future pending;
            object rejection = null;
            // one lock acquisition answers three questions atomically: attach the waiter, take
            // the rejection recorded before it arrived, refuse a retired client
            lock (this.settleLock)
            {
                if (!this.futuresState.TryGetValue(messageHash, out pending))
                {
                    pending = new Future();
                    this.futuresState[messageHash] = pending;
                }
                if (this.rejectionsState.Count > 0 && this.rejectionsState.TryGetValue(messageHash, out rejection))
                {
                    this.rejectionsState.Remove(messageHash);
                }
                rejection ??= this.errorState;
            }
            if (rejection != null)
            {
                pending.reject(rejection);
            }
            return pending;
        }

        private readonly struct DeferredSettlement
        {
            public readonly WebSocketClient Client;
            public readonly Future Future;
            public readonly object Value;
            public readonly bool IsReject;
            public readonly string Hash;

            public DeferredSettlement(WebSocketClient client, Future future, object value, bool isReject, string hash)
            {
                Client = client;
                Future = future;
                Value = value;
                IsReject = isReject;
                Hash = hash;
            }
        }

        private sealed class DeferredBatch
        {
            private const int IndexThreshold = 16;
            public readonly List<DeferredSettlement> Items = new List<DeferredSettlement>(16);
            private Dictionary<string, int> resolveIndex;
            private bool indexActive;
            private bool hasDuplicateHash;

            public void AddResolve(WebSocketClient client, Future future, object value, string hash)
            {
                int count = Items.Count;
                if (indexActive)
                {
                    if (resolveIndex.TryGetValue(hash, out int idx))
                    {
                        var existing = Items[idx];
                        if (ReferenceEquals(existing.Client, client))
                        {
                            Items[idx] = new DeferredSettlement(existing.Client, existing.Future, value, false, existing.Hash);
                        }
                        hasDuplicateHash = true;
                        indexActive = false;
                        resolveIndex.Clear();
                    }
                    else
                    {
                        resolveIndex[hash] = count;
                    }
                    Items.Add(new DeferredSettlement(client, future, value, false, hash));
                    return;
                }

                if (count > 0)
                {
                    for (int i = 0; i < count; i++)
                    {
                        var existing = Items[i];
                        if (!existing.IsReject && string.Equals(existing.Hash, hash, StringComparison.Ordinal))
                        {
                            if (ReferenceEquals(existing.Client, client))
                            {
                                Items[i] = new DeferredSettlement(existing.Client, existing.Future, value, false, existing.Hash);
                            }
                            hasDuplicateHash = true;
                        }
                    }
                }
                Items.Add(new DeferredSettlement(client, future, value, false, hash));

                if (!hasDuplicateHash && Items.Count >= IndexThreshold)
                {
                    resolveIndex ??= new Dictionary<string, int>(32, StringComparer.Ordinal);
                    for (int i = 0; i < Items.Count; i++)
                    {
                        var item = Items[i];
                        if (!item.IsReject && item.Hash != null)
                        {
                            resolveIndex[item.Hash] = i;
                        }
                    }
                    indexActive = true;
                }
            }

            public void UpdateResolve(WebSocketClient client, object value, string hash)
            {
                int count = Items.Count;
                if (count == 0)
                {
                    return;
                }
                if (indexActive)
                {
                    if (resolveIndex.TryGetValue(hash, out int idx))
                    {
                        var existing = Items[idx];
                        if (ReferenceEquals(existing.Client, client))
                        {
                            Items[idx] = new DeferredSettlement(existing.Client, existing.Future, value, false, existing.Hash);
                        }
                    }
                    return;
                }
                for (int i = 0; i < count; i++)
                {
                    var existing = Items[i];
                    if (!existing.IsReject && ReferenceEquals(existing.Client, client) && string.Equals(existing.Hash, hash, StringComparison.Ordinal))
                    {
                        Items[i] = new DeferredSettlement(existing.Client, existing.Future, value, false, existing.Hash);
                    }
                }
            }

            public void AddReject(WebSocketClient client, Future future, object error, string hash)
            {
                Items.Add(new DeferredSettlement(client, future, error, true, hash));
            }

            public void Flush()
            {
                int count = Items.Count;
                for (int i = 0; i < count; i++)
                {
                    var item = Items[i];
                    if (item.IsReject)
                    {
                        item.Future.reject(item.Value);
                    }
                    else
                    {
                        item.Future.resolve(item.Value);
                    }
                }
            }

            public void Clear()
            {
                Items.Clear();
                if (indexActive)
                {
                    resolveIndex.Clear();
                    indexActive = false;
                }
                hasDuplicateHash = false;
            }
        }

        // Only synchronous dispatch shares a batch; no await may cross this thread-local scope.
        [ThreadStatic]
        private static DeferredBatch activeDeferredBatch;

        [ThreadStatic]
        private static DeferredBatch cachedDeferredBatch;

        private static DeferredBatch acquireDeferredBatch()
        {
            var batch = cachedDeferredBatch;
            if (batch != null)
            {
                cachedDeferredBatch = null;
                return batch;
            }
            return new DeferredBatch();
        }

        private static void flushAndReleaseDeferredBatch(DeferredBatch batch)
        {
            try
            {
                batch.Flush();
            }
            finally
            {
                batch.Clear();
                if (batch.Items.Capacity <= 256)
                {
                    cachedDeferredBatch = batch;
                }
            }
        }

        // A re-watch must see all sibling hashes removed and the whole batch applied.
        public void dispatchMessage(object message)
        {
            if (activeDeferredBatch != null)
            {
                this.handleMessage(this, message);
                return;
            }
            var batch = acquireDeferredBatch();
            activeDeferredBatch = batch;
            try
            {
                this.handleMessage(this, message);
            }
            finally
            {
                activeDeferredBatch = null;
                flushAndReleaseDeferredBatch(batch);
            }
        }

        public Future reusableFuture(object messageHash)
        {
            return this.future(messageHash);  // only used in go
        }

        public async System.Threading.Tasks.Task<T> reusableFuture<T>(object messageHash)
        {
            return (T)(await this.reusableFuture(messageHash));
        }

        public void resolve(object content, object messageHash2)
        {
            if (messageHash2 == null)
            {
                if (this.verbose)
                {
                    Console.WriteLine("resolve received undefined messageHash");
                }
                return;
            }
            var messageHash = messageHash2 as string ?? messageHash2.ToString();
            Future future = null;
            lock (this.settleLock)
            {
                if (this.futuresState.Count > 0 && this.futuresState.TryGetValue(messageHash, out future))
                {
                    this.futuresState.Remove(messageHash);
                }
            }
            var batch = activeDeferredBatch;
            if (batch != null)
            {
                if (future != null)
                {
                    batch.AddResolve(this, future, content, messageHash);
                }
                else
                {
                    batch.UpdateResolve(this, content, messageHash);
                }
            }
            else if (future != null)
            {
                future.resolve(content);
            }
        }

        public void reject(object content, object messageHash2 = null)
        {
            if (messageHash2 != null)
            {
                var messageHash = messageHash2 as string ?? messageHash2.ToString();
                // a hash that already answered is remembered, so the future a late
                // caller attaches below is rejected instead of waited on forever
                Future future;
                lock (this.settleLock)
                {
                    if (this.futuresState.TryGetValue(messageHash, out future))
                    {
                        this.futuresState.Remove(messageHash);
                    }
                    else
                    {
                        this.rejectionsState[messageHash] = content;
                    }
                }
                if (future != null)
                {
                    var batch = activeDeferredBatch;
                    if (batch != null)
                    {
                        batch.AddReject(this, future, content, messageHash);
                    }
                    else
                    {
                        future.reject(content);
                    }
                }
            }
            else
            {
                List<Future> settled = null;
                lock (this.settleLock)
                {
                    if (this.futuresState.Count > 0)
                    {
                        settled = new List<Future>(this.futuresState.Values);
                        this.futuresState.Clear();
                    }
                }
                if (settled != null)
                {
                    var batch = activeDeferredBatch;
                    if (batch != null)
                    {
                        for (int i = 0; i < settled.Count; i++)
                        {
                            batch.AddReject(this, settled[i], content, null);
                        }
                    }
                    else
                    {
                        for (int i = 0; i < settled.Count; i++)
                        {
                            settled[i].reject(content);
                        }
                    }
                }
            }
        }

        // Reject every pending future and clear the consumer state.
        public void reset(object error)
        {
            List<Future> settled = null;
            lock (this.settleLock)
            {
                if (this.futuresState.Count > 0)
                {
                    settled = new List<Future>(this.futuresState.Values);
                    this.futuresState.Clear();
                }
                this.subscriptionsState.Clear();
            }
            if (settled != null)
            {
                var batch = activeDeferredBatch;
                if (batch != null)
                {
                    for (int i = 0; i < settled.Count; i++)
                    {
                        batch.AddReject(this, settled[i], error, null);
                    }
                }
                else
                {
                    for (int i = 0; i < settled.Count; i++)
                    {
                        settled[i].reject(error);
                    }
                }
            }
        }

        // mirrors js Client.onError: set the error marker, reset, notify the
        // exchange. the lock elects one winner when the transport error, a
        // late onClose and a user Close() race on separate threads.
        public void onError(object error)
        {
            bool elected;
            lock (this.settleLock)
            {
                if (this.errorState != null)
                {
                    elected = false;
                }
                else
                {
                    this.errorState = error;
                    elected = true;
                }
            }
            if (!elected)
            {
                return;
            }
            this.isConnected = false; // stops PingLoop's while() condition
            if (this.startedConnecting)
            {
                var connectionError = error as Exception ?? new Exception(error?.ToString() ?? "WebSocket connection failed");
                this.connected.TrySetException(connectionError);
            }
            this.reset(error);
            this.onErrorCallback?.Invoke(this, error);
        }

        public void onOpen()
        {

            this.connectionEstablished = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            this.isConnected = true;
            // Awaiters can resume inline in SetResult: publish the ready state first.
            this.connected.SetResult(true);
            // this.clearConnectionTimeout();
            Task.Run(async () =>
            {
                PingLoop();
            });
        }

        public Task connect(int backoffDelay = 0)
        {
            // the lock elects the dialer: the latch, the retire check and the dial
            // start are one step, so a Close() cannot land between them
            object priorError = null;
            lock (this.settleLock)
            {
                if (!this.startedConnectingState)
                {
                    this.startedConnectingState = true;
                    if (this.errorState != null)
                    {
                        priorError = this.errorState;
                    }
                    else
                    {
                        // run the dial on the thread pool: called inline it would capture the
                        // caller's SynchronizationContext (a UI thread) and marshal onOpen and
                        // the whole receive loop onto it
                        var cancellationToken = this.connectCancellation.Token;
                        this.connectTaskState = Task.Run(() => this.Connect(backoffDelay, cancellationToken));
                    }
                }
            }
            if (priorError != null)
            {
                var connectionError = priorError as Exception ?? new Exception(priorError.ToString());
                this.connected.TrySetException(connectionError);
            }
            return this.connected.Task;
        }

        public void onPong()
        {
            this.lastPong = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            if (this.verbose)
            {
                Console.WriteLine("Pong received: " + this.lastPong.ToString());
            }
        }

        public async void PingLoop()
        {
            try
            {

                if (this.keepAlive != null)
                {
                    await Task.Delay(Convert.ToInt32(this.keepAlive));
                }
                var now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
                if (this.verbose)
                {
                    Console.WriteLine($"PingLoop: {Exchange.Iso8601(now)}");
                }

                while (this.keepAlive != null && this.isConnected)
                {
                    // refresh on every iteration - a timestamp captured once before the loop
                    // freezes the staleness comparison below and the pong-timeout branch can
                    // never fire, leaving dead connections undetected,
                    // see https://github.com/ccxt/ccxt/issues/23490
                    now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

                    if (this.lastPong == null)
                    {
                        this.lastPong = now;
                    }

                    var lastPongConverted = Convert.ToInt64(this.lastPong);
                    var convertedKeepAlive = Convert.ToInt64(this.keepAlive);
                    // without an application-level ping there is no observable pong to measure
                    // against (ClientWebSocket never surfaces pong frames), so a quiet but healthy
                    // connection would be killed here; when the runtime does its own PING/PONG
                    // tracking (see the constructor) stale detection is left to it. older runtimes
                    // cannot detect a dead peer, so there the inbound-frame window still applies
                    if (!this.runtimeDetectsStale && lastPongConverted + convertedKeepAlive * this.maxPingPongMisses < now)
                    {
                        // sibling wording (ts/py/php/go) plus the actual numbers — the raw value
                        // is what surfaced this bug in the first place, so keep it, but print the
                        // real kill window with the real unit instead of the millisecond keepAlive
                        // labeled as "seconds", and raise RequestTimeout instead of a bare
                        // Exception the error-class handling cannot categorize
                        this.onError(new RequestTimeout("Connection to " + this.url + " timed out due to a ping-pong keepalive missing on time (no liveness within " + (convertedKeepAlive * this.maxPingPongMisses) + " ms = keepAlive " + convertedKeepAlive + " ms x " + this.maxPingPongMisses + " misses)"));
                        // onError rejects the pending futures and the exchange drops
                        // this client from its registry, but the socket itself is
                        // still open: leaving the loop does not tear it down, and the
                        // server never asked for a close. left alone the Receiving
                        // task keeps pulling frames and dispatching them into the
                        // exchange caches next to the replacement connection the
                        // next watch call opens. close the transport here so the
                        // timeout ends the connection and not only the futures
                        // waiting on it, mirroring ts/src/base/ws/Client.ts
                        // onPingInterval (ccxt/ccxt#30293)
                        await this.Close();
                        break;
                    }
                    else
                    {
                        if (this.ping != null)
                        {
                            var pingResult = this.ping(this);
                            if (pingResult != null)
                            {
                                // if (this.verbose)
                                // {
                                //     Console.WriteLine("Sending ping: " + pingResult);
                                // }
                                if (pingResult is string)
                                {
                                    await this.send((string)pingResult);
                                }
                                else
                                {
                                    await this.send(pingResult);

                                }
                            }
                        }
                    }
                    await Task.Delay(Convert.ToInt32(convertedKeepAlive));
                }
            }
            catch (Exception ex)
            {
                if (this.verbose)
                {
                    Console.WriteLine($"PingLoop error: {ex.Message}");
                }
                this.onError(ex);
            }
        }


        private async Task Connect(int backoffDelay, CancellationToken cancellationToken)
        {
            try
            {
                if (backoffDelay > 0)
                {
                    await Task.Delay(backoffDelay, cancellationToken);
                }

                // the owner elected this call as the only dialer for this client, so the
                // socket is dialled by one path and no other dial can be in flight
                if (this.webSocket.State == WebSocketState.Open)
                {
                    return;
                }

                await webSocket.ConnectAsync(new Uri(url), cancellationToken);
                if (this.verbose)
                {
                    Console.WriteLine("WebSocket connected to " + url);
                }
                this.onOpen();
                // start the receive loop off this path: inline, it would handle frames that
                // are already buffered while the dial is still settling
                _ = Task.Run(() => this.Receiving(webSocket));
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                this.onError(this.error ?? new ExchangeClosedByUser("Connection closed by the user"));
            }
            catch (Exception ex)
            {
                this.onError(ex);
            }
        }


        //  one sender thread drains every client's frames in post order, so a socket never
        //  has two SendAsync calls in flight and callers only await their own reply
        private static readonly BlockingCollection<SendOp> sendQueue = new BlockingCollection<SendOp>();

        private static void sendLoop()
        {
            foreach (var op in sendQueue.GetConsumingEnumerable())
            {
                try
                {
                    if (op.webSocket.State == WebSocketState.Open)
                    {
                        op.webSocket.SendAsync(op.segment, op.type, op.end, op.cancellation).GetAwaiter().GetResult();
                    }
                    op.reply.TrySetResult(true);
                }
                catch (Exception e)
                {
                    op.reply.TrySetException(e);
                }
            }
        }

        private sealed class SendOp
        {
            public readonly ClientWebSocket webSocket;
            public readonly ArraySegment<byte> segment;
            public readonly WebSocketMessageType type;
            public readonly bool end;
            public readonly CancellationToken cancellation;
            public readonly TaskCompletionSource<bool> reply = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);

            public SendOp(ClientWebSocket webSocket, ArraySegment<byte> segment, WebSocketMessageType type, bool end, CancellationToken cancellation)
            {
                this.webSocket = webSocket;
                this.segment = segment;
                this.type = type;
                this.end = end;
                this.cancellation = cancellation;
            }
        }

        protected static Task sendAsyncWrapper(ClientWebSocket webSocket, ArraySegment<byte> ArraySegment, WebSocketMessageType WebSocketMessageType, bool endOnMessage, CancellationToken CancellationToken)
        {
            var op = new SendOp(webSocket, ArraySegment, WebSocketMessageType, endOnMessage, CancellationToken);
            sendQueue.Add(op);
            return op.reply.Task;
        }

        public async Task send(object message)
        {
            var jsonMessage = (message is string) ? ((string)message) : Exchange.Json(message);
            if (this.isMock)
            {
                // static ws tests: record the outgoing frame so the test can assert it,
                // non-json text frames (e.g. interactivebrokers 'sbd+...') are kept as the raw string
                try
                {
                    this.mockSentMessages.Add(JsonHelper.Deserialize(jsonMessage));
                }
                catch (Newtonsoft.Json.JsonReaderException)
                {
                    this.mockSentMessages.Add(jsonMessage);
                }
                return;
            }
            if (this.verbose)
            {
                Console.WriteLine($"Sending message: {jsonMessage}");
            }
            var bytes = Encoding.UTF8.GetBytes(jsonMessage);
            var arraySegment = new ArraySegment<byte>(bytes, 0, bytes.Length);
            await sendAsyncWrapper(this.webSocket, arraySegment,
                                WebSocketMessageType.Text,
                                true,
                                CancellationToken.None);
        }

        // private static async Task Sending(ClientWebSocket webSocket)
        // {
        //    try
        //    {
        //        while (webSocket.State == WebSocketState.Open)
        //        {
        //            string message = Console.ReadLine();

        //            if (!string.IsNullOrEmpty(message))
        //            {
        //                var bytes = Encoding.UTF8.GetBytes(message);
        //                await sendAsyncWrapper(webSocket, new ArraySegment<byte>(bytes), WebSocketMessageType.Text, true, CancellationToken.None);
        //            }
        //        }
        //    }
        //    catch (Exception ex)
        //    {
        //        Console.WriteLine($"Sending error: {ex.Message}");
        //    }
        // }

        // any inbound frame proves the connection alive: .NET ClientWebSocket
        // neither surfaces incoming pong frames to user code nor exposes an API
        // to send unsolicited pings, so protocol-level pong tracking is
        // impossible here — without this, lastPong freezes at the ping loop's
        // first iteration and every protocol-ping exchange (hitbtc, derive,
        // lyra, ...) is deterministically disconnected at exactly
        // keepAlive * maxPingPongMisses while perfectly healthy
        public void markAlive()
        {
            this.lastPong = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        }

        public void TryHandleMessage(string message)
        {
            this.markAlive();
            object deserializedMessages = message;
            if (isValidJson(message))
            {
                try
                {
                    deserializedMessages = JsonHelper.Deserialize(message);
                }
                catch (Exception e)
                {
                }
            }
            this.dispatchMessage(deserializedMessages);
        }

        private const int InboundBufferCapacity = 1024;
        private const int MaxDrainBatch = 1024;
        private const int ReceiveBufferSize = 65536;

        private readonly struct InboundFrame
        {
            public readonly WebSocketMessageType MessageType;
            public readonly string Text;
            public readonly byte[] Binary;

            private InboundFrame(WebSocketMessageType messageType, string text, byte[] binary)
            {
                MessageType = messageType;
                Text = text;
                Binary = binary;
            }

            public static InboundFrame FromSingleChunk(WebSocketReceiveResult result, byte[] buffer)
            {
                if (result.MessageType == WebSocketMessageType.Text)
                {
                    return new InboundFrame(WebSocketMessageType.Text, Encoding.UTF8.GetString(buffer, 0, result.Count), null);
                }
                if (result.MessageType == WebSocketMessageType.Binary)
                {
                    var copy = new byte[result.Count];
                    Buffer.BlockCopy(buffer, 0, copy, 0, result.Count);
                    return new InboundFrame(WebSocketMessageType.Binary, null, copy);
                }
                return new InboundFrame(result.MessageType, null, null);
            }

            public static InboundFrame FromMemory(WebSocketReceiveResult result, MemoryStream memory)
            {
                if (result.MessageType == WebSocketMessageType.Text)
                {
                    return new InboundFrame(WebSocketMessageType.Text, Encoding.UTF8.GetString(memory.GetBuffer(), 0, (int)memory.Length), null);
                }
                if (result.MessageType == WebSocketMessageType.Binary)
                {
                    return new InboundFrame(WebSocketMessageType.Binary, null, memory.ToArray());
                }
                return new InboundFrame(result.MessageType, null, null);
            }
        }

        private void processInboundFrame(InboundFrame frame)
        {
            if (frame.MessageType == WebSocketMessageType.Text)
            {
                if (this.verbose)
                {
                    Console.WriteLine($"On message: {frame.Text}");
                }
                this.TryHandleMessage(frame.Text);
                return;
            }

            var binary = frame.Binary;
            if (this.verbose)
            {
                Console.WriteLine($"On binary message: {binary.Length} bytes");
            }
            if (!this.decompressBinary)
            {
                this.markAlive();
                this.dispatchMessage(binary);
                return;
            }
            if (this.LooksLikeRawDeflate(binary))
            {
                var text = Encoding.UTF8.GetString(binary);
                if (this.verbose)
                {
                    Console.WriteLine($"On raw binary message decompressed {text}");
                }
                this.TryHandleMessage(text);
                return;
            }

            bool isZLib = binary.Length > 2 && binary[0] == 0x78 && (binary[1] == 0x01 || binary[1] == 0x5E || binary[1] == 0x9C || binary[1] == 0xDA);
            bool isGZip = binary.Length > 1 && binary[0] == 0x1F && binary[1] == 0x8B;
            if (!isZLib && !isGZip)
            {
                return;
            }
            int offset = isZLib ? 2 : 0;
            using var compressed = new MemoryStream(binary, offset, binary.Length - offset);
            using Stream decoder = isZLib ? new DeflateStream(compressed, CompressionMode.Decompress) : new GZipStream(compressed, CompressionMode.Decompress);
            using var decompressed = new MemoryStream();
            decoder.CopyTo(decompressed);
            var message = Encoding.UTF8.GetString(decompressed.GetBuffer(), 0, (int)decompressed.Length);
            if (this.verbose)
            {
                Console.WriteLine($"On {(isZLib ? "zlib" : "gzip")} binary message decompressed {message}");
            }
            this.TryHandleMessage(message);
        }

        private async Task Receiving(ClientWebSocket webSocket)
        {
            var inboundLock = new object();
            var inboundQueue = new Queue<InboundFrame>();
            using var itemsAvailable = new SemaphoreSlim(0, 1);
            using var slotsAvailable = new SemaphoreSlim(InboundBufferCapacity, InboundBufferCapacity);
            using var stopReader = new CancellationTokenSource();
            bool wakeupSignaled = false;
            bool readerDone = false;
            Exception readerError = null;
            var readerTask = Task.Run(async () =>
            {
                byte[] buffer = null;
                MemoryStream memory = null;
                try
                {
                    buffer = ArrayPool<byte>.Shared.Rent(ReceiveBufferSize);
                    var segment = new ArraySegment<byte>(buffer, 0, ReceiveBufferSize);
                    while (webSocket.State == WebSocketState.Open)
                    {
                        var result = await webSocket.ReceiveAsync(segment, stopReader.Token);
                        InboundFrame frame;
                        if (result.EndOfMessage)
                        {
                            frame = InboundFrame.FromSingleChunk(result, buffer);
                        }
                        else
                        {
                            memory ??= new MemoryStream();
                            memory.SetLength(0);
                            memory.Write(buffer, 0, result.Count);
                            do
                            {
                                result = await webSocket.ReceiveAsync(segment, stopReader.Token);
                                memory.Write(buffer, 0, result.Count);
                            } while (!result.EndOfMessage);
                            frame = InboundFrame.FromMemory(result, memory);
                        }
                        await slotsAvailable.WaitAsync(stopReader.Token);
                        lock (inboundLock)
                        {
                            inboundQueue.Enqueue(frame);
                            if (!wakeupSignaled)
                            {
                                wakeupSignaled = true;
                                itemsAvailable.Release();
                            }
                        }
                        if (frame.MessageType == WebSocketMessageType.Close)
                        {
                            break;
                        }
                    }
                }
                catch (Exception ex)
                {
                    if (!stopReader.IsCancellationRequested)
                    {
                        lock (inboundLock)
                        {
                            readerError = ex;
                        }
                    }
                }
                finally
                {
                    if (buffer != null)
                    {
                        ArrayPool<byte>.Shared.Return(buffer);
                    }
                    memory?.Dispose();
                    lock (inboundLock)
                    {
                        readerDone = true;
                        if (!wakeupSignaled)
                        {
                            wakeupSignaled = true;
                            itemsAvailable.Release();
                        }
                    }
                }
            });

            try
            {
                var batch = new List<InboundFrame>();
                bool needWait = true;
                while (true)
                {
                    if (needWait)
                    {
                        await itemsAvailable.WaitAsync();
                    }
                    InboundFrame first;
                    bool hasFirst = false;
                    lock (inboundLock)
                    {
                        if (needWait)
                        {
                            wakeupSignaled = false;
                        }
                        if (inboundQueue.Count > 0)
                        {
                            first = inboundQueue.Dequeue();
                            slotsAvailable.Release(1);
                            hasFirst = true;
                        }
                        else if (readerDone)
                        {
                            if (readerError != null)
                            {
                                System.Runtime.ExceptionServices.ExceptionDispatchInfo.Capture(readerError).Throw();
                            }
                            break;
                        }
                        else
                        {
                            first = default;
                        }
                    }
                    if (!hasFirst)
                    {
                        needWait = true;
                        continue;
                    }
                    if (first.MessageType == WebSocketMessageType.Close)
                    {
                        this.onClose(this, null);
                        await webSocket.CloseAsync(WebSocketCloseStatus.NormalClosure, string.Empty, CancellationToken.None);
                        this.isConnected = false;
                        break;
                    }
                    // Drain frames arriving during dispatch up to MaxDrainBatch, stopping before Close.
                    needWait = false;
                    var deferred = acquireDeferredBatch();
                    activeDeferredBatch = deferred;
                    try
                    {
                        this.processInboundFrame(first);
                        int drained = 1;
                        while (drained < MaxDrainBatch)
                        {
                            lock (inboundLock)
                            {
                                int remaining = Math.Min(inboundQueue.Count, MaxDrainBatch - drained);
                                while (batch.Count < remaining && inboundQueue.Peek().MessageType != WebSocketMessageType.Close)
                                {
                                    batch.Add(inboundQueue.Dequeue());
                                }
                                if (batch.Count > 0)
                                {
                                    slotsAvailable.Release(batch.Count);
                                }
                                else if (inboundQueue.Count == 0 && !readerDone)
                                {
                                    needWait = true;
                                }
                            }
                            if (batch.Count == 0)
                            {
                                break;
                            }
                            for (int i = 0; i < batch.Count; i++)
                            {
                                this.processInboundFrame(batch[i]);
                            }
                            drained += batch.Count;
                            batch.Clear();
                        }
                    }
                    finally
                    {
                        activeDeferredBatch = null;
                        flushAndReleaseDeferredBatch(deferred);
                    }
                }
            }
            catch (Exception ex)
            {
                if (this.verbose)
                {
                    Console.WriteLine($"Receiving error: {ex.Message}");
                }
                this.isConnected = false;
                this.onError(ex);
            }
            finally
            {
                stopReader.Cancel();
                await readerTask;
            }
        }


        private bool LooksLikeRawDeflate(ReadOnlySpan<byte> b)
        {
            if (b.Length < 1) return false;
            byte first = b[0];
            int btype = (first >> 1) & 0b11;
            return btype == 0b01 || btype == 0b10;
        }

        public async Task Close()
        {
            // read the dial out of the lock, then retire: the cancelled token reaches
            // a dial that is still in flight, and the latch keeps a new one from starting
            Task pendingConnect;
            lock (this.settleLock)
            {
                pendingConnect = this.connectTaskState;
            }
            this.connectCancellation.Cancel();
            this.onError(new ExchangeClosedByUser("Connection closed by the user"));
            if (pendingConnect != null)
            {
                await pendingConnect;
            }
            if (this.webSocket.State == WebSocketState.Open)
            {
                try
                {
                    await this.webSocket.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, "Close", CancellationToken.None);
                }
                catch (Exception)
                {
                    // the transport is going away regardless
                }
            }
        }
    }

}
