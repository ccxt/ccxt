package io.github.ccxt.types;

import io.github.ccxt.base.SafeMethods;

import java.util.Map;

@SuppressWarnings("unchecked")
public final class TypeHelper {

    private TypeHelper() {}

    public static Double safeFloat(Object obj, Object key) {
        return SafeMethods.SafeFloat(obj, key);
    }

    public static String safeString(Object obj, Object key) {
        Object res = SafeMethods.SafeString(obj, key);
        return (res instanceof String s) ? s : null;
    }

    public static Long safeInteger(Object obj, Object key) {
        Object res = SafeMethods.SafeInteger(obj, key);
        return (res instanceof Long l) ? l : null;
    }

    public static Boolean safeBool(Object obj, Object key) {
        return SafeMethods.SafeBool(obj, key, (Boolean) null);
    }

    public static Map<String, Object> toMap(Object obj) {
        if (obj == null) return null;
        return (Map<String, Object>) obj;
    }
}
