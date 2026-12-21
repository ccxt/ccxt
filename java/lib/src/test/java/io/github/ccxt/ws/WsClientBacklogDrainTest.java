package io.github.ccxt.ws;

import static org.junit.jupiter.api.Assertions.*;

import io.github.ccxt.errors.NetworkError;
import io.github.ccxt.errors.RequestTimeout;
import io.netty.bootstrap.ServerBootstrap;
import io.netty.channel.*;
import io.netty.channel.embedded.EmbeddedChannel;
import io.netty.channel.nio.NioEventLoopGroup;
import io.netty.channel.socket.SocketChannel;
import io.netty.channel.socket.nio.NioServerSocketChannel;
import io.netty.handler.codec.http.*;
import io.netty.handler.codec.http.websocketx.*;
import java.io.IOException;
import java.net.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;
import java.util.function.*;
import java.util.stream.IntStream;
import org.junit.jupiter.api.*;

@Timeout(10)
class WsClientBacklogDrainTest {

    @Test
    void drainsBufferedBacklogInOrderAndStopsAtBatchLimit() throws Exception {
        drainBacklog(50, 50);
        // Frame 0 plus 1023 queued frames fills the 1024-frame cap before settling.
        drainBacklog(1200, 1023);
    }

    @Test
    void failedSettlementDoesNotStrandTheNextBatch() throws Exception {
        CountDownLatch handled = new CountDownLatch(1);
        WsClient client = wsClient((c, msg) -> {
            if (msg == null) handled.countDown();
            else if ("first".equals(msg)) c.resolve(msg, "broken");
        });
        try {
            client.futures.put("broken", new Future() {
                @Override public void resolve(Object v) { client.onMessage(null); throw new IllegalStateException(); }
            });
            client.onMessage("first");
            await(handled);
        } finally { client.close(); }
    }

    @Test
    void nettyWireBurstDrainsOffEventLoopAndCoalescesWakeups() throws Exception {
        AtomicInteger latest = new AtomicInteger();
        try (Loopback lb = Loopback.open((c, msg) -> {
            if (!(msg instanceof Map<?, ?> m)) return;
            for (long end = System.nanoTime() + 50_000L; System.nanoTime() < end; ) {}
            latest.set(((Number) m.get("seq")).intValue());
            c.resolve(latest, "book");
        }, (c, r) -> {})) {
            Future f = lb.client.future("book");
            sendSeqs(lb.server, 1, 200);
            lb.server.flush();
            int wakeups = 0;
            do {
                await(f);
                wakeups++;
                if (latest.get() >= 200) break;
                f = lb.client.future("book");
            } while (latest.get() < 200);
            assertEquals(200, latest.get());
            assertTrue(wakeups < 20, "expected Netty wire burst to coalesce wakeups, got " + wakeups);
        }
    }

    @Test
    void preTerminalFramesDispatchAndSettleBeforeTerminal() throws Exception {
        assertPreTerminal(ch -> ch.writeInbound(new CloseWebSocketFrame(1000, "bye")),
                true, false, "1000", List.of("msg:1", "msg:2", "settled:val-2", "close"));
        assertPreTerminal(ch -> ch.close().syncUninterruptibly(),
                true, false, null, List.of("msg:1", "msg:2", "settled:val-2", "close"));
        assertPreTerminal(ch -> ch.pipeline().fireExceptionCaught(new IOException("peer reset")),
                false, true, null, List.of("msg:1", "msg:2", "settled:val-2", "error", "close"));
    }

    @Test
    void nettyLoopbackPreCloseFramesSettleBeforeCloseTeardown() throws Exception {
        CountDownLatch started = new CountDownLatch(1), release = new CountDownLatch(1), closed = new CountDownLatch(1);
        List<String> events = Collections.synchronizedList(new ArrayList<>());
        try (Loopback lb = Loopback.open((c, msg) -> {
            if (!(msg instanceof Map<?, ?> m)) return;
            int seq = ((Number) m.get("seq")).intValue();
            if (seq == 0) { blockOn(started, release); return; }
            events.add("msg:" + seq);
            c.resolve("val-" + seq, "data");
        }, (c, r) -> { c.reject(r); events.add("close"); closed.countDown(); })) {
            try {
                lb.server.writeAndFlush(seqFrame(0)).sync();
                await(started);
                Future data = lb.client.future("data"), other = lb.client.future("other");
                data.getFuture().thenAccept(v -> events.add("settled:" + v));
                sendSeqs(lb.server, 1, 5);
                lb.server.writeAndFlush(new CloseWebSocketFrame(1000, "bye")).addListener(ChannelFutureListener.CLOSE).sync();
                lb.server.closeFuture().sync();
                assertFalse(closed.await(150, TimeUnit.MILLISECONDS), "close must wait for queued data");
                release.countDown();
                await(closed);
                assertEquals("val-5", await(data));
                assertInstanceOf(NetworkError.class, awaitErr(other));
                synchronized (events) {
                    assertTrue(events.size() >= 7, "got " + events);
                    assertEquals(List.of("msg:1", "msg:2", "msg:3", "msg:4", "msg:5", "settled:val-5", "close"), events.subList(0, 7));
                }
            } finally { release.countDown(); }
        }
    }

    @Test
    void terminalCallbacksRunImmediatelyWhenExecutorShutDownOrPreHandshake() throws Exception {
        AtomicInteger closes = new AtomicInteger(), errors = new AtomicInteger(), preErrors = new AtomicInteger();
        WsClient down = wsClient("wss://example.invalid/ws", (c, m) -> {}, (c, r) -> closes.incrementAndGet(), (c, e) -> errors.incrementAndGet());
        down.close();
        assertTrue(down.isMessageExecutorShutdown());
        EmbeddedChannel ch1 = embedded(down, true);
        try {
            ch1.writeInbound(new CloseWebSocketFrame(1000, "after-shutdown"));
            assertEquals(1, closes.get());
            ch1.pipeline().fireExceptionCaught(new IOException("after-shutdown-err"));
            assertEquals(1, errors.get());
            assertTrue(closes.get() >= 2);
        } finally { ch1.finishAndReleaseAll(); }
        CountDownLatch started = new CountDownLatch(1), release = new CountDownLatch(1);
        WsClient pre = wsClient("wss://example.invalid/ws", (c, m) -> blockOn(started, release), (c, r) -> {}, (c, e) -> preErrors.incrementAndGet());
        EmbeddedChannel ch2 = null;
        try {
            pre.onMessage("block");
            await(started);
            ch2 = embedded(pre, false);
            ch2.pipeline().fireExceptionCaught(new IOException("pre-handshake-fail"));
            assertEquals(1, preErrors.get());
        } finally {
            release.countDown();
            if (ch2 != null) ch2.finishAndReleaseAll();
            pre.close();
        }
    }

    @Test
    void latestWinsFifoAndWriteOnceRejectInSameBatch() throws Exception {
        WsClient client = wsClient((c, m) -> {});
        RuntimeException err = new RuntimeException("late-err");
        try {
            List<String> order = Collections.synchronizedList(new ArrayList<>());
            CountDownLatch done = new CountDownLatch(4);
            List<Future> futs = new ArrayList<>();
            for (String h : List.of("A", "B", "C", "D")) {
                Future f = client.future(h);
                f.getFuture().thenAccept(v -> { order.add(h + ":" + v); done.countDown(); });
                futs.add(f);
            }
            client.runFrame(() -> {
                for (String[] kv : new String[][] {{"A","a1"},{"B","b1"},{"A","a2"},{"C","c1"},{"B","b2"},{"A","a3"},{"D","d1"},{"D",null}})
                    client.resolve(kv[1], kv[0]);
                for (Future f : futs) assertFalse(f.isDone());
            });
            await(done);
            assertEquals(List.of("A:a3", "B:b2", "C:c1", "D:null"), order);

            Future f1 = client.future("h1");
            client.runFrame(() -> { client.resolve("v1", "h1"); client.reject(err, "h1"); });
            assertEquals("v1", await(f1));
            assertSame(err, client.rejections.get("h1"));
            assertSame(err, awaitErr(client.future("h1")));

            Future f2 = client.future("h2");
            client.runFrame(() -> { client.resolve("v1", "h2"); client.reject(err, "h2"); client.resolve("v2", "h2"); });
            assertEquals("v1", await(f2));
            assertFalse(client.rejections.containsKey("h2"));

            Future f3 = client.future("h3");
            client.runFrame(() -> { client.reject(err, "h3"); client.resolve("v1", "h3"); });
            assertSame(err, awaitErr(f3));

            Future f4 = client.future("h4"), other = client.future("other");
            client.runFrame(() -> { client.resolve("v4", "h4"); client.reject(err); });
            assertEquals("v4", await(f4));
            assertSame(err, awaitErr(other));
        } finally { client.close(); }
    }

    @Test
    void resetAndKeepAliveTimeoutLifecycle() throws Exception {
        try (Loopback lb = Loopback.open((c, m) -> {}, (c, r) -> {}, (c, e) -> {}, 60_000L)) {
            assertEquals(2, lb.client.maxPingPongMisses);
            Future pending = lb.client.future("before-reset");
            RuntimeException desync = new RuntimeException("desync");
            lb.client.reset(desync);
            assertSame(desync, awaitErr(pending));
            assertTrue(lb.client.isConnected && !lb.client.isMessageExecutorShutdown() && lb.server.isActive());
        }
        AtomicReference<Object> timeoutErr = new AtomicReference<>();
        CountDownLatch timedOut = new CountDownLatch(1);
        try (Loopback lb = Loopback.open((c, m) -> {}, (c, r) -> {}, (c, e) -> {
            timeoutErr.set(e);
            timedOut.countDown();
        }, 80L)) {
            Future pending = lb.client.future("before-timeout");
            lb.client.lastPong = System.currentTimeMillis() - 5000;
            await(timedOut);
            assertInstanceOf(RequestTimeout.class, timeoutErr.get());
            assertInstanceOf(RequestTimeout.class, awaitErr(pending));
            assertTrue(lb.server.closeFuture().await(5, TimeUnit.SECONDS), "keepalive timeout must close channel");
        }
    }

    private static void drainBacklog(int count, int expected) throws Exception {
        CountDownLatch started = new CountDownLatch(1), release = new CountDownLatch(1),
                woke = new CountDownLatch(1), handled = new CountDownLatch(count);
        List<Integer> order = new ArrayList<>();
        AtomicInteger latest = new AtomicInteger(), observed = new AtomicInteger();
        AtomicReference<Object> settled = new AtomicReference<>();
        WsClient client = wsClient((c, msg) -> {
            int id = (Integer) msg;
            order.add(id);
            if (id == 0) { blockOn(started, release); return; }
            latest.set(id);
            c.resolve(Map.of("seq", id), "book");
            // Give a prematurely woken consumer a chance to observe the partial batch.
            if (id == 2) try { woke.await(50, TimeUnit.MILLISECONDS); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
            handled.countDown();
        });
        try {
            client.onMessage(0);
            await(started);
            for (int i = 1; i <= count; i++) client.onMessage(i);
            client.future("book").getFuture().thenAccept(v -> { observed.set(latest.get()); settled.set(v); woke.countDown(); });
            release.countDown();
            await(woke);
            await(handled);
            assertEquals(IntStream.rangeClosed(0, count).boxed().toList(), order);
            assertEquals(expected, observed.get());
            assertEquals(Map.of("seq", expected), settled.get());
        } finally { release.countDown(); client.close(); }
    }

    private static void assertPreTerminal(Consumer<EmbeddedChannel> trigger, boolean rejectOnClose,
            boolean expectError, String closeCode, List<String> expected) throws Exception {
        CountDownLatch started = new CountDownLatch(1), release = new CountDownLatch(1),
                closed = new CountDownLatch(1), errored = new CountDownLatch(1);
        List<String> events = Collections.synchronizedList(new ArrayList<>());
        WsClient client = wsClient("wss://example.invalid/ws", (c, msg) -> {
            if ("blocker".equals(msg)) { blockOn(started, release); return; }
            if (msg instanceof Map<?, ?> m) {
                int seq = ((Number) m.get("seq")).intValue();
                events.add("msg:" + seq);
                c.resolve("val-" + seq, "data");
            }
        }, (c, r) -> { if (rejectOnClose) c.reject(r); events.add("close"); closed.countDown(); },
           (c, e) -> { events.add("error"); errored.countDown(); });
        EmbeddedChannel ch = null;
        try {
            client.onMessage("blocker");
            await(started);
            ch = embedded(client, true);
            Future data = client.future("data"), other = client.future("other");
            data.getFuture().thenAccept(v -> events.add("settled:" + v));
            ch.writeInbound(seqFrame(1), seqFrame(2));
            trigger.accept(ch);
            assertEquals(1, (expectError ? errored : closed).getCount(), "terminal ran before queued data drained");
            release.countDown();
            if (expectError) await(errored);
            await(closed);
            assertEquals("val-2", await(data));
            Throwable cause = assertInstanceOf(NetworkError.class, awaitErr(other));
            if (closeCode != null) assertTrue(cause.getMessage().contains(closeCode), cause.getMessage());
            assertEquals(expected, events);
        } finally {
            release.countDown();
            if (ch != null) ch.finishAndReleaseAll();
            client.close();
        }
    }

    private static WsClient wsClient(BiConsumer<WsClient, Object> onMsg) {
        return wsClient("wss://example.invalid/ws", onMsg, null, null);
    }
    private static WsClient wsClient(String url, BiConsumer<WsClient, Object> onMsg,
            BiConsumer<WsClient, Object> onClose, BiConsumer<WsClient, Object> onErr) {
        return new WsClient(url, null, onMsg, c -> null, onClose, onErr, false, 0L, false, true);
    }
    private static EmbeddedChannel embedded(WsClient c, boolean complete) {
        return new EmbeddedChannel(new WsClient.WsClientHandler(new WebSocketClientHandshaker(
                URI.create("ws://example.invalid/"), WebSocketVersion.V13, null, new DefaultHttpHeaders(), 65536) {
            @Override public boolean isHandshakeComplete() { return complete; }
            @Override protected FullHttpRequest newHandshakeRequest() { return null; }
            @Override protected void verify(FullHttpResponse r) {}
            @Override protected WebSocketFrameDecoder newWebsocketDecoder() { return null; }
            @Override protected WebSocketFrameEncoder newWebSocketEncoder() { return null; }
        }, c));
    }
    private static TextWebSocketFrame seqFrame(int i) { return new TextWebSocketFrame("{\"seq\":" + i + "}"); }
    private static void sendSeqs(Channel ch, int from, int to) { for (int i = from; i <= to; i++) ch.write(seqFrame(i)); }
    private static void await(CountDownLatch l) throws Exception { assertTrue(l.await(5, TimeUnit.SECONDS)); }
    private static Object await(Future f) throws Exception { return f.getFuture().get(5, TimeUnit.SECONDS); }
    private static Throwable awaitErr(Future f) { return assertThrows(ExecutionException.class, () -> await(f)).getCause(); }
    private static void blockOn(CountDownLatch started, CountDownLatch release) {
        started.countDown();
        try { release.await(); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
    }

    private record Loopback(EventLoopGroup group, Channel listen, Channel server, WsClient client) implements AutoCloseable {
        static Loopback open(BiConsumer<WsClient, Object> onMsg, BiConsumer<WsClient, Object> onClose) throws Exception {
            return open(onMsg, onClose, (cl, e) -> {}, 0L);
        }
        static Loopback open(BiConsumer<WsClient, Object> onMsg, BiConsumer<WsClient, Object> onClose,
                BiConsumer<WsClient, Object> onErr, long keepAlive) throws Exception {
            EventLoopGroup g = new NioEventLoopGroup(1);
            CompletableFuture<Channel> accepted = new CompletableFuture<>();
            Channel listen = null;
            WsClient c = null;
            try {
                listen = new ServerBootstrap().group(g).channel(NioServerSocketChannel.class)
                        .childOption(ChannelOption.TCP_NODELAY, true)
                        .childHandler(new ChannelInitializer<SocketChannel>() {
                            @Override protected void initChannel(SocketChannel ch) {
                                ch.pipeline().addLast(new HttpServerCodec(), new HttpObjectAggregator(65536),
                                        new WebSocketServerProtocolHandler("/ws", null, true),
                                        new SimpleChannelInboundHandler<WebSocketFrame>() {
                                            @Override public void userEventTriggered(ChannelHandlerContext ctx, Object evt) throws Exception {
                                                if (evt instanceof WebSocketServerProtocolHandler.HandshakeComplete) accepted.complete(ctx.channel());
                                                super.userEventTriggered(ctx, evt);
                                            }
                                            @Override protected void channelRead0(ChannelHandlerContext ctx, WebSocketFrame f) {}
                                        });
                            }
                        }).bind(new InetSocketAddress("127.0.0.1", 0)).sync().channel();
                c = new WsClient("ws://127.0.0.1:" + ((InetSocketAddress) listen.localAddress()).getPort() + "/ws",
                        null, onMsg, keepAlive > 0 ? cl -> "ping" : cl -> null, onClose, onErr, false, keepAlive, false, true);
                c.connect(0).get(5, TimeUnit.SECONDS);
                return new Loopback(g, listen, accepted.get(5, TimeUnit.SECONDS), c);
            } catch (Exception e) { new Loopback(g, listen, accepted.getNow(null), c).close(); throw e; }
        }
        @Override public void close() {
            if (client != null) client.close();
            if (server != null) server.close().syncUninterruptibly();
            if (listen != null) listen.close().syncUninterruptibly();
            group.shutdownGracefully(0, 1, TimeUnit.SECONDS).syncUninterruptibly();
        }
    }
}
