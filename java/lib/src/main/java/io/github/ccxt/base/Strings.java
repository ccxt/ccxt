package io.github.ccxt.base;

import java.util.UUID;

public class Strings {

    private Strings() {}

    public static String uuid() {
        return UUID.randomUUID().toString();
    }

    public static String uuid22() {
        return UUID.randomUUID().toString().replace("-", "").substring(0, 22);
    }

    // accept Object, convert to string, capitalize first char
    public static String capitalize(Object str2) {
        if (str2 == null) return null;
        String s = String.valueOf(str2);
        if (s.isEmpty()) return s;
        return Character.toUpperCase(s.charAt(0)) + s.substring(1);
    }
}