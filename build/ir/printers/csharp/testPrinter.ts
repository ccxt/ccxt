import { assertNever, type IRComments, type IRExpr, type IRMethod, type IRModule, type IRParam, type IRStmt } from '../../types.js';
import { baseTupleReturn, splitCSharpParamList } from '../csharp.js';

export type CSharpTestMode = 'base' | 'baseWs' | 'crypto' | 'rest' | 'ws' | 'main';
type MethodCall = Extract<IRExpr, { kind: 'methodCall' }>;
type Declaration = Extract<IRStmt, { kind: 'varDecl' }>;
interface Value { code: string; type: string }
interface Signature { params: string[]; result: string }
const DICT = 'Dictionary<string, object>';
const MAP = 'IDictionary<string, object>';
const LIST = 'List<object>';
const ITEMS = 'IList<object>';
const ROWS = `List<${DICT}>`;
const TASK = 'Task<object>';
const CONCURRENT = 'System.Collections.Concurrent.ConcurrentDictionary<string, object>';
const KEYWORDS = new Set('abstract as base bool break byte case catch char checked class const continue decimal default delegate do double else enum event explicit extern false finally fixed float for foreach goto if implicit in int interface internal is lock long namespace new null object operator out override params private protected public readonly ref return sbyte sealed short sizeof stackalloc static string struct switch this throw true try typeof uint ulong unchecked unsafe ushort using virtual void volatile while'.split(' '));
const CRYPTO = new Set(['hash', 'hmac', 'ecdsa', 'rsa', 'jwt', 'crc32']);
const LIST_ENDPOINTS = new Set(['fetchClosedOrders', 'fetchFundingRateHistory', 'fetchLiquidations', 'fetchMarketLeverageTiers', 'fetchMyLiquidations', 'fetchMyTrades', 'fetchOHLCV', 'fetchOpenInterestHistory', 'fetchOpenOrders', 'fetchOrders', 'fetchPositions', 'fetchTrades']);
const ROW_ENDPOINTS = new Set(['fetchAccounts', 'fetchBorrowInterest', 'fetchTransactions', 'fetchDeposits', 'fetchLedger', 'fetchTransfers', 'fetchWithdrawals']);
const DICT_ENDPOINTS = new Set(['createOrder', 'cancelOrder', 'cancelAllOrders', 'fetchBalance', 'fetchTicker', 'fetchLedgerEntry', 'fetchMarkets']);
const TEST_RESULTS: Record<string, string> = {
    helperStrToBinary: 'byte[]', helperStrToBinary5: 'byte[]', helperDefaultInputDict: DICT,
    testSafe: 'bool?', loadExchange: 'bool', getMostActiveSymbols: ITEMS, getTickerVolume: 'double?',
    getNumberOfTestsFromExchange: 'long', countSignificantKeys: 'int', getMarketsFromExchange: DICT,
    initOfflineExchange: 'BaseExchange', getActiveMarkets: LIST, concat: ITEMS, removeProxyOptions: LIST,
    loadEventsFromFile: LIST, loadStaticData: DICT, urlencodedToDict: DICT, sanitizeDataInput: LIST,
    fetchOrder: MAP, fetchBestBidAsk: LIST, tcoCreateOrderSafe: DICT, tcoMininumCost: 'double?',
    tcoMininumAmount: 'double?', tcoGetMinimumAmountForLimitPrice: 'double?',
};

// C# helper contracts determine the runtime box; TS annotations alone do not.
const RESULTS = new Map<string, string>();
function results(type: string, names: string) {
    for (const name of names.split(' ')) RESULTS.set(name, type);
}
results('string', 'getLang getExt getRootDir exceptionMessage convertAscii jsonStringify hmac rsa jwt iso8601 json stringToBase64 binaryToBase64 binaryToString binaryToBase16 binaryToBase58 capitalize decimalToPrecision decode ethGetAddressFromPrivateKey getCcxtVersion getTempDir implodeParams intToBase16 numberToString rawencode readFile strip urlencode urlencodeBase64 urlencodeNested urlencodeWithArrayRepeat uuid uuid16 uuid22 ymdhms yymmdd yyyymmdd');
results('string', 'checkAddress checkProxyUrlSettings convertExpireDate networkCodeToId networkIdToCode parsePrecision safeString safeString2 safeStringLower safeStringLower2 safeStringLowerN safeStringN safeStringUpper safeStringUpper2 safeStringUpperN stringToBase16');
results('bool', 'isWindows isLinux isAmd64 isSync ioFileExists wsClientHasPendingFutures isWsTestCompleted getCliArgValue checkRequiredCredentials existsFile inArray isBinaryMessage isDictionary isEmpty isEmptyString isJsonEncodedObject isRoundNumber isTickPrecision writeFile');
results('bool?', 'safeBool safeBool2 safeBoolN checkOptionBool');
results('byte[]', 'base16ToBinary base58ToBinary base64ToBinary binaryConcat numberToBE stringToBinary');
results('long', 'milliseconds microseconds seconds roundTimeframe crc32');
results('int', 'binaryLength parseTimeframe precisionFromString');
results('long?', 'incrementingNonce parse8601 parseDate parseToInt safeInteger safeInteger2 safeIntegerN safeIntegerOmitZero safeIntegerProduct safeIntegerProduct2 safeIntegerProductN safeTimestamp safeTimestamp2 safeTimestampN getLimit');
results('double?', 'parseNumber safeFloat safeFloat2 safeFloatN safeNumber safeNumber2 safeNumberN safeNumberOmitZero');
results('System.Numerics.BigInteger', 'convertToBigInt modPow');
results('BaseExchange', 'initExchange setFetchResponse setFetchResponseByUrl setMarketsFromExchange');
results('Exception', 'getRootException');
results('ccxt.Ticker', 'safeTicker');
results('ccxt.Trade', 'safeTrade');
results('ccxt.Order', 'safeOrder');
results(DICT, 'getEnvVars getTestFilesSync ecdsa clone currency deepExtend describe extend groupBy indexBy keysort market mergeBalanceAccount safeBalance safeCurrency safeMarket safePosition');
results(MAP, 'createSafeDictionary mapToSafeMap safeDict safeDict2 safeDictN setMarkets');
results(CONCURRENT, 'convertToSafeDictionary');
results(LIST, 'getWsSentMessages aggregate arrayConcat arraySlice arraysConcat checkProxySettings extractParams filterBy safeList safeList2 safeListN sortBy sortBy2 unique');
results(ITEMS, 'parseMarkets');
results(ROWS, 'getFetchCache');
results('List<string>', 'ioDirRead sort');
results(TASK, 'callMethod callExchangeMethodDynamically fetch fetch2 signIn unWatchPositions');
results(`Task<${DICT}>`, 'getTestFiles');
results(`Task<${MAP}>`, 'loadMarkets fetchCurrencies');
results('Task', 'close sleep testLanguageSpecific');

const FIELDS: Record<string, string> = {
    id: 'string', name: 'string', hostname: 'string', version: 'string', uid: 'string', apiKey: 'string',
    secret: 'string', password: 'string', privateKey: 'string', walletAddress: 'string', rateLimiterAlgorithm: 'string',
    markets: MAP, urls: MAP, has: DICT, features: DICT, timeframes: DICT, tokenBucket: DICT, options: CONCURRENT,
    accounts: LIST, symbols: LIST, codes: LIST, last_request_headers: MAP, userAgents: MAP, httpExceptions: MAP,
    isSandboxModeEnabled: 'bool', certified: 'bool', verbose: 'bool', pro: 'bool', alias: 'bool', enableRateLimit: 'bool',
    rateLimit: 'double', precisionMode: 'long?', paddingMode: 'int', minFundingAddressLength: 'int', returnResponseHeaders: 'bool',
    lastRestRequestTimestamp: 'long', rollingWindowSize: 'double', fetchHistoryCacheSize: 'int',
};
function ident(name: string) { return KEYWORDS.has(name) ? '@' + name : name; }
function value(code: string, type = 'object'): Value { return { code, type }; }
function upper(name: string) { return name.charAt(0).toUpperCase() + name.slice(1); }
function task(type: string) { return type === 'void' ? 'Task' : `Task<${type}>`; }
function inner(type: string) { return type.slice(type.indexOf('<') + 1, -1); }
function list(type: string) { return type.startsWith('List<') || type.startsWith('IList<') || type.startsWith('IReadOnlyList<'); }
function map(type: string) { return type === DICT || type === MAP || type === CONCURRENT; }
function numeric(type: string) { return ['int', 'long', 'int?', 'long?', 'double', 'double?'].includes(type); }
function nullable(type: string) { return ['bool', 'int', 'long', 'double'].includes(type) ? type + '?' : type; }
function join(a: string, b: string): string {
    if (a === b) return a;
    if (a === 'null') return nullable(b);
    if (b === 'null') return nullable(a);
    if (map(a) && map(b)) return MAP;
    if (numeric(a) && numeric(b)) {
        const type = a.startsWith('double') || b.startsWith('double') ? 'double' : a.startsWith('long') || b.startsWith('long') ? 'long' : 'int';
        return a.endsWith('?') || b.endsWith('?') ? nullable(type) : type;
    }
    if (nullable(a) === nullable(b)) return nullable(a);
    if ([a, b].every(t => t === LIST || t === ITEMS || t.startsWith('ArrayCache'))) return ITEMS;
    return 'object';
}
function as(x: Value, type = 'object'): string {
    if (x.type === type || type === 'object' || x.type === 'null' || type === nullable(x.type)) return x.code;
    if (type === MAP && map(x.type) || type === ITEMS && x.type === LIST || type === 'BaseExchange' && x.type === 'Exchange') return x.code;
    if (type === 'bool') return `(${x.code} is true)`;
    if (numeric(type) && numeric(x.type) && join(type, x.type) === type) return x.code;
    if (x.type === 'object' && numeric(type)) {
        const method = type.startsWith('double') ? 'ToDouble' : type.startsWith('long') ? 'ToInt64' : 'ToInt32';
        return `Convert.${method}(${x.code})`;
    }
    return `((${type})${x.code})`;
}
function base(mode: CSharpTestMode) { return mode === 'base' || mode === 'baseWs' || mode === 'crypto'; }
function paramType(fn: string, p: IRParam, mode: CSharpTestMode): string {
    const name = p.name;
    if (name === 'exchange') return base(mode) || mode === 'ws' || fn === 'testReturnResponseHeaders' ? 'Exchange' : 'BaseExchange';
    if (name === 'skippedProperties' || name === 'market' || name === 'marketValues' || name === 'data' || name === 'argParams' || name === 'tests') return MAP;
    if (name === 'items') return 'IReadOnlyList<object>';
    if (['argSymbols', 'messages', 'expectedResults', 'defaultSymbols', 'codes', 'events', 'ohlcvs', 'emptyAllowedFor'].includes(name)) return ITEMS;
    if (name === 'symbols' && (p.rawTypeName === 'string[]' || fn === 'getTestSymbol') || fn === 'concat' || fn === 'sanitizeDataInput') return ITEMS;
    if (name === 'size') return 'int';
    if (name === 'since' || name === 'limit') return 'long?';
    if (['bestBid', 'bestAsk', 'predefinedAmount'].includes(name) || name === 'price' && fn === 'tcoGetMinimumAmountForLimitPrice') return 'double?';
    if (name === 'limitPriceSafetyMultiplierFromMedian') return 'double';
    if (p.rawTypeName === 'boolean' || p.defaultValue?.kind === 'boolLit') return p.isOptional || p.defaultValue ? 'bool?' : 'bool';
    if (mode === 'main' && p.rawTypeName === 'string' && ['methodName', 'message', 'folder', 'id', 'type', 'exchangeName'].includes(name)) return 'string';
    return 'object';
}
function signature(f: IRMethod, mode: CSharpTestMode): Signature {
    const t = f.returnType.kind === 'promise' ? f.returnType.inner : f.returnType;
    const scalar = t.kind === 'nullable' ? t.inner : t;
    const plain = scalar.kind === 'bool' ? (t.kind === 'nullable' ? 'bool?' : 'bool') : scalar.kind === 'string' ? 'string' : 'object';
    const result = TEST_RESULTS[f.name] ?? (t.kind === 'void' ? 'void' : f.isAsync ? 'object' : plain);
    return { params: f.params.map(p => paramType(f.name, p, mode)), result: f.isAsync ? task(result) : result };
}

// Request bodies can decode to arrays; parsed numbers can be boxed as either integers or doubles.
function parsedLocals(body: IRStmt[], locals = new Map<string, 'json' | 'numeric'>()) {
    for (const s of body) {
        switch (s.kind) {
        case 'assign':
            if (s.target.kind !== 'varRef') break;
            if (s.value.kind === 'jsonParse' || s.value.kind === 'funcCall' && s.value.name === 'jsonParse') locals.set(s.target.name, 'json');
            if (s.value.kind === 'methodCall' && s.value.method === 'parseToNumeric') locals.set(s.target.name, 'numeric');
            break;
        case 'forRange': case 'whileStmt': case 'blockStmt': parsedLocals(s.body, locals); break;
        case 'ifStmt': parsedLocals(s.thenBody, locals); parsedLocals(s.elseBody ?? [], locals); break;
        case 'tryStmt':
            parsedLocals(s.tryBody, locals);
            parsedLocals(s.catchBody ?? [], locals);
            parsedLocals(s.finallyBody ?? [], locals);
            break;
        case 'varDecl': case 'arrayDestructure': case 'objectDestructure': case 'compoundAssign':
        case 'exprStmt': case 'returnStmt': case 'throwStmt': case 'breakStmt': case 'continueStmt':
        case 'commentStmt': case 'forOf': case 'forIn': case 'forLoop': case 'switchStmt': break;
        default: assertNever(s);
        }
    }
    return locals;
}

export class CSharpTestPrinter {
    private functions = new Map<string, Signature>();
    private methods = new Map<string, Signature>();
    private fields = new Map<string, string>();
    private vars = new Map<string, string>();
    private caught?: string;
    private parsed = parsedLocals([]);
    private mode: CSharpTestMode = 'main';
    private lines: string[] = [];
    private depth = 0;
    private tempId = 0;
    private fn = '';
    private result = '';
    private shared = false;

    constructor(modules: { mod: IRModule; mode: CSharpTestMode }[], private readonly header: string[]) {
        for (const { mod, mode } of modules) {
            for (const f of mod.functions) this.functions.set(f.name, signature(f, mode));
            for (const cls of mod.classes) for (const f of cls.methods) this.methods.set(f.name, signature(f, mode));
        }
    }

    print(mod: IRModule, mode: CSharpTestMode): string {
        this.mode = mode;
        this.depth = 0;
        this.fields.clear();
        const main = mode === 'main';
        const cls = mod.classes.find(c => c.name === 'testMainClass');
        if (main && !cls) throw new Error(`Missing testMainClass in ${mod.fileName}`);
        this.shared = mod.fileName.endsWith('/test.sharedMethods.ts');
        this.lines = [];
        if (mode !== 'baseWs') this.line('using ccxt;');
        if (mode === 'base' || mode === 'baseWs' || mode === 'ws') this.line('using ccxt.pro;');
        this.lines.push('namespace Tests;', '', ...this.header);
        this.open('public partial class ' + (base(mode) ? 'BaseTest' : main ? 'testMainClass' : 'testMainClass : BaseTest'));
        if (this.shared) this.open('public partial class SharedMethods');
        for (const field of cls?.properties ?? []) {
            const init = field.initializer && this.expr(field.initializer);
            const type = field.name === 'skippedMethods' ? MAP : field.name === 'skippedSettingsForExchange' ? 'object' : init?.type ?? 'object';
            this.fields.set(field.name, type);
            this.line(`public ${type} ${ident(field.name)}${init ? ' = ' + init.code : ''};`);
        }
        let gap = !!cls?.properties.length;
        for (const f of cls?.methods ?? mod.functions) {
            // Fixture equality is emitted at each call through JsonNode.DeepEquals.
            if (base(mode) && f.name === 'equals') continue;
            if (gap) this.lines.push('');
            this.method(f);
            gap = true;
        }
        if (this.shared) this.close();
        this.close();
        return this.lines.join('\n') + '\n';
    }

    private line(text: string) { this.lines.push('    '.repeat(this.depth) + text); }
    private open(head: string) { if (head) this.line(head); this.line('{'); this.depth++; }
    private close() { this.depth--; this.line('}'); }
    private comments(comments?: IRComments) {
        for (const comment of comments?.leading ?? []) {
            for (const line of comment.text.split('\n')) this.line(line.trimEnd());
        }
    }
    private method(f: IRMethod) {
        this.vars.clear();
        this.parsed = parsedLocals(f.body);
        this.tempId = 0;
        this.fn = f.name;
        const sig = signature(f, this.mode);
        this.result = f.isAsync ? (sig.result === 'Task' ? 'void' : inner(sig.result)) : sig.result;
        const modifier = this.mode === 'main' ? 'virtual ' : (base(this.mode) || this.shared) ? '' : 'static ';
        const params = f.params.map((p, i) => {
            const type = sig.params[i];
            this.vars.set(p.name, type);
            return `${type} ${ident(p.name)}${p.defaultValue || p.isOptional ? ' = null' : ''}`;
        });
        this.open(`public ${modifier}${f.isAsync ? 'async ' : ''}${sig.result} ${ident(f.name)}(${params.join(', ')})`);
        for (const p of f.params) {
            if (p.defaultValue && p.defaultValue.kind !== 'nullLit') this.line(`${ident(p.name)} ??= ${this.expr(p.defaultValue).code};`);
        }
        for (const stmt of f.body) this.statement(stmt);
        this.close();
    }
    private block(head: string, body: IRStmt[], local?: string, type = 'int') {
        this.open(head);
        const outer = this.vars;
        this.vars = new Map(outer);
        if (local) this.vars.set(local, type);
        for (const s of body) this.statement(s);
        this.vars = outer;
        this.close();
    }
    private binding(s: Declaration, init: Value): string {
        const { name, rawTypeName: raw } = s;
        if (s.isConst) return init.type === 'null' ? 'object' : init.type;
        if (name === 'sum') return 'long';
        if (name === 'priceDiff' && init.type === 'int') return 'double?';
        if (name === 'fetchedOrder') return MAP;
        if (['globalSettings', 'localSettings', 'frame'].includes(name) || this.parsed.has(name)) return 'object';
        if (raw === 'Tickers' && this.mode === 'ws') return 'object';
        if (name === 'reqHeaders') return MAP;
        if (raw === 'Str') return 'string';
        if (raw === 'Bool') return 'bool?';
        if (raw === 'Num') return 'double?';
        if (raw === 'Strings') return ITEMS;
        if (raw === 'Market' || raw === 'Order') return MAP;
        if (raw === 'Dict[] | undefined') return LIST;
        if (raw?.startsWith('Trade[]') || raw?.startsWith('Liquidation[]')) return LIST;
        return init.type === 'null' ? 'object' : init.type;
    }
    private statement(s: IRStmt): void {
        this.comments(s.comments);
        switch (s.kind) {
        case 'varDecl': {
            const init = s.init ? this.expr(s.init, s.name) : value('null', 'null');
            const type = this.binding(s, init);
            this.vars.set(s.name, type);
            this.line(`${type} ${ident(s.name)} = ${as(init, type)};`);
            break;
        }
        case 'arrayDestructure': {
            const init = this.expr(s.init);
            if (init.type.startsWith('(')) {
                const slots = splitCSharpParamList(init.type.slice(1, -1)).map((type, i) => {
                    const t = s.targets[i];
                    if (!t) return '_';
                    this.vars.set(t.name, type);
                    return `${type} ${ident(t.name)}`;
                });
                this.line(`(${slots.join(', ')}) = ${init.code};`);
                break;
            }
            const temp = `pair${++this.tempId}`;
            this.line(`var ${temp} = ${init.code};`);
            s.targets.forEach((t, i) => {
                if (!t) return;
                this.vars.set(t.name, 'object');
                this.line(`object ${ident(t.name)} = ${temp}[${i}];`);
            });
            break;
        }
        case 'assign': {
            const lhs = this.expr(s.target);
            this.line(`${lhs.code} = ${as(this.expr(s.value), lhs.type)};`);
            break;
        }
        case 'compoundAssign': {
            const op = { numAdd: '+', strConcat: '+', sub: '-', mul: '*', div: '/', mod: '%' }[s.op];
            this.line(`${this.expr(s.target).code} ${op}= ${this.expr(s.value).code};`);
            break;
        }
        case 'exprStmt': {
            const e = s.expr;
            const expr = e.kind === 'awaitExpr' && e.expr.kind === 'promiseAll' ? `await ${this.expr(e.expr).code}` : this.expr(e).code;
            this.line(expr + ';');
            break;
        }
        case 'returnStmt': this.line(s.value ? `return ${as(this.expr(s.value), this.result)};` : this.result === 'void' ? 'return;' : 'return null;'); break;
        case 'throwStmt':
            // Rethrow the current exception without resetting the handler's stack trace.
            this.line(s.expr.kind === 'varRef' && s.expr.name === this.caught ? 'throw;' : `throw ${this.expr(s.expr).code};`);
            break;
        case 'ifStmt':
            this.block(`if (${as(this.expr(s.cond), 'bool')})`, s.thenBody);
            if (s.elseBody) this.block('else', s.elseBody);
            break;
        case 'forRange': {
            const v = ident(s.varName);
            const up = s.direction === 'up';
            const cmp = (up ? '<' : '>') + (s.inclusive ? '=' : '');
            const step = s.step.kind === 'intLit' && s.step.value === 1 ? (up ? '++' : '--') : `${up ? '+' : '-'}= ${this.expr(s.step).code}`;
            this.block(`for (int ${v} = ${this.expr(s.start).code}; ${v} ${cmp} ${this.expr(s.end).code}; ${v}${step})`, s.body, s.varName);
            break;
        }
        case 'whileStmt': this.block(`while (${as(this.expr(s.cond), 'bool')})`, s.body); break;
        case 'tryStmt':
            this.block('try', s.tryBody);
            if (s.catchBody) {
                const outer = this.caught;
                this.caught = s.catchVar;
                this.block(`catch (Exception${s.catchVar ? ' ' + ident(s.catchVar) : ''})`, s.catchBody, s.catchVar, 'Exception');
                this.caught = outer;
            }
            if (s.finallyBody) this.block('finally', s.finallyBody);
            break;
        case 'breakStmt': this.line('break;'); break;
        case 'continueStmt': this.line('continue;'); break;
        case 'blockStmt': this.block('', s.body); break;
        case 'commentStmt': break;
        case 'forOf': case 'forIn': case 'forLoop': case 'objectDestructure': case 'switchStmt':
            throw new Error(`Unsupported C# test statement ${s.kind} in ${this.fn}`);
        default: assertNever(s);
        }
    }

    private args(args: IRExpr[], types: string[] = []): string {
        return args.map((arg, i) => as(this.expr(arg), types[i])).join(', ');
    }
    private functionCall(name: string, args: IRExpr[]): Value {
        if (name === 'encode') return this.expr(args[0]);
        if (name === 'isNullValue') return value(`(${this.expr(args[0]).code} == null)`, 'bool');
        if (name === 'equals') {
            const nodes = args.map(a => `System.Text.Json.JsonSerializer.SerializeToNode(${this.expr(a).code})`);
            return value(`System.Text.Json.Nodes.JsonNode.DeepEquals(${nodes.join(', ')})`, 'bool');
        }
        if (name === 'ioFileRead' && this.fn === 'loadEventsFromFile') return value(`ioFileReadList(${this.args(args)})`, LIST);
        if (name === 'initExchange' && args[0].kind === 'strLit' && args[0].value === 'Exchange') return value(`((Exchange)initExchange(${this.args(args)}))`, 'Exchange');
        const sig = this.functions.get(name);
        const method = name === 'assert' && base(this.mode) ? 'Assert' : CRYPTO.has(name) ? 'Exchange.' + upper(name) : ident(name);
        const operands = args.map((arg, i) => {
            const x = this.expr(arg);
            if (x.type === 'ccxt.Ticker' && name === 'preciseEqualStr') return `BaseExchange.FromTicker(${x.code})`;
            return as(x, sig?.params[i]);
        });
        return value(`${method}(${operands.join(', ')})`, sig?.result ?? RESULTS.get(name));
    }
    private dynamic(receiver: Value, key: string, args: IRExpr[], suffix: string): Value {
        const result = suffix === 'List' ? LIST : suffix === 'DictList' ? ROWS : suffix === 'Dict' ? DICT : 'object';
        const tail = args.length ? ', ' + this.args(args) : '';
        return value(`invokeExchangeDynamically${suffix}(${receiver.code}, ${key}${tail})`, task(result));
    }
    private awaited(e: IRExpr): Value {
        if (e.kind === 'methodCall' && e.receiver.kind === 'varRef' && e.receiver.name === 'exchange') {
            const m = e.method;
            if (this.mode === 'rest') {
                const suffix = ROW_ENDPOINTS.has(m) ? 'DictList' : LIST_ENDPOINTS.has(m) ? 'List' : DICT_ENDPOINTS.has(m) ? 'Dict' : '';
                const invocation = this.dynamic(this.expr(e.receiver), JSON.stringify(m), e.args, suffix);
                return value(`await ${invocation.code}`, inner(invocation.type));
            }
            if (this.mode === 'ws' && (m.startsWith('watch') || m === 'fetchOHLCV' || m === 'createOrder')) {
                const args = ['watchOrderBook', 'watchMyTrades', 'watchTicker', 'watchTrades', 'watchOrders', 'watchPosition'].includes(m) ? ['string'] : ['watchOHLCV', 'fetchOHLCV'].includes(m) ? ['string', 'string'] : [];
                const call = `await exchange.${upper(m)}(${this.args(e.args, args)})`;
                if (m === 'watchOrderBook' || m === 'watchOrderBookForSymbols') return value(`(${call}).Copy()`, DICT);
                const result = ['watchPositions', 'watchOrders', 'watchMyTrades', 'watchTrades', 'watchTradesForSymbols', 'watchOHLCV', 'fetchOHLCV', 'watchLiquidationsForSymbols'].includes(m) ? LIST
                    : m === 'watchBalance' || m === 'watchOHLCVForSymbols' ? DICT : 'object';
                return value(`detypeForComparison(${call})`, result);
            }
        }
        const x = this.expr(e);
        if (e.kind === 'promiseAll' && x.type !== 'Task') {
            const type = `List<${inner(x.type).slice(0, -2)}>`;
            return value(`new ${type}(await ${x.code})`, type);
        }
        return value(`await ${x.code}`, x.type.startsWith('Task<') ? inner(x.type) : 'void');
    }
    private call(e: MethodCall): Value {
        const { method: m, args } = e;
        const r = this.expr(e.receiver);
        if (e.receiver.kind === 'thisRef' || r.code === 'testSharedMethods') {
            if (m === 'exchangeProp' && args[1].kind === 'strLit') return this.property(this.expr(args[0]), args[1].value);
            const sig = (e.receiver.kind === 'thisRef' ? this.methods : this.functions).get(m);
            if (m === 'assertDeepEqual' && base(this.mode)) return value(`AssertDeepEqual(${this.args(args)})`, 'void');
            const call = `${r.code}.${ident(m)}(${this.args(args, sig?.params)})`;
            if (m === 'initOfflineExchange' && args[0].kind === 'strLit') return value(`((Exchange)${call})`, 'Exchange');
            return value(call, sig?.result);
        }
        if (r.code === 'console' && m === 'log') return value(`Console.WriteLine(${this.args(args)})`, 'void');
        if (m === 'encode') return this.expr(args[0]);
        if (m === 'toArray') return value(`new ${LIST}(${as(this.expr(args[0]), MAP)}.Values)`, LIST);
        if (m === 'jsonStringifyWithNull') return value(`Exchange.Json(${this.args(args)})`, 'string');
        if (m === 'spawn') return value(`${r.code}.spawn(${this.expr(args[0]).code}, new object[] { ${this.args(args.slice(1))} })`);
        const method = ['createOrder', 'createOrders', 'fetchTicker'].includes(m) ? upper(m) : ident(m);
        const params = ['parsePrecision', 'currency', 'safeMarket', 'stringToBinary'].includes(m) ? ['string'] : [];
        const operands = args.map(a => this.expr(a));
        if (m.startsWith('safe') && ['ccxt.Trade', 'ccxt.Order', 'ccxt.Ticker'].includes(operands[0]?.type)) {
            const input = operands[0];
            operands[0] = value(`BaseExchange.From${input.type.slice(5)}(${input.code})`, DICT);
        }
        let type = baseTupleReturn(m) ?? RESULTS.get(m);
        if (m === 'fetchTicker') type = 'Task<ccxt.Ticker>';
        if (m === 'sum' && operands.length === 2 && operands.every(x => numeric(x.type))) type = operands.some(x => x.type.startsWith('double')) ? 'double' : 'long';
        if (m === 'omit' && map(operands[0].type)) type = DICT;
        if (m === 'omitZero' && operands[0].type === 'string') type = 'string';
        if (m === 'removeRepeatedElementsFromArray') type = `IList<${inner(operands[0].type)}>`;
        if (m === 'safeIntegerProduct2' && args.length === 5 || m === 'safeIntegerProductN' && args.length === 4) type = 'object';
        const call = `${r.code}.${method}(${operands.map((x, i) => as(x, params[i])).join(', ')})`;
        return value(call, type);
    }
    private property(receiver: Value, prop: string): Value {
        if (prop === 'hashmap') {
            if (receiver.type.startsWith('ArrayCache')) return value(`${receiver.code}.hashmap`, DICT);
            const type = receiver.code.endsWith('ByTimestamp') ? 'ArrayCacheByTimestamp' : 'ArrayCache';
            return value(`${as(receiver, type)}.hashmap`, DICT);
        }
        const type = receiver.code === 'this' ? this.fields.get(prop) : FIELDS[prop];
        return value(`${receiver.code}.${ident(prop)}`, type);
    }
    private array(e: Extract<IRExpr, { kind: 'arrayLit' }>, name?: string): Value {
        if (e.elements.some(v => v.spread)) throw new Error(`Unsupported spread in ${this.fn}`);
        const items = e.elements.map(item => this.expr(item.expr));
        let type = LIST;
        if (name === 'promises' || items.length && items.every(i => i.type.startsWith('Task'))) {
            const elem = this.fn === 'runTests' ? 'Task<bool?>' : items.some(i => i.type === 'Task') ? 'Task' : TASK;
            type = `List<${elem}>`;
        } else if (items.length && items.every(i => i.type === 'IOrderBookSide')) {
            type = `List<List<${ITEMS}>>`;
            for (const i of items) i.code += '.GetData()';
        } else if (this.fn === 'testRemoveRepeatedElementsFromArray' && items.length && items.every(i => i.type === items[0].type)) {
            type = `List<${items[0].type}>`;
        } else if (name && items.some(i => i.type === 'null') && items.some(i => numeric(i.type)) && items.every(i => i.type === 'null' || i.type === 'int' || i.type === 'long')) {
            type = 'List<long?>';
        }
        return value(`new ${type} {${items.map(i => i.code).join(', ')}}`, type);
    }
    private element(target: Value, index: Value): Value {
        if (target.type.startsWith('(') && /^\d+$/.test(index.code)) {
            const slot = Number(index.code);
            return value(`${target.code}.Item${slot + 1}`, splitCSharpParamList(target.type.slice(1, -1))[slot]);
        }
        const i = as(index, 'int');
        if (list(target.type)) return value(`${target.code}?.ElementAtOrDefault(${i})`, inner(target.type));
        if (target.type === 'IOrderBookSide') return value(`(${target.code}?.Count > ${i} ? ${target.code}[${i}] : null)`, ITEMS);
        const xs = as(target, 'System.Collections.IList');
        return value(`(${xs}?.Count > ${i} ? ${xs}[${i}] : null)`);
    }
    private lookup(target: Value, key: Value, has: boolean): Value {
        if (target.type === 'ccxt.Ticker') {
            const prop = JSON.parse(key.code);
            return value(`${target.code}.${ident(prop)}`, prop === 'info' ? DICT : 'double?');
        }
        if (target.type.endsWith('OrderBook') && (key.code === '"bids"' || key.code === '"asks"')) {
            return value(`${target.code}.${JSON.parse(key.code)}`, 'IOrderBookSide');
        }
        if (list(target.type) || numeric(key.type) && !map(target.type)) return this.element(target, key);
        const dict = target.code === 'exchange.currencies' ? 'exchange.currenciesDict' : map(target.type) ? target.code : `(${target.code} as ${MAP})`;
        const k = numeric(key.type) ? `${key.code}.ToString()` : key.code;
        const name = key.type === 'object' ? `key${++this.tempId}` : k;
        const guard = key.type === 'object' ? `${k} is string ${name} && ` : k.startsWith('"') ? '' : `${k} != null && `;
        if (has) return value(`(${guard}${dict}?.ContainsKey(${name}) == true)`, 'bool');
        const slot = `item${++this.tempId}`;
        return value(`(${guard}${dict}?.TryGetValue(${name}, out var ${slot}) == true ? ${slot} : null)`);
    }
    private compare(e: Extract<IRExpr, { kind: 'compare' }>): Value {
        const a = this.expr(e.left), b = this.expr(e.right);
        const op = { eq: '==', neq: '!=', lt: '<', gt: '>', lte: '<=', gte: '>=' }[e.op];
        if (e.op !== 'eq' && e.op !== 'neq') {
            if (a.type === 'string' && b.type === 'string') return value(`(string.CompareOrdinal(${a.code}, ${b.code}) ${op} 0)`, 'bool');
            return value(`(${this.number(a).code} ${op} ${this.number(b).code})`, 'bool');
        }
        if (a.type === 'null' || b.type === 'null') {
            const x = a.type === 'null' ? b : a;
            const code = nullable(x.type) !== x.type ? `(object)${x.code}` : x.code;
            return value(`(${code} ${op} null)`, 'bool');
        }
        if (e.left.kind === 'varRef' && e.right.kind === 'varRef' && this.parsed.get(e.left.name) === 'numeric' && this.parsed.get(e.right.name) === 'numeric') {
            return value(`(exchange.parseNumber(${a.code}) ${op} exchange.parseNumber(${b.code}))`, 'bool');
        }
        if (numeric(a.type) && numeric(b.type) || a.type === b.type && a.type !== 'object' || a.type.startsWith('bool') && b.type.startsWith('bool')) {
            return value(`(${a.code} ${op} ${b.code})`, 'bool');
        }
        const neg = e.op === 'neq' ? '!' : '';
        if (a.type === 'object') {
            if (e.right.kind === 'boolLit' || e.right.kind === 'strLit') return value(`${neg}(${a.code} is ${b.code})`, 'bool');
            if (e.right.kind === 'intLit' || e.right.kind === 'floatLit') {
                const n = e.right.value;
                const literal = Number.isInteger(n) ? `${n} or ${n}L or ${n}.0 or ${n}m` : `${n} or ${n}m`;
                return value(`${neg}(${a.code} is ${literal})`, 'bool');
            }
        }
        return value(`${neg}EqualityComparer<object>.Default.Equals(${a.code}, ${b.code})`, 'bool');
    }
    private number(x: Value): Value { return numeric(x.type) ? x : value(as(x, 'double'), 'double'); }
    private arithmetic(e: Extract<IRExpr, { kind: 'arith' | 'numAdd' }>): Value {
        const op = e.kind === 'numAdd' ? 'add' : e.op;
        const a = this.number(this.expr(e.left));
        if (op === 'neg' || op === 'pos' || op === 'bitNot') return value(`(${op === 'neg' ? '-' : op === 'pos' ? '+' : '~'}${a.code})`, a.type);
        const b = this.number(this.expr(e.right!));
        if (op === 'pow') return value(`Math.Pow(${as(a, 'double')}, ${as(b, 'double')})`, 'double');
        const symbol = { add: '+', sub: '-', mul: '*', div: '/', mod: '%', bitAnd: '&', bitOr: '|', bitXor: '^', shl: '<<', shr: '>>', ushr: '>>>' }[op];
        let type = join(a.type, b.type);
        let lhs = a.code;
        if (op === 'div' && !type.startsWith('double')) {
            type = type.endsWith('?') ? 'double?' : 'double';
            lhs = as(a, type);
            if (lhs === a.code) lhs = `(double)${lhs}`;
        }
        return value(`(${lhs} ${symbol} ${b.code})`, type);
    }
    private expr(e: IRExpr, name?: string): Value {
        switch (e.kind) {
        case 'strLit': return value(JSON.stringify(e.value), 'string');
        case 'intLit': case 'floatLit': {
            const type = Number.isInteger(e.value) ? (Math.abs(e.value) > 2147483647 ? 'long' : 'int') : 'double';
            return value(String(e.value), type);
        }
        case 'boolLit': return value(String(e.value), 'bool');
        case 'nullLit': return value('null', 'null');
        case 'thisRef': return value('this', 'testMainClass');
        case 'varRef': return value(e.cryptoAlgo ? `Exchange.${e.cryptoAlgo}` : ident(e.name), this.vars.get(e.name) ?? (e.isClassOrConst ? 'int' : 'object'));
        case 'arrayLit': return this.array(e, name);
        case 'dictLit': {
            if (!e.entries.length) return value(`new ${DICT}()`, DICT);
            const indent = '    '.repeat(this.depth);
            this.depth++;
            const entries = e.entries.map(entry => {
                if (entry.spread) throw new Error(`Unsupported dictionary spread in ${this.fn}`);
                return `${indent}    [${as(this.expr(entry.key), 'string')}] = ${this.expr(entry.value).code},`;
            });
            this.depth--;
            return value(`new ${DICT} {\n${entries.join('\n')}\n${indent}}`, DICT);
        }
        case 'propGet': return this.property(this.expr(e.target), e.prop);
        case 'propSet': {
            const lhs = this.property(this.expr(e.target), e.prop);
            return value(`${lhs.code} = ${as(this.expr(e.value), lhs.type)}`, lhs.type);
        }
        case 'dictGet': case 'dictHasKey': return this.lookup(this.expr(e.target), this.expr(e.key), e.kind === 'dictHasKey');
        case 'dictSet': {
            const d = this.expr(e.target);
            return value(`${as(d, MAP)}[${as(this.expr(e.key), 'string')}] = ${this.expr(e.value).code}`);
        }
        case 'arrGet': return this.element(this.expr(e.target), this.expr(e.index));
        case 'arrSet': return value(`${this.expr(e.target).code}[${as(this.expr(e.index), 'int')}] = ${this.expr(e.value).code}`);
        case 'strGet': return value(`${as(this.expr(e.target), 'string')}[${as(this.expr(e.index), 'int')}].ToString()`, 'string');
        case 'arrLen': case 'dictLen': case 'strLen': case 'bytesLen': {
            const x = this.expr(e.target);
            if (x.type === 'string' || x.type === 'byte[]' || e.kind === 'strLen') return value(`(${e.kind === 'strLen' ? as(x, 'string') : x.code}?.Length ?? 0)`, 'int');
            const target = x.type === 'object' ? `(${x.code} as System.Collections.ICollection)` : x.code;
            return value(`(${target}?.Count ?? 0)`, 'int');
        }
        case 'dictKeys': case 'dictValues': {
            const target = this.expr(e.target);
            const member = e.kind === 'dictKeys' ? 'Keys' : 'Values';
            return value(`new ${LIST}(${as(target, MAP)}.${member})`, LIST);
        }
        case 'dictDelete': return value(`${as(this.expr(e.target), MAP)}.Remove(${as(this.expr(e.key), 'string')})`, 'bool');
        case 'arrPush': {
            const xs = this.expr(e.target);
            return value(`${list(xs.type) ? xs.code : as(xs, ITEMS)}.Add(${this.expr(e.item).code})`, 'void');
        }
        case 'arrJoin': return value(`string.Join(${as(this.expr(e.sep), 'string')}, ${this.expr(e.target).code})`, 'string');
        case 'arrIndexOf': case 'arrIncludes': return value(`${as(this.expr(e.target), ITEMS)}.${e.kind === 'arrIndexOf' ? 'IndexOf' : 'Contains'}(${this.expr(e.item).code})`, e.kind === 'arrIndexOf' ? 'int' : 'bool');
        case 'strConcat': {
            const a = this.expr(e.left), b = this.expr(e.right);
            return value(a.type === 'string' || b.type === 'string' ? `(${a.code} + ${b.code})` : `string.Concat(${a.code}, ${b.code})`, 'string');
        }
        case 'strSplit': return value(`${as(this.expr(e.target), 'string')}.Split(${as(this.expr(e.sep), 'string')}, StringSplitOptions.None).ToList()`, 'List<string>');
        case 'strTrim': case 'strToLower': case 'strToUpper': {
            const method = { strTrim: 'Trim', strToLower: 'ToLowerInvariant', strToUpper: 'ToUpperInvariant' }[e.kind];
            return value(`${as(this.expr(e.target), 'string')}.${method}()`, 'string');
        }
        case 'strReplace': case 'strReplaceAll': return value(`${as(this.expr(e.target), 'string')}.Replace(${as(this.expr(e.search), 'string')}, ${as(this.expr(e.replacement), 'string')})`, 'string');
        case 'strIndexOf': case 'strIncludes': {
            const method = e.kind === 'strIncludes' ? 'Contains' : 'IndexOf';
            return value(`${as(this.expr(e.target), 'string')}.${method}(${as(this.expr(e.search), 'string')}, StringComparison.Ordinal)`, e.kind === 'strIncludes' ? 'bool' : 'int');
        }
        case 'strStartsWith': case 'strEndsWith': {
            const prefix = e.kind === 'strStartsWith';
            return value(`${as(this.expr(e.target), 'string')}.${prefix ? 'StartsWith' : 'EndsWith'}(${as(this.expr(prefix ? e.prefix : e.suffix), 'string')}, StringComparison.Ordinal)`, 'bool');
        }
        case 'toString': return value(`${this.expr(e.target).code}.ToString()`, 'string');
        case 'numAdd': case 'arith': return this.arithmetic(e);
        case 'compare': return this.compare(e);
        case 'logical': {
            const left = as(this.expr(e.left), 'bool');
            return value(e.op === 'not' ? `!(${left})` : `(${left} ${e.op === 'and' ? '&&' : '||'} ${as(this.expr(e.right!), 'bool')})`, 'bool');
        }
        case 'truthy': return value(as(this.expr(e.expr), 'bool'), 'bool');
        case 'nullishCoalesce': case 'ternary': {
            const a = this.expr(e.kind === 'ternary' ? e.thenExpr : e.left);
            const b = this.expr(e.kind === 'ternary' ? e.elseExpr : e.right);
            const type = join(a.type, b.type);
            const cond = e.kind === 'ternary' ? `${as(this.expr(e.cond), 'bool')} ? ${a.code} : ` : `${a.code} ?? `;
            return value(`(${cond}${b.code})`, type);
        }
        case 'typeCheck': {
            const pattern = { isArray: 'System.Collections.IList', isString: 'string', isNumber: 'int or long or float or double or decimal', isBool: 'bool', isDict: MAP, isNull: 'null', instanceOf: e.className }[e.check];
            return value(`${e.negated ? '!' : ''}(${this.expr(e.target).code} is ${pattern})`, 'bool');
        }
        case 'numberIsInteger': return value(`(${this.expr(e.arg).code} is int or long)`, 'bool');
        case 'dateNow': return value('DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()', 'long');
        case 'mathUnary': {
            const method = { floor: 'Floor', ceil: 'Ceiling', round: 'Round', abs: 'Abs', log: 'Log', sqrt: 'Sqrt', trunc: 'Truncate' }[e.op];
            const arg = this.number(this.expr(e.arg));
            return value(`Math.${method}(${arg.code}${arg.type.endsWith('?') ? '.GetValueOrDefault()' : ''})`, e.op === 'abs' ? arg.type.split('?')[0] : 'double');
        }
        case 'mathBinary': {
            const args = [e.left, e.right].map(i => {
                const x = this.number(this.expr(i));
                return x.code + (x.type.endsWith('?') ? '.GetValueOrDefault()' : '');
            });
            return value(`Math.${upper(e.op)}(${args.join(', ')})`, 'double');
        }
        case 'parseFloat': return value(e.arg.kind === 'intLit' ? `${e.arg.value}.0` : `Convert.ToDouble(${this.expr(e.arg).code}, System.Globalization.CultureInfo.InvariantCulture)`, 'double');
        case 'jsonParse': return value(`jsonParse(${this.expr(e.arg).code})`);
        case 'jsonStringify': return value(`jsonStringify(${this.expr(e.arg).code})`, 'string');
        case 'promiseAll': {
            const x = this.expr(e.arg);
            const type = inner(x.type);
            return value(`Task.WhenAll(${x.code})`, type === 'Task' ? 'Task' : task(`${inner(type)}[]`));
        }
        case 'methodCall': return this.call(e);
        case 'funcCall': return this.functionCall(e.name, e.args);
        case 'staticCall': return value(`${e.className}.${e.method}(${this.args(e.args)})`, e.type.kind === 'bool' ? 'bool' : 'string');
        case 'newExpr': {
            const cls = e.className === 'Error' ? 'Exception' : e.className;
            return value(`new ${cls}(${this.args(e.args)})`, cls);
        }
        case 'dynamicCall': {
            const callee = e.callee;
            if (callee.kind !== 'dictGet') throw new Error(`Unsupported computed test method in ${this.fn}`);
            const key = this.expr(callee.key);
            const suffix = this.mode === 'ws' ? 'List' : key.code === 'singularFetchName' ? 'Dict' : '';
            return this.dynamic(this.expr(callee.target), as(key, 'string'), e.args, suffix);
        }
        case 'awaitExpr': return this.awaited(e.expr);
        case 'cast': {
            const x = this.expr(e.expr);
            return e.targetType.kind === 'string' ? value(as(x, 'string'), 'string') : x;
        }
        case 'paren': return this.expr(e.expr, name);
        case 'strSlice': case 'arrSlice': case 'bytesSlice': case 'strPadStart': case 'strPadEnd': case 'arrPop': case 'arrShift': case 'arrReverse': case 'arrConcat': case 'parseInt': case 'update': case 'superCall': case 'lambda':
            throw new Error(`Unsupported C# test expression ${e.kind} in ${this.fn}`);
        default: return assertNever(e);
        }
    }
}
