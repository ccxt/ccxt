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
        Map<String, Object> data = TypeHelper.toMap(raw);
        this.id = TypeHelper.safeString(data, "id");
        this.network = TypeHelper.safeString(data, "network");
        this.name = TypeHelper.safeString(data, "name");
        this.active = TypeHelper.safeBool(data, "active");
        this.fee = TypeHelper.safeFloat(data, "fee");
        this.precision = TypeHelper.safeFloat(data, "precision");
        this.deposit = TypeHelper.safeBool(data, "deposit");
        this.withdraw = TypeHelper.safeBool(data, "withdraw");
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
