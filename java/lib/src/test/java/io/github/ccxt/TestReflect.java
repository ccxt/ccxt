package io.github.ccxt;

import java.lang.reflect.Array;
import java.lang.reflect.Method;
import java.util.*;

/** Test-only reflective dispatch for Java unit tests. */
@SuppressWarnings({"unchecked", "rawtypes"})
public final class TestReflect {
    private TestReflect() {}

    public static Object callDynamically(Object obj, Object methodName, Object[] args) {
        if (args == null) args = new Object[0];
        Method m = findMethod(obj.getClass(), (String) methodName, args.length);
        try {
            m.setAccessible(true);
            Object[] invokeArgs = m.isVarArgs() ? adaptForVarArgs(m, args) : padArgs(m, args);
            coerceArgs(m, invokeArgs);
            return m.invoke(obj, invokeArgs);
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    private static Object[] padArgs(Method m, Object[] args) {
        int n = m.getParameterCount();
        if (args.length == n) return args;
        Object[] out = Arrays.copyOf(args, n);
        Class<?>[] pt = m.getParameterTypes();
        for (int i = args.length; i < n; i++) if (pt[i] == Map.class) out[i] = new HashMap<String, Object>();
        return out;
    }

    private static void coerceArgs(Method m, Object[] args) {
        Class<?>[] pt = m.getParameterTypes();
        for (int i = 0, len = Math.min(args.length, pt.length); i < len; i++) {
            Object a = args[i];
            Class<?> exp = pt[i];
            if (a == null || exp == Object.class || exp == Object[].class || exp.isInstance(a)) continue;
            if (a instanceof Number n) {
                if (exp == Long.class || exp == long.class) a = n.longValue();
                else if (exp == Double.class || exp == double.class) a = n.doubleValue();
                else if (exp == Integer.class || exp == int.class) a = n.intValue();
                else if (exp == Float.class || exp == float.class) a = n.floatValue();
            } else if (a instanceof String s && (exp == Long.class || exp == Double.class)) {
                try { if (exp == Long.class) a = Long.parseLong(s); else a = Double.parseDouble(s); } catch (NumberFormatException ignored) {}
            }
            if (exp == String.class && !(a instanceof String)) a = String.valueOf(a);
            else if (exp == List.class && a instanceof Object[] arr) a = new ArrayList<>(Arrays.asList(arr));
            args[i] = a;
        }
    }

    private static Object[] adaptForVarArgs(Method m, Object[] args) {
        Class<?>[] pt = m.getParameterTypes();
        int fixed = pt.length - 1;
        Object[] out = new Object[pt.length];
        for (int i = 0; i < fixed; i++) out[i] = i < args.length ? args[i] : null;
        if (args.length == pt.length && args[fixed] != null && args[fixed].getClass().isArray()) {
            out[fixed] = args[fixed];
            return out;
        }
        int vc = Math.max(0, args.length - fixed);
        Object arr = Array.newInstance(pt[fixed].getComponentType(), vc);
        for (int j = 0; j < vc; j++) Array.set(arr, j, args[fixed + j]);
        out[fixed] = arr;
        return out;
    }

    private static Method findMethod(Class<?> cls, String name, int argCount) {
        Method best = null;
        for (Class<?> c = cls; c != null && best == null; c = c.getSuperclass()) {
            for (Method m : c.getDeclaredMethods()) {
                if (!m.getName().equals(name) || m.isBridge() || m.isSynthetic()) continue;
                int n = m.getParameterCount();
                if (!(m.isVarArgs() ? argCount >= n - 1 : n >= argCount)) continue;
                if (best == null || n < best.getParameterCount() || (n == best.getParameterCount() && objectParams(m) > objectParams(best))) best = m;
            }
        }
        if (best != null) return best;
        for (Method m : cls.getMethods()) {
            if (m.getName().equals(name) && (m.isVarArgs() || m.getParameterCount() >= argCount)) return m;
        }
        throw new RuntimeException("Method not found: " + name + " with " + argCount + " args on " + cls.getName());
    }

    private static int objectParams(Method m) {
        int n = 0;
        for (Class<?> t : m.getParameterTypes()) if (t == Object.class) n++;
        return n;
    }
}
