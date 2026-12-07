package io.github.ccxt.types;

import io.github.ccxt.base.SafeMethods;

public final class TypeHelper {

    private TypeHelper() {}

    public static Double safeFloat(Object obj, Object key) {
        return SafeMethods.SafeFloat(obj, key);
    }

    public static Long safeInteger(Object obj, Object key) {
        return SafeMethods.SafeInteger(obj, key);
    }
}
