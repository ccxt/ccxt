import assert from 'node:assert/strict';
import test from 'node:test';
import { lowerSourceFile } from '../ir/lower.js';
import { createInMemoryIRProgram, createIRProgram } from '../ir/program.js';
import { GoPrinter } from '../ir/printers/go.js';
import { JavaPrinter } from '../ir/printers/java.js';
import { CSharpPrinter } from '../ir/printers/csharp.js';
import { RustPrinter } from '../ir/printers/rust.js';
import { RustBasePrinter } from '../ir/printers/rust/basePrinter.js';
import { IR_FLOAT, IR_INT, irNullable, type IRStmt } from '../ir/types.js';

function declaration(body: readonly IRStmt[], name: string) {
    const stmt = body.find(s => s.kind === 'varDecl' && s.name === name);
    assert.ok(stmt?.kind === 'varDecl' && stmt.init, name);
    return stmt;
}

test('const primitive shortcuts skip the declaration lookup, but not for logical and/or', t => {
    const { sourceFile, checker } = createInMemoryIRProgram(`
        class Exchange {
            demo(text: string, flag: boolean) {
                const literal = 'ccxt';
                const negated = !flag;
                const upper = text.toUpperCase();
                const lower = text.toLowerCase();
                const and = flag && text;
                const or = flag || text;
            }
        }`);
    const lookup = t.mock.method(checker, 'getTypeAtLocation');
    const body = lowerSourceFile(sourceFile, checker, { strict: true }).classes[0].methods[0].body;
    const queried = lookup.mock.calls.map(call => call.arguments[0].getText(sourceFile));
    for (const [name, kind, type] of [
        ['literal', 'strLit', 'string'],
        ['negated', 'logical', 'bool'],
        ['upper', 'strToUpper', 'string'],
        ['lower', 'strToLower', 'string'],
    ]) {
        const stmt = declaration(body, name);
        assert.equal(stmt.init!.kind, kind, name);
        assert.equal(stmt.varType.kind, type, name);
    }
    assert.deepEqual(queried.filter(name => ['literal', 'negated', 'upper', 'lower', 'and', 'or'].includes(name)), ['and', 'or']);
});

test('in-memory programs preserve inferred nullability under strict checking', () => {
    const { program, sourceFile, checker } = createInMemoryIRProgram(`
        class Exchange {
            demo(text?: string) {
                const copy = text;
                return copy;
            }
        }`);
    assert.equal(program.getCompilerOptions().strict, true);
    const body = lowerSourceFile(sourceFile, checker, { strict: true }).classes[0].methods[0].body;
    assert.deepEqual(declaration(body, 'copy').varType, irNullable({ kind: 'string' }));
});

test('conditional expressions retain dynamic arms and nullable integers', () => {
    const { sourceFile, checker } = createInMemoryIRProgram(`
        type Int = number | undefined;
        type Dict = Record<string, any>;
        type NullableDict = Dict | undefined;
        class Exchange {
            demo(raw: any, dict: Dict, parsed: NullableDict, n: Int, flag: boolean) {
                const response = (parsed !== undefined) ? parsed : raw;
                const reversed = flag ? raw : dict;
                const dynamic = raw ?? dict;
                const fallback = parsed ?? raw;
                const known = dict ?? raw;
                const empty = undefined ?? dict;
                const maybe = flag ? 1 : n;
                const resolved = n ?? 1;
                const min = Math.min(n, 500);
                const max = Math.max(1000, n);
                const mixed = Math.min(n, 1.5);
                const power = Math.pow(2, -1);
            }
        }`);
    const body = lowerSourceFile(sourceFile, checker, { strict: true }).classes[0].methods[0].body;
    const type = (name: string) => declaration(body, name).init!.type;
    for (const name of ['response', 'reversed', 'dynamic', 'fallback']) {
        assert.equal(type(name).kind, 'any', name);
    }
    assert.equal(declaration(body, 'response').varType.kind, 'any');
    assert.equal(type('known').kind, 'dict');
    assert.equal(type('empty').kind, 'dict');
    assert.deepEqual(type('maybe'), irNullable(IR_INT));
    for (const name of ['resolved', 'min', 'max']) {
        assert.deepEqual(type(name), IR_INT, name);
    }
    assert.deepEqual(type('mixed'), IR_FLOAT);
    assert.deepEqual(type('power'), IR_FLOAT);
});

test('bitbank candle window and resolved timestamp stay integral', () => {
    const file = 'ts/src/bitbank.ts';
    const { program, checker } = createIRProgram([file]);
    const mod = lowerSourceFile(program.getSourceFile(file)!, checker, { strict: true });
    const body = mod.classes[0].methods.find(m => m.name === 'fetchOHLCV')!.body;
    for (const name of ['duration', 'windowLimit', 'windowMs', 'sinceResolved']) {
        const stmt = declaration(body, name);
        assert.deepEqual(stmt.varType, IR_INT, name);
        assert.deepEqual(stmt.init!.type, IR_INT, name);
    }
    assert.deepEqual(declaration(body, 'limitResolved').init!.type, irNullable(IR_INT));
});

test('direct boolean dictGet on MarketInterface emits fast-path checks in Go and Java', () => {
    const { sourceFile, checker } = createInMemoryIRProgram(`
        type Bool = boolean | undefined;
        interface MarketInterface { spot: boolean; linear: Bool; }
        class Exchange {
            demo(market: MarketInterface): boolean {
                const isSpot: boolean = market['spot'];
                if (market['spot'] && market['linear']) {
                    return isSpot;
                }
                return false;
            }
        }`);
    const mod = lowerSourceFile(sourceFile, checker, { strict: true });
    const goOut = new GoPrinter().printModule(mod);
    assert.match(goOut, /var isSpot bool = market\["spot"\] == true/);
    assert.match(goOut, /market\["linear"\] == true/);
    assert.doesNotMatch(goOut, /this\.SafeBool\(/);
    const javaOut = new JavaPrinter().printModule(mod);
    assert.match(javaOut, /Boolean\.TRUE\.equals\(.*\.get\("spot"\)/);
    assert.match(javaOut, /Boolean\.TRUE\.equals\(.*\.get\("linear"\)/);
});

test('Kalshi handleErrors emits one Go nil check for null and undefined responses', () => {
    const file = 'ts/src/kalshi.ts';
    const { program, checker } = createIRProgram([file]);
    const mod = lowerSourceFile(program.getSourceFile(file)!, checker, { strict: true });
    const cls = mod.classes[0];
    const methods = cls.methods.filter(m => m.name === 'handleErrors');
    const out = new GoPrinter().printModule({ ...mod, classes: [{ ...cls, methods }] });
    assert.equal(out.match(/response [!=]= nil/g)?.length, 1);
    assert.match(out, /code >= 400/);
});

test('C# printCompare coerces string/bool dictGet operands against typed or dictGet peers', () => {
    const { sourceFile, checker } = createInMemoryIRProgram(`
        type Str = string | undefined;
        type Bool = boolean | undefined;
        interface MarketInterface { id: Str; type: string; linear: Bool; }
        class Exchange {
            demo(market: MarketInterface, other: MarketInterface, rowId: Str, flag: Bool): boolean {
                return (rowId === market['id']) && (market['type'] !== other['type']) && (market['linear'] === flag);
            }
        }`);
    const mod = lowerSourceFile(sourceFile, checker, { strict: true });
    const csOut = new CSharpPrinter().printModule(mod);
    assert.match(csOut, /rowId == \(\(string\)/);
    assert.match(csOut, /\(\(string\).* != \(\(string\)/);
    assert.match(csOut, /\(\(bool\?\).* == flag/);
});

test('Rust dictLit preallocates IndexMap capacity for large literals and safeTrade', () => {
    const { sourceFile, checker } = createInMemoryIRProgram(`
        type Dict = Record<string, any>;
        class Exchange {
            safeTrade(trade: Dict, market?: any): Dict { return trade; }
            demo(market: any): Dict {
                const small: Dict = { 'a': 1, 'b': 2, 'c': 3 };
                const nested: Dict = {
                    'a': 1, 'b': 2, 'c': 3, 'd': 4,
                    'e': { 'q': 1, 'r': 2, 's': 3, 't': 4 },
                };
                return this.safeTrade({ 'id': '1', 'price': 2, 'amount': 3, 'fee': small }, market);
            }
        }`);
    const mod = lowerSourceFile(sourceFile, checker, { strict: true });
    const rustOut = new RustPrinter().printModule(mod);
    assert.match(rustOut, /IndexMap::new\(\)/);
    assert.match(rustOut, /IndexMap::with_capacity\(5\)/);
    assert.match(rustOut, /IndexMap::with_capacity\(4\)/);
    assert.match(rustOut, /IndexMap::with_capacity\(6\)/);
});

test('Exchange base subclasses under base/exchanges/ normalize declaringClass to Exchange for Java and Rust', () => {
    const files = ['ts/src/paradex.ts', 'ts/src/dydx.ts', 'ts/src/pro/mexc.ts'];
    const { program, checker } = createIRProgram(files);
    const paradexMod = lowerSourceFile(program.getSourceFile('ts/src/paradex.ts')!, checker, { strict: true });
    const paradexJava = new JavaPrinter().printModule(paradexMod);
    assert.match(paradexJava, /Object account = this\.retrieveStarkAccount\(/);
    const dydxMod = lowerSourceFile(program.getSourceFile('ts/src/dydx.ts')!, checker, { strict: true });
    const dydxJava = new JavaPrinter().printModule(dydxMod);
    assert.match(dydxJava, /List<\?> _arr0 = \(List<\?>\) \(this\.encodeDydxTxForSigning\(/);
    assert.match(dydxJava, /credentials = \(Map<String, Object>\) \(Object\) \(this\.retrieveDydxCredentials\(/);
    const mexcWsMod = lowerSourceFile(program.getSourceFile('ts/src/pro/mexc.ts')!, checker, { strict: true, isWs: true });
    const mexcWsRust = new RustPrinter().printModule(mexcWsMod);
    assert.match(mexcWsRust, /self\.decode_proto_msg\(&\[/);
    assert.doesNotMatch(mexcWsRust, /self\.parent\.decode_proto_msg\(/);
});

test('Rust borrows markets for parser reads and keeps mutable inputs owned', () => {
    const { sourceFile, checker } = createInMemoryIRProgram(`
        type Dict = Record<string, any>;
        interface MarketInterface { symbol: string; spot: boolean; }
        type Market = MarketInterface | undefined;
        class demo {
            parseTrade(trade: Dict, market: Market = undefined): Dict {
                return { 'spot': market !== undefined && market['spot'], 'id': trade['id'] };
            }
            parseOrder(order: Dict, market: Market = undefined): Dict {
                market = undefined;
                return order;
            }
        }`);
    const out = new RustPrinter().printModule(lowerSourceFile(sourceFile, checker, { strict: true }));
    assert.match(out, /pub fn parse_trade\(.*market: Option<&Market>/);
    assert.match(out, /fn __slot_parse_trade\(.*market: Option<&Market>/);
    assert.match(out, /pub fn parse_order\(.*market: Option<Market>/);
    assert.doesNotMatch(out, /trade\.clone\(\)|market\.clone\(\)/);
});

test('Rust forwards borrowed markets through safeMarket and reads resolved fields in place', () => {
    const { sourceFile, checker } = createInMemoryIRProgram(`
        type Dict = Record<string, any>;
        interface MarketInterface { symbol: string; spot: boolean; }
        type Market = MarketInterface | undefined;
        class demo {
            safeMarket(marketId: string, market: Market = undefined): MarketInterface {
                if (market !== undefined) return market;
                return { 'symbol': marketId, 'spot': true };
            }
            parseTicker(ticker: Dict, market: Market = undefined): Dict {
                const resolved = this.safeMarket('BTC', market);
                return { 'symbol': resolved['symbol'], 'spot': resolved['spot'] };
            }
            parseTrade(trade: Dict, market: Market = undefined): Dict {
                if (market !== undefined) market['spot'] = false;
                return trade;
            }
        }`);
    const out = new RustPrinter().printModule(lowerSourceFile(sourceFile, checker, { strict: true }));
    assert.match(out, /self\.safe_market\(.*?, market, None, None\)/);
    assert.doesNotMatch(out, /resolved\.clone\(\)/);
    assert.match(out, /pub fn parse_trade\(.*market: Option<Market>/);
});

function printMarketDefaults(literal: string, update = '') {
    const { sourceFile, checker } = createInMemoryIRProgram(`
        type Dict = Record<string, any>;
        class Exchange {
            safeMarketStructure(market: Dict = undefined): Dict {
                const defaults = ${literal};
                ${update}
                return this.extend(defaults, market);
            }
        }`);
    return new RustBasePrinter().printModule(lowerSourceFile(sourceFile, checker, { strict: true }));
}

test('Rust null checks borrow market values without cloning them', () => {
    const out = printMarketDefaults("{ 'limits': undefined }",
        "if ((market === undefined) || !('limits' in market)) { defaults['limits'] = {}; }");
    assert.match(out, /matches!\(&\(market\), Value::Null\)/);
    assert.doesNotMatch(out, /matches!\(&\(market\.clone\(\)\), Value::Null\)/);
});

test('Rust derives shared defaults from the TS literal, including renamed locals and new fields', () => {
    const shared = printMarketDefaults("{ 'spot': false, 'limits': { 'min': undefined } }");
    assert.match(shared, /static MARKET_DEFAULTS: LazyLock<Dict>/);
    assert.match(shared, /let defaults = MARKET_DEFAULTS\.clone\(\);/);
    assert.match(shared, /self\.extend_t\(.*defaults.*market/);
    const changed = printMarketDefaults("{ 'spot': true, 'limits': { 'step': 42 }, 'category': 'new' }");
    assert.match(changed, /static MARKET_DEFAULTS: .*"spot".*true.*"step".*42.*"category".*"new"/);
    assert.doesNotMatch(changed, /"min"\.to_string\(\)/);
});

test('Rust builds market defaults per call when TS starts reading runtime data or mutating defaults', () => {
    for (const literal of [
        "{ 'limits': { 'min': market['min'] } }",
        "{ 'spot': this.safeBool(market, 'spot') }",
        "{ ...market, 'spot': false }",
        "{ [market['id']]: false }",
    ]) {
        assert.doesNotMatch(printMarketDefaults(literal), /MARKET_DEFAULTS/);
    }
    const updated = printMarketDefaults("{ 'spot': false }", "defaults['spot'] = market['spot'];");
    assert.doesNotMatch(updated, /MARKET_DEFAULTS/);
    assert.match(updated, /let mut defaults:/);
    assert.doesNotMatch(printMarketDefaults("{ 'spot': false }", 'this.log(defaults);'), /MARKET_DEFAULTS/);
});

test('Rust only shares literal nested defaults on the lazy initialization path', () => {
    const out = printMarketDefaults("{ 'limits': undefined, 'precision': undefined }",
        "const result = this.extend(defaults, market); if (!('limits' in market)) { result['limits'] = { 'cost': { 'min': undefined } }; } if (!('precision' in market)) { result['precision'] = { 'amount': market['step'] }; }");
    assert.match(out, /\(market\)\.as_map\(\).*contains_key\("limits"\)/);
    assert.equal(out.match(/static DEFAULT:/g)?.length, 1);
    assert.match(out, /static DEFAULT: .*"cost".*"min"/);
    assert.match(out, /"precision".*"step"/);
});

const SHAPE_READERS = `
    type Dict = Record<string, any>;
    type List = any[];
    class Exchange {
        safeBool (o: unknown, k: string, d: boolean): boolean;
        safeBool (o: unknown, k: string, d?: boolean): boolean | undefined;
        safeBool (o: unknown, k: string, d?: boolean): boolean | undefined { return d; }
        safeList (o: unknown, k: string, d: List): List;
        safeList (o: unknown, k: string, d?: List): List | undefined;
        safeList (o: unknown, k: string, d?: List): List | undefined { return d; }
        demo (raw: Dict | undefined, k: string) { return EXPR; }
    }`;

function lowerReturn(expr: string) {
    const { sourceFile, checker } = createInMemoryIRProgram(SHAPE_READERS.replace('EXPR', () => expr));
    const demo = lowerSourceFile(sourceFile, checker, { strict: true }).classes[0].methods.find(m => m.name === 'demo')!;
    return JSON.parse(JSON.stringify(demo.body, (key, value) => (key === 'span' ? undefined : value)));
}

test('native shape reads lower to the same node as the safe readers', () => {
    for (const [native, reader] of [
        ["raw?.['k'] === true", "this.safeBool (raw, 'k', false)"],
        ["raw?.['k'] !== true", "!this.safeBool (raw, 'k', false)"],
        ["raw?.['k'] !== false", "this.safeBool (raw, 'k', true)"],
        ["raw?.['k'] === false", "!this.safeBool (raw, 'k', true)"],
        ["Array.isArray (raw?.['k']) ? raw['k'] : []", "this.safeList (raw, 'k', [])"],
        ["Array.isArray (raw?.['k']) ? raw['k'] : undefined", "this.safeList (raw, 'k')"],
    ]) {
        assert.deepEqual(lowerReturn(native), lowerReturn(reader), native);
    }
});

test('any other optional chain is a transpile error', () => {
    for (const expr of [
        "raw?.['k']",
        "raw?.['k'] === 'x'",
        "raw?.['k'] ?? false",
        "raw?.[k] === true",
        "Array.isArray (raw?.['a']) ? raw['b'] : []",
        "Array.isArray (raw?.['k']) ? raw['k'] : [ 1 ]",
        'raw?.length',
        "this.safeList?.(raw, 'k')",
    ]) {
        assert.throws(() => lowerReturn(expr), /Unsupported `\?\.`/, expr);
    }
});
