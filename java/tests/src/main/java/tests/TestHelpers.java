package tests;

import java.lang.reflect.Array;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.math.BigDecimal;
import java.util.*;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.regex.Pattern;

import io.github.ccxt.Helpers;

/**
 * Test-only runtime helpers relocated from {@link Helpers} once library call sites reached zero.
 */
@SuppressWarnings({"unchecked", "rawtypes"})
public class TestHelpers {

    public static HashMap<String, Object> newMap(Object... keysAndValues) {
        HashMap<String, Object> map = new HashMap<>();
        for (int i = 0; i + 1 < keysAndValues.length; i += 2) {
            map.put((String) keysAndValues[i], keysAndValues[i + 1]);
        }
        return map;
    }

    private static Object normalizeIntIfNeeded(Object a) {
        if (a == null) return null;
        if (a instanceof Integer) {
            return Long.valueOf(((Integer) a).longValue());
        }
        return a;
    }

    private static boolean isNumber(Object number) {
        if (number == null) return false;
        try {
            Double.parseDouble(String.valueOf(number));
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private static boolean isInteger(Object value) {
        if (value == null) return false;
        if (value instanceof Byte || value instanceof Short ||
            value instanceof Integer || value instanceof Long ||
            value instanceof java.util.concurrent.atomic.AtomicInteger ||
            value instanceof java.util.concurrent.atomic.AtomicLong) {
            return true;
        }
        if (value instanceof Float || value instanceof Double || value instanceof BigDecimal) {
            BigDecimal d = new BigDecimal(String.valueOf(value));
            return d.stripTrailingZeros().scale() <= 0;
        }
        return false;
    }

    private static double toDouble(Object o) {
        if (o instanceof Double) return (Double) o;
        if (o instanceof Float) return ((Float) o).doubleValue();
        if (o instanceof Long) return ((Long) o).doubleValue();
        if (o instanceof Integer) return ((Integer) o).doubleValue();
        if (o instanceof BigDecimal) return ((BigDecimal) o).doubleValue();
        if (o instanceof String) {
            try { return Double.parseDouble((String) o); } catch (NumberFormatException ex) { return 0.0; }
        }
        try { return Double.parseDouble(String.valueOf(o)); } catch (NumberFormatException ex) { return 0.0; }
    }

    public static boolean isTrue(Object value) {
        if (value == null) return false;
        value = normalizeIntIfNeeded(value);
        if (value instanceof Boolean) {
            return (Boolean) value;
        } else if (value instanceof Long) {
            return ((Long) value) != 0L;
        } else if (value instanceof Integer) {
            return ((Integer) value) != 0;
        } else if (value instanceof Double) {
            return ((Double) value) != 0.0;
        } else if (value instanceof String) {
            return !((String) value).isEmpty();
        } else if (value instanceof List) {
            return !((List<?>) value).isEmpty();
        } else if (value instanceof Map) {
            return true;
        } else {
            return false;
        }
    }

    public static boolean isGreaterThan(Object a, Object b) {
        if (a != null && b == null) return true;
        if (a == null || b == null) return false;
        a = normalizeIntIfNeeded(a);
        b = normalizeIntIfNeeded(b);
        if (a instanceof Long && b instanceof Long) {
            return ((Long) a) > ((Long) b);
        } else if (a instanceof Integer && b instanceof Integer) {
            return ((Integer) a) > ((Integer) b);
        } else if (isNumber(a) || isNumber(b)) {
            return toDouble(a) > toDouble(b);
        } else if (a instanceof String && b instanceof String) {
            return ((String) a).compareTo((String) b) > 0;
        } else {
            return false;
        }
    }

    private static Long toLong(Object o) {
        if (o instanceof Long) return (Long) o;
        if (o instanceof Integer) return ((Integer) o).longValue();
        if (o instanceof Double) return ((Double) o).longValue();
        if (o instanceof Float) return ((Float) o).longValue();
        if (o instanceof BigDecimal) return ((BigDecimal) o).longValue();
        if (o instanceof String) return Long.parseLong((String) o);
        return Long.parseLong(String.valueOf(o));
    }

    private static float toFloat(Object o) {
        if (o instanceof Float) return (Float) o;
        if (o instanceof Double) return ((Double) o).floatValue();
        if (o instanceof Long) return ((Long) o).floatValue();
        if (o instanceof Integer) return ((Integer) o).floatValue();
        if (o instanceof BigDecimal) return ((BigDecimal) o).floatValue();
        if (o instanceof String) return Float.parseFloat((String) o);
        return Float.parseFloat(String.valueOf(o));
    }

    public static boolean isEqual(Object a, Object b) {
        try {
            if (a == null && b == null) return true;
            if (a == null || b == null) return false;

            // If types differ and neither is numeric, they're not equal
            if (!a.getClass().equals(b.getClass()) && !(isNumber(a) && isNumber(b))) {
                return false;
            }

            if (isInteger(a) && isInteger(b)) {
                return toLong(a).equals(toLong(b));
            }
            if ((a instanceof Long) && (b instanceof Long)) {
                return ((Long) a).longValue() == ((Long) b).longValue();
            }
            if (a instanceof Double || b instanceof Double) {
                return toDouble(a) == toDouble(b);
            }
            if (a instanceof Float || b instanceof Float) {
                return toFloat(a) == toFloat(b);
            }
            if (a instanceof String && b instanceof String) {
                return ((String) a).equals((String) b);
            }
            if (a instanceof Boolean && b instanceof Boolean) {
                return ((Boolean) a).booleanValue() == ((Boolean) b).booleanValue();
            }
            // decimal cases mapped via BigDecimal compare
            if (isNumber(a) && isNumber(b)) {
                return new BigDecimal(String.valueOf(a)).compareTo(new BigDecimal(String.valueOf(b))) == 0;
            }
            return false;
        } catch (Exception ignored) {
            return false;
        }
    }

    public static boolean isLessThan(Object a, Object b) {
        return !isGreaterThan(a, b) && !isEqual(a, b);
    }

    public static boolean isGreaterThanOrEqual(Object a, Object b) {
        return isGreaterThan(a, b) || isEqual(a, b);
    }

    public static boolean isLessThanOrEqual(Object a, Object b) {
        return isLessThan(a, b) || isEqual(a, b);
    }

    public static Object add(Object a, Object b) {
        a = normalizeIntIfNeeded(a);
        b = normalizeIntIfNeeded(b);
        if (a instanceof Long && b instanceof Long) {
            return ((Long) a) + ((Long) b);
        } else if (a instanceof Double || b instanceof Double) {
            return toDouble(a) + toDouble(b);
        } else if (a instanceof String && b instanceof String) {
            return ((String) a) + ((String) b);
        } else if (a instanceof String || b instanceof String) {
            return String.valueOf(a) + String.valueOf(b);
        }
        return null;
    }

    public static String add(String a, String b) {
        return a + b;
    }

    public static String add(String a, Object b) {
        return a + String.valueOf(b);
    }

    public static Object subtract(Object a, Object b) {
        a = normalizeIntIfNeeded(a);
        b = normalizeIntIfNeeded(b);
        if (a instanceof Long && b instanceof Long) {
            return ((Long) a) - ((Long) b);
        } else if (a instanceof Integer && b instanceof Integer) {
            return ((Integer) a) - ((Integer) b);
        } else if (a instanceof Double || b instanceof Double) {
            return toDouble(a) - toDouble(b);
        } else {
            return null;
        }
    }

    public static Object divide(Object a, Object b) {
        a = normalizeIntIfNeeded(a);
        b = normalizeIntIfNeeded(b);
        if (a == null || b == null) return null;
        if (a instanceof Long && b instanceof Long) {
            return ((Long) a).doubleValue() / ((Long) b);
        } else if (a instanceof Double && b instanceof Double) {
            return ((Double) a) / ((Double) b);
        } else {
            return toDouble(a) / toDouble(b);
        }
    }

    public static Object multiply(Object a, Object b) {
        a = normalizeIntIfNeeded(a);
        b = normalizeIntIfNeeded(b);
        if (a == null || b == null) return null;
        if (a instanceof Long && b instanceof Long) {
            return ((Long) a) * ((Long) b);
        }
        double res = toDouble(a) * toDouble(b);
        if (isInteger(res)) {
            return (long) res;
        } else {
            return res;
        }
    }

    public static int getArrayLength(Object value) {
        if (value == null) return 0;
        if (value instanceof List<?>) {
            return ((List<?>) value).size();
        } else if (value instanceof String) {
            return ((String) value).length();
        } else if (value.getClass().isArray()) {
            return java.lang.reflect.Array.getLength(value);
        } else {
            return 0;
        }
    }

    public static Object mathMax(Object a, Object b) {
        if (a == null || b == null) return null;
        double first = toDouble(a);
        double second = toDouble(b);
        return (first > second) ? a : b;
    }

    public static Object mathAbs(Object val) {
        if (val == null) return null;
        if (val instanceof Integer) return Math.abs((Integer) val);
        if (val instanceof Long) return Math.abs((Long) val);
        if (val instanceof Float) return Math.abs((Float) val);
        if (val instanceof Double) return Math.abs((Double) val);
        if (val instanceof BigDecimal) return ((BigDecimal) val).abs();
        if (val instanceof Number) return Math.abs(((Number) val).doubleValue());
        return null;
    }

    public static CompletableFuture<List<Object>> promiseAll(Object promisesObj) {
        List<?> promises = (List<?>) promisesObj;
        List<CompletableFuture<Object>> futures = new ArrayList<>();
        for (Object p : promises) {
            if (p instanceof CompletableFuture) {
                futures.add((CompletableFuture<Object>) p);
            }
        }
        return CompletableFuture.allOf(futures.toArray(new CompletableFuture[0]))
                .thenApply(v -> {
                    List<Object> out = new ArrayList<>(futures.size());
                    for (CompletableFuture<Object> f : futures) {
                        try {
                            out.add(f.get());
                        } catch (InterruptedException | ExecutionException e) {
                            throw new RuntimeException(e);
                        }
                    }
                    return out;
                });
    }

    public static Object toStringOrNull(Object value) {
        if (value == null) return null;
        return value;
    }

    public static String toString(Object value) {
        if (value == null) return null;
        return value.toString();
    }

    public static boolean inOp(Object obj, Object key) {
        if (obj == null || key == null) return false;
        if (obj instanceof List<?>) {
            return ((List<?>) obj).contains(key);
        } else if (obj instanceof Map<?, ?>) {
            return (key instanceof String) && ((Map<?, ?>) obj).containsKey(key);
        } else {
            return false;
        }
    }

    public static String replace(Object baseString, Object search, Object replacement) {
        if (baseString == null) return null;
        String s = String.valueOf(baseString);
        String find = (search == null) ? "" : String.valueOf(search);
        String repl = (replacement == null) ? "" : String.valueOf(replacement);
        return s.replaceFirst(Pattern.quote(find), java.util.regex.Matcher.quoteReplacement(repl));
    }

    public static Object getArg(Object[] v, int index, Object def) {
        if (v == null || v.length <= index) return def;
        return v[index];
    }

    public static Long toLongOrNull(Object value) {
        if (value == null) return null;
        if (value instanceof Long) return (Long) value;
        if (value instanceof Number) return ((Number) value).longValue();
        throw new ClassCastException("ccxt: expected a number, got " + value.getClass().getName());
    }

    public static String toStringArg(Object value) {
        return value == null ? null : (value instanceof String ? (String) value : String.valueOf(value));
    }

    public static Map<String, Object> toMapArg(Object value) {
        if (value == null || value instanceof Map) return (Map<String, Object>) value;
        throw new ClassCastException("ccxt: expected a dictionary, got " + value.getClass().getName());
    }

    public static List<String> toStringListArg(Object value) {
        if (value == null || value instanceof List) return (List<String>) value;
        throw new ClassCastException("ccxt: expected a list of strings, got " + value.getClass().getName());
    }

    public static List<Object> objectKeys(Object target) {
        if (target instanceof Map<?, ?> m) return new ArrayList<>(m.keySet());
        return new ArrayList<>();
    }

    public static List<Object> objectValues(Object target) {
        if (target instanceof Map<?, ?> m) return new ArrayList<>(m.values());
        return new ArrayList<>();
    }

    public static Object opNeg(Object value) {
        if (value == null) return null;
        if (value instanceof Byte v) return (byte) -v;
        if (value instanceof Short v) return (short) -v;
        if (value instanceof Integer v) return -v;
        if (value instanceof Long v) return -v;
        if (value instanceof Float v) return -v;
        if (value instanceof Double v) return -v;
        return null;
    }

    public static Object split(Object str, Object splitter) {
        if (str == null || splitter == null) return Collections.emptyList();
        String s = String.valueOf(str);
        String delim = String.valueOf(splitter);
        return Arrays.asList(s.split(Pattern.quote(delim)));
    }

    public static boolean isInstance(Object value, Object type) {
        if (!(type instanceof Class<?> clazz)) {
            return false;
        }
        Object target = value;
        if (value instanceof Throwable t) {
            // unwrap async wrappers
            while ((t instanceof java.util.concurrent.CompletionException || t instanceof ExecutionException) && t.getCause() != null) {
                t = t.getCause();
            }
            target = t;
        }
        return clazz.isInstance(target);
    }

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

    public static Object GetValue(Object value2, Object key) {
        if (value2 == null || key == null) return null;
        if (value2 instanceof String) {
            String str = (String) value2;
            if (!(key instanceof Long) && !(key instanceof Integer) && !(key instanceof Double)) {
                return null;
            }
            int idx = toIntIndex(key);
            if (idx < 0 || idx >= str.length()) return null;
            return String.valueOf(str.charAt(idx));
        }
        Object value = value2;
        if (value2.getClass().isArray()) {
            int len = Array.getLength(value2);
            List<Object> list = new ArrayList<>(len);
            for (int i = 0; i < len; i++) list.add(Array.get(value2, i));
            value = list;
        }
        if (value instanceof Map) {
            Map<String, Object> m = (Map<String, Object>) value;
            if (key instanceof String && m.containsKey(key)) {
                return m.get(key);
            }
            return null;
        } else if (value instanceof List) {
            int idx = toIntIndex(key);
            List<?> list = (List<?>) value;
            if (idx < 0 || idx >= list.size()) return null;
            return list.get(idx);
        } else if (key instanceof String) {
            String name = (String) key;
            try {
                Field f = value.getClass().getField(name);
                f.setAccessible(true);
                return f.get(value2);
            } catch (Exception ignored) {}
            try {
                String mName = "get" + Character.toUpperCase(name.charAt(0)) + name.substring(1);
                Method m = value.getClass().getMethod(mName);
                return m.invoke(value2);
            } catch (Exception ignored) {}
            return null;
        } else {
            return null;
        }
    }

    private static int toIntIndex(Object o) {
        if (o instanceof Integer) return (Integer) o;
        if (o instanceof Long) return ((Long) o).intValue();
        if (o instanceof Double) return ((Double) o).intValue();
        if (o instanceof Float) return ((Float) o).intValue();
        if (o instanceof BigDecimal) return ((BigDecimal) o).intValue();
        if (o instanceof String) return Integer.parseInt((String) o);
        return Integer.parseInt(String.valueOf(o));
    }

    @SuppressWarnings("unchecked")
    public static void addElementToObject(Object target, Object... args) {
        if (target instanceof Map<?, ?> map) {
            if (args.length != 2)
                throw new IllegalArgumentException("Map requires (key, value)");
            Map<Object, Object> m = (Map<Object, Object>) map;
            if (args[1] != null || args[0] == null) {
                m.put(args[0], args[1]);
            } else {
                try {
                    m.put(args[0], null);
                } catch (NullPointerException nullFree) {
                    m.remove(args[0]);
                }
            }
            return;
        }
        if (target instanceof List<?> list) {
            List<Object> l = (List<Object>) list;
            if (args.length == 1) {
                l.add(args[0]);
                return;
            }
            if (args.length == 2 && isInteger(args[0])) {
                int i = toIntIndex(args[0]);
                if (i < 0 || i > l.size()) {
                    throw new IndexOutOfBoundsException("Index " + i + " out of bounds [0," + l.size() + "]");
                }
                if (i == l.size()) {
                    l.add(args[1]);
                } else {
                    l.set(i, args[1]);
                }
                return;
            }
            throw new IllegalArgumentException(
                "List requires (value) to append or (index(Integer), value) to insert");
        }
        if (args.length == 2 && args[0] instanceof String fieldName) {
            try {
                Field field = target.getClass().getField(fieldName);
                field.setAccessible(true);
                field.set(target, args[1]);
                return;
            } catch (NoSuchFieldException e) {
                try {
                    String setter = "set" + fieldName.substring(0, 1).toUpperCase() + fieldName.substring(1);
                    Method method = target.getClass().getMethod(setter, Object.class);
                    method.invoke(target, args[1]);
                    return;
                } catch (Exception e2) { /* fall through */ }
            } catch (Exception e) { /* fall through */ }
        }
        throw new IllegalArgumentException("Target is neither Map nor List: " + ((target == null) ? "null" : target.getClass().getName()));
    }
}
