// Consumer-side evidence for locals whose producer has erased its result to Object.
import { CCXT_TYPE_IMPORTS } from '../../../javaUtilImports.js';
import { type IRExpr, type IRStmt, isNumericType, unwrapNullable } from '../../types.js';
import type { JavaPrintContext } from './context.js';
import {
    BASE_ASYNC_PARAM_OVERRIDES,
    BASE_CALL_PADS,
    BASE_FIELD_TYPES,
    BASE_OVERRIDE_SIGS,
    JAVA_WS_CACHE_CLASSES,
    UNIFIED_TYPED_MAP_CLASSES,
    javaIdent,
    javaTypeOf,
} from './types.js';

const MAP = 'Map<String, Object>';
const LIST = 'List<Object>';
const CACHE = 'io.github.ccxt.ws.ArrayCache';
const BOOK = 'io.github.ccxt.ws.WsOrderBook';
const SIDE = 'io.github.ccxt.ws.OrderBookSide';

// Only the underlying box is known. In particular a Long slot converts Number.longValue(),
// and an async List<Trade> wrapper constructs its DTOs *after* the core returns.
function localKind(type: string | undefined): string | undefined {
    switch (type) {
    case 'String': case 'Boolean': case 'byte[]': case 'Client':
    case CACHE: case BOOK: case SIDE: case 'io.github.ccxt.ws.Future': return type;
    case 'int': case 'long': case 'double': case 'Integer': case 'Long': case 'Double': case 'Number': return 'Number';
    case MAP: return MAP;
    default:
        if (type?.startsWith('List<')) return LIST;
        if (type?.startsWith(`${CACHE}.`)) return CACHE;
        return undefined;
    }
}

export function returnKind(ctx: JavaPrintContext): string | undefined {
    const spec = ctx.currentMethod;
    if (!spec) return undefined;
    let type = spec.publicReturnType;
    if (type.startsWith('CompletableFuture<')) type = type.slice('CompletableFuture<'.length, -1);
    if (type === 'OHLCV' || type === 'Pair' || type.startsWith('Pair<')) return LIST;
    if (UNIFIED_TYPED_MAP_CLASSES.has(type) || Object.hasOwn(CCXT_TYPE_IMPORTS, type) || type === 'AllGreeks') return MAP;
    return localKind(type);
}

function unwrap(e: IRExpr): IRExpr {
    while (e.kind === 'paren' || (e.kind === 'cast' && e.targetType.kind === 'any')) e = e.expr;
    return e;
}

// Keyed accessors, not safeMarket/safeOrder/etc. A default is not another key.
const SAFE_READER = /^safe(?:(?:String(?:Upper|Lower)?|Value|Bool|Float|Number|Integer(?:Product)?|Timestamp|List|Dict)(?:2|N)?|StringList|(?:Number|Integer)OmitZero)$/;

function keyedReceiverKind(keys: IRExpr[]): string | undefined {
    let kind: string | undefined;
    for (const key of keys) {
        if (!key) return undefined;
        const k = unwrap(key);
        // SafeValueN also accepts numeric strings as list indices.
        if (k.kind === 'strLit' && /^[+-]?\d+$/.test(k.value)) return undefined;
        const t = unwrapNullable(k.type).kind;
        const next = t === 'string' ? MAP : t === 'int' ? LIST : undefined;
        if (!next || (kind && kind !== next)) return undefined;
        kind = next;
    }
    return kind;
}

// These base parsers actually iterate an array. parseOrders/Trades/Positions/etc.
// call toArray and accept dictionaries too, even where the TS signature says List.
const LIST_PARSERS = new Set([
    'parseMarkets', 'parseOHLCVs', 'parseBorrowInterests', 'parseFundingRateHistories',
    'parseFundingRates', 'parseLongShortRatioHistory', 'parseIncomes', 'parseLiquidations',
    'parseMarginModifications', 'parseOptionChain', 'parseLeverages', 'parseLastPricesList',
]);
const TEXT_INPUTS = new Set([
    'client', 'watch', 'watchMultiple', 'fetch', 'parseJson', 'parseJsonDict', 'parseJsonList',
    'extractParams', 'implodeParams', 'implodeHostname', 'parseTimeframe',
]);

type Call = Extract<IRExpr, { kind: 'methodCall' | 'superCall' | 'funcCall' | 'staticCall' }>;
type Use = (expr: IRExpr | undefined, type: string | undefined) => void;

function collectCall(ctx: JavaPrintContext, e: Call, use: Use, useKeyed: Use): void {
    const { args, calleeSig } = e;
    if (e.kind === 'methodCall' && e.isImplicitApi) return; // request bodies need not be maps
    const self = e.kind === 'methodCall' && e.receiver.kind === 'thisRef';
    const base = self || e.kind === 'superCall';
    const method = e.kind === 'funcCall' ? e.name : e.method;
    const own = self ? ctx.ownMethods.get(method) : undefined;
    if (base && !own) {
        if (SAFE_READER.test(method) && args[1]) {
            if (method.endsWith('N') || method === 'safeStringList') {
                const keys = unwrap(args[1]);
                use(keys, LIST);
                if (keys.kind === 'arrayLit' && !keys.elements.some(el => el.spread)) {
                    useKeyed(args[0], keyedReceiverKind(keys.elements.map(el => el.expr)));
                }
            } else {
                useKeyed(args[0], keyedReceiverKind(method.endsWith('2') ? [args[1], args[2]] : [args[1]]));
            }
            if (method === 'safeIntegerOmitZero') use(args[2], 'Number');
            return;
        }
        if (TEXT_INPUTS.has(method)) use(args[0], 'String');
        if (method === 'watch') use(args[1], 'String');
        if (method === 'watchMultiple') use(args[1], LIST);
        if (LIST_PARSERS.has(method) || method === 'sortBy' || method === 'sortBy2') use(args[0], LIST);
        if (method === 'parseLastPricesDict') use(args[0], MAP);
        // Unlike a general REST response, the WS cache forwarded to a list
        // filter is the same collection that the enclosing method returns.
        if ((ctx.isWs || ctx.isPrediction) && returnKind(ctx) === LIST
            && /^(?:filterBy(?:Symbols?SinceLimit|SinceLimit|OutcomeSinceLimit|ArrayPositions)|parseOrders|parseTrades)$/.test(method)) {
            use(args[0], LIST);
        }
        if (method === 'extend' || method === 'deepExtend') {
            for (const arg of args) use(arg, MAP);
        }
        // The default bid/ask field names are strings, but callers may pass array indices instead.
        if (method === 'parseOrderBook' || method === 'parseOrderBookL3') {
            if (args.length <= 3) use(args[0], MAP);
            else if (args[4]) use(args[0], keyedReceiverKind([args[3], args[4]]));
        }
    }
    if (e.kind === 'methodCall' && !self) {
        switch (method) {
        case 'append': use(e.receiver, CACHE); break;
        // getLimitOf deliberately handles plain lists when newUpdates is disabled.
        case 'getLimit': use(e.receiver, LIST); break;
        case 'limit': if (!args.length) use(e.receiver, BOOK); break;
        case 'store': case 'storeArray': use(e.receiver, SIDE); break;
        case 'future': case 'reusableFuture': use(e.receiver, 'Client'); use(args[0], 'String'); break;
        // reset, resolve and reject are shared by multiple receiver classes.
        }
    }
    const pad = base ? BASE_CALL_PADS[method]?.paramTypes : undefined;
    const sig = base ? BASE_OVERRIDE_SIGS[method]?.params ?? BASE_ASYNC_PARAM_OVERRIDES[method] : undefined;
    const declared = calleeSig?.declaringClass;
    const inheritedBase = declared === 'Exchange' || declared === 'BaseExchange' || declared === 'PredictionExchange';
    for (let i = 0; i < args.length; i++) {
        // Mirror the printer's precedence. An explicit Object slot is not evidence,
        // even if the corresponding TS declaration has a narrower annotation.
        let type = own?.paramTypes[i] ?? pad?.[i] ?? sig?.[i];
        const p = calleeSig?.params[i];
        if (!type && p && !p.isRest && !own && !(base && BASE_CALL_PADS[method])) {
            // Base aliases (e.g. indexBy) can take either box despite a TS Dictionary
            // annotation. Trust their scalar slots, not a guessed collection overload.
            const resolved = javaTypeOf(p.type, p.rawTypeName);
            if (!(base && (!declared || inheritedBase)) || resolved === 'String' || resolved === 'Boolean') type = resolved;
        }
        use(args[i], localKind(type));
    }
}

/**
 * Gather requirements, not a declaration decision. The caller must check the producer,
 * all writes and conflicting kinds before narrowing. Keys are original TS names; discard
 * repeated bindings rather than mixing evidence across sibling scopes. Never infer from
 * a truthiness test, equality, string concatenation (either operand can be dynamic), or
 * a dynamic map key alone. A type guard only proves a kind inside its guarded branch.
 */
export function collectLocalUsage(ctx: JavaPrintContext, body: unknown): Map<string, Set<string>> {
    const out = new Map<string, Set<string>>();
    const declared = new Map<string, number>();
    const blocked = new Set<string>();
    const result = returnKind(ctx);
    const returnsTickers = ctx.currentMethod?.typedInfo?.javaReturnType === 'Tickers';
    const tickerWrites = new Map<string, IRExpr[]>();
    const guardedReads: [string, string][] = [];
    let branchDepth = 0;

    function bind(name: string): void {
        if (declared.has(name) || ctx.currentMethod?.paramNames?.includes(javaIdent(name))) blocked.add(name);
        declared.set(name, branchDepth);
    }
    function useKeyed(expr: IRExpr | undefined, type: string | undefined): void {
        // A safe reader inside one branch can probe a different shape than its
        // siblings (e.g. spot data is a list, swap data a dictionary).
        const e = expr && unwrap(expr);
        if (e?.kind !== 'varRef' || !type) return;
        if (declared.get(e.name) === branchDepth) use(e, type);
        else guardedReads.push([e.name, type]);
    }
    function block(expr: IRExpr | undefined): void {
        const e = expr && unwrap(expr);
        if (e?.kind === 'varRef') blocked.add(e.name);
    }
    function use(expr: IRExpr | undefined, type: string | undefined): void {
        if (!expr || !type) return;
        const e = unwrap(expr);
        if (e.kind === 'varRef' && !e.isClassOrConst && !e.isErrorClass && !e.cryptoAlgo && e.type.kind !== 'promise') {
            let types = out.get(e.name);
            if (!types) out.set(e.name, types = new Set());
            types.add(type);
        } else if (e.kind === 'ternary') {
            use(e.thenExpr, type);
            use(e.elseExpr, type);
        } else if (e.kind === 'nullishCoalesce') {
            use(e.left, type);
            use(e.right, type);
        }
    }
    function visit(node: unknown): void {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) {
            for (const child of node) visit(child);
            return;
        }
        const n = node as IRExpr | IRStmt;
        switch (n.kind) {
        case 'lambda': return; // different bindings and return type
        case 'varDecl':
            bind(n.name);
            if (n.rawTypeName) use(n.init, localKind(javaTypeOf(n.varType, n.rawTypeName)));
            break;
        case 'arrayDestructure': case 'objectDestructure':
            for (const t of n.targets) if (t && (n.isConst || !declared.has(t.name))) bind(t.name);
            use(n.init, n.kind === 'arrayDestructure' ? LIST : MAP);
            break;
        case 'forIn': bind(n.varName); use(n.object, MAP); break;
        case 'forOf': bind(n.varName); use(n.iterable, LIST); break;
        case 'forRange': bind(n.varName); use(n.start, 'Number'); use(n.end, 'Number'); use(n.step, 'Number'); break;
        case 'tryStmt': if (n.catchVar) bind(n.catchVar); break;
        case 'typeCheck': case 'numberIsInteger': case 'update': case 'awaitExpr': {
            if (n.kind === 'typeCheck' && n.check === 'isNull') break;
            // ++/-- cannot target Number; an awaited local is a future, not its payload.
            const target = unwrap(n.kind === 'typeCheck' ? n.target : n.kind === 'update' ? n.operand
                : n.kind === 'awaitExpr' ? n.expr : n.arg);
            if (target.kind === 'varRef') blocked.add(target.name);
            break;
        }
        case 'returnStmt':
            // Erased passthroughs (fetch2, watch/unwatch) can also return raw
            // arrays or boolean acknowledgements, even if a field is probed.
            if (result) use(n.value, result);
            else block(n.value);
            if (returnsTickers && n.value?.kind === 'varRef') {
                // The record stored under a symbol in a returned Tickers dictionary
                // is a single ticker, even if populated only in newUpdates mode.
                for (const row of tickerWrites.get(n.value.name) ?? []) use(row, MAP);
            }
            break;
        case 'cast': use(n.expr, localKind(javaTypeOf(n.targetType))); break;
        case 'assign':
            if (n.target.kind === 'varRef') use(n.value, localKind(javaTypeOf(n.target.type)));
            if (n.target.kind === 'propGet' && n.target.target.kind === 'thisRef') use(n.value, localKind(BASE_FIELD_TYPES[n.target.prop]));
            break;
        case 'propSet':
            if (n.target.kind === 'thisRef') use(n.value, localKind(BASE_FIELD_TYPES[n.prop]));
            else if (unwrapNullable(n.target.type).kind === 'dict') use(n.target, MAP);
            break;
        case 'propGet':
            if (!n.isMethodRef && unwrapNullable(n.target.type).kind === 'dict') use(n.target, MAP);
            break;
        // Method references are lowered to their Java method-name string.
        case 'dynamicCall': use(n.callee, 'String'); break;
        case 'methodCall': case 'superCall': case 'funcCall': case 'staticCall':
            // Some feeds resolve either a single row or an entire batch, which
            // filterByArray accepts in either form. Do not cast the batch to Map.
            if (returnsTickers && n.kind === 'methodCall' && n.method === 'filterByArray') block(n.args[0]);
            collectCall(ctx, n, use, useKeyed);
            break;
        case 'newExpr': if (JAVA_WS_CACHE_CLASSES.has(n.className)) use(n.args[0], 'Number'); break;
        case 'dictGet': case 'dictSet': case 'dictDelete': case 'dictHasKey':
            if (unwrapNullable(n.key.type).kind === 'string' || unwrapNullable(n.target.type).kind === 'dict') use(n.target, MAP);
            if (returnsTickers && n.kind === 'dictSet' && n.target.kind === 'varRef') {
                let values = tickerWrites.get(n.target.name);
                if (!values) tickerWrites.set(n.target.name, values = []);
                values.push(n.value);
            }
            break;
        case 'dictLen': case 'dictKeys': case 'dictValues': use(n.target, MAP); break;
        case 'arrGet': case 'arrSet': use(n.target, LIST); use(n.index, 'Number'); break;
        case 'arrIncludes':
            // Non-strict lowering falls back to arrIncludes on unknown strings too.
            if (unwrapNullable(n.target.type).kind === 'array') use(n.target, LIST);
            break;
        case 'arrPush': case 'arrPop': case 'arrShift': case 'arrReverse': case 'arrIndexOf':
        case 'arrLen': case 'arrSlice': case 'arrConcat': use(n.target, LIST); break;
        case 'arrJoin': use(n.target, LIST); use(n.sep, 'String'); break;
        case 'promiseAll': use(n.arg, LIST); break;
        case 'bytesLen': case 'bytesSlice': use(n.target, 'byte[]'); break;
        case 'strTrim': case 'strToLower': case 'strToUpper': case 'strLen': case 'strSlice': use(n.target, 'String'); break;
        case 'strGet': use(n.target, 'String'); use(n.index, 'Number'); break;
        case 'strIncludes': case 'strIndexOf': use(n.target, 'String'); use(n.search, 'String'); break;
        case 'strReplace': case 'strReplaceAll': use(n.target, 'String'); use(n.search, 'String'); use(n.replacement, 'String'); break;
        case 'strSplit': use(n.target, 'String'); use(n.sep, 'String'); break;
        case 'strStartsWith': use(n.target, 'String'); use(n.prefix, 'String'); break;
        case 'strEndsWith': use(n.target, 'String'); use(n.suffix, 'String'); break;
        case 'strPadStart': case 'strPadEnd': use(n.target, 'String'); use(n.padChar, 'String'); use(n.length, 'Number'); break;
        case 'jsonParse': use(n.arg, 'String'); break;
        case 'mathUnary': use(n.arg, 'Number'); break;
        case 'mathBinary': case 'arith': use(n.left, 'Number'); use(n.right, 'Number'); break;
        case 'numAdd':
            // Non-strict lowering also emits numAdd for any + any.
            if (isNumericType(n.left.type) || isNumericType(n.right.type)) {
                use(n.left, 'Number');
                use(n.right, 'Number');
            }
            break;
        case 'compare':
            if (n.op === 'eq' || n.op === 'neq') {
                // WS subscriptions and replies can contain true instead of a record.
                if (unwrap(n.left).kind === 'boolLit') block(n.right);
                if (unwrap(n.right).kind === 'boolLit') block(n.left);
            } else {
                const l = unwrapNullable(n.leftType).kind;
                const r = unwrapNullable(n.rightType).kind;
                const type = l === 'string' || r === 'string' ? 'String'
                    : isNumericType(n.leftType) || isNumericType(n.rightType) ? 'Number' : undefined;
                use(n.left, type);
                use(n.right, type);
            }
            break;
        }
        // Also descend through untagged dict entries, array elements and switch cases.
        for (const [k, child] of Object.entries(node)) {
            if (k === 'span' || k === 'comments' || k === 'calleeSig' || k === 'type' || k.endsWith('Type')) continue;
            const branch = k === 'thenBody' || k === 'elseBody' || k === 'thenExpr' || k === 'elseExpr'
                || (n.kind === 'logical' && k === 'right');
            if (branch) branchDepth++;
            visit(child);
            if (branch) branchDepth--;
        }
    }
    visit(body);
    // Branch-local probes can disprove a candidate (e.g. data assigned to a
    // dictionary in one branch, read at index 0 in another), not establish it.
    for (const [name, type] of guardedReads) out.get(name)?.add(type);
    for (const name of blocked) out.delete(name);
    return out;
}
