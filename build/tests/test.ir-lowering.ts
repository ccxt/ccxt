import assert from 'node:assert/strict';
import test from 'node:test';
import { lowerSourceFile } from '../ir/lower.js';
import { createInMemoryIRProgram, createIRProgram } from '../ir/program.js';
import { GoPrinter } from '../ir/printers/go.js';
import { JavaPrinter } from '../ir/printers/java.js';
import { CSharpPrinter } from '../ir/printers/csharp.js';
import { baseSignature } from '../ir/printers/csharp/baseSignatures.js';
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
    assert.match(goOut, /var isSpot bool = \*this\.SafeBool\(market, "spot", false\)/);
    assert.match(goOut, /\*this\.SafeBool\(market, "linear", false\)/);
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

test('Rust keeps the type of an error held in a variable, whatever its class name ends with', () => {
    for (const [cls, ctor] of [['InvalidNonce', 'invalid_nonce'], ['RequestTimeout', 'request_timeout'], ['ChecksumError', 'checksum_error']]) {
        const { sourceFile, checker } = createInMemoryIRProgram(`
            import { ${cls} } from '../base/errors.js';
            class demo {
                handle(client: any, messageHash: string) {
                    const error = new ${cls} ('skipped a message');
                    client.reject (error, messageHash);
                }
            }`, 'ts/src/pro/virtual.ts');
        const out = new RustPrinter().printModule(lowerSourceFile(sourceFile, checker, { strict: true }));
        assert.match(out, new RegExp(`error: ExchangeError = ${ctor}\\(`), cls);
    }
});

test('removeRepeatedElementsFromArray can be called from an exchange class in C#, Rust, Java and Go', () => {
    const { sourceFile, checker } = createInMemoryIRProgram(`
        import Exchange from '../base/Exchange.js';
        import type { List } from '../base/types.js';
        export default class demo extends Exchange {
            dedupeById(first: List, second: List): List {
                const rows = this.removeRepeatedElementsFromArray (this.arrayConcat (first, second), false);
                return this.sortBy (rows, 'timestamp');
            }
            dedupeDefault(rows: List): List {
                return this.removeRepeatedElementsFromArray (rows);
            }
        }`, 'ts/src/virtual.ts');
    const mod = lowerSourceFile(sourceFile, checker, { strict: true });
    const cs = new CSharpPrinter().printModule(mod);
    assert.match(cs, /List<object> rows = this\.removeRepeatedElementsFromArray\(this\.arrayConcat\(.*\), false\);/);
    assert.doesNotMatch(cs, /List<T>/);
    const rust = new RustPrinter().printModule(mod);
    assert.match(rust, /remove_repeated_elements_from_array\(.*, &\[Value::from\(false\)\]\)/);
    assert.match(rust, /remove_repeated_elements_from_array\(.*, &\[\]\)/);
    // the omitted flag must match the default declared in Exchange.ts
    const java = new JavaPrinter().printModule(mod);
    assert.match(java, /removeRepeatedElementsFromArray\(.*, false\)/);
    assert.match(java, /removeRepeatedElementsFromArray\(rows, true\)/);
    const go = new GoPrinter().printModule(mod);
    assert.match(go, /RemoveRepeatedElementsFromArray\(.*, false\)/);
    assert.match(go, /RemoveRepeatedElementsFromArray\(rows, true\)/);
});

test('C# base removeRepeatedElementsFromArray returns the List<T> its callers expect', () => {
    const { sourceFile, checker } = createInMemoryIRProgram(`
        type List = any[];
        class BaseExchange {
            removeRepeatedElementsFromArray (input: List, fallbackToTimestamp: boolean = true): List { return input; }
        }`);
    const method = lowerSourceFile(sourceFile, checker, { strict: true }).classes[0].methods[0];
    const sig = baseSignature(method, 'BaseExchange', { base: {}, prediction: {}, snapshot: {}, venue: {}, sync: {}, venueParents: {} });
    assert.equal(sig.typeParams, '<T>');
    assert.equal(sig.returnCs, 'List<T>');
    assert.deepEqual(sig.paramTypes, ['IList<T>', 'bool?']);
});
