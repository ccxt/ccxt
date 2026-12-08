package io.github.ccxt.types;

public final class NetworkLimits extends TypedMap {
    public MinMax withdraw;
    public MinMax deposit;

    public NetworkLimits(Object raw) {
        super(raw);
        this.withdraw = this.raw.containsKey("withdraw") && this.raw.get("withdraw") != null ? new MinMax(this.raw.get("withdraw")) : null;
        this.deposit = this.raw.containsKey("deposit") && this.raw.get("deposit") != null ? new MinMax(this.raw.get("deposit")) : null;
    }
}
