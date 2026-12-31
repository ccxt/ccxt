package io.github.ccxt.base.exchanges;

import io.github.ccxt.Exchange;
import java.util.concurrent.CompletableFuture;

public class ZklinkExchange extends Exchange {

    public ZklinkExchange() {
        super();
    }

    public ZklinkExchange(Object options) {
        super(options);
    }

    public CompletableFuture<Void> getZKTransferSignatureObj(Object seed, Object parameters)
    {
        throw new RuntimeException("Apex currently does not support create order in java language");
    }

    public CompletableFuture<Void> getZKContractSignatureObj(Object seed, Object parameters)
    {
        throw new RuntimeException("Apex currently does not support create order in java language");
    }
}
