import { assertNever, type IRClass, type IRExpr, type IRMethod, type IRModule, type IRParam, type IRStmt, type IRType } from '../../types.js';

export type GoTestMode = 'base' | 'cache' | 'exchange' | 'main';
type Method = Extract<IRExpr, { kind: 'methodCall' }>;
type Decl = Extract<IRStmt, { kind: 'varDecl' }>;
interface Expr { code: string; type: string; compact?: string; binary?: boolean; op?: string; fields?: Map<string, string> }
interface Signature { name: string; params: string[]; result: string; fn: IRMethod }
const MAP = 'map[string]any';
const CHECKED_TESTS = '*ccxt.SyncMap[bool]';
const LIST = '[]any';
const GENERIC_LIST = '[]T';
const ROWS = '[]map[string]any';
const STRINGS = '[]string';
const CORE = 'ccxt.ICoreExchange';
const BASE = '*ccxt.Exchange';
const RESULT = 'ccxt.AsyncResult[any]';
const TASK = `<-chan ${RESULT}`;
const MODULE = 'github.com/ccxt/ccxt/go/v4';
const INT = 'int64';
const FLOAT = 'float64';
const STR = '*string';
const NUM = '*float64';
const TIME = '*int64';
const ERROR = '*ccxt.Error';
const KEYWORDS = new Set(['type', 'range', 'select', 'map', 'func', 'var', 'default', 'go', 'chan', 'defer', 'package', 'import', 'fallthrough', 'struct', 'interface']);
const CRYPTO = new Set(['hash', 'hmac', 'ecdsa', 'encode', 'jwt', 'crc32', 'rsa']);
const PRECISE_BOOL = new Set(['stringEq', 'stringEquals', 'stringGt', 'stringGe', 'stringLt', 'stringLe']);
const UNIFIED = new Set([
    'createOrder', 'createOrders', 'fetchBidsAsks', 'fetchClosedOrders', 'fetchL2OrderBook', 'fetchMyTrades', 'fetchOHLCV',
    'fetchOpenOrders', 'fetchOrderBook', 'fetchOrders', 'fetchPositions', 'fetchStatus', 'fetchTicker', 'fetchTickers', 'fetchTrades',
    'fetchTradingFee', 'watchBidsAsks', 'watchMyTrades', 'watchOHLCV', 'watchOrderBookForSymbols', 'watchOrders', 'watchPosition',
    'watchPositions', 'watchTicker', 'watchTickers', 'watchTrades', 'watchTradesForSymbols',
]);
// The core ABI returns typed payloads. Test methods consume the JSON-shaped view.
const PAYLOADS: Record<string, string> = {
    fetchAccounts: 'AccountsToList', fetchBalance: 'Balances', fetchBorrowInterest: 'BorrowInterestsToList',
    fetchClosedOrders: 'OrdersToList', fetchDeposits: 'TransactionsToList', fetchTransactions: 'TransactionsToList',
    fetchFundingRateHistory: 'FundingRateHistoriesToList', fetchL2OrderBook: 'OrderBook', fetchLedger: 'LedgerEntriesToList',
    fetchLedgerEntry: 'LedgerEntry', fetchLeverageTiers: 'LeverageTiers', fetchLiquidations: 'LiquidationsToList',
    fetchMarginMode: 'MarginMode', fetchMarginModes: 'MarginModeMap', fetchMarketLeverageTiers: 'LeverageTiersToList',
    fetchMarkets: 'MarketInterfacesToList', fetchMyLiquidations: 'LiquidationsToList', fetchMyTrades: 'TradesToList',
    fetchOHLCV: 'OHLCVsToList', fetchOpenInterestHistory: 'OpenInterestsToList', fetchOpenOrders: 'OrdersToList',
    fetchOrderBook: 'OrderBook', fetchOrderBooks: 'OrderBookMap', fetchOrders: 'OrdersToList', fetchPositions: 'PositionsToList',
    fetchStatus: 'Status', fetchTicker: 'Ticker', fetchTickers: 'TickerMap', fetchBidsAsks: 'TickerMap', fetchTrades: 'TradesToList',
    fetchTradingFee: 'TradingFeeInterface', fetchTradingFees: 'TradingFeeInterfaceMap', fetchTransfers: 'TransferEntriesToList',
    fetchWithdrawals: 'TransactionsToList', createOrder: 'Order', createOrders: 'OrdersToList', watchBalance: 'Balances',
    watchBidsAsks: 'TickerMap', watchLiquidationsForSymbols: 'LiquidationsToList', watchMyTrades: 'TradesToList',
    watchOHLCV: 'OHLCVsToList', watchOHLCVForSymbols: 'OHLCVForSymbolsMap', watchOrderBook: 'book', watchOrderBookForSymbols: 'book',
    watchOrders: 'OrdersToList', watchPosition: 'Position', watchPositions: 'PositionsToList', watchTicker: 'Ticker',
    watchTickers: 'TickerMap', watchTrades: 'TradesToList', watchTradesForSymbols: 'TradesToList',
    fetch2: 'any', signIn: 'any', unWatchPositions: 'bool', loadMarkets: MAP, fetchCurrencies: MAP,
};
const ARGUMENTS: Record<string, string[]> = {
    convertExpireDate: [STR], currency: [STR], market: [STR], networkCodeToId: [STR], parsePrecision: [STR], featureValue: ['string'],
    roundTimeframe: ['string', TIME], ymd: [TIME], ymdhms: [TIME], yymmdd: [TIME], yyyymmdd: [TIME],
    getLimit: ['any', TIME], stringToBinary: ['string'], decimalToPrecision: ['any', INT], isRoundNumber: [FLOAT],
    fetchClosedOrders: [STR, TIME, TIME, MAP], fetchOpenOrders: [STR, TIME, TIME, MAP], fetchOrders: [STR, TIME, TIME, MAP],
    fetchMyTrades: [STR, TIME, TIME, MAP], fetchTrades: ['string', TIME, TIME, MAP], fetchOHLCV: ['string', STR, TIME, TIME, MAP],
    fetchLedgerEntry: ['string'], fetchTicker: ['string'], loadMarkets: ['bool', MAP], createOrders: [ROWS],
    createOrder: ['string', 'string', 'string', FLOAT], watchLiquidationsForSymbols: [STRINGS], watchOHLCVForSymbols: ['[][]any'],
};
// Hand-written harness functions consume scalar ids and keys even when their inputs come from nullable readers.
const HARNESS_ARGUMENTS: Record<string, string[]> = {
    initExchange: ['string', MAP, 'bool'], getExchangeProp: [CORE, 'string'], setExchangeProp: [CORE, 'string', 'any'],
    callMethod: [MAP, 'string'], callMethodSync: [MAP, 'string'], callExchangeMethodDynamically: [CORE, 'string'],
};
const RETURNS: Record<string, string> = {
    callExchangeMethodDynamically: TASK, callMethod: TASK,
    arrayConcat: LIST, arraysConcat: LIST, arraySlice: LIST, extractParams: LIST, filterBy: LIST, parseMarkets: LIST,
    removeRepeatedElementsFromArray: LIST, sort: LIST, sortBy: LIST, sortBy2: LIST, toArray: LIST, unique: LIST,
    getFetchCache: ROWS, checkProxySettings: LIST, getWsSentMessages: LIST, ioDirRead: STRINGS,
    base16ToBinary: '[]byte', base64ToBinary: '[]byte', stringToBinary: '[]byte', binaryConcat: '[]byte',
    binaryLength: 'int', precisionFromString: 'int', milliseconds: INT, microseconds: INT, seconds: INT, incrementingNonce: INT,
    parseTimeframe: INT, parseToInt: INT, parse8601: TIME, getLimit: TIME, parseNumber: NUM,
    numberToString: STR, iso8601: STR, networkCodeToId: STR, networkIdToCode: STR, convertExpireDate: STR, omitZero: STR,
    convertToBigInt: STR, parsePrecision: STR, checkAddress: STR, checkOptionBool: '*bool',
    binaryToBase16: 'string', binaryToBase58: 'string', binaryToString: 'string', capitalize: 'string', decimalToPrecision: 'string',
    encode: 'string', decode: 'string', ethGetAddressFromPrivateKey: 'string', exceptionMessage: 'string', getCcxtVersion: 'string',
    getTempDir: 'string', implodeParams: 'string', intToBase16: 'string', json: 'string', rawencode: 'string', readFile: 'string',
    stringToBase16: 'string', stringToBase64: 'string', strip: 'string', urlencode: 'string', urlencodeBase64: 'string',
    urlencodeNested: 'string', urlencodeWithArrayRepeat: 'string', uuid: 'string', uuid16: 'string', uuid22: 'string',
    ymd: 'string', ymdhms: 'string', yymmdd: 'string', yyyymmdd: 'string', getRootDir: 'string', getLang: 'string', getExt: 'string',
    checkRequiredCredentials: 'bool', existsFile: 'bool', inArray: 'bool', isBinaryMessage: 'bool', isEmpty: 'bool', isEmptyString: 'bool',
    isJsonEncodedObject: 'bool', isRoundNumber: 'bool', isTickPrecision: 'bool', writeFile: 'bool', isSync: 'bool', isWindows: 'bool',
    isLinux: 'bool', isAmd64: 'bool', isNullValue: 'bool', ioFileExists: 'bool', getCliArgValue: 'bool', wsClientHasPendingFutures: 'bool',
    isWsTestCompleted: 'bool', initExchange: CORE, setFetchResponse: CORE, setFetchResponseByUrl: CORE, setupWsMockTransport: CORE,
    getEnvVars: MAP, getTestFilesSync: MAP, getTestFiles: MAP, extend: MAP, deepExtend: MAP, describe: MAP, groupBy: MAP, indexBy: MAP,
    keysort: MAP, mapToSafeMap: MAP, mergeBalanceAccount: MAP, safeCurrency: MAP, safeMarket: MAP, safeTicker: MAP, safePosition: MAP,
    convertToSafeDictionary: MAP, currency: MAP, market: MAP, setMarkets: MAP,
};
const FIELDS: Record<string, string> = {
    alias: 'bool', hostname: 'string', id: 'string', precisionMode: 'int', symbols: STRINGS, timeframes: MAP, markets: MAP,
    currencies: MAP, has: MAP, api: MAP, options: MAP, networkAliases: MAP, features: MAP, last_request_url: 'string',
    last_request_headers: MAP, last_response_headers: MAP, last_request_body: STR, returnResponseHeaders: 'bool',
};
const SETTERS: Record<string, string> = {
    wsProxy: STR, wssProxy: STR, timeout: INT, apiKey: 'string', secret: 'string', privateKey: 'string', token: 'string',
    walletAddress: 'string', returnResponseHeaders: 'bool', options: MAP,
};
const HELPER_RESULTS: Record<string, string> = {
    getTestSymbol: STR, getValidSymbol: STR, getActiveMarkets: LIST, getTickerVolume: FLOAT, getMarketsFromExchange: MAP,
    loadStaticData: MAP, initOfflineExchange: CORE, getNumberOfTestsFromExchange: 'int', countSignificantKeys: 'int',
    helperDefaultInputDict: MAP, urlencodedToDict: MAP, removeHostnamefromUrl: STR, stringValue: 'string',
};

function cap(s: string): string { return s.charAt(0).toUpperCase() + s.slice(1); }
function id(name: string): string { return KEYWORDS.has(name) ? `${name}Var` : name; }
function expr(code: string, type = 'any'): Expr { return { code, type }; }
function bare(e: IRExpr): IRExpr { while (e.kind === 'cast' || e.kind === 'paren') e = e.expr; return e; }
function text(e: Expr, compact = false): string { return compact ? e.compact ?? e.code : e.code; }
function operand(e: Expr, compact = false): string { return e.binary ? `(${text(e, compact)})` : e.code; }
function binary(a: Expr, op: string, b: Expr, type = 'bool'): Expr {
    const chain = a.op === op && (type === 'string' || op === '&&' || op === '||');
    const code = `${chain ? a.code : operand(a)} ${op} ${operand(b)}`;
    const gap = type === 'bool' || op === '/' && b.code.startsWith('*') ? ' ' : '';
    const compact = `${chain ? text(a, true) : operand(a, true)}${gap}${op}${gap}${operand(b, true)}`;
    return { code, type, compact, binary: true, op };
}
function not(x: Expr): Expr { return expr(`!${operand(x)}`, 'bool'); }
function scalar(type: string): boolean { return ['string', 'int', INT, FLOAT, 'bool', 'byte'].includes(type); }
function numeric(type: string): boolean { return [INT, FLOAT, 'int', 'byte'].includes(type); }
function pointer(type: string): boolean { return type.startsWith('*') && scalar(type.slice(1)); }
function nilComparable(type: string): boolean {
    return type.startsWith('*') || type.startsWith('[]') || type.startsWith('map[') || cache(type) || type === CORE || type === TASK || type === 'error';
}
function cache(type: string): boolean { return type.startsWith('ArrayCache'); }
function returnType(name: string): string {
    if (name.startsWith('safeString')) return STR;
    if (name.startsWith('safeInteger') || name.startsWith('safeTimestamp')) return TIME;
    if (name.startsWith('safeNumber') || name.startsWith('safeFloat')) return NUM;
    if (name.startsWith('safeBool')) return '*bool';
    return RETURNS[name] ?? 'any';
}
function resultType(fn: IRMethod): string {
    if (fn.isAsync) return TASK;
    if (HELPER_RESULTS[fn.name]) return HELPER_RESULTS[fn.name];
    switch (fn.returnType.kind) {
    case 'void': return '';
    case 'bool': return 'bool';
    case 'string': return 'string';
    default: return 'any';
    }
}
// These Go helpers take dictionary keys; other assertions also accept numeric array indices.
const STRING_KEY_ASSERTIONS = new Set([
    'assertEqual', 'assertGreaterOrEqual', 'assertInteger', 'assertLess', 'assertLessOrEqual', 'assertNonEqual', 'checkPrecisionAccuracy',
]);
function parameter(fn: IRMethod, p: IRParam, mode: GoTestMode): string {
    const { name, rawTypeName: raw } = p;
    if (name === 'exchange') return mode === 'base' ? BASE : CORE;
    if (name === 'key' && STRING_KEY_ASSERTIONS.has(fn.name)) return 'string';
    if (name === 'items' && fn.name === 'assertTimestampOrder') return GENERIC_LIST;
    if (name === 'e' && fn.name === 'isTemporaryFailure') return ERROR;
    if (['target', 'tests', 'currencyValues', 'featureObj', 'argParams', 'extended', 'skippedProperties'].includes(name)) return MAP;
    if (['events', 'ohlcvs', 'ohlcv', 'trades', 'marketValues', 'messages', 'expectedResults', 'items'].includes(name)) return LIST;
    // Reflected watch*ForSymbols tests expect []any, not []string hidden inside an interface.
    if (name === 'symbols' && (raw === 'string[]' || fn.name === 'runPublicTests')) return LIST;
    if (raw === 'Strings' || name === 'defaultSymbols' || (fn.name === 'getTestSymbol' && name === 'symbols')) return STRINGS;
    if (name === 'since' || name === 'limit') return TIME;
    if (name === 'size') return 'int';
    if (p.type.kind === 'bool') return 'bool';
    if (['methodArgv', 'exchangeId', 'symbolArgv', 'storedUrl', 'requestUrl', 'providedSymbol', 'currencyCode', 'storedOutputStr', 'targetExchange', 'assertingKey', 'testName', 'hint'].includes(name)) return STR;
    if (raw === 'Str' && ['key', 'newOutput', 'type', 'url'].includes(name)) return STR;
    if (name === 'url' && raw === 'string' || p.defaultValue?.kind === 'nullLit' && ['test', 'exchangeName'].includes(name)) return STR;
    if (mode === 'main' && p.type.kind === 'string' && !p.isOptional) return 'string';
    if (name === 'methodName' || raw === 'string' && ['message', 'symbol', 'code', 'key'].includes(name)) return 'string';
    if (name === 'method' && ['fetchBestBidAsk', 'helperTestFetchTradesSideSequence', 'testTicker'].includes(fn.name)) return 'string';
    return 'any';
}
function signature(fn: IRMethod, mode: GoTestMode = 'exchange'): Signature {
    const name = cap(fn.name) + (fn.isAsync ? 'Async' : '');
    return { fn, name, params: fn.params.map(p => parameter(fn, p, mode)), result: resultType(fn) };
}
function nullableType(t: IRType): string {
    if (t.kind === 'nullable') return nullableType(t.inner);
    switch (t.kind) {
    case 'string': return STR;
    case 'float': return NUM;
    case 'bool': return '*bool';
    case 'array': return t.elem.kind === 'string' ? STRINGS : LIST;
    default: return 'any';
    }
}
function align(entries: [string, string][], indent: string): string[] {
    const lines: string[] = [];
    for (let i = 0; i < entries.length;) {
        let width = 0;
        let end = i;
        while (end < entries.length && !entries[end][1].includes('\n')) {
            width = Math.max(width, [...entries[end][0]].length);
            end++;
        }
        if (end === i) { width = [...entries[i][0]].length; end++; }
        for (; i < end; i++) {
            const [key, value] = entries[i];
            lines.push(`${indent}${key}:${' '.repeat(width + 1 - [...key].length)}${value},`);
        }
    }
    return lines;
}
function returns(body: IRStmt[]): boolean {
    return body.some(s => s.kind === 'returnStmt' || (s.kind === 'ifStmt' && (returns(s.thenBody) || returns(s.elseBody ?? []))) || ('body' in s && returns(s.body)));
}
function exits(body: IRStmt[]): boolean {
    const s = body[body.length - 1];
    return s?.kind === 'returnStmt' || s?.kind === 'throwStmt' || (s?.kind === 'ifStmt' && exits(s.thenBody) && exits(s.elseBody ?? []));
}

// Branch assignments can widen a numeric initializer or replace a dictionary with an array-shaped JSON body.
function writes(body: IRStmt[], name: string, values: IRExpr[] = []): IRExpr[] {
    for (const s of body) {
        if (s.kind === 'varDecl' && s.name === name) break;
        if (s.kind === 'assign' && s.target.kind === 'varRef' && s.target.name === name) values.push(bare(s.value));
        if (s.kind === 'ifStmt') {
            writes(s.thenBody, name, values);
            writes(s.elseBody ?? [], name, values);
        } else if (s.kind === 'tryStmt') {
            writes(s.tryBody, name, values);
            if (s.catchVar !== name) writes(s.catchBody ?? [], name, values);
        } else if ('body' in s && !(s.kind === 'forRange' && s.varName === name)) writes(s.body, name, values);
    }
    return values;
}

// A JSON lookup is typed any, but a direct string operation in an assertion
// requires a string, unlike a diagnostic concatenation. Inspect this block only:
// inner branches may guard the read or introduce their own binding.
function stringReceivers(body: IRStmt[]): Set<string> {
    const names = new Set<string>();
    for (const s of body) {
        if (s.kind !== 'exprStmt' || s.expr.kind !== 'funcCall' || s.expr.name !== 'assert') continue;
        let check = bare(s.expr.args[0]);
        if (check.kind === 'compare') check = bare(check.left);
        if (check.kind !== 'strStartsWith' && check.kind !== 'strToLower' && check.kind !== 'strToUpper') continue;
        const receiver = bare(check.target);
        if (receiver.kind === 'varRef') names.add(receiver.name);
    }
    return names;
}

export class GoTestPrinter {
    private functions = new Map<string, Signature>();
    private methods = new Map<string, Signature>();
    private fields = new Map<string, string>();
    private vars = new Map<string, Expr>();
    private mode: GoTestMode = 'base';
    private lines: string[] = [];
    private imports = new Set<string>();
    private depth = 0;
    private literalDepth = 0;
    private seq = 0;
    private current!: Signature;
    private returnFlag = '';

    constructor(modules: IRModule[], private readonly header: string) {
        for (const mod of modules) {
            const mode = mod.fileName.includes('/test/base/') ? 'base' : 'exchange';
            for (const fn of mod.functions) {
                if (fn.name !== 'equals') this.functions.set(fn.name, signature(fn, mode));
            }
            for (const cls of mod.classes) {
                for (const fn of cls.methods) this.methods.set(fn.name, signature(fn, 'main'));
            }
        }
    }

    registry(rest: IRModule[], ws: IRModule[]): string {
        const table = (name: string, modules: IRModule[]): string => {
            const entries: [string, string][] = [];
            for (const mod of modules) {
                const file = mod.fileName.slice(mod.fileName.lastIndexOf('/') + 1, -3);
                if (file === 'test.sharedMethods' || file === 'tests.init') continue;
                const key = file === 'test.ohlcv' ? 'OHLCV' : file.slice('test.'.length);
                const fn = mod.functions.find(f => f.name === `test${cap(key)}`);
                if (!fn) throw new Error(`Missing test for ${key} in ${mod.fileName}`);
                entries.push([JSON.stringify(key), signature(fn).name]);
            }
            return [`var ${name} = ${MAP}{`, ...align(entries, '\t'), '}'].join('\n');
        };
        return `package base\n\n${this.header}\n\n${table('FunctionsMap', rest)}\n\n${table('WsFunctionsMap', ws)}\n`;
    }

    print(mod: IRModule, mode: GoTestMode): string {
        this.mode = mode;
        this.lines = [];
        this.depth = 0;
        this.imports.clear();
        if (mode === 'main') {
            const cls = mod.classes.find(c => c.name === 'testMainClass');
            if (!cls) throw new Error(`Missing testMainClass in ${mod.fileName}`);
            this.printClass(cls);
        } else {
            let functions = mod.functions;
            if (mode === 'cache') {
                const start = functions.findIndex(fn => fn.comments?.leading?.some(c => c.text.startsWith('// ------')));
                if (start < 0) throw new Error(`Missing cache test separator in ${mod.fileName}`);
                functions = functions.slice(start);
            }
            for (const fn of functions) {
                if (fn.name !== 'equals') this.printFunction(this.functions.get(fn.name)!);
            }
        }
        const sections = [`package ${mode === 'cache' ? 'cache' : 'base'}`];
        const imports = [...this.imports].sort().map(m => `"${m}"`);
        if (mode !== 'cache') {
            if (imports.length) imports.push('');
            const alias = mode === 'exchange' || mod.fileName.endsWith('/tests.init.ts') ? '' : 'ccxt ';
            imports.push(`${alias}"${MODULE}"`);
        }
        if (imports.length === 1) sections.push(`import ${imports[0]}`);
        if (imports.length > 1) sections.push(['import (', ...imports.map(line => line && `\t${line}`), ')'].join('\n'));
        sections.push(this.header, this.lines.join('\n'));
        return sections.join('\n\n') + '\n';
    }

    private line(code: string): void { this.lines.push(code && '\t'.repeat(this.depth) + code); }
    private open(code: string): void { this.line(code + ' {'); this.depth++; }
    private close(suffix = ''): void { this.depth--; this.line('}' + suffix); }
    private temp(label: string): string { return `${label}${++this.seq}`; }
    private use(path: string): string { this.imports.add(path); return path.slice(path.lastIndexOf('/') + 1); }
    private bind(name: string, type: string, fields?: Map<string, string>): void { this.vars.set(name, { code: id(name), type, fields }); }
    private printClass(cls: IRClass): void {
        const fields = cls.properties.map(p => {
            const value = p.initializer;
            if (!value) throw new Error(`No initializer for ${p.name}`);
            // Public test goroutines record their completions concurrently.
            const type = p.name === 'checkedPublicTests' ? CHECKED_TESTS
                : value.kind === 'arrayLit' ? STRINGS : value.kind === 'dictLit' ? MAP : value.kind === 'boolLit' ? 'bool' : 'string';
            this.fields.set(p.name, type);
            return { name: cap(p.name), type, init: this.expression(value, type).code };
        });
        const width = Math.max(...fields.map(p => p.name.length));
        this.open(`type ${cls.name} struct`);
        for (const p of fields) this.line(`${p.name.padEnd(width)} ${p.type}`);
        this.close();
        this.line('');
        this.open(`func New${cap(cls.name)}() *${cls.name}`);
        this.openLiteral(`return &${cls.name}`, fields.filter(p => p.init !== 'false' && p.init !== '""').map(p => [p.name, p.init]));
        this.close();
        for (const fn of cls.methods) this.printFunction(this.methods.get(fn.name)!);
    }
    private openLiteral(prefix: string, entries: [string, string][]): void {
        this.line(`${prefix}{`);
        this.lines.push(...align(entries, '\t'.repeat(this.depth + 1)));
        this.line('}');
    }
    private printFunction(sig: Signature): void {
        this.current = sig;
        this.vars.clear();
        this.seq = 0;
        const { fn, name, params, result } = sig;
        const receiver = this.mode === 'main' ? '(this *testMainClass) ' : '';
        const args = fn.params.map((p, i) => {
            this.bind(p.name, params[i]);
            return p.name === 'hint' ? 'hints ...string' : `${id(p.name)} ${params[i]}`;
        });
        if (this.lines.length) this.line('');
        const generic = params.includes(GENERIC_LIST) ? '[T any]' : '';
        this.open(`func ${receiver}${name}${generic}(${args.join(', ')})${result ? ' ' + result : ''}`);
        if (fn.isAsync) {
            this.line(`ch := make(chan ${RESULT}, 1)`);
            this.open('go func()');
            this.line('defer close(ch)');
            this.line('defer ReturnPanicError(ch)');
        }
        for (const p of fn.params) {
            if (p.name === 'hint') {
                this.line('var hint *string');
                this.open('if len(hints) > 0');
                this.line('hint = &hints[0]');
                this.close();
            }
            if (['value', 'actualCode', 'expectedCode', 'currencyId'].includes(p.name) && ['stringValue', 'assertCurrencyCode', 'assertValidCurrencyIdAndCode'].includes(fn.name)) {
                this.line(`${p.name} = DerefScalar(${p.name})`);
            }
        }
        this.statements(fn.body);
        if (fn.isAsync) {
            if (!exits(fn.body)) this.line(`ch <- ${RESULT}{Value: true}`);
            this.close('()');
            this.line('return ch');
        }
        this.close();
    }

    private statements(body: IRStmt[]): void {
        const outer = this.vars;
        this.vars = new Map(outer);
        const receivers = stringReceivers(body);
        // Only paired Go markers delimit an excluded region; a terminal unpaired start keeps its assertions.
        const marked = (s: IRStmt, marker: string) => s.comments?.leading?.some(c => c.text.includes(marker));
        for (let i = 0; i < body.length; i++) {
            if (marked(body[i], '@SKIP_START_GO')) {
                const end = body.findIndex((s, j) => j > i && marked(s, '@SKIP_END_GO'));
                if (end !== -1) i = end;
            }
            const s = body[i];
            if (s.kind === 'varDecl') this.declare(s, s.isMutated ? writes(body.slice(i + 1), s.name) : [], receivers.has(s.name));
            else this.statement(s);
        }
        this.vars = outer;
    }
    private statement(s: Exclude<IRStmt, Decl>): void {
        switch (s.kind) {
        case 'arrayDestructure': {
            const value = this.expression(s.init);
            const proxy = s.init.kind === 'methodCall' && s.init.method === 'checkProxySettings';
            const names = s.targets.map((p, i) => {
                if (!p) return '_';
                this.bind(p.name, proxy ? 'any' : i ? MAP : s.init.kind === 'methodCall' && s.init.method === 'handleOptionBoolAndParams' ? 'bool' : STR);
                return id(p.name);
            });
            if (proxy) {
                const tmp = this.temp('proxies');
                this.line(`${tmp} := ${value.code}`);
                names.forEach((name, i) => this.line(`${name} := ${tmp}[${i}]`));
            } else this.line(`${names.join(', ')} := ${value.code}`);
            return;
        }
        case 'assign': case 'compoundAssign': {
            const dest = this.expression(s.target);
            const value = this.expression(s.value, dest.type);
            const op = s.kind === 'assign' ? '=' : ({ numAdd: '+=', strConcat: '+=', sub: '-=', mul: '*=', div: '/=', mod: '%=' })[s.op];
            if (dest.type === 'string' && value.type === 'any' && s.value.kind === 'dictGet') {
                this.line(`${dest.code} ${op} ${value.code}.(string)`);
                return;
            }
            let rhs = this.as(value, dest.type);
            if (dest.type === 'any' && pointer(value.type)) {
                // A reference narrowed by an undefined guard is safe to unbox directly.
                const narrowed = s.value.kind === 'varRef' && s.value.type.kind !== 'nullable' && nullableType(s.value.type) === value.type;
                rhs = narrowed ? `*${value.code}` : `DerefScalar(${value.code})`;
            }
            this.line(`${dest.code} ${op} ${rhs}`);
            return;
        }
        case 'exprStmt': {
            const e = s.expr;
            if (e.kind === 'awaitExpr') { this.awaited(e.expr, true); return; }
            const value = this.expression(e);
            if (value.code) this.line(value.code);
            return;
        }
        case 'ifStmt': {
            const cond = this.bool(this.expression(s.cond));
            this.open(`if ${cond}`);
            this.statements(s.thenBody);
            if (s.elseBody) {
                this.close(' else {'); this.depth++;
                this.statements(s.elseBody);
            }
            this.close();
            return;
        }
        case 'forRange': {
            const i = id(s.varName);
            const start = this.expression(s.start);
            const end = this.expression(s.end);
            const up = s.direction === 'up';
            const op = (up ? '<' : '>') + (s.inclusive ? '=' : '');
            const step = this.expression(s.step);
            const update = step.code === '1' ? `${i}${up ? '++' : '--'}` : `${i} ${up ? '+=' : '-='} ${step.code}`;
            this.open(`for ${i} := ${start.code}; ${i} ${op} ${this.as(end, 'int')}; ${update}`);
            const outer = this.vars;
            this.vars = new Map(outer);
            this.bind(s.varName, 'int');
            this.statements(s.body);
            this.vars = outer;
            this.close();
            return;
        }
        case 'whileStmt': {
            const cond = this.bool(this.expression(s.cond));
            this.open(cond === 'true' ? 'for' : `for ${cond}`);
            this.statements(s.body);
            this.close();
            return;
        }
        case 'tryStmt': return this.tryBlock(s);
        case 'returnStmt': {
            const value = s.value ? this.expression(s.value) : undefined;
            if (this.current.fn.isAsync) {
                // The channel is erased, but Promise<boolean> must never send a
                // boxed *bool from a local that started out as undefined.
                const result = this.current.fn.returnType;
                const payload = value?.type === '*bool' && result.kind === 'promise' && result.inner.kind === 'bool'
                    ? this.bool(value) : value?.code ?? 'true';
                this.line(`ch <- ${RESULT}{Value: ${payload}}`);
                if (this.returnFlag) this.line(`${this.returnFlag} = true`);
                this.line('return');
            } else this.line(value ? `return ${this.as(value, this.current.result)}` : 'return');
            return;
        }
        case 'throwStmt': this.line(`panic(${this.expression(s.expr).code})`); return;
        case 'breakStmt': this.line('break'); return;
        case 'continueStmt': this.line('continue'); return;
        case 'commentStmt': return;
        case 'blockStmt': this.line('{'); this.depth++; this.statements(s.body); this.close(); return;
        case 'objectDestructure': case 'forLoop': case 'forIn': case 'forOf': case 'switchStmt': return this.unsupported(s);
        default: return assertNever(s);
        }
    }
    private tryBlock(s: Extract<IRStmt, { kind: 'tryStmt' }>): void {
        if (s.finallyBody) return this.unsupported(s);
        const outer = this.returnFlag;
        const hasReturn = returns(s.tryBody) || returns(s.catchBody ?? []);
        if (hasReturn) {
            if (!this.current.fn.isAsync) return this.unsupported(s);
            this.returnFlag = this.temp('returned');
            this.line(`${this.returnFlag} := false`);
        }
        this.open('func()');
        this.open('defer func()');
        const caught = s.catchVar ?? this.temp('caught');
        this.open(`if ${id(caught)} := recover(); ${id(caught)} != nil`);
        const outerVars = this.vars;
        this.vars = new Map(outerVars);
        this.bind(caught, 'any');
        this.statements(s.catchBody ?? []);
        this.vars = outerVars;
        this.close();
        this.close('()');
        this.statements(s.tryBody);
        this.close('()');
        if (hasReturn) {
            this.open(`if ${this.returnFlag}`);
            if (outer) this.line(`${outer} = true`);
            this.line('return');
            this.close();
            this.returnFlag = outer;
        }
    }
    private declare(s: Decl, updates: IRExpr[], stringReceiver: boolean): void {
        const name = id(s.name);
        const init = s.init && bare(s.init);
        if (init?.kind === 'newExpr' && init.className === 'ccxt.Exchange') {
            this.line(`${name} := ccxt.NewExchange().(*ccxt.Exchange)`);
            this.line(`${name}.DerivedExchange = ${name}`);
            const options = init.args[0] ? this.expression(init.args[0]).code : `${MAP}{}`;
            this.line(`${name}.InitParent(${options}, ${MAP}{}, ${name})`);
            this.bind(s.name, BASE);
            return;
        }
        if (!init || init.kind === 'nullLit') {
            let type = nullableType(s.varType);
            if (updates.length && type === 'any') {
                if (updates.every(v => v.type.kind === 'float')) type = NUM;
                else if (updates.every(v => nullableType(v.type) === STR)) type = STR;
                else if (updates.every(v => v.kind === 'methodCall' && returnType(v.method) === MAP)) type = MAP;
                else if (updates.every(v => {
                    if (v.kind !== 'awaitExpr') return false;
                    const call = bare(v.expr);
                    return call.kind === 'methodCall' && bare(call.receiver).kind !== 'thisRef' && PAYLOADS[call.method]?.endsWith('ToList');
                })) type = LIST;
            }
            this.line(`var ${name} ${type}`);
            this.bind(s.name, type);
            return;
        }
        let expected: string | undefined;
        if (init.kind === 'arrayLit') {
            if (s.name === 'promises') expected = `[]${TASK}`;
            else if (s.varType.kind === 'array' && s.varType.elem.kind === 'string') expected = STRINGS;
            else if (s.varType.kind === 'array' && s.varType.elem.kind === 'nullable' && s.varType.elem.inner.kind === 'float') expected = `[]${TIME}`;
            else if (this.mode === 'main' && init.elements.length && init.elements.every(x => x.expr.kind === 'dictLit')) expected = ROWS;
        }
        if (init.kind === 'ternary' && s.varType.kind === 'nullable' && s.varType.inner.kind === 'string') expected = STR;
        if (init.kind === 'intLit' && (s.name === 'outsideLimit' || init.value > 2147483647)) expected = INT;
        if (init.kind === 'intLit' && updates.some(v => v.type.kind === 'float')) expected = FLOAT;
        if (updates.some(v => v.kind === 'funcCall' && v.name === 'jsonParse')) expected = 'any';
        const value = this.expression(init, expected);
        let type = expected ?? value.type;
        if (!expected && s.rawTypeName === 'Dict' && type === 'any') type = MAP;
        if (type === 'any' && init.kind === 'dictGet' && (stringReceiver || s.varType.kind === 'string') && updates.every(v => v.kind === 'dictGet')) {
            type = 'string';
            // An unguarded string receiver must fail on a missing or invalid
            // value, not turn into a silently accepted zero string.
            this.line(`${name} := ${value.code}.(string)`);
        } else if (type === 'any' && init.kind === 'awaitExpr' && s.varType.kind === 'bool') {
            type = 'bool';
            this.line(`${name} := ${value.code}.(bool)`);
        } else if (this.current.fn.name === 'assertType' && ['entryKeyVal', 'formatKeyVal'].includes(s.name)) {
            this.line(`${name} := DerefScalar(${value.code})`);
        } else if (type !== value.type && type === 'any') {
            this.line(`var ${name} any = ${value.code}`);
        } else if (type === INT && init.kind === 'intLit') {
            this.line(`var ${name} int64 = ${value.code}`);
        } else {
            this.line(`${name} := ${this.as(value, type)}`);
        }
        this.bind(s.name, type, value.fields);
    }

    private checked(value: Expr, type: string): Expr {
        const name = this.temp('typed');
        const code = value.type === 'any' ? value.code : `any(${value.code})`;
        this.line(`${name}, _ := ${code}.(${type})`);
        return expr(name, type);
    }
    private as(value: Expr, type?: string, compact = false): string {
        if (!type || type === 'any' || value.type === type || value.type === 'nil') return text(value, compact);
        if (type === 'string') {
            // Dynamic map keys and string arguments can hold boxed pointers or
            // nil. Do not print their addresses or turn nil into "<nil>".
            if (value.type === 'any' && this.mode !== 'cache' && this.current.fn.name !== 'stringValue') return `StringValue(${value.code})`;
            return this.string(value).code;
        }
        if (type === 'bool') return this.bool(value);
        if (pointer(type)) {
            if (value.type === 'any') {
                const raw = this.temp('raw');
                const ptr = this.temp('arg');
                const deref = this.mode !== 'cache' ? `DerefScalar(${value.code})` : value.code;
                this.line(`${raw} := ${deref}`);
                this.line(`var ${ptr} ${type}`);
                this.line(`if ${raw} != nil {`);
                this.indent++;
                const val = this.temp('val');
                this.line(`var ${val} ${type.slice(1)} = ${this.as(expr(raw, 'any'), type.slice(1))}`);
                this.line(`${ptr} = &${val}`);
                this.indent--;
                this.line(`}`);
                return ptr;
            }
            const name = this.temp('arg');
            this.line(`var ${name} ${type.slice(1)} = ${this.as(value, type.slice(1))}`);
            return `&${name}`;
        }
        if (numeric(type)) {
            if (pointer(value.type)) return this.as(expr(`*${value.code}`, value.type.slice(1)), type, compact);
            if (value.type === 'any') {
                if (type === FLOAT) return `*exchange.ParseNumber(${value.code})`;
                const parsed = `exchange.ParseToInt(${value.code})`;
                return type === INT ? parsed : `${type}(${parsed})`;
            }
            return `${type}(${text(value, compact)})`;
        }
        if (type === LIST && cache(value.type)) return `${value.code}.ToArray()`;
        if (type === LIST && value.type === STRINGS) return `ccxt.StringSliceToList(${value.code})`;
        if (type === LIST && value.type === ROWS) return `ccxt.MapSliceToList(${value.code})`;
        if (type === ROWS && value.type === LIST) return `ccxt.MapSliceFromList(${value.code})`;
        if (type === STRINGS && value.type === LIST) return `ccxt.StringSliceFromList(${value.code})`;
        if (value.type === 'any') return this.checked(value, type).code;
        return text(value, compact);
    }
    private bool(value: Expr): string {
        if (value.type === 'bool') return value.code;
        if (value.type === '*bool') {
            const local = this.temp('flag');
            this.line(`${local} := ${value.code}`);
            return `${local} != nil && *${local}`;
        }
        if (value.type === 'any') return `DerefScalar(${value.code}) == true`;
        if (value.type === 'string') return `${value.code} != ""`;
        return `${value.code} != nil`;
    }
    private string(value: Expr): Expr {
        switch (value.type) {
        case 'string': return value;
        case 'int': return expr(`${this.use('strconv')}.Itoa(${value.code})`, 'string');
        case INT: return expr(`${this.use('strconv')}.FormatInt(${text(value, true)}, 10)`, 'string');
        case FLOAT: return expr(`${this.use('strconv')}.FormatFloat(${text(value, true)}, 'f', -1, 64)`, 'string');
        case 'bool': return expr(`${this.use('strconv')}.FormatBool(${value.code})`, 'string');
        case 'nil': return expr('"undefined"', 'string');
        case STR: case TIME: case NUM: case '*bool':
            return this.string(expr(`*${value.code}`, value.type.slice(1)));
        default: return expr(`${this.use('fmt')}.Sprint(${value.code})`, 'string');
        }
    }
    private explicitString(target: IRExpr): Expr {
        const value = this.expression(target);
        // Static fixture comparison needs decimal (not exponent) notation for
        // JSON numbers. Other dynamic diagnostics use ordinary stringification.
        if (value.type !== 'any' || this.current.fn.name !== 'assertNewAndStoredOutputInner' || bare(target).kind !== 'varRef') {
            return this.string(value);
        }
        const name = this.temp('str');
        this.line(`var ${name} string`);
        this.open(`if number, ok := ${value.code}.(float64); ok`);
        this.line(`${name} = ${this.string(expr('number', FLOAT)).code}`);
        this.close(' else {'); this.depth++;
        this.line(`${name} = ${this.string(value).code}`);
        this.close();
        return expr(name, 'string');
    }
    private compare(e: Extract<IRExpr, { kind: 'compare' }>): Expr {
        const left = this.expression(e.left);
        const right = this.expression(e.right);
        const op = ({ eq: '==', neq: '!=', lt: '<', gt: '>', lte: '<=', gte: '>=' })[e.op];
        if (e.op === 'eq' || e.op === 'neq') {
            if (left.type === 'nil' || right.type === 'nil') {
                const value = left.type === 'nil' ? right : left;
                if (nilComparable(value.type)) return binary(left, op, right);
            } else if (left.type === right.type && scalar(left.type)) {
                return binary(left, op, right);
            } else if (numeric(left.type) && numeric(right.type)) {
                return this.numericBinary(left, op, right, true);
            } else if (pointer(left.type) && bare(e.left).kind === 'varRef' && left.type.slice(1) === right.type) {
                const guard = binary(left, op === '==' ? '!=' : '==', expr('nil'));
                return binary(guard, op === '==' ? '&&' : '||', binary(expr(`*${left.code}`), op, right));
            }
            const eq = expr(`IsEqual(${text(left, true)}, ${text(right, true)})`, 'bool');
            return e.op === 'eq' ? eq : not(eq);
        }
        if ((left.type === STR || left.type === 'string') && (right.type === STR || right.type === 'string')) {
            return binary(this.string(left), op, this.string(right));
        }
        return this.numericBinary(left, op, right, true);
    }
    private numericBinary(left: Expr, op: string, right: Expr, comparison = false): Expr {
        const types = [left.type, right.type];
        const type = op === '/' || types.some(t => t === FLOAT || t === NUM || t === 'any') ? FLOAT : types.some(t => t === INT || t === TIME) ? INT : 'int';
        const cast = (v: Expr) => v.type === type ? v : expr(this.as(v, type, true), type);
        return binary(cast(left), op, cast(right), comparison ? 'bool' : type);
    }
    private logical(e: Extract<IRExpr, { kind: 'logical' }>): Expr {
        const left = this.expression(e.left);
        const a = left.type === 'bool' ? left : { ...expr(this.bool(left), 'bool'), binary: true };
        if (e.op === 'not') return not(a);
        const and = e.op === 'and';
        // Hoisted reads on the right must stay behind their short-circuit guard.
        const start = this.lines.length;
        this.depth++;
        const right = this.expression(e.right!);
        const b = right.type === 'bool' ? right : { ...expr(this.bool(right), 'bool'), binary: true };
        this.depth--;
        if (this.lines.length === start) return binary(a, and ? '&&' : '||', b);
        const body = this.lines.splice(start);
        const tmp = this.temp('condition');
        this.line(`${tmp} := ${a.code}`);
        this.open(`if ${and ? '' : '!'}${tmp}`);
        this.lines.push(...body);
        this.line(`${tmp} = ${b.code}`);
        this.close();
        return expr(tmp, 'bool');
    }
    private ternary(e: Extract<IRExpr, { kind: 'ternary' }>, desired?: string): Expr {
        const cond = this.bool(this.expression(e.cond));
        const name = this.temp('choice');
        const start = this.lines.length;
        this.open(`if ${cond}`);
        const a = this.expression(e.thenExpr);
        const branch = this.lines.length;
        this.close(' else {'); this.depth++;
        const b = this.expression(e.elseExpr);
        const type = desired === STR ? STR : a.type === b.type ? a.type : cache(b.type) ? LIST : e.type.kind === 'bool' ? 'bool' : e.type.kind === 'string' ? 'string' : 'any';
        this.line(`${name} = ${this.as(b, type)}`);
        const other = this.lines.splice(branch);
        this.line(`${name} = ${this.as(a, type)}`);
        this.lines.push(...other);
        this.close();
        this.lines.splice(start, 0, `${'\t'.repeat(this.depth)}var ${name} ${type}`);
        return expr(name, type);
    }
    private testType(v: Expr, check: string, cls?: string): Expr {
        if ((check === 'isString' && v.type === STR) || (check === 'isBool' && v.type === '*bool') || (check === 'isNumber' && [TIME, NUM].includes(v.type))) {
            return binary(v, '!=', expr('nil'));
        }
        if (check === 'instanceOf') {
            const err = v.type === ERROR ? v : this.checked(v, ERROR);
            return binary(binary(err, '!=', expr('nil')), '&&', expr(`ccxt.${cls}Family[${err.code}.Type]`, 'bool'));
        }
        const checked = v.type === 'any' ? v.code : `any(${v.code})`;
        if (check === 'isString' || check === 'isBool' || check === 'isDict') {
            const type = check === 'isDict' ? MAP : check === 'isString' ? 'string' : 'bool';
            const ok = this.temp('matches');
            const value = check === 'isDict' ? this.temp('dict') : '_';
            this.line(`${value}, ${ok} := ${checked}.(${type})`);
            return value === '_' ? expr(ok, 'bool') : binary(expr(ok), '&&', binary(expr(value), '!=', expr('nil')));
        }
        if (check === 'isNull') {
            if (nilComparable(v.type)) return binary(v, '==', expr('nil'));
            return expr(`IsEqual(${v.code}, nil)`, 'bool');
        }
        const ref = this.temp('ref');
        this.line(`${ref} := ${this.use('reflect')}.ValueOf(${v.code})`);
        if (check === 'isArray') return binary(expr(`${ref}.Kind()`), '==', expr('reflect.Slice'));
        const integer = binary(expr(`${ref}.CanInt()`), '||', expr(`${ref}.CanUint()`));
        return check === 'isNumber' ? binary(integer, '||', expr(`${ref}.CanFloat()`)) : integer;
    }
    private awaited(e: IRExpr, discard = false): Expr {
        const call = bare(e);
        const task = this.expression(call);
        const method = call.kind === 'methodCall' && bare(call.receiver).kind !== 'thisRef' ? call.method : undefined;
        const helper = call.kind === 'funcCall' ? call.name : undefined;
        if (method === 'sleep' || helper === 'close' || helper === 'getTestFiles') {
            if (discard) this.line(`<-${task.code}`);
            return discard ? expr('', '') : expr(`(<-${task.code})`, helper === 'getTestFiles' ? MAP : 'bool');
        }
        const result = this.temp('outcome');
        this.line(`${result} := <-${task.code}`);
        this.open(`if ${result}.Err != nil`);
        this.line(`panic(${result}.Err)`);
        this.close();
        if (discard) return expr('', '');
        const value = `${result}.Value`;
        if (call.kind === 'promiseAll') return expr(value, LIST);
        if (call.kind === 'methodCall' && bare(call.receiver).kind === 'thisRef' && call.method === 'getMostActiveSymbols') {
            return expr(`ccxt.StringSliceFromList(${value})`, STRINGS);
        }
        const payload = method ? PAYLOADS[method] : 'any';
        if (!payload) return this.unsupported(call);
        if (payload === 'any' || payload === 'bool' || payload === MAP) return expr(value, payload);
        if (payload.endsWith('ToList')) return expr(`ccxt.${payload}(${value})`, LIST);
        const converter = payload === 'book' ? 'OrderBookInterface.ToMap' : `${payload}ToMap`;
        return expr(`ccxt.StructResultMap(${value}, ccxt.${converter})`, MAP);
    }
    private asyncCall(e: Method, receiver: Expr): Expr {
        const name = cap(e.method);
        const target = UNIFIED.has(e.method) && receiver.type !== BASE ? `${receiver.code}.(ccxt.I${name})` : receiver.code;
        const types = ARGUMENTS[e.method] ?? [];
        const supplied = this.args(e.args, types);
        // Fixed-arity cores end in params; variadic cores take only the supplied arguments.
        const defaults = types.at(-1) === MAP ? types.slice(e.args.length).map(t => t === MAP ? `${MAP}{}` : t === 'bool' ? 'false' : 'nil') : [];
        const args = [supplied, ...defaults].filter(Boolean).join(', ');
        return expr(`${target}.${name}Async(${args})`, TASK);
    }
    private promiseAll(e: Extract<IRExpr, { kind: 'promiseAll' }>): Expr {
        const arg = bare(e.arg);
        const args = arg.kind === 'arrayLit' && !arg.elements.some(item => item.spread)
            ? this.args(arg.elements.map(item => item.expr))
            : `${this.expression(arg, `[]${TASK}`).code}...`;
        return expr(`ccxt.PromiseAllTyped[any, ${RESULT}](${args})`, `<-chan ccxt.AsyncResult[${LIST}]`);
    }
    private cacheCall(e: Method, receiver: Expr): Expr {
        const { method, args } = e;
        const call = `${receiver.code}.${cap(method)}`;
        if (method === 'safeValue' || method === 'safeList' || method === 'safeDict') {
            const source = this.expression(args[0]);
            const value = expr(`${call}(${source.code}, ${this.args(args.slice(1))})`);
            if (method !== 'safeValue') return this.checked(value, method === 'safeList' ? LIST : MAP);
            const key = bare(args[1]);
            const type = key.kind === 'strLit' && source.fields?.get(key.value);
            if (type && cache(type)) return expr(this.checked(value, `*ccxt.${type}`).code, type);
            return value;
        }
        const code = `${call}(${this.args(args, ARGUMENTS[method])})`;
        switch (method) {
        case 'getLimit': return expr(code, TIME);
        case 'append': case 'clear': case 'storeArray': return expr(code, '');
        case 'store': return expr(code, 'error');
        case 'limit': return expr(code, 'OrderBookInterface');
        case 'reset': return expr(code);
        default: return this.unsupported(e);
        }
    }
    private cacheEqual(args: IRExpr[]): Expr {
        const actual = this.expression(args[0]);
        const expected = this.expression(args[1]);
        if (cache(actual.type)) return expr(`${this.use('reflect')}.DeepEqual(${this.as(actual, LIST)}, ${expected.code})`, 'bool');
        const json = this.use('encoding/json');
        const n = ++this.seq;
        this.line(`actualJson${n}, actualErr${n} := ${json}.Marshal(${actual.code}.ToMap())`);
        this.line(`expectedJson${n}, expectedErr${n} := ${json}.Marshal(${expected.code})`);
        return expr(`actualErr${n} == nil && expectedErr${n} == nil && ${this.use('bytes')}.Equal(actualJson${n}, expectedJson${n})`, 'bool');
    }
    private args(args: IRExpr[], types: string[] = []): string {
        return args.map((a, i) => {
            // Infer T from the caller's slice, not from a conversion to []any.
            const type = types[i] === GENERIC_LIST ? undefined : types[i];
            return this.as(this.expression(a, type), type, args.length > 1);
        }).join(', ');
    }
    private invoke(sig: Signature, args: IRExpr[], receiver = ''): Expr {
        if (sig.fn.params.at(-1)?.name === 'hint') {
            const last = sig.fn.params.length - 1;
            const call = `${sig.name}(${this.args(args.slice(0, last), sig.params)}`;
            if (!args[last]) return expr(`${call})`, '');
            const hint = this.expression(args[last]);
            if (hint.type !== STR) return expr(`${call}, ${this.as(hint, 'string', true)})`, '');
            this.open(`if ${hint.code} != nil`);
            this.line(`${call}, *${hint.code})`);
            this.close(' else {'); this.depth++;
            this.line(`${call})`);
            this.close();
            return expr('', '');
        }
        const all = [...args];
        for (const p of sig.fn.params.slice(args.length)) {
            if (p.defaultValue) all.push(p.defaultValue);
            else if (p.isOptional) all.push({ kind: 'nullLit', type: { kind: 'null' } });
        }
        return expr(`${receiver}${sig.name}(${this.args(all, sig.params)})`, sig.result);
    }
    private harnessArgs(name: string, args: IRExpr[]): string {
        const types = HARNESS_ARGUMENTS[name];
        if (!types) return this.args(args);
        return args.map((a, i) => {
            let value = this.expression(a, types[i]);
            if (pointer(value.type) && types[i] === 'any') return `DerefScalar(${value.code})`;
            if (pointer(value.type) && types[i] === 'string') {
                if (bare(a).kind !== 'varRef') {
                    const local = this.temp('arg');
                    this.line(`${local} := ${value.code}`);
                    value = expr(local, value.type);
                }
                this.line(`Assert(${value.code} != nil, "${name} requires a string argument")`);
            }
            return this.as(value, types[i], args.length > 1);
        }).join(', ');
    }
    private func(name: string, args: IRExpr[]): Expr {
        const sig = this.functions.get(name);
        if (sig) return this.invoke(sig, args);
        switch (name) {
        case 'assert': return expr(`Assert(${this.args(args, ['bool'])})`, '');
        case 'testLanguageSpecific': return expr('TestLanguageSpecificAsync()', TASK);
        case 'equals':
            if (this.mode === 'cache') return this.cacheEqual(args);
            return expr(`${this.use('reflect')}.DeepEqual(${this.args(args)})`, 'bool');
        case 'jsonParse': {
            const input = bare(args[0]);
            if (input.kind === 'funcCall' && input.name === 'jsonStringify') {
                const bytes = this.temp('encoded');
                const value = this.temp('decoded');
                this.line(`${bytes}, _ := ${this.use('encoding/json')}.Marshal(${this.args(input.args)})`);
                this.line(`var ${value} any`);
                this.line(`_ = json.Unmarshal(${bytes}, &${value})`);
                return expr(value);
            }
            if (this.vars.has('exchange')) return expr(`exchange.ParseJson(${this.args(args)})`);
            const value = this.temp('decoded');
            this.line(`var ${value} any`);
            this.line(`_ = ${this.use('encoding/json')}.Unmarshal([]byte(${this.args(args, ['string'])}), &${value})`);
            return expr(value);
        }
        case 'jsonStringify': {
            const bytes = this.temp('encoded');
            this.line(`${bytes}, _ := ${this.use('encoding/json')}.Marshal(${this.args(args)})`);
            return expr(`string(${bytes})`, 'string');
        }
        default: return expr(`${CRYPTO.has(name) ? 'ccxt.' : ''}${cap(name)}(${this.harnessArgs(name, args)})`, returnType(name));
        }
    }
    private method(e: Method): Expr {
        const { method, args } = e;
        const node = bare(e.receiver);
        if (node.kind === 'thisRef') return this.invoke(this.methods.get(method)!, args, 'this.');
        if (node.kind === 'varRef' && node.name === 'testSharedMethods') {
            if (method === 'exchangeProp' && this.mode === 'base' && args[1].kind === 'strLit') {
                const name = args[1].value;
                if (['rateLimit', 'tokenBucket', 'userAgents'].includes(name)) return expr(`${this.expression(args[0]).code}.${cap(name)}`, name === 'rateLimit' ? FLOAT : MAP);
            }
            return this.invoke(this.functions.get(method)!, args);
        }
        if (node.kind === 'varRef' && node.name === 'console') return expr(`${this.use('fmt')}.Println(${this.args(args)})`, '');
        const receiver = this.expression(node);
        if (this.mode === 'cache' || cache(receiver.type) || this.current.fn.name === 'testCacheSafeCalls') return this.cacheCall(e, receiver);
        if (PAYLOADS[method]) return this.asyncCall(e, receiver);
        if (method === 'isDictionary') return this.testType(this.expression(args[0]), 'isDict');
        if (method === 'jsonStringifyWithNull') return expr(`${receiver.code}.Json(${this.args(args)})`, 'string');
        const call = `${receiver.code}.${cap(method)}(${this.args(args, ARGUMENTS[method])})`;
        if (method === 'safeTicker' || method === 'safePosition') return expr(`ccxt.${method.slice(4)}ToMap(${call})`, MAP);
        return expr(call, returnType(method));
    }
    private dictionary(e: Extract<IRExpr, { kind: 'dictLit' }>): Expr {
        const fields = new Map<string, string>();
        const multiline = e.entries.length > 3;
        if (multiline) this.literalDepth++;
        const entries = e.entries.map((entry): [string, string] => {
            if (entry.spread) return this.unsupported(e);
            const key = this.expression(entry.key);
            const value = this.expression(entry.value);
            if (entry.key.kind === 'strLit') fields.set(entry.key.value, value.type);
            return [this.as(key, 'string'), value.code];
        });
        if (multiline) this.literalDepth--;
        const indent = '\t'.repeat(this.depth + this.literalDepth);
        const content = multiline ? `\n${align(entries, indent + '\t').join('\n')}\n${indent}` : entries.map(([k, v]) => `${k}: ${v}`).join(', ');
        return { code: `${MAP}{${content}}`, type: MAP, fields };
    }
    private property(e: Extract<IRExpr, { kind: 'propGet' | 'propSet' }>): Expr {
        const v = this.expression(e.target);
        const field = cap(e.prop);
        const own = v.type === '*testMainClass';
        if (e.kind === 'propSet') {
            const type = own ? this.fields.get(e.prop) : SETTERS[e.prop];
            const value = this.as(this.expression(e.value, type), type);
            return expr(own ? `${v.code}.${field} = ${value}` : `${v.code}.Set${field}(${value})`, '');
        }
        if (own) return expr(`${v.code}.${field}`, this.fields.get(e.prop));
        if (e.prop === 'hashmap') return expr(`${v.code}.Hashmap`, v.type === 'ArrayCacheByTimestamp' ? 'map[int64]any' : `map[string]${MAP}`);
        if (v.type === BASE) {
            if (e.prop === 'options') return expr(`ccxt.SafeMapToMap(${v.code}.Options)`, MAP);
            if (e.prop === 'markets') return expr(`ccxt.SafeMapView(${v.code}.Markets)`, MAP);
            return expr(`${v.code}.${field}`, e.prop === 'urls' ? MAP : FIELDS[e.prop]);
        }
        return expr(`${v.code}.Get${field}()`, FIELDS[e.prop]);
    }
    private access(e: Extract<IRExpr, { kind: 'dictGet' | 'dictSet' | 'dictHasKey' | 'arrGet' }>): Expr {
        const target = this.expression(e.target);
        // Some TS holders are annotated as dictionaries even though the
        // async payload converter produces a slice. Use its actual Go index.
        const numericKey = e.kind === 'dictGet' && (e.key.type.kind === 'int' || e.key.type.kind === 'float');
        if (e.kind === 'arrGet' || (e.kind === 'dictGet' && (target.type.startsWith('[]') || (target.type === 'any' && numericKey)))) {
            const i = this.as(this.expression(e.kind === 'arrGet' ? e.index : e.key), 'int', true);
            if (target.type === 'OrderBookSide') return expr(`${target.code}.GetData()[${i}]`, LIST);
            if (cache(target.type)) return expr(`${target.code}.ToArray()[${i}]`);
            if (target.type.startsWith('[]')) return expr(`${target.code}[${i}]`, target.type.slice(2));
            if (target.type === 'any') return expr(`${this.use('reflect')}.ValueOf(${target.code}).Index(${i}).Interface()`);
            return expr(`${this.as(target, LIST)}[${i}]`);
        }
        const key = this.as(this.expression(e.key), 'string');
        if (target.type === CHECKED_TESTS) {
            if (e.kind === 'dictSet') return expr(`${target.code}.Store(${key}, ${this.as(this.expression(e.value), 'bool')})`, '');
            if (e.kind === 'dictGet') return expr(`${target.code}.Get(${key})`, 'bool');
            const found = this.temp('found');
            this.line(`_, ${found} := ${target.code}.Load(${key})`);
            return expr(found, 'bool');
        }
        if (this.mode === 'cache' && target.type.endsWith('OrderBook') && e.key.kind === 'strLit') return expr(`${target.code}.${cap(e.key.value)}`, 'OrderBookSide');
        const map = target.type.startsWith('map[') ? target.code : this.as(target, MAP);
        const value = `${map}[${key}]`;
        if (e.kind === 'dictHasKey') {
            const found = this.temp('found');
            this.line(`_, ${found} := ${value}`);
            return expr(found, 'bool');
        }
        if (e.kind === 'dictSet') {
            const x = this.expression(e.value);
            const node = bare(e.target);
            if (node.kind === 'propGet' && node.prop === 'options') return expr(`${this.expression(node.target).code}.SetOption(${key}, ${text(x, true)})`, '');
            return expr(`${value} = ${x.code}`, '');
        }
        return expr(value, target.type === `map[string]${MAP}` ? MAP : 'any');
    }
    private expression(e: IRExpr, desired?: string): Expr {
        switch (e.kind) {
        case 'strLit': return expr(JSON.stringify(e.value), 'string');
        case 'boolLit': return expr(String(e.value), 'bool');
        case 'intLit': return expr(String(e.value), 'int');
        case 'floatLit': return expr(Number.isInteger(e.value) && Math.abs(e.value) < 1e21 ? `${e.value}.0` : String(e.value), FLOAT);
        case 'nullLit': return expr('nil', 'nil');
        case 'varRef': {
            if (e.isClassOrConst || e.cryptoAlgo) return expr(`ccxt.${cap(e.name)}`, e.cryptoAlgo ? 'any' : 'int');
            const fn = this.functions.get(e.name);
            return this.vars.get(e.name) ?? expr(fn?.name ?? id(e.name));
        }
        case 'thisRef': return expr('this', '*testMainClass');
        case 'dictLit':
            if (desired === CHECKED_TESTS && !e.entries.length) return expr('new(ccxt.SyncMap[bool])', desired);
            return this.dictionary(e);
        case 'arrayLit': {
            if (e.type.kind === 'array' && e.type.elem.kind === 'class' && e.type.elem.name === 'OrderBookSide') {
                const sides = e.elements.map(x => `${this.expression(x.expr).code}.GetData()`);
                return expr(`[][][]any{${sides.join(', ')}}`, '[][][]any');
            }
            const type = desired?.startsWith('[]') ? desired : LIST;
            const item = type.slice(2);
            const items = e.elements.map(x => {
                if (x.spread) return this.unsupported(e);
                return this.as(this.expression(x.expr, item), item);
            });
            return expr(`${type}{${items.join(', ')}}`, type);
        }
        case 'cast': case 'paren': return this.expression(e.expr, desired);
        case 'ternary': return this.ternary(e, desired);
        case 'methodCall': return this.method(e);
        case 'funcCall': return this.func(e.name, e.args);
        case 'staticCall': return expr(`ccxt.${e.className}.${cap(e.method)}(${this.args(e.args)})`, PRECISE_BOOL.has(e.method) ? 'bool' : STR);
        case 'newExpr': {
            if (e.className === 'Error') return expr(`Error(${this.args(e.args)})`, 'error');
            if (!cache(e.className) && !e.className.endsWith('OrderBook')) return this.unsupported(e);
            return expr(`${this.mode === 'cache' ? '' : 'ccxt.'}New${e.className}(${this.args(e.args)})`, e.className);
        }
        case 'dynamicCall': {
            const callee = bare(e.callee);
            if (callee.kind !== 'dictGet') return this.unsupported(e);
            const target = this.harnessArgs('callExchangeMethodDynamically', [callee.target, callee.key]);
            return expr(`CallExchangeMethodDynamically(${target}, []any{${this.args(e.args)}})`, TASK);
        }
        case 'awaitExpr': return this.awaited(e.expr);
        case 'promiseAll': return this.promiseAll(e);
        case 'compare': return this.compare(e);
        case 'logical': return this.logical(e);
        case 'propGet': case 'propSet': return this.property(e);
        case 'dictGet': case 'dictSet': case 'dictHasKey': case 'arrGet': return this.access(e);
        case 'dictKeys': case 'dictValues': {
            const v = this.expression(e.target);
            const keys = e.kind === 'dictKeys';
            const target = v.type.startsWith('map[') ? v.code : this.as(v, MAP);
            const name = this.temp(keys ? 'keys' : 'values');
            const type = keys ? STRINGS : LIST;
            this.line(`${name} := ${type}{}`);
            this.open(`for ${keys ? 'key' : '_, value'} := range ${target}`);
            this.line(`${name} = append(${name}, ${keys ? 'key' : 'value'})`);
            this.close();
            return expr(name, type);
        }
        case 'arrLen': case 'strLen': case 'dictLen': {
            const v = this.expression(e.target);
            if (v.type === 'OrderBookSide') return expr(`${v.code}.Len()`, 'int');
            if (e.kind === 'strLen') return expr(`len(${this.as(v, 'string')})`, 'int');
            if (v.type === 'any') return expr(`${this.use('reflect')}.ValueOf(${v.code}).Len()`, 'int');
            return expr(`len(${cache(v.type) ? this.as(v, LIST) : v.code})`, 'int');
        }
        case 'arrPush': {
            const v = this.expression(e.target);
            const type = v.type.slice(2);
            const item = this.expression(e.item, type);
            return expr(`${v.code} = append(${v.code}, ${this.as(item, type, true)})`, '');
        }
        case 'arrJoin': return expr(`${this.use('strings')}.Join(${this.args([e.target, e.sep], [STRINGS, 'string'])})`, 'string');
        case 'strToLower': case 'strToUpper': return expr(`${this.use('strings')}.${e.kind === 'strToLower' ? 'ToLower' : 'ToUpper'}(${this.args([e.target], ['string'])})`, 'string');
        case 'strStartsWith': return expr(`${this.use('strings')}.HasPrefix(${this.args([e.target, e.prefix], ['string', 'string'])})`, 'bool');
        case 'strIncludes': case 'strIndexOf': return expr(`${this.use('strings')}.${e.kind === 'strIncludes' ? 'Contains' : 'Index'}(${this.args([e.target, e.search], ['string', 'string'])})`, e.kind === 'strIncludes' ? 'bool' : 'int');
        case 'strSplit': return expr(`${this.use('strings')}.Split(${this.args([e.target, e.sep], ['string', 'string'])})`, STRINGS);
        case 'strReplace': case 'strReplaceAll': return expr(`${this.use('strings')}.Replace(${this.args([e.target, e.search, e.replacement], ['string', 'string', 'string'])}, ${e.kind === 'strReplace' ? 1 : -1})`, 'string');
        case 'toString': return this.explicitString(e.target);
        case 'strConcat': {
            // Diagnostic strings are evaluated even when an assertion succeeds.
            const part = (v: Expr) => v.type === STR && this.mode !== 'cache' ? expr(`StringValue(${v.code})`, 'string') : this.string(v);
            return binary(part(this.expression(e.left)), '+', part(this.expression(e.right)), 'string');
        }
        case 'numAdd': return this.numericBinary(this.expression(e.left), '+', this.expression(e.right));
        case 'arith': {
            const a = this.expression(e.left);
            if (e.op === 'neg') return expr(`-${operand(a, true)}`, a.type);
            const op = e.op === 'mul' ? '*' : e.op === 'sub' ? '-' : e.op === 'div' ? '/' : undefined;
            if (!op || !e.right) return this.unsupported(e);
            return this.numericBinary(a, op, this.expression(e.right));
        }
        case 'mathUnary': return expr(`${this.use('math')}.${cap(e.op)}(${this.args([e.arg], [FLOAT])})`, FLOAT);
        case 'parseFloat': {
            const name = this.temp('parsed');
            this.line(`${name}, _ := ${this.use('strconv')}.ParseFloat(${this.args([e.arg], ['string'])}, 64)`);
            return expr(name, FLOAT);
        }
        case 'numberIsInteger': return this.testType(this.expression(e.arg), 'integer');
        case 'typeCheck': {
            const result = this.testType(this.expression(e.target), e.check, e.className);
            return e.negated ? not(result) : result;
        }
        case 'dateNow': return expr(`${this.use('time')}.Now().UnixMilli()`, INT);
        case 'bytesLen': case 'strSlice': case 'arrSlice': case 'bytesSlice': case 'strGet': case 'arrSet': case 'arrIncludes':
        case 'arrIndexOf': case 'strTrim': case 'strEndsWith': case 'strPadStart': case 'strPadEnd': case 'arrPop': case 'arrShift':
        case 'arrReverse': case 'arrConcat': case 'dictDelete': case 'jsonParse': case 'jsonStringify': case 'mathBinary': case 'parseInt':
        case 'update': case 'truthy': case 'nullishCoalesce': case 'superCall': case 'lambda': return this.unsupported(e);
        default: return assertNever(e);
        }
    }
    private unsupported(e: IRExpr | IRStmt): never {
        throw new Error(`Unsupported Go test ${e.kind} in ${this.current?.name} at ${e.span?.file}:${e.span?.line}`);
    }
}
