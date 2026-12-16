package io.github.ccxt.ws;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;

import io.netty.bootstrap.ServerBootstrap;
import io.netty.channel.*;
import io.netty.channel.nio.NioEventLoopGroup;
import io.netty.channel.socket.SocketChannel;
import io.netty.channel.socket.nio.NioServerSocketChannel;
import io.netty.handler.codec.http.HttpObjectAggregator;
import io.netty.handler.codec.http.HttpServerCodec;
import io.netty.handler.codec.http.websocketx.TextWebSocketFrame;
import io.netty.handler.codec.http.websocketx.WebSocketFrame;
import io.netty.handler.codec.http.websocketx.WebSocketServerProtocolHandler;

import java.net.InetSocketAddress;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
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
}
