// Rust tests have a different ABI from exchange implementations. In particular,
// REST base tests own a BaseCore, whereas method tests and the runner pass a
// snapshot (Value) to ExchangeOps and dispatch live calls through the registry.
import { assertNever, isArrayIRType, isDictIRType, isStringIRType, type IRClass, type IRExpr, type IRMethod, type IRModule, type IRStmt } from '../../types.js';
import { forEachIRChild } from '../../walk.js';
import { escapeRustString as quote, rustIdent, rustMethodIdent, rustSnakeCase, rustTypeName } from './types.js';

type Mode = 'base' | 'baseWs' | 'exchange' | 'main' | 'init';
type Call = Extract<IRExpr, { kind: 'methodCall' }>;
type Ty =
    | 'Value'
    | '&Value'
    | '&mut Value'
    | 'bool'
    | 'i64'
    | 'f64'
    | '&str'
    | 'String'
    | 'Option<bool>'
    | 'Option<i64>'
    | 'Option<String>'
    | 'Option<&str>'
    | 'Option<&Dict>'
    | 'Option<&List>'
    | 'Vec<Value>'
    | 'List'
    | 'Dict'
    | 'Bytes'
    | 'Exchange'
    | '&Exchange'
    | 'Cache'
    | 'Book'
    | 'Side'
    | 'CaughtError'
    | '()';
interface Expr { code: string; ty: Ty }
function expr(code: string, ty: Ty = 'Value'): Expr { return { code, ty }; }
function unwrapped(e: IRExpr): IRExpr {
    while (e.kind === 'paren' || e.kind === 'cast') e = e.expr;
    return e;
}
function isCopyTy(ty: Ty): boolean {
    return ty === 'bool' || ty === 'i64' || ty === 'f64' || ty === '&str' || ty === '&Value'
        || ty === '&Exchange' || ty === 'Option<bool>' || ty === 'Option<i64>'
        || ty === 'Option<&str>' || ty === 'Option<&Dict>' || ty === 'Option<&List>';
}
function isGuaranteedNonNullTy(ty: Ty): boolean {
    return ty === 'bool' || ty === 'i64' || ty === 'f64' || ty === '&str' || ty === 'String'
        || ty === 'Dict' || ty === 'List' || ty === 'Vec<Value>' || ty === 'Bytes';
}
function rustParamType(ty: Ty): string {
    switch (ty) {
    case 'Value': return 'Value';
    case '&Value': return '&Value';
    case '&mut Value': return '&mut Value';
    case 'bool': return 'bool';
    case 'i64': return 'i64';
    case 'f64': return 'f64';
    case '&str': return '&str';
    case 'Option<&str>': return 'Option<&str>';
    case 'Option<&Dict>': return 'Option<&ccxt::value::Dict>';
    case 'Option<&List>': return 'Option<&ccxt::value::List>';
    case 'Exchange': return 'ccxt::exchange::Exchange';
    case '&Exchange': return '&ccxt::exchange::Exchange';
    default: return 'Value';
    }
}
function rustFieldType(ty: Ty): string {
    switch (ty) {
    case 'bool': return 'bool';
    case '&str': return "&'static str";
    case 'String': return 'String';
    case 'List': return 'ccxt::value::List';
    case 'Vec<Value>': return 'Vec<Value>';
    default: return 'Value';
    }
}
function fixedArgs(fn: IRMethod): number {
    if (fn.name === 'varToString' && fn.params.length === 1) return 1;
    const first = fn.params.findIndex(p => p.defaultValue !== undefined || p.isOptional || p.isRest);
    return first < 0 ? fn.params.length : first;
}
function pack(args: string[], fixed?: number): string {
    if (fixed === undefined) return args.join(', ');
    return [...args.slice(0, fixed), `&[${args.slice(fixed).join(', ')}]`].join(', ');
}
function boxed({ code, ty }: Expr): string {
    switch (ty) {
    case 'Value': return code;
    case '&Value': case '&mut Value': return `(*${code}).clone()`;
    case 'bool': return `Value::Bool(${code})`;
    case 'i64': return `Value::Int(${code})`;
    case 'f64': return `Value::Float(${code})`;
    case '&str': return code.startsWith('"') ? `Value::Str(${code}.into())` : `Value::from(${code})`;
    case 'Option<bool>': return `${code}.map_or(Value::Null, Value::Bool)`;
    case 'Option<i64>': case 'Option<String>': case 'Option<&str>': case 'Option<&Dict>':
        return `Value::from(${code})`;
    case 'Option<&List>': return `${code}.map_or(Value::Null, Value::from)`;
    case 'Vec<Value>': return `Value::Array(${code})`;
    case 'List': return `Value::Arr(${code})`;
    case 'Dict': return `Value::Dict(${code})`;
    case 'Bytes': case 'String': case 'Cache': case 'Book': case 'Side': case 'CaughtError':
        return `Value::from(${code})`;
    case 'Exchange': case '&Exchange': return `${code}.to_value()`;
    case '()': throw new Error(`Void test call used as a value: ${code}`);
    default: return assertNever(ty);
    }
}
function testEntryPointName(fileName: string): string {
    const base = fileName.replace(/^.*\//, '').replace(/\.ts$/, '');
    const stem = base.replace(/^test\./, '');
    return 'test' + stem.charAt(0).toUpperCase() + stem.slice(1);
}

// Number of positional arguments before the optional slice in the Rust ABI.
// This is not the TS required-parameter count (e.g. sum and safe* readers).
const OPTIONAL: Readonly<Record<string, number>> = {
    check_required_credentials: 0, create_safe_dictionary: 0, is_json_encoded_object: 0,
    parse_precision: 0, sum: 0, uuid: 0, uuid16: 0, uuid22: 0,
    base16_to_binary: 1, base58_to_binary: 1, base64_to_binary: 1, binary_concat: 1,
    binary_length: 1, binary_to_base16: 1, binary_to_base58: 1, binary_to_base64: 1,
    binary_to_string: 1, deep_extend: 1, eth_get_address_from_private_key: 1,
    extend: 1, fetch2: 1, int_to_base16: 1, is_binary_message: 1, keysort: 1,
    number_to_be: 1, parse_date: 1, parse_number: 1, rawencode: 1,
    remove_repeated_elements_from_array: 1, sort: 1, string_to_base64: 1,
    string_to_binary: 1, strip: 1, urlencode: 1, urlencode_base64: 1, urlencode_nested: 1,
    ymd: 1, ymdhms: 1, yymmdd: 1, yyyymmdd: 1,
    array_slice: 2, group_by: 2, omit: 2, sort_by: 2,
    decimal_to_precision: 3, filter_by: 3, sort_by2: 3,
};
const FREE_OPTIONAL: Readonly<Record<string, number>> = {
    dump: 0, assert: 1, ioFileRead: 1, initExchange: 1, getExchangeProp: 2,
};
const LIVE = new Set(['load_markets', 'sign_in', 'set_leverage', 'set_margin_mode', 'set_position_mode', 'transfer']);
const LIVE_PREFIXES = ['fetch_', 'create_', 'cancel_', 'edit_', 'watch_', 'un_watch_'];
const EXCHANGE_FIELDS = new Set([
    'id', 'alias', 'hostname', 'api', 'urls', 'has', 'options', 'markets', 'currencies', 'symbols',
    'timeframes', 'features', 'last_request_url', 'last_request_body', 'last_request_headers',
]);
const ASYNC_HELPERS = new Set(['callMethod', 'callExchangeMethodDynamically', 'getTestFiles', 'close']);
const BOOL_HELPERS = new Set(['isSync', 'isWindows', 'isLinux', 'isAmd64', 'wsClientHasPendingFutures', 'isWsTestCompleted']);
// Free test_helpers functions whose first `_exchange: Value` parameter is ignored in Rust.
const UNUSED_EXCHANGE_ARG0 = new Set([
    'setExchangeProp', 'close', 'setupWsMockTransport', 'getWsSentMessages', 'injectWsMessage',
    'wsClientHasPendingFutures', 'markWsTestCompleted', 'isWsTestCompleted', 'rejectPendingWsFutures',
    'preloadWsMessages', 'wsHasQueuedMessages',
    'callMethod', 'callMethodSync', 'callExchangeMethodDynamicallySync',
]);
const BOOK = 'ccxt::pro::order_book::Book';
const SIDE = 'ccxt::pro::order_book::Side';
const SHARED = 'crate::tests_support::shared';
const DISPATCH = 'crate::live_dispatch';

// Shared borrowed ABI for the 24 cross-file Exchange/base validators (only called
// by transpiled exchange/exchange_ws tests, never by exchange/mod.rs call_test).
const VALIDATOR_PARAMS: Readonly<Record<string, readonly Ty[]>> = {
    testAccount:            ['&Value', 'Option<&Dict>', '&str', 'Option<&Dict>'],
    testBalance:            ['&Value', 'Option<&Dict>', '&str', 'Option<&Dict>'],
    testBorrowInterest:     ['&Value', 'Option<&Dict>', '&str', 'Option<&Dict>', 'Option<&str>', 'Option<&str>'],
    testBorrowRate:         ['&Value', 'Option<&Dict>', '&str', 'Option<&Dict>', 'Option<&str>'],
    testCurrency:           ['&Value', 'Option<&Dict>', '&str', 'Option<&Dict>'],
    testDepositWithdrawal:  ['&Value', 'Option<&Dict>', '&str', 'Option<&Dict>', 'Option<&str>', 'i64'],
    testFundingRateHistory: ['&Value', 'Option<&Dict>', '&str', 'Option<&Dict>', 'Option<&str>'],
    testLastPrice:          ['&Value', 'Option<&Dict>', '&str', 'Option<&Dict>', 'Option<&str>'],
    testLedgerEntry:        ['&Value', 'Option<&Dict>', '&str', 'Option<&Dict>', 'Option<&str>', 'i64'],
    testLeverageTier:       ['&Value', 'Option<&Dict>', '&str', 'Option<&Dict>'],
    testLiquidation:        ['&Value', 'Option<&Dict>', '&str', 'Option<&Dict>', 'Option<&str>'],
    testMarginMode:         ['&Value', 'Option<&Dict>', '&str', 'Option<&Dict>'],
    testMarginModification: ['&Value', 'Option<&Dict>', '&str', 'Option<&Dict>'],
    testMarket:             ['&Value', 'Option<&Dict>', '&str', 'Option<&Dict>'],
    testOHLCV:              ['&Value', 'Option<&Dict>', '&str', 'Option<&List>', 'Option<&str>', 'i64'],
    testOpenInterest:       ['&Value', 'Option<&Dict>', '&str', 'Option<&Dict>'],
    testOrder:              ['&Value', 'Option<&Dict>', '&str', 'Option<&Dict>', 'Option<&str>', 'i64'],
    testOrderBook:          ['&Value', 'Option<&Dict>', '&str', 'Option<&Dict>', 'Option<&str>'],
    testPosition:           ['&Value', 'Option<&Dict>', '&str', 'Option<&Dict>', 'Option<&str>', 'i64'],
    testStatus:             ['&Value', 'Option<&Dict>', '&str', 'Option<&Dict>', 'i64'],
    testTicker:             ['&Value', 'Option<&Dict>', '&str', 'Option<&Dict>', 'Option<&str>'],
    testTrade:              ['&Value', 'Option<&Dict>', '&str', 'Option<&Dict>', 'Option<&str>', 'i64', 'bool'],
    testTradingFee:         ['&Value', 'Option<&Dict>', '&str', 'Option<&str>', 'Option<&Dict>'],
    testTransfer:           ['&Value', 'Option<&Dict>', '&str', 'Option<&Dict>', 'Option<&str>'],
};

// BaseCore methods whose first parameter accepts `impl Into<Value>`.
const BASE_INTO_VALUE_ARG0 = new Set([
    'array_concat', 'binary_concat', 'binary_length', 'binary_to_base16', 'binary_to_base58',
    'binary_to_base64', 'binary_to_string', 'decode', 'deep_extend', 'is_binary_message',
    'to_array', 'urlencode_base64', 'hmac', 'hash',
]);
// BaseCore methods whose first parameter accepts `impl Rows`.
const BASE_ROWS_ARG0 = new Set(['array_slice', 'sort_by', 'sort_by2', 'index_by', 'group_by']);
// BaseCore methods whose first parameter accepts `impl EncodeOperand`.
const BASE_ENCODE_ARG0 = new Set(['urlencode', 'urlencode_nested', 'urlencode_with_array_repeat', 'rawencode', 'json']);
// Methods on both BaseCore and ExchangeOps whose first parameter accepts `impl ScalarArg`.
const SCALAR_ARG0 = new Set([
    'number_to_string', 'parse_to_int', 'parse_to_numeric', 'parse_number',
    'parse_timeframe', 'iso8601', 'decimal_to_precision',
]);
// BaseCore-only methods whose first parameter accepts `impl ScalarArg`.
const BASE_SCALAR_ARG0 = new Set(['base64_to_binary', 'encode', 'string_to_base64', 'parse8601']);
// Exchange methods (on Value/ExchangeOps) that require `&mut self`.
const MUT_VALUE_METHODS = new Set([
    'set_markets', 'extend_exchange_options', 'set_property', 'get_fetch_cache',
]);
// BaseCore methods that require `&mut self`.
const MUT_EXCHANGE_METHODS = new Set(['fetch2', 'set_sandbox_mode', 'handle_errors']);

function isLiveMethod(method: string): boolean {
    return LIVE.has(method) || LIVE_PREFIXES.some(prefix => method.startsWith(prefix));
}
function rootVarName(e: IRExpr): string | undefined {
    let cur = unwrapped(e);
    while (cur.kind === 'propGet' || cur.kind === 'dictGet' || cur.kind === 'arrGet') cur = unwrapped(cur.target);
    return cur.kind === 'varRef' ? cur.name : undefined;
}
function directVarName(e: IRExpr): string | undefined {
    const u = unwrapped(e);
    return u.kind === 'varRef' ? u.name : undefined;
}
function containsThisFieldRef(e: IRExpr): boolean {
    let found = false;
    const visit = (n: IRExpr | IRStmt): void => {
        if (found) return;
        if (n.kind === 'thisRef') { found = true; return; }
        forEachIRChild(n, visit);
    };
    visit(e);
    return found;
}
function collectVars(e: IRExpr, out: Set<string>): void {
    const visit = (n: IRExpr | IRStmt): void => {
        if (n.kind === 'varRef' && !n.cryptoAlgo && !n.isClassOrConst) out.add(n.name);
        forEachIRChild(n, visit);
    };
    visit(e);
}
function mentionsAnyVar(e: IRExpr, vars: ReadonlySet<string>): boolean {
    if (vars.size === 0) return false;
    let found = false;
    const visit = (n: IRExpr | IRStmt): void => {
        if (found) return;
        if (n.kind === 'varRef' && !n.cryptoAlgo && !n.isClassOrConst && vars.has(n.name)) { found = true; return; }
        forEachIRChild(n, visit);
    };
    visit(e);
    return found;
}
function nullPassthroughVar(e: IRExpr): IRExpr | undefined {
    const u = unwrapped(e);
    if (u.kind !== 'ternary') return undefined;
    const c = unwrapped(u.cond);
    let isNullCheck: boolean | undefined;
    let checkedVar: string | undefined;
    if (c.kind === 'compare' && (c.op === 'eq' || c.op === 'neq')) {
        const lu = unwrapped(c.left), ru = unwrapped(c.right);
        if (lu.kind === 'nullLit') { checkedVar = directVarName(ru); isNullCheck = c.op === 'eq'; }
        else if (ru.kind === 'nullLit') { checkedVar = directVarName(lu); isNullCheck = c.op === 'eq'; }
    } else if (c.kind === 'funcCall' && c.name === 'isNullValue' && c.args.length === 1) {
        checkedVar = directVarName(c.args[0]);
        isNullCheck = true;
    } else if (c.kind === 'typeCheck' && c.check === 'isNull') {
        checkedVar = directVarName(c.target);
        isNullCheck = !c.negated;
    }
    if (!checkedVar || isNullCheck === undefined) return undefined;
    if (isNullCheck && unwrapped(u.thenExpr).kind === 'nullLit' && directVarName(u.elseExpr) === checkedVar) return u.elseExpr;
    if (!isNullCheck && unwrapped(u.elseExpr).kind === 'nullLit' && directVarName(u.thenExpr) === checkedVar) return u.thenExpr;
    return undefined;
}
function isEmptyDictLit(e: IRExpr | undefined): boolean {
    if (!e) return false;
    const u = unwrapped(e);
    return u.kind === 'dictLit' && u.entries.length === 0;
}
function isEmptyArrayLit(e: IRExpr | undefined): boolean {
    if (!e) return false;
    const u = unwrapped(e);
    return u.kind === 'arrayLit' && u.elements.length === 0;
}
function isContainerInitExpr(e: IRExpr, mode: Mode): boolean {
    const u = unwrapped(e);
    if (u.kind === 'dictLit' || u.kind === 'arrayLit' || u.kind === 'dictKeys' || u.kind === 'dictValues' || u.kind === 'strSplit') {
        return true;
    }
    if (u.kind === 'funcCall' && u.name === 'ecdsa') return true;
    if (u.kind === 'methodCall') {
        if (u.receiver.kind === 'thisRef') {
            return mode === 'main' && u.method === 'getMarketsFromExchange';
        }
        const m = rustMethodIdent(u.method);
        if (m === 'safe_dict' && u.args.length === 3 && isEmptyDictLit(u.args[2])) return true;
        if (m === 'safe_list' && u.args.length === 3 && isEmptyArrayLit(u.args[2])) return true;
        if (['filter_by', 'array_slice', 'arrays_concat', 'parse_markets', 'sort', 'sort_by2'].includes(m)) return true;
        if (mode === 'base' && ['index_by', 'group_by', 'safe_balance', 'describe', 'safe_market', 'safe_position', 'safe_order', 'safe_trade', 'safe_ticker', 'merge_balance_account'].includes(m)) return true;
    }
    return false;
}
function hasMutExchangeCall(args: IRExpr[], exchangeName: string): boolean {
    let found = false;
    const visit = (n: IRExpr | IRStmt): void => {
        if (found) return;
        if (n.kind === 'methodCall' && directVarName(n.receiver) === exchangeName) {
            const m = rustMethodIdent(n.method);
            if (MUT_EXCHANGE_METHODS.has(m)) { found = true; return; }
        }
        forEachIRChild(n, visit);
    };
    for (const a of args) visit(a);
    return found;
}
function isProvablyStringListExpr(e: IRExpr): boolean {
    const u = unwrapped(e);
    if (u.kind === 'dictKeys' || u.kind === 'strSplit') return true;
    if (u.kind === 'arrayLit' && u.elements.length > 0 && u.elements.every(el => !el.spread && unwrapped(el.expr).kind === 'strLit')) {
        return true;
    }
    return false;
}

interface FnAnalysis {
    reassigned: Set<string>;
    assignCount: Map<string, number>;
    assignedInLoopOrTry: Set<string>;
    mutatedContainers: Set<string>;
    needsMutValue: Set<string>;
    copyReassignTy: Map<string, 'bool' | 'i64' | 'f64' | '&str' | 'Option<&str>' | 'String' | 'Option<String>'>;
    stringLists: Set<string>;
    stringOptLists: Set<string>;
    intOptLists: Set<string>;
    reassignedDicts: Set<string>;
    pinnedLocals: Set<string>;
    lastUseNodes: Set<IRExpr>;
    ownedReassignParams: Map<string, 'Dict' | 'Value'>;
    deadInitDecls: Set<IRStmt>;
    borrowSelfFieldDecls: Set<IRStmt>;
}

export class RustTestPrinter {
    private functions = new Map<string, IRMethod>();
    private vars = new Map<string, Ty>();
    private fields = new Map<string, Ty>();
    private mutSelfMethods = new Set<string>();
    private internalParamTys = new Map<string, Ty[]>();
    private analysis!: FnAnalysis;
    private tempCounter = 0;
    private lines: string[] = [];
    private level = 0;
    private returnsValue = false;
    private returnTy: 'Value' | 'Option<String>' | 'Dict' | '()' = '()';
    private boundary?: { async: boolean; returns: boolean };
    private skipStart = -1;
    private skipEnd = -1;

    constructor(private readonly mode: Mode, private readonly source: string) {}

    print(mod: IRModule, validFns?: ReadonlySet<string>): string {
        this.lines = [];
        if (this.mode === 'init') {
            const init = mod.functions.find(fn => fn.name === 'baseTestsInit');
            if (!init || !validFns) throw new Error(`Missing base test aggregator: ${mod.fileName}`);
            this.open('pub async fn baseTestsInit()');
            for (const stmt of init.body) {
                if (stmt.kind !== 'exprStmt') continue;
                const call = stmt.expr.kind === 'awaitExpr' ? stmt.expr.expr : stmt.expr;
                if (call.kind === 'funcCall' && validFns.has(call.name)) {
                    const async = stmt.expr.kind === 'awaitExpr' || call.calleeSig?.isAsync;
                    this.line(`${rustIdent(call.name)}()${async ? '.await' : ''};`);
                }
            }
            this.close();
        } else if (this.mode === 'main') {
            const cls = mod.classes.find(c => c.name === 'testMainClass');
            if (!cls) throw new Error(`Missing testMainClass: ${mod.fileName}`);
            this.printClass(cls);
        } else {
            if (mod.fileName.endsWith('/test.setMarketsFromExchange.ts')) {
                this.skipStart = this.source.indexOf('// @SKIP_START_GO');
                this.skipEnd = this.source.indexOf('// @SKIP_END_GO', this.skipStart);
            }
            this.functions = new Map(mod.functions.map(fn => [fn.name, fn]));
            this.computeModuleParamTys(mod.functions, mod.fileName);
            for (const fn of mod.functions) this.printFunction(fn);
        }
        return this.lines.join('\n') + '\n';
    }

    private isSkipped(stmt: IRStmt): boolean {
        return this.skipStart >= 0 && !!stmt.span && stmt.span.end > this.skipStart && stmt.span.end <= this.skipEnd;
    }

    private computeClassMeta(cls: IRClass): void {
        this.fields.clear();
        this.mutSelfMethods.clear();
        this.internalParamTys.clear();

        const fieldWrites = new Map<string, IRExpr[]>();
        const fieldMutated = new Set<string>();
        const directMutSelf = new Set<string>();
        const selfCalls = new Map<string, Set<string>>();

        for (const method of cls.methods) {
            const calls = new Set<string>();
            selfCalls.set(method.name, calls);
            const visit = (n: IRExpr | IRStmt): void => {
                if (n.kind === 'assign' || n.kind === 'compoundAssign') {
                    const t = unwrapped(n.target);
                    if (t.kind === 'propGet' && t.target.kind === 'thisRef') {
                        directMutSelf.add(method.name);
                        const list = fieldWrites.get(t.prop) ?? [];
                        list.push(n.value);
                        fieldWrites.set(t.prop, list);
                        if (n.kind === 'compoundAssign') fieldMutated.add(t.prop);
                    }
                } else if (n.kind === 'propSet' || n.kind === 'dictSet' || n.kind === 'arrSet' || n.kind === 'arrPush') {
                    let t = unwrapped(n.target);
                    while (t.kind === 'propGet' && t.target.kind !== 'thisRef' || t.kind === 'dictGet' || t.kind === 'arrGet') {
                        t = unwrapped(t.target);
                    }
                    if (t.kind === 'propGet' && t.target.kind === 'thisRef') {
                        directMutSelf.add(method.name);
                        fieldMutated.add(t.prop);
                    } else if (n.kind === 'propSet' && n.target.kind === 'thisRef') {
                        directMutSelf.add(method.name);
                        const list = fieldWrites.get(n.prop) ?? [];
                        list.push(n.value);
                        fieldWrites.set(n.prop, list);
                    }
                } else if (n.kind === 'methodCall' && n.receiver.kind === 'thisRef') {
                    calls.add(n.method);
                    if (n.method === 'testRequestStatically' || n.method === 'testResponseStatically') {
                        directMutSelf.add(method.name);
                    }
                }
                forEachIRChild(n, visit);
            };
            for (const s of method.body) visit(s);
        }

        for (const m of directMutSelf) this.mutSelfMethods.add(m);
        let changed = true;
        while (changed) {
            changed = false;
            for (const [m, cs] of selfCalls) {
                if (this.mutSelfMethods.has(m)) continue;
                for (const c of cs) {
                    if (this.mutSelfMethods.has(c)) {
                        this.mutSelfMethods.add(m);
                        changed = true;
                        break;
                    }
                }
            }
        }

        for (const field of cls.properties) {
            const writes = fieldWrites.get(field.name) ?? [];
            if (field.initializer?.kind === 'boolLit' && !fieldMutated.has(field.name) &&
                writes.every(w => this.isBoolLikeExpr(w))) {
                this.fields.set(field.name, 'bool');
            } else if (field.initializer?.kind === 'strLit' && writes.length === 0 && !fieldMutated.has(field.name)) {
                this.fields.set(field.name, '&str');
            } else if (field.initializer?.kind === 'strLit' && !fieldMutated.has(field.name) &&
                writes.every(w => this.isStrFieldWrite(w))) {
                this.fields.set(field.name, 'String');
            } else if (field.initializer?.kind === 'arrayLit' && writes.length === 0) {
                this.fields.set(field.name, 'List');
            } else {
                this.fields.set(field.name, 'Value');
            }
        }

        this.computeModuleParamTys(cls.methods, '');
    }

    private isStrFieldWrite(e: IRExpr): boolean {
        const u = unwrapped(e);
        if (u.kind === 'strLit') return true;
        if (u.kind === 'funcCall' && (u.name === 'getLang' || u.name === 'getExt')) return true;
        return false;
    }

    private isBoolLikeExpr(e: IRExpr): boolean {
        const u = unwrapped(e);
        if (u.kind === 'boolLit' || u.kind === 'logical' || u.kind === 'compare' || u.kind === 'typeCheck'
            || u.kind === 'truthy' || u.kind === 'dictHasKey' || u.kind === 'strIncludes'
            || u.kind === 'strStartsWith' || u.kind === 'strEndsWith' || u.kind === 'arrIncludes') {
            return true;
        }
        if (u.kind === 'funcCall' && (u.name === 'getCliArgValue' || u.name === 'isNullValue' || BOOL_HELPERS.has(u.name))) {
            return true;
        }
        if (u.kind === 'methodCall' && (rustMethodIdent(u.method) === 'in_array' || rustMethodIdent(u.method) === 'is_dictionary')) {
            return true;
        }
        return false;
    }

    private computeModuleParamTys(fns: IRMethod[], fileName: string): void {
        this.internalParamTys.clear();
        const mutated = new Map<string, Set<string>>();
        const reassigned = new Map<string, Set<string>>();
        const usedAsExchange = new Map<string, Set<string>>();
        for (const fn of fns) {
            const m = new Set<string>();
            const r = new Set<string>();
            const ex = new Set<string>();
            this.collectMutatedVars(fn.body, m, r, new Set(), ex);
            mutated.set(fn.name, m);
            reassigned.set(fn.name, r);
            usedAsExchange.set(fn.name, ex);
        }
        let changed = true;
        while (changed) {
            changed = false;
            for (const fn of fns) {
                const m = mutated.get(fn.name)!;
                const pNames = new Set(fn.params.slice(0, fixedArgs(fn)).map(p => p.name));
                const visit = (n: IRExpr | IRStmt): void => {
                    if ((n.kind === 'funcCall' || (n.kind === 'methodCall' && n.receiver.kind === 'thisRef'))) {
                        const calleeName = n.kind === 'funcCall' ? n.name : n.method;
                        const callee = this.functions.get(calleeName);
                        const calleeMut = mutated.get(calleeName);
                        if (callee && calleeMut) {
                            const req = fixedArgs(callee);
                            for (let i = 0; i < Math.min(req, n.args.length); i++) {
                                const vn = directVarName(n.args[i]);
                                if (vn && pNames.has(vn) && calleeMut.has(callee.params[i].name) && !m.has(vn)) {
                                    m.add(vn);
                                    changed = true;
                                }
                            }
                        }
                    }
                    forEachIRChild(n, visit);
                };
                for (const s of fn.body) visit(s);
            }
        }

        // Track call-site argument shapes in base tests (e.g. `networksMap: Dict` in test.networkMethods.ts).
        const callArgExprs = new Map<string, IRExpr[][]>();
        for (const fn of fns) {
            const visit = (n: IRExpr | IRStmt): void => {
                if (n.kind === 'funcCall' || (n.kind === 'methodCall' && n.receiver.kind === 'thisRef')) {
                    const calleeName = n.kind === 'funcCall' ? n.name : n.method;
                    if (this.functions.has(calleeName)) {
                        const list = callArgExprs.get(calleeName) ?? [];
                        list.push(n.args);
                        callArgExprs.set(calleeName, list);
                    }
                }
                forEachIRChild(n, visit);
            };
            for (const s of fn.body) visit(s);
        }
        const dictVarsInModule = new Set<string>();
        for (const fn of fns) {
            const scan = (stmts: IRStmt[]): void => {
                for (const s of stmts) {
                    if (s.kind === 'varDecl' && s.init && unwrapped(s.init).kind === 'dictLit') dictVarsInModule.add(s.name);
                    else if (s.kind === 'ifStmt') { scan(s.thenBody); if (s.elseBody) scan(s.elseBody); }
                    else if (s.kind === 'forRange' || s.kind === 'forIn' || s.kind === 'forOf' || s.kind === 'whileStmt' || s.kind === 'blockStmt') scan(s.body);
                    else if (s.kind === 'tryStmt') { scan(s.tryBody); if (s.catchBody) scan(s.catchBody); if (s.finallyBody) scan(s.finallyBody); }
                }
            };
            scan(fn.body);
        }

        // Identify the single external entry point for exchange/base files.
        let externalEntryName: string | undefined;
        if (this.mode === 'exchange') {
            const expected = testEntryPointName(fileName);
            const entryFn = fns.find(f => f.name === expected) ?? fns.find(f => f.name.startsWith('test'));
            externalEntryName = entryFn?.name;
        }

        for (const fn of fns) {
            if (this.mode === 'exchange' && VALIDATOR_PARAMS[fn.name]) {
                this.internalParamTys.set(fn.name, [...VALIDATOR_PARAMS[fn.name]]);
                continue;
            }
            const isExternal = this.mode === 'main' ? fn.name === 'init'
                : this.mode === 'exchange' ? fn.name === externalEntryName
                : fn.params.length === 0;
            if (isExternal) continue;
            const req = fixedArgs(fn);
            const fnMut = mutated.get(fn.name)!;
            const fnReassigned = reassigned.get(fn.name)!;
            const fnEx = usedAsExchange.get(fn.name)!;
            const sites = callArgExprs.get(fn.name) ?? [];
            const tys: Ty[] = [];
            const mutParamIndices = new Set<number>();
            for (let i = 0; i < req; i++) {
                if (fnMut.has(fn.params[i].name)) mutParamIndices.add(i);
            }
            const isSingleTopLevelReassign = (pName: string): boolean => {
                let count = 0;
                let bad = false;
                const scan = (stmts: IRStmt[], inLoopOrTry: boolean): void => {
                    for (const s of stmts) {
                        if (this.isSkipped(s)) continue;
                        if (s.kind === 'assign' || s.kind === 'compoundAssign') {
                            if (directVarName(s.target) === pName) {
                                count++;
                                if (inLoopOrTry || s.kind === 'compoundAssign') bad = true;
                            }
                        } else if (s.kind === 'ifStmt') {
                            scan(s.thenBody, inLoopOrTry);
                            if (s.elseBody) scan(s.elseBody, inLoopOrTry);
                        } else if (s.kind === 'forRange' || s.kind === 'forIn' || s.kind === 'forOf' || s.kind === 'whileStmt') {
                            scan(s.body, true);
                        } else if (s.kind === 'tryStmt') {
                            scan(s.tryBody, true);
                            if (s.catchBody) scan(s.catchBody, inLoopOrTry);
                            if (s.finallyBody) scan(s.finallyBody, inLoopOrTry);
                        } else if (s.kind === 'blockStmt') {
                            scan(s.body, inLoopOrTry);
                        }
                    }
                };
                scan(fn.body, false);
                return count === 1 && !bad;
            };
            for (let i = 0; i < req; i++) {
                const p = fn.params[i];
                if (fnMut.has(p.name)) {
                    const noMutAlias = sites.every(a => {
                        const vn = a[i] ? directVarName(a[i]) : undefined;
                        if (!vn) return false;
                        for (const j of mutParamIndices) {
                            if (j !== i && a[j] && directVarName(a[j]) === vn) return false;
                        }
                        return true;
                    });
                    if ((this.mode === 'main' || this.mode === 'exchange') && !fnReassigned.has(p.name)
                        && sites.length > 0 && noMutAlias) {
                        tys.push('&mut Value');
                    } else {
                        tys.push(this.mode === 'base' && p.name === 'exchange' ? 'Exchange' : 'Value');
                    }
                    continue;
                }
                if (fnReassigned.has(p.name)) {
                    if ((this.mode === 'main' || this.mode === 'exchange') && isSingleTopLevelReassign(p.name)) {
                        if (isDictIRType(p.type) && p.name !== 'exchange' && !fnEx.has(p.name)) {
                            tys.push('Option<&Dict>');
                            continue;
                        }
                        if (!isStringIRType(p.type) && !isArrayIRType(p.type)
                            && p.type.kind !== 'bool' && p.type.kind !== 'int' && p.type.kind !== 'float') {
                            tys.push('&Value');
                            continue;
                        }
                    }
                    tys.push(this.mode === 'base' && p.name === 'exchange' ? 'Exchange' : 'Value');
                    continue;
                }
                if (this.mode === 'base' && p.name === 'exchange') {
                    tys.push('&Exchange');
                } else if (p.type.kind === 'bool') {
                    tys.push('bool');
                } else if (p.type.kind === 'int') {
                    tys.push('i64');
                } else if (p.type.kind === 'float') {
                    tys.push('f64');
                } else if (isStringIRType(p.type)) {
                    tys.push('Option<&str>');
                } else if (this.mode === 'main' && (fn.name === 'initInner' || fn.name === 'checkIfSpecificTestIsChosen'
                    || (fn.name === 'testSafe' && p.name === 'methodName')
                    || (fn.name === 'startTest' && p.name === 'symbolArgv')
                    || (fn.name === 'testPredictionCreateCancelOrder' && p.name === 'outcome')
                    || (fn.name === 'cancelPredictionOrder' && (p.name === 'orderId' || p.name === 'outcome')))) {
                    tys.push('Option<&str>');
                } else if (this.mode === 'main' && fn.name === 'runPublicTests' && p.name === 'symbols') {
                    tys.push('Option<&List>');
                } else if (isDictIRType(p.type) && p.name !== 'exchange' && !fnEx.has(p.name)) {
                    tys.push('Option<&Dict>');
                } else if (isArrayIRType(p.type) && p.name !== 'exchange' && !fnEx.has(p.name)) {
                    tys.push('Option<&List>');
                } else if (this.mode === 'base' && sites.length > 0 && sites.every(a => {
                    const arg = a[i] ? unwrapped(a[i]) : undefined;
                    return arg && (arg.kind === 'dictLit' || (arg.kind === 'varRef' && dictVarsInModule.has(arg.name)));
                })) {
                    tys.push('Option<&Dict>');
                } else {
                    tys.push('&Value');
                }
            }
            this.internalParamTys.set(fn.name, tys);
        }
    }

    private collectMutatedVars(
        stmts: IRStmt[],
        mutated: Set<string>,
        reassigned: Set<string>,
        needsMutValue: Set<string>,
        usedAsExchange?: Set<string>,
    ): void {
        const visit = (n: IRExpr | IRStmt): void => {
            if (n.kind === 'assign' || n.kind === 'compoundAssign') {
                const vn = directVarName(n.target);
                if (vn) { reassigned.add(vn); }
            } else if (n.kind === 'propSet' || n.kind === 'dictSet' || n.kind === 'arrSet' || n.kind === 'arrPush') {
                const rn = rootVarName(n.target);
                if (rn) mutated.add(rn);
            } else if (n.kind === 'funcCall') {
                if (n.name === 'callExchangeMethodDynamically' || n.name === 'setFetchResponse' || n.name === 'setFetchResponseByUrl') {
                    const vn = n.args[0] ? directVarName(n.args[0]) : undefined;
                    if (vn) { mutated.add(vn); needsMutValue.add(vn); usedAsExchange?.add(vn); }
                }
                const spec = this.internalParamTys.get(n.name);
                if (spec) {
                    for (let i = 0; i < Math.min(spec.length, n.args.length); i++) {
                        if (spec[i] === '&mut Value') {
                            const vn = directVarName(n.args[i]);
                            if (vn) { mutated.add(vn); needsMutValue.add(vn); usedAsExchange?.add(vn); }
                        }
                    }
                }
            } else if (n.kind === 'methodCall') {
                const method = rustMethodIdent(n.method);
                if (n.receiver.kind === 'thisRef') {
                    const spec = this.internalParamTys.get(n.method);
                    if (spec) {
                        for (let i = 0; i < Math.min(spec.length, n.args.length); i++) {
                            if (spec[i] === '&mut Value') {
                                const vn = directVarName(n.args[i]);
                                if (vn) { mutated.add(vn); needsMutValue.add(vn); usedAsExchange?.add(vn); }
                            }
                        }
                    }
                } else {
                    const vn = directVarName(n.receiver);
                    if (vn) {
                        if (this.mode === 'base') {
                            if (MUT_EXCHANGE_METHODS.has(method)) mutated.add(vn);
                        } else {
                            usedAsExchange?.add(vn);
                            if (isLiveMethod(method) || MUT_VALUE_METHODS.has(method)) {
                                mutated.add(vn);
                                needsMutValue.add(vn);
                            }
                        }
                        if (method === 'inject_ws_messages' && n.args[0]) {
                            const ex = directVarName(n.args[0]);
                            if (ex) { mutated.add(ex); needsMutValue.add(ex); usedAsExchange?.add(ex); }
                        }
                        if (['store', 'store_array', 'update', 'reset', 'limit', 'append', 'get_limit'].includes(method)) {
                            mutated.add(vn);
                        }
                    }
                }
            }
            forEachIRChild(n, visit);
        };
        for (const s of stmts) {
            if (!this.isSkipped(s)) visit(s);
        }
    }

    private inferStaticTy(
        e: IRExpr,
        known: Map<string, 'bool' | 'i64' | 'f64' | '&str' | 'String' | 'Option<String>' | 'Option<&str>'>,
        stringLists?: ReadonlySet<string>,
        stringOptLists?: ReadonlySet<string>,
    ): 'bool' | 'i64' | 'f64' | '&str' | 'String' | 'Option<String>' | 'Option<&str>' | 'null' | undefined {
        const u = unwrapped(e);
        switch (u.kind) {
        case 'nullLit': return 'null';
        case 'boolLit': case 'logical': case 'compare': case 'typeCheck': case 'truthy':
        case 'dictHasKey': case 'strIncludes': case 'strStartsWith': case 'strEndsWith': case 'arrIncludes':
            return 'bool';
        case 'intLit': case 'dateNow': case 'arrLen': case 'strLen': case 'dictLen': case 'bytesLen':
        case 'strIndexOf': case 'arrIndexOf':
            return 'i64';
        case 'floatLit': case 'parseFloat':
            return 'f64';
        case 'strLit':
            return '&str';
        case 'strConcat': case 'strReplace': case 'strReplaceAll': case 'toString': case 'arrJoin':
            return 'String';
        case 'varRef':
            if (u.cryptoAlgo) return '&str';
            if (u.isClassOrConst) return 'i64';
            return known.get(u.name);
        case 'arrGet': {
            const tgt = directVarName(u.target);
            if (tgt && (stringLists?.has(tgt) || stringOptLists?.has(tgt))) return 'Option<&str>';
            return undefined;
        }
        case 'ternary': {
            const tt = this.inferStaticTy(u.thenExpr, known, stringLists, stringOptLists);
            const et = this.inferStaticTy(u.elseExpr, known, stringLists, stringOptLists);
            if (tt && tt === et && tt !== 'null') return tt;
            return undefined;
        }
        case 'propGet':
            if (u.target.kind === 'thisRef') {
                const fty = this.fields.get(u.prop);
                if (fty === 'bool' || fty === '&str' || fty === 'String') return fty;
            }
            return undefined;
        case 'funcCall':
            if (u.name === 'isNullValue' || BOOL_HELPERS.has(u.name)) return 'bool';
            if (u.name === 'crc32') return 'i64';
            if (u.name === 'exceptionMessage' || u.name === 'hash' || u.name === 'eddsa' || u.name === 'rsa' || u.name === 'totp' || u.name === 'jwt') return 'String';
            return undefined;
        case 'methodCall': {
            if (u.receiver.kind === 'thisRef' && this.mode === 'main' && u.method === 'getExchangeCode') {
                return 'Option<String>';
            }
            const m = rustMethodIdent(u.method);
            if (u.receiver.kind === 'varRef' && u.receiver.name === 'testSharedMethods') {
                if (m === 'is_temporary_failure' || m === 'ticker_exception_needs_ohlcv') return 'bool';
                return undefined;
            }
            if (m === 'is_dictionary' || m === 'in_array' || m === 'is_json_encoded_object') return 'bool';
            if (['binary_length', 'incrementing_nonce', 'milliseconds', 'microseconds', 'seconds', 'precision_from_string', 'parse_timeframe'].includes(m)) {
                return 'i64';
            }
            if (m === 'safe_string' && (u.args.length === 2 || (u.args.length === 3 && (unwrapped(u.args[2]).kind === 'strLit' || unwrapped(u.args[2]).kind === 'nullLit')))) {
                return 'Option<String>';
            }
            if (m === 'number_to_string' || m === 'omit_zero') return 'Option<String>';
            if (['binary_to_base16', 'binary_to_base58', 'binary_to_base64', 'binary_to_string',
                'capitalize', 'eth_get_address_from_private_key', 'implode_params', 'int_to_base16',
                'rawencode', 'string_to_base64', 'urlencode', 'urlencode_nested',
                'urlencode_with_array_repeat', 'uuid', 'uuid16', 'uuid22'].includes(m)) {
                return 'String';
            }
            return undefined;
        }
        case 'numAdd': case 'arith': {
            const op = u.kind === 'arith' ? u.op : 'numAdd';
            const lt = this.inferStaticTy(u.left, known, stringLists, stringOptLists);
            if (op === 'neg' || op === 'pos') return lt === 'i64' || lt === 'f64' ? lt : undefined;
            const rt = u.right ? this.inferStaticTy(u.right, known, stringLists, stringOptLists) : undefined;
            if (lt === 'i64' && rt === 'i64' && op !== 'div') return 'i64';
            if ((lt === 'i64' || lt === 'f64') && (rt === 'i64' || rt === 'f64')) return 'f64';
            return undefined;
        }
        default: return undefined;
        }
    }

    private analyzeFunction(fn: IRMethod, paramTys: Map<string, Ty>, isExternalExchange = false): FnAnalysis {
        const reassigned = new Set<string>();
        const assignCount = new Map<string, number>();
        const assignedInLoopOrTry = new Set<string>();
        const mutatedContainers = new Set<string>();
        const needsMutValue = new Set<string>();
        const stringLists = new Set<string>();
        const intOptLists = new Set<string>();
        const reassignedDicts = new Set<string>();
        const pinnedLocals = new Set<string>();
        const lastUseNodes = new Set<IRExpr>();
        const ownedReassignParams = new Map<string, 'Dict' | 'Value'>();
        const deadInitDecls = new Set<IRStmt>();
        const borrowSelfFieldDecls = new Set<IRStmt>();

        this.collectMutatedVars(fn.body, mutatedContainers, reassigned, needsMutValue);

        const effectiveParamTys = new Map<string, Ty>(paramTys);
        if (isExternalExchange) {
            const required = fixedArgs(fn);
            for (let i = 0; i < required; i++) {
                const p = fn.params[i];
                if (p.name === 'exchange' || reassigned.has(p.name) || mutatedContainers.has(p.name) || needsMutValue.has(p.name)) continue;
                if (p.name === 'skippedProperties' && isDictIRType(p.type)) effectiveParamTys.set(p.name, 'Option<&Dict>');
                else if (isStringIRType(p.type)) effectiveParamTys.set(p.name, 'Option<&str>');
                else if (isArrayIRType(p.type)) effectiveParamTys.set(p.name, 'Option<&List>');
            }
        }

        const varInits = new Map<string, IRExpr | undefined>();
        const varWrites = new Map<string, IRExpr[]>();
        const varDeclaredTy = new Map<string, string>();
        const topLevelDecls = new Set<string>();
        const destructContainerLocals = new Set<string>();
        for (const s of fn.body) {
            if (s.kind === 'varDecl') topLevelDecls.add(s.name);
        }
        const scanAssigns = (stmts: IRStmt[], inLoopOrTry: boolean): void => {
            for (const s of stmts) {
                if (this.isSkipped(s)) continue;
                switch (s.kind) {
                case 'varDecl':
                    varInits.set(s.name, s.init);
                    if (s.varType.kind === 'class') varDeclaredTy.set(s.name, s.varType.name);
                    break;
                case 'arrayDestructure': {
                    const m = s.init.kind === 'methodCall' ? rustMethodIdent(s.init.method) : '';
                    if (['handle_market_type_and_params', 'handle_margin_mode_and_params', 'handle_option_bool_and_params', 'handle_option_string_and_params'].includes(m)) {
                        const t1 = s.targets[1];
                        if (t1 && !reassigned.has(t1.name) && !needsMutValue.has(t1.name)) destructContainerLocals.add(t1.name);
                    }
                    break;
                }
                case 'assign': {
                    const vn = directVarName(s.target);
                    if (vn) {
                        assignCount.set(vn, (assignCount.get(vn) ?? 0) + 1);
                        if (inLoopOrTry) assignedInLoopOrTry.add(vn);
                        const list = varWrites.get(vn) ?? [];
                        list.push(s.value);
                        varWrites.set(vn, list);
                    }
                    break;
                }
                case 'compoundAssign': {
                    const vn = directVarName(s.target);
                    if (vn) {
                        assignCount.set(vn, (assignCount.get(vn) ?? 0) + 1);
                        if (inLoopOrTry) assignedInLoopOrTry.add(vn);
                        const synth: IRExpr = s.op === 'strConcat' || s.op === 'numAdd'
                            ? { kind: s.op, left: s.target, right: s.value, type: s.target.type }
                            : { kind: 'arith', op: s.op, left: s.target, right: s.value, type: s.target.type };
                        const list = varWrites.get(vn) ?? [];
                        list.push(synth);
                        varWrites.set(vn, list);
                    }
                    break;
                }
                case 'ifStmt':
                    scanAssigns(s.thenBody, inLoopOrTry);
                    if (s.elseBody) scanAssigns(s.elseBody, inLoopOrTry);
                    break;
                case 'forRange': case 'forIn': case 'forOf': case 'whileStmt':
                    scanAssigns(s.body, true);
                    break;
                case 'tryStmt':
                    scanAssigns(s.tryBody, true);
                    if (s.catchBody) scanAssigns(s.catchBody, inLoopOrTry);
                    if (s.finallyBody) scanAssigns(s.finallyBody, inLoopOrTry);
                    break;
                case 'blockStmt':
                    scanAssigns(s.body, inLoopOrTry);
                    break;
                }
            }
        };
        scanAssigns(fn.body, false);

        for (const [pName, pTy] of effectiveParamTys) {
            if ((pTy === 'Option<&Dict>' || pTy === '&Value') && reassigned.has(pName) && !mutatedContainers.has(pName)) {
                if (assignCount.get(pName) === 1 && !assignedInLoopOrTry.has(pName)) {
                    ownedReassignParams.set(pName, pTy === 'Option<&Dict>' ? 'Dict' : 'Value');
                }
            }
        }

        // Identify non-reassigned, non-mutated provably-all-string List locals and Option<&List> string params.
        for (const [name, init] of varInits) {
            if (init && !reassigned.has(name) && !mutatedContainers.has(name) && !needsMutValue.has(name) && isProvablyStringListExpr(init)) {
                stringLists.add(name);
            }
        }
        const stringOptLists = new Set<string>();
        for (const p of fn.params.slice(0, fixedArgs(fn))) {
            if (effectiveParamTys.get(p.name) === 'Option<&List>') {
                const t = p.type.kind === 'nullable' ? p.type.inner : p.type;
                if (t.kind === 'array' && isStringIRType(t.elem)) stringOptLists.add(p.name);
            }
        }
        // Track locals that are always Dict even across reassignments (e.g. `let tests = {...}; if (...) { tests = {...}; }`).
        for (const [name, init] of varInits) {
            if (init && reassigned.has(name) && !needsMutValue.has(name) && unwrapped(init).kind === 'dictLit') {
                const writes = varWrites.get(name) ?? [];
                if (writes.length > 0 && writes.every(w => unwrapped(w).kind === 'dictLit')) {
                    reassignedDicts.add(name);
                }
            }
        }
        // Track locals that will hold container types (List/Dict/Vec<Value>) so scanBorrows only pins real borrows.
        const containerLocals = new Set<string>([...destructContainerLocals, ...reassignedDicts]);
        for (const [name, init] of varInits) {
            if (init && !reassigned.has(name) && !needsMutValue.has(name) && isContainerInitExpr(init, this.mode)) {
                containerLocals.add(name);
            }
        }

        // Detect read-only `let x = self.field;` in TestMainClass where no later stmt writes self.field or calls self.*.
        if (this.mode === 'main') {
            const hasThisCall = (st: IRStmt): boolean => {
                let found = false;
                const v = (n: IRExpr | IRStmt): void => {
                    if (found) return;
                    if (n.kind === 'methodCall' && n.receiver.kind === 'thisRef') { found = true; return; }
                    forEachIRChild(n, v);
                };
                v(st);
                return found;
            };
            const writesThisField = (st: IRStmt, prop: string): boolean => {
                let found = false;
                const v = (n: IRExpr | IRStmt): void => {
                    if (found) return;
                    if (n.kind === 'propSet' && n.target.kind === 'thisRef' && n.prop === prop) { found = true; return; }
                    if (n.kind === 'propSet' || n.kind === 'dictSet' || n.kind === 'arrSet' || n.kind === 'arrPush') {
                        let t = unwrapped(n.target);
                        while (t.kind === 'propGet' && t.target.kind !== 'thisRef' || t.kind === 'dictGet' || t.kind === 'arrGet') {
                            t = unwrapped(t.target);
                        }
                        if (t.kind === 'propGet' && t.target.kind === 'thisRef' && t.prop === prop) { found = true; return; }
                    }
                    if (n.kind === 'assign' && n.target.kind === 'propGet' && n.target.target.kind === 'thisRef' && n.target.prop === prop) { found = true; return; }
                    forEachIRChild(n, v);
                };
                v(st);
                return found;
            };
            for (let i = 0; i < fn.body.length; i++) {
                const s = fn.body[i];
                if (s.kind === 'varDecl' && s.init && !reassigned.has(s.name) && !mutatedContainers.has(s.name) && !needsMutValue.has(s.name)) {
                    const u = unwrapped(s.init);
                    if (u.kind === 'propGet' && u.target.kind === 'thisRef' && this.fields.get(u.prop) === 'Value') {
                        const tail = fn.body.slice(i + 1);
                        if (tail.every(t => !hasThisCall(t) && !writesThisField(t, u.prop))) {
                            borrowSelfFieldDecls.add(s);
                        }
                    }
                }
            }
        }

        // Infer reassigned locals that stay a single scalar / Option<&str> / String / Option<String> type.
        type StaticTy = 'bool' | 'i64' | 'f64' | '&str' | 'String' | 'Option<String>' | 'Option<&str>';
        const copyReassignTy = new Map<string, 'bool' | 'i64' | 'f64' | '&str' | 'Option<&str>' | 'String' | 'Option<String>'>();
        const known = new Map<string, StaticTy>();
        for (const [pName, pTy] of effectiveParamTys) {
            if (pTy === 'bool' || pTy === 'i64' || pTy === 'f64' || pTy === '&str' || pTy === 'Option<&str>') known.set(pName, pTy);
        }
        const isStrLike = (t: StaticTy | 'null' | undefined): boolean => t === '&str' || t === 'String';
        const isOptBorrowedStr = (t: StaticTy | 'null' | undefined): boolean => t === 'null' || t === '&str' || t === 'Option<&str>';
        const isOptStrLike = (t: StaticTy | 'null' | undefined): boolean => t === 'null' || t === '&str' || t === 'String' || t === 'Option<String>' || t === 'Option<&str>';
        const safeBorrowedExpr = (ex: IRExpr): boolean => {
            const u = unwrapped(ex);
            if (u.kind === 'nullLit' || u.kind === 'strLit') return true;
            if (u.kind === 'varRef') {
                if (u.cryptoAlgo) return true;
                return effectiveParamTys.has(u.name) || (topLevelDecls.has(u.name) && !reassigned.has(u.name) && !mutatedContainers.has(u.name));
            }
            if (u.kind === 'arrGet') {
                const tgt = directVarName(u.target);
                return !!tgt && !reassigned.has(tgt) && !mutatedContainers.has(tgt) && (effectiveParamTys.has(tgt) || topLevelDecls.has(tgt));
            }
            if (u.kind === 'ternary') return safeBorrowedExpr(u.thenExpr) && safeBorrowedExpr(u.elseExpr);
            return false;
        };
        const safeBorrowedTargets = (exprs: IRExpr[]): boolean => exprs.every(safeBorrowedExpr);
        let changed = true;
        while (changed) {
            changed = false;
            for (const [name, init] of varInits) {
                if (known.has(name) || !init || varDeclaredTy.get(name) === 'OrderBookSide' || needsMutValue.has(name)) continue;
                const initTy = this.inferStaticTy(init, known, stringLists, stringOptLists);
                if (!reassigned.has(name)) {
                    if (initTy && initTy !== 'null') {
                        known.set(name, initTy);
                        changed = true;
                    }
                } else {
                    const writes = varWrites.get(name) ?? [];
                    if (!writes.length) continue;
                    if (initTy === 'bool' || initTy === 'i64' || initTy === 'f64' || initTy === '&str') {
                        const probe = new Map(known).set(name, initTy);
                        if (writes.every(w => this.inferStaticTy(w, probe, stringLists, stringOptLists) === initTy)) {
                            known.set(name, initTy);
                            copyReassignTy.set(name, initTy);
                            changed = true;
                            continue;
                        }
                    }
                    if (isOptBorrowedStr(initTy)) {
                        const probe = new Map(known).set(name, 'Option<&str>');
                        const writeTys = writes.map(w => this.inferStaticTy(w, probe, stringLists, stringOptLists));
                        if (writeTys.every(t => isOptBorrowedStr(t))
                            && (initTy !== 'null' || writeTys.some(t => t !== 'null'))
                            && safeBorrowedTargets([init, ...writes])) {
                            known.set(name, 'Option<&str>');
                            copyReassignTy.set(name, 'Option<&str>');
                            changed = true;
                            continue;
                        }
                    }
                    if (isStrLike(initTy)) {
                        const probe = new Map(known).set(name, 'String');
                        if (writes.every(w => isStrLike(this.inferStaticTy(w, probe, stringLists, stringOptLists)))) {
                            known.set(name, 'String');
                            copyReassignTy.set(name, 'String');
                            changed = true;
                            continue;
                        }
                    }
                    if (isOptStrLike(initTy)) {
                        const probe = new Map(known).set(name, 'Option<String>');
                        const writeTys = writes.map(w => this.inferStaticTy(w, probe, stringLists, stringOptLists));
                        if (writeTys.every(t => isOptStrLike(t)) && (initTy !== 'null' || writeTys.some(t => t !== 'null'))) {
                            known.set(name, 'Option<String>');
                            copyReassignTy.set(name, 'Option<String>');
                            changed = true;
                        }
                    }
                }
            }
        }

        // Identify non-reassigned, non-mutated provably Option<i64> List locals (e.g. `sinceArray`, `limitsArray`).
        for (const [name, init] of varInits) {
            if (init && !reassigned.has(name) && !mutatedContainers.has(name) && !needsMutValue.has(name)) {
                const u = unwrapped(init);
                if (u.kind === 'arrayLit' && u.elements.length > 0) {
                    let hasInt = false;
                    const allIntOrNull = u.elements.every(el => {
                        if (el.spread) return false;
                        const t = this.inferStaticTy(el.expr, known, stringLists, stringOptLists);
                        if (t === 'i64') { hasInt = true; return true; }
                        return t === 'null';
                    });
                    if (hasInt && allIntOrNull) intOptLists.add(name);
                }
            }
        }

        // Pin any local container that a borrowed `&Value`/`Option<&str>` local points into.
        const scanBorrows = (stmts: IRStmt[]): void => {
            for (const s of stmts) {
                if (this.isSkipped(s)) continue;
                if (s.kind === 'varDecl' && s.init && !reassigned.has(s.name) && !mutatedContainers.has(s.name) && !needsMutValue.has(s.name)) {
                    const init = unwrapped(s.init);
                    if (init.kind === 'arrGet' || init.kind === 'dictGet') {
                        const tgt = directVarName(init.target);
                        if (tgt && containerLocals.has(tgt) && !reassigned.has(tgt) && !mutatedContainers.has(tgt)) {
                            pinnedLocals.add(tgt);
                        }
                    }
                    const pass = nullPassthroughVar(s.init);
                    if (pass) {
                        const tgt = directVarName(pass);
                        if (tgt && !reassigned.has(tgt) && !mutatedContainers.has(tgt)) pinnedLocals.add(tgt);
                    }
                } else if (s.kind === 'assign') {
                    const vn = directVarName(s.target);
                    if (vn && copyReassignTy.get(vn) === 'Option<&str>') {
                        const u = unwrapped(s.value);
                        if (u.kind === 'arrGet') {
                            const tgt = directVarName(u.target);
                            if (tgt) pinnedLocals.add(tgt);
                        }
                    }
                }
                if (s.kind === 'ifStmt') { scanBorrows(s.thenBody); if (s.elseBody) scanBorrows(s.elseBody); }
                else if (s.kind === 'forRange' || s.kind === 'forIn' || s.kind === 'forOf' || s.kind === 'whileStmt' || s.kind === 'blockStmt') { scanBorrows(s.body); }
                else if (s.kind === 'tryStmt') { scanBorrows(s.tryBody); if (s.catchBody) scanBorrows(s.catchBody); if (s.finallyBody) scanBorrows(s.finallyBody); }
            }
        };
        scanBorrows(fn.body);

        // Backward liveness pass to compute exact, sound last-use `varRef` nodes.
        const union = (a: Set<string>, b: Set<string>): Set<string> => {
            const out = new Set(a);
            for (const x of b) out.add(x);
            return out;
        };

        const analyzeExpr = (
            e: IRExpr,
            liveOut: Set<string>,
            forbiddenMove: Set<string>,
            record: boolean,
        ): Set<string> => {
            const u = unwrapped(e);
            switch (u.kind) {
            case 'strLit': case 'intLit': case 'floatLit': case 'boolLit': case 'nullLit':
            case 'thisRef': case 'dateNow':
                return new Set(liveOut);
            case 'varRef': {
                if (u.cryptoAlgo || u.isClassOrConst) return new Set(liveOut);
                if (record && !liveOut.has(u.name) && !forbiddenMove.has(u.name) && !pinnedLocals.has(u.name)) {
                    lastUseNodes.add(u);
                    if (u !== e) lastUseNodes.add(e);
                }
                const live = new Set(liveOut);
                live.add(u.name);
                return live;
            }
            case 'ternary': {
                const lThen = analyzeExpr(u.thenExpr, liveOut, forbiddenMove, record);
                const lElse = analyzeExpr(u.elseExpr, liveOut, forbiddenMove, record);
                return analyzeExpr(u.cond, union(lThen, lElse), forbiddenMove, record);
            }
            case 'logical': {
                if (u.op === 'not' || !u.right) return analyzeExpr(u.left, liveOut, forbiddenMove, record);
                const lRight = analyzeExpr(u.right, liveOut, forbiddenMove, record);
                return analyzeExpr(u.left, union(liveOut, lRight), forbiddenMove, record);
            }
            case 'nullishCoalesce': {
                const lRight = analyzeExpr(u.right, liveOut, forbiddenMove, record);
                return analyzeExpr(u.left, union(liveOut, lRight), forbiddenMove, record);
            }
            case 'awaitExpr': case 'truthy': case 'cast': case 'paren':
                return analyzeExpr(u.expr, liveOut, forbiddenMove, record);
            case 'jsonParse': case 'jsonStringify': case 'promiseAll': case 'parseFloat':
                return analyzeExpr(u.arg, liveOut, forbiddenMove, record);
            case 'propGet': case 'arrLen': case 'strLen': case 'dictLen': case 'bytesLen':
            case 'strTrim': case 'strToLower': case 'strToUpper': case 'dictKeys': case 'dictValues':
            case 'typeCheck': case 'toString':
                return analyzeExpr(u.target, liveOut, forbiddenMove, record);
            case 'dictSet': {
                const live = new Set(liveOut);
                const rn = rootVarName(u.target);
                if (rn) live.add(rn);
                collectVars(u.target, live);
                // Emitted as `{ let __k = key.to_string(); let __v = value; ... }`:
                // __k is an owned String finished before __v is evaluated, so key's vars do not borrow into value.
                const afterVal = analyzeExpr(u.value, live, forbiddenMove, record);
                return analyzeExpr(u.key, afterVal, forbiddenMove, record);
            }
            case 'propSet': case 'arrSet': case 'arrPush': {
                const live = new Set(liveOut);
                const rn = rootVarName(u.target);
                if (rn) live.add(rn);
                const kids: IRExpr[] = [];
                if (u.kind === 'arrSet') kids.push(u.index, u.value);
                else if (u.kind === 'propSet') kids.push(u.value);
                else kids.push(u.item);
                collectVars(u.target, live);
                return analyzeSeq(kids, live, forbiddenMove, record);
            }
            default: {
                const kids: IRExpr[] = [];
                switch (u.kind) {
                case 'arrayLit': for (const el of u.elements) kids.push(el.expr); break;
                case 'dictLit': for (const en of u.entries) { kids.push(en.key); kids.push(en.value); } break;
                case 'strConcat': case 'numAdd': case 'compare': kids.push(u.left, u.right); break;
                case 'arith': kids.push(u.left); if (u.right) kids.push(u.right); break;
                case 'dictGet': case 'dictHasKey': kids.push(u.target, u.key); break;
                case 'arrGet': case 'strGet': kids.push(u.target, u.index); break;
                case 'strIncludes': case 'strIndexOf': kids.push(u.target, u.search); break;
                case 'strStartsWith': kids.push(u.target, u.prefix); break;
                case 'strEndsWith': kids.push(u.target, u.suffix); break;
                case 'strSplit': case 'arrJoin': kids.push(u.target, u.sep); break;
                case 'strReplace': case 'strReplaceAll': kids.push(u.target, u.search, u.replacement); break;
                case 'arrIncludes': case 'arrIndexOf': kids.push(u.target, u.item); break;
                case 'methodCall': kids.push(u.receiver, ...u.args); break;
                case 'funcCall': case 'staticCall': case 'newExpr': kids.push(...u.args); break;
                default: forEachIRChild(u, c => { if (c.kind !== 'commentStmt') kids.push(c as IRExpr); }); break;
                }
                return analyzeSeq(kids, liveOut, forbiddenMove, record);
            }
            }
        };

        const analyzeSeq = (
            kids: IRExpr[],
            liveOut: Set<string>,
            forbiddenMove: Set<string>,
            record: boolean,
        ): Set<string> => {
            const prefixVars: Set<string>[] = [];
            let acc = new Set(forbiddenMove);
            for (let i = 0; i < kids.length; i++) {
                prefixVars.push(acc);
                if (i + 1 < kids.length) {
                    acc = new Set(acc);
                    collectVars(kids[i], acc);
                }
            }
            let live = liveOut;
            for (let i = kids.length - 1; i >= 0; i--) {
                live = analyzeExpr(kids[i], live, prefixVars[i], record);
            }
            return live;
        };

        const analyzeBlock = (
            stmts: IRStmt[],
            liveOut: Set<string>,
            breakLive: Set<string>,
            continueLive: Set<string>,
            forbiddenMove: Set<string>,
            record: boolean,
        ): Set<string> => {
            let live = new Set(liveOut);
            for (let i = stmts.length - 1; i >= 0; i--) {
                const s = stmts[i];
                if (this.isSkipped(s)) continue;
                live = analyzeStmt(s, live, breakLive, continueLive, forbiddenMove, record);
            }
            return live;
        };

        const analyzeStmt = (
            s: IRStmt,
            liveOut: Set<string>,
            breakLive: Set<string>,
            continueLive: Set<string>,
            forbiddenMove: Set<string>,
            record: boolean,
        ): Set<string> => {
            switch (s.kind) {
            case 'varDecl': {
                const after = new Set(liveOut);
                after.delete(s.name);
                if (!s.init) return after;
                if (!liveOut.has(s.name) && unwrapped(s.init).kind === 'varRef' && reassigned.has(s.name) && !assignedInLoopOrTry.has(s.name) && !copyReassignTy.has(s.name)) {
                    if (record) deadInitDecls.add(s);
                    return after;
                }
                if (this.mode === 'main' && s.init.kind === 'arrayLit' && s.init.elements.length === 2) {
                    const [f0, f1] = s.init.elements.map(el => el.expr);
                    if ((f0.kind === 'methodCall' && f0.method === 'injectWsMessages')
                        || (f1.kind === 'methodCall' && f1.method === 'injectWsMessages')) {
                        const allInInit = new Set(forbiddenMove);
                        collectVars(s.init, allInInit);
                        return analyzeExpr(s.init, after, allInInit, false);
                    }
                }
                return analyzeExpr(s.init, after, forbiddenMove, record);
            }
            case 'arrayDestructure': {
                const after = new Set(liveOut);
                for (const t of s.targets) { if (t) after.delete(t.name); }
                return analyzeExpr(s.init, after, forbiddenMove, record);
            }
            case 'objectDestructure': {
                const after = new Set(liveOut);
                for (const t of s.targets) { after.delete(t.name); }
                return analyzeExpr(s.init, after, forbiddenMove, record);
            }
            case 'assign': {
                const vn = directVarName(s.target);
                const after = new Set(liveOut);
                if (vn) after.delete(vn);
                return analyzeExpr(s.value, after, forbiddenMove, record);
            }
            case 'compoundAssign': {
                const after = new Set(liveOut);
                const vn = directVarName(s.target);
                if (vn) after.delete(vn);
                const live = analyzeExpr(s.value, after, forbiddenMove, record);
                return analyzeExpr(s.target, live, forbiddenMove, record);
            }
            case 'exprStmt':
                return analyzeExpr(s.expr, liveOut, forbiddenMove, record);
            case 'returnStmt':
                return s.value ? analyzeExpr(s.value, new Set(), forbiddenMove, record) : new Set();
            case 'throwStmt':
                return analyzeExpr(s.expr, new Set(), forbiddenMove, record);
            case 'breakStmt':
                return new Set(breakLive);
            case 'continueStmt':
                return new Set(continueLive);
            case 'commentStmt':
                return new Set(liveOut);
            case 'blockStmt':
                return analyzeBlock(s.body, liveOut, breakLive, continueLive, forbiddenMove, record);
            case 'ifStmt': {
                const lThen = analyzeBlock(s.thenBody, liveOut, breakLive, continueLive, forbiddenMove, record);
                const lElse = s.elseBody
                    ? analyzeBlock(s.elseBody, liveOut, breakLive, continueLive, forbiddenMove, record)
                    : new Set(liveOut);
                return analyzeExpr(s.cond, union(lThen, lElse), forbiddenMove, record);
            }
            case 'forRange': {
                let backLive = new Set(liveOut);
                while (true) {
                    const bodyIn = analyzeBlock(s.body, backLive, liveOut, backLive, forbiddenMove, false);
                    bodyIn.delete(s.varName);
                    const next = union(liveOut, bodyIn);
                    if (next.size === backLive.size) break;
                    backLive = next;
                }
                const bodyIn = analyzeBlock(s.body, backLive, liveOut, backLive, forbiddenMove, record);
                bodyIn.delete(s.varName);
                const afterHeader = union(liveOut, bodyIn);
                return analyzeSeq([s.start, s.end, s.step], afterHeader, forbiddenMove, record);
            }
            case 'forIn': case 'forOf': {
                const iterExpr = s.kind === 'forIn' ? s.object : s.iterable;
                const uIter = unwrapped(iterExpr);
                const borrowedTgt = s.kind === 'forOf' && uIter.kind === 'dictKeys'
                    ? directVarName(uIter.target)
                    : directVarName(uIter);
                const bodyForbidden = borrowedTgt ? new Set([...forbiddenMove, borrowedTgt]) : forbiddenMove;
                let backLive = new Set(liveOut);
                while (true) {
                    const bodyIn = analyzeBlock(s.body, backLive, liveOut, backLive, bodyForbidden, false);
                    bodyIn.delete(s.varName);
                    const next = union(liveOut, bodyIn);
                    if (next.size === backLive.size) break;
                    backLive = next;
                }
                const bodyIn = analyzeBlock(s.body, backLive, liveOut, backLive, bodyForbidden, record);
                bodyIn.delete(s.varName);
                return analyzeExpr(iterExpr, union(liveOut, bodyIn), forbiddenMove, record);
            }
            case 'whileStmt': {
                let backLive = new Set(liveOut);
                while (true) {
                    const bodyIn = analyzeBlock(s.body, backLive, liveOut, backLive, forbiddenMove, false);
                    const condIn = analyzeExpr(s.cond, union(liveOut, bodyIn), forbiddenMove, false);
                    const next = union(backLive, condIn);
                    if (next.size === backLive.size) break;
                    backLive = next;
                }
                const bodyIn = analyzeBlock(s.body, backLive, liveOut, backLive, forbiddenMove, record);
                return analyzeExpr(s.cond, union(liveOut, bodyIn), forbiddenMove, record);
            }
            case 'tryStmt': {
                const afterTry = s.finallyBody
                    ? analyzeBlock(s.finallyBody, liveOut, breakLive, continueLive, forbiddenMove, record)
                    : new Set(liveOut);
                let catchIn = new Set(afterTry);
                if (s.catchBody) {
                    catchIn = analyzeBlock(s.catchBody, afterTry, breakLive, continueLive, forbiddenMove, record);
                    if (s.catchVar) catchIn.delete(s.catchVar);
                }
                const tryDeclared = new Set<string>();
                const collectDecls = (bs: IRStmt[]): void => {
                    for (const st of bs) {
                        if (st.kind === 'varDecl') {
                            tryDeclared.add(st.name);
                        } else if (st.kind === 'arrayDestructure') {
                            for (const t of st.targets) { if (t) tryDeclared.add(t.name); }
                        } else if (st.kind === 'objectDestructure') {
                            for (const t of st.targets) { tryDeclared.add(t.name); }
                        } else if (st.kind === 'forRange' || st.kind === 'forIn' || st.kind === 'forOf') {
                            tryDeclared.add(st.varName);
                            collectDecls(st.body);
                        } else if (st.kind === 'ifStmt') {
                            collectDecls(st.thenBody);
                            if (st.elseBody) collectDecls(st.elseBody);
                        } else if (st.kind === 'whileStmt' || st.kind === 'blockStmt') {
                            collectDecls(st.body);
                        } else if (st.kind === 'tryStmt') {
                            collectDecls(st.tryBody);
                            if (st.catchBody) collectDecls(st.catchBody);
                            if (st.finallyBody) collectDecls(st.finallyBody);
                        }
                    }
                };
                collectDecls(s.tryBody);
                const outerForbidden = new Set(forbiddenMove);
                const allInTry = new Set<string>();
                for (const st of s.tryBody) {
                    forEachIRChild(st, function walk(c) {
                        if (c.kind === 'varRef') allInTry.add(c.name);
                        forEachIRChild(c, walk);
                    });
                }
                for (const v of allInTry) { if (!tryDeclared.has(v)) outerForbidden.add(v); }
                const tryOut = union(afterTry, catchIn);
                const tryIn = analyzeBlock(s.tryBody, tryOut, breakLive, continueLive, outerForbidden, record);
                return union(tryIn, catchIn);
            }
            default:
                return new Set(liveOut);
            }
        };

        analyzeBlock(fn.body, new Set(), new Set(), new Set(), new Set(), true);

        return {
            reassigned,
            assignCount,
            assignedInLoopOrTry,
            mutatedContainers,
            needsMutValue,
            copyReassignTy,
            stringLists,
            stringOptLists,
            intOptLists,
            reassignedDicts,
            pinnedLocals,
            lastUseNodes,
            ownedReassignParams,
            deadInitDecls,
            borrowSelfFieldDecls,
        };
    }

    private canMove(e: IRExpr): boolean {
        const u = unwrapped(e);
        return u.kind === 'varRef' && (this.analysis.lastUseNodes.has(u) || this.analysis.lastUseNodes.has(e));
    }

    private line(text: string): void { this.lines.push('    '.repeat(this.level) + text); }
    private open(head: string): void { this.line(head ? `${head} {` : '{'); this.level++; }
    private close(suffix = ''): void { this.level--; this.line(`}${suffix}`); }

    private printClass(cls: IRClass): void {
        const name = rustTypeName(cls.name);
        this.functions = new Map(cls.methods.map(fn => [fn.name, fn]));
        this.computeClassMeta(cls);
        this.line('#[derive(Debug, Clone)]');
        this.open(`pub struct ${name}`);
        for (const field of cls.properties) {
            const ty = this.fields.get(field.name) ?? 'Value';
            this.line(`pub ${rustIdent(field.name)}: ${rustFieldType(ty)},`);
        }
        this.close();
        this.open(`impl ${name}`);
        this.open('pub fn new() -> Self');
        this.open('Self');
        this.analysis = {
            reassigned: new Set(), assignCount: new Map(), assignedInLoopOrTry: new Set(),
            mutatedContainers: new Set(), needsMutValue: new Set(), copyReassignTy: new Map(),
            stringLists: new Set(), stringOptLists: new Set(), intOptLists: new Set(), reassignedDicts: new Set(),
            pinnedLocals: new Set(), lastUseNodes: new Set(), ownedReassignParams: new Map(),
            deadInitDecls: new Set(), borrowSelfFieldDecls: new Set(),
        };
        for (const field of cls.properties) {
            const ty = this.fields.get(field.name) ?? 'Value';
            let initCode: string;
            if (!field.initializer) initCode = 'Value::Null';
            else if (ty === 'bool') initCode = this.bool(field.initializer);
            else if (ty === '&str') initCode = this.str(field.initializer);
            else if (ty === 'String') initCode = `String::from(${this.str(field.initializer)})`;
            else if (ty === 'List') initCode = this.listArc(field.initializer);
            else initCode = this.value(field.initializer);
            this.line(`${rustIdent(field.name)}: ${initCode},`);
        }
        this.close();
        this.close();
        for (const method of cls.methods) this.printFunction(method);
        this.close();
    }

    private printFunction(fn: IRMethod): void {
        this.vars.clear();
        this.tempCounter = 0;
        const main = this.mode === 'main';
        const name = main ? rustMethodIdent(fn.name) : rustIdent(fn.name);
        if (name === 'equals' && this.mode === 'baseWs') {
            this.open('fn equals(a: &Value, b: &Value) -> bool');
            this.line('crate::pro_test_helpers::ws_deep_equal(a, b)');
            this.close();
            return;
        }
        if (name === 'equals' && this.functions.has('testCryptography')) {
            this.open('fn equals(a: &Value, b: &Value) -> bool');
            this.open('if let (Value::Dict(am), Value::Dict(bm)) = (a, b)');
            this.open('for (k, av) in am.iter()');
            this.line('if bm.get(k) != Some(av) { return false; }');
            this.close();
            this.close();
            this.line('true');
            this.close();
            return;
        }

        const required = fixedArgs(fn);
        const paramSpec = this.internalParamTys.get(fn.name);
        const paramTyMap = new Map<string, Ty>();
        for (let i = 0; i < required; i++) {
            const p = fn.params[i];
            const ty: Ty = paramSpec ? paramSpec[i] : (this.mode === 'base' && p.name === 'exchange' ? 'Exchange' : 'Value');
            paramTyMap.set(p.name, ty);
            this.vars.set(p.name, ty);
        }
        const isExternalExchange = this.mode === 'exchange' && !paramSpec;
        this.analysis = this.analyzeFunction(fn, paramTyMap, isExternalExchange);

        // Shadow read-only typed Value params on external exchange/exchange_ws entry points
        // so `skippedProperties`, `symbol`, `code`, `symbols` become Copy borrows with zero `.clone()`.
        const shadowParams: Array<{ name: string; ty: Ty; expr: string }> = [];
        if (isExternalExchange) {
            for (let i = 0; i < required; i++) {
                const p = fn.params[i];
                if (p.name === 'exchange' || this.analysis.reassigned.has(p.name) || this.analysis.mutatedContainers.has(p.name) || this.analysis.needsMutValue.has(p.name)) continue;
                const ident = rustIdent(p.name);
                if (p.name === 'skippedProperties' && isDictIRType(p.type)) {
                    shadowParams.push({ name: p.name, ty: 'Option<&Dict>', expr: `match &${ident} { Value::Dict(d) => Some(d), _ => None }` });
                    this.vars.set(p.name, 'Option<&Dict>');
                } else if (isStringIRType(p.type)) {
                    shadowParams.push({ name: p.name, ty: 'Option<&str>', expr: `${ident}.as_str()` });
                    this.vars.set(p.name, 'Option<&str>');
                } else if (isArrayIRType(p.type)) {
                    shadowParams.push({ name: p.name, ty: 'Option<&List>', expr: `match &${ident} { Value::Arr(a) => Some(a), _ => None }` });
                    this.vars.set(p.name, 'Option<&List>');
                }
            }
        }
        const shadowedSet = new Set(shadowParams.map(s => s.name));

        const params: string[] = main ? [this.mutSelfMethods.has(fn.name) ? '&mut self' : '&self'] : [];
        for (let i = 0; i < required; i++) {
            const p = fn.params[i];
            const ty = paramTyMap.get(p.name)!;
            const needsMut = !shadowedSet.has(p.name) && (!isCopyTy(ty) || this.analysis.reassigned.has(p.name) || this.analysis.mutatedContainers.has(p.name));
            const mutPrefix = (ty === '&Value' || ty === '&mut Value' || ty === '&Exchange' || ty === '&str' || ty === 'Option<&str>' || ty === 'Option<&List>' || this.analysis.ownedReassignParams.has(p.name))
                ? ''
                : (ty === 'Option<&Dict>' ? (this.analysis.reassigned.has(p.name) ? 'mut ' : '') : (needsMut ? 'mut ' : ''));
            params.push(`${mutPrefix}${rustIdent(p.name)}: ${rustParamType(ty)}`);
        }
        if (required < fn.params.length) params.push('optional_args: &[Value]');
        const visibility = main || name.startsWith('test') ? 'pub ' : '';
        this.returnsValue = fn.returnType.kind !== 'void';
        this.returnTy = !this.returnsValue ? '()'
            : (main && fn.name === 'getExchangeCode' ? 'Option<String>'
            : main && fn.name === 'getMarketsFromExchange' ? 'Dict'
            : 'Value');
        const rustRetTy = this.returnTy === 'Dict' ? 'ccxt::value::Dict' : this.returnTy;
        this.open(`${visibility}${fn.isAsync ? 'async ' : ''}fn ${name}(${params.join(', ')})${this.returnsValue ? ` -> ${rustRetTy}` : ''}`);
        for (const sh of shadowParams) {
            this.line(`let ${rustIdent(sh.name)} = ${sh.expr};`);
        }
        for (const [pName, ownedKind] of this.analysis.ownedReassignParams) {
            const ident = rustIdent(pName);
            this.line(`let mut __${ident}_owned: ${ownedKind === 'Dict' ? 'ccxt::value::Dict' : 'Value'};`);
            this.line(`let mut ${ident} = ${ident};`);
        }
        fn.params.slice(required).forEach((p, i) => {
            const ident = rustIdent(p.name);
            const isMut = this.analysis.reassigned.has(p.name) || this.analysis.mutatedContainers.has(p.name) || this.analysis.needsMutValue.has(p.name);
            const def = p.defaultValue ? unwrapped(p.defaultValue) : undefined;
            if (!isMut && def?.kind === 'boolLit') {
                this.line(`let ${ident} = match optional_args.get(${i}) { None | Some(Value::Null) => ${def.value}, Some(v) => crate::test_helpers::Truthy::truthy(v) };`);
                this.vars.set(p.name, 'bool');
            } else if (!isMut && def?.kind === 'dictLit' && def.entries.length === 0) {
                this.line(`let ${ident} = get_arg_dict(optional_args, ${i});`);
                this.vars.set(p.name, 'Dict');
            } else if (!isMut && (isStringIRType(p.type) || (main && fn.name === 'testExchange' && p.name === 'providedSymbol')) && (!def || def.kind === 'nullLit')) {
                this.line(`let ${ident} = optional_args.get(${i}).and_then(Value::as_str);`);
                this.vars.set(p.name, 'Option<&str>');
            } else if (!isMut && isStringIRType(p.type) && def?.kind === 'strLit') {
                this.line(`let ${ident} = optional_args.get(${i}).and_then(Value::as_str).unwrap_or(${quote(def.value)});`);
                this.vars.set(p.name, '&str');
            } else {
                const fallback = p.defaultValue ? this.value(p.defaultValue) : 'Value::Null';
                this.line(`let ${isMut ? 'mut ' : ''}${ident} = get_arg(optional_args, ${i}, ${fallback});`);
                this.vars.set(p.name, 'Value');
            }
        });
        if (fn.name === 'testCryptography') this.line('let exchange = crate::tests_support::make_exchange(Value::Null);');
        this.statements(fn.body);
        if (this.returnsValue && fn.body.at(-1)?.kind !== 'returnStmt') {
            this.line(this.returnTy === 'Option<String>' ? 'None' : this.returnTy === 'Dict' ? 'Default::default()' : 'Value::Null');
        }
        this.close();
    }

    private statements(stmts: IRStmt[]): void {
        const outer = this.vars;
        this.vars = new Map(outer);
        for (const stmt of stmts) {
            if (this.isSkipped(stmt)) continue;
            this.statement(stmt);
        }
        this.vars = outer;
    }

    private statement(s: IRStmt): void {
        switch (s.kind) {
        case 'varDecl': {
            const name = rustIdent(s.name);
            if (s.init?.kind === 'arrayLit' && this.wsPromises(s.init, name)) return;
            if (this.analysis.deadInitDecls.has(s)) {
                this.vars.set(s.name, 'Value');
                this.line(`let mut ${name} = Value::Null;`);
                return;
            }
            if (this.analysis.borrowSelfFieldDecls.has(s)) {
                const u = unwrapped(s.init!) as Extract<IRExpr, { kind: 'propGet' }>;
                this.vars.set(s.name, '&Value');
                this.line(`let ${name} = &self.${rustIdent(u.prop)};`);
                return;
            }
            const isReassigned = this.analysis.reassigned.has(s.name);
            const isMutated = this.analysis.mutatedContainers.has(s.name);
            const needsMutVal = this.analysis.needsMutValue.has(s.name);
            const copyTy = this.analysis.copyReassignTy.get(s.name);

            // Borrowed `&Value` / `Option<&str>` local for `let x = list[i]` / `let x = dict[k]` / null-passthrough.
            if (s.init && !isReassigned && !isMutated && !needsMutVal) {
                const u = unwrapped(s.init);
                if (u.kind === 'arrGet' || u.kind === 'dictGet') {
                    const tgtName = directVarName(u.target);
                    const tgtTy = this.localTy(u.target);
                    if (tgtName && !this.analysis.reassigned.has(tgtName) && !this.analysis.mutatedContainers.has(tgtName)) {
                        const key = u.kind === 'dictGet' ? u.key : u.index;
                        if (tgtTy === 'List' || tgtTy === 'Vec<Value>') {
                            if (this.analysis.stringLists.has(tgtName)) {
                                this.vars.set(s.name, 'Option<&str>');
                                this.line(`let ${name} = ${this.place(u.target)}.get(${this.int(key)} as usize).and_then(Value::as_str);`);
                                return;
                            }
                            if (this.analysis.intOptLists.has(tgtName)) {
                                this.vars.set(s.name, 'Option<i64>');
                                this.line(`let ${name} = ${this.place(u.target)}.get(${this.int(key)} as usize).and_then(Value::as_i64);`);
                                return;
                            }
                            this.vars.set(s.name, '&Value');
                            this.line(`let ${name} = ${this.place(u.target)}.get(${this.int(key)} as usize).unwrap_or(&ccxt::value::NULL);`);
                            return;
                        }
                        if (tgtTy === 'Option<&List>') {
                            if (this.analysis.stringOptLists.has(tgtName)) {
                                this.vars.set(s.name, 'Option<&str>');
                                this.line(`let ${name} = ${this.place(u.target)}.and_then(|a| a.get(${this.int(key)} as usize)).and_then(Value::as_str);`);
                                return;
                            }
                            this.vars.set(s.name, '&Value');
                            this.line(`let ${name} = ${this.place(u.target)}.and_then(|a| a.get(${this.int(key)} as usize)).unwrap_or(&ccxt::value::NULL);`);
                            return;
                        }
                        if (tgtTy === 'Dict' && key.kind === 'strLit') {
                            this.vars.set(s.name, '&Value');
                            this.line(`let ${name} = ${this.place(u.target)}.get(${quote(key.value)}).unwrap_or(&ccxt::value::NULL);`);
                            return;
                        }
                        if (tgtTy === 'Option<&Dict>' && key.kind === 'strLit') {
                            this.vars.set(s.name, '&Value');
                            this.line(`let ${name} = ${this.place(u.target)}.and_then(|d| d.get(${quote(key.value)})).unwrap_or(&ccxt::value::NULL);`);
                            return;
                        }
                    }
                }
                const pass = nullPassthroughVar(s.init);
                if (pass) {
                    const tgtName = directVarName(pass);
                    const tgtTy = this.localTy(pass);
                    if (tgtName && !this.analysis.mutatedContainers.has(tgtName)) {
                        if (tgtTy === '&Value' && (!this.analysis.reassigned.has(tgtName) || this.analysis.ownedReassignParams.has(tgtName))) {
                            this.vars.set(s.name, '&Value');
                            this.line(`let ${name} = ${this.place(pass)};`);
                            return;
                        }
                        if (!this.analysis.reassigned.has(tgtName)) {
                            if (tgtTy === 'Value') {
                                this.vars.set(s.name, '&Value');
                                this.line(`let ${name} = ${this.borrowValue(pass)};`);
                                return;
                            }
                            if (tgtTy === 'Option<&str>' || tgtTy === 'Option<&Dict>' || tgtTy === 'Option<&List>') {
                                this.vars.set(s.name, tgtTy);
                                this.line(`let ${name} = ${this.place(pass)};`);
                                return;
                            }
                        }
                    }
                }
            }

            let init: Expr;
            if (!s.init) {
                init = expr('Value::Null');
            } else if (s.varType.kind === 'class' && s.varType.name === 'OrderBookSide') {
                init = expr(`${SIDE}::of(${this.value(s.init)})`, 'Side');
            } else if ((!isReassigned || this.analysis.reassignedDicts.has(s.name)) && !needsMutVal && unwrapped(s.init).kind === 'dictLit') {
                init = expr(this.dictLitArc(unwrapped(s.init) as Extract<IRExpr, { kind: 'dictLit' }>), 'Dict');
            } else if (!isReassigned && !needsMutVal && unwrapped(s.init).kind === 'arrayLit') {
                init = expr(this.listArc(unwrapped(s.init)), 'List');
            } else if (copyTy) {
                if (copyTy === 'bool') init = expr(this.bool(s.init), 'bool');
                else if (copyTy === 'i64') init = expr(this.int(s.init), 'i64');
                else if (copyTy === 'f64') init = expr(this.floatExpr(s.init), 'f64');
                else if (copyTy === '&str') init = expr(this.str(s.init), '&str');
                else if (copyTy === 'Option<&str>') init = expr(this.optStr(s.init), 'Option<&str>');
                else if (copyTy === 'String') init = expr(this.stringOwned(s.init), 'String');
                else init = expr(this.optStringOwned(s.init), 'Option<String>');
            } else {
                init = this.render(s.init);
                if (isReassigned && !['Exchange', 'Book', 'Cache'].includes(init.ty)) {
                    init = expr(boxed(init));
                } else if (needsMutVal && init.ty !== 'Value') {
                    init = expr(boxed(init));
                }
            }
            this.vars.set(s.name, init.ty);
            const mutKw = isReassigned || isMutated || needsMutVal || init.ty === 'Exchange' || init.ty === 'Book' || init.ty === 'Cache' || init.ty === 'Side' ? 'mut ' : '';
            this.line(`let ${mutKw}${name} = ${init.code};`);
            return;
        }
        case 'arrayDestructure': {
            const pair = s.init.kind === 'methodCall' ? this.handlePair(s.init) : undefined;
            this.line(`let __items = ${pair ?? this.value(s.init)};`);
            s.targets.forEach((target, i) => {
                if (!target) return;
                const bool = s.init.kind === 'methodCall' && s.init.method === 'handleOptionBoolAndParams';
                let item: string;
                let ty: Ty = 'Value';
                if (!pair) {
                    item = `__items.read(&Value::Int(${i}))`;
                } else if (i === 1) {
                    if (!this.analysis.reassigned.has(target.name) && !this.analysis.needsMutValue.has(target.name)) {
                        item = '__items.1';
                        ty = 'Dict';
                    } else {
                        item = 'Value::Dict(__items.1)';
                    }
                } else if (bool) {
                    if (!this.analysis.reassigned.has(target.name)) {
                        item = '__items.0';
                        ty = 'Option<bool>';
                    } else {
                        item = '__items.0.map_or(Value::Null, Value::Bool)';
                    }
                } else {
                    item = '__items.0';
                }
                this.vars.set(target.name, ty);
                const mutKw = this.analysis.reassigned.has(target.name) || this.analysis.mutatedContainers.has(target.name) ? 'mut ' : '';
                this.line(`let ${mutKw}${rustIdent(target.name)} = ${item};`);
            });
            return;
        }
        case 'objectDestructure': {
            this.line(`let __items = ${this.value(s.init)};`);
            for (const t of s.targets) {
                this.vars.set(t.name, 'Value');
                this.line(`let mut ${rustIdent(t.name)} = __items.key_read(${quote(t.key)});`);
            }
            return;
        }
        case 'assign': {
            const targetTy = this.localTy(s.target);
            const vn = directVarName(s.target);
            const ownedKind = vn ? this.analysis.ownedReassignParams.get(vn) : undefined;
            if (vn && ownedKind) {
                const ident = rustIdent(vn);
                if (ownedKind === 'Dict') {
                    this.line(`__${ident}_owned = ${this.dict(s.value)};`);
                    this.line(`${ident} = Some(&__${ident}_owned);`);
                } else {
                    this.line(`__${ident}_owned = ${this.value(s.value)};`);
                    this.line(`${ident} = &__${ident}_owned;`);
                }
                return;
            }
            let rhsCode: string;
            if (targetTy === 'bool') rhsCode = this.bool(s.value);
            else if (targetTy === 'i64') rhsCode = this.int(s.value);
            else if (targetTy === 'f64') rhsCode = this.floatExpr(s.value);
            else if (targetTy === '&str') rhsCode = this.str(s.value);
            else if (targetTy === 'Option<&str>') rhsCode = this.optStr(s.value);
            else if (targetTy === 'String') rhsCode = this.stringOwned(s.value);
            else if (targetTy === 'Option<String>') rhsCode = this.optStringOwned(s.value);
            else if (targetTy === 'Dict') rhsCode = this.dict(s.value);
            else if (targetTy === 'Value') rhsCode = this.value(s.value);
            else rhsCode = this.render(s.value).code;
            this.line(`${this.place(s.target)} = ${rhsCode};`);
            return;
        }
        case 'compoundAssign': {
            const update: IRExpr = s.op === 'strConcat' || s.op === 'numAdd'
                ? { kind: s.op, left: s.target, right: s.value, type: s.target.type }
                : { kind: 'arith', op: s.op, left: s.target, right: s.value, type: s.target.type };
            const targetTy = this.localTy(s.target);
            const rhsCode = targetTy === 'i64' ? this.int(update)
                : targetTy === 'f64' ? this.floatExpr(update)
                : targetTy === 'String' ? this.stringOwned(update)
                : targetTy === 'Option<String>' ? this.optStringOwned(update)
                : this.value(update);
            this.line(`${this.place(s.target)} = ${rhsCode};`);
            return;
        }
        case 'exprStmt': {
            const call = s.expr.kind === 'awaitExpr' ? s.expr.expr : s.expr;
            if (call.kind === 'methodCall' && call.receiver.kind === 'thisRef' &&
                (call.method === 'testRequestStatically' || call.method === 'testResponseStatically')) {
                this.staticTest(call);
            } else {
                this.line(`${this.render(s.expr).code};`);
            }
            return;
        }
        case 'returnStmt': {
            const value = this.returnTy === 'Option<String>'
                ? (s.value ? this.optStringOwned(s.value) : 'None')
                : this.returnTy === 'Dict'
                    ? (s.value ? this.dict(s.value) : 'Default::default()')
                    : (s.value ? this.value(s.value) : 'Value::Null');
            if (this.boundary) {
                this.boundary.returns = true;
                this.line(`return Some(${value});`);
            } else this.line(this.returnsValue ? `return ${value};` : 'return;');
            return;
        }
        case 'throwStmt': this.line(`panic!("{}", ${this.display(s.expr)});`); return;
        case 'ifStmt':
            this.open(`if ${this.bool(s.cond)}`);
            this.statements(s.thenBody);
            if (s.elseBody) {
                this.lineElse();
                this.statements(s.elseBody);
            }
            this.close();
            return;
        case 'forRange': {
            const start = this.int(s.start);
            const end = this.int(s.end);
            const range = s.direction === 'up' ? `${start}..${s.inclusive ? '=' : ''}${end}` :
                `(${end}${s.inclusive ? '' : ' + 1'}..=${start}).rev()`;
            const step = s.step.kind === 'intLit' && s.step.value === 1 ? '' : `.step_by(${this.int(s.step)} as usize)`;
            this.open(`for ${rustIdent(s.varName)} in ${step ? `(${range})${step}` : range}`);
            this.loopBody(s.varName, 'i64', s.body);
            return;
        }
        case 'forIn': {
            const tgtName = directVarName(s.object);
            const canBorrow = tgtName && !this.analysis.reassigned.has(tgtName) && !this.analysis.mutatedContainers.has(tgtName)
                && !this.analysis.reassigned.has(s.varName) && !this.analysis.mutatedContainers.has(s.varName);
            if (canBorrow) {
                const items = `${this.mapIter(s.object)}.flat_map(indexmap::IndexMap::keys).map(String::as_str)`;
                this.open(`for ${rustIdent(s.varName)} in ${items}`);
                this.loopBody(s.varName, '&str', s.body);
                return;
            }
            const items = `${this.mapIter(s.object)}.flat_map(indexmap::IndexMap::keys).map(|k| k.as_str().to_owned()).collect::<Vec<String>>()`;
            this.open(`for ${rustIdent(s.varName)} in ${items}`);
            this.loopBody(s.varName, 'String', s.body);
            return;
        }
        case 'forOf': {
            const iter = unwrapped(s.iterable);
            if (iter.kind === 'dictKeys') {
                const tgtName = directVarName(iter.target);
                const canBorrow = tgtName && !this.analysis.reassigned.has(tgtName) && !this.analysis.mutatedContainers.has(tgtName)
                    && !this.analysis.reassigned.has(s.varName) && !this.analysis.mutatedContainers.has(s.varName);
                if (canBorrow) {
                    const items = `${this.mapIter(iter.target)}.flat_map(indexmap::IndexMap::keys).map(String::as_str)`;
                    this.open(`for ${rustIdent(s.varName)} in ${items}`);
                    this.loopBody(s.varName, '&str', s.body);
                    return;
                }
                const items = `${this.mapIter(iter.target)}.flat_map(indexmap::IndexMap::keys).map(|k| k.as_str().to_owned()).collect::<Vec<String>>()`;
                this.open(`for ${rustIdent(s.varName)} in ${items}`);
                this.loopBody(s.varName, 'String', s.body);
                return;
            }
            const tgtName = directVarName(iter);
            const tgtTy = this.localTy(iter);
            const canBorrow = tgtName && !this.analysis.reassigned.has(tgtName) && !this.analysis.mutatedContainers.has(tgtName)
                && !this.analysis.reassigned.has(s.varName) && !this.analysis.mutatedContainers.has(s.varName);
            if (canBorrow && (tgtTy === 'List' || tgtTy === 'Vec<Value>')) {
                if (this.analysis.stringLists.has(tgtName)) {
                    this.open(`for ${rustIdent(s.varName)} in ${this.place(iter)}.iter().filter_map(Value::as_str)`);
                    this.loopBody(s.varName, '&str', s.body);
                    return;
                }
                this.open(`for ${rustIdent(s.varName)} in ${this.place(iter)}.iter()`);
                this.loopBody(s.varName, '&Value', s.body);
                return;
            }
            if (canBorrow && tgtTy === 'Option<&List>') {
                this.open(`for ${rustIdent(s.varName)} in ${this.place(iter)}.into_iter().flat_map(|a| a.iter())`);
                this.loopBody(s.varName, '&Value', s.body);
                return;
            }
            if (canBorrow && (tgtTy === 'Value' || tgtTy === '&Value')) {
                this.open(`for ${rustIdent(s.varName)} in ${this.place(iter)}.as_array().into_iter().flat_map(|a| a.iter())`);
                this.loopBody(s.varName, '&Value', s.body);
                return;
            }
            const items = `(if let Value::Arr(__a) = ${this.value(iter)} { std::sync::Arc::unwrap_or_clone(__a) } else { Vec::new() })`;
            const mutVar = this.analysis.reassigned.has(s.varName) || this.analysis.mutatedContainers.has(s.varName) || this.analysis.needsMutValue.has(s.varName) ? 'mut ' : '';
            this.open(`for ${mutVar}${rustIdent(s.varName)} in ${items}`);
            this.loopBody(s.varName, 'Value', s.body);
            return;
        }
        case 'whileStmt': {
            const cond = unwrapped(s.cond);
            this.open(cond.kind === 'boolLit' && cond.value ? 'loop' : `while ${this.bool(cond)}`);
            this.statements(s.body);
            this.close();
            return;
        }
        case 'tryStmt': this.tryStatement(s); return;
        case 'breakStmt': this.line('break;'); return;
        case 'continueStmt': this.line('continue;'); return;
        case 'blockStmt': this.open(''); this.statements(s.body); this.close(); return;
        case 'commentStmt': return;
        case 'forLoop': case 'switchStmt': throw new Error(`Unsupported test statement ${s.kind} at ${s.span?.line}`);
        default: return assertNever(s, 'RustTestPrinter.statement');
        }
    }

    private lineElse(): void {
        this.level--;
        this.open('} else');
    }
    private loopBody(name: string, ty: Ty, body: IRStmt[]): void {
        const outer = this.vars;
        this.vars = new Map(outer).set(name, ty);
        this.statements(body);
        this.vars = outer;
        this.close();
    }

    private tryStatement(s: Extract<IRStmt, { kind: 'tryStmt' }>): void {
        const outer = this.boundary;
        const scope = this.boundary = { async: false, returns: false };
        const start = this.lines.length;
        this.level++;
        this.statements(s.tryBody);
        if (scope.returns) this.line(`None::<${this.returnTy === 'Option<String>' ? 'Option<String>' : this.returnTy === 'Dict' ? 'ccxt::value::Dict' : 'Value'}>`);
        const body = this.lines.splice(start);
        this.level--;
        this.boundary = outer;
        const unwind = scope.async ? 'futures::FutureExt::catch_unwind(std::panic::AssertUnwindSafe(async' :
            'std::panic::catch_unwind(std::panic::AssertUnwindSafe(||';
        this.open(`let __result = ${unwind}`);
        this.lines.push(...body);
        this.close(scope.async ? ')).await;' : '));');
        if (scope.async && outer) outer.async = true;
        if (scope.returns) {
            this.open('match __result');
            if (outer) outer.returns = true;
            const ret = outer ? 'return Some(v)' : this.returnsValue ? 'return v' : 'return';
            this.line(`Ok(Some(v)) => ${ret},`);
            this.line('Ok(None) => {},');
            this.open('Err(__panic) =>');
        } else this.open('if let Err(__panic) = __result');
        if (s.catchBody) {
            const saved = this.vars;
            if (s.catchVar) {
                this.vars = new Map(saved).set(s.catchVar, 'CaughtError');
                this.line(`let ${rustIdent(s.catchVar)} = ccxt::error::CaughtError::from_panic(__panic);`);
            }
            this.statements(s.catchBody);
            this.vars = saved;
        } else this.line('std::panic::resume_unwind(__panic);');
        this.close();
        if (scope.returns) this.close();
        if (s.finallyBody) this.statements(s.finallyBody);
    }

    private staticTest(call: Call): void {
        const flag = call.method === 'testRequestStatically' ? 'requestTestsFailed' : 'responseTestsFailed';
        const future = this.selfCall(call);
        if (this.boundary) this.boundary.async = true;
        this.open(`if let Err(__e) = std::panic::AssertUnwindSafe(${future}).catch_unwind().await`);
        this.line(`self.${flag} = true;`);
        this.line('let __m = ccxt::error::CaughtError::from_panic(__e);');
        this.line('dump(&[Value::from(format!("[TEST_FAILURE] {}", __m))]);');
        this.close();
    }

    private wsPromises(init: Extract<IRExpr, { kind: 'arrayLit' }>, name: string): boolean {
        if (this.mode !== 'main' || init.elements.length !== 2) return false;
        const [first, second] = init.elements.map(el => el.expr);
        const sequence = first.kind === 'methodCall' && first.method === 'injectWsMessages';
        const inject = sequence ? first : second;
        if (inject.kind !== 'methodCall' || inject.method !== 'injectWsMessages') return false;
        const [exchange, url, messages] = inject.args;
        const exNull = directVarName(exchange) ? 'Value::Null' : this.value(exchange);
        this.line(`preloadWsMessages(${exNull}, ${this.value(url)}, ${this.value(messages)});`);
        if (sequence && second.kind === 'methodCall' && second.method === 'watchAndAssertSequence') {
            this.line(`let ${name} = std::sync::Arc::new(vec![Value::Bool(true), ${this.value(second)}]);`);
        } else if (first.kind === 'funcCall' && first.name === 'callExchangeMethodDynamically') {
            const watch = this.value(first);
            this.line(`let mut __watch = ${watch};`);
            this.open(`if ${this.str(first.args[1])}.starts_with("unWatch")`);
            this.line(`drainWsMessages(${this.mutValRef(exchange)}, ${this.value(url)}).await;`);
            this.lineElse();
            this.line('let mut __count = 0;');
            this.open(`while wsHasQueuedMessages(${exNull}, ${this.value(url)}) && __count < 500`);
            this.line(`__watch = ${watch};`);
            this.line('__count += 1;');
            this.close();
            this.close();
            this.line(`let ${name} = std::sync::Arc::new(vec![__watch, Value::Bool(true)]);`);
        } else throw new Error('Unexpected static WS injection sequence');
        this.vars.set(name, 'List');
        return true;
    }

    private place(e: IRExpr): string {
        if (e.kind === 'varRef') return rustIdent(e.name);
        if (e.kind === 'propGet' && e.target.kind === 'thisRef') return `self.${rustIdent(e.prop)}`;
        if (e.kind === 'cast' || e.kind === 'paren') return this.place(e.expr);
        throw new Error(`Not an assignable test expression: ${e.kind} at ${e.span?.line}`);
    }
    private localTy(e: IRExpr): Ty | undefined {
        if (e.kind === 'varRef') return this.vars.get(e.name);
        if (e.kind === 'propGet' && e.target.kind === 'thisRef') return this.fields.get(e.prop);
        if (e.kind === 'cast' || e.kind === 'paren') return this.localTy(e.expr);
        return undefined;
    }
    private local(e: IRExpr, ty: Ty): Expr {
        const name = this.place(e);
        const move = this.canMove(e);
        switch (ty) {
        case 'bool': case 'i64': case 'f64': case '&str': case '&Value': case '&Exchange':
        case 'Option<bool>': case 'Option<i64>': case 'Option<&str>': case 'Option<&Dict>': case 'Option<&List>':
            return expr(name, ty);
        case '&mut Value': return expr(`(*${name}).clone()`, 'Value');
        case 'Exchange': return expr(`${name}.clone_self()`, ty);
        case 'Book': case 'Cache': return expr(`Value::from(&${name})`);
        case 'Dict': return move ? expr(name, 'Dict') : expr(`Value::from(&${name})`);
        case 'List': return move ? expr(name, 'List') : expr(`Value::from(&${name})`);
        case 'Bytes': return move ? expr(name, 'Bytes') : expr(`Value::from(&${name})`);
        case 'Option<String>': return move ? expr(name, 'Option<String>') : expr(`Value::from(&${name})`);
        case 'CaughtError': return move ? expr(name, 'CaughtError') : expr(`Value::from(&${name})`);
        case 'String': return move ? expr(name, 'String') : expr(`Value::from(${name}.as_str())`);
        case 'Vec<Value>': return move ? expr(name, 'Vec<Value>') : expr(`${name}.clone()`, ty);
        case 'Value': return move ? expr(name, 'Value') : expr(`${name}.clone()`, ty);
        case 'Side': return move ? expr(name, 'Side') : expr(`${name}.clone()`, ty);
        case '()': return expr(name, '()');
        default: return assertNever(ty);
        }
    }
    private value(e: IRExpr): string {
        const u = unwrapped(e);
        if (u.kind === 'arrayLit') return this.arrayLitValue(u);
        if (u.kind === 'dictLit') return this.dictLitValue(u);
        return boxed(this.render(e));
    }
    private arrayLitValue(e: Extract<IRExpr, { kind: 'arrayLit' }>): string {
        if (e.elements.some(el => el.spread)) throw new Error('Unsupported test array spread');
        if (!e.elements.length) return 'Value::Array(Vec::<Value>::new())';
        return `Value::Array(vec![${e.elements.map(el => this.value(el.expr)).join(', ')}])`;
    }
    private listArc(e: IRExpr): string {
        const u = unwrapped(e);
        if (u.kind === 'arrayLit') {
            if (u.elements.some(el => el.spread)) throw new Error('Unsupported test array spread');
            if (!u.elements.length) return 'ccxt::value::List::default()';
            return `std::sync::Arc::new(vec![${u.elements.map(el => this.value(el.expr)).join(', ')}])`;
        }
        return `std::sync::Arc::new(Vec::<Value>::new())`;
    }
    private dictLitEntries(e: Extract<IRExpr, { kind: 'dictLit' }>): string {
        return e.entries.map(entry => {
            if (entry.spread) throw new Error('Unsupported test dictionary spread');
            let keyCode: string;
            const ku = unwrapped(entry.key);
            const kty = this.localTy(ku);
            if (ku.kind === 'strLit') keyCode = `${quote(ku.value)}.to_string()`;
            else if (kty === '&str') keyCode = `${this.place(ku)}.to_string()`;
            else if (kty === 'String') keyCode = this.canMove(ku) ? this.place(ku) : `${this.place(ku)}.as_str().to_owned()`;
            else if (kty === 'Option<&str>') keyCode = `${this.place(ku)}.unwrap_or("null").to_string()`;
            else keyCode = `${this.display(ku)}.to_string()`;
            return `(${keyCode}, ${this.value(entry.value)})`;
        }).join(', ');
    }
    private dictLitValue(e: Extract<IRExpr, { kind: 'dictLit' }>): string {
        if (!e.entries.length) return 'Value::Map(indexmap::IndexMap::new())';
        return `Value::Map(indexmap::IndexMap::from([${this.dictLitEntries(e)}]))`;
    }
    private dictLitArc(e: Extract<IRExpr, { kind: 'dictLit' }>): string {
        if (!e.entries.length) return 'ccxt::value::Dict::default()';
        return `std::sync::Arc::new(indexmap::IndexMap::from([${this.dictLitEntries(e)}]))`;
    }

    private mutValRef(e: IRExpr): string {
        return this.localTy(e) === '&mut Value' ? `&mut *${this.place(e)}` : `&mut ${this.place(e)}`;
    }

    // Produces an expression suitable as a method receiver (`x.as_str()`, `x.len()`, `x.key_read(...)`),
    // with NO leading unary `&` (avoiding Rust's `&x.m()` == `&(x.m())` precedence trap).
    private valueRef(e: IRExpr): string {
        const u = unwrapped(e);
        if (u.kind === 'nullLit') return 'ccxt::value::NULL';
        const ty = this.localTy(u);
        if (ty === 'Value' || ty === '&Value' || ty === '&mut Value') return this.place(u);
        if (u.kind === 'arrGet' || u.kind === 'dictGet') {
            const tgtTy = this.localTy(u.target);
            const key = u.kind === 'dictGet' ? u.key : u.index;
            if (tgtTy === 'List' || tgtTy === 'Vec<Value>') {
                return `${this.place(u.target)}.get(${this.int(key)} as usize).unwrap_or(&ccxt::value::NULL)`;
            }
            if (tgtTy === 'Option<&List>') {
                return `${this.place(u.target)}.and_then(|a| a.get(${this.int(key)} as usize)).unwrap_or(&ccxt::value::NULL)`;
            }
            if (tgtTy === 'Dict' && key.kind === 'strLit') {
                return `${this.place(u.target)}.get(${quote(key.value)}).unwrap_or(&ccxt::value::NULL)`;
            }
            if (tgtTy === 'Option<&Dict>' && key.kind === 'strLit') {
                return `${this.place(u.target)}.and_then(|d| d.get(${quote(key.value)})).unwrap_or(&ccxt::value::NULL)`;
            }
        }
        if (u.kind === 'propGet' && u.target.kind !== 'thisRef') {
            const tgtTy = this.localTy(u.target);
            if (tgtTy === 'Dict') {
                return `${this.place(u.target)}.get(${quote(u.prop)}).unwrap_or(&ccxt::value::NULL)`;
            }
            if (tgtTy === 'Option<&Dict>') {
                return `${this.place(u.target)}.and_then(|d| d.get(${quote(u.prop)})).unwrap_or(&ccxt::value::NULL)`;
            }
        }
        return this.value(u);
    }

    // Produces an expression of type `&Value` (for function args, `matches!`, `==`).
    // NEVER chain `.method()` directly onto the result of `borrowValue` — use `valueRef` instead.
    private borrowValue(e: IRExpr): string {
        const u = unwrapped(e);
        if (u.kind === 'nullLit') return '&ccxt::value::NULL';
        const ty = this.localTy(u);
        if (ty === '&Value') return this.place(u);
        if (ty === '&mut Value') return `&*${this.place(u)}`;
        if (ty === 'Value') return `&${this.place(u)}`;
        if (u.kind === 'arrGet' || u.kind === 'dictGet') {
            const tgtTy = this.localTy(u.target);
            const key = u.kind === 'dictGet' ? u.key : u.index;
            if (tgtTy === 'List' || tgtTy === 'Vec<Value>') {
                return `${this.place(u.target)}.get(${this.int(key)} as usize).unwrap_or(&ccxt::value::NULL)`;
            }
            if (tgtTy === 'Option<&List>') {
                return `${this.place(u.target)}.and_then(|a| a.get(${this.int(key)} as usize)).unwrap_or(&ccxt::value::NULL)`;
            }
            if (tgtTy === 'Dict' && key.kind === 'strLit') {
                return `${this.place(u.target)}.get(${quote(key.value)}).unwrap_or(&ccxt::value::NULL)`;
            }
            if (tgtTy === 'Option<&Dict>' && key.kind === 'strLit') {
                return `${this.place(u.target)}.and_then(|d| d.get(${quote(key.value)})).unwrap_or(&ccxt::value::NULL)`;
            }
        }
        if (u.kind === 'propGet' && u.target.kind !== 'thisRef') {
            const tgtTy = this.localTy(u.target);
            if (tgtTy === 'Dict') {
                return `${this.place(u.target)}.get(${quote(u.prop)}).unwrap_or(&ccxt::value::NULL)`;
            }
            if (tgtTy === 'Option<&Dict>') {
                return `${this.place(u.target)}.and_then(|d| d.get(${quote(u.prop)})).unwrap_or(&ccxt::value::NULL)`;
            }
        }
        return `&${this.value(u)}`;
    }

    // Produces an iterator `Option<&IndexMap<String, Value>>` for dictKeys/dictValues/forIn.
    private mapIter(e: IRExpr): string {
        const ty = this.localTy(e);
        if (ty === 'Dict') return `Some(${this.place(e)}.as_ref()).into_iter()`;
        if (ty === 'Option<&Dict>') return `${this.place(e)}.map(|d| d.as_ref()).into_iter()`;
        return `${this.valueRef(e)}.as_map().into_iter()`;
    }

    // Produces an expression implementing `Display` matching `Value::fmt`, without cloning.
    private display(e: IRExpr): string {
        const u = unwrapped(e);
        if (u.kind === 'strLit') return quote(u.value);
        if (u.kind === 'intLit') return `${u.raw ?? u.value}i64`;
        if (u.kind === 'floatLit') return `${u.value}f64`;
        if (u.kind === 'boolLit') return String(u.value);
        if (u.kind === 'nullLit') return '"null"';
        const ty = this.localTy(u);
        if (ty === '&mut Value') return `&*${this.place(u)}`;
        if (ty === 'Value' || ty === '&Value' || ty === 'String' || ty === '&str'
            || ty === 'i64' || ty === 'f64' || ty === 'bool' || ty === 'CaughtError') {
            return this.place(u);
        }
        if (ty === 'Option<String>') return `${this.place(u)}.as_deref().unwrap_or("null")`;
        if (ty === 'Option<&str>') return `${this.place(u)}.unwrap_or("null")`;
        if (ty === 'Option<bool>') return `${this.place(u)}.map_or(Value::Null, Value::Bool)`;
        if (ty === 'Option<i64>') return `Value::from(${this.place(u)})`;
        if (u.kind === 'arrGet' || u.kind === 'dictGet') {
            const tgtTy = this.localTy(u.target);
            const key = u.kind === 'dictGet' ? u.key : u.index;
            if (tgtTy === 'List' || tgtTy === 'Vec<Value>') {
                return `${this.place(u.target)}.get(${this.int(key)} as usize).unwrap_or(&ccxt::value::NULL)`;
            }
            if (tgtTy === 'Option<&List>') {
                return `${this.place(u.target)}.and_then(|a| a.get(${this.int(key)} as usize)).unwrap_or(&ccxt::value::NULL)`;
            }
            if (tgtTy === 'Dict' && key.kind === 'strLit') {
                return `${this.place(u.target)}.get(${quote(key.value)}).unwrap_or(&ccxt::value::NULL)`;
            }
            if (tgtTy === 'Option<&Dict>' && key.kind === 'strLit') {
                return `${this.place(u.target)}.and_then(|d| d.get(${quote(key.value)})).unwrap_or(&ccxt::value::NULL)`;
            }
        }
        if (u.kind === 'funcCall' && u.name === 'getRootException') return this.display(u.args[0]);
        if (u.kind === 'funcCall' && u.name === 'convertAscii') return this.display(u.args[0]);
        if (u.kind === 'funcCall' && u.name === 'exceptionMessage') return `${this.place(u.args[0])}.message()`;
        const r = this.render(u);
        if (r.ty === 'Value' || r.ty === '&Value' || r.ty === 'String' || r.ty === '&str'
            || r.ty === 'i64' || r.ty === 'f64' || r.ty === 'bool' || r.ty === 'CaughtError') {
            return r.code;
        }
        return boxed(r);
    }

    // Produces an `impl KeyRead` argument without cloning.
    private keyReadArg(e: IRExpr): string {
        const ty = this.localTy(e);
        if (ty === '&Value' || ty === 'Option<&Dict>') return this.place(e);
        if (ty === '&mut Value') return `&*${this.place(e)}`;
        if (ty === 'Option<&List>') return `${this.place(e)}.map(|a| a.as_slice()).unwrap_or(&[])`;
        if (ty === 'Value' || ty === 'Dict' || ty === 'List' || ty === 'Vec<Value>') return `&${this.place(e)}`;
        return this.borrowValue(e);
    }

    // Produces an `impl ccxt::value::ScalarArg` argument without cloning.
    private scalarArg(e: IRExpr): string {
        const u = unwrapped(e);
        if (u.kind === 'strLit') return quote(u.value);
        if (u.kind === 'intLit') return `${u.raw ?? u.value}i64`;
        if (u.kind === 'floatLit') return `${u.value}f64`;
        if (u.kind === 'nullLit') return '&ccxt::value::NULL';
        const ty = this.localTy(u);
        if (ty === '&mut Value') return `&*${this.place(u)}`;
        if (ty === '&Value' || ty === '&str' || ty === 'i64' || ty === 'f64' || ty === 'Option<i64>' || ty === 'Option<&str>') {
            return this.place(u);
        }
        if (ty === 'Value' || ty === 'String' || ty === 'Option<String>') return `&${this.place(u)}`;
        if (u.kind === 'arrGet' || u.kind === 'dictGet') {
            const tgtTy = this.localTy(u.target);
            if (tgtTy === 'List' || tgtTy === 'Vec<Value>' || tgtTy === 'Option<&List>' || tgtTy === 'Dict' || tgtTy === 'Option<&Dict>') {
                return this.borrowValue(u);
            }
        }
        const r = this.render(u);
        if (r.ty === 'Value' || r.ty === '&Value' || r.ty === 'String' || r.ty === '&str'
            || r.ty === 'i64' || r.ty === 'f64' || r.ty === 'Option<i64>' || r.ty === 'Option<String>' || r.ty === 'Option<&str>') {
            return r.code;
        }
        return boxed(r);
    }

    // Produces `&(impl PreciseArg + ?Sized)` without cloning.
    private preciseArg(e: IRExpr): string {
        const u = unwrapped(e);
        if (u.kind === 'strLit') return quote(u.value);
        const ty = this.localTy(u);
        if (ty === '&mut Value') return `&*${this.place(u)}`;
        if (ty === '&Value' || ty === '&str') return this.place(u);
        if (ty === 'Value' || ty === 'String' || ty === 'Option<String>') return `&${this.place(u)}`;
        if (ty === 'Option<&str>') return `&Value::from(${this.place(u)})`;
        return this.borrowValue(u);
    }

    // Produces an `impl Rows` argument (BaseCore only).
    private rowsArg(e: IRExpr): string {
        const ty = this.localTy(e);
        if (ty === '&Value') return this.place(e);
        if (ty === '&mut Value') return `&*${this.place(e)}`;
        if (ty === 'Value' || ty === 'List' || ty === 'Dict') return `&${this.place(e)}`;
        return this.value(e);
    }

    // Produces an `impl InArrayNeedle` argument (BaseCore only).
    private needleArg(e: IRExpr): string {
        const u = unwrapped(e);
        if (u.kind === 'strLit') return quote(u.value);
        if (u.kind === 'intLit') return `${u.raw ?? u.value}i64`;
        if (u.kind === 'floatLit') return `${u.value}f64`;
        if (u.kind === 'boolLit') return String(u.value);
        const ty = this.localTy(u);
        if (ty === '&mut Value') return `&*${this.place(u)}`;
        if (ty === '&Value' || ty === '&str' || ty === 'i64' || ty === 'f64' || ty === 'bool' || ty === 'Option<i64>') {
            return this.place(u);
        }
        if (ty === 'Value' || ty === 'String' || ty === 'Option<String>') return `&${this.place(u)}`;
        if (ty === 'Option<&str>') return `Value::from(${this.place(u)})`;
        return this.borrowValue(u);
    }

    // Produces an `impl ContainerArg` argument (BaseCore only).
    private containerArg(e: IRExpr): string {
        const ty = this.localTy(e);
        if (ty === '&Value' || ty === 'Option<&Dict>' || ty === 'Option<&List>') return this.place(e);
        if (ty === '&mut Value') return `&*${this.place(e)}`;
        if (ty === 'Value' || ty === 'List' || ty === 'Vec<Value>' || ty === 'Dict') return `&${this.place(e)}`;
        return this.value(e);
    }

    // Produces an `impl ExtendHead` argument.
    private extendHead(e: IRExpr): string {
        const ty = this.localTy(e);
        if (ty === '&Value') return this.place(e);
        if (ty === '&mut Value') return `&*${this.place(e)}`;
        if (ty === 'Value' || ty === 'Dict') return this.canMove(e) ? this.place(e) : `&${this.place(e)}`;
        return this.value(e);
    }

    // Produces an `impl MergeOperands` argument.
    private mergeOperands(args: IRExpr[]): string {
        if (args.length === 1) {
            const a = args[0];
            const ty = this.localTy(a);
            if (ty === '&Value') return `&[${this.place(a)}]`;
            if (ty === '&mut Value') return `&[&*${this.place(a)}]`;
            if ((ty === 'Value' || ty === 'Dict') && !this.canMove(a)) return `&[&${this.place(a)}]`;
            const u = unwrapped(a);
            if (u.kind === 'arrGet' || u.kind === 'dictGet') {
                const tgtTy = this.localTy(u.target);
                if (tgtTy === 'List' || tgtTy === 'Vec<Value>' || tgtTy === 'Option<&List>' || tgtTy === 'Dict' || tgtTy === 'Option<&Dict>') {
                    return `&[${this.borrowValue(u)}]`;
                }
            }
        }
        return `&[${args.map(a => this.value(a)).join(', ')}]`;
    }

    // Produces an `impl Into<Value>` argument (BaseCore / Cache / Side).
    private intoValueArg(e: IRExpr): string {
        const u = unwrapped(e);
        if (u.kind === 'strLit') return quote(u.value);
        if (u.kind === 'intLit') return `${u.raw ?? u.value}i64`;
        if (u.kind === 'floatLit') return `${u.value}f64`;
        if (u.kind === 'boolLit') return String(u.value);
        const ty = this.localTy(u);
        if (ty === 'List') return this.canMove(u) ? `Value::Arr(${this.place(u)})` : `&${this.place(u)}`;
        if (ty === 'Bytes' || ty === 'Dict' || ty === 'Book' || ty === 'Cache' || ty === 'CaughtError' || ty === 'Option<String>') {
            return this.canMove(u) && ty !== 'Book' && ty !== 'Cache' ? this.place(u) : `&${this.place(u)}`;
        }
        if (ty === 'String') return this.canMove(u) ? this.place(u) : `${this.place(u)}.as_str()`;
        if (ty === '&str' || ty === 'bool' || ty === 'i64' || ty === 'f64' || ty === 'Option<i64>' || ty === 'Option<&str>' || ty === 'Option<&Dict>') {
            return this.place(u);
        }
        return this.value(u);
    }

    // Produces an `impl Borrow<Value>` argument.
    private borrowValArg(e: IRExpr): string {
        const ty = this.localTy(e);
        if (ty === '&Value') return this.place(e);
        if (ty === '&mut Value') return `&*${this.place(e)}`;
        if (ty === 'Value') return `&${this.place(e)}`;
        return this.borrowValue(e);
    }

    // Produces an `impl EncodeOperand` argument (BaseCore only).
    private encodeOperand(e: IRExpr): string {
        const ty = this.localTy(e);
        if (ty === '&Value') return this.place(e);
        if (ty === '&mut Value') return `&*${this.place(e)}`;
        if (ty === 'Value' || ty === 'Dict' || ty === 'List' || ty === 'Bytes') return `&${this.place(e)}`;
        return this.value(e);
    }

    // Produces an `impl OmitSource` / `impl OmitKeys` argument (BaseCore only).
    private omitSource(e: IRExpr): string {
        const ty = this.localTy(e);
        if (ty === '&Value') return this.place(e);
        if (ty === '&mut Value') return `&*${this.place(e)}`;
        if (ty === 'Value' || ty === 'Dict') return this.canMove(e) ? this.place(e) : `&${this.place(e)}`;
        return this.value(e);
    }
    private omitKeys(e: IRExpr): string {
        const u = unwrapped(e);
        if (u.kind === 'arrayLit' && u.elements.every(el => !el.spread && unwrapped(el.expr).kind === 'strLit')) {
            return `&[${u.elements.map(el => quote((unwrapped(el.expr) as Extract<IRExpr, { kind: 'strLit' }>).value)).join(', ')}]`;
        }
        return this.value(u);
    }

    private bool(e: IRExpr): string {
        const u = unwrapped(e);
        if (u.kind === 'boolLit') return String(u.value);
        const ty = this.localTy(u);
        if (ty !== undefined) {
            const name = this.place(u);
            switch (ty) {
            case 'bool': return name;
            case 'i64': return `(${name} != 0i64)`;
            case 'f64': return `(${name} != 0.0f64)`;
            case '&str': case 'String': case 'Vec<Value>': case 'List': case 'Dict': return `!${name}.is_empty()`;
            case 'Option<bool>': return `(${name} == Some(true))`;
            case 'Option<i64>': return `${name}.is_some_and(|n| n != 0)`;
            case 'Option<String>': return `${name}.as_deref().is_some_and(|s| !s.is_empty())`;
            case 'Option<&str>': return `${name}.is_some_and(|s| !s.is_empty())`;
            case 'Option<&Dict>': return `${name}.is_some_and(|d| !d.is_empty())`;
            case 'Option<&List>': return `${name}.is_some_and(|a| !a.is_empty())`;
            case 'Value': return `crate::test_helpers::Truthy::truthy(&${name})`;
            case '&Value': return `crate::test_helpers::Truthy::truthy(${name})`;
            case '&mut Value': return `crate::test_helpers::Truthy::truthy(&*${name})`;
            default: break;
            }
        }
        if (u.kind === 'arrGet' || u.kind === 'dictGet') {
            const tgtTy = this.localTy(u.target);
            if (tgtTy === 'List' || tgtTy === 'Vec<Value>' || tgtTy === 'Option<&List>' || tgtTy === 'Dict' || tgtTy === 'Option<&Dict>') {
                return `crate::test_helpers::Truthy::truthy(${this.borrowValue(u)})`;
            }
        }
        const v = this.render(u);
        switch (v.ty) {
        case 'bool': return v.code;
        case 'i64': return `(${v.code} != 0i64)`;
        case 'f64': return `(${v.code} != 0.0f64)`;
        case '&str': case 'String': case 'Vec<Value>': case 'List': case 'Dict': return `!${v.code}.is_empty()`;
        case 'Option<bool>': return `(${v.code} == Some(true))`;
        case 'Option<i64>': return `${v.code}.is_some_and(|n| n != 0)`;
        case 'Option<String>': return `${v.code}.as_deref().is_some_and(|s| !s.is_empty())`;
        case 'Option<&str>': return `${v.code}.is_some_and(|s| !s.is_empty())`;
        case '&Value': return `crate::test_helpers::Truthy::truthy(${v.code})`;
        default: return `crate::test_helpers::Truthy::truthy(&${boxed(v)})`;
        }
    }
    private int(e: IRExpr): string {
        const u = unwrapped(e);
        if (u.kind === 'intLit') return `${u.raw ?? u.value}i64`;
        if (u.kind === 'floatLit') return `(${u.value}f64 as i64)`;
        const ty = this.localTy(u);
        if (ty !== undefined) {
            const name = this.place(u);
            if (ty === 'i64') return name;
            if (ty === 'f64') return `(${name} as i64)`;
            if (ty === 'Option<i64>') return `${name}.unwrap_or_default()`;
            if (ty === 'Value' || ty === '&Value' || ty === '&mut Value') return `${name}.as_f64().unwrap_or_default() as i64`;
        }
        if (u.kind === 'arrGet' || u.kind === 'dictGet') {
            const tgtTy = this.localTy(u.target);
            if (tgtTy === 'List' || tgtTy === 'Vec<Value>' || tgtTy === 'Option<&List>' || tgtTy === 'Dict' || tgtTy === 'Option<&Dict>') {
                return `${this.valueRef(u)}.as_f64().unwrap_or_default() as i64`;
            }
        }
        const v = this.render(u);
        if (v.ty === 'i64') return v.code;
        if (v.ty === 'f64') return `(${v.code} as i64)`;
        if (v.ty === 'Option<i64>') return `${v.code}.unwrap_or_default()`;
        return `${boxed(v)}.as_f64().unwrap_or_default() as i64`;
    }
    private floatExpr(e: IRExpr): string {
        const u = unwrapped(e);
        if (u.kind === 'floatLit') return `${u.value}f64`;
        if (u.kind === 'intLit') return `(${u.raw ?? u.value}i64 as f64)`;
        const ty = this.localTy(u);
        if (ty !== undefined) {
            const name = this.place(u);
            if (ty === 'f64') return name;
            if (ty === 'i64') return `(${name} as f64)`;
            if (ty === 'Option<i64>') return `${name}.map_or(f64::NAN, |n| n as f64)`;
            if (ty === 'Value' || ty === '&Value' || ty === '&mut Value') return `${name}.as_f64().unwrap_or(f64::NAN)`;
        }
        if (u.kind === 'arrGet' || u.kind === 'dictGet') {
            const tgtTy = this.localTy(u.target);
            if (tgtTy === 'List' || tgtTy === 'Vec<Value>' || tgtTy === 'Option<&List>' || tgtTy === 'Dict' || tgtTy === 'Option<&Dict>') {
                return `${this.valueRef(u)}.as_f64().unwrap_or(f64::NAN)`;
            }
        }
        const v = this.render(u);
        if (v.ty === 'f64') return v.code;
        if (v.ty === 'i64') return `(${v.code} as f64)`;
        if (v.ty === 'Option<i64>') return `${v.code}.map_or(f64::NAN, |n| n as f64)`;
        return `${boxed(v)}.as_f64().unwrap_or(f64::NAN)`;
    }
    private str(e: IRExpr): string {
        const u = unwrapped(e);
        if (u.kind === 'strLit') return quote(u.value);
        if (u.kind === 'varRef' && u.cryptoAlgo) return quote(u.cryptoAlgo);
        const ty = this.localTy(u);
        if (ty === '&str') return this.place(u);
        if (ty === 'String') return `${this.place(u)}.as_str()`;
        if (ty === 'Option<&str>') return `${this.place(u)}.unwrap_or_default()`;
        if (ty === 'Option<String>') return `${this.place(u)}.as_deref().unwrap_or_default()`;
        if (ty === 'Value' || ty === '&Value' || ty === '&mut Value') return `${this.place(u)}.as_str().unwrap_or_default()`;
        if (u.kind === 'arrGet' || u.kind === 'dictGet') {
            const tgtTy = this.localTy(u.target);
            if (tgtTy === 'List' || tgtTy === 'Vec<Value>' || tgtTy === 'Option<&List>' || tgtTy === 'Dict' || tgtTy === 'Option<&Dict>') {
                return `${this.valueRef(u)}.as_str().unwrap_or_default()`;
            }
        }
        const r = this.render(u);
        if (r.ty === '&str') return r.code;
        if (r.ty === 'String') return `${r.code}.as_str()`;
        if (r.ty === 'Option<&str>') return `${r.code}.unwrap_or_default()`;
        if (r.ty === 'Option<String>') return `${r.code}.as_deref().unwrap_or_default()`;
        return `${boxed(r)}.as_str().unwrap_or_default()`;
    }
    private stringOwned(e: IRExpr): string {
        const u = unwrapped(e);
        if (u.kind === 'strLit') return `String::from(${quote(u.value)})`;
        const ty = this.localTy(u);
        if (ty === 'String') return this.canMove(u) ? this.place(u) : `${this.place(u)}.as_str().to_owned()`;
        if (ty === '&str') return `${this.place(u)}.to_owned()`;
        if (ty === 'Option<&str>') return `${this.place(u)}.unwrap_or_default().to_owned()`;
        if (ty === 'Option<String>') return `${this.place(u)}.as_deref().unwrap_or_default().to_owned()`;
        const r = this.render(u);
        if (r.ty === 'String') return r.code;
        if (r.ty === '&str') return `${r.code}.to_owned()`;
        if (r.ty === 'Option<&str>') return `${r.code}.unwrap_or_default().to_owned()`;
        if (r.ty === 'Option<String>') return `${r.code}.unwrap_or_default()`;
        return `${boxed(r)}.as_str().unwrap_or_default().to_owned()`;
    }
    private optStringOwned(e: IRExpr): string {
        const u = unwrapped(e);
        if (u.kind === 'nullLit') return 'None';
        if (u.kind === 'strLit') return `Some(String::from(${quote(u.value)}))`;
        const ty = this.localTy(u);
        if (ty === 'Option<String>') return this.canMove(u) ? this.place(u) : `${this.place(u)}.as_deref().map(str::to_owned)`;
        if (ty === 'String') return this.canMove(u) ? `Some(${this.place(u)})` : `Some(${this.place(u)}.as_str().to_owned())`;
        if (ty === '&str') return `Some(${this.place(u)}.to_owned())`;
        if (ty === 'Option<&str>') return `${this.place(u)}.map(str::to_owned)`;
        if (ty === 'Value' || ty === '&Value' || ty === '&mut Value') return `${this.place(u)}.as_str().map(str::to_owned)`;
        const r = this.render(u);
        if (r.ty === 'Option<String>') return r.code;
        if (r.ty === 'String') return `Some(${r.code})`;
        if (r.ty === '&str') return `Some(${r.code}.to_owned())`;
        if (r.ty === 'Option<&str>') return `${r.code}.map(str::to_owned)`;
        return `${boxed(r)}.as_str().map(str::to_owned)`;
    }
    private optStr(e?: IRExpr): string {
        if (!e) return 'None';
        const u = unwrapped(e);
        if (u.kind === 'nullLit') return 'None';
        if (u.kind === 'strLit' || (u.kind === 'varRef' && u.cryptoAlgo)) return `Some(${this.str(u)})`;
        const ty = this.localTy(u);
        if (ty === '&str') return `Some(${this.place(u)})`;
        if (ty === 'String') return `Some(${this.place(u)}.as_str())`;
        if (ty === 'Option<&str>') return this.place(u);
        if (ty === 'Option<String>') return `${this.place(u)}.as_deref()`;
        if (ty === 'Value' || ty === '&Value' || ty === '&mut Value') return `${this.place(u)}.as_str()`;
        return `${this.valueRef(u)}.as_str()`;
    }
    private dict(e: IRExpr): string {
        const u = unwrapped(e);
        if (u.kind === 'dictLit') return this.dictLitArc(u);
        const ty = this.localTy(u);
        if (ty === 'Dict') {
            const name = this.place(u);
            return this.canMove(u) ? name : `if let Value::Dict(d) = Value::from(&${name}) { d } else { Default::default() }`;
        }
        return `if let Value::Dict(d) = ${this.value(u)} { d } else { Default::default() }`;
    }
    private awaitCall(code: string): string {
        if (this.boundary) this.boundary.async = true;
        return `${code}.await`;
    }

    private flattenStrConcat(e: IRExpr, out: IRExpr[]): void {
        const u = unwrapped(e);
        if (u.kind === 'strConcat') {
            this.flattenStrConcat(u.left, out);
            this.flattenStrConcat(u.right, out);
        } else {
            out.push(u);
        }
    }

    private render(e: IRExpr): Expr {
        switch (e.kind) {
        case 'strLit': return expr(quote(e.value), '&str');
        case 'intLit': return expr(`${e.raw ?? e.value}i64`, 'i64');
        case 'floatLit': return expr(`${e.value}f64`, 'f64');
        case 'boolLit': return expr(String(e.value), 'bool');
        case 'nullLit': return expr('Value::Null');
        case 'arrayLit': return expr(this.listArc(e), 'List');
        case 'dictLit': return expr(this.dictLitValue(e));
        case 'varRef': {
            if (e.cryptoAlgo) return expr(quote(e.cryptoAlgo), '&str');
            if (e.isClassOrConst) return expr(`ccxt::runtime::${e.name}`, 'i64');
            return this.local(e, this.vars.get(e.name) ?? 'Value');
        }
        case 'thisRef': throw new Error('Test runner cannot be passed as a Value');
        case 'propGet': {
            if (e.target.kind === 'thisRef') return this.local(e, this.fields.get(e.prop) ?? 'Value');
            const ty = this.localTy(e.target);
            if (ty === 'Exchange' || ty === '&Exchange') return expr(`${this.place(e.target)}.prop(&Value::from(${quote(e.prop)}))`);
            if (ty === 'Cache' && e.prop === 'hashmap') return expr(`${this.place(e.target)}.hashmap()`, 'Dict');
            const field = rustSnakeCase(e.prop);
            if (e.target.kind === 'varRef' && e.target.name === 'exchange' && EXCHANGE_FIELDS.has(field)) {
                return expr(`exchange.${field}()`);
            }
            if (ty === 'Dict') return expr(`(&${this.place(e.target)}).key_read(${quote(e.prop)})`);
            if (ty === 'Option<&Dict>') return expr(`${this.place(e.target)}.key_read(${quote(e.prop)})`);
            return expr(`${this.valueRef(e.target)}.key_read(${quote(e.prop)})`);
        }
        case 'propSet': case 'dictSet': case 'arrSet': return this.set(e);
        case 'strConcat': {
            const parts: IRExpr[] = [];
            this.flattenStrConcat(e, parts);
            const fmt = '{}'.repeat(parts.length);
            return expr(`format!(${quote(fmt)}, ${parts.map(p => this.display(p)).join(', ')})`, 'String');
        }
        case 'numAdd': case 'arith': return this.arithmetic(e);
        case 'arrLen': case 'strLen': case 'dictLen': case 'bytesLen': {
            const ty = this.localTy(e.target);
            if (ty === 'Side') return expr(`${this.place(e.target)}.length()`);
            if (ty === 'Cache') return expr(`${this.place(e.target)}.size()`, 'i64');
            if (ty === 'String' || ty === '&str') return expr(`(${this.place(e.target)}.chars().count() as i64)`, 'i64');
            if (ty === 'Option<String>') return expr(`(${this.place(e.target)}.as_deref().map_or(0, |s| s.chars().count()) as i64)`, 'i64');
            if (ty === 'Option<&str>') return expr(`(${this.place(e.target)}.map_or(0, |s| s.chars().count()) as i64)`, 'i64');
            if (ty === 'Vec<Value>' || ty === 'List' || ty === 'Dict') return expr(`(${this.place(e.target)}.len() as i64)`, 'i64');
            if (ty === 'Bytes') return expr(`(${this.place(e.target)}.0.len() as i64)`, 'i64');
            if (ty === 'Option<&Dict>') return expr(`(${this.place(e.target)}.map_or(0, |d| d.len()) as i64)`, 'i64');
            if (ty === 'Option<&List>') return expr(`(${this.place(e.target)}.map_or(0, |a| a.len()) as i64)`, 'i64');
            return expr(`(${this.valueRef(e.target)}.len() as i64)`, 'i64');
        }
        case 'dictGet': case 'arrGet': case 'strGet': {
            const key = e.kind === 'dictGet' ? e.key : e.index;
            const ty = this.localTy(e.target);
            if (ty === 'Exchange' || ty === '&Exchange') return expr(`${this.place(e.target)}.prop(${this.borrowValue(key)})`);
            if (ty === 'Book' && key.kind === 'strLit') return expr(`${this.place(e.target)}.book_field(${quote(key.value)})`);
            if (ty === 'Side') return expr(`${this.place(e.target)}.level(${this.borrowValue(key)})`);
            if (ty === 'Vec<Value>' || ty === 'List') {
                const tgtName = directVarName(e.target);
                if (tgtName && this.analysis.stringLists.has(tgtName)) {
                    return expr(`${this.place(e.target)}.get(${this.int(key)} as usize).and_then(Value::as_str)`, 'Option<&str>');
                }
                return expr(`(&${this.place(e.target)}).read(&Value::Int(${this.int(key)}))`);
            }
            if (ty === 'Option<&List>') {
                return expr(`${this.place(e.target)}.map(|a| a.as_slice()).unwrap_or(&[]).read(&Value::Int(${this.int(key)}))`);
            }
            if (ty === 'Dict') {
                return expr(key.kind === 'strLit' ? `(&${this.place(e.target)}).key_read(${quote(key.value)})` : `(&${this.place(e.target)}).read(${this.borrowValue(key)})`);
            }
            if (ty === 'Option<&Dict>') {
                return expr(key.kind === 'strLit' ? `${this.place(e.target)}.key_read(${quote(key.value)})` : `${this.place(e.target)}.read(${this.borrowValue(key)})`);
            }
            if (ty === 'String' || ty === '&str') {
                return expr(`${this.place(e.target)}.chars().nth(${this.int(key)} as usize).map_or(Value::Null, |c| Value::from(c.to_string()))`);
            }
            const target = this.valueRef(e.target);
            return expr(key.kind === 'strLit' ? `${target}.key_read(${quote(key.value)})` : `${target}.read(${this.borrowValue(key)})`);
        }
        case 'dictHasKey': {
            if (e.target.kind === 'propGet' && e.target.prop === 'markets' && e.target.target.kind === 'varRef' &&
                e.target.target.name === 'exchange' && this.mode !== 'base') {
                return expr(`${SHARED}::market_exists(${this.borrowValue(e.target.target)}, ${this.borrowValue(e.key)})`, 'bool');
            }
            const keyStr = this.dictContainsKeyArg(e.key);
            const ty = this.localTy(e.target);
            if (ty === 'Dict') return expr(`${this.place(e.target)}.contains_key(${keyStr})`, 'bool');
            if (ty === 'Option<&Dict>') return expr(`${this.place(e.target)}.is_some_and(|d| d.contains_key(${keyStr}))`, 'bool');
            return expr(`${this.valueRef(e.target)}.as_map().is_some_and(|d| d.contains_key(${keyStr}))`, 'bool');
        }
        case 'dictKeys':
            return expr(`std::sync::Arc::new(${this.mapIter(e.target)}.flat_map(indexmap::IndexMap::keys).map(|k| Value::from(k.as_str())).collect::<Vec<Value>>())`, 'List');
        case 'dictValues': {
            const u = unwrapped(e.target);
            const ty = this.localTy(u);
            if (ty === 'Dict' && this.canMove(u)) {
                return expr(`std::sync::Arc::new(std::sync::Arc::unwrap_or_clone(${this.place(u)}).into_values().collect::<Vec<Value>>())`, 'List');
            }
            if (ty === 'Value' && this.canMove(u)) {
                return expr(`std::sync::Arc::new(if let Value::Dict(__m) = ${this.place(u)} { std::sync::Arc::unwrap_or_clone(__m).into_values().collect::<Vec<Value>>() } else { Vec::new() })`, 'List');
            }
            if (ty === undefined) {
                return expr(`std::sync::Arc::new(if let Value::Dict(__m) = ${this.value(u)} { std::sync::Arc::unwrap_or_clone(__m).into_values().collect::<Vec<Value>>() } else { Vec::new() })`, 'List');
            }
            return expr(`std::sync::Arc::new(${this.mapIter(u)}.flat_map(indexmap::IndexMap::values).cloned().collect::<Vec<Value>>())`, 'List');
        }
        case 'strIncludes': return expr(`${this.str(e.target)}.contains(${this.str(e.search)})`, 'bool');
        case 'strIndexOf': return expr(`${this.str(e.target)}.find(${this.str(e.search)}).map_or(-1i64, |i| i as i64)`, 'i64');
        case 'strStartsWith': return expr(`${this.str(e.target)}.starts_with(${this.str(e.prefix)})`, 'bool');
        case 'strEndsWith': return expr(`${this.str(e.target)}.ends_with(${this.str(e.suffix)})`, 'bool');
        case 'strSplit': return expr(`std::sync::Arc::new(${this.str(e.target)}.split(${this.str(e.sep)}).map(Value::from).collect::<Vec<Value>>())`, 'List');
        case 'strReplace': case 'strReplaceAll': {
            const replace = e.kind === 'strReplace' ? 'replacen' : 'replace';
            return expr(`${this.str(e.target)}.${replace}(${this.str(e.search)}, ${this.str(e.replacement)}${replace === 'replacen' ? ', 1' : ''})`, 'String');
        }
        case 'strToLower': case 'strToUpper': case 'strTrim': {
            const op = e.kind === 'strToLower' ? 'to_lowercase()' : e.kind === 'strToUpper' ? 'to_uppercase()' : 'trim().to_owned()';
            const ty = this.localTy(e.target);
            if (ty === 'String' || ty === '&str') return expr(`${this.place(e.target)}.${op}`, 'String');
            if (ty === 'Option<String>') return expr(`${this.place(e.target)}.as_deref().map(|s| s.${op})`, 'Option<String>');
            if (ty === 'Option<&str>') return expr(`${this.place(e.target)}.map(|s| s.${op})`, 'Option<String>');
            const u = unwrapped(e.target);
            if (u.kind === 'arrGet') {
                const tgtName = directVarName(u.target);
                if (tgtName && this.analysis.stringLists.has(tgtName)) {
                    return expr(`${this.place(u.target)}.get(${this.int(u.index)} as usize).and_then(Value::as_str).map(|s| s.${op})`, 'Option<String>');
                }
            }
            return expr(`${this.valueRef(e.target)}.as_str().map(|s| Value::from(s.${op})).unwrap_or(Value::Null)`);
        }
        case 'toString': {
            const ty = this.localTy(e.target);
            if (ty === 'String') return this.canMove(e.target) ? expr(this.place(e.target), 'String') : expr(`${this.place(e.target)}.as_str().to_owned()`, 'String');
            return expr(`${this.display(e.target)}.to_string()`, 'String');
        }
        case 'arrJoin': {
            const ty = this.localTy(e.target);
            if (ty === 'Vec<Value>' || ty === 'List') {
                return expr(`${this.place(e.target)}.iter().map(ToString::to_string).collect::<Vec<_>>().join(${this.str(e.sep)})`, 'String');
            }
            if (ty === 'Option<&List>') {
                return expr(`${this.place(e.target)}.into_iter().flat_map(|a| a.iter()).map(ToString::to_string).collect::<Vec<_>>().join(${this.str(e.sep)})`, 'String');
            }
            return expr(`${this.valueRef(e.target)}.as_array().into_iter().flatten().map(ToString::to_string).collect::<Vec<_>>().join(${this.str(e.sep)})`, 'String');
        }
        case 'arrPush': {
            const item = this.value(e.item);
            const dest = this.place(e.target);
            const ty = this.localTy(e.target);
            if (ty === 'Vec<Value>') return expr(`${dest}.push(${item})`, '()');
            if (ty === 'List') return expr(`{ let item = ${item}; std::sync::Arc::make_mut(&mut ${dest}).push(item); }`, '()');
            return expr(`{ let item = ${item}; if let Value::Arr(a) = ${this.mutValRef(e.target)} { std::sync::Arc::make_mut(a).push(item); } }`, '()');
        }
        case 'arrIncludes': {
            const ty = this.localTy(e.target);
            if (ty === 'Vec<Value>' || ty === 'List') return expr(`${this.place(e.target)}.contains(${this.borrowValue(e.item)})`, 'bool');
            if (ty === 'Option<&List>') return expr(`${this.place(e.target)}.is_some_and(|a| a.contains(${this.borrowValue(e.item)}))`, 'bool');
            return expr(`${this.valueRef(e.target)}.as_array().is_some_and(|a| a.contains(${this.borrowValue(e.item)}))`, 'bool');
        }
        case 'arrIndexOf': {
            const ty = this.localTy(e.target);
            if (ty === 'Vec<Value>' || ty === 'List') return expr(`${this.place(e.target)}.iter().position(|v| v == ${this.borrowValue(e.item)}).map_or(-1i64, |i| i as i64)`, 'i64');
            if (ty === 'Option<&List>') return expr(`${this.place(e.target)}.into_iter().flat_map(|a| a.iter()).position(|v| v == ${this.borrowValue(e.item)}).map_or(-1i64, |i| i as i64)`, 'i64');
            return expr(`${this.valueRef(e.target)}.as_array().into_iter().flatten().position(|v| v == ${this.borrowValue(e.item)}).map_or(-1i64, |i| i as i64)`, 'i64');
        }
        case 'jsonParse': case 'jsonStringify': return this.json(e.kind, e.arg);
        case 'promiseAll': return this.render(e.arg);
        case 'parseFloat': {
            const ty = this.localTy(e.arg);
            if (ty === 'String' || ty === '&str') return expr(`${this.place(e.arg)}.parse::<f64>().unwrap_or(f64::NAN)`, 'f64');
            return expr(`${this.display(e.arg)}.to_string().parse::<f64>().unwrap_or(f64::NAN)`, 'f64');
        }
        case 'dateNow': return expr('std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)', 'i64');
        case 'typeCheck': {
            if (e.check === 'instanceOf') {
                const check = `${this.place(e.target)}.is_instance_of(${quote(e.className!)})`;
                return expr(e.negated ? `!${check}` : check, 'bool');
            }
            const ty = this.localTy(e.target);
            if (ty !== undefined && ty !== 'Value' && ty !== '&Value' && ty !== '&mut Value') {
                const name = this.place(e.target);
                let check: string | undefined;
                if (ty === 'Option<String>' || ty === 'Option<&str>') {
                    if (e.check === 'isString') check = `${name}.is_some()`;
                    else if (e.check === 'isNull') check = `${name}.is_none()`;
                    else check = 'false';
                } else if (ty === 'Option<bool>') {
                    if (e.check === 'isBool') check = `${name}.is_some()`;
                    else if (e.check === 'isNull') check = `${name}.is_none()`;
                    else check = 'false';
                } else if (ty === 'Option<i64>') {
                    if (e.check === 'isNumber') check = `${name}.is_some()`;
                    else if (e.check === 'isNull') check = `${name}.is_none()`;
                    else check = 'false';
                } else if (ty === 'Option<&Dict>') {
                    if (e.check === 'isDict') check = `${name}.is_some()`;
                    else if (e.check === 'isNull') check = `${name}.is_none()`;
                    else check = 'false';
                } else if (ty === 'Option<&List>') {
                    if (e.check === 'isArray') check = `${name}.is_some()`;
                    else if (e.check === 'isNull') check = `${name}.is_none()`;
                    else check = 'false';
                } else if (ty === 'List' || ty === 'Vec<Value>' || ty === 'Bytes') {
                    check = String(e.check === 'isArray');
                } else if (ty === 'Dict') {
                    check = String(e.check === 'isDict');
                } else if (ty === 'String' || ty === '&str') {
                    check = String(e.check === 'isString');
                } else if (ty === 'bool') {
                    check = String(e.check === 'isBool');
                } else if (ty === 'i64' || ty === 'f64') {
                    check = String(e.check === 'isNumber');
                }
                if (check !== undefined) return expr(e.negated ? `!(${check})` : check, 'bool');
            }
            const patterns = { isArray: 'Arr(_)', isString: 'Str(_)', isBool: 'Bool(_)', isDict: 'Dict(_)', isNull: 'Null', isNumber: 'Int(_) | Value::Float(_)' };
            const check = `matches!(${this.borrowValue(e.target)}, Value::${patterns[e.check]})`;
            return expr(e.negated ? `!${check}` : check, 'bool');
        }
        case 'compare': return this.compare(e);
        case 'logical': {
            const left = this.bool(e.left);
            if (e.op === 'not') return expr(`!(${left})`, 'bool');
            return expr(`(${left} ${e.op === 'and' ? '&&' : '||'} ${this.bool(e.right!)})`, 'bool');
        }
        case 'truthy': return expr(this.bool(e.expr), 'bool');
        case 'nullishCoalesce': return expr(`(match ${this.value(e.left)} { Value::Null => ${this.value(e.right)}, v => v })`);
        case 'methodCall': return this.methodCall(e);
        case 'funcCall': return this.functionCall(e);
        case 'staticCall': {
            if (e.className !== 'Precise') throw new Error(`Unexpected static test call: ${e.className}.${e.method}`);
            const method = e.method === 'stringDiv' && e.args.length === 3 ? 'stringDivPrec' : e.method;
            const renderedArgs = e.args.map((a, idx) =>
                method === 'stringDivPrec' && idx === 2 ? this.borrowValue(a) : this.preciseArg(a));
            return expr(`ccxt::precise::Precise::${method}(${renderedArgs.join(', ')})`);
        }
        case 'newExpr': {
            if (e.className === 'ccxt.Exchange') return expr(`crate::tests_support::make_exchange(${e.args[0] ? this.value(e.args[0]) : 'Value::Null'})`, 'Exchange');
            if (e.className.startsWith('ArrayCache')) return expr(`${e.className}::new(${e.args[0] ? this.intoValueArg(e.args[0]) : 'Value::Null'})`, 'Cache');
            if (['IndexedOrderBook', 'CountedOrderBook', 'OrderBook'].includes(e.className)) {
                return expr(`${BOOK}::from_value(${e.className}::new(${e.args[0] ? this.value(e.args[0]) : 'Value::Null'}, ${e.args[1] ? this.value(e.args[1]) : 'Value::Null'}))`, 'Book');
            }
            if (e.className === 'Error') return expr(e.args[0] ? this.value(e.args[0]) : 'Value::Null');
            throw new Error(`Unknown test constructor ${e.className}`);
        }
        case 'ternary': {
            const uT = unwrapped(e.thenExpr);
            const uE = unwrapped(e.elseExpr);
            const isStaticStr = (x: IRExpr): boolean => x.kind === 'strLit' || this.localTy(x) === '&str';
            if (isStaticStr(uT) && isStaticStr(uE)) {
                return expr(`(if ${this.bool(e.cond)} { ${this.str(uT)} } else { ${this.str(uE)} })`, '&str');
            }
            return expr(`(if ${this.bool(e.cond)} { ${this.value(e.thenExpr)} } else { ${this.value(e.elseExpr)} })`);
        }
        case 'cast': case 'paren': case 'awaitExpr': return this.render(e.expr);
        case 'strSlice': case 'arrSlice': case 'bytesSlice': case 'strPadStart': case 'strPadEnd':
        case 'arrPop': case 'arrShift': case 'arrReverse': case 'arrConcat': case 'dictDelete':
        case 'mathUnary': case 'mathBinary': case 'parseInt': case 'numberIsInteger': case 'update':
        case 'superCall': case 'dynamicCall': case 'lambda':
            throw new Error(`Unsupported test expression ${e.kind} at ${e.span?.line}`);
        default: return assertNever(e, 'RustTestPrinter.render');
        }
    }

    private dictContainsKeyArg(key: IRExpr): string {
        const u = unwrapped(key);
        if (u.kind === 'strLit') return quote(u.value);
        const ty = this.localTy(u);
        if (ty === '&str') return this.place(u);
        if (ty === 'String') return `${this.place(u)}.as_str()`;
        if (ty === 'Option<&str>') return `${this.place(u)}.unwrap_or("null")`;
        if (ty === 'Option<String>') return `${this.place(u)}.as_deref().unwrap_or("null")`;
        return `&${this.display(u)}.to_string()`;
    }

    private compare(e: Extract<IRExpr, { kind: 'compare' }>): Expr {
        const op = { eq: '==', neq: '!=', lt: '<', lte: '<=', gt: '>', gte: '>=' }[e.op];
        if (e.op === 'eq' || e.op === 'neq') {
            const eq = e.op === 'eq';
            const lu = unwrapped(e.left), ru = unwrapped(e.right);
            if (lu.kind === 'nullLit' || ru.kind === 'nullLit') {
                const other = lu.kind === 'nullLit' ? ru : lu;
                const oty = this.localTy(other);
                if (oty === 'Option<bool>' || oty === 'Option<i64>' || oty === 'Option<String>' || oty === 'Option<&str>' || oty === 'Option<&Dict>' || oty === 'Option<&List>') {
                    return expr(`${this.place(other)}.${eq ? 'is_none' : 'is_some'}()`, 'bool');
                }
                if (oty !== undefined && isGuaranteedNonNullTy(oty)) {
                    return expr(eq ? 'false' : 'true', 'bool');
                }
                if (oty === 'Value' || oty === '&Value' || oty === '&mut Value') {
                    const m = `matches!(${this.borrowValue(other)}, Value::Null)`;
                    return expr(eq ? m : `!${m}`, 'bool');
                }
                if (other.kind === 'arrGet' || other.kind === 'dictGet') {
                    const tgtTy = this.localTy(other.target);
                    if (tgtTy === 'List' || tgtTy === 'Vec<Value>' || tgtTy === 'Option<&List>' || tgtTy === 'Dict' || tgtTy === 'Option<&Dict>') {
                        const m = `matches!(${this.borrowValue(other)}, Value::Null)`;
                        return expr(eq ? m : `!${m}`, 'bool');
                    }
                }
                if (oty === undefined) {
                    const r = this.render(other);
                    if (r.ty === 'Option<bool>' || r.ty === 'Option<i64>' || r.ty === 'Option<String>' || r.ty === 'Option<&str>' || r.ty === 'Option<&Dict>' || r.ty === 'Option<&List>') {
                        return expr(`${r.code}.${eq ? 'is_none' : 'is_some'}()`, 'bool');
                    }
                    const m = `matches!(&${boxed(r)}, Value::Null)`;
                    return expr(eq ? m : `!${m}`, 'bool');
                }
            }

            const lty = this.localTy(lu);
            const rty = this.localTy(ru);
            const isStrSide = (u: IRExpr, ty: Ty | undefined): boolean => u.kind === 'strLit' || ty === '&str' || ty === 'String';
            const asStr = (u: IRExpr, ty: Ty | undefined): string => u.kind === 'strLit' ? quote(u.value) : ty === 'String' ? `${this.place(u)}.as_str()` : this.place(u);
            const isOptStrSide = (ty: Ty | undefined): boolean => ty === 'Option<String>' || ty === 'Option<&str>';
            const asOptStr = (u: IRExpr, ty: Ty | undefined): string => ty === 'Option<String>' ? `${this.place(u)}.as_deref()` : this.place(u);

            if (isStrSide(lu, lty) && isStrSide(ru, rty)) {
                return expr(`(${asStr(lu, lty)} ${op} ${asStr(ru, rty)})`, 'bool');
            }
            if (isOptStrSide(lty) && isStrSide(ru, rty)) {
                return expr(`(${asOptStr(lu, lty)} ${op} Some(${asStr(ru, rty)}))`, 'bool');
            }
            if (isStrSide(lu, lty) && isOptStrSide(rty)) {
                return expr(`(Some(${asStr(lu, lty)}) ${op} ${asOptStr(ru, rty)})`, 'bool');
            }
            if (isOptStrSide(lty) && isOptStrSide(rty)) {
                return expr(`(${asOptStr(lu, lty)} ${op} ${asOptStr(ru, rty)})`, 'bool');
            }
            const isValTy = (ty: Ty | undefined): boolean => ty === 'Value' || ty === '&Value' || ty === '&mut Value';
            if (isValTy(lty) && isStrSide(ru, rty)) {
                return expr(`(${this.place(lu)}.as_str() ${op} Some(${asStr(ru, rty)}))`, 'bool');
            }
            if (isStrSide(lu, lty) && isValTy(rty)) {
                return expr(`(Some(${asStr(lu, lty)}) ${op} ${this.place(ru)}.as_str())`, 'bool');
            }
            const isBoolSide = (u: IRExpr, ty: Ty | undefined): boolean => u.kind === 'boolLit' || ty === 'bool';
            const asBool = (u: IRExpr, ty: Ty | undefined): string => u.kind === 'boolLit' ? String(u.value) : this.place(u);
            if (isBoolSide(lu, lty) && isBoolSide(ru, rty)) {
                return expr(`(${asBool(lu, lty)} ${op} ${asBool(ru, rty)})`, 'bool');
            }
            if (lty === 'Option<bool>' && isBoolSide(ru, rty)) {
                return expr(`(${this.place(lu)} ${op} Some(${asBool(ru, rty)}))`, 'bool');
            }
            if (isBoolSide(lu, lty) && rty === 'Option<bool>') {
                return expr(`(Some(${asBool(lu, lty)}) ${op} ${this.place(ru)})`, 'bool');
            }
            if (isValTy(lty) && isBoolSide(ru, rty)) {
                return expr(`(${this.place(lu)}.as_bool() ${op} Some(${asBool(ru, rty)}))`, 'bool');
            }
            if (isBoolSide(lu, lty) && isValTy(rty)) {
                return expr(`(Some(${asBool(lu, lty)}) ${op} ${this.place(ru)}.as_bool())`, 'bool');
            }
            const isI64Side = (u: IRExpr, ty: Ty | undefined): boolean => u.kind === 'intLit' || ty === 'i64';
            const asI64 = (u: IRExpr, ty: Ty | undefined): string => u.kind === 'intLit' ? `${u.raw ?? u.value}i64` : this.place(u);
            if (isI64Side(lu, lty) && isI64Side(ru, rty)) {
                return expr(`(${asI64(lu, lty)} ${op} ${asI64(ru, rty)})`, 'bool');
            }
            if (lty === 'Option<i64>' && isI64Side(ru, rty)) {
                return expr(`(${this.place(lu)} ${op} Some(${asI64(ru, rty)}))`, 'bool');
            }
            if (isI64Side(lu, lty) && rty === 'Option<i64>') {
                return expr(`(Some(${asI64(lu, lty)}) ${op} ${this.place(ru)})`, 'bool');
            }
            if ((lty === 'List' || lty === 'Vec<Value>') && isValTy(rty)) {
                const c = `${this.place(ru)}.as_array().is_some_and(|a| a.as_slice() == ${this.place(lu)}.as_slice())`;
                return expr(eq ? c : `!${c}`, 'bool');
            }
            if (isValTy(lty) && (rty === 'List' || rty === 'Vec<Value>')) {
                const c = `${this.place(lu)}.as_array().is_some_and(|a| a.as_slice() == ${this.place(ru)}.as_slice())`;
                return expr(eq ? c : `!${c}`, 'bool');
            }
            if (lty === 'Dict' && isValTy(rty)) {
                const c = `${this.place(ru)}.as_map().is_some_and(|m| m == ${this.place(lu)}.as_ref())`;
                return expr(eq ? c : `!${c}`, 'bool');
            }
            if (isValTy(lty) && rty === 'Dict') {
                const c = `${this.place(lu)}.as_map().is_some_and(|m| m == ${this.place(ru)}.as_ref())`;
                return expr(eq ? c : `!${c}`, 'bool');
            }
            if (lty === undefined && rty === undefined) {
                const lr = this.render(lu), rr = this.render(ru);
                if ((lr.ty === 'String' || lr.ty === '&str') && (rr.ty === 'String' || rr.ty === '&str')) {
                    const lc = lr.ty === 'String' ? `${lr.code}.as_str()` : lr.code;
                    const rc = rr.ty === 'String' ? `${rr.code}.as_str()` : rr.code;
                    return expr(`(${lc} ${op} ${rc})`, 'bool');
                }
                if (lr.ty === 'i64' && rr.ty === 'i64') return expr(`(${lr.code} ${op} ${rr.code})`, 'bool');
                if (lr.ty === 'bool' && rr.ty === 'bool') return expr(`(${lr.code} ${op} ${rr.code})`, 'bool');
                if (lr.ty === 'Option<i64>' && rr.ty === 'i64') return expr(`(${lr.code} ${op} Some(${rr.code}))`, 'bool');
                if ((lr.ty === 'Option<String>' || lr.ty === 'Option<&str>') && (rr.ty === '&str' || rr.ty === 'String')) {
                    const lc = lr.ty === 'Option<String>' ? `${lr.code}.as_deref()` : lr.code;
                    const rc = rr.ty === 'String' ? `${rr.code}.as_str()` : rr.code;
                    return expr(`(${lc} ${op} Some(${rc}))`, 'bool');
                }
                if ((lr.ty === 'Option<String>' || lr.ty === 'Option<&str>') && (rr.ty === 'Option<String>' || rr.ty === 'Option<&str>')) {
                    const lc = lr.ty === 'Option<String>' ? `${lr.code}.as_deref()` : lr.code;
                    const rc = rr.ty === 'Option<String>' ? `${rr.code}.as_deref()` : rr.code;
                    return expr(`(${lc} ${op} ${rc})`, 'bool');
                }
                return expr(`(${boxed(lr)} ${op} ${boxed(rr)})`, 'bool');
            }
            // General mixed case: e.g. `safe_string_opt(...) == optionLocal`.
            if (lty === undefined && isOptStrSide(rty)) {
                const lr = this.render(lu);
                if (lr.ty === 'Option<String>' || lr.ty === 'Option<&str>') {
                    const lc = lr.ty === 'Option<String>' ? `${lr.code}.as_deref()` : lr.code;
                    return expr(`(${lc} ${op} ${asOptStr(ru, rty)})`, 'bool');
                }
                if (lr.ty === 'String' || lr.ty === '&str') {
                    const lc = lr.ty === 'String' ? `${lr.code}.as_str()` : lr.code;
                    return expr(`(Some(${lc}) ${op} ${asOptStr(ru, rty)})`, 'bool');
                }
                return expr(`(&${boxed(lr)} ${op} ${this.borrowValue(ru)})`, 'bool');
            }
            if (isOptStrSide(lty) && rty === undefined) {
                const rr = this.render(ru);
                if (rr.ty === 'Option<String>' || rr.ty === 'Option<&str>') {
                    const rc = rr.ty === 'Option<String>' ? `${rr.code}.as_deref()` : rr.code;
                    return expr(`(${asOptStr(lu, lty)} ${op} ${rc})`, 'bool');
                }
                if (rr.ty === 'String' || rr.ty === '&str') {
                    const rc = rr.ty === 'String' ? `${rr.code}.as_str()` : rr.code;
                    return expr(`(${asOptStr(lu, lty)} ${op} Some(${rc}))`, 'bool');
                }
                return expr(`(${this.borrowValue(lu)} ${op} &${boxed(rr)})`, 'bool');
            }
            return expr(`(${this.borrowValue(lu)} ${op} ${this.borrowValue(ru)})`, 'bool');
        }
        const lu = unwrapped(e.left), ru = unwrapped(e.right);
        const lty = this.localTy(lu), rty = this.localTy(ru);
        if ((lu.kind === 'intLit' || lty === 'i64') && (ru.kind === 'intLit' || rty === 'i64')) {
            return expr(`(${this.int(lu)} ${op} ${this.int(ru)})`, 'bool');
        }
        if (e.leftType.kind === 'string' && e.rightType.kind === 'string') {
            return expr(`(${this.str(lu)} ${op} ${this.str(ru)})`, 'bool');
        }
        if (lty === undefined && rty === undefined) {
            const a = this.render(lu), b = this.render(ru);
            if (a.ty === 'i64' && b.ty === 'i64') return expr(`(${a.code} ${op} ${b.code})`, 'bool');
            const af = a.ty === 'f64' ? a.code : a.ty === 'i64' ? `(${a.code} as f64)` : a.ty === 'Option<i64>' ? `${a.code}.map_or(f64::NAN, |n| n as f64)` : `${boxed(a)}.as_f64().unwrap_or(f64::NAN)`;
            const bf = b.ty === 'f64' ? b.code : b.ty === 'i64' ? `(${b.code} as f64)` : b.ty === 'Option<i64>' ? `${b.code}.map_or(f64::NAN, |n| n as f64)` : `${boxed(b)}.as_f64().unwrap_or(f64::NAN)`;
            return expr(`(${af} ${op} ${bf})`, 'bool');
        }
        return expr(`(${this.floatExpr(lu)} ${op} ${this.floatExpr(ru)})`, 'bool');
    }

    private json(op: 'jsonParse' | 'jsonStringify', arg: IRExpr): Expr {
        if (op === 'jsonStringify') {
            const ty = this.localTy(arg);
            if (ty === 'Dict' || ty === 'List' || ty === 'Vec<Value>') return expr(`json_stringify(&${this.place(arg)})`);
            if (ty === 'Option<&Dict>' || ty === 'Option<&List>') return expr(`${this.place(arg)}.map_or_else(|| Value::Str("null".into()), json_stringify)`);
            return expr(`json_stringify(${this.borrowValue(arg)})`);
        }
        const ty = this.localTy(arg);
        if (ty === 'String' || ty === '&str') {
            return expr(`serde_json::from_str::<serde_json::Value>(${this.str(arg)}).ok().map(Value::from).unwrap_or(Value::Null)`);
        }
        return expr(`${this.valueRef(arg)}.as_str().and_then(|s| serde_json::from_str::<serde_json::Value>(s).ok()).map(Value::from).unwrap_or(Value::Null)`);
    }

    private arithmetic(e: Extract<IRExpr, { kind: 'arith' | 'numAdd' }>): Expr {
        const op = e.kind === 'arith' ? e.op : 'numAdd';
        const lu = unwrapped(e.left);
        const lty = this.localTy(lu);
        if (op === 'neg') {
            if (lu.kind === 'intLit' || lty === 'i64') return expr(`(-${this.int(lu)})`, 'i64');
            return expr(`(-${this.floatExpr(lu)})`, 'f64');
        }
        if (op === 'pos') return this.render(lu);
        if (op !== 'numAdd' && op !== 'sub' && op !== 'mul' && op !== 'div' && op !== 'mod') {
            throw new Error(`Unsupported test arithmetic: ${op}`);
        }
        const symbol = { numAdd: '+', sub: '-', mul: '*', div: '/', mod: '%' }[op];
        const ru = unwrapped(e.right!);
        const rty = this.localTy(ru);
        if ((lu.kind === 'intLit' || lty === 'i64') && (ru.kind === 'intLit' || rty === 'i64') && op !== 'div') {
            return expr(`(${this.int(lu)} ${symbol} ${this.int(ru)})`, 'i64');
        }
        if (lty === undefined && rty === undefined) {
            const a = this.render(lu), b = this.render(ru);
            if (a.ty === 'i64' && b.ty === 'i64' && op !== 'div') return expr(`(${a.code} ${symbol} ${b.code})`, 'i64');
            const af = a.ty === 'f64' ? a.code : a.ty === 'i64' ? `(${a.code} as f64)` : a.ty === 'Option<i64>' ? `${a.code}.map_or(f64::NAN, |n| n as f64)` : `${boxed(a)}.as_f64().unwrap_or(f64::NAN)`;
            const bf = b.ty === 'f64' ? b.code : b.ty === 'i64' ? `(${b.code} as f64)` : b.ty === 'Option<i64>' ? `${b.code}.map_or(f64::NAN, |n| n as f64)` : `${boxed(b)}.as_f64().unwrap_or(f64::NAN)`;
            return expr(`(${af} ${symbol} ${bf})`, 'f64');
        }
        return expr(`(${this.floatExpr(lu)} ${symbol} ${this.floatExpr(ru)})`, 'f64');
    }

    private set(e: Extract<IRExpr, { kind: 'propSet' | 'dictSet' | 'arrSet' }>): Expr {
        if (e.kind === 'propSet' && e.target.kind === 'thisRef') {
            const fty = this.fields.get(e.prop) ?? 'Value';
            const val = fty === 'bool' ? this.bool(e.value)
                : fty === 'String' ? this.stringOwned(e.value)
                : this.value(e.value);
            return expr(`self.${rustIdent(e.prop)} = ${val}`, '()');
        }
        if (e.kind === 'propSet' && this.localTy(e.target) === 'Exchange') {
            return expr(`${this.place(e.target)}.${rustIdent(e.prop)} = ${this.dict(e.value)}`, '()');
        }
        const value = this.value(e.value);
        const key = e.kind === 'propSet' ? `${quote(e.prop)}.to_string()`
            : e.kind === 'dictSet' ? `${this.display(e.key)}.to_string()`
            : `${this.int(e.index)} as usize`;
        const target = unwrapped(e.target);
        if (target.kind === 'propGet' && this.localTy(target.target) === 'Exchange') {
            const field = `${this.place(target.target)}.${rustIdent(target.prop)}`;
            return expr(`{ let __v = ${value}; std::sync::Arc::make_mut(&mut ${field}).insert(${key}, __v); }`, '()');
        }
        let dest: string;
        if (target.kind === 'propGet' && target.target.kind !== 'thisRef' || target.kind === 'dictGet') {
            const sub = target.kind === 'propGet' ? quote(target.prop) : this.str(target.key);
            const outerTy = this.localTy(target.target);
            if (outerTy === 'Dict') {
                dest = `if let Some(Value::Dict(__d)) = std::sync::Arc::make_mut(&mut ${this.place(target.target)}).get_mut(${sub}) { std::sync::Arc::make_mut(__d).insert(__k, __v); }`;
            } else {
                dest = `if let Value::Dict(__outer) = ${this.mutValRef(target.target)} { if let Some(Value::Dict(__d)) = std::sync::Arc::make_mut(__outer).get_mut(${sub}) { std::sync::Arc::make_mut(__d).insert(__k, __v); } }`;
            }
        } else if (e.kind === 'arrSet') {
            const tty = this.localTy(target);
            if (tty === 'List') dest = `std::sync::Arc::make_mut(&mut ${this.place(target)})[__k] = __v;`;
            else if (tty === 'Vec<Value>') dest = `${this.place(target)}[__k] = __v;`;
            else dest = `if let Value::Arr(__a) = ${this.mutValRef(target)} { std::sync::Arc::make_mut(__a)[__k] = __v; }`;
        } else {
            const tty = this.localTy(target);
            if (tty === 'Dict') dest = `std::sync::Arc::make_mut(&mut ${this.place(target)}).insert(__k, __v);`;
            else dest = `if let Value::Dict(__d) = ${this.mutValRef(target)} { std::sync::Arc::make_mut(__d).insert(__k, __v); }`;
        }
        return expr(`{ let __k = ${key}; let __v = ${value}; ${dest} }`, '()');
    }

    private coerceArg(a: IRExpr, pty: Ty, lets: string[], avoidThisBorrow = false, avoidVars?: ReadonlySet<string>): string {
        const u = unwrapped(a);
        const aty = this.localTy(u);
        const mustHoist = (avoidThisBorrow && containsThisFieldRef(u)) || (!!avoidVars && mentionsAnyVar(u, avoidVars));
        switch (pty) {
        case '&Exchange':
            if (aty === '&Exchange') return this.place(u);
            return `&*${this.place(u)}`;
        case 'Exchange':
            return `${this.place(u)}.clone_self()`;
        case '&mut Value':
            return this.mutValRef(u);
        case '&Value':
            if (mustHoist) {
                const tmp = `__v${this.tempCounter++}`;
                lets.push(`let ${tmp} = ${this.value(u)};`);
                return `&${tmp}`;
            }
            return this.borrowValue(u);
        case '&str':
            if (mustHoist && aty !== '&str') {
                const tmp = `__v${this.tempCounter++}`;
                lets.push(`let ${tmp} = ${this.stringOwned(u)};`);
                return `${tmp}.as_str()`;
            }
            return this.str(u);
        case 'Option<&str>': {
            if (u.kind === 'nullLit') return 'None';
            if (u.kind === 'strLit' || (u.kind === 'varRef' && u.cryptoAlgo)) return `Some(${this.str(u)})`;
            if (!mustHoist) {
                if (aty === 'Option<&str>') return this.place(u);
                if (aty === '&str') return `Some(${this.place(u)})`;
                if (aty === 'String') return `Some(${this.place(u)}.as_str())`;
                if (aty === 'Option<String>') return `${this.place(u)}.as_deref()`;
                if (aty === 'Value' || aty === '&Value' || aty === '&mut Value') return `${this.place(u)}.as_str()`;
                if (u.kind === 'arrGet' || u.kind === 'dictGet') {
                    const tgtTy = this.localTy(u.target);
                    if (tgtTy === 'List' || tgtTy === 'Vec<Value>' || tgtTy === 'Option<&List>' || tgtTy === 'Dict' || tgtTy === 'Option<&Dict>') {
                        return `${this.valueRef(u)}.as_str()`;
                    }
                }
            }
            const tmp = `__v${this.tempCounter++}`;
            const r = this.render(u);
            if (r.ty === 'Option<&str>' && !mustHoist) return r.code;
            if (r.ty === '&str' && !mustHoist) return `Some(${r.code})`;
            if (r.ty === 'Option<&str>') {
                lets.push(`let ${tmp} = ${r.code}.map(str::to_owned);`);
                return `${tmp}.as_deref()`;
            }
            if (r.ty === '&str') {
                lets.push(`let ${tmp} = ${r.code}.to_owned();`);
                return `Some(${tmp}.as_str())`;
            }
            if (r.ty === 'Option<String>') {
                lets.push(`let ${tmp} = ${r.code};`);
                return `${tmp}.as_deref()`;
            }
            if (r.ty === 'String') {
                lets.push(`let ${tmp} = ${r.code};`);
                return `Some(${tmp}.as_str())`;
            }
            lets.push(`let ${tmp} = ${boxed(r)};`);
            return `${tmp}.as_str()`;
        }
        case 'i64': {
            const code = this.int(u);
            if (avoidVars && mentionsAnyVar(u, avoidVars)) {
                const tmp = `__v${this.tempCounter++}`;
                lets.push(`let ${tmp} = ${code};`);
                return tmp;
            }
            return code;
        }
        case 'f64': {
            const code = this.floatExpr(u);
            if (avoidVars && mentionsAnyVar(u, avoidVars)) {
                const tmp = `__v${this.tempCounter++}`;
                lets.push(`let ${tmp} = ${code};`);
                return tmp;
            }
            return code;
        }
        case 'bool': {
            const code = this.bool(u);
            if (avoidVars && mentionsAnyVar(u, avoidVars)) {
                const tmp = `__v${this.tempCounter++}`;
                lets.push(`let ${tmp} = ${code};`);
                return tmp;
            }
            return code;
        }
        case 'Option<&Dict>': {
            if (u.kind === 'nullLit') return 'None';
            if (!mustHoist) {
                if (aty === 'Option<&Dict>') return this.place(u);
                if (aty === 'Dict') return `Some(&${this.place(u)})`;
                if (aty === 'Value') return `match &${this.place(u)} { Value::Dict(d) => Some(d), _ => None }`;
                if (aty === '&Value') return `match ${this.place(u)} { Value::Dict(d) => Some(d), _ => None }`;
                if (aty === '&mut Value') return `match &*${this.place(u)} { Value::Dict(d) => Some(d), _ => None }`;
                if (u.kind === 'arrGet' || u.kind === 'dictGet') {
                    const tgtTy = this.localTy(u.target);
                    if (tgtTy === 'List' || tgtTy === 'Vec<Value>' || tgtTy === 'Option<&List>' || tgtTy === 'Dict' || tgtTy === 'Option<&Dict>') {
                        return `match ${this.borrowValue(u)} { Value::Dict(d) => Some(d), _ => None }`;
                    }
                }
            }
            const tmp = `__v${this.tempCounter++}`;
            lets.push(`let ${tmp} = ${this.value(u)};`);
            return `match &${tmp} { Value::Dict(d) => Some(d), _ => None }`;
        }
        case 'Option<&List>': {
            if (u.kind === 'nullLit') return 'None';
            if (!mustHoist) {
                if (aty === 'Option<&List>') return this.place(u);
                if (aty === 'List') return `Some(&${this.place(u)})`;
                if (aty === 'Value') return `match &${this.place(u)} { Value::Arr(a) => Some(a), _ => None }`;
                if (aty === '&Value') return `match ${this.place(u)} { Value::Arr(a) => Some(a), _ => None }`;
                if (aty === '&mut Value') return `match &*${this.place(u)} { Value::Arr(a) => Some(a), _ => None }`;
                if (u.kind === 'arrGet' || u.kind === 'dictGet') {
                    const tgtTy = this.localTy(u.target);
                    if (tgtTy === 'List' || tgtTy === 'Vec<Value>' || tgtTy === 'Option<&List>' || tgtTy === 'Dict' || tgtTy === 'Option<&Dict>') {
                        return `match ${this.borrowValue(u)} { Value::Arr(a) => Some(a), _ => None }`;
                    }
                }
            }
            const tmp = `__v${this.tempCounter++}`;
            lets.push(`let ${tmp} = ${this.value(u)};`);
            return `match &${tmp} { Value::Arr(a) => Some(a), _ => None }`;
        }
        default: {
            const code = this.value(u);
            if (avoidVars && mentionsAnyVar(u, avoidVars)) {
                const tmp = `__v${this.tempCounter++}`;
                lets.push(`let ${tmp} = ${code};`);
                return tmp;
            }
            return code;
        }
        }
    }

    private callArgsWithLets(fnName: string, fn: IRMethod | undefined, args: IRExpr[], avoidThisBorrow = false): { packed: string; lets: string[] } {
        const lets: string[] = [];
        const paramSpec = this.internalParamTys.get(fnName) ?? (this.mode === 'exchange' ? VALIDATOR_PARAMS[fnName] : undefined);
        const fixed = fn ? fixedArgs(fn) : args.length;
        const mutArgVars = new Set<string>();
        if (paramSpec) {
            for (let i = 0; i < Math.min(paramSpec.length, args.length); i++) {
                if (paramSpec[i] === '&mut Value') {
                    const vn = directVarName(args[i]);
                    if (vn) mutArgVars.add(vn);
                }
            }
        }
        const values = args.map((a, i) => {
            if (paramSpec && i < paramSpec.length) {
                const av = paramSpec[i] === '&mut Value' ? undefined : mutArgVars;
                return this.coerceArg(a, paramSpec[i], lets, avoidThisBorrow, av);
            }
            if (this.mode === 'base' && fn?.params[i]?.name === 'exchange') return `${this.place(a)}.clone_self()`;
            const code = this.value(a);
            if (mutArgVars.size > 0 && mentionsAnyVar(a, mutArgVars)) {
                const tmp = `__v${this.tempCounter++}`;
                lets.push(`let ${tmp} = ${code};`);
                return tmp;
            }
            return code;
        });
        const packed = fn && fixed < fn.params.length ? pack(values, fixed) : values.join(', ');
        return { packed, lets };
    }

    private wrapLets(lets: string[], body: string): string {
        return lets.length ? `{ ${lets.join(' ')} ${body} }` : body;
    }

    private selfCall(e: Call): string {
        const fn = this.functions.get(e.method);
        if (!fn) throw new Error(`Unknown test runner method: ${e.method}`);
        const avoidThisBorrow = this.mutSelfMethods.has(e.method);
        const { packed, lets } = this.callArgsWithLets(e.method, fn, e.args, avoidThisBorrow);
        return this.wrapLets(lets, `self.${rustMethodIdent(e.method)}(${packed})`);
    }

    private functionCall(e: Extract<IRExpr, { kind: 'funcCall' }>): Expr {
        const { name, args } = e;
        const [a, b, c, d] = args;
        const fn = this.functions.get(name);
        if (fn) {
            const isHardcodedBoolEquals = (name === 'equals' && (this.mode === 'baseWs' || this.functions.has('testCryptography')));
            if (isHardcodedBoolEquals) {
                return expr(`equals(${this.borrowValue(a)}, ${this.borrowValue(b)})`, 'bool');
            }
            const { packed, lets } = this.callArgsWithLets(name, fn, args);
            const call = `${rustIdent(name)}(${packed})`;
            const wrapped = this.wrapLets(lets, fn.isAsync ? this.awaitCall(call) : call);
            return expr(wrapped, fn.returnType.kind === 'void' ? '()' : 'Value');
        }
        if (this.mode === 'exchange' && VALIDATOR_PARAMS[name]) {
            const { packed, lets } = this.callArgsWithLets(name, undefined, args);
            return expr(this.wrapLets(lets, `${rustIdent(name)}(${packed})`), '()');
        }
        switch (name) {
        case 'assert':
            if (this.mode !== 'main') return expr(`assert!(${this.bool(a)})`, '()');
            return expr(`assert(${this.bool(a)}, &[${args.slice(1).map(arg => this.value(arg)).join(', ')}])`, '()');
        case 'isNullValue': {
            const u = unwrapped(a);
            const ty = this.localTy(u);
            if (ty === 'Option<bool>' || ty === 'Option<i64>' || ty === 'Option<String>' || ty === 'Option<&str>' || ty === 'Option<&Dict>' || ty === 'Option<&List>') {
                return expr(`${this.place(u)}.is_none()`, 'bool');
            }
            if (ty !== undefined && isGuaranteedNonNullTy(ty)) {
                return expr('false', 'bool');
            }
            return expr(`matches!(${this.borrowValue(a)}, Value::Null)`, 'bool');
        }
        case 'convertAscii': case 'getRootException': return this.render(a);
        case 'exceptionMessage': return expr(`${this.place(a)}.message().to_owned()`, 'String');
        case 'jsonParse': case 'jsonStringify': return this.json(name, a);
        case 'callExchangeMethodDynamically': case 'setFetchResponse': case 'setFetchResponseByUrl': {
            const exVar = directVarName(a);
            const exSet = exVar ? new Set([exVar]) : undefined;
            const lets: string[] = [];
            const rest = args.slice(1).map(arg => {
                const code = this.value(arg);
                if (exSet && mentionsAnyVar(arg, exSet)) {
                    const tmp = `__v${this.tempCounter++}`;
                    lets.push(`let ${tmp} = ${code};`);
                    return tmp;
                }
                return code;
            });
            const call = `${name}(${this.mutValRef(a)}, ${rest.join(', ')})`;
            return expr(this.wrapLets(lets, name === 'callExchangeMethodDynamically' ? this.awaitCall(call) : call));
        }
        case 'ecdsa': return expr(`exchange.ecdsa(${this.str(a)}, ${this.str(b)}, ${this.str(c)}, ${this.optStr(d)})`, 'Dict');
        case 'eddsa': return expr(`exchange.eddsa(match ${this.value(a)} { Value::Arr(__b) => ccxt::value::Bytes(__b), _ => Default::default() }, ${this.value(b)}, ${this.str(c)})`, 'String');
        case 'rsa': return expr(`exchange.rsa(${this.str(a)}, ${this.str(b)}, ${this.str(c)})`, 'String');
        case 'totp': return expr(`exchange.totp(${this.str(a)})`, 'String');
        case 'jwt': {
            const ty = this.localTy(a);
            const payload = ty === 'Dict' ? `${this.place(a)}.as_ref()` : `${this.valueRef(a)}.as_map().unwrap()`;
            return expr(`exchange.jwt(${payload}, ${this.value(b)}, ${this.str(c)}, ${this.bool(d)}, None)`, 'String');
        }
        case 'crc32': return expr(`exchange.crc32(${this.str(a)}, ${this.bool(b)})`, 'i64');
        }
        const values = args.map((arg, idx) => {
            if (idx === 0 && UNUSED_EXCHANGE_ARG0.has(name) && directVarName(arg)) return 'Value::Null';
            return this.value(arg);
        });
        const call = `${rustIdent(name)}(${pack(values, FREE_OPTIONAL[name])})`;
        if (ASYNC_HELPERS.has(name)) return expr(this.awaitCall(call));
        if (BOOL_HELPERS.has(name)) return expr(call, 'bool');
        return expr(call, name === 'hash' ? 'String' : 'Value');
    }

    private methodCall(e: Call): Expr {
        if (e.receiver.kind === 'thisRef') {
            if (e.method === 'testParadex') return expr('Value::Null');
            const fn = this.functions.get(e.method)!;
            const avoidThisBorrow = this.mutSelfMethods.has(e.method);
            const { packed, lets } = this.callArgsWithLets(e.method, fn, e.args, avoidThisBorrow);
            const call = `self.${rustMethodIdent(e.method)}(${packed})`;
            const retTy: Ty = fn.returnType.kind === 'void' ? '()'
                : (this.mode === 'main' && e.method === 'getExchangeCode' ? 'Option<String>'
                : this.mode === 'main' && e.method === 'getMarketsFromExchange' ? 'Dict'
                : 'Value');
            return expr(this.wrapLets(lets, fn.isAsync ? this.awaitCall(call) : call), retTy);
        }
        if (e.receiver.kind === 'varRef' && e.receiver.name === 'testSharedMethods') return this.sharedCall(e);
        const recv = this.place(e.receiver);
        const method = rustMethodIdent(e.method);
        const [a, b, c] = e.args;
        if (recv === 'console' && method === 'log') return expr(`println!("{}", ${this.display(a)})`, '()');
        const ty = this.localTy(e.receiver);
        if (ty === 'Book' || ty === 'Side' || ty === 'Cache') {
            if (method === 'get_limit') return expr(`Value::from(${recv}.get_limit(${this.optStr(a)}, ${b ? `${this.valueRef(b)}.as_i64()` : 'None'}))`);
            if (method === 'append' || method === 'store') {
                const call = `${recv}.${method}(${e.args.map(arg => this.intoValueArg(arg)).join(', ')})`;
                return expr(call, '()');
            }
            const call = `${recv}.${method}(${e.args.map(arg => this.value(arg)).join(', ')})`;
            return expr(call, method === 'limit' ? 'Book' : '()');
        }
        const base = ty === 'Exchange' || ty === '&Exchange';
        if (method === 'is_dictionary') {
            const u = unwrapped(a);
            const aty = this.localTy(u);
            if (aty === 'Dict') return expr('true', 'bool');
            if (aty === 'Option<&Dict>') return expr(`${this.place(u)}.is_some()`, 'bool');
            return expr(`matches!(${this.borrowValue(a)}, Value::Dict(_))`, 'bool');
        }
        if (method === 'network_id_to_code' || method === 'network_code_to_id') {
            const call = base ? `${recv}.${method}(` : `${DISPATCH}::dispatch_${method}(${this.borrowValue(e.receiver)}, `;
            return expr(`Value::from(${call}${this.optStr(a)}, ${this.optStr(b)}))`);
        }
        if (!base) {
            if (isLiveMethod(method)) {
                const exVar = directVarName(e.receiver);
                const exSet = exVar ? new Set([exVar]) : undefined;
                const lets: string[] = [];
                const values = e.args.map(arg => {
                    const code = this.value(arg);
                    if (exSet && mentionsAnyVar(arg, exSet)) {
                        const tmp = `__v${this.tempCounter++}`;
                        lets.push(`let ${tmp} = ${code};`);
                        return tmp;
                    }
                    return code;
                }).join(', ');
                return expr(this.wrapLets(lets, this.awaitCall(`${DISPATCH}::dispatch(${this.mutValRef(e.receiver)}, ${quote(method)}, vec![${values}])`)));
            }
            if (method === 'set_markets') {
                const exVar = directVarName(e.receiver);
                const exSet = exVar ? new Set([exVar]) : undefined;
                const val = this.value(a);
                if (exSet && mentionsAnyVar(a, exSet)) {
                    const tmp = `__v${this.tempCounter++}`;
                    return expr(`{ let ${tmp} = ${val}; ${DISPATCH}::dispatch_set_markets(${this.mutValRef(e.receiver)}, ${tmp}) }`);
                }
                return expr(`${DISPATCH}::dispatch_set_markets(${this.mutValRef(e.receiver)}, ${val})`);
            }
            if (method === 'extend_exchange_options') return expr(`{ let __options = ${this.value(a)}; ${recv}.extend_exchange_options(__options) }`);
            if (method === 'set_property') {
                const k = this.value(b);
                const v = this.value(c);
                return expr(`{ let __k = ${k}; let __v = ${v}; ${recv}.set_property(Value::Null, __k, __v); }`, '()');
            }
            if (method === 'json') return this.json('jsonStringify', a);
            if (method === 'safe_bool') {
                const tail = e.args.slice(2).map(arg => this.value(arg)).join(', ');
                return expr(`${recv}.safe_bool_opt(${this.keyReadArg(a)}, ${this.scalarArg(b)}, &[${tail}])`, 'Option<bool>');
            }
            if (method === 'sleep') return expr(this.awaitCall(`${recv}.sleep(${this.value(a)})`));
        } else {
            const special = this.baseCall(e, recv, method);
            if (special) return special;
        }

        if (method === 'safe_string' && (e.args.length === 2 || (e.args.length === 3 && (unwrapped(c).kind === 'strLit' || unwrapped(c).kind === 'nullLit')))) {
            const def = e.args.length === 3 && unwrapped(c).kind === 'strLit'
                ? `&[&${quote((unwrapped(c) as Extract<IRExpr, { kind: 'strLit' }>).value)} as &dyn ccxt::value::ScalarArg]`
                : '&[]';
            return expr(`${recv}.safe_string_opt(${this.keyReadArg(a)}, ${this.scalarArg(b)}, ${def})`, 'Option<String>');
        }
        if (method === 'extend') {
            return expr(`${recv}.extend(${this.extendHead(a)}, ${this.mergeOperands(e.args.slice(1))})`);
        }
        if (base && method === 'deep_extend') {
            return expr(`${recv}.deep_extend(${this.intoValueArg(a)}, ${this.mergeOperands(e.args.slice(1))})`);
        }
        if (method === 'in_array') {
            if (base) return expr(`${recv}.in_array(${this.needleArg(a)}, ${this.containerArg(b)})`, 'bool');
            return expr(`{ let __n = ${this.needleArg(a)}; ccxt::exchange_stubs::ContainerArg::any_item(&(${this.containerArg(b)}), &mut |__x| ccxt::exchange_stubs::InArrayNeedle::needle_eq(&__n, __x)) }`, 'bool');
        }
        if (base && method === 'omit') {
            const tail = e.args.slice(2).map(arg => this.value(arg)).join(', ');
            return expr(`${recv}.omit(${this.omitSource(a)}, ${this.omitKeys(b)}, &[${tail}])`);
        }

        let fixed = OPTIONAL[method];
        const refOptional = base && (method === 'sum' || method === 'decimal_to_precision');
        const args = e.args.map((arg, idx) => {
            if (refOptional && fixed !== undefined && idx >= fixed) {
                return this.borrowValue(arg);
            }
            if (idx === 0) {
                if (method.startsWith('safe_') && method !== 'safe_balance' && method !== 'safeString') {
                    return this.keyReadArg(arg);
                }
                if (method === 'is_empty_string' || (base && method === 'eth_get_address_from_private_key')) {
                    return this.borrowValArg(arg);
                }
                if (SCALAR_ARG0.has(method) || (base && BASE_SCALAR_ARG0.has(method))) {
                    return this.scalarArg(arg);
                }
                if (base && BASE_ROWS_ARG0.has(method)) return this.rowsArg(arg);
                if (base && BASE_ENCODE_ARG0.has(method)) return this.encodeOperand(arg);
                if (base && BASE_INTO_VALUE_ARG0.has(method)) return this.intoValueArg(arg);
            }
            if (idx === 1) {
                if (method === 'safe_value' || method === 'safe_string' || method === 'safe_integer' || (base && method === 'safe_value2')) {
                    return this.scalarArg(arg);
                }
                if (base && method === 'safe_dict') return this.intoValueArg(arg);
                if (base && method === 'implode_params') return this.borrowValArg(arg);
                if (base && (method === 'array_concat' || method === 'hmac')) return this.intoValueArg(arg);
            }
            return this.value(arg);
        });
        if (method.startsWith('safe_') && method !== 'safe_balance') {
            fixed = (method.endsWith('2') ? 3 : 2) + (method.startsWith('safe_integer_product') ? 1 : 0);
        }
        const call = `${recv}.${method}(${pack(args, fixed)})`;
        switch (method) {
        case 'fetch2': return expr(this.awaitCall(call));
        case 'filter_by': case 'array_slice': case 'arrays_concat': case 'parse_markets': case 'sort': case 'sort_by2':
            return expr(call, 'List');
        case 'safe_dict':
            if (e.args.length === 3 && isEmptyDictLit(c)) {
                return expr(`if let Value::Dict(__d) = ${call} { __d } else { Default::default() }`, 'Dict');
            }
            return expr(call);
        case 'safe_list':
            if (e.args.length === 3 && isEmptyArrayLit(c)) {
                return expr(`if let Value::Arr(__a) = ${call} { __a } else { Default::default() }`, 'List');
            }
            return expr(call);
        case 'safe_dict_n': return expr(`${call}.map_or(Value::Null, Value::Dict)`);
        case 'safe_list_n': return expr(`${call}.map_or(Value::Null, Value::Arr)`);
        case 'index_by': case 'group_by': case 'safe_balance': case 'describe': return expr(call, base ? 'Dict' : 'Value');
        case 'parse8601': case 'parse_to_int': return expr(call, 'Option<i64>');
        case 'number_to_string': case 'omit_zero': return expr(call, 'Option<String>');
        case 'base16_to_binary': case 'base58_to_binary': case 'base64_to_binary': case 'encode':
        case 'number_to_be': case 'string_to_binary': case 'binary_concat': return expr(call, 'Bytes');
        case 'binary_length': case 'incrementing_nonce': case 'milliseconds': case 'microseconds':
        case 'seconds': case 'precision_from_string': case 'parse_timeframe': return expr(call, 'i64');
        case 'binary_to_base16': case 'binary_to_base58': case 'binary_to_base64': case 'binary_to_string':
        case 'capitalize': case 'eth_get_address_from_private_key': case 'implode_params': case 'int_to_base16':
        case 'rawencode': case 'string_to_base64': case 'urlencode': case 'urlencode_nested':
        case 'urlencode_with_array_repeat': case 'uuid': case 'uuid16': case 'uuid22': return expr(call, 'String');
        case 'in_array': case 'is_json_encoded_object': return expr(call, 'bool');
        case 'handle_http_status_code': case 'set_sandbox_mode': return expr(call, '()');
        default: return expr(call);
        }
    }

    private sharedCall(e: Call): Expr {
        const method = rustSnakeCase(e.method);
        const [first, ...rest] = e.args;
        const fn = `${SHARED}::${method}`;
        if (method === 'is_temporary_failure') {
            const err = this.place(first);
            return expr(`(${err}.is_instance_of("OperationFailed") && !${err}.is_instance_of("OnMaintenance"))`, 'bool');
        }
        if (method === 'ticker_exception_needs_ohlcv' || method === 'validate_ticker_exception_for_percentage') {
            const call = `${fn}(${e.args.map(arg => this.value(arg)).join(', ')})`;
            return method === 'ticker_exception_needs_ohlcv' ? expr(call, 'bool') : expr(this.awaitCall(call), '()');
        }
        if (method === 'string_value') return expr(`${fn}(${this.value(first)})`);
        const firstTy = this.localTy(first);
        let exchange: string;
        if (firstTy === '&Exchange') {
            exchange = this.place(first);
        } else if (firstTy === 'Exchange') {
            const exName = directVarName(first);
            exchange = exName && hasMutExchangeCall(rest, exName) ? `&${this.place(first)}.clone_self()` : `&*${this.place(first)}`;
        } else {
            exchange = this.borrowValue(first);
        }
        const variadic = method.startsWith('assert_') || ['fetch_order', 'fetch_best_bid_ask', 'set_proxy_options', 'remove_proxy_options', 'check_precision_accuracy'].includes(method);
        const args = [exchange, ...rest.map(a => this.value(a))];
        const call = `${fn}(${pack(args, variadic ? 1 : undefined)})`;
        return expr(method === 'fetch_order' ? this.awaitCall(call) : call);
    }

    private baseCall(e: Call, recv: string, method: string): Expr | undefined {
        const [a, b, c, d, headers, body, response, requestHeaders, requestBody] = e.args;
        switch (method) {
        case 'convert_expire_date': return expr(`${recv}.${method}(${this.optStr(a)})`);
        case 'safe_market': return expr(`if let Value::Dict(d) = ccxt::types::IntoRaw::into_raw(${recv}.safe_market(${this.optStr(a)}, None, &[])) { d } else { Default::default() }`, 'Dict');
        case 'safe_position': return expr(`${recv}.safe_position(${this.dict(a)})`, 'Dict');
        case 'filter_by_array': return expr(`${recv}.filter_by_array(${this.value(a)}, ${this.value(b)}, ${this.value(c)}, &[${d ? this.value(d) : ''}])`);
        case 'safe_order':
        case 'safe_trade': return expr(`${recv}.${method}(${this.dict(a)}, None)`, 'Dict');
        case 'safe_ticker': return expr(`${recv}.safe_ticker(${this.value(a)}, None)`, 'Dict');
        case 'merge_balance_account': return expr(`${recv}.${method}(${this.dict(a)}, ${this.value(b)}, ${this.value(c)})`, 'Dict');
        case 'set_sandbox_mode': return expr(`${recv}.${method}(${this.bool(a)}).unwrap_or_else(|e| panic!("{}", e))`, '()');
        case 'handle_errors': {
            const hty = this.localTy(headers);
            const rhty = this.localTy(requestHeaders);
            const hArg = hty === 'Dict' ? `${this.place(headers)}.as_ref()` : `${this.valueRef(headers)}.as_map().unwrap()`;
            const rhArg = rhty === 'Dict' ? `Some(${this.place(requestHeaders)}.as_ref())` : `${this.valueRef(requestHeaders)}.as_map()`;
            const args = [this.int(a), this.str(b), this.str(c), this.str(d), hArg,
                this.str(body), this.value(response), rhArg, this.optStr(requestBody)];
            return expr(`${recv}.handle_errors(${args.join(', ')}).map_or(Value::Null, Value::Bool)`);
        }
        default: return undefined;
        }
    }

    private handlePair(e: Call): string | undefined {
        const method = rustMethodIdent(e.method);
        const recv = this.place(e.receiver);
        const [a, b] = e.args;
        switch (method) {
        case 'handle_market_type_and_params': case 'handle_margin_mode_and_params': {
            const args = [this.value(a)];
            if (method === 'handle_market_type_and_params') {
                args.push(b.kind === 'nullLit' ? 'None' : `<Option<ccxt::types::Market> as ccxt::types::FromRaw>::from_raw(${this.value(b)}).as_ref()`);
            }
            args.push(`&[${e.args.slice(args.length).map(x => this.borrowValue(x)).join(', ')}]`);
            return `${recv}.${method}(${args.join(', ')})`;
        }
        case 'handle_option_bool_and_params': case 'handle_option_string_and_params':
            return `${recv}.${method}(${pack(e.args.map(x => this.value(x)), 3)})`;
        default: return undefined;
        }
    }
}
