import assert from 'node:assert/strict';
import test from 'node:test';
import { lowerSourceFile } from '../ir/lower.js';
import { createInMemoryIRProgram } from '../ir/program.js';
import { RustPrinter } from '../ir/printers/rust.js';
import { RustBasePrinter } from '../ir/printers/rust/basePrinter.js';

const STUB_PREAMBLE = `
    type Dict = Record<string, any>;
    type Int = number | undefined;
    type Bool = boolean | undefined;
    type Str = string | undefined;
    interface Exchange {
        options: Dict;
        markets_by_id: Dict | undefined;
        safeBool(obj: any, key: any, defaultValue?: any): Bool;
        safeBool2(obj: any, k1: any, k2: any, defaultValue?: any): Bool;
        safeBoolN(obj: any, keys: any[], defaultValue?: any): Bool;
        safeDict(obj: any, key: any, defaultValue?: any): Dict;
        safeDict2(obj: any, k1: any, k2: any, defaultValue?: any): Dict;
        safeDictN(obj: any, keys: any[], defaultValue?: any): Dict;
        safeList(obj: any, key: any, defaultValue?: any): any[];
        safeList2(obj: any, k1: any, k2: any, defaultValue?: any): any[];
        safeListN(obj: any, keys: any[], defaultValue?: any): any[];
        safeString(obj: any, key: any, defaultValue?: any): Str;
        loadMarkets(): Promise<Dict>;
    }
    interface demo extends Exchange {}
`;

function printRust(methods: string): string {
    const { sourceFile, checker } = createInMemoryIRProgram(`${STUB_PREAMBLE}
        class demo {
            ${methods}
        }`);
    const mod = lowerSourceFile(sourceFile, checker, { strict: true });
    return new RustPrinter().printModule(mod);
}

test('safeBool/2/N lower natively across Dict, OptDict, Value, and List with semantic guards', () => {
    const out = printRust(`
        computeDefault(): boolean { return true; }
        readBools(d: Dict, od: Dict | undefined, v: any, xs: any[], optIdx: Int, key: string): boolean {
            const a = this.safeBool(d, 'active', false);
            const b = this.safeBool(d, 'enabled');
            const c = this.safeBool(d, key, true);
            const e = this.safeBool(od, 'flag', false);
            const f = this.safeBool(v, 'spot', false);
            const g = this.safeBool(xs, 0, false);
            const h = this.safeBool(xs, optIdx);
            const i = this.safeBool2(d, 'sandbox', 'testnet', false);
            const j = this.safeBoolN(d, ['stop', 'trigger', 'tpsl'], false);
            // Must fall back to runtime helpers for numeric-string on Value, special keys, and effectful defaults
            const fbNum = this.safeBool(v, '0', false);
            const fbSub = this.safeBool(d, 'subscriptions', false);
            const fbEff = this.safeBool(d, 'eff', this.computeDefault());
            let loopOk = false;
            for (let idx = 0; idx < xs.length; idx++) {
                loopOk = loopOk || this.safeBool(xs, idx, false);
            }
            return a && (b === true) && c && e && f && g && (h === true) && i && j && fbNum && fbSub && fbEff && loopOk;
        }
    `);
    assert.match(out, /let a: bool = \(d\)\.get\("active"\)\.and_then\(Value::as_bool\)\.unwrap_or\(false\);/);
    assert.match(out, /let b: Option<bool> = \(d\)\.get\("enabled"\)\.and_then\(Value::as_bool\);/);
    assert.match(out, /let c: bool = \(d\)\.get\(key\)\.and_then\(Value::as_bool\)\.unwrap_or\(true\);/);
    assert.match(out, /let e: bool = \(if let Some\(__d\) = od \{ __d\.get\("flag"\)\.and_then\(Value::as_bool\) \} else \{ None \}\)\.unwrap_or\(false\);/);
    assert.match(out, /let f: bool = \(v\)\.at\("spot"\)\.as_bool\(\)\.unwrap_or\(false\);/);
    assert.match(out, /let g: bool = \(xs\)\.get\(0usize\)\.and_then\(Value::as_bool\)\.unwrap_or\(false\);/);
    assert.match(out, /if let Some\(__n\) = optIdx \{ if let Ok\(__i\) = usize::try_from\(__n\)/);
    assert.match(out, /if let Ok\(__i\) = usize::try_from\(idx\) \{ \(xs\)\.get\(__i\)\.and_then\(Value::as_bool\) \} else \{ None \}/);
    assert.match(out, /\(d\)\.get\("sandbox"\)\.and_then\(Value::as_bool\).*\(d\)\.get\("testnet"\)\.and_then\(Value::as_bool\)/);
    assert.match(out, /for __k in \["stop", "trigger", "tpsl"\]/);
    assert.doesNotMatch(out, /Value::from\("sandbox"\)|Value::from\("stop"\)/);
    assert.match(out, /let fbNum: bool = self\.safe_bool_k_opt\(v, "0", &\[\]\)\.unwrap_or\(false\);/);
    assert.match(out, /let fbSub: bool = self\.safe_bool_k_opt\(d, "subscriptions", &\[\]\)\.unwrap_or\(false\);/);
    assert.match(out, /let fbEff: bool = self\.safe_bool_k_opt\(d, "eff", &\[\]\)\.unwrap_or\(self\.compute_default\(\)\);/);
    assert.doesNotMatch(out, /\.cloned\(/);
});

test('safeDict/2/N borrow-first on read-only locals, chain cleanly, and prevent E0502/E0505/E0716', () => {
    const out = printRust(`
        makeDict(): Dict { return {}; }
        consumeDict(x: Dict): Str { x['seen'] = true; return this.safeString(x, 'id'); }
        readOnlyChain(resp: Dict, optResp: Dict | undefined, raw: any): Str {
            const a = this.safeDict(resp, 'a', {});
            const b = this.safeDict(a, 'b');
            const c = this.safeDict(optResp, 'c', {});
            const d = this.safeDict(raw, 'info', {});
            const e = this.safeDict2(resp, 'k1', 'k2', {});
            const f = this.safeDictN(resp, ['x', 'y'], {});
            const g = this.safeDict(this.options, 'nested', {});
            const h = this.safeDict(this.makeDict(), 'temp', {});
            // Guards: numeric string on Value, special KeyRead key
            const fbNum = this.safeDict(raw, '0', {});
            const fbFut = this.safeDict(resp, 'futures', {});
            const boxCheck: Dict = { 'a': a, 'b': b };
            return this.safeString(c, 'x') ?? this.safeString(d, 'x') ?? this.safeString(e, 'x') ?? this.safeString(f, 'x') ?? this.safeString(g, 'x') ?? this.safeString(h, 'x') ?? this.safeString(fbNum, 'x') ?? this.safeString(fbFut, 'x') ?? this.safeString(boxCheck, 'x');
        }
        async mutatesSelfSafe(): Promise<Str> {
            const sub = this.safeDict(this.options, 'nested', {});
            await this.loadMarkets();
            return this.safeString(sub, 'k');
        }
        livenessBorrowRoot(): Str {
            const resp: Dict = this.makeDict();
            const sub = this.safeDict(resp, 'sub', {});
            const x = this.consumeDict(resp);
            return x ?? this.safeString(sub, 'k');
        }
    `);
    // Borrow-first immutable locals
    assert.match(out, /let a: &Dict = \(resp\)\.get\("a"\)\.and_then\(Value::as_dict\)\.unwrap_or\(empty_dict\(\)\);/);
    assert.match(out, /let b: Option<&Dict> = \(a\)\.get\("b"\)\.and_then\(Value::as_dict\);/);
    assert.match(out, /let c: &Dict = \(if let Some\(__d\) = optResp \{ __d\.get\("c"\)\.and_then\(Value::as_dict\) \} else \{ None \}\)\.unwrap_or\(empty_dict\(\)\);/);
    assert.match(out, /let d: &Dict = \(raw\)\.at\("info"\)\.as_dict\(\)\.unwrap_or\(empty_dict\(\)\);/);
    assert.match(out, /let e: &Dict = \(if let Some\(__v\) = \(resp\)\.get\("k1"\)\.and_then\(Value::as_dict\) \{ Some\(__v\) \} else \{ \(resp\)\.get\("k2"\)\.and_then\(Value::as_dict\) \}\)\.unwrap_or\(empty_dict\(\)\);/);
    assert.match(out, /let f: &Dict = \{ let __o = resp; let mut __v: &Value = &NULL; for __k in \["x", "y"\]/);
    assert.match(out, /let g: &Dict = \(self\.options\)\.get\("nested"\)\.and_then\(Value::as_dict\)\.unwrap_or\(empty_dict\(\)\);/);
    // Temporary receiver materializes owned Dict via .map(Arc::clone).unwrap_or_default() (no E0716)
    assert.match(out, /let mut h: Dict = \(self\.make_dict\(\)\)\.get\("temp"\)\.and_then\(Value::as_dict\)\.map\(Arc::clone\)\.unwrap_or_default\(\);/);
    // Semantic fallback guards
    assert.match(out, /let mut fbNum: Dict = self\.safe_dict_k_t\(raw, "0"\);/);
    assert.match(out, /let mut fbFut: Dict = self\.safe_dict_k_t\(resp, "futures"\);/);
    // Mutating/async method materializes self.options borrow before &mut self / .await (no E0502)
    assert.match(out, /let mut sub: Dict = Arc::clone\(\(self\.options\)\.get\("nested"\)\.and_then\(Value::as_dict\)\.unwrap_or\(empty_dict\(\)\)\);/);
    // Liveness keeps resp non-moved while sub borrows from it (no E0505)
    const livenessFn = out.slice(out.indexOf('pub fn liveness_borrow_root'));
    assert.match(livenessFn, /let sub: &Dict = \(resp\)\.get\("sub"\)\.and_then\(Value::as_dict\)\.unwrap_or\(empty_dict\(\)\);/);
    assert.match(livenessFn, /self\.consume_dict\(Arc::clone\(&\(resp\)\)\)/);
    // Zero nested Value::Dict(Value::Dict(...)) boxes and zero .clone()/.cloned()
    assert.doesNotMatch(out, /Value::(?:Dict|Map|Arr|Array)\(\s*Value::(?:Dict|Map|Arr|Array)/);
    assert.doesNotMatch(out, /\.clone\(|\.cloned\(/);
});

test('safeList/2/N borrow-first on Dict, OptDict, Value, and List with intLit and dynamic index', () => {
    const out = printRust(`
        readLists(d: Dict, od: Dict | undefined, xs: any[], raw: any, optIdx: Int): number {
            const a = this.safeList(d, 'rows', []);
            const b = this.safeList(d, 'maybe');
            const c = this.safeList(od, 'items', []);
            const e = this.safeList(xs, 0, []);
            const f = this.safeList(xs, optIdx, []);
            const g = this.safeList(raw, 'data', []);
            const h = this.safeList2(d, 'asks', 'bids', []);
            const j = this.safeListN(d, ['l1', 'l2'], []);
            // Guards: numeric string on Value, string literal on List, special KeyRead key
            const fbNum = this.safeList(raw, '0', []);
            const fbListStr = this.safeList(xs, 'foo', []);
            const fbCache = this.safeList(d, 'cache', []);
            let total = a.length + (b !== undefined ? b.length : 0) + c.length + e.length + f.length + g.length + h.length + j.length + fbNum.length + fbListStr.length + fbCache.length;
            for (let idx = 0; idx < xs.length; idx++) {
                const row = this.safeList(xs, idx, []);
                total += row.length;
            }
            return total;
        }
    `);
    assert.match(out, /let a: &List = \(d\)\.get\("rows"\)\.and_then\(Value::as_list\)\.unwrap_or\(empty_list\(\)\);/);
    assert.match(out, /let b: Option<&List> = \(d\)\.get\("maybe"\)\.and_then\(Value::as_list\);/);
    assert.match(out, /let c: &List = \(if let Some\(__d\) = od \{ __d\.get\("items"\)\.and_then\(Value::as_list\) \} else \{ None \}\)\.unwrap_or\(empty_list\(\)\);/);
    assert.match(out, /let e: &List = \(xs\)\.get\(0usize\)\.and_then\(Value::as_list\)\.unwrap_or\(empty_list\(\)\);/);
    assert.match(out, /let f: &List = \(if let Some\(__n\) = optIdx \{ if let Ok\(__i\) = usize::try_from\(__n\) \{ \(xs\)\.get\(__i\)\.and_then\(Value::as_list\) \} else \{ None \} \} else \{ None \}\)\.unwrap_or\(empty_list\(\)\);/);
    assert.match(out, /let row: &List = \(if let Ok\(__i\) = usize::try_from\(idx\) \{ \(xs\)\.get\(__i\)\.and_then\(Value::as_list\) \} else \{ None \}\)\.unwrap_or\(empty_list\(\)\);/);
    assert.match(out, /let g: &List = \(raw\)\.at\("data"\)\.as_list\(\)\.unwrap_or\(empty_list\(\)\);/);
    assert.match(out, /let h: &List = \(if let Some\(__v\) = \(d\)\.get\("asks"\)\.and_then\(Value::as_list\) \{ Some\(__v\) \} else \{ \(d\)\.get\("bids"\)\.and_then\(Value::as_list\) \}\)\.unwrap_or\(empty_list\(\)\);/);
    assert.match(out, /let j: &List = \{ let __o = d; let mut __v: &Value = &NULL; for __k in \["l1", "l2"\]/);
    assert.match(out, /let mut fbNum: List = self\.safe_list_k_t\(raw, "0"\);/);
    assert.match(out, /let mut fbListStr: List = self\.safe_list_k_t\(xs, "foo"\);/);
    assert.match(out, /let mut fbCache: List = self\.safe_list_k_t\(d, "cache"\);/);
    assert.doesNotMatch(out, /\.clone\(|\.cloned\(|Arc::clone\(/);
});

test('base printer preserves KeyRead fallback for impl KeyRead params', () => {
    const { sourceFile, checker } = createInMemoryIRProgram(`
        type Dict = Record<string, any>;
        class Exchange {
            safeLedgerEntry(entry: Dict, currency: any = undefined): Dict {
                const fee = this.safeDict(entry, 'fee');
                const info = this.safeDict(entry, 'info', {});
                return { 'fee': fee, 'info': info };
            }
        }`);
    const out = new RustBasePrinter().printModule(lowerSourceFile(sourceFile, checker, { strict: true }));
    assert.match(out, /fn safe_ledger_entry\(&self, entry: impl KeyRead/);
    assert.match(out, /self\.safe_dict_k_o\(&\(entry\), "fee"\)/);
    assert.match(out, /self\.safe_dict_k_t\(&\(entry\), "info"\)/);
    assert.doesNotMatch(out, /\(entry\)\.at\(/);
});
