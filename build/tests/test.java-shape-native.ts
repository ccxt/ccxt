import assert from 'node:assert/strict';
import test from 'node:test';
import { lowerSourceFile } from '../ir/lower.js';
import { JavaPrinter } from '../ir/printers/java.js';
import { JavaBasePrinter } from '../ir/printers/java/basePrinter.js';
import { createInMemoryIRProgram } from '../ir/program.js';

const STUB_BASE = `
type Dict = Record<string, any>;
type List = any[];
type Str = string | undefined;
type Int = number | undefined;
type Bool = boolean | undefined;
interface MarketInterface extends Dict { id?: string; }
interface Ticker extends Dict { symbol?: string; }
class Exchange {
    options: Dict = {};
    ohlcvs: Record<string, Dict> = {};
    safeBool(obj: any, key: any, defaultValue?: any): Bool { return defaultValue; }
    safeDict(obj: any, key: any, defaultValue?: any): any { return defaultValue; }
    safeList(obj: any, key: any, defaultValue?: any): any { return defaultValue; }
}
`;

function printJava(methods: string, extraClassBody = ''): string {
    const src = `${STUB_BASE}
class Demo extends Exchange {
${extraClassBody}
${methods}
}`;
    const { sourceFile, checker } = createInMemoryIRProgram(src);
    const mod = lowerSourceFile(sourceFile, checker, { strict: false });
    const demoMod = { ...mod, classes: mod.classes.filter((c) => c.name === 'Demo') };
    return new JavaPrinter().printModule(demoMod);
}

function printBaseJava(methods: string): string {
    const src = `
type Dict = Record<string, any>;
type List = any[];
type Bool = boolean | undefined;
class BaseExchange {
    safeValue(obj: any, key: any, defaultValue?: any): any { return defaultValue; }
    isDictionary(v: any): boolean { return false; }
    safeDict(dictionaryOrList: any, key: any, defaultValue: any = undefined): any {
        const value = this.safeValue(dictionaryOrList, key, defaultValue);
        if (this.isDictionary(value)) { return value; }
        return defaultValue;
    }
    safeList(dictionaryOrList: any, key: any, defaultValue: any = undefined): any {
        const value = this.safeValue(dictionaryOrList, key, defaultValue);
        if (Array.isArray(value)) { return value; }
        return defaultValue;
    }
    safeBool(dictionaryOrList: any, key: any, defaultValue: any = undefined): Bool {
        return defaultValue;
    }
${methods}
}`;
    const { sourceFile, checker } = createInMemoryIRProgram(src);
    const mod = lowerSourceFile(sourceFile, checker, { strict: false });
    const cls = mod.classes.find((c) => c.name === 'BaseExchange')!;
    return new JavaBasePrinter().printClassBody(mod, cls);
}

test('safeBool lowers natively with false/true/null/Boolean defaults and ConcurrentHashMap-safe key checks', () => {
    const code = printJava(`
        demo(m: Dict, obj: any, list: List, k: string, idx: Int, fb: Bool): void {
            const bFalse = this.safeBool(m, 'spot', false);
            const bFalseDyn = this.safeBool(m, k, false);
            const bObjFalse = this.safeBool(obj, 'spot', false);
            const bObjDynFalse = this.safeBool(obj, k, false);
            const bTrue = this.safeBool(m, 'active', true);
            const bTrueDyn = this.safeBool(m, k, true);
            const bObjTrue = this.safeBool(obj, 'active', true);
            const bObjDynTrue = this.safeBool(obj, k, true);
            const bNull = this.safeBool(m, 'flag');
            const bVarDef = this.safeBool(m, 'flag', fb);
            const bListConst = this.safeBool(list, 2, false);
            const bListLong = this.safeBool(list, idx, false);
            if (this.safeBool(m, 'cond')) {
                const x = this.safeBool(m, 'x') === undefined;
                const y = this.safeBool(m, 'y') !== undefined;
            }
        }`);
    assert.doesNotMatch(code, /\bthis\.safeBool\(/);
    assert.ok(code.includes('import java.util.Map;'));
    assert.ok(code.includes('Boolean bFalse = (m != null && Boolean.TRUE.equals(m.get("spot")));'));
    assert.ok(code.includes('Boolean bFalseDyn = (m != null && k != null && Boolean.TRUE.equals(m.get(k)));'));
    assert.match(code, /Boolean bObjFalse = \(obj instanceof Map<\?, \?> (_m\d+) && Boolean\.TRUE\.equals\(\1\.get\("spot"\)\)\);/);
    assert.match(code, /Boolean bObjDynFalse = \(obj instanceof Map<\?, \?> (_m\d+) && k != null && Boolean\.TRUE\.equals\(\1\.get\(k\)\)\);/);
    assert.ok(code.includes('Boolean bTrue = (m == null || !Boolean.FALSE.equals(m.get("active")));'));
    assert.ok(code.includes('Boolean bTrueDyn = (m == null || k == null || !Boolean.FALSE.equals(m.get(k)));'));
    assert.match(code, /Boolean bObjTrue = \(!\(obj instanceof Map<\?, \?> (_m\d+)\) \|\| !Boolean\.FALSE\.equals\(\1\.get\("active"\)\)\);/);
    assert.match(code, /Boolean bObjDynTrue = \(!\(obj instanceof Map<\?, \?> (_m\d+)\) \|\| \(k == null \|\| !Boolean\.FALSE\.equals\(\1\.get\(k\)\)\)\);/);
    assert.match(code, /Boolean bNull = \(m != null && m\.get\("flag"\) instanceof Boolean (_b\d+) \? \1 : null\);/);
    assert.match(code, /Boolean bVarDef = \(m != null && m\.get\("flag"\) instanceof Boolean (_b\d+) \? \1 : fb\);/);
    assert.ok(code.includes('Boolean bListConst = (list != null && 2 < list.size() && Boolean.TRUE.equals(list.get(2)));'));
    assert.ok(code.includes('Boolean bListLong = (list != null && idx != null && idx.longValue() >= 0L && idx.longValue() < list.size() && Boolean.TRUE.equals(list.get(idx.intValue())));'));
    assert.ok(code.includes('if ((m != null && Boolean.TRUE.equals(m.get("cond")))) {'));
    assert.ok(code.includes('!(m != null && m.get("x") instanceof Boolean)'));
    assert.ok(code.includes('(m != null && m.get("y") instanceof Boolean)'));
});

test('safeDict lowers natively for Map, Object, List, TypedMap, Map<String, Map<...>>, and null checks', () => {
    const code = printJava(`
        demo(m: Dict, obj: any, list: List, k: string, fallback: Dict): void {
            const d1 = this.safeDict(m, 'info', {});
            const d2 = this.safeDict(m, k);
            const d3 = this.safeDict(obj, 'info', {});
            const d4 = this.safeDict(list, 0, {});
            const d5 = this.safeDict(m, 'order', fallback);
            const d6 = this.safeDict(this.ohlcvs, k, {});
            for (let i = 0; i < list.length; i++) {
                const row = this.safeDict(list, i, {});
            }
            if (this.safeDict(m, 'nested') !== undefined) {
                const ok = this.safeDict(m, 'other');
                if (ok) {}
            }
        }`);
    assert.doesNotMatch(code, /\bthis\.safeDict\(/);
    assert.ok(code.includes('import java.util.Map;'));
    assert.ok(code.includes('import java.util.HashMap;'));
    assert.match(code, /Map<String, Object> d1 = \(m != null && m\.get\("info"\) instanceof Map<\?, \?> (_d\d+) \? \(Map<String, Object>\) \1 : new HashMap<String, Object>\(\)\);/);
    assert.match(code, /Map<String, Object> d2 = \(m != null && k != null && m\.get\(k\) instanceof Map<\?, \?> (_d\d+) \? \(Map<String, Object>\) \1 : null\);/);
    assert.match(code, /Map<String, Object> d3 = \(obj instanceof Map<\?, \?> (_m\d+) && \1\.get\("info"\) instanceof Map<\?, \?> (_d\d+) \? \(Map<String, Object>\) \2 : new HashMap<String, Object>\(\)\);/);
    assert.match(code, /Map<String, Object> d4 = \(list != null && 0 < list\.size\(\) && list\.get\(0\) instanceof Map<\?, \?> (_d\d+) \? \(Map<String, Object>\) \1 : new HashMap<String, Object>\(\)\);/);
    assert.match(code, /Map<String, Object> d5 = \(m != null && m\.get\("order"\) instanceof Map<\?, \?> (_d\d+) \? \(Map<String, Object>\) \1 : fallback\);/);
    assert.match(code, /Map<String, Object> d6 = \(this\.ohlcvs != null && k != null && \(\(Map<\?, \?>\) this\.ohlcvs\)\.get\(k\) instanceof Map<\?, \?> (_d\d+) \? \(Map<String, Object>\) \1 : new HashMap<String, Object>\(\)\);/);
    assert.match(code, /Map<String, Object> row = \(list != null && i >= 0 && i < list\.size\(\) && list\.get\(i\) instanceof Map<\?, \?> (_d\d+) \? \(Map<String, Object>\) \1 : new HashMap<String, Object>\(\)\);/);
    assert.ok(code.includes('if ((m != null && m.get("nested") instanceof Map<?, ?>)) {'));
});

test('safeDict preserves cachedCurrenciesForLoad and cachedCurrenciesForLoadOrEmpty special cases', () => {
    const code = printJava(`
        demo(): void {
            const c1 = this.safeDict(this.options, 'cachedCurrencies');
            const c2 = this.safeDict(this.options, 'cachedCurrencies', {});
        }`);
    assert.ok(code.includes('this.cachedCurrenciesForLoad()'));
    assert.ok(code.includes('this.cachedCurrenciesForLoadOrEmpty()'));
    assert.doesNotMatch(code, /this\.options\.get\("cachedCurrencies"\)/);
});

test('safeList lowers natively for List<Object>, List<String>, non-empty defaults, and List receivers', () => {
    const code = printJava(`
        demo(m: Dict, obj: any, list: List, k: string, defaultTypes: string[]): void {
            const l1 = this.safeList(m, 'items', []);
            const l2 = this.safeList(m, k);
            const l3: string[] = this.safeList(m, 'types', []);
            const l4: string[] = this.safeList(m, 'types', defaultTypes);
            const l5: List = this.safeList(m, 'types', defaultTypes);
            const l6 = this.safeList(m, 'modes', ['spot', 'swap']);
            const l7 = this.safeList(obj, 'rows', []);
            const l8 = this.safeList(list, 1, []);
            if (this.safeList(m, 'check') === undefined) {}
        }`);
    assert.doesNotMatch(code, /\bthis\.safeList\(/);
    assert.ok(code.includes('import java.util.List;'));
    assert.ok(code.includes('import java.util.ArrayList;'));
    assert.ok(code.includes('import java.util.Arrays;'));
    assert.match(code, /List<Object> l1 = \(m != null && m\.get\("items"\) instanceof List<\?> (_l\d+) \? \(List<Object>\) \1 : new ArrayList<Object>\(\)\);/);
    assert.match(code, /List<Object> l2 = \(m != null && k != null && m\.get\(k\) instanceof List<\?> (_l\d+) \? \(List<Object>\) \1 : null\);/);
    assert.match(code, /List<String> l3 = \(m != null && m\.get\("types"\) instanceof List<\?> (_l\d+) \? \(List<String>\) \1 : new ArrayList<String>\(\)\);/);
    assert.match(code, /List<String> l4 = \(m != null && m\.get\("types"\) instanceof List<\?> (_l\d+) \? \(List<String>\) \1 : defaultTypes\);/);
    assert.match(code, /List<Object> l5 = \(m != null && m\.get\("types"\) instanceof List<\?> (_l\d+) \? \(List<Object>\) \1 : \(List<Object>\) \(List<\?>\) defaultTypes\);/);
    assert.match(code, /List<Object> l6 = \(m != null && m\.get\("modes"\) instanceof List<\?> (_l\d+) \? \(List<Object>\) \1 : new ArrayList<Object>\(Arrays\.asList\("spot", "swap"\)\)\);/);
    assert.match(code, /List<Object> l7 = \(obj instanceof Map<\?, \?> (_m\d+) && \1\.get\("rows"\) instanceof List<\?> (_l\d+) \? \(List<Object>\) \2 : new ArrayList<Object>\(\)\);/);
    assert.match(code, /List<Object> l8 = \(list != null && 1 < list\.size\(\) && list\.get\(1\) instanceof List<\?> (_l\d+) \? \(List<Object>\) \1 : new ArrayList<Object>\(\)\);/);
    assert.ok(code.includes('if (!(m != null && m.get("check") instanceof List<?>)) {'));
});

test('non-repeatable receiver/key hoists once in prelude and nested safeDict avoids nested ternaries', () => {
    const code = printJava(`
        getDict(): Dict { return {}; }
        getKey(): string { return 'k'; }
        demo(response: Dict): void {
            const a = this.safeDict(this.getDict(), this.getKey(), {});
            const b = this.safeList(this.safeDict(response, 'data', {}), 'rows', []);
        }`);
    assert.doesNotMatch(code, /\bthis\.safe(Dict|List)\(/);
    assert.match(code, /Map<String, Object> (_r\d+) = this\.getDict\(\);\n\s+String (_k\d+) = this\.getKey\(\);\n\s+Map<String, Object> a = \(\1 != null && \2 != null && \1\.get\(\2\) instanceof Map<\?, \?> (_d\d+) \? \(Map<String, Object>\) \3 : new HashMap<String, Object>\(\)\);/);
    assert.match(code, /Map<String, Object> (_r\d+) = \(response != null && response\.get\("data"\) instanceof Map<\?, \?> (_d\d+) \? \(Map<String, Object>\) \2 : new HashMap<String, Object>\(\)\);\n\s+List<Object> b = \(\1 != null && \1\.get\("rows"\) instanceof List<\?> (_l\d+) \? \(List<Object>\) \3 : new ArrayList<Object>\(\)\);/);
});

test('negative cases stay on runtime safeDict/safeList/safeBool to preserve exact semantics', () => {
    const code = printJava(`
        getDict(): Dict { return {}; }
        computeDict(): Dict { return {}; }
        computeList(): List { return []; }
        computeBool(): boolean { return true; }
        demo(m: Dict, obj: any, list: List, other: Exchange, rawObj: any, ok: boolean): void {
            // Effectful defaults must remain eager via runtime safe*
            const effDict = this.safeDict(m, 'a', this.computeDict());
            const effList = this.safeList(m, 'a', this.computeList());
            const effBool = this.safeBool(m, 'a', this.computeBool());
            // Numeric string or int key on Object receiver could index a List at runtime
            const numStrObj = this.safeDict(obj, '0', {});
            const intObj = this.safeList(obj, 0, []);
            // Non-this receiver
            const otherDict = other.safeDict(m, 'a', {});
            const otherList = other.safeList(m, 'a', []);
            const otherBool = other.safeBool(m, 'a', false);
            // Non-repeatable receiver inside conditional short-circuit
            if (ok && this.safeBool(this.getDict(), 'flag', false)) {}
            // Non-typed Object default
            const objDefDict = this.safeDict(m, 'a', rawObj);
            const objDefList = this.safeList(m, 'a', rawObj);
            const objDefBool = this.safeBool(m, 'a', rawObj);
            // Non-numeric string key on List stays on runtime
            const badListKey = this.safeDict(list, 'foo', {});
            // Non-empty dict literal default stays on runtime (no double-brace init)
            const nonEmptyDictDef = this.safeDict(m, 'a', { x: 1 });
        }`);
    assert.match(code, /effDict = this\.safeDict\(m, "a", this\.computeDict\(\)\);/);
    assert.match(code, /effList = .*this\.safeList\(m, "a", this\.computeList\(\)\)/);
    assert.match(code, /effBool = this\.safeBool\(m, "a", this\.computeBool\(\)\);/);
    assert.match(code, /numStrObj = this\.safeDict\(obj, "0", new HashMap<String, Object>\(\)\);/);
    assert.match(code, /intObj = this\.safeList\(obj, 0L, new ArrayList<Object>\(\)\);/);
    assert.match(code, /otherDict = \(other\)\.safeDict\(/);
    assert.match(code, /otherList = \(other\)\.safeList\(/);
    assert.match(code, /otherBool = \(Boolean\) \(\(other\)\.safeBool\(/);
    assert.match(code, /this\.safeBool\(this\.getDict\(\), "flag", false\)/);
    assert.match(code, /objDefDict = this\.safeDict\(m, "a", rawObj\);/);
    assert.match(code, /objDefList = .*this\.safeList\(m, "a", rawObj\)/);
    assert.match(code, /objDefBool = this\.safeBool\(m, "a", rawObj\);/);
    assert.match(code, /badListKey = this\.safeDict\(list, "foo", new HashMap<String, Object>\(\)\);/);
    assert.match(code, /nonEmptyDictDef = this\.safeDict\(m, "a", _m\d+\);/);
});

test('subclass ownMethods override of safeDict/safeList/safeBool disables native lowering', () => {
    const code = printJava(`
        override safeDict(obj: any, key: any, defaultValue?: any): any { return defaultValue; }
        override safeList(obj: any, key: any, defaultValue?: any): any { return defaultValue; }
        override safeBool(obj: any, key: any, defaultValue?: any): Bool { return defaultValue; }
        demo(m: Dict): void {
            const d = this.safeDict(m, 'a', {});
            const l = this.safeList(m, 'b', []);
            const b = this.safeBool(m, 'c', false);
        }`);
    assert.match(code, /d = this\.safeDict\(m, "a", /);
    assert.match(code, /l = .*this\.safeList\(m, "b", /);
    assert.match(code, /b = this\.safeBool\(m, "c", false\);/);
});

test('BaseExchange lowers sibling callers natively while keeping public safeDict/safeList definitions intact', () => {
    const code = printBaseJava(`
        helper(m: Dict): void {
            const d = this.safeDict(m, 'a', {});
            const l = this.safeList(m, 'b', []);
            const b = this.safeBool(m, 'c', false);
        }`);
    assert.ok(code.includes('public Object safeDict(Object dictionaryOrList, Object key, Object defaultValue)'));
    assert.ok(code.includes('public Object safeList(Object dictionaryOrList, Object key, Object defaultValue)'));
    assert.match(code, /Map<String, Object> d = \(m != null && m\.get\("a"\) instanceof Map<\?, \?> (_d\d+) \? \(Map<String, Object>\) \1 : new HashMap<String, Object>\(\)\);/);
    assert.match(code, /List<Object> l = \(m != null && m\.get\("b"\) instanceof List<\?> (_l\d+) \? \(List<Object>\) \1 : new ArrayList<Object>\(\)\);/);
    assert.ok(code.includes('Boolean b = (m != null && Boolean.TRUE.equals(m.get("c")));'));
});

test('statement-position safeBool/safeDict/safeList wraps expression so Java statement syntax stays valid', () => {
    const code = printJava(`
        demo(m: Dict): void {
            this.safeBool(m, 'a', false);
            this.safeDict(m, 'b', {});
            this.safeList(m, 'c', []);
        }`);
    assert.doesNotMatch(code, /\bthis\.safe(Bool|Dict|List)\(/);
    assert.match(code, /Object _unused\d+ = \(m != null && Boolean\.TRUE\.equals\(m\.get\("a"\)\)\);/);
    assert.match(code, /Object _unused\d+ = \(m != null && m\.get\("b"\) instanceof Map<\?, \?> (_d\d+) \? \(Map<String, Object>\) \1 : new HashMap<String, Object>\(\)\);/);
    assert.match(code, /Object _unused\d+ = \(m != null && m\.get\("c"\) instanceof List<\?> (_l\d+) \? \(List<Object>\) \1 : new ArrayList<Object>\(\)\);/);
});

test('TypedMap receivers cast key to (Object) and safeList as List preserves List<String> target', () => {
    const code = printJava(`
        parseTicker(t: Dict): Ticker { return t as any; }
        demo(m: Dict, list: List, defaultTypes: string[]): void {
            const info = this.safeDict(this.parseTicker(m), 'info', {});
            const ok = this.safeBool(this.parseTicker(m), 'active', false);
            let types: string[] = defaultTypes;
            types = this.safeList(m, 'types', types) as List;
            const noNullCheck = this.safeBool(m, 'flag', false) === undefined;
            const coal = this.safeBool(m, 'flag', false) ?? true;
            const negIdx = this.safeDict(list, -1, {});
        }`);
    assert.doesNotMatch(code, /\bthis\.safe(Bool|Dict|List)\(/);
    assert.match(code, /Ticker (_r\d+) = this\.parseTicker\(m\);\n\s+Map<String, Object> info = \(\1 != null && \1\.get\(\(Object\) \("info"\)\) instanceof Map<\?, \?> (_d\d+) \? \(Map<String, Object>\) \2 : new HashMap<String, Object>\(\)\);/);
    assert.match(code, /Ticker (_r\d+) = this\.parseTicker\(m\);\n\s+Boolean ok = \(\1 != null && Boolean\.TRUE\.equals\(\1\.get\(\(Object\) \("active"\)\)\)\);/);
    assert.match(code, /types = \(m != null && m\.get\("types"\) instanceof List<\?> (_l\d+) \? \(List<String>\) \1 : types\);/);
    assert.ok(code.includes('((Object) ((m != null && Boolean.TRUE.equals(m.get("flag"))))) == null'));
    assert.ok(code.includes('Boolean coal = (m != null && Boolean.TRUE.equals(m.get("flag")));'));
    assert.match(code, /long (_k\d+) = \(-\(1L\)\);\n\s+Map<String, Object> negIdx = \(list != null && \1 >= 0L && \1 < list\.size\(\) && list\.get\(\(int\) \1\) instanceof Map<\?, \?> (_d\d+) \? \(Map<String, Object>\) \2 : new HashMap<String, Object>\(\)\);/);
});
