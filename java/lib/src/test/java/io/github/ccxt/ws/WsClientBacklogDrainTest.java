package io.github.ccxt.ws;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;

import io.github.ccxt.errors.NetworkError;
import io.netty.bootstrap.ServerBootstrap;
import io.netty.channel.*;
import io.netty.channel.embedded.EmbeddedChannel;
import io.netty.channel.nio.NioEventLoopGroup;
import io.netty.channel.socket.SocketChannel;
import io.netty.channel.socket.nio.NioServerSocketChannel;
import io.netty.handler.codec.http.DefaultHttpHeaders;
import io.netty.handler.codec.http.FullHttpRequest;
import io.netty.handler.codec.http.FullHttpResponse;
import io.netty.handler.codec.http.HttpObjectAggregator;
import io.netty.handler.codec.http.HttpServerCodec;
import io.netty.handler.codec.http.websocketx.CloseWebSocketFrame;
import io.netty.handler.codec.http.websocketx.TextWebSocketFrame;
import io.netty.handler.codec.http.websocketx.WebSocketClientHandshaker;
import io.netty.handler.codec.http.websocketx.WebSocketFrame;
import io.netty.handler.codec.http.websocketx.WebSocketFrameDecoder;
import io.netty.handler.codec.http.websocketx.WebSocketFrameEncoder;
import io.netty.handler.codec.http.websocketx.WebSocketServerProtocolHandler;
import io.netty.handler.codec.http.websocketx.WebSocketVersion;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.IntStream;

@Timeout(10)
class WsClientBacklogDrainTest {

    @Test
    void consumerSeesEntireBufferedBacklogInOrder() throws Exception {
        assertEquals(50, drainBacklog(50), "consumer must see the last buffered update");
    }

    @Test
    void consumerWakesAtBatchLimitBeforeRemainingFrames() throws Exception {
        // Frame 0 plus 1023 queued frames fills the 1024-frame cap before settling.
        assertEquals(1023, drainBacklog(1200), "consumer must wake at the first batch boundary");
    }

    @Test
    void failedSettlementDoesNotStrandTheNextBatch() throws Exception {
        CountDownLatch handled = new CountDownLatch(1);
        WsClient client = new WsClient("wss://example.invalid/ws", null, (c, message) -> {
            if (message == null) {
                handled.countDown();
            } else if ("first".equals(message)) {
                c.resolve(message, "broken");
            }
        }, null, null, null, false, 0, false, true);
        try {
            client.futures.put("broken", new Future() {
                @Override public void resolve(Object value) {
                    client.onMessage(null);
                    throw new IllegalStateException();
                }
            });
            client.onMessage("first");
            assertTrue(handled.await(5, TimeUnit.SECONDS), "queued null frame was not delivered");
        } finally {
            client.close();
        }
    }

    @Test
    void nettyWireBurstDrainsOffEventLoopAndCoalescesWakeups() throws Exception {
        EventLoopGroup boss = new NioEventLoopGroup(1);
        EventLoopGroup worker = new NioEventLoopGroup(1);
        Channel listenCh = null;
        Channel serverCh = null;
        WsClient client = null;
        try {
            CompletableFuture<Channel> accepted = new CompletableFuture<>();
            ServerBootstrap b = new ServerBootstrap();
            b.group(boss, worker)
                    .channel(NioServerSocketChannel.class)
                    .childOption(ChannelOption.TCP_NODELAY, true)
                    .childHandler(new ChannelInitializer<SocketChannel>() {
                        @Override
                        protected void initChannel(SocketChannel ch) {
                            ChannelPipeline p = ch.pipeline();
                            p.addLast(new HttpServerCodec());
                            p.addLast(new HttpObjectAggregator(65536));
                            p.addLast(new WebSocketServerProtocolHandler("/ws", null, true));
                            p.addLast(new SimpleChannelInboundHandler<WebSocketFrame>() {
                                @Override
                                public void userEventTriggered(ChannelHandlerContext ctx, Object evt) throws Exception {
                                    if (evt instanceof WebSocketServerProtocolHandler.HandshakeComplete) {
                                        accepted.complete(ctx.channel());
                                    }
                                    super.userEventTriggered(ctx, evt);
                                }
                                @Override
                                protected void channelRead0(ChannelHandlerContext ctx, WebSocketFrame frame) {}
                            });
                        }
                    });
            listenCh = b.bind(new InetSocketAddress("127.0.0.1", 0)).sync().channel();
            int port = ((InetSocketAddress) listenCh.localAddress()).getPort();
            AtomicInteger latest = new AtomicInteger(0);
            client = new WsClient("ws://127.0.0.1:" + port + "/ws", null, (c, message) -> {
                if (!(message instanceof Map<?, ?> m)) return;
                int seq = ((Number) m.get("seq")).intValue();
                long deadline = System.nanoTime() + 50_000L;
                while (System.nanoTime() < deadline) {}
                latest.set(seq);
                c.resolve(latest, "book");
            }, c -> null, (c, r) -> {}, (c, e) -> {}, false, 0L, false, true);
            client.connect(0).get(5, TimeUnit.SECONDS);
            serverCh = accepted.get(5, TimeUnit.SECONDS);
            final int burst = 200;
            Future firstFut = client.future("book");
            Channel sc = serverCh;
            for (int i = 1; i <= burst; i++) {
                sc.write(new TextWebSocketFrame("{\"seq\":" + i + "}"));
            }
            sc.flush();
            firstFut.getFuture().get(5, TimeUnit.SECONDS);
            int wakeups = 1;
            while (latest.get() < burst) {
                Future f = client.future("book");
                if (latest.get() >= burst) break;
                f.getFuture().get(5, TimeUnit.SECONDS);
                wakeups++;
            }
            assertEquals(burst, latest.get());
            assertTrue(wakeups < 20, "expected Netty wire burst to coalesce wakeups, got " + wakeups);
        } finally {
            if (client != null) client.close();
            if (serverCh != null) serverCh.close().syncUninterruptibly();
            if (listenCh != null) listenCh.close().syncUninterruptibly();
            worker.shutdownGracefully(0, 1, TimeUnit.SECONDS).syncUninterruptibly();
            boss.shutdownGracefully(0, 1, TimeUnit.SECONDS).syncUninterruptibly();
        }
    }

    private static int drainBacklog(int count) throws InterruptedException {
        CountDownLatch started = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        CountDownLatch consumerWoke = new CountDownLatch(1);
        CountDownLatch handled = new CountDownLatch(count);
        List<Integer> order = new ArrayList<>();
        AtomicInteger latest = new AtomicInteger();
        AtomicInteger observed = new AtomicInteger();
        WsClient client = new WsClient("wss://example.invalid/ws", null, (c, message) -> {
            int id = (Integer) message;
            order.add(id);
            try {
                if (id == 0) {
                    started.countDown();
                    release.await();
                    return;
                }
                latest.set(id);
                c.resolve(latest, "book");
                // Give a prematurely woken consumer a chance to observe the partial batch.
                if (id == 2) consumerWoke.await(50, TimeUnit.MILLISECONDS);
                handled.countDown();
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException(e);
            }
        }, null, null, null, false, 0, false, true);

        try {
            client.onMessage(0);
            assertTrue(started.await(5, TimeUnit.SECONDS), "frame 0 must block the executor");
            for (int i = 1; i <= count; i++) client.onMessage(i);
            client.future("book").getFuture().thenAccept(book -> {
                observed.set(latest.get());
                consumerWoke.countDown();
            });
            release.countDown();
            assertTrue(consumerWoke.await(5, TimeUnit.SECONDS), "consumer did not wake");
            assertTrue(handled.await(5, TimeUnit.SECONDS), "backlog did not drain");
            assertEquals(IntStream.rangeClosed(0, count).boxed().toList(), order);
            return observed.get();
        } finally {
            release.countDown();
            client.close();
        }
    }

    private static class StubHandshaker extends WebSocketClientHandshaker {
        private final boolean complete;

        StubHandshaker(boolean complete) {
            super(URI.create("ws://example.invalid/"), WebSocketVersion.V13, null,
                    new DefaultHttpHeaders(), 65536);
            this.complete = complete;
        }

        @Override public boolean isHandshakeComplete() { return complete; }
        @Override protected FullHttpRequest newHandshakeRequest() { return null; }
        @Override protected void verify(FullHttpResponse response) {}
        @Override protected WebSocketFrameDecoder newWebsocketDecoder() { return null; }
        @Override protected WebSocketFrameEncoder newWebSocketEncoder() { return null; }
    }

    @Test
    void preCloseFramesDispatchAndSettleBeforeCloseFrame() throws Exception {
        CountDownLatch blockerStarted = new CountDownLatch(1);
        CountDownLatch releaseBlocker = new CountDownLatch(1);
        CountDownLatch onCloseCalled = new CountDownLatch(1);
        List<String> events = Collections.synchronizedList(new ArrayList<>());
        WsClient client = new WsClient("wss://example.invalid/ws", null, (c, msg) -> {
            if ("blocker".equals(msg)) {
                blockerStarted.countDown();
                try {
                    releaseBlocker.await();
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
                return;
            }
            if (msg instanceof Map<?, ?> m) {
                int seq = ((Number) m.get("seq")).intValue();
                events.add("msg:" + seq);
                c.resolve("val-" + seq, "data");
            }
        }, c -> null, (c, reason) -> {
            c.reject(reason);
            events.add("close");
            onCloseCalled.countDown();
        }, (c, err) -> {}, false, 0L, false, true);
        EmbeddedChannel ch = null;
        try {
            client.onMessage("blocker");
            assertTrue(blockerStarted.await(5, TimeUnit.SECONDS), "blocker frame did not start");
            ch = new EmbeddedChannel(new WsClient.WsClientHandler(new StubHandshaker(true), client));
            Future dataFut = client.future("data");
            dataFut.getFuture().thenAccept(v -> events.add("settled:" + v));
            Future otherFut = client.future("other");

            ch.writeInbound(new TextWebSocketFrame("{\"seq\":1}"));
            ch.writeInbound(new TextWebSocketFrame("{\"seq\":2}"));
            ch.writeInbound(new CloseWebSocketFrame(1000, "bye"));

            assertEquals(1, onCloseCalled.getCount(),
                    "CloseWebSocketFrame must not run onClose before queued data frames drain");
            releaseBlocker.countDown();

            assertTrue(onCloseCalled.await(5, TimeUnit.SECONDS), "onClose did not run after drain");
            assertEquals("val-2", dataFut.getFuture().get(5, TimeUnit.SECONDS),
                    "pre-close data future must resolve with latest pre-close frame");
            ExecutionException ee = assertThrows(ExecutionException.class,
                    () -> otherFut.getFuture().get(5, TimeUnit.SECONDS));
            assertInstanceOf(NetworkError.class, ee.getCause());
            assertTrue(ee.getCause().getMessage().contains("1000"),
                    "expected close code in NetworkError, got: " + ee.getCause().getMessage());
            assertEquals(List.of("msg:1", "msg:2", "settled:val-2", "close"), events);
        } finally {
            releaseBlocker.countDown();
            if (ch != null) ch.finishAndReleaseAll();
            client.close();
        }
    }

    @Test
    void preCloseFramesDispatchAndSettleBeforeChannelInactive() throws Exception {
        CountDownLatch blockerStarted = new CountDownLatch(1);
        CountDownLatch releaseBlocker = new CountDownLatch(1);
        CountDownLatch onCloseCalled = new CountDownLatch(1);
        List<String> events = Collections.synchronizedList(new ArrayList<>());
        WsClient client = new WsClient("wss://example.invalid/ws", null, (c, msg) -> {
            if ("blocker".equals(msg)) {
                blockerStarted.countDown();
                try {
                    releaseBlocker.await();
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
                return;
            }
            if (msg instanceof Map<?, ?> m) {
                int seq = ((Number) m.get("seq")).intValue();
                events.add("msg:" + seq);
                c.resolve("val-" + seq, "data");
            }
        }, c -> null, (c, reason) -> {
            c.reject(reason);
            events.add("close");
            onCloseCalled.countDown();
        }, (c, err) -> {}, false, 0L, false, true);
        EmbeddedChannel ch = null;
        try {
            client.onMessage("blocker");
            assertTrue(blockerStarted.await(5, TimeUnit.SECONDS), "blocker frame did not start");
            ch = new EmbeddedChannel(new WsClient.WsClientHandler(new StubHandshaker(true), client));
            Future dataFut = client.future("data");
            dataFut.getFuture().thenAccept(v -> events.add("settled:" + v));
            Future otherFut = client.future("other");

            ch.writeInbound(new TextWebSocketFrame("{\"seq\":1}"));
            ch.writeInbound(new TextWebSocketFrame("{\"seq\":2}"));
            ch.close().syncUninterruptibly();

            assertEquals(1, onCloseCalled.getCount(),
                    "channelInactive must not run onClose before queued data frames drain");
            releaseBlocker.countDown();

            assertTrue(onCloseCalled.await(5, TimeUnit.SECONDS), "onClose did not run after drain");
            assertEquals("val-2", dataFut.getFuture().get(5, TimeUnit.SECONDS));
            ExecutionException ee = assertThrows(ExecutionException.class,
                    () -> otherFut.getFuture().get(5, TimeUnit.SECONDS));
            assertInstanceOf(NetworkError.class, ee.getCause());
            assertEquals(List.of("msg:1", "msg:2", "settled:val-2", "close"), events);
        } finally {
            releaseBlocker.countDown();
            if (ch != null) ch.finishAndReleaseAll();
            client.close();
        }
    }

    @Test
    void preErrorFramesDispatchAndSettleBeforeExceptionCaught() throws Exception {
        CountDownLatch blockerStarted = new CountDownLatch(1);
        CountDownLatch releaseBlocker = new CountDownLatch(1);
        CountDownLatch onErrorCalled = new CountDownLatch(1);
        CountDownLatch onCloseCalled = new CountDownLatch(1);
        List<String> events = Collections.synchronizedList(new ArrayList<>());
        WsClient client = new WsClient("wss://example.invalid/ws", null, (c, msg) -> {
            if ("blocker".equals(msg)) {
                blockerStarted.countDown();
                try {
                    releaseBlocker.await();
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
                return;
            }
            if (msg instanceof Map<?, ?> m) {
                int seq = ((Number) m.get("seq")).intValue();
                events.add("msg:" + seq);
                c.resolve("val-" + seq, "data");
            }
        }, c -> null, (c, reason) -> {
            events.add("close");
            onCloseCalled.countDown();
        }, (c, err) -> {
            events.add("error");
            onErrorCalled.countDown();
        }, false, 0L, false, true);
        EmbeddedChannel ch = null;
        try {
            client.onMessage("blocker");
            assertTrue(blockerStarted.await(5, TimeUnit.SECONDS), "blocker frame did not start");
            ch = new EmbeddedChannel(new WsClient.WsClientHandler(new StubHandshaker(true), client));
            Future dataFut = client.future("data");
            dataFut.getFuture().thenAccept(v -> events.add("settled:" + v));
            Future otherFut = client.future("other");

            ch.writeInbound(new TextWebSocketFrame("{\"seq\":1}"));
            ch.writeInbound(new TextWebSocketFrame("{\"seq\":2}"));
            ch.pipeline().fireExceptionCaught(new IOException("peer reset"));

            assertEquals(1, onErrorCalled.getCount(),
                    "post-handshake exceptionCaught must not run onError before queued data frames drain");
            releaseBlocker.countDown();

            assertTrue(onErrorCalled.await(5, TimeUnit.SECONDS), "onError did not run after drain");
            assertTrue(onCloseCalled.await(5, TimeUnit.SECONDS), "onClose did not run after ctx.close()");
            assertEquals("val-2", dataFut.getFuture().get(5, TimeUnit.SECONDS));
            ExecutionException ee = assertThrows(ExecutionException.class,
                    () -> otherFut.getFuture().get(5, TimeUnit.SECONDS));
            assertInstanceOf(NetworkError.class, ee.getCause());
            assertEquals(List.of("msg:1", "msg:2", "settled:val-2", "error", "close"), events);
        } finally {
            releaseBlocker.countDown();
            if (ch != null) ch.finishAndReleaseAll();
            client.close();
        }
    }

    @Test
    void nettyLoopbackPreCloseFramesSettleBeforeCloseTeardown() throws Exception {
        EventLoopGroup boss = new NioEventLoopGroup(1);
        EventLoopGroup worker = new NioEventLoopGroup(1);
        Channel listenCh = null;
        Channel serverCh = null;
        WsClient client = null;
        CountDownLatch blockerStarted = new CountDownLatch(1);
        CountDownLatch releaseBlocker = new CountDownLatch(1);
        CountDownLatch onCloseCalled = new CountDownLatch(1);
        List<String> events = Collections.synchronizedList(new ArrayList<>());
        try {
            CompletableFuture<Channel> accepted = new CompletableFuture<>();
            ServerBootstrap b = new ServerBootstrap();
            b.group(boss, worker)
                    .channel(NioServerSocketChannel.class)
                    .childOption(ChannelOption.TCP_NODELAY, true)
                    .childHandler(new ChannelInitializer<SocketChannel>() {
                        @Override
                        protected void initChannel(SocketChannel ch) {
                            ChannelPipeline p = ch.pipeline();
                            p.addLast(new HttpServerCodec());
                            p.addLast(new HttpObjectAggregator(65536));
                            p.addLast(new WebSocketServerProtocolHandler("/ws", null, true));
                            p.addLast(new SimpleChannelInboundHandler<WebSocketFrame>() {
                                @Override
                                public void userEventTriggered(ChannelHandlerContext ctx, Object evt) throws Exception {
                                    if (evt instanceof WebSocketServerProtocolHandler.HandshakeComplete) {
                                        accepted.complete(ctx.channel());
                                    }
                                    super.userEventTriggered(ctx, evt);
                                }
                                @Override
                                protected void channelRead0(ChannelHandlerContext ctx, WebSocketFrame frame) {}
                            });
                        }
                    });
            listenCh = b.bind(new InetSocketAddress("127.0.0.1", 0)).sync().channel();
            int port = ((InetSocketAddress) listenCh.localAddress()).getPort();
            client = new WsClient("ws://127.0.0.1:" + port + "/ws", null, (c, message) -> {
                if (!(message instanceof Map<?, ?> m)) return;
                int seq = ((Number) m.get("seq")).intValue();
                if (seq == 0) {
                    blockerStarted.countDown();
                    try {
                        releaseBlocker.await();
                    } catch (InterruptedException e) {
                        Thread.currentThread().interrupt();
                    }
                    return;
                }
                events.add("msg:" + seq);
                c.resolve("val-" + seq, "data");
            }, c -> null, (c, reason) -> {
                c.reject(reason);
                events.add("close");
                onCloseCalled.countDown();
            }, (c, err) -> {}, false, 0L, false, true);
            client.connect(0).get(5, TimeUnit.SECONDS);
            serverCh = accepted.get(5, TimeUnit.SECONDS);

            serverCh.writeAndFlush(new TextWebSocketFrame("{\"seq\":0}")).sync();
            assertTrue(blockerStarted.await(5, TimeUnit.SECONDS), "frame 0 did not block executor");

            Future dataFut = client.future("data");
            dataFut.getFuture().thenAccept(v -> events.add("settled:" + v));
            Future otherFut = client.future("other");

            for (int i = 1; i <= 5; i++) {
                serverCh.write(new TextWebSocketFrame("{\"seq\":" + i + "}"));
            }
            serverCh.writeAndFlush(new CloseWebSocketFrame(1000, "server-bye"))
                    .addListener(ChannelFutureListener.CLOSE)
                    .sync();
            serverCh.closeFuture().sync();

            assertFalse(onCloseCalled.await(150, TimeUnit.MILLISECONDS),
                    "Netty close/inactive must wait for queued pre-close data frames to drain");
            releaseBlocker.countDown();

            assertTrue(onCloseCalled.await(5, TimeUnit.SECONDS), "onClose did not fire after drain");
            assertEquals("val-5", dataFut.getFuture().get(5, TimeUnit.SECONDS),
                    "pre-close future must resolve with final pre-close frame");
            ExecutionException ee = assertThrows(ExecutionException.class,
                    () -> otherFut.getFuture().get(5, TimeUnit.SECONDS));
            assertInstanceOf(NetworkError.class, ee.getCause());
            List<String> snap;
            synchronized (events) {
                snap = new ArrayList<>(events);
            }
            assertTrue(snap.size() >= 7, "expected 5 messages, settlement, and close; got " + snap);
            assertEquals(List.of("msg:1", "msg:2", "msg:3", "msg:4", "msg:5", "settled:val-5", "close"),
                    snap.subList(0, 7));
        } finally {
            releaseBlocker.countDown();
            if (client != null) client.close();
            if (serverCh != null) serverCh.close().syncUninterruptibly();
            if (listenCh != null) listenCh.close().syncUninterruptibly();
            worker.shutdownGracefully(0, 1, TimeUnit.SECONDS).syncUninterruptibly();
            boss.shutdownGracefully(0, 1, TimeUnit.SECONDS).syncUninterruptibly();
        }
    }

    @Test
    void terminalCallbacksRunImmediatelyWhenExecutorShutDownOrPreHandshake() throws Exception {
        AtomicInteger closeCalls = new AtomicInteger(0);
        AtomicInteger errorCalls = new AtomicInteger(0);
        WsClient shutDownClient = new WsClient("wss://example.invalid/ws", null,
                (c, msg) -> {}, c -> null,
                (c, reason) -> closeCalls.incrementAndGet(),
                (c, err) -> errorCalls.incrementAndGet(),
                false, 0L, false, true);
        shutDownClient.close();
        assertTrue(shutDownClient.isMessageExecutorShutdown());

        EmbeddedChannel ch1 = new EmbeddedChannel(
                new WsClient.WsClientHandler(new StubHandshaker(true), shutDownClient));
        try {
            ch1.writeInbound(new CloseWebSocketFrame(1000, "after-shutdown"));
            assertEquals(1, closeCalls.get(),
                    "CloseWebSocketFrame must invoke onClose immediately when executor is shut down");
            ch1.pipeline().fireExceptionCaught(new IOException("after-shutdown-err"));
            assertEquals(1, errorCalls.get(),
                    "exceptionCaught must invoke onError immediately when executor is shut down");
            assertTrue(closeCalls.get() >= 2,
                    "channelInactive must invoke onClose immediately when executor is shut down");
        } finally {
            ch1.finishAndReleaseAll();
        }

        CountDownLatch blockerStarted = new CountDownLatch(1);
        CountDownLatch releaseBlocker = new CountDownLatch(1);
        AtomicInteger preHandshakeErrors = new AtomicInteger(0);
        WsClient preHandshakeClient = new WsClient("wss://example.invalid/ws", null, (c, msg) -> {
            blockerStarted.countDown();
            try {
                releaseBlocker.await();
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        }, c -> null, (c, reason) -> {}, (c, err) -> preHandshakeErrors.incrementAndGet(),
                false, 0L, false, true);
        EmbeddedChannel ch2 = null;
        try {
            preHandshakeClient.onMessage("block");
            assertTrue(blockerStarted.await(5, TimeUnit.SECONDS));
            ch2 = new EmbeddedChannel(
                    new WsClient.WsClientHandler(new StubHandshaker(false), preHandshakeClient));
            ch2.pipeline().fireExceptionCaught(new IOException("pre-handshake-fail"));
            assertEquals(1, preHandshakeErrors.get(),
                    "pre-handshake exceptionCaught must invoke onError immediately");
        } finally {
            releaseBlocker.countDown();
            if (ch2 != null) ch2.finishAndReleaseAll();
            preHandshakeClient.close();
        }
    }

    @Test
    void latestWinsDeferredResolveReturnsFinalFreshObjectInBatch() throws Exception {
        CountDownLatch blockerStarted = new CountDownLatch(1);
        CountDownLatch releaseBlocker = new CountDownLatch(1);
        CountDownLatch allHandled = new CountDownLatch(50);
        WsClient client = new WsClient("wss://example.invalid/ws", null, (c, msg) -> {
            int id = (Integer) msg;
            if (id == 0) {
                blockerStarted.countDown();
                try {
                    releaseBlocker.await();
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
                return;
            }
            // Fresh immutable object per frame (like watchTicker).
            c.resolve(Map.of("seq", id), "ticker");
            allHandled.countDown();
        }, null, null, null, false, 0L, false, true);
        try {
            client.onMessage(0);
            assertTrue(blockerStarted.await(5, TimeUnit.SECONDS));
            for (int i = 1; i <= 50; i++) {
                client.onMessage(i);
            }
            Future tickerFut = client.future("ticker");
            releaseBlocker.countDown();
            assertTrue(allHandled.await(5, TimeUnit.SECONDS));
            assertEquals(Map.of("seq", 50), tickerFut.getFuture().get(5, TimeUnit.SECONDS),
                    "fresh-object watch must wake with the final frame in the batch, not frame 1");

            // Distinct hashes settle in FIFO order with each hash's latest payload (including null).
            List<String> order = Collections.synchronizedList(new ArrayList<>());
            CountDownLatch orderDone = new CountDownLatch(4);
            Future fA = client.future("A");
            Future fB = client.future("B");
            Future fC = client.future("C");
            Future fD = client.future("D");
            fA.getFuture().thenAccept(v -> {
                order.add("A:" + v);
                orderDone.countDown();
            });
            fB.getFuture().thenAccept(v -> {
                order.add("B:" + v);
                orderDone.countDown();
            });
            fC.getFuture().thenAccept(v -> {
                order.add("C:" + v);
                orderDone.countDown();
            });
            fD.getFuture().thenAccept(v -> {
                order.add("D:" + v);
                orderDone.countDown();
            });
            client.runFrame(() -> {
                client.resolve("a1", "A");
                client.resolve("b1", "B");
                client.resolve("a2", "A");
                client.resolve("c1", "C");
                client.resolve("b2", "B");
                client.resolve("a3", "A");
                client.resolve("d1", "D");
                client.resolve(null, "D");
                assertFalse(fA.isDone());
                assertFalse(fB.isDone());
                assertFalse(fC.isDone());
                assertFalse(fD.isDone());
            });
            // The ticker's active drainer may finish these callbacks after runFrame returns.
            assertTrue(orderDone.await(5, TimeUnit.SECONDS), "timed out waiting for all four settlements");
            assertEquals(List.of("A:a3", "B:b2", "C:c1", "D:null"), order,
                    "distinct hashes must settle in FIFO order with each hash's latest payload");
        } finally {
            releaseBlocker.countDown();
            client.close();
        }
    }

    @Test
    void writeOnceRejectPreservationInSameBatch() throws Exception {
        WsClient client = new WsClient("wss://example.invalid/ws", null,
                (c, msg) -> {}, null, null, null, false, 0L, false, true);
        try {
            // 1) resolve then reject on same hash: resolve stays intact, reject routes to rejections.
            Future f1 = client.future("h1");
            RuntimeException err = new RuntimeException("late-err");
            client.runFrame(() -> {
                client.resolve("v1", "h1");
                client.reject(err, "h1");
            });
            assertEquals("v1", f1.getFuture().get(5, TimeUnit.SECONDS),
                    "later reject in same batch must not clobber deferred resolve");
            assertSame(err, client.rejections.get("h1"),
                    "later reject after deferred resolve must route to rejections");
            Future f1Next = client.future("h1");
            ExecutionException ee1 = assertThrows(ExecutionException.class,
                    () -> f1Next.getFuture().get(5, TimeUnit.SECONDS));
            assertSame(err, ee1.getCause());

            // 2) resolve -> reject -> resolve: pre-error deferred resolve stays frozen at v1,
            //    and the trailing resolve still clears the retained rejection.
            Future f2 = client.future("h2");
            client.runFrame(() -> {
                client.resolve("v1", "h2");
                client.reject(err, "h2");
                client.resolve("v2", "h2");
            });
            assertEquals("v1", f2.getFuture().get(5, TimeUnit.SECONDS));
            assertFalse(client.rejections.containsKey("h2"),
                    "resolve after retained rejection must clear stale rejection");

            // 3) reject then resolve on same hash: resolve must not clobber deferred reject.
            Future f3 = client.future("h3");
            client.runFrame(() -> {
                client.reject(err, "h3");
                client.resolve("v1", "h3");
            });
            ExecutionException ee3 = assertThrows(ExecutionException.class,
                    () -> f3.getFuture().get(5, TimeUnit.SECONDS),
                    "later resolve in same batch must not clobber deferred reject");
            assertSame(err, ee3.getCause());

            // 4) resolve(h4) then reject-all(null): h4 still resolves while other pending futures reject.
            Future f4 = client.future("h4");
            Future other = client.future("other");
            client.runFrame(() -> {
                client.resolve("v4", "h4");
                client.reject(err);
            });
            assertEquals("v4", f4.getFuture().get(5, TimeUnit.SECONDS));
            ExecutionException eeOther = assertThrows(ExecutionException.class,
                    () -> other.getFuture().get(5, TimeUnit.SECONDS));
            assertSame(err, eeOther.getCause());
        } finally {
            client.close();
        }
    }
}
