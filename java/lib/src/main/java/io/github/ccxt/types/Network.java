package io.github.ccxt.types;

import java.util.LinkedHashMap;
import java.util.Map;

public final class Network extends TypedMap {
    public String id;
    public String network;
    public String name;
    public Boolean active;
    public Double fee;
    public Double precision;
    public Boolean deposit;
    public Boolean withdraw;
    public NetworkLimits limits;
    public Map<String, Object> info;

    @SuppressWarnings("unchecked")
    public Network(Object raw) {
        super(raw);
        this.id = this.raw.get("id") instanceof String s && !s.isEmpty() ? s : null;
        this.network = this.raw.get("network") instanceof String s && !s.isEmpty() ? s : null;
        this.name = this.raw.get("name") instanceof String s && !s.isEmpty() ? s : null;
        this.active = this.raw.get("active") instanceof Boolean b ? b : null;
        this.fee = TypeHelper.safeFloat(this.raw, "fee");
        this.precision = TypeHelper.safeFloat(this.raw, "precision");
        this.deposit = this.raw.get("deposit") instanceof Boolean b ? b : null;
        this.withdraw = this.raw.get("withdraw") instanceof Boolean b ? b : null;
        if (this.raw.get("limits") instanceof Map<?, ?> limitsMap) {
            this.limits = new NetworkLimits(limitsMap);
        }
        if (this.raw.get("info") instanceof Map<?, ?> infoMap) {
            this.info = new LinkedHashMap<>();
            for (Map.Entry<?, ?> entry : infoMap.entrySet()) {
                this.info.put(entry.getKey() == null ? null : String.valueOf(entry.getKey()), entry.getValue());
            }
        }
    }
}
