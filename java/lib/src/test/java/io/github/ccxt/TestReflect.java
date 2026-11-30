package io.github.ccxt;

import java.lang.reflect.Array;
import java.lang.reflect.Method;
import java.util.*;

/** Test-only reflective dispatch relocated from Helpers after library call sites reached zero. */
@SuppressWarnings({"unchecked", "rawtypes"})
public final class TestReflect {
    private TestReflect() {}

    public static Object callDynamically(Object obj, Object methodName, Object[] args) {
        if (args == null) args = new Object[]{};
        String name = (String) methodName;
        Method m = findMethod(obj.getClass(), name, args.length);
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
        Class<?>[] ptypes = m.getParameterTypes();
        for (int i = args.length; i < n; i++) {
            if (ptypes[i] == Map.class) out[i] = new HashMap<String, Object>();
        }
        return out;
    }

    private static void coerceArgs(Method m, Object[] args) {
        Class<?>[] ptypes = m.getParameterTypes();
        int count = Math.min(args.length, ptypes.length);
        for (int i = 0; i < count; i++) {
            if (args[i] == null) continue;
            Class<?> expected = ptypes[i];
            if (expected == Object.class || expected == Object[].class) continue;
            if (expected.isInstance(args[i])) continue;
            if (args[i] instanceof Number n) {
                if (expected == Long.class || expected == long.class) args[i] = n.longValue();
                else if (expected == Double.class || expected == double.class) args[i] = n.doubleValue();
                else if (expected == Integer.class || expected == int.class) args[i] = n.intValue();
                else if (expected == Float.class || expected == float.class) args[i] = n.floatValue();
            } else if (args[i] instanceof String s && (expected == Long.class || expected == Double.class)) {
                try {
                    if (expected == Long.class) args[i] = Long.parseLong(s);
                    else args[i] = Double.parseDouble(s);
                } catch (NumberFormatException ignored) {}
            }
            if (expected == String.class && !(args[i] instanceof String)) {
                args[i] = args[i] == null ? null : String.valueOf(args[i]);
            } else if (expected == List.class && args[i] instanceof Object[] arr) {
                args[i] = new ArrayList<>(Arrays.asList(arr));
            }
        }
    }

    private static Object[] adaptForVarArgs(Method m, Object[] args) {
        if (!m.isVarArgs()) return args;
        Class<?>[] ptypes = m.getParameterTypes();
        int fixedCount = ptypes.length - 1;
        Class<?> componentType = ptypes[ptypes.length - 1].getComponentType();
        Object[] invokeArgs = new Object[ptypes.length];
        for (int i = 0; i < fixedCount; i++) {
            invokeArgs[i] = (i < args.length) ? args[i] : null;
        }
        if (args.length == ptypes.length && args[fixedCount] != null && args[fixedCount].getClass().isArray()) {
            invokeArgs[fixedCount] = args[fixedCount];
            return invokeArgs;
        }
        int varCount = Math.max(0, args.length - fixedCount);
        Object varArray = Array.newInstance(componentType, varCount);
        for (int j = 0; j < varCount; j++) {
            Array.set(varArray, j, args[fixedCount + j]);
        }
        invokeArgs[fixedCount] = varArray;
        return invokeArgs;
    }

    private static Method findMethod(Class<?> cls, String name, int argCount) {
        Method best = null;
        for (Class<?> cur = cls; cur != null && best == null; cur = cur.getSuperclass()) {
            for (Method m : cur.getDeclaredMethods()) {
                if (!m.getName().equals(name) || m.isBridge() || m.isSynthetic()) continue;
                int n = m.getParameterCount();
                boolean fits = m.isVarArgs() ? argCount >= n - 1 : n >= argCount;
                if (!fits) continue;
                if (best == null || n < best.getParameterCount() || (n == best.getParameterCount() && isLooser(m, best))) {
                    best = m;
                }
            }
        }
        if (best != null) return best;
        for (Method m : cls.getMethods()) {
            if (m.getName().equals(name) && (m.isVarArgs() || m.getParameterCount() >= argCount)) return m;
        }
        throw new RuntimeException("Method not found: " + name + " with " + argCount + " args on " + cls.getName());
    }

    private static boolean isLooser(Method a, Method b) {
        int objectsA = 0, objectsB = 0;
        for (Class<?> t : a.getParameterTypes()) if (t == Object.class) objectsA++;
        for (Class<?> t : b.getParameterTypes()) if (t == Object.class) objectsB++;
        return objectsA > objectsB;
    }
}
