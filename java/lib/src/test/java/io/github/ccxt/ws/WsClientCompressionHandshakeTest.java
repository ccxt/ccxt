package io.github.ccxt.ws;

import static io.github.ccxt.TestSupport.wsClient;
import static org.junit.jupiter.api.Assertions.*;

import io.netty.bootstrap.ServerBootstrap;
import io.netty.buffer.Unpooled;
import io.netty.channel.*;
import io.netty.channel.nio.NioEventLoopGroup;
import io.netty.channel.socket.SocketChannel;
import io.netty.channel.socket.nio.NioServerSocketChannel;
import io.netty.handler.codec.http.*;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Base64;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.*;

/** Verifies WsClient handshakes against permessage-deflate no-context-takeover servers and creates per-pipeline handlers. */
class WsClientCompressionHandshakeTest {
    private static final String WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
    @FunctionalInterface private interface PortBody { void run(int port) throws Exception; }

    private static class CoinbaseLikeHandshakeResponder extends SimpleChannelInboundHandler<FullHttpRequest> {
        @Override protected void channelRead0(ChannelHandlerContext ctx, FullHttpRequest req) throws Exception {
            String key = req.headers().get(HttpHeaderNames.SEC_WEBSOCKET_KEY);
            String accept = Base64.getEncoder().encodeToString(
                    MessageDigest.getInstance("SHA-1").digest((key + WS_GUID).getBytes(StandardCharsets.UTF_8)));
            var resp = new DefaultFullHttpResponse(HttpVersion.HTTP_1_1, HttpResponseStatus.SWITCHING_PROTOCOLS, Unpooled.EMPTY_BUFFER);
            resp.headers().set(HttpHeaderNames.UPGRADE, "websocket").set(HttpHeaderNames.CONNECTION, "Upgrade")
                    .set(HttpHeaderNames.SEC_WEBSOCKET_ACCEPT, accept)
                    .set(HttpHeaderNames.SEC_WEBSOCKET_EXTENSIONS, "permessage-deflate; server_no_context_takeover; client_no_context_takeover");
            ctx.writeAndFlush(resp);
        }
    }

    private static void withServer(PortBody body) throws Exception {
        EventLoopGroup boss = new NioEventLoopGroup(1), worker = new NioEventLoopGroup(2);
        Channel server = null;
        try {
            server = new ServerBootstrap().group(boss, worker).channel(NioServerSocketChannel.class)
                    .childHandler(new ChannelInitializer<SocketChannel>() {
                        @Override protected void initChannel(SocketChannel ch) {
                            ch.pipeline().addLast(new HttpServerCodec(), new HttpObjectAggregator(65536), new CoinbaseLikeHandshakeResponder());
                        }
                    }).bind(new InetSocketAddress("127.0.0.1", 0)).sync().channel();
            body.run(((InetSocketAddress) server.localAddress()).getPort());
        } finally {
            if (server != null) server.close().sync();
            worker.shutdownGracefully();
            boss.shutdownGracefully();
        }
    }

    @Test @Timeout(value = 15, unit = TimeUnit.SECONDS)
    void wsClientHandshakesAgainstNoContextDeflateServer() throws Exception {
        withServer(port -> {
            WsClient client = wsClient("ws://127.0.0.1:" + port + "/ws");
            try {
                assertTrue(Boolean.TRUE.equals(client.connect(0).get(10, TimeUnit.SECONDS)));
                assertTrue(client.isConnected);
            } finally { client.close(); }
        });
    }

    @Test @Timeout(value = 15, unit = TimeUnit.SECONDS)
    void multipleWsClientsCanShareTheCompressionHandlerSetup() throws Exception {
        withServer(port -> {
            WsClient a = wsClient("ws://127.0.0.1:" + port + "/ws/a");
            WsClient b = wsClient("ws://127.0.0.1:" + port + "/ws/b");
            try {
                assertTrue(a.connect(0).get(8, TimeUnit.SECONDS), "first client must connect cleanly");
                assertTrue(b.connect(0).get(8, TimeUnit.SECONDS), "second client must connect (per-pipeline handler)");
            } finally { a.close(); b.close(); }
        });
    }
}
