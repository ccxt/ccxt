import assert from 'node:assert/strict';
import test from 'node:test';
import { assertNoForbiddenHelpers, FORBIDDEN_HELPERS_BY_LANG } from '../ir/forbiddenHelpers.js';
import { lowerSourceFile } from '../ir/lower.js';
import { CSharpPrinter } from '../ir/printers/csharp.js';
import { createInMemoryIRProgram } from '../ir/program.js';

const BASE_PRELUDE = `
type Dict = { [key: string]: any };
type List = any[];
type Str = string | undefined;
type Bool = boolean | undefined;
type Int = number | undefined;
declare class Exchange {
    options: Dict;
    urls: Dict;
    currencies: any;
    safeBool(d: unknown, k: unknown, def: boolean): boolean;
    safeBool(d: unknown, k: unknown, def?: Bool): Bool;
    safeDict(d: unknown, k: unknown, def: Dict): Dict;
    safeDict(d: unknown, k: unknown, def?: Dict): Dict | undefined;
    safeList(d: unknown, k: unknown, def: List): List;
    safeList(d: unknown, k: unknown, def?: List): List | undefined;
    sideEffectBool(): boolean;
    sideEffectDict(): Dict;
    sideEffectList(): List;
    sideEffectKey(): string;
    fetchDict(): Dict;
}
`;

const CSHARP_FORBIDDEN = new Set(FORBIDDEN_HELPERS_BY_LANG.csharp);

function printCs(methods: string): string {
    const { sourceFile, checker } = createInMemoryIRProgram(`${BASE_PRELUDE}
class Demo extends Exchange {
${methods}
}`);
    const mod = lowerSourceFile(sourceFile, checker, { strict: true });
    const out = new CSharpPrinter().printModule(mod);
    assertNoForbiddenHelpers(out, 'csharp', CSHARP_FORBIDDEN, 'cs/ccxt/exchanges/demo.cs');
    return out;
}

test('safeBool lowers natively on dicts, lists, and object receivers with exact C# types', () => {
    const code = printCs(`
        demo(d: Dict, arr: List, k: string, obj: any, defB: Bool, defPlain: boolean): void {
            const a = this.safeBool(d, 'spot', false);
            const b = this.safeBool(d, 'enable', true);
            const c = this.safeBool(d, 'active');
            const e = this.safeBool(d, k, false);
            const f = this.safeBool(obj, 'sandbox', false);
            const g = this.safeBool(obj, 'testnet', true);
            const h = this.safeBool(d, 'flag', defB);
            const m = this.safeBool(d, 'flag2', defPlain);
            const n = this.safeBool(arr, 0, false);
            const p = this.safeBool(d, 'k:' + k, false);
            for (let i = 0; i < arr.length; i++) {
                const q = this.safeBool(arr, i, true);
            }
        }
    `);
    assert.doesNotMatch(code, /this\.safeBool\(/);
    assert.match(code, /bool a = \(d != null && d\.TryGetValue\("spot", out var _v\d+\) && _v\d+ is true\);/);
    assert.match(code, /bool b = \(!\(d != null && d\.TryGetValue\("enable", out var _v\d+\) && _v\d+ is false\)\);/);
    assert.match(code, /bool\? c = \(d != null && d\.TryGetValue\("active", out var _v\d+\) \? _v\d+ as bool\? : null\);/);
    assert.match(code, /bool e = \(d != null && k != null && d\.TryGetValue\(k, out var _v\d+\) && _v\d+ is true\);/);
    assert.match(code, /bool f = \(obj is IDictionary<string, object> _m\d+ && _m\d+\.TryGetValue\("sandbox", out var _v\d+\) && _v\d+ is true\);/);
    assert.match(code, /bool g = \(!\(obj is IDictionary<string, object> _m\d+ && _m\d+\.TryGetValue\("testnet", out var _v\d+\) && _v\d+ is false\)\);/);
    assert.match(code, /bool\? h = \(d != null && d\.TryGetValue\("flag", out var _v\d+\) && _v\d+ is bool _b\d+ \? \(bool\?\)_b\d+ : defB\);/);
    assert.match(code, /bool m = \(d != null && d\.TryGetValue\("flag2", out var _v\d+\) && _v\d+ is bool _b\d+ \? _b\d+ : defPlain\);/);
    assert.match(code, /bool n = \(arr != null && 0 < arr\.Count && arr\[0\] is true\);/);
    assert.match(code, /bool p = \(d != null && \(\("k:" \+ k\)\) is \{ \} _k\d+ && d\.TryGetValue\(_k\d+, out var _v\d+\) && _v\d+ is true\);/);
    assert.match(code, /bool q = \(!\(arr != null && i >= 0 && i < arr\.Count && arr\[i\] is false\)\);/);
});

test('safeDict lowers natively on dicts, lists, objects, and non-simple receivers without type regression', () => {
    const code = printCs(`
        demo(d: Dict, arr: List, k: string, obj: any, idx: Int, defDict: Dict): void {
            const a = this.safeDict(d, 'data', {});
            const b = this.safeDict(d, 'meta');
            const c = this.safeDict(d, k, defDict);
            const e = this.safeDict(obj, 'fee', {});
            const f = this.safeDict(d, 'fallbackObj', obj);
            const g = this.safeDict(arr, 0, {});
            const h = this.safeDict(arr, idx);
            const nested = this.safeDict(this.fetchDict(), 'inner', {});
            const cur = this.safeDict(this.currencies, k, {});
            for (let i = 0; i < arr.length; i++) {
                const row = this.safeDict(arr, i, {});
            }
        }
    `);
    assert.doesNotMatch(code, /this\.safeDict\(/);
    assert.match(code, /IDictionary<string, object> a = \(d != null && d\.TryGetValue\("data", out var _v\d+\) && _v\d+ is IDictionary<string, object> _d\d+ \? _d\d+ : new Dictionary<string, object>\(\) \{\}\);/);
    assert.match(code, /IDictionary<string, object> b = \(d != null && d\.TryGetValue\("meta", out var _v\d+\) \? _v\d+ as IDictionary<string, object> : null\);/);
    assert.match(code, /IDictionary<string, object> c = \(d != null && k != null && d\.TryGetValue\(k, out var _v\d+\) && _v\d+ is IDictionary<string, object> _d\d+ \? _d\d+ : defDict\);/);
    assert.match(code, /IDictionary<string, object> e = \(obj is IDictionary<string, object> _m\d+ && _m\d+\.TryGetValue\("fee", out var _v\d+\) && _v\d+ is IDictionary<string, object> _d\d+ \? _d\d+ : new Dictionary<string, object>\(\) \{\}\);/);
    assert.match(code, /IDictionary<string, object> f = \(d != null && d\.TryGetValue\("fallbackObj", out var _v\d+\) && _v\d+ is IDictionary<string, object> _d\d+ \? _d\d+ : obj as IDictionary<string, object>\);/);
    assert.match(code, /IDictionary<string, object> g = \(arr != null && 0 < arr\.Count && arr\[0\] is IDictionary<string, object> _d\d+ \? _d\d+ : new Dictionary<string, object>\(\) \{\}\);/);
    assert.match(code, /IDictionary<string, object> h = \(arr != null && \(idx\) is Int64 _idx\d+ && _idx\d+ >= 0 && _idx\d+ < arr\.Count \? arr\[\(int\)_idx\d+\] as IDictionary<string, object> : null\);/);
    assert.match(code, /IDictionary<string, object> nested = \(\(this\.fetchDict\(\)\)\?\.TryGetValue\("inner", out var _v\d+\) == true && _v\d+ is IDictionary<string, object> _d\d+ \? _d\d+ : new Dictionary<string, object>\(\) \{\}\);/);
    assert.match(code, /IDictionary<string, object> cur = \(this\.currenciesDict != null && k != null && this\.currenciesDict\.TryGetValue\(k, out var _v\d+\) && _v\d+ is IDictionary<string, object> _d\d+ \? _d\d+ : new Dictionary<string, object>\(\) \{\}\);/);
    assert.match(code, /IDictionary<string, object> row = \(arr != null && i >= 0 && i < arr\.Count && arr\[i\] is IDictionary<string, object> _d\d+ \? _d\d+ : new Dictionary<string, object>\(\) \{\}\);/);
});

test('safeList lowers natively on dicts, lists, and object receivers without type regression', () => {
    const code = printCs(`
        demo(d: Dict, arr: List, k: string, obj: any, defList: List): void {
            const localList: List = [];
            const a = this.safeList(d, 'rows', []);
            const b = this.safeList(d, 'items');
            const c = this.safeList(d, k, defList);
            const c2 = this.safeList(d, k, localList);
            const e = this.safeList(obj, 'bids', []);
            const f = this.safeList(d, 'fallbackObj', obj);
            const g = this.safeList(arr, 1, []);
            for (let i = 0; i < arr.length; i++) {
                const row = this.safeList(arr, i, []);
            }
        }
    `);
    assert.doesNotMatch(code, /this\.safeList\(/);
    assert.match(code, /List<object> a = \(d != null && d\.TryGetValue\("rows", out var _v\d+\) && _v\d+ is List<object> _l\d+ \? _l\d+ : new List<object>\(\) \{\}\);/);
    assert.match(code, /List<object> b = \(d != null && d\.TryGetValue\("items", out var _v\d+\) \? _v\d+ as List<object> : null\);/);
    assert.match(code, /List<object> c = \(d != null && k != null && d\.TryGetValue\(k, out var _v\d+\) && _v\d+ is List<object> _l\d+ \? _l\d+ : defList as List<object>\);/);
    assert.match(code, /List<object> c2 = \(d != null && k != null && d\.TryGetValue\(k, out var _v\d+\) && _v\d+ is List<object> _l\d+ \? _l\d+ : localList\);/);
    assert.match(code, /List<object> e = \(obj is IDictionary<string, object> _m\d+ && _m\d+\.TryGetValue\("bids", out var _v\d+\) && _v\d+ is List<object> _l\d+ \? _l\d+ : new List<object>\(\) \{\}\);/);
    assert.match(code, /List<object> f = \(d != null && d\.TryGetValue\("fallbackObj", out var _v\d+\) && _v\d+ is List<object> _l\d+ \? _l\d+ : obj as List<object>\);/);
    assert.match(code, /List<object> g = \(arr != null && 1 < arr\.Count && arr\[1\] is List<object> _l\d+ \? _l\d+ : new List<object>\(\) \{\}\);/);
    assert.match(code, /List<object> row = \(arr != null && i >= 0 && i < arr\.Count && arr\[i\] is List<object> _l\d+ \? _l\d+ : new List<object>\(\) \{\}\);/);
});

test('safeBool/safeDict/safeList keep runtime helpers for effectful args, object info/numeric/var keys, bad defaults, negative indices, and non-this calls', () => {
    const code = printCs(`
        demo(d: Dict, arr: List, obj: any, k: string, other: Exchange): void {
            const b1 = this.safeBool(d, 'x', this.sideEffectBool());
            const b2 = this.safeBool(d, this.sideEffectKey(), false);
            const b3 = this.safeBool(obj, '0', false);
            const b4 = this.safeBool(obj, k, false);
            const b5 = other.safeBool(d, 'x', false);
            const d1 = this.safeDict(d, 'x', this.sideEffectDict());
            const d2 = this.safeDict(d, this.sideEffectKey(), {});
            const d3 = this.safeDict(obj, 'info', {});
            const d4 = this.safeDict(obj, '0', {});
            const d5 = this.safeDict(obj, k, {});
            const d6 = this.safeDict(d, 'bad', [] as any);
            const d7 = this.safeDict(arr, -1, {});
            const d8 = other.safeDict(d, 'x', {});
            const l1 = this.safeList(d, 'x', this.sideEffectList());
            const l2 = this.safeList(d, this.sideEffectKey(), []);
            const l3 = this.safeList(obj, 'info', []);
            const l4 = this.safeList(obj, '0', []);
            const l5 = this.safeList(obj, k, []);
            const l6 = this.safeList(arr, -1, []);
            const l7 = other.safeList(d, 'x', []);
        }
    `);
    assert.match(code, /this\.safeBool\(d, "x", this\.sideEffectBool\(\)\)/);
    assert.match(code, /this\.safeBool\(d, this\.sideEffectKey\(\), false\)/);
    assert.match(code, /this\.safeBool\(obj, "0", false\)/);
    assert.match(code, /this\.safeBool\(obj, k, false\)/);
    assert.match(code, /other\.safeBool\(d, "x", false\)/);
    assert.match(code, /this\.safeDict\(d, "x", this\.sideEffectDict\(\)\)/);
    assert.match(code, /this\.safeDict\(d, this\.sideEffectKey\(\), new Dictionary<string, object>\(\) \{\}\)/);
    assert.match(code, /this\.safeDict\(obj, "info", new Dictionary<string, object>\(\) \{\}\)/);
    assert.match(code, /this\.safeDict\(obj, "0", new Dictionary<string, object>\(\) \{\}\)/);
    assert.match(code, /this\.safeDict\(obj, k, new Dictionary<string, object>\(\) \{\}\)/);
    assert.match(code, /this\.safeDict\(d, "bad", new List<object>\(\) \{\}\)/);
    assert.match(code, /this\.safeDict\(arr, \(-1L\), new Dictionary<string, object>\(\) \{\}\)/);
    assert.match(code, /other\.safeDict\(d, "x", new Dictionary<string, object>\(\) \{\}\)/);
    assert.match(code, /this\.safeList\(d, "x", this\.sideEffectList\(\)\)/);
    assert.match(code, /this\.safeList\(d, this\.sideEffectKey\(\), new List<object>\(\) \{\}\)/);
    assert.match(code, /this\.safeList\(obj, "info", new List<object>\(\) \{\}\)/);
    assert.match(code, /this\.safeList\(obj, "0", new List<object>\(\) \{\}\)/);
    assert.match(code, /this\.safeList\(obj, k, new List<object>\(\) \{\}\)/);
    assert.match(code, /this\.safeList\(arr, \(-1L\), new List<object>\(\) \{\}\)/);
    assert.match(code, /other\.safeList\(d, "x", new List<object>\(\) \{\}\)/);
});

test('safeBool/safeDict/safeList respect subclass overrides', () => {
    const code = printCs(`
        safeBool(d: unknown, k: unknown, def?: Bool): Bool { return undefined; }
        safeDict(d: unknown, k: unknown, def?: Dict): Dict | undefined { return undefined; }
        safeList(d: unknown, k: unknown, def?: List): List | undefined { return undefined; }
        demo(d: Dict): void {
            const a = this.safeBool(d, 'spot', false);
            const b = this.safeDict(d, 'meta', {});
            const c = this.safeList(d, 'rows', []);
        }
    `);
    assert.match(code, /this\.safeBool\(d, "spot", false\)/);
    assert.match(code, /this\.safeDict\(d, "meta", new Dictionary<string, object>\(\) \{\}\)/);
    assert.match(code, /this\.safeList\(d, "rows", new List<object>\(\) \{\}\)/);
});

test('existing typedRead urls["api"] specialization still runs before nativeShapeRead', () => {
    const code = printCs(`
        demo(): IDictionary {
            const api = this.safeDict(this.urls, 'api');
            return api;
        }
    `.replace('IDictionary', 'Dict | undefined'));
    assert.match(code, /IDictionary<string, object> api = this\.urlsApi;/);
    assert.doesNotMatch(code, /this\.urls\.TryGetValue/);
});

test('all emitted pattern and out variables in one method have unique names', () => {
    const code = printCs(`
        demo(d: Dict, obj: any, k: string): void {
            const a = this.safeDict(d, 'a', {});
            const b = this.safeDict(d, 'b', {});
            const c = this.safeList(d, 'c', []);
            const e = this.safeList(obj, 'e', []);
            const f = this.safeBool(d, k, false);
            const g = this.safeBool(obj, 'g', true);
            const nested = this.safeDict(this.safeDict(d, 'x', {}), 'y', {});
        }
    `);
    const temps = [...code.matchAll(/\b(?:out var|is (?:IDictionary<string, object>|List<object>|bool|Int64|\{ \}|var)) (_(?:v|m|k|l|b|d|idx|arr)\d+)\b/g)].map(m => m[1]);
    assert.ok(temps.length >= 15, `expected >= 15 temp vars, got ${temps.length}`);
    assert.equal(new Set(temps).size, temps.length, `duplicate temp variable names: ${temps.join(', ')}`);
});
