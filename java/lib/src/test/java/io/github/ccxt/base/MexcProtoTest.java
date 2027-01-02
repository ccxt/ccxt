package io.github.ccxt.base;

import static org.junit.jupiter.api.Assertions.*;

import io.github.ccxt.base.exchanges.MexcExchange;
import io.github.ccxt.errors.BadResponse;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.junit.jupiter.api.Test;

class MexcProtoTest {
    private final MexcExchange exchange = new MexcExchange();
    private static final HexFormat HEX = HexFormat.of();

    @Test void decodesBookTickerDepthBatchAndPrivateDeal() {
        byte[] ticker = HEX.parseHex("0a3473706f74407075626c69632e61676772652e626f6f6b5469636b65722e76332e6170692e7062"
            + "403130306d7340425443555344541a074254435553445430bc87b8d39634da133c0a0838313333362e36391209342e"
            + "393331363039341a0738313333362e372208322e3336373632352a0b383434333939353039353130f386b8d39634");
        assertEquals(Map.of("channel", "spot@public.aggre.bookTicker.v3.api.pb@100ms@BTCUSDT", "symbol", "BTCUSDT",
            "sendTime", 1792786957244L, "publicAggreBookTicker", Map.of("bidPrice", "81336.69", "bidQuantity", "4.9316094",
            "askPrice", "81336.7", "askQuantity", "2.367625")), exchange.decodeProtoMsg(ticker));

        byte[] depth = HEX.parseHex("c2132b0a150a060a01311201320a060a013312013422033130300a0d12060a013512013622033130311203757064");
        assertEquals(Map.of("publicIncreaseDepthsBatch", Map.of("eventType", "upd", "items", List.of(
            Map.of("asks", List.of(Map.of("price", "1", "quantity", "2"), Map.of("price", "3", "quantity", "4")), "bids", List.of(), "version", "100"),
            Map.of("asks", List.of(), "bids", List.of(Map.of("price", "5", "quantity", "6")), "version", "101")))), exchange.decodeProtoMsg(depth));

        byte[] deal = HEX.parseHex("9213170a04312e32302001280130003a02c3a96080d095ffbc31");
        assertEquals(Map.of("privateDeals", Map.of("price", "1.20", "tradeType", 1, "isMaker", true,
            "isSelfTrade", false, "tradeId", "é", "time", 1700000000000L)),
            exchange.decodeProtoMsg(new String(deal, StandardCharsets.ISO_8859_1)));
    }

    @Test void rejectsMalformedFrames() {
        for (String bad : List.of("3080", "9213020a021a0141")) {
            assertThrows(BadResponse.class, () -> exchange.decodeProtoMsg(HEX.parseHex(bad)));
        }
    }
}
