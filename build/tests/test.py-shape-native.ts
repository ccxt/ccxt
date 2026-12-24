// Run: npx tsx --test build/tests/test.py-shape-native.ts
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { createInMemoryIRProgram, lowerSourceFile, PythonPrinter } from '../ir/index.js';

function compilePy (body: string, opts: { scriptMode?: boolean; extraMethods?: string; params?: string } = {}): string {
    const params = opts.params ?? `
        d: Dict, nd: NullableDict, arr: any[], narr: NullableList, tup: [boolean, boolean],
        anyVal: any, s: string, ns: Str, i: int, ni: Int, flag: boolean, nflag: Bool,
        fallbackDict: Dict, fallbackList: List, exchange: any`;
    const source = `
        type Dict = { [key: string]: any };
        type NullableDict = Dict | undefined;
        type List = any[];
        type NullableList = any[] | undefined;
        type Str = string | undefined;
        type Int = number | undefined;
        type int = number;
        type Bool = boolean | undefined;
        class Base {
            safeBool (o: any, k: any, d?: any): Bool { return d; }
            safeDict (o: any, k: any, d?: any): NullableDict { return d; }
            safeList (o: any, k: any, d?: any): NullableList { return d; }
            extend (...args: any[]): Dict { return {}; }
            getObj (): NullableDict { return undefined; }
            getList (): NullableList { return undefined; }
            getDefaultBool (): boolean { return true; }
            getDefaultDict (): Dict { return {}; }
            getDefaultList (): List { return []; }
            nextKey (): string { return 'k'; }
            consume (v: any): any { return v; }
        }
        export default class X extends Base {
            demo (${params}): any {
                ${body}
            }
            ${opts.extraMethods ?? ''}
        }`;
    const { checker, sourceFile } = createInMemoryIRProgram (source, 'shape.ts');
    const mod = lowerSourceFile (sourceFile, checker, { strict: false });
    const scriptMode = opts.scriptMode ?? false;
    return new PythonPrinter ().printModule (mod, {
        async: false,
        includeHeader: false,
        includeImports: false,
        scriptMode,
        uncamelcaseIdentifiers: scriptMode,
    });
}

function hasLine (code: string, expected: string): boolean {
    return code.split ('\n').some ((line) => line.trim () === expected);
}

test ('safeBool fast paths (default false/true) emit zero-temp native Python', () => {
    const py = compilePy (`
        const proven = { 'k': true };
        const a = this.safeBool (proven, 'k', false);
        const b = this.safeBool (proven, 'k', true);
        const c = this.safeBool (d, 'k', false);
        const e = this.safeBool (d, 'k', true);
        const f = this.safeBool (nd, ns, false);
        const g = this.safeBool (nd, ns, true);
        if (this.safeBool (d, 'spot', false)) {
            return true;
        }
        return this.safeBool (proven, 'flag', true);
    `);
    assert.ok (hasLine (py, "a = proven.get('k') is True"), py);
    assert.ok (hasLine (py, "b = proven.get('k') is not False"), py);
    assert.ok (hasLine (py, "c = isinstance(d, dict) and d.get('k') is True"), py);
    assert.ok (hasLine (py, "e = not isinstance(d, dict) or d.get('k') is not False"), py);
    assert.ok (hasLine (py, "f = isinstance(nd, dict) and ns is not None and nd.get(ns) is True"), py);
    assert.ok (hasLine (py, "g = not isinstance(nd, dict) or ns is None or nd.get(ns) is not False"), py);
    assert.ok (hasLine (py, "if isinstance(d, dict) and d.get('spot') is True:"), py);
    assert.ok (hasLine (py, "return proven.get('flag') is not False"), py);
    assert.ok (!py.includes ('self.safe_bool'), py);
    assert.ok (!py.includes (':='), py);
});

test ('safeBool parenthesizes expressions to prevent Python comparison chaining', () => {
    const py = compilePy (`
        const proven = {};
        const eq1 = this.safeBool (proven, 'k', false) === false;
        const eq2 = true === this.safeBool (d, 'k', true);
        const neg = !this.safeBool (d, 'k', false);
        const both = this.safeBool (proven, 'a', false) && this.safeBool (proven, 'b', true);
    `);
    assert.ok (hasLine (py, "eq1 = (proven.get('k') is True) is False"), py);
    assert.ok (hasLine (py, "eq2 = True is (not isinstance(d, dict) or d.get('k') is not False)"), py);
    assert.ok (hasLine (py, "neg = not (isinstance(d, dict) and d.get('k') is True)"), py);
    assert.ok (hasLine (py, "both = (proven.get('a') is True) and (proven.get('b') is not False)"), py);
});

test ('safeBool with default None/variable uses statement lowering and walrus in nested exprs', () => {
    const py = compilePy (`
        const proven = {};
        const a = this.safeBool (proven, 'k');
        const b = this.safeBool (d, 'k', flag);
        const obj = { 'active': this.safeBool (d, 'is_enabled') };
    `);
    assert.ok (hasLine (py, "a = proven.get('k')"), py);
    assert.ok (hasLine (py, 'if not isinstance(a, bool):'), py);
    assert.ok (hasLine (py, 'a = None'), py);
    assert.ok (hasLine (py, "b = d.get('k') if isinstance(d, dict) else None"), py);
    assert.ok (hasLine (py, 'if not isinstance(b, bool):'), py);
    assert.ok (hasLine (py, 'b = flag'), py);
    assert.ok (hasLine (py, "'active': (_v0 if isinstance(d, dict) and isinstance(_v0 := d.get('is_enabled'), bool) else None),"), py);
    assert.ok (!py.includes ('self.safe_bool'), py);
});

test ('safeDict and safeList chain provenance cleanly at statement level without walrus', () => {
    const py = compilePy (`
        const data = this.safeDict (d, 'data', {});
        const pairs = this.safeList (data, 'pairs', []);
        const first = this.safeDict (pairs, 0, {});
        const ohlcv = this.safeList (first, 'ohlcv', []);
        const item = this.safeDict (pairs, i);
        const active = this.safeBool (first, 'active', false);
    `);
    assert.ok (hasLine (py, "data = d.get('data') if isinstance(d, dict) else None"), py);
    assert.ok (hasLine (py, 'if not isinstance(data, dict):'), py);
    assert.ok (hasLine (py, 'data = {}'), py);
    assert.ok (hasLine (py, "pairs = data.get('pairs')"), py);
    assert.ok (hasLine (py, 'if not isinstance(pairs, list):'), py);
    assert.ok (hasLine (py, 'pairs = []'), py);
    assert.ok (hasLine (py, 'first = pairs[0] if len(pairs) > 0 else None'), py);
    assert.ok (hasLine (py, "ohlcv = first.get('ohlcv')"), py);
    assert.ok (hasLine (py, 'item = pairs[i] if 0 <= i < len(pairs) else None'), py);
    assert.ok (hasLine (py, "active = first.get('active') is True"), py);
    assert.ok (!py.includes ('self.safe_dict'), py);
    assert.ok (!py.includes ('self.safe_list'), py);
    assert.ok (!py.includes ('self.safe_bool'), py);
    assert.ok (!py.includes (':='), py);
});

test ('safeDict and safeList handle self-referential default, return, and nested expression positions', () => {
    const py = compilePy (`
        let cur = fallbackDict;
        cur = this.safeDict (d, 'inner', cur);
        const nested = this.consume (this.safeDict (d, 'a', {}));
        const nestedList = this.consume (this.safeList (d, 'b', []));
        const chained = this.safeDict (this.safeList (d, 'rows', []), 0);
        return this.safeDict (d, 'out');
    `);
    assert.ok (hasLine (py, "_v0 = d.get('inner') if isinstance(d, dict) else None"), py);
    assert.ok (hasLine (py, 'cur = _v0 if isinstance(_v0, dict) else cur'), py);
    assert.ok (hasLine (py, "nested = self.consume((_v1 if isinstance(d, dict) and isinstance(_v1 := d.get('a'), dict) else {}))"), py);
    assert.ok (hasLine (py, "nestedList = self.consume((_v2 if isinstance(d, dict) and isinstance(_v2 := d.get('b'), list) else []))"), py);
    assert.ok (hasLine (py, "_r3 = d.get('rows') if isinstance(d, dict) else None"), py);
    assert.ok (hasLine (py, 'chained = _r3[0] if len(_r3) > 0 else None'), py);
    assert.ok (hasLine (py, "_v4 = d.get('out') if isinstance(d, dict) else None"), py);
    assert.ok (hasLine (py, 'return _v4 if isinstance(_v4, dict) else None'), py);
    assert.ok (!py.includes ('self.safe_dict'), py);
    assert.ok (!py.includes ('self.safe_list'), py);
});

test ('safeDict and safeList handle list/tuple indexing, nullable keys, and complex receivers', () => {
    const py = compilePy (`
        const lit = [ true, false ];
        const p0 = this.safeBool (lit, 0, false);
        const t1 = this.safeBool (tup, 1, true);
        const dyn = this.safeBool (arr, i, false);
        const once = this.safeBool (this.getObj (), 'ok', false);
        const dNullableKey = this.safeDict (d, ns, {});
        const lNullableKey = this.safeList (d, ns, []);
        const lUnproven = this.safeList (arr, i, []);
        const dComplexRecv = this.safeDict (this.getObj (), 'k', {});
    `);
    assert.ok (hasLine (py, 'p0 = len(lit) > 0 and lit[0] is True'), py);
    assert.ok (hasLine (py, 't1 = not isinstance(tup, list) or len(tup) <= 1 or tup[1] is not False'), py);
    assert.ok (hasLine (py, 'dyn = isinstance(arr, list) and 0 <= i < len(arr) and arr[i] is True'), py);
    assert.ok (hasLine (py, '_r0 = self.get_obj()'), py);
    assert.ok (hasLine (py, "once = isinstance(_r0, dict) and _r0.get('ok') is True"), py);
    assert.ok (hasLine (py, 'dNullableKey = d.get(ns) if isinstance(d, dict) and ns is not None else None'), py);
    assert.ok (hasLine (py, 'lNullableKey = d.get(ns) if isinstance(d, dict) and ns is not None else None'), py);
    assert.ok (hasLine (py, 'lUnproven = arr[i] if isinstance(arr, list) and 0 <= i < len(arr) else None'), py);
    assert.ok (hasLine (py, '_r1 = self.get_obj()'), py);
    assert.ok (hasLine (py, "dComplexRecv = _r1.get('k') if isinstance(_r1, dict) else None"), py);
    assert.ok (!py.includes ('self.safe_bool'), py);
    assert.ok (!py.includes ('self.safe_dict'), py);
    assert.ok (!py.includes ('self.safe_list'), py);
});

test ('negative controls preserve helper calls for unsafe keys, effectful defaults, shadowed builtins, and non-this', () => {
    const py = compilePy (`
        const effBoolDef = this.safeBool (d, 'k', this.getDefaultBool ());
        const effDictDef = this.safeDict (d, 'k', this.getDefaultDict ());
        const effListDef = this.safeList (d, 'k', this.getDefaultList ());
        const effKey = this.safeDict (d, this.nextKey (), {});
        const unhash = this.safeDict (d, anyVal, {});
        const intOnDict1 = this.safeDict (d, 0, {});
        const intOnDict2 = this.safeList (d, 1, []);
        const intOnDict3 = this.safeBool (d, 0, false);
        const nullIdx = this.safeDict (arr, ni, {});
        const negIdx = this.safeList (arr, -1, []);
    `);
    assert.ok (hasLine (py, "effBoolDef = self.safe_bool(d, 'k', self.get_default_bool())"), py);
    assert.ok (hasLine (py, "effDictDef = self.safe_dict(d, 'k', self.get_default_dict())"), py);
    assert.ok (hasLine (py, "effListDef = self.safe_list(d, 'k', self.get_default_list())"), py);
    assert.ok (hasLine (py, 'effKey = self.safe_dict(d, self.next_key(), {})'), py);
    assert.ok (hasLine (py, 'unhash = self.safe_dict(d, anyVal, {})'), py);
    assert.ok (hasLine (py, 'intOnDict1 = self.safe_dict(d, 0, {})'), py);
    assert.ok (hasLine (py, 'intOnDict2 = self.safe_list(d, 1, [])'), py);
    assert.ok (hasLine (py, 'intOnDict3 = self.safe_bool(d, 0, False)'), py);
    assert.ok (hasLine (py, 'nullIdx = self.safe_dict(arr, ni, {})'), py);
    assert.ok (hasLine (py, 'negIdx = self.safe_list(arr, -1, [])'), py);

    const scriptPy = compilePy (`
        const a = exchange.safeBool (d, 'k', false);
        const b = exchange.safeDict (d, 'k', {});
        const c = exchange.safeList (d, 'k', []);
    `, { scriptMode: true });
    assert.ok (hasLine (scriptPy, "a = exchange.safe_bool(d, 'k', False)"), scriptPy);
    assert.ok (hasLine (scriptPy, "b = exchange.safe_dict(d, 'k', {})"), scriptPy);
    assert.ok (hasLine (scriptPy, "c = exchange.safe_list(d, 'k', [])"), scriptPy);

    // Shadowing 'list' keeps safeList/list-indexed calls on helper while still lowering dict-only safeDict
    const shadowListPy = compilePy (`
        const list = this.safeList (d, 'list', []);
        const res = this.safeDict (d, 'result', {});
    `);
    assert.ok (hasLine (shadowListPy, "list = self.safe_list(d, 'list', [])"), shadowListPy);
    assert.ok (hasLine (shadowListPy, "res = d.get('result') if isinstance(d, dict) else None"), shadowListPy);

    // Shadowing 'dict' and 'bool' keeps safeDict and safeBool on helpers
    const shadowDictBoolPy = compilePy (`
        const dict = 123;
        const bool = 456;
        const a = this.safeBool (d, 'k', false);
        const b = this.safeBool (d, 'k');
        const c = this.safeDict (d, 'k', {});
    `);
    assert.ok (hasLine (shadowDictBoolPy, "a = self.safe_bool(d, 'k', False)"), shadowDictBoolPy);
    assert.ok (hasLine (shadowDictBoolPy, "b = self.safe_bool(d, 'k')"), shadowDictBoolPy);
    assert.ok (hasLine (shadowDictBoolPy, "c = self.safe_dict(d, 'k', {})"), shadowDictBoolPy);
});

test ('emitted Python matches Exchange safe_bool/safe_dict/safe_list semantics at runtime', () => {
    const py = compilePy (`
        const bFalse = this.safeBool (d, 'k', false);
        const bTrue = this.safeBool (d, 'k', true);
        const bNone = this.safeBool (d, 'k');
        const bNullable = this.safeBool (d, ns, false);
        const bList = this.safeBool (arr, 0, false);
        const dDef = this.safeDict (d, 'k', {});
        const dNone = this.safeDict (d, 'k');
        const dNullable = this.safeDict (d, ns, {});
        const dList0 = this.safeDict (arr, 0, {});
        const dListI = this.safeDict (arr, i);
        const lDef = this.safeList (d, 'k', []);
        const lNone = this.safeList (d, 'k');
        const lListI = this.safeList (arr, i, []);
        let selfRef = fallbackDict;
        selfRef = this.safeDict (d, 'k', selfRef);
        const exprMap = {
            'b': this.safeBool (d, 'k'),
            'd': this.safeDict (d, 'k', {}),
            'l': this.safeList (d, 'k', []),
        };
        return [ bFalse, bTrue, bNone, bNullable, bList, dDef, dNone, dNullable, dList0, dListI, lDef, lNone, lListI, selfRef, exprMap['b'], exprMap['d'], exprMap['l'] ];
    `);
    const runner = `
${py}

class Ref:
    def safe_value(self, d, k, default=None):
        try:
            v = d[k]
            if v is not None and v != '':
                return v
        except Exception:
            pass
        return default
    def safe_bool(self, d, k, default=None):
        v = self.safe_value(d, k, default)
        return v if isinstance(v, bool) else default
    def safe_dict(self, d, k, default=None):
        v = self.safe_value(d, k, default)
        return v if isinstance(v, dict) else default
    def safe_list(self, d, k, default=None):
        v = self.safe_value(d, k, default)
        return v if isinstance(v, list) else default

x = X()
ref = Ref()
fb = {'sentinel': 99}
containers = [
    None, {}, {'k': True}, {'k': False}, {'k': 1}, {'k': 0}, {'k': 'true'}, {'k': ''}, {'k': None},
    {'k': {}}, {'k': {'a': 1}}, {'k': []}, {'k': [1, 2]},
    [], [True], [False], [1], [{'x': 1}], [[3, 4]], 'str', 42,
]
for c in containers:
    for ns in [None, 'k', 'missing']:
        for idx in [-1, 0, 1]:
            got = x.demo(c, None, c, None, None, None, 'k', ns, idx, None, False, None, fb, [], None)
            is_l = isinstance(c, list)
            in_b = is_l and 0 <= idx < len(c)
            exp = [
                ref.safe_bool(c, 'k', False),
                ref.safe_bool(c, 'k', True),
                ref.safe_bool(c, 'k'),
                (False if ns is None else ref.safe_bool(c, ns, False)),
                (ref.safe_bool(c, 0, False) if is_l else False),
                ref.safe_dict(c, 'k', {}),
                ref.safe_dict(c, 'k'),
                ({} if ns is None else ref.safe_dict(c, ns, {})),
                (ref.safe_dict(c, 0, {}) if is_l else {}),
                (ref.safe_dict(c, idx) if in_b else None),
                ref.safe_list(c, 'k', []),
                ref.safe_list(c, 'k'),
                (ref.safe_list(c, idx, []) if in_b else []),
                ref.safe_dict(c, 'k', fb),
                ref.safe_bool(c, 'k'),
                ref.safe_dict(c, 'k', {}),
                ref.safe_list(c, 'k', []),
            ]
            assert got == exp, f'mismatch c={c!r} ns={ns!r} idx={idx!r}: got={got!r} exp={exp!r}'

print('OK')
`;
    const out = execFileSync ('python3', ['-c', runner], { encoding: 'utf8' });
    assert.equal (out.trim (), 'OK');
});

test ('complex receiver evaluates strictly once in both statement and expression positions', () => {
    const py = compilePy (`
        const s1 = this.safeDict (this.getObj (), 'k', {});
        const s2 = this.consume (this.safeDict (this.getObj (), 'k', {}));
        const s3 = this.safeBool (this.getObj (), 'flag', false);
        const s4 = this.consume (this.safeBool (this.getObj (), 'flag', true));
        const s5 = this.safeList (this.getList (), 0, []);
        const s6 = this.consume (this.safeList (this.getList (), 0, []));
        return [ s1, s2, s3, s4, s5, s6 ];
    `);
    const runner = `
${py}

counts = {'obj': 0, 'list': 0}
class CountingX(X):
    def get_obj(self):
        counts['obj'] += 1
        return {'k': {'ok': 1}, 'flag': False}
    def get_list(self):
        counts['list'] += 1
        return [[10, 20]]
    def consume(self, v):
        return v

res = CountingX().demo(None, None, None, None, None, None, 'k', None, 0, None, False, None, {}, [], None)
assert res == [{'ok': 1}, {'ok': 1}, False, False, [10, 20], [10, 20]], res
assert counts == {'obj': 4, 'list': 2}, counts
print('OK')
`;
    const out = execFileSync ('python3', ['-c', runner], { encoding: 'utf8' });
    assert.equal (out.trim (), 'OK');
});
