import assert from 'node:assert/strict';
import test from 'node:test';
import { lowerSourceFile } from '../ir/lower.js';
import { GoPrinter } from '../ir/printers/go.js';
import { createInMemoryIRProgram } from '../ir/program.js';

function printGo(methods: string): string {
    const { sourceFile, checker } = createInMemoryIRProgram(`class Demo { ${methods} }`);
    const mod = lowerSourceFile(sourceFile, checker, { strict: true });
    return new GoPrinter().printModule(mod);
}

test('Go folds only adjacent pure duplicates in the same logical chain', () => {
    const code = printGo(`
        check(): boolean { return true; }
        demo(ok: boolean, x: any): boolean {
            if (ok && (x !== undefined) && (x !== null)) return true;
            if ((ok || (undefined === x)) || (x === null)) return true;
            if ((ok || (x !== undefined)) && (x !== null)) return true;
            if (ok && (x === undefined) && (x !== null)) return true;
            if (ok && this.check() && this.check()) return true;
            if (ok && (x !== undefined) && this.check() && (x !== null)) return true;
            return false;
        }`);
    assert.deepEqual(code.split('\n').filter(line => line.startsWith('\tif ')), [
        '\tif (ok) && (x != nil) {',
        '\tif (ok) || (x == nil) {',
        '\tif ((ok) || (x != nil)) && (x != nil) {',
        '\tif ((ok) && (x == nil)) && (x != nil) {',
        '\tif ((ok) && (this.Check())) && (this.Check()) {',
        '\tif (((ok) && (x != nil)) && (this.Check())) && (x != nil) {',
    ]);
});

test('Go goroutines return through the channel and leave nested results intact', () => {
    const code = printGo(`
        async demo(ok: boolean): Promise<any> {
            if (ok) return undefined;
            try { if (!ok) return 7; } catch (e) { return 9; }
            return (k: any) => null;
        }
        async fallback(): Promise<any> {}
        sync(): any { return null; }`);
    assert.ok(code.includes('demoBody(ch chan AsyncResult[any], ok bool) {\n\tdefer close(ch)\n\tdefer ReturnPanicError(ch)'));
    assert.ok(code.includes('if ok {\n\t\tch <- AsyncResult[any]{Value: nil}\n\t\treturn\n\t}'));
    assert.match(code, /Value: 7}\n\t{3}(tryReturned\d+) = true\n\t{3}return\n[\s\S]*Value: 9}\n\t\treturn\n\t}\n\tif \1 {\n\t\treturn\n\t}/);
    assert.ok(code.includes('ch <- AsyncResult[any]{Value: func(k any) any { return nil }}\n}'));
    assert.ok(code.includes('ch <- AsyncResult[any]{Value: nil}\n}'));
    assert.ok(code.includes('Sync() any {\n\treturn nil\n}'));
});

test('Go forwards optional arguments only to goroutines that extract them', () => {
    const code = printGo(`
        async ignored(ok: boolean, value?: string): Promise<any> { return ok; }
        async active(unused?: string, value: string = "x"): Promise<string> { return value; }
    `);
    assert.ok(code.includes('IgnoredAsync(ok bool, optionalArgs ...any) <-chan AsyncResult[any] {'));
    assert.ok(code.includes('go this.ignoredBody(ch, ok)'));
    assert.ok(code.includes('ignoredBody(ch chan AsyncResult[any], ok bool) {'));
    assert.ok(code.includes('go this.activeBody(ch, optionalArgs...)'));
    assert.ok(code.includes('activeBody(ch chan AsyncResult[string], optionalArgs ...any) {'));
    assert.ok(code.includes('GetArgString(optionalArgs, 1, "x")'));
});

test('Go embeds exchange-specific base structs for exchanges backed by base/exchanges', () => {
    const cases: Array<[string, string]> = [
        ['dydx', 'DydxExchange'],
        ['mexc', 'MexcExchange'],
        ['paradex', 'StarknetExchange'],
        ['extended', 'StarknetExchange'],
        ['apex', 'ZklinkExchange'],
        ['demo', 'Exchange'],
    ];
    for (const [id, expectedBase] of cases) {
        const { sourceFile, checker } = createInMemoryIRProgram(
            `export default class ${id} extends Exchange { describe() { return {}; } }`,
            `ts/src/${id}.ts`,
        );
        const mod = lowerSourceFile(sourceFile, checker, { strict: true });
        const code = new GoPrinter().printModule(mod);
        const goClass = id[0].toUpperCase() + id.slice(1);
        assert.ok(code.includes(`type ${goClass} struct {\n\t${expectedBase}\n}`), `${id}: expected ${expectedBase}`);
    }
});

const EXCHANGE_STUB = `
    type Dict = Record<string, any>;
    type Bool = boolean | undefined;
    type Str = string | undefined;
    type Int = number | undefined;
    type int = number;
    interface ArrayCache { append(item: any): void; }
    interface ExchangeLike {
        options: Dict;
        has: Dict;
        safeBool(obj: any, key: any, defaultValue: boolean): boolean;
        safeBool(obj: any, key: any, defaultValue?: Bool): Bool;
        safeBool2(obj: any, key1: any, key2: any, defaultValue: boolean): boolean;
        safeBool2(obj: any, key1: any, key2: any, defaultValue?: Bool): Bool;
        safeBoolN(obj: any, keys: any[], defaultValue: boolean): boolean;
        safeBoolN(obj: any, keys: any[], defaultValue?: Bool): Bool;
        safeDict(obj: any, key: any, defaultValue?: Dict): Dict;
        safeList(obj: any, key: any, defaultValue?: any[]): any[];
    }
    interface Demo extends ExchangeLike {}
`;

function printExchangeGo(methods: string, extraTop = ''): string {
    const { sourceFile, checker } = createInMemoryIRProgram(`${EXCHANGE_STUB}${extraTop}class Demo { ${methods} }`);
    const mod = lowerSourceFile(sourceFile, checker, { strict: true });
    return new GoPrinter().printModule(mod);
}

test('Go lowers safeBool on map, sync.Map, any and slice receivers natively', () => {
    const code = printExchangeGo(`
        demo(m: Dict, obj: any, arr: any[], idx: int, optKey: Str, dynDef: boolean, ptrDef: Bool): any {
            const fFalse = this.safeBool(m, 'spot', false);
            const fTrue = this.safeBool(m, 'active', true);
            const fNull = this.safeBool(m, 'flag');
            const fOptKey = this.safeBool(m, optKey, false);
            const fVarDef = this.safeBool(m, 'k', dynDef);
            const fPtrDef = this.safeBool(m, 'k2', ptrDef);
            const fNestedDef = this.safeBool(m, 'builderFee', this.safeBool(this.options, 'builderFee', true));
            const fAny = this.safeBool(obj, 'margin', false);
            const fSync = this.safeBool(this.options, 'sandbox', false);
            const fSlice0 = this.safeBool(arr, 0, false);
            const fSlice1 = this.safeBool(arr, 1, true);
            const fSliceIdx = this.safeBool(arr, idx, false);
            const fSliceNull = this.safeBool(arr, 0);
            const fSliceElem: boolean = arr[0];
            const fSliceElemPtr: Bool = arr[0];
            const hasFlag = this.safeBool(m, 'present') !== undefined;
            const missingFlag = this.safeBool(m, 'absent') === undefined;
            const eqTrue = this.safeBool(m, 'eqT') === true;
            const eqFalse = this.safeBool(m, 'eqF') === false;
            const neqFalse = this.safeBool(m, 'neqF') !== false;
            const cmpBoth = this.safeBool(m, 'a', false) === this.safeBool(m, 'b', true);
            if (fFalse && fTrue && fOptKey && fVarDef && fNestedDef && fAny && fSync && fSlice0 && fSlice1 && fSliceIdx && fSliceElem && hasFlag && missingFlag && eqTrue && eqFalse && neqFalse && cmpBoth) {
                return [fNull, fPtrDef, fSliceNull, fSliceElemPtr];
            }
            return null;
        }
    `);
    assert.ok(!code.includes('this.SafeBool('), `unexpected SafeBool fallback:\n${code}`);
    assert.ok(code.includes('var fFalse bool = m["spot"] == true'));
    assert.ok(code.includes('var fTrue bool = m["active"] != false'));
    assert.ok(code.includes('var fNull *bool\n\tif v, ok := m["flag"].(bool); ok {\n\t\tfNull = &v\n\t}'));
    assert.ok(code.includes('if optKey != nil {\n\t\tfOptKey = m[*optKey] == true\n\t}'));
    assert.ok(code.includes('var fVarDef bool = dynDef\n\tif v, ok := m["k"].(bool); ok {\n\t\tfVarDef = v\n\t}'));
    assert.ok(code.includes('var fPtrDef *bool = ptrDef\n\tif v, ok := m["k2"].(bool); ok {\n\t\tfPtrDef = &v\n\t}'));
    assert.ok(code.includes('var fNestedDef bool = SafeMapGet(this.Options, "builderFee") != false\n\tif v, ok := m["builderFee"].(bool); ok {\n\t\tfNestedDef = v\n\t}'));
    assert.match(code, /m\d+, _ := obj\.\(map\[string\]any\)\n\tvar fAny bool = m\d+\["margin"\] == true/);
    assert.ok(code.includes('var fSync bool = SafeMapGet(this.Options, "sandbox") == true'));
    assert.ok(code.includes('var fSlice0 bool = 0 < len(arr) && arr[0] == true'));
    assert.ok(code.includes('var fSlice1 bool = 1 >= len(arr) || arr[1] != false'));
    assert.ok(code.includes('var fSliceIdx bool = idx >= 0 && idx < int64(len(arr)) && arr[idx] == true'));
    assert.ok(code.includes('var fSliceNull *bool\n\tif 0 < len(arr) {\n\t\tif v, ok := arr[0].(bool); ok {\n\t\t\tfSliceNull = &v\n\t\t}\n\t}'));
    assert.ok(code.includes('var fSliceElem bool = 0 < len(arr) && arr[0] == true'));
    assert.match(code, /var flag\d+ \*bool\n\tif 0 < len\(arr\) {\n\t\tif v, ok := arr\[0\]\.\(bool\); ok {\n\t\t\tflag\d+ = &v\n\t\t}\n\t}\n\tvar fSliceElemPtr \*bool = flag\d+/);
    assert.match(code, /_, ok\d+ := m\["present"\]\.\(bool\)\n\tvar hasFlag bool = ok\d+/);
    assert.match(code, /_, ok\d+ := m\["absent"\]\.\(bool\)\n\tvar missingFlag bool = !ok\d+/);
    assert.ok(code.includes('var eqTrue bool = m["eqT"] == true'));
    assert.ok(code.includes('var eqFalse bool = m["eqF"] == false'));
    assert.ok(code.includes('var neqFalse bool = m["neqF"] != false'));
    assert.ok(code.includes('var cmpBoth bool = (m["a"] == true) == (m["b"] != false)'));
});

test('Go lowers safeBool2 and safeBoolN natively preserving key priority and non-empty stop semantics', () => {
    const code = printExchangeGo(`
        demo(m: Dict, obj: any): any {
            const b2False = this.safeBool2(m, 'k1', 'k2', false);
            const b2True = this.safeBool2(m, 'k1', 'k2', true);
            const b2Null = this.safeBool2(obj, 'k1', 'k2');
            const bnFalse = this.safeBoolN(m, ['a', 'b', 'c'], false);
            const bnTrue = this.safeBoolN(this.options, ['x', 'y'], true);
            if (b2False && b2True && bnFalse && bnTrue) return b2Null;
            return null;
        }
    `);
    assert.ok(!code.includes('SafeBool2('), `unexpected SafeBool2 fallback:\n${code}`);
    assert.ok(!code.includes('SafeBoolN('), `unexpected SafeBoolN fallback:\n${code}`);
    assert.ok(code.includes('var b2False bool\n\tif v, ok := m["k1"].(bool); ok {\n\t\tb2False = v\n\t} else {\n\t\tb2False = m["k2"] == true\n\t}'));
    assert.ok(code.includes('var b2True bool\n\tif v, ok := m["k1"].(bool); ok {\n\t\tb2True = v\n\t} else {\n\t\tb2True = m["k2"] != false\n\t}'));
    assert.match(code, /m\d+, _ := obj\.\(map\[string\]any\)\n\tvar b2Null \*bool\n\tif v, ok := m\d+\["k1"\]\.\(bool\); ok {\n\t\tb2Null = &v\n\t} else if v, ok := m\d+\["k2"\]\.\(bool\); ok {\n\t\tb2Null = &v\n\t}/);
    assert.match(code, /for _, key\d+ := range \[\]string\{"a", "b", "c"\} {\n\t\tif val := m\[key\d+\]; val != nil && val != "" {\n\t\t\tif v, ok := val\.\(bool\); ok {\n\t\t\t\tbnFalse = v\n\t\t\t}\n\t\t\tbreak\n\t\t}\n\t}/);
    assert.match(code, /var bnTrue bool = true\n\tfor _, key\d+ := range \[\]string\{"x", "y"\} {\n\t\tif val := SafeMapGet\(this\.Options, key\d+\); val != nil && val != "" {/);
});

test('Go unwraps *bool values at map, slice and sync.Map store boundaries', () => {
    const code = printExchangeGo(`
        demo(m: Dict, maybeFlag: Bool): Dict {
            const out: Dict = {
                'fromVar': maybeFlag,
                'fromCall': this.safeBool(m, 'raw'),
                'fromDefault': this.safeBool(m, 'def', false),
            };
            out['assigned'] = maybeFlag;
            this.options['opt'] = maybeFlag;
            const list: any[] = [maybeFlag, this.safeBool(m, 'item')];
            list.push(maybeFlag);
            out['list'] = list;
            return out;
        }
    `);
    assert.ok(!code.includes('this.SafeBool('));
    // Dict literal unwraps *bool var via boolVal any and safeBool directly into flag any
    assert.match(code, /var boolVal\d+ any\n\tif maybeFlag != nil {\n\t\tboolVal\d+ = \*maybeFlag\n\t}/);
    assert.match(code, /var flag\d+ any\n\tif v, ok := m\["raw"\]\.\(bool\); ok {\n\t\tflag\d+ = v\n\t}/);
    assert.ok(code.includes('"fromDefault": m["def"] == true,'));
    // Options.Store receives unwrapped any, never raw *bool
    assert.match(code, /this\.Options\.Store\("opt", boolVal\d+\)/);
    // Slice literal and append unwrap *bool
    assert.match(code, /var list \[\]any = \[\]any\{boolVal\d+, flag\d+\}/);
    assert.match(code, /list = append\(list, boolVal\d+\)/);
});

test('Go preserves SafeBool for effectful operands, dynamic any keys, negative/float indices, overrides and non-this calls', () => {
    const code = printExchangeGo(`
        sideEffect(): boolean { return true; }
        getObj(): Dict { return {}; }
        demo(m: Dict, obj: any, arr: any[], floatIdx: number, dynKey: string, other: ExchangeLike): any {
            const effDef = this.safeBool(m, 'a', this.sideEffect());
            const effObj = this.safeBool(this.getObj(), 'a', false);
            const anyNumKey = this.safeBool(obj, '0', false);
            const anyDynKey = this.safeBool(obj, dynKey, false);
            const negIdx = this.safeBool(arr, -1, false);
            const fltIdx = this.safeBool(arr, floatIdx, false);
            const nonThis = other.safeBool(m, 'a', false);
            const nullCheckedDef = this.safeBool(m, 'b', false);
            if (this.safeBool(m, 'c', false) === undefined) return null;
            if (nullCheckedDef === undefined) return null;
            return [effDef, effObj, anyNumKey, anyDynKey, negIdx, fltIdx, nonThis];
        }
    `);
    assert.ok(code.includes('this.SafeBool(m, "a", this.SideEffect())'));
    assert.ok(code.includes('this.SafeBool(this.GetObj(), "a", false)'));
    assert.ok(code.includes('this.SafeBool(obj, "0", false)'));
    assert.ok(code.includes('this.SafeBool(obj, dynKey, false)'));
    assert.ok(code.includes('this.SafeBool(arr, -(1), false)'));
    assert.ok(code.includes('this.SafeBool(arr, floatIdx, false)'));
    assert.ok(code.includes('other.SafeBool(m, "a", false)'));
    // Null-checked non-nil default keeps *bool and never constant-folds to if false
    assert.ok(code.includes('if this.SafeBool(m, "c", false) == nil {'));
    assert.ok(code.includes('var nullCheckedDef *bool'));
    assert.ok(code.includes('if nullCheckedDef == nil {'));
    assert.ok(!code.includes('if false'));

    // Subclass overriding safeBool must dispatch through this.SafeBool
    const overridden = printExchangeGo(`
        safeBool(obj: any, key: any, defaultValue?: Bool): Bool { return defaultValue; }
        demo(m: Dict): boolean {
            return this.safeBool(m, 'spot', false) === true;
        }
    `);
    assert.ok(overridden.includes('this.SafeBool(m, "spot", false)'));
});

test('Go lowers safeDict/safeList with nested safe defaults and WsArrayCache natively', () => {
    const code = printExchangeGo(`
        demo(resp: Dict, fallbackRows: any[], trades: ArrayCache): any {
            const data = this.safeDict(resp, 'data', this.safeDict(resp, 'result', {}));
            const rows = this.safeList(resp, 'items', this.safeList(resp, 'prices', fallbackRows));
            const first = this.safeDict(trades, 0);
            return [data, rows, first];
        }
    `);
    assert.ok(!code.includes('this.SafeDict('), `unexpected SafeDict fallback:\n${code}`);
    assert.ok(!code.includes('this.SafeList('), `unexpected SafeList fallback:\n${code}`);
    assert.ok(code.includes('data, _ := resp["data"].(map[string]any)'));
    assert.match(code, /dict\d+, _ := resp\["result"\]\.\(map\[string\]any\)\n\tif dict\d+ == nil {\n\t\tdict\d+ = map\[string\]any\{\}\n\t}\n\tif data == nil {\n\t\tdata = dict\d+\n\t}/);
    assert.ok(code.includes('rows, _ := resp["items"].([]any)'));
    assert.match(code, /rows\d+, _ := resp\["prices"\]\.\(\[\]any\)\n\tif rows\d+ == nil {\n\t\trows\d+ = fallbackRows\n\t}\n\tif rows == nil {\n\t\trows = rows\d+\n\t}/);
    assert.match(code, /var snapshot\d+ \[\]any\n\tif trades != nil {\n\t\tsnapshot\d+ = trades\.ToArray\(\)\n\t}\n\tvar first map\[string\]any\n\tif 0 < len\(snapshot\d+\) {\n\t\tfirst, _ = snapshot\d+\[0\]\.\(map\[string\]any\)\n\t}/);
});
