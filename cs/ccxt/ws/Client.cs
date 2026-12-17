using System.Text;

namespace ccxt;

using System;
using System.Buffers;
using System.Net.WebSockets;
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

        // Exposed as IDictionary<string, T> so generated callers can call Remove/Clear directly;
        // compound transitions run under settleLock, with ConcurrentDictionary for concurrent access.
        public readonly IDictionary<string, Future> futures = new ConcurrentDictionary<string, Future>();
        public readonly IDictionary<string, object> subscriptions = new ConcurrentDictionary<string, object>();
        public readonly IDictionary<string, object> rejections = new ConcurrentDictionary<string, object>();
        private Task connectTask = null;

        public bool verbose = false;
        public volatile bool isConnected = false;
        public volatile bool startedConnecting = false;

        // mirrors js Client.error: null while live, the terminal error once retired.
        public volatile object error = null;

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
                return this.futures.TryGetValue(messageHash, out Future existing) ? existing : null;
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
                if (this.subscriptions.TryGetValue(messageHash, out object existing) && existing != null && existing.ToString().Length > 0)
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
                    if (!this.subscriptions.ContainsKey(key))
                    {
                        this.subscriptions[key] = value;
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
                        this.subscriptions.Remove(key);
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
                if (!this.futures.TryGetValue(messageHash, out pending))
                {
                    pending = new Future();
                    this.futures[messageHash] = pending;
                }
                if (this.rejections.TryGetValue(messageHash, out rejection) && !this.rejections.Remove(messageHash))
                {
                    rejection = null;
                }
                rejection ??= this.error;
            }
            if (rejection != null)
            {
                pending.reject(rejection);
            }
            return pending;
        }

        private struct DeferredSettlement
        {
            public WebSocketClient Client;
            public Future Future;
            public object Value;
            public bool IsReject;
            public string Hash;
        }

        // Only synchronous dispatch shares a batch; no await may cross this thread-local scope.
        [ThreadStatic]
        private static List<DeferredSettlement> activeDeferred;

        private static void flushDeferred(List<DeferredSettlement> batch)
        {
            try
            {
                for (int i = 0; i < batch.Count; i++)
                {
                    var item = batch[i];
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
            finally
            {
                batch.Clear();
            }
        }

        // A re-watch must see all sibling hashes removed and the whole batch applied.
        public void dispatchMessage(object message)
        {
            if (activeDeferred != null)
            {
                this.handleMessage(this, message);
                return;
            }
            var batch = new List<DeferredSettlement>();
            activeDeferred = batch;
            try
            {
                this.handleMessage(this, message);
            }
            finally
            {
                activeDeferred = null;
                flushDeferred(batch);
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
                if (this.futures.TryGetValue(messageHash, out future) && !this.futures.Remove(messageHash))
                {
                    future = null;
                }
            }
            var batch = activeDeferred;
            if (batch != null)
            {
                for (int i = 0; i < batch.Count; i++)
                {
                    var existing = batch[i];
                    if (!existing.IsReject && ReferenceEquals(existing.Client, this) && string.Equals(existing.Hash, messageHash, StringComparison.Ordinal))
                    {
                        existing.Value = content;
                        batch[i] = existing;
                    }
                }
                if (future != null)
                {
                    batch.Add(new DeferredSettlement { Client = this, Future = future, Value = content, Hash = messageHash });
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
                Future future = null;
                lock (this.settleLock)
                {
                    if (!this.futures.TryGetValue(messageHash, out future) || !this.futures.Remove(messageHash))
                    {
                        future = null;
                        this.rejections[messageHash] = content;
                    }
                }
                if (future != null)
                {
                    var batch = activeDeferred;
                    if (batch != null)
                    {
                        batch.Add(new DeferredSettlement { Client = this, Future = future, Value = content, IsReject = true });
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
                    if (this.futures.Count > 0)
                    {
                        settled = new List<Future>(this.futures.Values);
                        this.futures.Clear();
                    }
                }
                if (settled != null)
                {
                    var batch = activeDeferred;
                    if (batch != null)
                    {
                        for (int i = 0; i < settled.Count; i++)
                        {
                            batch.Add(new DeferredSettlement { Client = this, Future = settled[i], Value = content, IsReject = true });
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
                if (this.futures.Count > 0)
                {
                    settled = new List<Future>(this.futures.Values);
                    this.futures.Clear();
                }
                this.subscriptions.Clear();
            }
            if (settled != null)
            {
                var batch = activeDeferred;
                if (batch != null)
                {
                    for (int i = 0; i < settled.Count; i++)
                    {
                        batch.Add(new DeferredSettlement { Client = this, Future = settled[i], Value = error, IsReject = true });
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
                if (this.error != null)
                {
                    elected = false;
                }
                else
                {
                    this.error = error;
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
                if (!this.startedConnecting)
                {
                    this.startedConnecting = true;
                    if (this.error != null)
                    {
                        priorError = this.error;
                    }
                    else
                    {
                        // run the dial on the thread pool: called inline it would capture the
                        // caller's SynchronizationContext (a UI thread) and marshal onOpen and
                        // the whole receive loop onto it
                        var cancellationToken = this.connectCancellation.Token;
                        this.connectTask = Task.Run(() => this.Connect(backoffDelay, cancellationToken));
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

                // settleLock elected this call as the only dialer for this client, so the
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

        private const int MaxDrainBatch = 1024;
        private const int ReceiveBufferSize = 65536;
        private static readonly object CloseMarker = new object();

        private void onMessage(object payload)
        {
            if (payload is string text)
            {
                if (this.verbose)
                {
                    Console.WriteLine($"On message: {text}");
                }
                this.TryHandleMessage(text);
                return;
            }

            var binary = (byte[])payload;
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
                var rawText = Encoding.UTF8.GetString(binary);
                if (this.verbose)
                {
                    Console.WriteLine($"On raw binary message decompressed {rawText}");
                }
                this.TryHandleMessage(rawText);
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
            var inboundQueue = new Queue<object>();
            using var itemsAvailable = new SemaphoreSlim(0, 1);
            using var slotsAvailable = new SemaphoreSlim(MaxDrainBatch, MaxDrainBatch);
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
                        object payload;
                        if (result.MessageType == WebSocketMessageType.Close)
                        {
                            payload = CloseMarker;
                        }
                        else if (result.EndOfMessage)
                        {
                            if (result.MessageType == WebSocketMessageType.Text)
                            {
                                payload = Encoding.UTF8.GetString(buffer, 0, result.Count);
                            }
                            else
                            {
                                var copy = new byte[result.Count];
                                Buffer.BlockCopy(buffer, 0, copy, 0, result.Count);
                                payload = copy;
                            }
                        }
                        else
                        {
                            memory ??= new MemoryStream();
                            memory.SetLength(0);
                            memory.Write(buffer, 0, result.Count);
                            do
                            {
                                result = await webSocket.ReceiveAsync(segment, stopReader.Token);
                                if (result.MessageType == WebSocketMessageType.Close)
                                {
                                    break;
                                }
                                memory.Write(buffer, 0, result.Count);
                            } while (!result.EndOfMessage);
                            if (result.MessageType == WebSocketMessageType.Close)
                            {
                                payload = CloseMarker;
                            }
                            else if (result.MessageType == WebSocketMessageType.Text)
                            {
                                payload = Encoding.UTF8.GetString(memory.GetBuffer(), 0, (int)memory.Length);
                            }
                            else
                            {
                                payload = memory.ToArray();
                            }
                        }
                        await slotsAvailable.WaitAsync(stopReader.Token);
                        lock (inboundLock)
                        {
                            inboundQueue.Enqueue(payload);
                            if (!wakeupSignaled)
                            {
                                wakeupSignaled = true;
                                itemsAvailable.Release();
                            }
                        }
                        if (ReferenceEquals(payload, CloseMarker))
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
                var batch = new List<object>();
                var deferred = new List<DeferredSettlement>();
                bool needWait = true;
                while (true)
                {
                    if (needWait)
                    {
                        await itemsAvailable.WaitAsync();
                    }
                    object first = null;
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
                        }
                        else if (readerDone)
                        {
                            if (readerError != null)
                            {
                                System.Runtime.ExceptionServices.ExceptionDispatchInfo.Capture(readerError).Throw();
                            }
                            break;
                        }
                    }
                    if (first == null)
                    {
                        needWait = true;
                        continue;
                    }
                    if (ReferenceEquals(first, CloseMarker))
                    {
                        this.onClose?.Invoke(this, null);
                        await webSocket.CloseAsync(WebSocketCloseStatus.NormalClosure, string.Empty, CancellationToken.None);
                        this.isConnected = false;
                        break;
                    }
                    // Drain frames arriving during dispatch up to MaxDrainBatch, stopping before Close.
                    needWait = false;
                    activeDeferred = deferred;
                    try
                    {
                        this.onMessage(first);
                        int drained = 1;
                        while (drained < MaxDrainBatch)
                        {
                            lock (inboundLock)
                            {
                                int remaining = Math.Min(inboundQueue.Count, MaxDrainBatch - drained);
                                while (batch.Count < remaining && !ReferenceEquals(inboundQueue.Peek(), CloseMarker))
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
                                this.onMessage(batch[i]);
                            }
                            drained += batch.Count;
                            batch.Clear();
                        }
                    }
                    finally
                    {
                        activeDeferred = null;
                        flushDeferred(deferred);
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
                pendingConnect = this.connectTask;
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
