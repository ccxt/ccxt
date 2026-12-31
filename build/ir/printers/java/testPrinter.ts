// Test functions have a different ABI from exchange implementations: BaseTest
// discovers public methods by reflection, and REST covers two sibling tiers.
import { assertNever, type IRComments, type IRExpr, type IRMethod, type IRModule, type IRParam, type IRStmt } from '../../types.js';
import { formatFloat, isIntegralJavaType, isNumericJavaType } from './expr.js';
import { definitelyExits } from './stmt.js';
import { BASE_CALL_PADS, BASE_FIELD_TYPES, BASE_METHOD_RETURNS, BASE_PAIR_METHODS, capitalizeJava, escapeJavaString as quote, javaIdent } from './types.js';

export type JavaTestMode = 'base' | 'crypto' | 'main' | 'exchange' | 'ws';
type MethodCall = Extract<IRExpr, { kind: 'methodCall' }>;
type Param = Pick<IRParam, 'name' | 'type' | 'rawTypeName'>;
interface Expr { code: string; type: string }
const MAP = 'Map<String, Object>';
const LIST = 'List<Object>';
const STRINGS = 'List<String>';
const FUTURE = 'CompletableFuture<?>';
const FUTURES = `List<${FUTURE}>`;
const VARARGS = new Set(['concat', 'assertDictionaryResponse', 'assertNonEmtpyArray', 'exchangeProp', 'validateTickerExceptionForPercentage']);
const CRYPTO = new Set(['hash', 'hmac', 'ecdsa', 'rsa', 'jwt', 'crc32']);
const BOOL_CALLS = new Set(['isSync', 'isWindows', 'isAmd64', 'ioFileExists', 'getCliArgValue', 'wsClientHasPendingFutures', 'isWsTestCompleted']);
const STRING_CALLS = new Set(['getRootDir', 'getLang', 'getExt', 'exceptionMessage']);
const ASYNC_CALLS = new Set(['callMethod', 'callExchangeMethodDynamically', 'getTestFiles', 'close']);
const RETURNS: Record<string, string> = {
    getTestSymbol: 'String', getValidSymbol: 'String', getMarketsFromExchange: MAP, loadStaticData: MAP,
    getTickerVolume: 'Double', countSignificantKeys: 'long', initOfflineExchange: 'BaseExchange', getActiveMarkets: LIST,
    tcoMininumAmount: 'Double', tcoMininumCost: 'Double', tcoGetMinimumAmountForLimitPrice: 'Double',
    tcoCreateOrderSafe: 'Order', fetchBestBidAsk: 'List<Double>',
};

function expr(code: string, type = 'Object'): Expr { return { code, type }; }
function methodName(name: string): string { return name.startsWith('assert') ? capitalizeJava(name) : javaIdent(name); }
function unwrapped(e: IRExpr): IRExpr {
    while (e.kind === 'cast' || e.kind === 'paren') e = e.expr;
    return e;
}
function number(x: Expr, integral = false): string {
    if (x.type === 'Number') return `${x.code}.${integral ? 'longValue' : 'doubleValue'}()`;
    if (isNumericJavaType(x.type)) return x.code;
    return `((Number) ${x.code}).${integral ? 'longValue' : 'doubleValue'}()`;
}
function as(x: Expr, type = 'Object'): string {
    if (x.type === type || type === 'Object' || x.type === 'null' || (type === 'BaseExchange' && x.type === 'Exchange')) return x.code;
    if (type === 'boolean') return `Boolean.TRUE.equals(${x.code})`;
    if (type === 'int' || type === 'long') return `(${type}) ${number(x, true)}`;
    if (type === 'Long' || type === 'Double') {
        if (isNumericJavaType(x.type)) return `(${type === 'Long' ? 'long' : 'double'}) ${number(x)}`;
        return `(${x.code} == null ? null : ((Number) ${x.code}).${type === 'Long' ? 'longValue' : 'doubleValue'}())`;
    }
    if (type === 'List<?>' && x.type.startsWith('List<')) return x.code;
    const bridge = type.startsWith('List<') && x.type.startsWith('List<') ? '(List<?>) ' : '';
    return `((${type}) ${bridge}${x.code})`;
}

// Keep this independent of the TS type of a particular *argument*. The same
// formal types must be used at declarations, imports and reflective entrypoints.
function paramType(fn: string, p: Param, mode: JavaTestMode): string {
    const { name, rawTypeName: raw } = p;
    if (name === 'exchange') {
        return mode === 'ws' || mode === 'base' || fn.startsWith('tco') || ['testCreateOrder', 'testFetchL2OrderBook', 'fetchBestBidAsk', 'testReturnResponseHeaders'].includes(fn) ? 'Exchange' : 'BaseExchange';
    }
    if (name === 'skippedProperties' || ['tests', 'target', 'featureObj', 'currencyValues', 'argParams'].includes(name) || ['Dict', 'Market', 'Currency'].includes(raw ?? '')) return MAP;
    if (name === 'methodArgv' || raw === 'string') return 'String';
    if (raw === 'Str' && !['key', 'targetExchange', 'assertingKey', 'testName', 'expectedCode', 'expectedSymbol', 'hint'].includes(name)) return 'String';
    if (name === 'argSymbols' || (name === 'symbols' && raw === 'string[]')) return STRINGS;
    if (fn === 'getTestSymbol' && name === 'symbols') return 'List<?>';
    if (fn === 'sanitizeDataInput' && name === 'input') return LIST;
    if (fn === 'tcoTryCancelOrder' && name === 'order') return 'Order';
    if (raw === 'boolean' && name !== 'isWs' || ['deep', 'ascending', 'includeUnknown'].includes(name)) return 'boolean';
    if (raw === 'number' && name === 'size') return 'int';
    if (raw === 'Num' && (name === 'since' || name === 'limit')) return 'Long';
    if ((raw === 'number' || raw === 'Num') && name !== 'now') return 'Double';
    return 'Object';
}

export class JavaTestPrinter {
    private lines: string[] = [];
    private depth = 0;
    private tempId = 0;
    private vars = new Map<string, string>();
    private fields = new Map<string, string>();
    private functions = new Map<string, IRMethod>();
    private resultType = 'void';
    private needsCatch = false;

    constructor(
        private readonly mode: JavaTestMode,
        private readonly className: string,
        private readonly core: ReadonlyMap<string, readonly string[]>,
        private readonly shared: ReadonlySet<string>,
    ) {}

    print(mod: IRModule): string {
        const main = this.mode === 'main';
        const cls = mod.classes.find(c => c.name === 'testMainClass');
        if (main && !cls) throw new Error(`Missing testMainClass in ${mod.fileName}`);
        const functions = main ? cls!.methods : mod.functions;
        this.functions = new Map(functions.map(f => [f.name, f]));
        this.lines = [];
        this.fields.clear();
        this.open(`public class ${this.className} extends BaseTest`);
        for (const field of cls?.properties ?? []) {
            const type = field.initializer?.kind === 'boolLit' ? 'boolean' : field.initializer?.kind === 'arrayLit' ? LIST
                : ['skippedMethods', 'checkedPublicTests', 'testFiles'].includes(field.name) ? MAP
                : ['ext', 'lang'].includes(field.name) ? 'String' : 'Object';
            this.fields.set(field.name, type);
            const init = field.initializer ? ` = ${this.value(field.initializer, type)}` : '';
            this.line(`public ${type} ${javaIdent(field.name)}${init};`);
        }
        for (const fn of functions) {
            // Base equality is native Objects.equals, not a second test method.
            if (fn.name !== 'equals') this.method(fn);
        }
        this.close();
        const pkg = this.mode === 'ws' ? 'tests.exchange.ws' : this.mode === 'base' || this.mode === 'crypto' ? 'tests.base' : 'tests.exchange';
        const imports = ['tests.BaseTest', 'java.util.*'];
        if (this.mode === 'ws') imports.push('tests.exchange.*');
        if (this.mode === 'crypto') imports.push('io.github.ccxt.base.Crypto');
        else {
            imports.push('io.github.ccxt.Exchange');
            if (this.mode !== 'base') imports.push('io.github.ccxt.BaseExchange', 'io.github.ccxt.errors.*', 'java.util.concurrent.CompletableFuture');
            if (this.className === 'TestCreateOrder') imports.push('io.github.ccxt.types.Order');
            if (mod.metadata.usesPrecise) imports.push('io.github.ccxt.base.Precise');
            if (main) imports.push('io.github.ccxt.base.Functions', 'io.github.ccxt.base.JsonHelper');
        }
        return [`package ${pkg};`, '', ...imports.map(i => `import ${i};`), '',
            '// PLEASE DO NOT EDIT THIS FILE, IT IS GENERATED AND WILL BE OVERWRITTEN:',
            '// https://github.com/ccxt/ccxt/blob/master/CONTRIBUTING.md#how-to-contribute-code', '', ...this.lines, ''].join('\n');
    }

    private line(code: string): void { this.lines.push('    '.repeat(this.depth) + code); }
    private open(head: string): void { this.line(head ? `${head} {` : '{'); this.depth++; }
    private close(suffix = ''): void { this.depth--; this.line('}' + suffix); }
    private comments(comments?: IRComments): void {
        for (const comment of comments?.leading ?? []) {
            for (const line of comment.text.split('\n')) this.line(line.trimEnd());
        }
    }
    private temp(prefix: string): string { return `${prefix}${++this.tempId}`; }
    private result(fn: IRMethod): string {
        if (RETURNS[fn.name]) return RETURNS[fn.name];
        const t = fn.returnType;
        if (t.kind === 'promise') {
            if (this.mode === 'main' && t.inner.kind === 'bool') return 'Boolean';
            if (this.mode === 'ws' && t.inner.kind === 'void') return 'Void';
            return 'Object';
        }
        if (t.kind === 'void') return 'void';
        return t.kind === 'bool' && this.mode === 'exchange' ? 'boolean' : 'Object';
    }
    private method(fn: IRMethod): void {
        this.vars.clear();
        this.tempId = 0;
        this.needsCatch = false;
        this.resultType = this.result(fn);
        const shared = this.className === 'TestSharedMethods';
        const stat = shared || ((this.mode === 'exchange' || this.mode === 'ws') && ['void', 'boolean'].includes(this.resultType));
        const ret = fn.isAsync ? `CompletableFuture<${this.resultType}>` : this.resultType;
        const signature = `public ${stat ? 'static ' : ''}${ret} ${methodName(fn.name)}`;
        const params = fn.params.map(p => {
            const type = paramType(fn.name, p, this.mode);
            this.vars.set(p.name, type);
            return `${type} ${javaIdent(p.name)}`;
        });
        const first = fn.params.findIndex(p => p.defaultValue || p.isOptional || p.isRest);
        const varargs = shared && VARARGS.has(fn.name);
        if (shared && !varargs && first !== -1) {
            for (let i = first; i < params.length; i++) {
                this.lines.push('');
                this.open(`${signature}(${params.slice(0, i).join(', ')})`);
                const args = fn.params.map((p, j) => j < i ? javaIdent(p.name) : p.defaultValue ? this.value(p.defaultValue) : 'null');
                this.line(`${ret === 'void' ? '' : 'return '}${methodName(fn.name)}(${args.join(', ')});`);
                this.close();
            }
        }
        if (varargs) params.splice(first, params.length - first, 'Object... optionalArgs');
        this.lines.push('');
        this.comments(fn.comments);
        this.open(`${signature}(${params.join(', ')})`);
        if (varargs) fn.params.slice(first).forEach((p, i) => {
            this.line(`Object ${javaIdent(p.name)} = optionalArgs.length > ${i} ? optionalArgs[${i}] : null;`);
        });
        if (fn.isAsync) this.open('return BaseExchange.supplyAsync(() ->');
        const start = this.lines.length;
        if (this.className === 'TestOrderBook' && fn.name === 'testOrderBook') {
            // extend reads entrySet once, snapshotting both sides and metadata under the WS frame lock.
            this.line('if (orderbook instanceof java.util.Map<?, ?>) orderbook = exchange.extend(null, orderbook);');
        }
        // Java doesn't expose the WS ArrayCache variants used by this one base check.
        if (!(this.className === 'TestSafeMethods' && fn.name === 'testCacheSafeCalls')) this.block(fn.body);
        if (ret !== 'void' && !definitelyExits(fn.body)) this.line('return null;');
        // The reflection entrypoint on BaseTest declares checked exceptions;
        // contain those at the supplier boundary, not at each individual call.
        if (this.needsCatch) {
            const body = this.lines.splice(start);
            this.open('try');
            for (const line of body) this.lines.push('    ' + line);
            this.close(' catch (RuntimeException error) {');
            this.line('    throw error;');
            this.line('} catch (Exception error) {');
            this.line('    throw new RuntimeException(error);');
            this.line('}');
        }
        if (fn.isAsync) this.close(');');
        this.close();
    }
    private block(stmts: IRStmt[]): void {
        const parent = this.vars;
        this.vars = new Map(parent);
        for (const s of stmts) {
            this.comments(s.comments);
            this.statement(s);
        }
        this.vars = parent;
    }
    private statement(s: IRStmt): void {
        switch (s.kind) {
        case 'varDecl': {
            const init = s.init && unwrapped(s.init);
            const name = javaIdent(s.name);
            let val: Expr;
            if (init?.kind === 'arrayLit' && s.name === 'promises') val = this.array(init, FUTURE);
            else val = init ? this.render(init) : expr('null', 'null');
            let type = s.isConst && val.type !== 'null' ? val.type : 'Object';
            if (s.name === 'exchange' || s.name === 'mockedExchange') {
                const literal = (init?.kind === 'funcCall' && init.name === 'initExchange' && init.args[0]?.kind === 'strLit' && init.args[0].value === 'Exchange')
                    || (init?.kind === 'methodCall' && init.method === 'initOfflineExchange' && init.args[0]?.kind === 'strLit');
                type = literal || val.type === 'Exchange' ? 'Exchange' : 'BaseExchange';
            }
            this.vars.set(s.name, type);
            this.line(`${type} ${name} = ${as(val, type)};`);
            return;
        }
        case 'arrayDestructure': {
            const pair = s.init.kind === 'methodCall' && BASE_PAIR_METHODS.has(s.init.method);
            const name = this.temp(pair ? 'pair' : 'items');
            this.line(`var ${name} = ${this.value(s.init, pair ? 'Object' : 'List<?>')};`);
            s.targets.forEach((item, i) => {
                if (!item) return;
                this.vars.set(item.name, 'Object');
                const access = pair ? (i === 0 ? 'first()' : 'second()') : `get(${i})`;
                this.line(`var ${javaIdent(item.name)} = ${name}.${access};`);
            });
            return;
        }
        case 'assign': {
            const lhs = this.render(s.target);
            this.line(`${lhs.code} = ${this.value(s.value, lhs.type)};`);
            return;
        }
        case 'compoundAssign': {
            if (s.op !== 'strConcat') throw new Error(`Unsupported test assignment ${s.op}`);
            const target = this.value(s.target);
            this.line(`${target} = String.valueOf(${target}) + ${this.value(s.value)};`);
            return;
        }
        case 'exprStmt': {
            if (s.expr.kind === 'awaitExpr' && s.expr.expr.kind === 'promiseAll') this.all(s.expr.expr.arg);
            else this.line(`${this.value(s.expr)};`);
            return;
        }
        case 'returnStmt': {
            const val = s.value ? ' ' + this.value(s.value, this.resultType) : this.resultType === 'void' ? '' : ' null';
            this.line(`return${val};`);
            return;
        }
        case 'throwStmt': {
            const code = this.value(s.expr);
            this.line(`throw ${s.expr.kind === 'newExpr' ? code : `new RuntimeException(${code})`};`);
            return;
        }
        case 'ifStmt':
            this.open(`if (${this.value(s.cond, 'boolean')})`);
            this.block(s.thenBody);
            if (s.elseBody) {
                this.close(' else {'); this.depth++;
                this.block(s.elseBody);
            }
            this.close();
            return;
        case 'forRange': {
            const name = javaIdent(s.varName);
            const op = s.direction === 'up' ? '<' : '>';
            const step = s.direction === 'up' ? '+' : '-';
            const start = this.value(s.start, 'int');
            const end = number(this.render(s.end), true);
            this.open(`for (int ${name} = ${start}; ${name} ${op}${s.inclusive ? '=' : ''} ${end}; ${name} ${step}= ${this.value(s.step, 'int')})`);
            this.vars.set(s.varName, 'int');
            this.block(s.body);
            this.vars.delete(s.varName);
            this.close();
            return;
        }
        case 'whileStmt':
            this.open(`while (${this.value(s.cond, 'boolean')})`);
            this.block(s.body);
            this.close();
            return;
        case 'tryStmt':
            this.open('try');
            this.block(s.tryBody);
            if (s.catchBody) {
                const error = s.catchVar ?? 'error';
                this.close(` catch (Exception ${javaIdent(error)}) {`); this.depth++;
                this.vars.set(error, 'Exception');
                this.block(s.catchBody);
                this.vars.delete(error);
            }
            if (s.finallyBody) {
                this.close(' finally {'); this.depth++;
                this.block(s.finallyBody);
            }
            this.close();
            return;
        case 'breakStmt': this.line('break;'); return;
        case 'continueStmt': this.line('continue;'); return;
        case 'commentStmt': return;
        case 'blockStmt': this.open(''); this.block(s.body); this.close(); return;
        case 'forOf': case 'forIn': case 'forLoop': case 'objectDestructure': case 'switchStmt':
            throw new Error(`Unsupported Java test statement ${s.kind} at ${s.span?.file}:${s.span?.line}`);
        default: return assertNever(s);
        }
    }

    private value(e: IRExpr, type = 'Object'): string {
        if (e.kind === 'arrayLit' && (type === STRINGS || type === 'List<Double>')) return this.array(e, type.slice(5, -1)).code;
        return as(this.render(e), type);
    }
    private array(e: Extract<IRExpr, { kind: 'arrayLit' }>, element = 'Object'): Expr {
        const args = e.elements.map(({ expr: item, spread }) => {
            if (spread) throw new Error('Unsupported spread in Java test array');
            return item.kind === 'nullLit' ? `(${element}) null` : this.value(item, element);
        });
        const init = args.length ? `Arrays.asList(${args.join(', ')})` : '';
        return expr(`new ArrayList<${element}>(${init})`, `List<${element}>`);
    }
    private dict(e: Extract<IRExpr, { kind: 'dictLit' }>): Expr {
        if (!e.entries.length) return expr('new HashMap<String, Object>()', MAP);
        const name = this.temp('mapLiteral');
        this.line(`${MAP} ${name} = new HashMap<>();`);
        for (const entry of e.entries) {
            if (entry.spread) this.line(`${name}.putAll(${this.value(entry.value, MAP)});`);
            else this.line(`${name}.put(${this.value(entry.key, 'String')}, ${this.value(entry.value)});`);
        }
        return expr(name, MAP);
    }
    private all(arg: IRExpr): Expr {
        let promises: string;
        if (arg.kind === 'arrayLit') {
            promises = this.temp('futures');
            this.line(`${FUTURES} ${promises} = ${this.array(arg, FUTURE).code};`);
        } else promises = this.value(arg, FUTURES);
        this.line(`CompletableFuture.allOf(${promises}.toArray(new CompletableFuture<?>[0])).join();`);
        return expr(`${promises}.stream().<Object>map(CompletableFuture::join).toList()`, LIST);
    }
    private readIndex(target: IRExpr, index: IRExpr): Expr {
        const a = this.render(target);
        const list = as(a, 'List<?>');
        const i = this.value(index, 'int');
        const type = a.type === STRINGS ? 'String' : 'Object';
        const negative = index.kind === 'intLit' && index.value >= 0 ? '' : `${i} < 0 || `;
        return expr(`(${a.code} == null || ${negative}${i} >= ${list}.size() ? null : ${list}.get(${i}))`, type);
    }
    private render(e: IRExpr): Expr {
        switch (e.kind) {
        case 'strLit': return expr(quote(e.value), 'String');
        case 'intLit': return Math.abs(e.value) > 2147483647 ? expr(`${e.raw ?? e.value}L`, 'long') : expr(String(e.value), 'int');
        case 'floatLit': return expr(formatFloat(e.value, e.raw), 'double');
        case 'boolLit': return expr(String(e.value), 'boolean');
        case 'nullLit': return expr('null', 'null');
        case 'arrayLit': return this.array(e);
        case 'dictLit': return this.dict(e);
        case 'varRef': return e.cryptoAlgo ? expr(quote(e.cryptoAlgo), 'String') : expr(javaIdent(e.name), this.vars.get(e.name));
        case 'thisRef': return expr(`${this.className}.this`, this.className);
        case 'propGet': {
            const type = e.target.kind === 'thisRef' ? this.fields.get(e.prop) : BASE_FIELD_TYPES[e.prop];
            return expr(`${this.value(e.target)}.${javaIdent(e.prop)}`, type);
        }
        case 'propSet': {
            const type = e.target.kind === 'thisRef' ? this.fields.get(e.prop) : BASE_FIELD_TYPES[e.prop];
            return expr(`${this.value(e.target)}.${javaIdent(e.prop)} = ${this.value(e.value, type)}`, type);
        }
        case 'strConcat': {
            const a = this.render(e.left), b = this.render(e.right);
            const left = a.type === 'String' || b.type === 'String' ? a.code : `String.valueOf(${a.code})`;
            return expr(`(${left} + ${b.code})`, 'String');
        }
        case 'numAdd': case 'arith': {
            const a = this.render(e.left), b = e.right && this.render(e.right);
            const op = e.kind === 'numAdd' ? '+' : ({ sub: '-', mul: '*', div: '/', mod: '%', neg: '-', pos: '+' } as Record<string, string>)[e.op];
            if (!op) throw new Error(`Unsupported Java test arithmetic: ${e.kind}`);
            const integral = op !== '/' && isIntegralJavaType(a.type) && (!b || isIntegralJavaType(b.type));
            const lhs = op === '/' ? `(double) ${number(a)}` : number(a);
            return expr(b ? `(${lhs} ${op} ${number(b)})` : `(${op}${lhs})`, integral ? 'long' : 'double');
        }
        case 'strLen': return expr(`${this.value(e.target, 'String')}.length()`, 'int');
        // The loose checker may retain a Dict type inside Array.isArray branches
        // (e.g. assertStructure). In tests `.length` there still denotes a list.
        case 'arrLen': case 'dictLen': return expr(`${this.value(e.target, 'List<?>')}.size()`, 'int');
        case 'arrGet': return this.readIndex(e.target, e.index);
        case 'dictGet': {
            if (e.key.type.kind === 'int') return this.readIndex(e.target, e.key);
            const receiver = this.render(e.target), key = this.value(e.key);
            if (receiver.type === 'Exchange' || receiver.type === 'BaseExchange') return expr(`getExchangeProp(${receiver.code}, ${key})`);
            const map = as(receiver, MAP);
            return expr(`(${receiver.code} == null ? null : ${map}.get(${key}))`);
        }
        case 'dictSet': {
            const map = this.value(e.target, MAP), key = this.value(e.key, 'String');
            return expr(e.value.kind === 'nullLit' ? `${map}.remove(${key})` : `${map}.put(${key}, ${this.value(e.value)})`);
        }
        case 'dictHasKey': {
            const target = this.render(e.target), key = this.value(e.key);
            return expr(`(${target.code} != null && ${as(target, MAP)}.containsKey(${key}))`, 'boolean');
        }
        case 'dictKeys': case 'dictValues': {
            const target = this.value(e.target, MAP);
            const keys = e.kind === 'dictKeys';
            return expr(`new ArrayList<>(${target}.${keys ? 'keySet' : 'values'}())`, keys ? STRINGS : LIST);
        }
        case 'strIndexOf': return expr(`${this.value(e.target, 'String')}.indexOf(${this.value(e.search, 'String')})`, 'int');
        case 'strIncludes': return expr(`${this.value(e.target, 'String')}.contains(${this.value(e.search, 'String')})`, 'boolean');
        case 'strStartsWith': return expr(`${this.value(e.target, 'String')}.startsWith(${this.value(e.prefix, 'String')})`, 'boolean');
        case 'strSplit': return expr(`new ArrayList<String>(Arrays.asList(${this.value(e.target, 'String')}.split(java.util.regex.Pattern.quote(${this.value(e.sep, 'String')}), -1)))`, STRINGS);
        case 'arrJoin': return expr(`String.join(${this.value(e.sep, 'String')}, ${this.value(e.target, STRINGS)})`, 'String');
        case 'strReplace': return expr(`${this.value(e.target, 'String')}.replaceFirst(java.util.regex.Pattern.quote(${this.value(e.search, 'String')}), java.util.regex.Matcher.quoteReplacement(${this.value(e.replacement, 'String')}))`, 'String');
        case 'strReplaceAll': return expr(`${this.value(e.target, 'String')}.replace(${this.value(e.search, 'String')}, ${this.value(e.replacement, 'String')})`, 'String');
        case 'strToLower': case 'strToUpper': return expr(`${this.value(e.target, 'String')}.to${e.kind === 'strToLower' ? 'Lower' : 'Upper'}Case(Locale.ROOT)`, 'String');
        case 'toString': return expr(`String.valueOf(${this.value(e.target)})`, 'String');
        case 'arrPush': {
            const a = this.render(e.target);
            return expr(`${a.type === FUTURES ? a.code : as(a, LIST)}.add(${this.value(e.item)})`);
        }
        case 'mathUnary': return expr(`Math.${e.op}(${number(this.render(e.arg))})`, 'double');
        case 'mathBinary': return expr(`Math.${e.op}(${number(this.render(e.left))}, ${number(this.render(e.right))})`, 'double');
        case 'parseFloat': return expr(`Double.parseDouble(String.valueOf(${this.value(e.arg)}))`, 'double');
        case 'dateNow': return expr('System.currentTimeMillis()', 'long');
        case 'numberIsInteger': {
            const id = this.temp('integer');
            return expr(`(${this.value(e.arg)} instanceof Number ${id} && ${id}.doubleValue() == ${id}.longValue())`, 'boolean');
        }
        case 'typeCheck': {
            const operand = this.render(e.target);
            const value = e.check === 'instanceOf' && operand.type === 'Exception' ? `BaseExchange.unwrap(${operand.code})` : operand.code;
            const type = { isArray: 'List<?>', isString: 'String', isBool: 'Boolean', isNumber: 'Number', isDict: 'Map<?, ?>', isNull: '', instanceOf: e.className }[e.check];
            const code = e.check === 'isNull' ? `Objects.isNull(${value})` : `((Object) ${value} instanceof ${type})`;
            return expr(e.negated ? `!${code}` : code, 'boolean');
        }
        case 'compare': {
            const a = this.render(e.left), b = this.render(e.right);
            if (e.op === 'eq' || e.op === 'neq') {
                const neg = e.op === 'neq' ? '!' : '';
                if (a.type === 'null' || b.type === 'null') return expr(`${neg}Objects.isNull(${a.type === 'null' ? b.code : a.code})`, 'boolean');
                if (isNumericJavaType(a.type) && isNumericJavaType(b.type)) {
                    // parseToNumeric returns either Long or Double. A Number pair
                    // must compare by value, not by the runtime wrapper class.
                    if (a.type === b.type && ['Double', 'Long'].includes(a.type)) return expr(`${neg}Objects.equals(${a.code}, ${b.code})`, 'boolean');
                    return expr(`(${number(a)} ${neg ? '!=' : '=='} ${number(b)})`, 'boolean');
                }
                return expr(`${neg}Objects.equals(${a.code}, ${b.code})`, 'boolean');
            }
            const op = { gt: '>', gte: '>=', lt: '<', lte: '<=' }[e.op];
            if (a.type === 'String' && b.type === 'String') return expr(`(${a.code}.compareTo(${b.code}) ${op} 0)`, 'boolean');
            return expr(`(${number(a)} ${op} ${number(b)})`, 'boolean');
        }
        case 'logical': {
            const left = this.value(e.left, 'boolean');
            if (e.op === 'not') return expr(`!(${left})`, 'boolean');
            return expr(`(${left} ${e.op === 'and' ? '&&' : '||'} ${this.value(e.right!, 'boolean')})`, 'boolean');
        }
        case 'truthy': return expr(this.value(e.expr, 'boolean'), 'boolean');
        case 'methodCall': return this.call(e);
        case 'staticCall': return expr(`${e.className}.${e.method}(${this.args(e.args)})`, ['stringGt', 'stringLt', 'stringEq', 'stringGe', 'stringLe'].includes(e.method) ? 'boolean' : 'String');
        case 'funcCall': return this.freeCall(e);
        case 'dynamicCall': {
            if (e.callee.kind !== 'dictGet') throw new Error('Expected computed exchange method');
            return this.dynamic(this.value(e.callee.target), this.value(e.callee.key), e.args);
        }
        case 'newExpr': {
            const type = e.className === 'ccxt.Exchange' ? 'Exchange' : e.className === 'Error' ? 'RuntimeException' : e.className;
            return expr(`new ${type}(${this.args(e.args)})`, type);
        }
        case 'awaitExpr': {
            if (e.expr.kind === 'promiseAll') return this.all(e.expr.arg);
            const awaited = this.render(e.expr);
            return expr(`${as(awaited, FUTURE)}.join()`);
        }
        case 'ternary': {
            const cond = this.value(e.cond, 'boolean'), a = this.render(e.thenExpr), b = this.render(e.elseExpr);
            return expr(`(${cond} ? ${a.code} : ${b.code})`, a.type === b.type ? a.type : 'Object');
        }
        case 'paren': case 'cast': return this.render(e.expr);
        case 'bytesLen': case 'strSlice': case 'arrSlice': case 'bytesSlice': case 'strGet': case 'arrSet':
        case 'arrIncludes': case 'arrIndexOf': case 'strTrim': case 'strEndsWith': case 'strPadStart': case 'strPadEnd':
        case 'arrPop': case 'arrShift': case 'arrReverse': case 'arrConcat': case 'dictDelete': case 'jsonParse':
        case 'jsonStringify': case 'promiseAll': case 'parseInt': case 'update': case 'nullishCoalesce': case 'superCall': case 'lambda':
            throw new Error(`Unsupported Java test expression ${e.kind} at ${e.span?.file}:${e.span?.line}`);
        default: return assertNever(e);
        }
    }

    private args(args: IRExpr[]): string { return args.map(a => this.value(a)).join(', '); }
    private dynamic(receiver: string, method: string, args: IRExpr[]): Expr {
        this.needsCatch = true;
        return expr(`callExchangeMethodDynamically(${receiver}, ${method}, Arrays.asList(${this.args(args)}))`, FUTURE);
    }
    private testCall(prefix: string, name: string, call: MethodCall | Extract<IRExpr, { kind: 'funcCall' }>): Expr {
        const local = prefix === '' || prefix === 'TestMain.this.' ? this.functions.get(name) : undefined;
        const params = local?.params ?? call.calleeSig?.params ?? [];
        const mode = local ? this.mode : 'exchange';
        const args = call.args.map((a, i) => this.value(a, params[i] ? paramType(name, params[i], mode) : 'Object'));
        if (local && this.className !== 'TestSharedMethods') {
            for (const p of local.params.slice(args.length)) args.push(p.defaultValue ? this.value(p.defaultValue) : 'null');
        }
        const type = local?.isAsync || call.calleeSig?.isAsync ? FUTURE : local ? this.result(local) : RETURNS[name];
        return expr(`${prefix}${methodName(name)}(${args.join(', ')})`, type);
    }
    private call(e: MethodCall): Expr {
        if (e.receiver.kind === 'thisRef') return this.testCall('TestMain.this.', e.method, e);
        if (e.receiver.kind === 'varRef' && e.receiver.name === 'testSharedMethods') {
            if (this.mode === 'base' && e.method === 'assertDeepEqual') return expr(`AssertDeepEqual(${this.args(e.args)})`);
            return this.testCall('TestSharedMethods.', e.method, e);
        }
        if (e.receiver.kind === 'varRef' && e.receiver.name === 'console') return expr(`dump(${this.args(e.args)})`);
        const receiver = this.render(e.receiver);
        const name = e.method === 'jsonStringifyWithNull' ? 'json' : e.method;
        if (name === 'spawn' && e.args[0].kind === 'varRef') return expr(`${receiver.code}.spawn(this::${e.args[0].name}, ${this.args(e.args.slice(1))})`);
        // Supply all arguments to select the future-returning core rather than
        // the synchronous TypedSurface convenience overload. Only methods absent
        // on the shared receiver need BaseTest's late-bound entrypoint.
        const core = this.core.get(name);
        if (core && receiver.type === 'BaseExchange' && !this.shared.has(name)) return this.dynamic(receiver.code, quote(name), e.args);
        const pad = BASE_CALL_PADS[name];
        const arity = name === 'fetch' ? e.args.length : core?.length ?? pad?.arity ?? (['featureValue', 'checkProxySettings', 'checkProxyUrlSettings'].includes(name) ? 4 : e.args.length);
        const args: string[] = [];
        for (let i = 0; i < Math.max(arity, e.args.length); i++) {
            const type = core?.[i] ?? pad?.paramTypes?.[i];
            const arg = e.args[i];
            // A bare null is ambiguous between the String[] convenience overload
            // and the List<String> core, even when supplying the full arity.
            if (type === STRINGS && (!arg || unwrapped(arg).kind === 'nullLit')) args.push(`(${STRINGS}) null`);
            else if (arg) args.push(this.value(arg, type));
            else args.push(pad?.defaults[i] ?? (core?.[i] === MAP ? 'new HashMap<String, Object>()' : name === 'fetchOpenInterestHistory' && i === 1 ? '"1h"' : 'null'));
        }
        let type = core ? FUTURE : BASE_METHOD_RETURNS[name];
        if (type?.startsWith('Pair<') || type === 'Ticker' || type === 'Trade' || type === 'Order' || type === 'BigInteger') type = 'Object';
        if (name === 'safeIntegerOmitZero') return expr(`((Long) ${receiver.code}.${name}(${args.join(', ')}))`, 'Long');
        return expr(`${receiver.code}.${name}(${args.join(', ')})`, type);
    }
    private freeCall(e: Extract<IRExpr, { kind: 'funcCall' }>): Expr {
        const { name, args } = e;
        if (name === 'equals') return expr(`Objects.equals(${this.args(args)})`, 'boolean');
        if (this.functions.has(name)) return this.testCall('', name, e);
        if (name.startsWith('test')) return this.testCall(`${capitalizeJava(name)}.`, name, e);
        if (CRYPTO.has(name)) return expr(`Crypto.${capitalizeJava(name)}(${this.args(args)}${name === 'jwt' && args.length === 4 ? ', null' : ''})`, name === 'crc32' ? 'Long' : 'Object');
        switch (name) {
        case 'encode': return expr(`${this.value(args[0], 'String')}.getBytes(java.nio.charset.StandardCharsets.UTF_8)`, 'byte[]');
        case 'jsonStringify': return expr(`Functions.json(${this.args(args)})`, 'String');
        case 'jsonParse': return expr(`JsonHelper.deserialize(${this.value(args[0], 'String')})`);
        case 'convertAscii': return this.render(args[0]);
        case 'isNullValue': return expr(`Objects.isNull(${this.value(args[0])})`, 'boolean');
        case 'isLinux': return expr('System.getProperty("os.name").toLowerCase(Locale.ROOT).contains("linux")', 'boolean');
        case 'getRootException': return expr(`BaseExchange.unwrap(${this.args(args)})`, 'Throwable');
        case 'getEnvVars': return expr('System.getenv()', 'Map<String, String>');
        case 'callExchangeMethodDynamically': case 'callExchangeMethodDynamicallySync': this.needsCatch = true; break;
        }
        const type = BOOL_CALLS.has(name) ? 'boolean' : STRING_CALLS.has(name) ? 'String' : ASYNC_CALLS.has(name) ? FUTURE
            : ['initExchange', 'setFetchResponse', 'setFetchResponseByUrl'].includes(name) ? 'BaseExchange' : 'Object';
        return expr(`${methodName(name)}(${this.args(args)})`, type);
    }
}
