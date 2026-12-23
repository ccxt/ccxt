package io.github.ccxt.base.exchanges;

import io.github.ccxt.Exchange;
import java.util.concurrent.CompletableFuture;

public class DydxExchange extends Exchange {

    public DydxExchange() {
        super();
    }

    public DydxExchange(Object options) {
        super(options);
    }

    public Object retrieveDydxCredentials(Object entropy)
    {
        // throw new RuntimeException("Dydx currently does not support create order / transfer asset in java language");
        return "";
    }

    public CompletableFuture<Void> loadDydxProtos()
    {
        throw new RuntimeException("Dydx currently does not support create order / transfer asset in java language");
    }

    public String encodeDydxTxForSimulation(
        Object message,
        Object memo,
        Object sequence,
        Object publicKey)
    {
        throw new RuntimeException("Dydx currently does not support create order / transfer asset in java language");
    }

    public Long toDydxLong(Object numStr)
    {
        throw new RuntimeException("Dydx currently does not support create order / transfer asset in java language");
    }

    public Object encodeDydxTxForSigning(
        Object message,
        Object memo,
        Object chainId,
        Object account,
        Object authenticators,
        Object fee)
    {
        throw new RuntimeException("Dydx currently does not support create order / transfer asset in java language");
    }

    public String encodeDydxTxRaw(Object signDoc, Object signature)
    {
        throw new RuntimeException("Dydx currently does not support create order / transfer asset in java language");
    }
}
