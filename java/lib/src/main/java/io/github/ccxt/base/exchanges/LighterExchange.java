package io.github.ccxt.base.exchanges;

import io.github.ccxt.Exchange;
import io.github.ccxt.errors.NotSupported;
import java.util.concurrent.CompletableFuture;

public class LighterExchange extends Exchange {

    public LighterExchange() {
        super();
    }

    public LighterExchange(Object options) {
        super(options);
    }

    public CompletableFuture<Object> loadLighterLibrary(Object libraryPath, Object chainId, Object privateKey, Object apiKeyIndex, Object accountIndex, Object createClient)
    {
        throw new NotSupported(this.id + " lighter is not supported in java yet");
    }

    public Object lighterCreateClient(Object signer, Object chainId, Object privateKey, Object apiKeyIndex, Object accountIndex)
    {
        throw new NotSupported(this.id + " lighter is not supported in java yet");
    }

    public Object lighterSignApproveIntegrator(Object signer, Object request)
    {
        throw new NotSupported(this.id + " lighter is not supported in java yet");
    }

    public Object lighterGenerateApiKey(Object signer)
    {
        throw new NotSupported(this.id + " lighter is not supported in java yet");
    }

    public Object lighterSignChangePubkey(Object signer, Object request)
    {
        throw new NotSupported(this.id + " lighter is not supported in java yet");
    }

    public Object lighterSignCreateGroupedOrders(Object signer, Object request)
    {
        return null;
    }

    public Object lighterSignCreateOrder(Object signer, Object request)
    {
        return null;
    }

    public Object lighterSignCancelOrder(Object signer, Object request)
    {
        return null;
    }

    public Object lighterSignWithdraw(Object signer, Object request)
    {
        return null;
    }

    public Object lighterSignCreateSubAccount(Object signer, Object request)
    {
        return null;
    }

    public Object lighterSignCancelAllOrders(Object signer, Object request)
    {
        return null;
    }

    public Object lighterSignModifyOrder(Object signer, Object request)
    {
        return null;
    }

    public Object lighterSignTransfer(Object signer, Object request)
    {
        return null;
    }

    public Object lighterSignUpdateLeverage(Object signer, Object request)
    {
        return null;
    }

    public String lighterCreateAuthToken(Object signer, Object request)
    {
        return null;
    }

    public Object lighterSignUpdateMargin(Object signer, Object request)
    {
        return null;
    }
}
