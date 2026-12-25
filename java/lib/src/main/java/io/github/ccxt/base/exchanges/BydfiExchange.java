package io.github.ccxt.base.exchanges;

import io.github.ccxt.Exchange;
import java.util.Map;

public class BydfiExchange extends Exchange {
    public BydfiExchange() {
        super();
    }

    public BydfiExchange(Object options) {
        super(options);
    }

    public Map<String, Object> decodeBydfiSpot(Object data) {
        return io.github.ccxt.protobuf.BydfiProtobuf.decode((byte[]) data);
    }

    public Map<String, Object> decodeBydfiContract(Object data) {
        return io.github.ccxt.protobuf.BydfiProtobuf.decodeContract((byte[]) data);
    }
}
