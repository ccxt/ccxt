// On-demand private static helper methods emitted into IR-generated Java classes.
// Pure JDK stdlib only — ZERO Helpers.* calls, ZERO synchronized blocks.

import type { JavaHelperKind } from './context.js';

const HELPER_ORDER: readonly JavaHelperKind[] = [
    'map',
    'truthy',
    'eq',
    'cmp',
    'toLong',
    'toLongPrim',
    'toDouble',
    'toDoublePrim',
    'toInt',
    'get',
    'set',
    'sliceStr',
    'sliceList',
    'padStart',
    'padEnd',
    'concatList',
    'wrap',
    'replaceMap',
];

export function renderJavaHelpers(used: ReadonlySet<JavaHelperKind>, ind: string): string[] {
    const out: string[] = [];
    for (const h of HELPER_ORDER) {
        if (!used.has(h)) continue;
        out.push('');
        out.push(...emitHelper(h, ind));
    }
    return out;
}

function emitHelper(h: JavaHelperKind, i1: string): string[] {
    const i2 = i1 + i1;
    const i3 = i2 + i1;
    switch (h) {
    case 'map':
        return [
            `${i1}private static Map<String, Object> _irMap(Object... kv) {`,
            `${i2}Map<String, Object> m = new HashMap<String, Object>();`,
            `${i2}for (int i = 0; i + 1 < kv.length; i += 2) {`,
            `${i3}m.put(kv[i] == null ? null : String.valueOf(kv[i]), kv[i + 1]);`,
            `${i2}}`,
            `${i2}return m;`,
            `${i1}}`,
        ];
    case 'truthy':
        return [
            `${i1}private static boolean _irTruthy(Object v) {`,
            `${i2}if (v == null) return false;`,
            `${i2}if (v instanceof Boolean b) return b;`,
            `${i2}if (v instanceof Number n) { double d = n.doubleValue(); return d != 0.0 && !Double.isNaN(d); }`,
            `${i2}if (v instanceof String s) return !s.isEmpty();`,
            `${i2}return true;`,
            `${i1}}`,
        ];
    case 'eq':
        return [
            `${i1}private static boolean _irEq(Object a, Object b) {`,
            `${i2}if (a == b) return true;`,
            `${i2}if (a == null || b == null) return false;`,
            `${i2}if (a instanceof Number na && b instanceof Number nb) return Double.compare(na.doubleValue(), nb.doubleValue()) == 0;`,
            `${i2}return a.equals(b);`,
            `${i1}}`,
        ];
    case 'cmp':
        return [
            `${i1}private static int _irCmp(Object a, Object b) {`,
            `${i2}if (a instanceof Number na && b instanceof Number nb) return Double.compare(na.doubleValue(), nb.doubleValue());`,
            `${i2}if (a instanceof String sa && b instanceof String sb) return sa.compareTo(sb);`,
            `${i2}if (a == null && b == null) return 0;`,
            `${i2}if (a == null) return -1;`,
            `${i2}if (b == null) return 1;`,
            `${i2}return String.valueOf(a).compareTo(String.valueOf(b));`,
            `${i1}}`,
        ];
    case 'toLong':
        return [
            `${i1}private static Long _irToLong(Object v) {`,
            `${i2}if (v == null) return null;`,
            `${i2}if (v instanceof Long l) return l;`,
            `${i2}if (v instanceof Number n) return n.longValue();`,
            `${i2}if (v instanceof String s) return Long.valueOf(s);`,
            `${i2}return null;`,
            `${i1}}`,
        ];
    case 'toLongPrim':
        return [
            `${i1}private static long _irToLongPrim(Object v) {`,
            `${i2}if (v instanceof Number n) return n.longValue();`,
            `${i2}if (v instanceof String s) return Long.parseLong(s);`,
            `${i2}return 0L;`,
            `${i1}}`,
        ];
    case 'toDouble':
        return [
            `${i1}private static Double _irToDouble(Object v) {`,
            `${i2}if (v == null) return null;`,
            `${i2}if (v instanceof Double d) return d;`,
            `${i2}if (v instanceof Number n) return n.doubleValue();`,
            `${i2}if (v instanceof String s) return Double.valueOf(s);`,
            `${i2}return null;`,
            `${i1}}`,
        ];
    case 'toDoublePrim':
        return [
            `${i1}private static double _irToDoublePrim(Object v) {`,
            `${i2}if (v instanceof Number n) return n.doubleValue();`,
            `${i2}if (v instanceof String s) return Double.parseDouble(s);`,
            `${i2}return 0.0;`,
            `${i1}}`,
        ];
    case 'toInt':
        return [
            `${i1}private static int _irToInt(Object v) {`,
            `${i2}if (v instanceof Number n) return n.intValue();`,
            `${i2}if (v instanceof String s) return Integer.parseInt(s);`,
            `${i2}return 0;`,
            `${i1}}`,
        ];
    case 'get':
        return [
            `${i1}private static Object _irGet(Object target, Object key) {`,
            `${i2}if (target == null) return null;`,
            `${i2}if (target instanceof Map<?, ?> m) return m.get(key);`,
            `${i2}if (target instanceof io.github.ccxt.ws.WsOrderBook ob) return ob.get(key);`,
            `${i2}if (target instanceof List<?> l && key instanceof Number n) {`,
            `${i3}int idx = n.intValue();`,
            `${i3}return (idx >= 0 && idx < l.size()) ? l.get(idx) : null;`,
            `${i2}}`,
            `${i2}if (target instanceof String s && key instanceof Number n) {`,
            `${i3}int idx = n.intValue();`,
            `${i3}return (idx >= 0 && idx < s.length()) ? String.valueOf(s.charAt(idx)) : null;`,
            `${i2}}`,
            `${i2}return null;`,
            `${i1}}`,
        ];
    case 'set':
        return [
            `${i1}@SuppressWarnings("unchecked")`,
            `${i1}private static Object _irSet(Object target, Object key, Object value) {`,
            `${i2}if (target instanceof Map<?, ?> m) {`,
            `${i3}((Map<Object, Object>) m).put(key, value);`,
            `${i2}} else if (target instanceof io.github.ccxt.ws.WsOrderBook ob) {`,
            `${i3}ob.put(String.valueOf(key), value);`,
            `${i2}} else if (target instanceof List<?> l && key instanceof Number n) {`,
            `${i3}int idx = n.intValue();`,
            `${i3}List<Object> list = (List<Object>) l;`,
            `${i3}while (list.size() <= idx) list.add(null);`,
            `${i3}list.set(idx, value);`,
            `${i2}}`,
            `${i2}return value;`,
            `${i1}}`,
        ];
    case 'sliceStr':
        return [
            `${i1}private static String _irSliceStr(String s, int start, Integer end) {`,
            `${i2}if (s == null) return null;`,
            `${i2}int len = s.length();`,
            `${i2}int from = start < 0 ? Math.max(len + start, 0) : Math.min(start, len);`,
            `${i2}int to = end == null ? len : (end < 0 ? Math.max(len + end, 0) : Math.min(end, len));`,
            `${i2}return from >= to ? "" : s.substring(from, to);`,
            `${i1}}`,
        ];
    case 'sliceList':
        return [
            `${i1}private static List<Object> _irSliceList(List<?> l, int start, Integer end) {`,
            `${i2}if (l == null) return new ArrayList<Object>();`,
            `${i2}int len = l.size();`,
            `${i2}int from = start < 0 ? Math.max(len + start, 0) : Math.min(start, len);`,
            `${i2}int to = end == null ? len : (end < 0 ? Math.max(len + end, 0) : Math.min(end, len));`,
            `${i2}return from >= to ? new ArrayList<Object>() : new ArrayList<Object>(l.subList(from, to));`,
            `${i1}}`,
        ];
    case 'padStart':
        return [
            `${i1}private static String _irPadStart(String s, int targetLen, String pad) {`,
            `${i2}if (s == null) return null;`,
            `${i2}if (s.length() >= targetLen || pad == null || pad.isEmpty()) return s;`,
            `${i2}int needed = targetLen - s.length();`,
            `${i2}StringBuilder sb = new StringBuilder(targetLen);`,
            `${i2}while (sb.length() < needed) sb.append(pad);`,
            `${i2}if (sb.length() > needed) sb.setLength(needed);`,
            `${i2}sb.append(s);`,
            `${i2}return sb.toString();`,
            `${i1}}`,
        ];
    case 'padEnd':
        return [
            `${i1}private static String _irPadEnd(String s, int targetLen, String pad) {`,
            `${i2}if (s == null) return null;`,
            `${i2}if (s.length() >= targetLen || pad == null || pad.isEmpty()) return s;`,
            `${i2}int needed = targetLen - s.length();`,
            `${i2}StringBuilder sb = new StringBuilder(targetLen);`,
            `${i2}sb.append(s);`,
            `${i2}while (sb.length() < targetLen) sb.append(pad);`,
            `${i2}if (sb.length() > targetLen) sb.setLength(targetLen);`,
            `${i2}return sb.toString();`,
            `${i1}}`,
        ];
    case 'concatList':
        return [
            `${i1}private static List<Object> _irConcatList(Object a, Object b) {`,
            `${i2}List<Object> out = new ArrayList<Object>();`,
            `${i2}if (a instanceof List<?> la) out.addAll(la);`,
            `${i2}if (b instanceof List<?> lb) out.addAll(lb);`,
            `${i2}return out;`,
            `${i1}}`,
        ];
    case 'wrap':
        return [
            `${i1}private static <T> T _irWrap(Object v, Class<T> cls, java.util.function.Function<Object, T> ctor) {`,
            `${i2}if (v == null) return null;`,
            `${i2}return cls.isInstance(v) ? cls.cast(v) : ctor.apply(v);`,
            `${i1}}`,
        ];
    case 'replaceMap':
        return [
            `${i1}@SuppressWarnings("unchecked")`,
            `${i1}private static <V> Map<String, V> _irReplaceMap(Map<String, V> target, Object source) {`,
            `${i2}if (target == null || target == source) return target;`,
            `${i2}if (source instanceof Map<?, ?> src) {`,
            `${i3}target.keySet().retainAll(src.keySet());`,
            `${i3}for (Map.Entry<?, ?> entry : src.entrySet()) {`,
            `${i3}${i1}if (entry.getKey() != null && entry.getValue() != null) {`,
            `${i3}${i1}${i1}target.put(String.valueOf(entry.getKey()), (V) entry.getValue());`,
            `${i3}${i1}}`,
            `${i3}}`,
            `${i2}}`,
            `${i2}return target;`,
            `${i1}}`,
        ];
    }
}
