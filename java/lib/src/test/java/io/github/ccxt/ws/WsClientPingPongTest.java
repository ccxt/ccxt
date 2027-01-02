package io.github.ccxt.ws;

import static io.github.ccxt.TestSupport.wsClient;
import static org.junit.jupiter.api.Assertions.*;

import io.netty.buffer.*;
import io.netty.channel.embedded.EmbeddedChannel;
import io.netty.handler.codec.http.*;
import io.netty.handler.codec.http.websocketx.*;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;

/** Verifies WsClientHandler echoes server-initiated Ping frames as Pong with identical payload. */
class WsClientPingPongTest {
    private static class AlwaysCompleteHandshaker extends WebSocketClientHandshaker {
        AlwaysCompleteHandshaker() { super(URI.create("ws://example.invalid/"), WebSocketVersion.V13, null, new DefaultHttpHeaders(), 65536); }
        @Override public boolean isHandshakeComplete() { return true; }
        @Override protected FullHttpRequest newHandshakeRequest() { return null; }
        @Override protected void verify(FullHttpResponse response) {}
        @Override protected WebSocketFrameDecoder newWebsocketDecoder() { return null; }
        @Override protected WebSocketFrameEncoder newWebSocketEncoder() { return null; }
    }

    @Test void inboundPingMustTriggerOutboundPongWithSamePayload() {
        WsClient client = wsClient("wss://example.invalid/ws");
        try {
            var ch = new EmbeddedChannel(new WsClient.WsClientHandler(new AlwaysCompleteHandshaker(), client));
            byte[] payload = "binance-ping-payload".getBytes(StandardCharsets.UTF_8);
            ch.writeInbound(new PingWebSocketFrame(Unpooled.wrappedBuffer(payload)));
            ch.flushOutbound();
            var pong = assertInstanceOf(PongWebSocketFrame.class, ch.readOutbound(), "must reply with PongWebSocketFrame");
            ByteBuf content = pong.content();
            byte[] echoed = new byte[content.readableBytes()];
            content.getBytes(content.readerIndex(), echoed);
            assertArrayEquals(payload, echoed, "Pong reply must echo ping payload");
            ch.finish();
        } finally { client.close(); }
    }
}
