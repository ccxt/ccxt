package io.github.ccxt.types;

import java.util.LinkedHashMap;
import java.util.Map;

public final class Balances extends TypedMap {
    public Map<String, Balance> balances;
    public Map<String, Double> free;
    public Map<String, Double> used;
    public Map<String, Double> total;
    public Map<String, Double> debt;
    public Long timestamp;
    public String datetime;
    public Map<String, Object> info;

    @SuppressWarnings("unchecked")
    public Balances(Object raw) {
        super(raw);
        Map<String, Object> data = TypeHelper.toMap(raw);
        if (this.raw.get("info") instanceof Map<?, ?> infoMap) {
            this.info = new LinkedHashMap<>();
            for (Map.Entry<?, ?> entry : infoMap.entrySet()) {
                this.info.put(entry.getKey() == null ? null : String.valueOf(entry.getKey()), entry.getValue());
            }
        }
        this.timestamp = TypeHelper.safeInteger(data, "timestamp");
        this.datetime = TypeHelper.safeString(data, "datetime");
        this.balances = new LinkedHashMap<>();
        this.free = new LinkedHashMap<>();
        this.used = new LinkedHashMap<>();
        this.total = new LinkedHashMap<>();
        this.debt = new LinkedHashMap<>();
        if (this.raw.get("free") instanceof Map<?, ?> freeMap) {
            for (Map.Entry<?, ?> entry : freeMap.entrySet()) {
                Double val = entry.getValue() instanceof Number n ? n.doubleValue() : null;
                this.free.put(entry.getKey() == null ? null : String.valueOf(entry.getKey()), val);
            }
        }
        if (this.raw.get("used") instanceof Map<?, ?> usedMap) {
            for (Map.Entry<?, ?> entry : usedMap.entrySet()) {
                Double val = entry.getValue() instanceof Number n ? n.doubleValue() : null;
                this.used.put(entry.getKey() == null ? null : String.valueOf(entry.getKey()), val);
            }
        }
        if (this.raw.get("total") instanceof Map<?, ?> totalMap) {
            for (Map.Entry<?, ?> entry : totalMap.entrySet()) {
                Double val = entry.getValue() instanceof Number n ? n.doubleValue() : null;
                this.total.put(entry.getKey() == null ? null : String.valueOf(entry.getKey()), val);
            }
        }
        if (this.raw.get("debt") instanceof Map<?, ?> debtMap) {
            for (Map.Entry<?, ?> entry : debtMap.entrySet()) {
                Double val = entry.getValue() instanceof Number n ? n.doubleValue() : null;
                this.debt.put(entry.getKey() == null ? null : String.valueOf(entry.getKey()), val);
            }
        }
        for (Map.Entry<String, Object> entry : data.entrySet()) {
            String key = entry.getKey();
            if (!"info".equals(key) && !"free".equals(key) && !"used".equals(key) && !"total".equals(key) && !"debt".equals(key)
                    && !"timestamp".equals(key) && !"datetime".equals(key) && entry.getValue() instanceof Map) {
                this.balances.put(key, new Balance(entry.getValue()));
            }
        }
    }

    public Balance get(String currency) {
        return balances.get(currency);
    }
}
