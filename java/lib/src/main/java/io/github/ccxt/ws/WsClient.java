package io.github.ccxt.ws;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.BiConsumer;
import java.util.function.Function;
import java.util.zip.GZIPInputStream;
import java.util.zip.Inflater;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.ObjectReader;

import io.github.ccxt.Exchange;
import io.github.ccxt.base.JsonHelper;
import io.github.ccxt.errors.NetworkError;
import io.netty.bootstrap.Bootstrap;
import io.netty.buffer.ByteBuf;
import io.netty.channel.Channel;
import io.netty.channel.ChannelFuture;
import io.netty.channel.ChannelHandlerContext;
import io.netty.channel.ChannelInitializer;
import io.netty.channel.ChannelPipeline;
import io.netty.channel.ChannelPromise;
import io.netty.channel.EventLoopGroup;
import io.netty.channel.SimpleChannelInboundHandler;
import io.netty.channel.nio.NioEventLoopGroup;
import io.netty.channel.socket.SocketChannel;
import io.netty.channel.socket.nio.NioSocketChannel;
import io.netty.handler.codec.http.DefaultHttpHeaders;
import io.netty.handler.codec.http.FullHttpResponse;
import io.netty.handler.codec.http.HttpClientCodec;
import io.netty.handler.codec.http.HttpObjectAggregator;
import io.netty.handler.codec.http.websocketx.BinaryWebSocketFrame;
import io.netty.handler.codec.http.websocketx.CloseWebSocketFrame;
import io.netty.handler.codec.http.websocketx.PingWebSocketFrame;
import io.netty.handler.codec.http.websocketx.PongWebSocketFrame;
import io.netty.handler.codec.http.websocketx.TextWebSocketFrame;
import io.netty.handler.codec.http.websocketx.WebSocketClientHandshaker;
import io.netty.handler.codec.http.websocketx.WebSocketClientHandshakerFactory;
import io.netty.handler.codec.http.websocketx.WebSocketFrame;
import io.netty.handler.codec.http.websocketx.WebSocketFrameAggregator;
import io.netty.handler.codec.http.websocketx.WebSocketHandshakeException;
import io.netty.handler.codec.http.websocketx.WebSocketVersion;
import io.netty.handler.codec.http.websocketx.extensions.WebSocketClientExtensionHandler;
import io.netty.handler.codec.http.websocketx.extensions.compression.PerMessageDeflateClientExtensionHandshaker;
import io.netty.handler.codec.http.websocketx.extensions.compression.WebSocketClientCompressionHandler;
import io.netty.handler.proxy.HttpProxyHandler;
import io.netty.handler.proxy.Socks5ProxyHandler;
import io.netty.handler.ssl.SslContext;
import io.netty.handler.ssl.SslContextBuilder;
import io.netty.handler.ssl.util.InsecureTrustManagerFactory;

/**
 * Netty-based WebSocket client for CCXT.
 * Matches the architecture of C# Client.cs and Go exchange_wsclient.go:
 * - Single async connection per URL
 * - ConcurrentHashMap for futures and subscriptions
 * - Ping/pong keep-alive loop
 * - Reconnection via lazy re-connect on next watch() call
 */
public class WsClient {

    private static final ObjectMapper JSON_MAPPER = JsonHelper.mapper();
    private static final ObjectReader JSON_OBJECT_READER = JSON_MAPPER.readerFor(Object.class);
    private static final DateTimeFormatter LOG_DATE_FORMATTER =
            DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss");

    // Shared event loop group across all WsClient instances (one per JVM)
    private static final EventLoopGroup SHARED_EVENT_LOOP = new NioEventLoopGroup(
            Math.max(2, Runtime.getRuntime().availableProcessors()));

    static {
        Runtime.getRuntime().addShutdownHook(new Thread(SHARED_EVENT_LOOP::shutdownGracefully, "ccxt-ws-shutdown"));
    }

    // State — typed as Object for compatibility with transpiled code that casts these
    public String url;
    public final Map<String, Future> futures = new ConcurrentHashMap<String, Future>();
    public final Map<String, Object> subscriptions = new ConcurrentHashMap<String, Object>();
    public final Map<String, Object> rejections = new ConcurrentHashMap<String, Object>();
    public volatile boolean isConnected = false;
    public volatile boolean startedConnecting = false; // written under connectedLock
    public volatile long connectionEstablished = 0;
    public volatile CompletableFuture<Boolean> connected;
    public volatile long lastPong = 0;
    // mirrors js Client.error: null while live, the terminal error once
    // retired. written under futuresSync, volatile for the onClose guard read.
    public volatile Object error = null;
    public boolean isMock = false; // static ws tests: transport is stubbed, sends are recorded
    public final java.util.List<Object> mockSentMessages = java.util.Collections.synchronizedList(new java.util.ArrayList<>()); // frames recorded in mock mode
    /**
     * Optional typed reason for a deliberate close. Set by Exchange.close()
     * to an ExchangeClosedByUser before invoking this.close(); the close path
     * then uses it to reject in-flight futures so callers can distinguish
     * "I asked for this" from a remote-side disconnect.
     */
    public volatile Throwable closeReason = null;

    // Guards atomic complete-then-replace of `connected` and ping-thread bookkeeping.
    private final Object connectedLock = new Object();
    /**
     * Guards the futures / rejections pair. ConcurrentHashMap is per-map only;
     * future/resolve/reject are a compound check-then-act across both maps.
     * Settle after releasing: CompletableFuture may run continuations inline.
     */
    private final Object futuresSync = new Object();
    private volatile Thread pingThread;

    // Typed accessors for internal use
    @SuppressWarnings("unchecked")
    private ConcurrentHashMap<String, Future> futuresMap() { return (ConcurrentHashMap<String, Future>) futures; }
    @SuppressWarnings("unchecked")
    public ConcurrentHashMap<String, Object> subscriptionsMap() { return (ConcurrentHashMap<String, Object>) subscriptions; }
    @SuppressWarnings("unchecked")
    private ConcurrentHashMap<String, Object> rejectionsMap() { return (ConcurrentHashMap<String, Object>) rejections; }

    // Config
    public long keepAlive = 30000;
    public int maxPingPongMisses = 3;
    public boolean verbose = false;
    public boolean validateServerSsl = true;
    public boolean decompressBinary = true;

    // Callbacks (set by Exchange)
    public BiConsumer<WsClient, Object> handleMessageCallback;
    public Function<WsClient, Object> pingCallback;
    public BiConsumer<WsClient, Object> onCloseCallback;
    public BiConsumer<WsClient, Object> onErrorCallback;

    // Netty internals
    private volatile Channel channel;
    private String proxy;

    // Headers attached to the upgrade request. Set by Exchange.client() from
    // options.ws.options.headers; createConnection() defaults User-Agent + Origin
    // when missing so Cloudflare-fronted endpoints don't 403 on the bot fingerprint.
    public java.util.Map<String, String> handshakeHeaders;

    // One drain per client preserves arrival order without blocking Netty's event loop.
    private final ExecutorService messageExecutor = Executors.newSingleThreadExecutor(
            Thread.ofVirtual().name("ws-msg-", 0).factory());
    private static final int MAX_DRAIN_BATCH = 1024;
    private static final Object NULL_MESSAGE = new Object();
    private record RawTextFrame(byte[] utf8) {}
    private record RawBinaryFrame(byte[] data) {}
    private sealed interface InboundTerminal permits InboundClose, InboundError {
        void deliver(WsClient client);
    }
    private record InboundClose(Object reason) implements InboundTerminal {
        @Override public void deliver(WsClient client) { client.onClose(reason); }
    }
    private record InboundError(Throwable cause) implements InboundTerminal {
        @Override public void deliver(WsClient client) { client.onError(cause); }
    }
    private final Object inboundLock = new Object();
    private final java.util.ArrayDeque<Object> inboundQueue = new java.util.ArrayDeque<>();
    private final Runnable drainInboundTask = this::drainInboundQueue;
    // Reused exclusively on the single-threaded messageExecutor inside drainInboundQueue().
    private Object[] drainScratch;
    private boolean drainScheduled = false;

    /** Grace period before a discarded client's messageExecutor shuts down; overridable in tests. */
    public long executorShutdownDelayMs = 5000;

    private final AtomicBoolean executorShutdownScheduled = new AtomicBoolean(false);

    public WsClient(String url, String proxy,
                    BiConsumer<WsClient, Object> handleMessage,
                    Function<WsClient, Object> ping,
                    BiConsumer<WsClient, Object> onClose,
                    BiConsumer<WsClient, Object> onError,
                    boolean verbose, long keepAlive, boolean decompressBinary,
                    boolean validateServerSsl) {
        this.url = url;
        this.proxy = proxy;
        this.validateServerSsl = validateServerSsl;
        this.handleMessageCallback = handleMessage;
        this.pingCallback = ping;
        this.onCloseCallback = onClose;
        this.onErrorCallback = onError;
        this.verbose = verbose;
        this.keepAlive = keepAlive;
        this.decompressBinary = decompressBinary;
        this.connected = new CompletableFuture<>();
    }


    private static String getFormattedDate() {
        return "[" + LocalDateTime.now().format(LOG_DATE_FORMATTER) + "] ";
    }

    // ─── Future management (matches C# Client.cs lines 77-130) ───

    /**
     * Get or create a Future for a messageHash.
     * A rejection queued before the future existed fails it fast.
     * Mutate under futuresSync; settle outside so continuations can re-enter.
     */
    public Future future(String messageHash) {
        Future f;
        Object rejection = null;
        synchronized (futuresSync) {
            var map = futuresMap();
            f = map.get(messageHash);
            if (f == null) {
                Future created = new Future();
                Future prev = map.putIfAbsent(messageHash, created);
                f = (prev != null) ? prev : created;
            }
            var rej = rejectionsMap();
            if (!rej.isEmpty()) {
                rejection = rej.remove(messageHash);
            }
        }
        if (rejection != null) {
            f.reject(rejection);
        }
        return f;
    }

    // settles made while this thread runs a frame handler wait until the handler returns
    // (js resolves on a microtask): a waiter woken by the first of several hashes must not
    // re-watch and pick up a sibling future the same frame is about to settle
    private static final class DeferredSettlement {
        final Future future;
        final java.util.List<Future> futures;
        final boolean isReject;
        final DeferredSettlement nextSameHash;
        Object payload;

        DeferredSettlement(Future future, Object payload, boolean isReject, DeferredSettlement nextSameHash) {
            this.future = future;
            this.futures = null;
            this.payload = payload;
            this.isReject = isReject;
            this.nextSameHash = nextSameHash;
        }

        DeferredSettlement(java.util.List<Future> futures, Object error) {
            this.future = null;
            this.futures = futures;
            this.payload = error;
            this.isReject = true;
            this.nextSameHash = null;
        }

        void run() {
            if (isReject) {
                if (future != null) {
                    future.reject(payload);
                } else {
                    rejectEach(futures, payload);
                }
            } else {
                future.resolve(payload);
            }
        }
    }

    private final Object frameLock = new Object();
    private java.util.ArrayList<DeferredSettlement> deferredSettles = new java.util.ArrayList<>();
    private java.util.ArrayList<DeferredSettlement> drainSettlesBuf = new java.util.ArrayList<>();
    private final java.util.HashMap<String, DeferredSettlement> deferredResolvesByHash = new java.util.HashMap<>();
    private String singleDeferredHash;
    private DeferredSettlement singleDeferredResolve;
    private boolean draining;

    private DeferredSettlement getDeferredResolveLocked(String hash) {
        if (singleDeferredHash != null) {
            return hash.equals(singleDeferredHash) ? singleDeferredResolve : null;
        }
        return deferredResolvesByHash.isEmpty() ? null : deferredResolvesByHash.get(hash);
    }

    private void putDeferredResolveLocked(String hash, DeferredSettlement entry) {
        if (deferredResolvesByHash.isEmpty()) {
            if (singleDeferredHash == null || hash.equals(singleDeferredHash)) {
                singleDeferredHash = hash;
                singleDeferredResolve = entry;
                return;
            }
            deferredResolvesByHash.put(singleDeferredHash, singleDeferredResolve);
            singleDeferredHash = null;
            singleDeferredResolve = null;
        }
        deferredResolvesByHash.put(hash, entry);
    }

    private void removeDeferredResolveLocked(String hash) {
        if (singleDeferredHash != null) {
            if (hash.equals(singleDeferredHash)) {
                singleDeferredHash = null;
                singleDeferredResolve = null;
            }
            return;
        }
        if (!deferredResolvesByHash.isEmpty()) {
            deferredResolvesByHash.remove(hash);
        }
    }

    private void clearDeferredResolvesLocked() {
        singleDeferredHash = null;
        singleDeferredResolve = null;
        if (!deferredResolvesByHash.isEmpty()) {
            deferredResolvesByHash.clear();
        }
    }

    private java.util.ArrayList<DeferredSettlement> finishFrameLocked() {
        clearDeferredResolvesLocked();
        if (!draining && !deferredSettles.isEmpty()) {
            draining = true;
            java.util.ArrayList<DeferredSettlement> toDrain = deferredSettles;
            deferredSettles = drainSettlesBuf;
            drainSettlesBuf = null;
            return toDrain;
        }
        return null;
    }

    public void dispatchMessage(Object message) {
        runFrame(() -> this.handleMessageCallback.accept(this, message));
    }

    /** Serialize snapshot commits with frames. Only the outermost call drains,
     * in commit order, without holding the monitor across user continuations. */
    public void runFrame(Runnable action) {
        if (Thread.holdsLock(frameLock)) {
            action.run();
            return;
        }
        java.util.ArrayList<DeferredSettlement> toDrain = null;
        try {
            synchronized (frameLock) {
                try {
                    action.run();
                } finally {
                    toDrain = finishFrameLocked();
                }
            }
        } finally {
            if (toDrain != null) drainSettlements(toDrain);
        }
    }

    private void drainSettlements(java.util.ArrayList<DeferredSettlement> local) {
        Throwable failure = null;
        while (true) {
            for (int i = 0, n = local.size(); i < n; i++) {
                DeferredSettlement next = local.get(i);
                local.set(i, null);
                try {
                    next.run();
                } catch (RuntimeException | Error e) {
                    // A custom Future must not strand the other hashes on this client.
                    if (failure == null) failure = e;
                }
            }
            synchronized (frameLock) {
                local.clear();
                if (deferredSettles.isEmpty()) {
                    drainSettlesBuf = local;
                    draining = false;
                    break;
                }
                java.util.ArrayList<DeferredSettlement> nextBatch = deferredSettles;
                deferredSettles = local;
                local = nextBatch;
            }
        }
        if (failure instanceof RuntimeException e) throw e;
        if (failure instanceof Error e) throw e;
    }

    public Future reusableFuture(String messageHash) {
        return this.future(messageHash);
    }

    /**
     * Resolve a specific future by messageHash.
     * Removes it from the map so the next watch() call creates a fresh one.
     * Within a runFrame batch, a subsequent resolve for the same hash overwrites
     * the pending deferred payload before settlement runs (latest-wins).
     * With no consumer future the value is dropped.
     */
    public void resolve(Object content, Object messageHash2) {
        if (messageHash2 == null) {
            if (this.verbose) {
                System.out.println("resolve received null messageHash");
            }
            return;
        }
        String messageHash = (messageHash2 instanceof String s) ? s : messageHash2.toString();
        Future f;
        synchronized (futuresSync) {
            var map = futuresMap();
            f = map.isEmpty() ? null : map.remove(messageHash);
            var rej = rejectionsMap();
            if (!rej.isEmpty()) {
                rej.remove(messageHash); // clear any stale rejection for this hash
            }
        }
        if (Thread.holdsLock(frameLock)) {
            DeferredSettlement existing = getDeferredResolveLocked(messageHash);
            if (f != null) {
                // Held books stay live. Readers take snapshots between frame commits.
                if (content instanceof WsOrderBook book) book.bindFrameLock(frameLock);
                for (DeferredSettlement e = existing; e != null; e = e.nextSameHash) {
                    e.payload = content;
                }
                DeferredSettlement entry = new DeferredSettlement(f, content, false, existing);
                deferredSettles.add(entry);
                putDeferredResolveLocked(messageHash, entry);
            } else if (existing != null) {
                if (content instanceof WsOrderBook book) book.bindFrameLock(frameLock);
                for (DeferredSettlement e = existing; e != null; e = e.nextSameHash) {
                    e.payload = content;
                }
            }
            return;
        }
        if (f != null) {
            // Held books stay live. Readers take snapshots between frame commits.
            if (content instanceof WsOrderBook book) book.bindFrameLock(frameLock);
            f.resolve(content);
        }
    }

    /**
     * Reject a specific future, or all futures if messageHash is null.
     */
    public void reject(Object error, Object messageHash2) {
        if (messageHash2 != null) {
            String messageHash = (messageHash2 instanceof String s) ? s : messageHash2.toString();
            Future f;
            synchronized (futuresSync) {
                var map = futuresMap();
                f = map.isEmpty() ? null : map.remove(messageHash);
                if (f == null) {
                    rejectionsMap().put(messageHash, error);
                }
            }
            if (Thread.holdsLock(frameLock)) {
                // Freeze any prior deferred resolve for this hash without clobbering it.
                removeDeferredResolveLocked(messageHash);
                if (f != null) {
                    deferredSettles.add(new DeferredSettlement(f, error, true, null));
                }
            } else if (f != null) {
                f.reject(error);
            }
        } else {
            // Drain under the monitor; settle outside so continuations cannot re-enter.
            java.util.ArrayList<Future> settled = null;
            synchronized (futuresSync) {
                var map = futuresMap();
                if (!map.isEmpty()) {
                    settled = new java.util.ArrayList<>(map.size());
                    for (String key : map.keySet()) {
                        Future f = map.remove(key);
                        if (f != null) {
                            settled.add(f);
                        }
                    }
                }
            }
            if (Thread.holdsLock(frameLock)) {
                clearDeferredResolvesLocked();
                if (settled != null && !settled.isEmpty()) {
                    deferredSettles.add(new DeferredSettlement(settled, error));
                }
            } else if (settled != null && !settled.isEmpty()) {
                rejectEach(settled, error);
            }
        }
    }

    private static void rejectEach(java.util.List<Future> settled, Object error) {
        Throwable failure = null;
        for (int i = 0, n = settled.size(); i < n; i++) {
            try {
                settled.get(i).reject(error);
            } catch (RuntimeException | Error e) {
                if (failure == null) failure = e;
            }
        }
        if (failure instanceof RuntimeException e) throw e;
        if (failure instanceof Error e) throw e;
    }

    public void reject(Object error) {
        reject(error, (Object) null);
    }

    /**
     * Reset the client by rejecting all pending futures and closing the connection.
     * Called when an unrecoverable error is detected by exchange-specific WS code.
     */
    public void reset(Object error) {
        this.reject(error);
        this.close();
    }

    // ─── Connection management ───

    /**
     * Connect to the WebSocket server. Returns a future that completes when connected.
     * If already connecting/connected, returns the existing future.
     */
    public CompletableFuture<Boolean> connect(int backoffDelay) {
        // The CAS and the read of `connected` must be one atomic unit: onError()
        // clears the flag and swaps in a fresh future under connectedLock, so an
        // unsynchronized reader here could pair a successful CAS with a stale
        // future (or vice versa) and concurrent callers would observe different
        // future references, see https://github.com/ccxt/ccxt/issues/23490 and
        // WsClientConcurrencyTest.testConnectIsAtomic
        synchronized (connectedLock) {
            if (!this.startedConnecting) {
                this.startedConnecting = true;
                if (backoffDelay > 0) {
                    CompletableFuture.delayedExecutor(backoffDelay,
                            java.util.concurrent.TimeUnit.MILLISECONDS, Exchange.VIRTUAL_EXECUTOR)
                            .execute(this::createConnection);
                } else {
                    Exchange.VIRTUAL_EXECUTOR.execute(this::createConnection);
                }
            }
            return this.connected;
        }
    }

    private void createConnection() {
        try {
            URI uri = new URI(this.url);
            String scheme = uri.getScheme();
            String host = uri.getHost();
            int port = uri.getPort();
            if (port == -1) {
                port = "wss".equalsIgnoreCase(scheme) ? 443 : 80;
            }
            boolean ssl = "wss".equalsIgnoreCase(scheme);

            final SslContext sslCtx;
            if (ssl) {
                var sslBuilder = SslContextBuilder.forClient();
                if (!this.validateServerSsl) {
                    sslBuilder.trustManager(InsecureTrustManagerFactory.INSTANCE);
                }
                sslCtx = sslBuilder.build();
            } else {
                sslCtx = null;
            }

            // Netty doesn't auto-attach User-Agent/Origin like browser/node WebSocket
            // libraries do, so we set them ourselves — caller-supplied values win.
            DefaultHttpHeaders requestHeaders = new DefaultHttpHeaders();
            boolean hasUserAgent = false;
            boolean hasOrigin = false;
            if (this.handshakeHeaders != null) {
                for (java.util.Map.Entry<String, String> e : this.handshakeHeaders.entrySet()) {
                    if (e.getKey() == null || e.getValue() == null) continue;
                    requestHeaders.add(e.getKey(), e.getValue());
                    if ("User-Agent".equalsIgnoreCase(e.getKey())) hasUserAgent = true;
                    if ("Origin".equalsIgnoreCase(e.getKey())) hasOrigin = true;
                }
            }
            if (!hasUserAgent) {
                requestHeaders.add("User-Agent", "ccxt/java");
            }
            if (!hasOrigin) {
                String origin = ("wss".equalsIgnoreCase(scheme) ? "https://" : "http://") + host;
                requestHeaders.add("Origin", origin);
            }

            WebSocketClientHandshaker handshaker = WebSocketClientHandshakerFactory.newHandshaker(
                    uri, WebSocketVersion.V13, null, true,
                    requestHeaders, 65536 * 100);

            final WsClientHandler handler = new WsClientHandler(handshaker, this);
            final int finalPort = port;

            // Dual-stack via NioSocketChannel + JDK resolver (no preferIPv4Stack; no HE delay API).

            Bootstrap bootstrap = new Bootstrap();
            bootstrap.group(SHARED_EVENT_LOOP)
                    .channel(NioSocketChannel.class)
                    .handler(new ChannelInitializer<SocketChannel>() {
                        @Override
                        protected void initChannel(SocketChannel ch) {
                            ChannelPipeline pipeline = ch.pipeline();

                            // Proxy support
                            if (proxy != null && !proxy.isEmpty()) {
                                try {
                                    URI proxyUri = new URI(proxy);
                                    if ("socks5".equalsIgnoreCase(proxyUri.getScheme())) {
                                        pipeline.addLast(new Socks5ProxyHandler(
                                                new InetSocketAddress(proxyUri.getHost(), proxyUri.getPort())));
                                    } else {
                                        pipeline.addLast(new HttpProxyHandler(
                                                new InetSocketAddress(proxyUri.getHost(), proxyUri.getPort())));
                                    }
                                } catch (Exception e) {
                                    if (verbose) System.err.println("Proxy config error: " + e.getMessage());
                                }
                            }

                            // SSL
                            if (sslCtx != null) {
                                pipeline.addLast(sslCtx.newHandler(ch.alloc(), host, finalPort));
                            }

                            // HTTP codec for WebSocket handshake
                            pipeline.addLast(new HttpClientCodec());
                            pipeline.addLast(new HttpObjectAggregator(65536 * 100));

                            // WebSocket compression (permessage-deflate). A new instance
                            // per channel is required because WebSocketClientExtensionHandler
                            // is not @Sharable. The flags below match gorilla/websocket
                            // defaults and accept server_no_context_takeover /
                            // client_no_context_takeover (e.g. Coinbase).
                            pipeline.addLast(new WebSocketClientExtensionHandler(
                                    new PerMessageDeflateClientExtensionHandshaker(6, true, 15, true, true)));

                            // Reassemble fragmented frames before handing to our handler.
                            // Without this, bingx/bitrue's large gzip-compressed data frames
                            // are split into a leading BinaryWebSocketFrame + multiple
                            // ContinuationWebSocketFrames; we only consume the first chunk
                            // (truncated gzip → decompress fails → message silently dropped →
                            // watchOrderBook future never resolves). 8 MiB matches Netty docs'
                            // recommended cap for market-data feeds.
                            pipeline.addLast(new WebSocketFrameAggregator(8 * 1024 * 1024));

                            // WebSocket frame handler
                            pipeline.addLast(handler);
                        }
                    });

            bootstrap.connect(host, port).sync();
            handler.handshakeFuture().sync();

        } catch (Exception e) {
            if (this.verbose) {
                System.err.println(getFormattedDate() + "WebSocket connection error: " + e.getMessage());
            }
            this.onError(e);
        }
    }

    private void onOpen() {
        if (this.verbose) {
            System.out.println(getFormattedDate() + "WsClient connected: " + this.url);
        }
        this.isConnected = true;
        this.connectionEstablished = System.currentTimeMillis();
        this.lastPong = this.connectionEstablished;
        this.connected.complete(true);

        // Start ping loop on a virtual thread; keep a reference so close() can interrupt it.
        this.pingThread = Thread.ofVirtual().start(this::pingLoop);
    }

    void onMessage(Object message) {
        // Any frame counts as keepalive, including application-level ping/pong.
        this.lastPong = System.currentTimeMillis();
        if (this.handleMessageCallback == null) return;

        boolean shouldSchedule = false;
        synchronized (inboundLock) {
            if (messageExecutor.isShutdown()) {
                logDroppedFrame();
                return;
            }
            inboundQueue.addLast(message != null ? message : NULL_MESSAGE);
            if (!drainScheduled) {
                drainScheduled = true;
                shouldSchedule = true;
            }
        }
        if (shouldSchedule) scheduleInboundDrain();
    }

    void enqueueInboundClose(Object reason) {
        enqueueInboundTerminal(new InboundClose(reason));
    }

    void enqueueInboundError(Throwable cause) {
        enqueueInboundTerminal(new InboundError(cause));
    }

    private void enqueueInboundTerminal(InboundTerminal terminal) {
        boolean shouldSchedule = false;
        boolean deliverNow = false;
        synchronized (inboundLock) {
            if (messageExecutor.isShutdown()) {
                deliverNow = true;
            } else {
                inboundQueue.addLast(terminal);
                if (!drainScheduled) {
                    drainScheduled = true;
                    shouldSchedule = true;
                }
            }
        }
        if (deliverNow) {
            terminal.deliver(this);
        } else if (shouldSchedule) {
            scheduleInboundDrain();
        }
    }

    private void scheduleInboundDrain() {
        try {
            messageExecutor.execute(drainInboundTask);
        } catch (java.util.concurrent.RejectedExecutionException e) {
            java.util.List<InboundTerminal> pendingTerminals = null;
            boolean droppedData = false;
            synchronized (inboundLock) {
                Object item;
                while ((item = inboundQueue.pollFirst()) != null) {
                    if (item instanceof InboundTerminal terminal) {
                        if (pendingTerminals == null) {
                            pendingTerminals = new java.util.ArrayList<>(2);
                        }
                        pendingTerminals.add(terminal);
                    } else {
                        droppedData = true;
                    }
                }
                drainScheduled = false;
            }
            if (droppedData) {
                logDroppedFrame();
            }
            if (pendingTerminals != null) {
                deliverTerminals(pendingTerminals);
            }
        }
    }

    private void deliverTerminals(java.util.List<InboundTerminal> terminals) {
        Throwable failure = null;
        for (int i = 0, n = terminals.size(); i < n; i++) {
            try {
                terminals.get(i).deliver(this);
            } catch (RuntimeException | Error e) {
                if (failure == null) failure = e;
            }
        }
        if (failure instanceof RuntimeException e) throw e;
        if (failure instanceof Error e) throw e;
    }

    private void rescheduleDrainAfterFailure() {
        boolean shouldSchedule = false;
        synchronized (inboundLock) {
            if (inboundQueue.isEmpty()) {
                drainScheduled = false;
            } else {
                shouldSchedule = true;
            }
        }
        if (shouldSchedule) {
            scheduleInboundDrain();
        }
    }

    private void logDroppedFrame() {
        if (this.verbose) {
            System.out.println(getFormattedDate() + "Dropping frame after executor shutdown: " + this.url);
        }
    }

    private int takeDataChunkLocked(Object[] dest, int max) {
        int n = 0;
        while (n < max) {
            Object next = inboundQueue.peekFirst();
            if (next == null || next instanceof InboundTerminal) {
                break;
            }
            dest[n++] = inboundQueue.removeFirst();
        }
        return n;
    }

    private void drainBatchLocked(Object[] scratch, int firstCount) {
        int drained = 0;
        int count = firstCount;
        while (true) {
            int i = 0;
            try {
                for (; i < count; i++) {
                    Object message = scratch[i];
                    scratch[i] = null;
                    processQueuedMessage(message == NULL_MESSAGE ? null : message);
                }
            } finally {
                for (int j = i; j < count; j++) {
                    scratch[j] = null;
                }
            }
            drained += count;
            if (drained >= MAX_DRAIN_BATCH) {
                return;
            }
            synchronized (inboundLock) {
                count = takeDataChunkLocked(scratch, MAX_DRAIN_BATCH - drained);
                if (count == 0) {
                    return;
                }
            }
        }
    }

    private void deliverTerminalInDrain(InboundTerminal terminal) {
        try {
            terminal.deliver(this);
        } catch (RuntimeException | Error e) {
            rescheduleDrainAfterFailure();
            throw e;
        }
    }

    private void drainInboundQueue() {
        Object[] scratch = this.drainScratch;
        if (scratch == null) {
            scratch = new Object[MAX_DRAIN_BATCH];
            this.drainScratch = scratch;
        }
        while (true) {
            InboundTerminal terminal = null;
            int firstCount = 0;
            synchronized (inboundLock) {
                Object head = inboundQueue.peekFirst();
                if (head == null) {
                    drainScheduled = false;
                    return;
                }
                if (head instanceof InboundTerminal t) {
                    inboundQueue.removeFirst();
                    terminal = t;
                } else {
                    firstCount = takeDataChunkLocked(scratch, MAX_DRAIN_BATCH);
                }
            }
            if (terminal != null) {
                deliverTerminalInDrain(terminal);
                continue;
            }
            // Drain frames arriving during decode/dispatch up to MAX_DRAIN_BATCH before settling,
            // stopping before any queued terminal sentinel so pre-close data settles first.
            try {
                java.util.ArrayList<DeferredSettlement> toDrain = null;
                try {
                    synchronized (frameLock) {
                        try {
                            drainBatchLocked(scratch, firstCount);
                        } finally {
                            toDrain = finishFrameLocked();
                        }
                    }
                } finally {
                    if (toDrain != null) drainSettlements(toDrain);
                }
            } catch (RuntimeException | Error e) {
                // A throwing settlement must not strand later batches or queued terminals.
                rescheduleDrainAfterFailure();
                if (e instanceof Error error) throw error;
                this.reject(e);
                return;
            }
        }
    }

    public void onPong() {
        this.lastPong = System.currentTimeMillis();
        if (this.verbose) {
            System.out.println(getFormattedDate() + "Pong received: " + this.lastPong);
        }
    }

    void onClose(Object reason) {
        if (this.verbose) {
            System.out.println(getFormattedDate() + "WsClient closed: " + this.url + " reason: " + reason);
        }
        this.isConnected = false;
        synchronized (connectedLock) {
            this.startedConnecting = false;
        }
        // this.error stays set: BaseExchange.onClose reads it as the terminal marker
        if (this.onCloseCallback != null) {
            this.onCloseCallback.accept(this, reason);
        }
    }

    // mirrors js Client.onError: set the error marker, reset, notify the
    // exchange. the connected future always rotates; the lock elects one winner
    // for the rest when the transport error, a late onClose and a close race.
    public void onError(Object err) {
        if (this.verbose) {
            System.err.println( getFormattedDate() + "WsClient error on " + this.url + ": " + err);
        }
        Throwable t = (err instanceof Throwable th)
                ? th
                : new RuntimeException(String.valueOf(err));

        // Wrap raw Netty / I/O / SSL exceptions in NetworkError so the test
        // harness's isTemporaryFailure() check (instanceof OperationFailed)
        // treats them as transient — matches Python's `NetworkError(str(e))`
        // behaviour. Without this, a handshake 4xx or socket reset propagates
        // out of `watch()` as the raw WebSocketHandshakeException and tests
        // mark it as a fatal failure instead of retrying.
        Throwable wrapped = wrapAsNetworkError(t);
        this.isConnected = false;

        // Complete-then-replace: surface the error to current awaiters and
        // install a fresh future for the next connect() attempt.
        synchronized (connectedLock) {
            if (!this.connected.isDone()) {
                this.connected.completeExceptionally(wrapped);
            }
            this.connected = new CompletableFuture<>();
            // cleared only after the fresh future is installed - a connect() caller
            // that wins the CAS must be guaranteed to read the new future
            this.startedConnecting = false;
        }

        synchronized (futuresSync) {
            if (this.error != null) {
                return;
            }
            this.error = wrapped;
        }
        this.subscriptionsMap().clear();
        this.reject(wrapped); // no messageHash: rejects every pending future

        if (this.onErrorCallback != null) {
            this.onErrorCallback.accept(this, wrapped);
        }
    }

    /** See onError — wraps connection-level exceptions in NetworkError. */
    private static Throwable wrapAsNetworkError(Throwable t) {
        if (t instanceof io.github.ccxt.errors.BaseError) {
            return t;
        }
        String pkg = t.getClass().getName();
        boolean isNetwork =
            pkg.startsWith("io.netty.")
            || t instanceof java.net.SocketException
            || t instanceof java.net.UnknownHostException
            || t instanceof java.io.IOException
            || t instanceof java.util.concurrent.TimeoutException
            || t instanceof javax.net.ssl.SSLException;
        if (!isNetwork) return t;
        String msg = t.getMessage() != null ? t.getMessage() : t.getClass().getSimpleName();
        io.github.ccxt.errors.NetworkError wrapped =
                new io.github.ccxt.errors.NetworkError(msg);
        wrapped.initCause(t);
        return wrapped;
    }

    // ─── Ping/Pong keep-alive ───

    private void pingLoop() {
        try {
            Thread.sleep(this.keepAlive);
            long now = System.currentTimeMillis();
            if (this.lastPong == 0) {
                this.lastPong = now;
            }

            while (this.keepAlive > 0 && this.isConnected) {
                now = System.currentTimeMillis();
                if (this.lastPong + this.keepAlive * this.maxPingPongMisses < now) {
                    this.onError(new RuntimeException(
                          getFormattedDate() + "Connection to " + this.url + " lost, no pong within " + this.keepAlive + "ms"));
                    break;
                }

                if (this.pingCallback != null) {
                    try {
                        Object pingResult = this.pingCallback.apply(this);
                        if (pingResult != null) {
                            this.send(pingResult);
                        } else {
                            // callback was not overriden we still need to send the frame
                            if (this.channel != null && this.channel.isActive()) {
                                if (this.verbose) {
                                    System.out.println(getFormattedDate() + "Ping Frame: " + this.lastPong);
                                }
                                this.channel.writeAndFlush(new PingWebSocketFrame());
                            }
                        }
                    } catch (Exception pingEx) {
                        this.onError(pingEx);
                        break;
                    }
                } else if (this.channel != null && this.channel.isActive()) {
                    if (this.verbose) {
                        System.out.println(getFormattedDate() + "Ping Frame: " + this.lastPong);
                    }
                    this.channel.writeAndFlush(new PingWebSocketFrame());
                }

                Thread.sleep(this.keepAlive);
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (Exception e) {
            if (this.verbose) {
                System.err.println(getFormattedDate() + "PingLoop error: " + e.getMessage());
            }
            this.onError(e);
        }
    }

    // ─── Send ───

    /**
     * Send a message over the WebSocket. Accepts String or Object (serialized to JSON).
     * Returns a CompletableFuture that completes when the message is flushed to the network.
     * Callers should handle the returned future to detect send failures.
     */
    public CompletableFuture<Void> send(Object message) {
        if (this.isMock) {
            // static ws tests: record the outgoing frame so the test can assert it,
            // non-json text frames (e.g. interactivebrokers 'sbd+...') are kept as the raw string
            String mockJson = null;
            try {
                if (message instanceof String s) {
                    mockJson = s;
                } else {
                    mockJson = JSON_MAPPER.writeValueAsString(message);
                }
                this.mockSentMessages.add(JSON_MAPPER.readValue(mockJson, Object.class));
            } catch (Exception e) {
                if (mockJson != null) {
                    this.mockSentMessages.add(mockJson);
                }
            }
            return CompletableFuture.completedFuture(null);
        }
        String json;
        if (message instanceof String s) {
            json = s;
        } else {
            try {
                json = JSON_MAPPER.writeValueAsString(message);
            } catch (Exception e) {
                json = String.valueOf(message);
            }
        }

        if (this.verbose) {
            System.out.println(getFormattedDate() +  "Sending: " + json);
        }

        if (this.channel != null && this.channel.isActive()) {
            CompletableFuture<Void> result = new CompletableFuture<>();
            this.channel.writeAndFlush(new TextWebSocketFrame(json)).addListener(future -> completeWriteFuture(future, result));
            return result;
        }
        return CompletableFuture.failedFuture(
                new RuntimeException("WebSocket not connected: " + this.url));
    }

    /**
     * Close the WebSocket connection and reject all pending futures.
     * Does not set this.error: reset() closes on app-level errors and the
     * registry entry is then detached by BaseExchange.onClose's error == null guard.
     */
    public void close() {
        if (this.verbose) {
            System.out.println("WsClient closing: " + this.url);
        }
        if (this.channel != null && this.channel.isActive()) {
            this.channel.writeAndFlush(new CloseWebSocketFrame());
        }
        this.isConnected = false;
        synchronized (connectedLock) {
            this.startedConnecting = false;
        }

        // Wake the ping loop so it exits without waiting for the next keepAlive tick.
        Thread pt = this.pingThread;
        if (pt != null) {
            pt.interrupt();
        }

        // Drain under futuresSync, then settle outside the monitor.
        // Prefer closeReason (ExchangeClosedByUser) over a bare RuntimeException.
        Throwable rejectionReason = (this.closeReason != null)
                ? this.closeReason
                : new io.github.ccxt.errors.ExchangeClosedByUser("Connection closed by the user");
        java.util.ArrayList<Future> settled = null;
        synchronized (futuresSync) {
            var map = futuresMap();
            if (!map.isEmpty()) {
                settled = new java.util.ArrayList<>(map.size());
                for (String key : map.keySet()) {
                    Future f = map.remove(key);
                    if (f != null && !f.isDone()) {
                        settled.add(f);
                    }
                }
            }
        }
        if (Thread.holdsLock(frameLock)) {
            clearDeferredResolvesLocked();
            if (settled != null && !settled.isEmpty()) {
                deferredSettles.add(new DeferredSettlement(settled, rejectionReason));
            }
        } else if (settled != null && !settled.isEmpty()) {
            rejectEach(settled, rejectionReason);
        }

        messageExecutor.shutdown();
    }

    /**
     * Delayed graceful executor shutdown for a discarded client: a synchronous
     * shutdown rejects in-flight frames, omitting it leaks the executor. If the
     * client reconnects before the timer fires, the shutdown is disarmed so a
     * later disconnect can re-arm it.
     */
    public void scheduleExecutorShutdown() {
        if (executorShutdownScheduled.compareAndSet(false, true)) {
            CompletableFuture.delayedExecutor(executorShutdownDelayMs,
                    java.util.concurrent.TimeUnit.MILLISECONDS, Exchange.VIRTUAL_EXECUTOR)
                    .execute(this::shutdownExecutorIfDisconnected);
        }
    }

    private static Object parseJsonOrText(byte[] utf8) {
        if (looksLikeJson(utf8)) {
            try {
                return JSON_OBJECT_READER.readValue(utf8);
            } catch (Exception ignored) {
            }
        }
        return new String(utf8, StandardCharsets.UTF_8);
    }

    private static boolean looksLikeJson(byte[] utf8) {
        int i = 0;
        int len = utf8.length;
        if (len >= 3 && (utf8[0] & 0xFF) == 0xEF && (utf8[1] & 0xFF) == 0xBB && (utf8[2] & 0xFF) == 0xBF) {
            i = 3;
        }
        while (i < len) {
            byte b = utf8[i];
            if (b == ' ' || b == '\t' || b == '\r' || b == '\n') {
                i++;
                continue;
            }
            return b == '{' || b == '[' || b == '"' || b == '-'
                    || (b >= '0' && b <= '9')
                    || b == 't' || b == 'f' || b == 'n';
        }
        return false;
    }

    private Object decodeInboundMessage(Object message) {
        if (message instanceof RawTextFrame raw) {
            return parseJsonOrText(raw.utf8());
        }
        if (message instanceof RawBinaryFrame raw) {
            byte[] data = raw.data();
            if (!this.decompressBinary) {
                return data;
            }
            byte[] payload = data;
            if (looksLikeGzip(data)) {
                try {
                    payload = decompressGzipBytes(data);
                } catch (Exception ignored) {
                }
            } else if (looksLikeRawDeflate(data)) {
                try {
                    payload = decompressDeflateBytes(data);
                } catch (Exception ignored) {
                }
            }
            return parseJsonOrText(payload);
        }
        return message;
    }

    private void processQueuedMessage(Object message) {
        try {
            Object decoded = decodeInboundMessage(message);
            if (this.verbose) {
                System.out.println(getFormattedDate() + "OnMessage:" + decoded);
            }
            BiConsumer<WsClient, Object> cb = this.handleMessageCallback;
            if (cb != null) {
                cb.accept(this, decoded);
            }
        } catch (Exception e) {
            if (this.verbose) {
                System.err.println("handleMessage error: " + e.getMessage());
            }
            this.reject(e);
        }
    }

    private static void completeWriteFuture(io.netty.util.concurrent.Future<? super Void> future, CompletableFuture<Void> result) {
        if (future.isSuccess()) {
            result.complete(null);
        } else {
            result.completeExceptionally(future.cause());
        }
    }

    private void shutdownExecutorIfDisconnected() {
        // Serialize with connect()'s CAS on startedConnecting.
        synchronized (connectedLock) {
            if (this.isConnected || this.startedConnecting) {
                executorShutdownScheduled.set(false);
                return;
            }
            messageExecutor.shutdown();
        }
    }

    /** For tests and consumers verifying cleanup. */
    public boolean isMessageExecutorShutdown() {
        return messageExecutor.isShutdown();
    }

    // ─── Binary decompression (matches C# lines 393-471) ───
    // Note: Netty handles WebSocket frame aggregation before our handler sees frames,
    // so multi-frame deflate messages are already reassembled at this point.

    private static byte[] decompressGzipBytes(byte[] data) {
        try (ByteArrayInputStream bais = new ByteArrayInputStream(data);
             GZIPInputStream gis = new GZIPInputStream(bais)) {
            return gis.readAllBytes();
        } catch (Exception e) {
            throw new RuntimeException("GZIP decompression failed", e);
        }
    }

    private static byte[] decompressDeflateBytes(byte[] data) {
        Inflater inflater = new Inflater(true); // raw deflate (no header)
        try {
            inflater.setInput(data);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            while (!inflater.finished()) {
                int count = inflater.inflate(buf);
                if (count == 0 && inflater.needsInput()) break;
                out.write(buf, 0, count);
            }
            return out.toByteArray();
        } catch (Exception e) {
            throw new RuntimeException("Deflate decompression failed", e);
        } finally {
            inflater.end();
        }
    }

    private static boolean looksLikeGzip(byte[] data) {
        return data.length >= 2 && (data[0] & 0xFF) == 0x1f && (data[1] & 0xFF) == 0x8b;
    }

    private static boolean looksLikeRawDeflate(byte[] data) {
        if (data.length < 1) return false;
        int btype = (data[0] >> 1) & 0b11;
        return btype == 0b01 || btype == 0b10;
    }

    // ─── Netty WebSocket frame handler ───

    // Note: SimpleChannelInboundHandler with channelRead0 auto-releases ByteBuf references
    // (including BinaryWebSocketFrame content), so no manual ReferenceCountUtil.release() is needed.
    static class WsClientHandler extends SimpleChannelInboundHandler<Object> {

        private final WebSocketClientHandshaker handshaker;
        private final WsClient wsClient;
        private ChannelPromise handshakePromise;

        WsClientHandler(WebSocketClientHandshaker handshaker, WsClient wsClient) {
            this.handshaker = handshaker;
            this.wsClient = wsClient;
        }

        private ChannelFuture handshakeFuture() {
            return handshakePromise;
        }

        @Override
        public void handlerAdded(ChannelHandlerContext ctx) {
            handshakePromise = ctx.newPromise();
        }

        @Override
        public void channelActive(ChannelHandlerContext ctx) {
            handshaker.handshake(ctx.channel());
            wsClient.channel = ctx.channel();
        }

        @Override
        public void channelInactive(ChannelHandlerContext ctx) {
            // Mirror JS/Python/PHP/Go which all construct a NetworkError at the
            // WS close site (e.g. ts/src/base/ws/Client.ts onClose:298,
            // python/ccxt/async_support/base/ws/client.py:224). Passing a String
            // here would let it propagate through cleanupWsClient unwrapped and
            // surface as a plain RuntimeException, defeating the test harness's
            // OperationFailed-based retry path.
            NetworkError reason = new NetworkError("connection closed by remote server");
            if (handshaker.isHandshakeComplete()) {
                wsClient.enqueueInboundClose(reason);
            } else {
                wsClient.onClose(reason);
            }
        }

        @Override
        protected void channelRead0(ChannelHandlerContext ctx, Object msg) throws Exception {
            Channel ch = ctx.channel();

            if (!handshaker.isHandshakeComplete()) {
                try {
                    handshaker.finishHandshake(ch, (FullHttpResponse) msg);
                    handshakePromise.setSuccess();
                    wsClient.onOpen();
                } catch (WebSocketHandshakeException e) {
                    handshakePromise.setFailure(e);
                    wsClient.onError(e);
                }
                return;
            }

            if (msg instanceof FullHttpResponse response) {
                throw new IllegalStateException(
                        "Unexpected FullHttpResponse (status=" + response.status() + ")");
            }

            WebSocketFrame frame = (WebSocketFrame) msg;

            if (frame instanceof TextWebSocketFrame textFrame) {
                // Defer UTF-8 + JSON decoding to the drain loop so Netty reads bursts into the queue.
                ByteBuf content = textFrame.content();
                byte[] data = new byte[content.readableBytes()];
                content.getBytes(content.readerIndex(), data);
                wsClient.onMessage(new RawTextFrame(data));

            } else if (frame instanceof BinaryWebSocketFrame binaryFrame) {
                ByteBuf content = binaryFrame.content();
                byte[] data = new byte[content.readableBytes()];
                content.getBytes(content.readerIndex(), data);
                wsClient.onMessage(new RawBinaryFrame(data));

            } else if (frame instanceof PingWebSocketFrame pingFrame) {
                // RFC 6455 §5.5.3: a Pong frame sent in response to a Ping frame
                // must echo the Ping's application data. Without this reply,
                // Binance closes the stream with `1008 Pong timeout`.
                if (wsClient.verbose) {
                    System.out.println(getFormattedDate() + "Received Ping Frame will respond with Pong");
                }
                ctx.writeAndFlush(new PongWebSocketFrame(pingFrame.content().retain()));

            } else if (frame instanceof PongWebSocketFrame) {
                wsClient.onPong();

            } else if (frame instanceof CloseWebSocketFrame closeFrame) {
                wsClient.enqueueInboundClose(new NetworkError(
                    "connection closed by remote server, closing code " + closeFrame.statusCode()
                    + " " + closeFrame.reasonText()));
            }
        }

        @Override
        public void exceptionCaught(ChannelHandlerContext ctx, Throwable cause) {
            boolean postHandshake = handshaker.isHandshakeComplete();
            if (handshakePromise != null && !handshakePromise.isDone()) {
                handshakePromise.setFailure(cause);
            }
            if (postHandshake) {
                wsClient.enqueueInboundError(cause);
            } else {
                wsClient.onError(cause);
            }
            ctx.close();
        }
    }
}
