// Pure exhaustive-switch Java expression printer for the Typed IR.
// Uses assertNever on every closed union in build/ir/types.ts.
// ZERO Helpers.* calls, ZERO pasted private helper methods.

import {
    assertNever,
    unwrapNullable,
    type IRArithOp,
    type IRCompareOp,
    type IRExpr,
    type IRMathBinaryOp,
    type IRMathUnaryOp,
    type IRStmt,
    type IRType,
    type IRTypeCheckKind,
} from '../../types.js';
import type { JavaPrintContext } from './context.js';
import { implicitApiReturnType } from './implicit.js';
import { SAFE_READER } from './usage.js';
import {
    ALL_TYPED_MAP_CLASSES,
    BASE_CALL_PADS,
    BASE_FIELD_TYPES,
    BASE_METHOD_RETURNS,
    JAVA_CRYPTO_ALGOS,
    JAVA_WS_CACHE_CLASSES,
    UNIFIED_TYPED_MAP_CLASSES,
    UNIFIED_TYPED_MAP_RETURNS,
    capitalizeJava,
    escapeJavaString,
    isJavaBaseClass,
    javaIdent,
    javaReturnTypeOf,
    javaTypeOf,
    parsePairTypeArgs,
} from './types.js';

export type PrintStmtListFn = (stmts: IRStmt[], level: number) => string[];

export const MAP_SUBTYPE_CLASSES = new Set([
    'Map<String, Object>',
    ...ALL_TYPED_MAP_CLASSES,
    'io.github.ccxt.ws.WsOrderBook',
    'io.github.ccxt.ws.WsOrderBook.IndexedOrderBook',
    'io.github.ccxt.ws.WsOrderBook.CountedOrderBook',
]);

const PRECISION_CONSTANTS = new Set([
    'ROUND', 'TRUNCATE', 'DECIMAL_PLACES', 'SIGNIFICANT_DIGITS', 'TICK_SIZE', 'NO_PADDING', 'PAD_WITH_ZERO',
]);

export function isIntegralJavaType(t: string): boolean {
    return t === 'long' || t === 'Long' || t === 'int' || t === 'Integer';
}

export function isPrimitiveNumericJavaType(t: string): boolean {
    return t === 'int' || t === 'long' || t === 'double';
}

export function isNumericJavaType(t: string): boolean {
    return isIntegralJavaType(t) || t === 'double' || t === 'Double' || t === 'Number';
}

export function boxedJavaType(t: string): string {
    if (t === 'long') return 'Long';
    if (t === 'int') return 'Integer';
    if (t === 'double') return 'Double';
    if (t === 'boolean') return 'Boolean';
    return t;
}

export function isSimpleRepeatable(e: IRExpr): boolean {
    if (e.kind === 'paren') return isSimpleRepeatable(e.expr);
    if (
        e.kind === 'varRef'
        || e.kind === 'thisRef'
        || e.kind === 'strLit'
        || e.kind === 'intLit'
        || e.kind === 'floatLit'
        || e.kind === 'boolLit'
        || e.kind === 'nullLit'
    ) {
        return true;
    }
    if (e.kind === 'propGet' && e.target.kind === 'thisRef') {
        return true;
    }
    return false;
}

function ensureRepeatable(
    ctx: JavaPrintContext,
    e: IRExpr,
    javaType: string,
    printed: string,
    prefix = '_v',
): string {
    if (isSimpleRepeatable(e)) return printed;
    if (ctx.inConditionalExpr) return printed;
    const declType = javaType === 'null' || javaType === 'void' ? 'Object' : javaType;
    const tmp = ctx.freshTemp(prefix);
    ctx.registerTypeImports(declType);
    ctx.emitPrelude(`${declType} ${tmp} = ${printed};`);
    return tmp;
}

function extractConstInt(e: IRExpr): number | null {
    if (e.kind === 'paren') return extractConstInt(e.expr);
    if (e.kind === 'intLit') return Math.trunc(e.value);
    if (e.kind === 'arith' && e.op === 'neg') {
        const inner = extractConstInt(e.left);
        return inner !== null ? -inner : null;
    }
    if (e.kind === 'arith' && e.op === 'pos') {
        return extractConstInt(e.left);
    }
    return null;
}

function constantSource(ctx: JavaPrintContext, e: IRExpr): IRExpr {
    return e.kind === 'varRef' ? ctx.lookupVar(e.name)?.constInit ?? e : e;
}

// Generic.sum adds in double and boxes whole results as Long. Bound both integers
// to keep the addition exact; arbitrary doubles can also produce a Long.
function sumType(ctx: JavaPrintContext, args: IRExpr[]): string {
    if (args.length !== 2) return 'Number';
    const types = args.map(a => exprJavaType(ctx, a));
    if (types.every(isIntegralJavaType)) {
        const bounded = args.every((arg, i) => {
            const x = constantSource(ctx, arg);
            return types[i] === 'int' || Math.abs(extractConstInt(x) ?? Infinity) <= 2 ** 52
                || ['strLen', 'arrLen', 'bytesLen', 'dictLen', 'strIndexOf', 'arrIndexOf'].includes(x.kind);
        });
        return bounded ? 'long' : 'Long';
    }
    const [a, b] = args;
    if ((a.kind === 'floatLit' || a.kind === 'intLit') && (b.kind === 'floatLit' || b.kind === 'intLit')
        && !Number.isInteger(a.value + b.value)) return 'double';
    return 'Number';
}

// Generic.inArray coerces a Long-headed list, even for a String needle. Use
// freshly built string lists, not erased JSON lists or nullable parameters.
function printInArray(ctx: JavaPrintContext, item: IRExpr, list: IRExpr, body?: PrintStmtListFn): string {
    const needle = printExpr(ctx, item, body);
    const init = constantSource(ctx, list);
    if (exprJavaType(ctx, item) === 'String') {
        const literal = init.kind === 'arrayLit' && init.elements.every(el => !el.spread && el.expr.kind === 'strLit');
        if (literal && list.kind === 'arrayLit') {
            ctx.addImport('java.util.Arrays');
            return `Arrays.asList(${list.elements.map(el => printExpr(ctx, el.expr, body)).join(', ')}).contains(${needle})`;
        }
        if (list.kind === 'varRef' && exprJavaType(ctx, list) === 'List<String>' && (literal || init.kind === 'strSplit' || init.kind === 'dictKeys')) {
            return `${printExpr(ctx, list, body)}.contains(${needle})`;
        }
    }
    return `${ctx.thisRefExpr()}.inArray(${needle}, ${printExpr(ctx, list, body)})`;
}

function isStringArrayLit(ctx: JavaPrintContext, e: Extract<IRExpr, { kind: 'arrayLit' }>): boolean {
    if (e.elements.some((el) => el.spread)) return false;
    const elem = e.type.kind === 'array' ? unwrapNullable(e.type.elem) : null;
    if (!elem || elem.kind !== 'string') return false;
    return e.elements.every((el) => {
        const et = exprJavaType(ctx, el.expr);
        return et === 'String' || et === 'null';
    });
}

export function coerceMapKey(ctx: JavaPrintContext, keyExpr: IRExpr, printStmtList?: PrintStmtListFn): string {
    if (keyExpr.kind === 'strLit') return escapeJavaString(keyExpr.value);
    const s = printExpr(ctx, keyExpr, printStmtList);
    const kt = exprJavaType(ctx, keyExpr);
    if (kt === 'String') return s;
    return `String.valueOf(${s})`;
}

/** Exact static Java type of the expression emitted by printExpr(ctx, e). */
export function exprJavaType(ctx: JavaPrintContext, e: IRExpr): string {
    const baseType = ctx.baseType?.(e);
    if (baseType !== undefined) return baseType;
    switch (e.kind) {
    case 'strLit': return 'String';
    case 'intLit': return 'long';
    case 'floatLit': return 'double';
    case 'boolLit': return 'boolean';
    case 'nullLit': return 'null';
    case 'arrayLit': {
        return isStringArrayLit(ctx, e) ? 'List<String>' : 'List<Object>';
    }
    case 'dictLit': return 'Map<String, Object>';
    case 'varRef': {
        if (e.isErrorClass) return 'Class<?>';
        if (e.cryptoAlgo && JAVA_CRYPTO_ALGOS.has(e.cryptoAlgo)) return 'String';
        const b = ctx.lookupVar(e.name);
        if (b) return b.javaType;
        if (JAVA_CRYPTO_ALGOS.has(e.name)) return 'String';
        if (PRECISION_CONSTANTS.has(e.name)) return 'int';
        if (ctx.mod.metadata.referencedErrors.includes(e.name)) return 'Class<?>';
        return 'Object';
    }
    case 'thisRef': return ctx.className;
    case 'propGet': {
        if (e.target.kind === 'thisRef') {
            if (e.isMethodRef) return 'String';
            return BASE_FIELD_TYPES[e.prop] ?? 'Object';
        }
        const tt = exprJavaType(ctx, e.target);
        if (e.prop === 'decimals' && tt === 'Precise') return 'int';
        if ((e.prop === 'subscriptions' || e.prop === 'rejections') && (tt === 'Client' || e.target.type.kind === 'struct')) return 'Map<String, Object>';
        if (e.prop === 'futures' && (tt === 'Client' || e.target.type.kind === 'struct')) return 'Map<String, io.github.ccxt.ws.Future>';
        if (e.prop === 'url' && tt === 'Client') return 'String';
        if ((e.prop === 'lastPong' || e.prop === 'keepAlive') && tt === 'Client') return 'long';
        if (e.prop === 'hashmap' && (tt === 'io.github.ccxt.ws.ArrayCache' || tt.startsWith('io.github.ccxt.ws.ArrayCache.'))) {
            return 'Map<String, Object>';
        }
        return 'Object';
    }
    case 'propSet':
    case 'dictSet':
    case 'arrSet':
    case 'arrPop':
    case 'arrShift':
    case 'dictDelete':
    case 'jsonParse':
    case 'dynamicCall':
    case 'funcCall':
    case 'lambda':
        return 'Object';
    case 'dictGet': {
        const tt = exprJavaType(ctx, e.target);
        if (tt === 'Map<String, io.github.ccxt.ws.WsOrderBook>') return 'io.github.ccxt.ws.WsOrderBook';
        if (tt === 'Map<String, io.github.ccxt.ws.ArrayCache>') return 'io.github.ccxt.ws.ArrayCache';
        if (tt === 'Map<String, Map<String, Object>>') return 'Map<String, Object>';
        if (tt === 'Map<String, Client>') return 'Client';
        if (tt === 'Map<String, io.github.ccxt.ws.Future>') return 'io.github.ccxt.ws.Future';
        return 'Object';
    }
    case 'arrGet': {
        const tt = exprJavaType(ctx, e.target);
        const pairArgs = parsePairTypeArgs(tt);
        if (pairArgs) {
            const idx = extractConstInt(e.index);
            if (idx === 0) return pairArgs[0];
            if (idx === 1) return pairArgs[1];
        }
        if (tt === 'List<String>') return 'String';
        if (tt === 'List<CompletableFuture<?>>') return 'CompletableFuture<?>';
        return 'Object';
    }
    case 'strGet':
    case 'strConcat':
    case 'strSlice':
    case 'strReplace':
    case 'strReplaceAll':
    case 'strTrim':
    case 'strToLower':
    case 'strToUpper':
    case 'strPadStart':
    case 'strPadEnd':
    case 'arrJoin':
    case 'toString':
    case 'jsonStringify':
        return 'String';
    case 'bytesSlice':
        return 'byte[]';
    case 'strLen':
    case 'arrLen':
    case 'dictLen':
    case 'bytesLen':
    case 'strIndexOf':
    case 'arrIndexOf':
    case 'dateNow':
        return 'long';
    case 'parseInt':
        return 'Long';
    case 'parseFloat':
        return 'Double';
    case 'strIncludes':
    case 'arrIncludes':
    case 'dictHasKey':
    case 'strStartsWith':
    case 'strEndsWith':
    case 'numberIsInteger':
    case 'typeCheck':
    case 'compare':
    case 'logical':
    case 'truthy':
    case 'arrPush':
        return 'boolean';
    case 'arrReverse':
        return 'void';
    case 'strSplit':
    case 'dictKeys':
        return 'List<String>';
    case 'dictValues':
    case 'arrSlice':
    case 'arrConcat':
        return 'List<Object>';
    case 'promiseAll':
        return 'CompletableFuture<List<Object>>';
    case 'numAdd': {
        if (unwrapNullable(e.type).kind === 'int') return 'long';
        if (isIntegralJavaType(exprJavaType(ctx, e.left)) && isIntegralJavaType(exprJavaType(ctx, e.right))) return 'long';
        return 'double';
    }
    case 'arith': {
        if (e.op === 'div' || e.op === 'pow') return 'double';
        if (e.op === 'bitAnd' || e.op === 'bitOr' || e.op === 'bitXor' || e.op === 'bitNot' || e.op === 'shl' || e.op === 'shr' || e.op === 'ushr') return 'long';
        if (unwrapNullable(e.type).kind === 'int') return 'long';
        if (e.op === 'neg' || e.op === 'pos') {
            return isIntegralJavaType(exprJavaType(ctx, e.left)) ? 'long' : 'double';
        }
        if (e.right && isIntegralJavaType(exprJavaType(ctx, e.left)) && isIntegralJavaType(exprJavaType(ctx, e.right))) return 'long';
        return 'double';
    }
    case 'mathUnary':
        return (e.op === 'floor' || e.op === 'ceil' || e.op === 'round' || e.op === 'trunc') ? 'long' : 'double';
    case 'mathBinary':
        if ((e.op === 'min' || e.op === 'max') && isIntegralJavaType(exprJavaType(ctx, e.left)) && isIntegralJavaType(exprJavaType(ctx, e.right))) {
            return 'long';
        }
        return 'double';
    case 'update':
        return exprJavaType(ctx, e.operand);
    case 'methodCall': {
        if (e.receiver.kind === 'thisRef') {
            const own = ctx.ownMethods.get(e.method);
            if (own) return own.publicReturnType;
            if (e.isImplicitApi) return implicitApiReturnType(ctx, e.method);
            const known = BASE_METHOD_RETURNS[e.method];
            if (known) return known;
            if (e.method === 'safeDict' || e.method === 'safeDict2') {
                const defIdx = e.method === 'safeDict' ? 2 : 3;
                if (e.args.length <= defIdx || e.args[defIdx].kind === 'nullLit') return 'Map<String, Object>';
                const defType = exprJavaType(ctx, e.args[defIdx]);
                return MAP_SUBTYPE_CLASSES.has(defType) ? 'Map<String, Object>' : 'Object';
            }
            if (e.method === 'safeValue' && e.args.length === 2) {
                const valType = extractMapValueType(exprJavaType(ctx, e.args[0]));
                if (valType && valType !== 'Object') return valType;
            }
            if (e.method === 'hash') return e.args.length === 2 ? 'String' : 'Object';
            if (e.method === 'omit') {
                return (e.args.length >= 2 && MAP_SUBTYPE_CLASSES.has(exprJavaType(ctx, e.args[0]))) ? 'Map<String, Object>' : 'Object';
            }
            if (e.method === 'omitZero') {
                return (e.args.length >= 1 && exprJavaType(ctx, e.args[0]) === 'String') ? 'String' : 'Object';
            }
            if (e.method === 'sum') return sumType(ctx, e.args);
            if (e.method === 'convertToBigInt') {
                return (e.args.length === 1 && exprJavaType(ctx, e.args[0]) === 'String') ? 'String' : 'Object';
            }
            if (e.method === 'spawn') return 'io.github.ccxt.ws.Future';
            if (e.method === 'watch' || e.method === 'watchMultiple') return 'CompletableFuture<Object>';
            const typed = ctx.typedTable.get(e.method);
            if (typed) return `CompletableFuture<${typed.javaReturnType}>`;
            if (e.calleeSig && (e.calleeSig.isAsync || e.calleeSig.returnType.kind === 'promise')) {
                if (e.calleeSig.declaringClass && !isJavaBaseClass(e.calleeSig.declaringClass)) {
                    const inner = e.calleeSig.returnType.kind === 'promise' ? e.calleeSig.returnType.inner : e.calleeSig.returnType;
                    const raw = e.calleeSig.rawReturnTypeName?.match(/^Promise<(.+)>$/)?.[1];
                    const rt = javaReturnTypeOf(inner, raw);
                    if (rt.startsWith('Pair<')) return `CompletableFuture<${rt}>`;
                }
                return 'CompletableFuture<?>';
            }
            if (e.calleeSig && e.calleeSig.declaringClass && !isJavaBaseClass(e.calleeSig.declaringClass)) {
                if (!e.calleeSig.isAsync && e.calleeSig.rawReturnTypeName && UNIFIED_TYPED_MAP_RETURNS[e.calleeSig.rawReturnTypeName]) {
                    return UNIFIED_TYPED_MAP_RETURNS[e.calleeSig.rawReturnTypeName];
                }
                const rt = javaReturnTypeOf(e.calleeSig.returnType, e.calleeSig.rawReturnTypeName);
                return (!e.calleeSig.isAsync && rt === 'Double') ? 'Object' : rt;
            }
            return 'Object';
        }
        if (e.method === 'getLimit') return 'Long';
        if (e.method === 'limit' && e.args.length === 0) return 'io.github.ccxt.ws.WsOrderBook';
        if (e.method === 'reduce' && exprJavaType(ctx, e.receiver) === 'Precise') return 'Precise';
        if ((e.method === 'future' || e.method === 'reusableFuture') && exprJavaType(ctx, e.receiver) === 'Client') return 'io.github.ccxt.ws.Future';
        if (e.method === 'send' && exprJavaType(ctx, e.receiver) === 'Client') return 'CompletableFuture<Void>';
        if ((e.method === 'describe' || e.method === 'describeData') && e.args.length === 0) return 'Map<String, Object>';
        if (e.method === 'append' || e.method === 'resolve' || e.method === 'reject' || e.method === 'reset' || e.method === 'store' || e.method === 'storeArray' || e.method === 'onPong' || e.method === 'close') return 'void';
        return 'Object';
    }
    case 'superCall': {
        if (e.method === 'describe' || e.method === 'describeData') return 'Map<String, Object>';
        return BASE_METHOD_RETURNS[e.method] ?? 'Object';
    }
    case 'staticCall': {
        if (e.className === 'Precise') {
            return /^string(?:Gt|Ge|Lt|Le|Eq|Equals)$/.test(e.method) ? 'boolean' : 'String';
        }
        return 'Object';
    }
    case 'newExpr': {
        if (e.targetExpr) return 'BaseExchange';
        if (e.className === 'Precise') return 'Precise';
        if (JAVA_WS_CACHE_CLASSES.has(e.className)) return javaTypeOf({ kind: 'class', name: e.className });
        const restImp = ctx.mod.metadata.restExchangeImports?.find((r) => r.localName === e.className);
        if (restImp) return `io.github.ccxt.exchanges.${capitalizeJava(restImp.exchangeId)}`;
        return e.className;
    }
    case 'awaitExpr': {
        if (e.expr.kind === 'methodCall' && e.expr.receiver.kind === 'thisRef' && (e.expr.method === 'watch' || e.expr.method === 'watchMultiple')) {
            const w = javaTypeOf(e.type);
            return w === 'void' ? 'Object' : w;
        }
        const inner = exprJavaType(ctx, e.expr);
        if (inner.startsWith('CompletableFuture<') && inner.endsWith('>')) {
            const un = inner.slice('CompletableFuture<'.length, -1);
            return un === '?' ? 'Object' : un;
        }
        return 'Object';
    }
    case 'ternary': {
        const lt = exprJavaType(ctx, e.thenExpr);
        const rt = exprJavaType(ctx, e.elseExpr);
        if (lt === rt) return lt;
        if (lt === 'null') return boxedJavaType(rt);
        if (rt === 'null') return boxedJavaType(lt);
        if (isIntegralJavaType(lt) && isIntegralJavaType(rt)) {
            return (lt === 'long' || lt === 'int') && (rt === 'long' || rt === 'int') ? 'long' : 'Long';
        }
        if (isNumericJavaType(lt) && isNumericJavaType(rt)) {
            if (isPrimitiveNumericJavaType(lt) && isPrimitiveNumericJavaType(rt)) return 'double';
            if (
                (lt === 'Double' && (rt === 'Double' || isPrimitiveNumericJavaType(rt)))
                || (rt === 'Double' && (lt === 'Double' || isPrimitiveNumericJavaType(lt)))
            ) {
                return 'Double';
            }
            return 'Number';
        }
        if ((lt === 'boolean' || lt === 'Boolean') && (rt === 'boolean' || rt === 'Boolean')) {
            return 'Boolean';
        }
        if (MAP_SUBTYPE_CLASSES.has(lt) && MAP_SUBTYPE_CLASSES.has(rt)) {
            return 'Map<String, Object>';
        }
        return 'Object';
    }
    case 'nullishCoalesce': {
        const lt = exprJavaType(ctx, e.left);
        const rt = exprJavaType(ctx, e.right);
        if (lt === rt) return lt;
        return 'Object';
    }
    case 'cast':
        return javaTypeOf(e.targetType);
    case 'paren':
        return exprJavaType(ctx, e.expr);
    default:
        return assertNever(e, 'exprJavaType');
    }
}

function castExpr(s: string, src: string, targetType: string): string {
    if (src === 'null' || (src === 'List<?>' && targetType.startsWith('List<'))) {
        return `(${targetType}) (${s})`;
    }
    if (src === 'Object' && !targetType.includes('<')) {
        return `(${targetType}) (${s})`;
    }
    return `(${targetType}) (Object) (${s})`;
}

export function extractMapValueType(mapType: string): string | undefined {
    if (mapType.startsWith('Map<String, ') && mapType.endsWith('>')) {
        return mapType.slice('Map<String, '.length, -1);
    }
    return undefined;
}

function coerceArgument(ctx: JavaPrintContext, method: string, arity: number, index: number, arg: IRExpr | undefined, targetType: string, printStmtList?: PrintStmtListFn): string {
    // TypedSurface pairs List<String> with String[] only at full arity.
    if ((!arg || arg.kind === 'nullLit') && targetType === 'List<String>') {
        const info = ctx.typedTable.get(method);
        if (info && info.requiredParams.length + info.optionalParams.length === arity
            && (info.requiredParams[index] ?? info.optionalParams[index - info.requiredParams.length])?.javaType === targetType) {
            ctx.addImport('java.util.List');
            return '(List<String>) null';
        }
    }
    if (!arg) return 'null';
    return coerceExpr(ctx, arg, targetType, printStmtList);
}

// BaseExchange's generic producers infer the target element type; the list-default readers return a raw List.
function returnsAssignableList(ctx: JavaPrintContext, e: IRExpr): boolean {
    if (e.kind !== 'methodCall' || e.receiver.kind !== 'thisRef' || ctx.ownMethods.has(e.method)) return false;
    if (/^(?:sortBy2?|toArray|filterBy)$/.test(e.method)) return true;
    if (e.method !== 'safeList' && e.method !== 'safeList2') return false;
    const fallback = e.args[BASE_CALL_PADS[e.method].arity - 1];
    return !fallback || fallback.kind === 'nullLit' || fallback.kind === 'arrayLit' || exprJavaType(ctx, fallback) === 'List<Object>';
}

/** Coerce a printed Java expression to a required Java target type (zero helpers). */
export function coerceExpr(ctx: JavaPrintContext, e: IRExpr, targetType: string, printStmtList?: PrintStmtListFn): string {
    if (targetType === 'Object' || targetType === 'void') {
        return printExpr(ctx, e, printStmtList);
    }
    if (e.kind === 'awaitExpr' && e.expr.kind === 'methodCall' && e.expr.receiver.kind === 'thisRef'
        && (e.expr.method === 'watch' || e.expr.method === 'watchMultiple') && javaTypeOf(e.type) === 'Object'
        && !isPrimitiveNumericJavaType(targetType) && targetType !== 'boolean' && !UNIFIED_TYPED_MAP_CLASSES.has(targetType)) {
        return printWatchJoin(ctx, e.expr, targetType, printStmtList);
    }
    if (e.kind === 'nullLit') {
        if (targetType === 'int') return '0';
        if (targetType === 'long') return '0L';
        if (targetType === 'double') return '0.0';
        if (targetType === 'boolean') return 'false';
        return 'null';
    }
    if (targetType === 'Long') {
        if (e.kind === 'intLit') return `${Math.trunc(e.value)}L`;
        if (e.kind === 'floatLit') return `${Math.trunc(e.value)}L`;
        const s = printExpr(ctx, e, printStmtList);
        const src = exprJavaType(ctx, e);
        if (src === 'Long') return s;
        if (src === 'long' || src === 'int') return `Long.valueOf(${s})`;
        if (src === 'double') return `Long.valueOf((long) (${s}))`;
        if (src === 'Integer' || src === 'Double' || src === 'Number') {
            const v = ensureRepeatable(ctx, e, src, s, '_num');
            return `((${v}) == null ? null : Long.valueOf((${v}).longValue()))`;
        }
        if (src === 'String') return `${ctx.thisRefExpr()}.parseToInt(${s})`;
        if (src === 'Object') {
            const nVar = ctx.freshTemp('_n');
            return `((${s}) instanceof Number ${nVar} ? Long.valueOf(${nVar}.longValue()) : null)`;
        }
        const v = ensureRepeatable(ctx, e, src, s, '_num');
        return `((${v}) == null ? null : Long.valueOf(((Number) (${v})).longValue()))`;
    }
    if (targetType === 'long') {
        if (e.kind === 'intLit') return `${Math.trunc(e.value)}L`;
        if (e.kind === 'floatLit') return `${Math.trunc(e.value)}L`;
        const s = printExpr(ctx, e, printStmtList);
        const src = exprJavaType(ctx, e);
        if (src === 'long') return s;
        if (src === 'int') return `(long) (${s})`;
        if (src === 'double') return `(long) (${s})`;
        if (src === 'Long') return `java.util.Objects.requireNonNullElse(${s}, 0L).longValue()`;
        if (src === 'Integer') return `java.util.Objects.requireNonNullElse(${s}, 0).longValue()`;
        if (src === 'Double') return `java.util.Objects.requireNonNullElse(${s}, 0.0).longValue()`;
        if (src === 'Number') return `java.util.Objects.requireNonNullElse(${s}, 0L).longValue()`;
        if (src === 'String') return `Long.parseLong(${s})`;
        return `java.util.Objects.requireNonNullElse((Number) (${s}), 0L).longValue()`;
    }
    if (targetType === 'Double') {
        if (e.kind === 'intLit') return `${e.value}.0`;
        if (e.kind === 'floatLit') return formatFloat(e.value, e.raw);
        const s = printExpr(ctx, e, printStmtList);
        const src = exprJavaType(ctx, e);
        if (src === 'Double') return s;
        if (src === 'double' || src === 'long' || src === 'int') return `Double.valueOf(${s})`;
        if (src === 'Long' || src === 'Integer' || src === 'Number') {
            const v = ensureRepeatable(ctx, e, src, s, '_num');
            return `((${v}) == null ? null : Double.valueOf((${v}).doubleValue()))`;
        }
        if (src === 'String') return `${ctx.thisRefExpr()}.parseNumber(${s})`;
        if (src === 'Object') {
            const nVar = ctx.freshTemp('_n');
            return `((${s}) instanceof Number ${nVar} ? Double.valueOf(${nVar}.doubleValue()) : null)`;
        }
        const v = ensureRepeatable(ctx, e, src, s, '_num');
        return `((${v}) == null ? null : Double.valueOf(((Number) (${v})).doubleValue()))`;
    }
    if (targetType === 'Number') {
        if (e.kind === 'intLit') return `${Math.trunc(e.value)}L`;
        if (e.kind === 'floatLit') return formatFloat(e.value, e.raw);
        const s = printExpr(ctx, e, printStmtList);
        const src = exprJavaType(ctx, e);
        if (isNumericJavaType(src)) return s;
        return `(Number) (${s})`;
    }
    if (targetType === 'double') {
        if (e.kind === 'intLit') return `${e.value}.0`;
        if (e.kind === 'floatLit') return formatFloat(e.value, e.raw);
        const s = printExpr(ctx, e, printStmtList);
        const src = exprJavaType(ctx, e);
        if (src === 'double') return s;
        if (src === 'long' || src === 'int') return `(double) (${s})`;
        if (src === 'Double') return `java.util.Objects.requireNonNullElse(${s}, 0.0).doubleValue()`;
        if (src === 'Long') return `java.util.Objects.requireNonNullElse(${s}, 0L).doubleValue()`;
        if (src === 'Integer') return `java.util.Objects.requireNonNullElse(${s}, 0).doubleValue()`;
        if (src === 'Number') return `java.util.Objects.requireNonNullElse(${s}, 0.0).doubleValue()`;
        if (src === 'String') return `Double.parseDouble(${s})`;
        return `java.util.Objects.requireNonNullElse((Number) (${s}), 0.0).doubleValue()`;
    }
    if (targetType === 'int') {
        if (e.kind === 'intLit') return `${Math.trunc(e.value)}`;
        const s = printExpr(ctx, e, printStmtList);
        const src = exprJavaType(ctx, e);
        if (src === 'int') return s;
        if (src === 'long' || src === 'double') return `(int) (${s})`;
        if (src === 'Integer') return `java.util.Objects.requireNonNullElse(${s}, 0).intValue()`;
        if (src === 'Long') return `java.util.Objects.requireNonNullElse(${s}, 0L).intValue()`;
        if (src === 'Double') return `java.util.Objects.requireNonNullElse(${s}, 0.0).intValue()`;
        if (src === 'Number') return `java.util.Objects.requireNonNullElse(${s}, 0).intValue()`;
        if (src === 'String') return `Integer.parseInt(${s})`;
        return `java.util.Objects.requireNonNullElse((Number) (${s}), 0).intValue()`;
    }
    if (targetType === 'Boolean' || targetType === 'boolean') {
        if (e.kind === 'boolLit') return e.value ? 'true' : 'false';
        if (targetType === 'boolean') {
            return printCondition(ctx, e, printStmtList);
        }
        const s = printExpr(ctx, e, printStmtList);
        const src = exprJavaType(ctx, e);
        if (src === 'boolean' || src === 'Boolean') return s;
        return castExpr(s, src, 'Boolean');
    }
    if (targetType === 'String') {
        if (e.kind === 'strLit') return escapeJavaString(e.value);
        const s = printExpr(ctx, e, printStmtList);
        const src = exprJavaType(ctx, e);
        if (src === 'String') return s;
        return castExpr(s, src, 'String');
    }
    if (targetType === 'BigInteger') {
        const s = printExpr(ctx, e, printStmtList);
        const src = exprJavaType(ctx, e);
        ctx.addImport('java.math.BigInteger');
        if (src === 'BigInteger') return s;
        return castExpr(s, src, 'BigInteger');
    }
    if (targetType === 'byte[]') {
        const s = printExpr(ctx, e, printStmtList);
        const src = exprJavaType(ctx, e);
        if (src === 'byte[]') return s;
        return castExpr(s, src, 'byte[]');
    }
    if (targetType.startsWith('Map<String, ') && e.kind === 'methodCall' && e.receiver.kind === 'thisRef'
        && e.method === 'createSafeDictionary' && (e.args.length === 1 || targetType === 'Map<String, Object>')) {
        return printExpr(ctx, e, printStmtList);
    }
    if ((targetType === 'Map<String, Object>' || targetType === 'List<Object>')
        && (e.kind === 'dictGet' || e.kind === 'arrGet' || (e.kind === 'methodCall' && e.receiver.kind === 'thisRef'
            && /^(?:omit|safeValue[2N]?|parseJson|handleOption|filter(?:Out)?ByArray)$/.test(e.method)))
        && exprJavaType(ctx, e) === 'Object') {
        ctx.registerTypeImports(targetType);
        return `(${targetType}) (${printExpr(ctx, e, printStmtList)})`;
    }
    if (targetType === 'Map<String, Object>') {
        const s = printExpr(ctx, e, printStmtList);
        const src = exprJavaType(ctx, e);
        if (MAP_SUBTYPE_CLASSES.has(src)) return s;
        ctx.addImport('java.util.Map');
        return castExpr(s, src, 'Map<String, Object>');
    }
    if (targetType.startsWith('List<')) {
        if (returnsAssignableList(ctx, e)) return printExpr(ctx, e, printStmtList);
        if ((e.kind === 'varRef' && ctx.lookupVar(e.name)?.javaType === 'Object')
            || (e.kind === 'awaitExpr' && e.expr.kind === 'methodCall' && e.expr.receiver.kind === 'thisRef'
                && BASE_METHOD_RETURNS[e.expr.method] === 'CompletableFuture<Object>' && !ctx.ownMethods.has(e.expr.method))) {
            ctx.registerTypeImports(targetType);
            return `(${targetType}) (${printExpr(ctx, e, printStmtList)})`;
        }
    }
    if (targetType === 'List<String>') {
        // split(..., -1) always has a first element. Copy the tail rather than returning a view.
        if (e.kind === 'methodCall' && e.receiver.kind === 'thisRef' && e.method === 'arraySlice' && !ctx.ownMethods.has(e.method)
            && e.args.length === 2 && e.args[0].kind === 'varRef' && extractConstInt(e.args[1]) === 1) {
            const list = ctx.lookupVar(e.args[0].name);
            if (list?.javaType === 'List<String>' && list.constInit?.kind === 'strSplit' && !ctx.varMutatedAsArray.has(e.args[0].name)) {
                return `new ArrayList<>(${list.javaName}.subList(1, ${list.javaName}.size()))`;
            }
        }
        if (e.kind === 'arrayLit' && !e.elements.length) {
            ctx.addImport('java.util.ArrayList');
            return 'new ArrayList<String>()';
        }
        const s = printExpr(ctx, e, printStmtList);
        const src = exprJavaType(ctx, e);
        if (src === 'List<String>') return s;
        ctx.addImport('java.util.List');
        return castExpr(s, src, 'List<String>');
    }
    if (targetType === 'List<Object>' || targetType === 'List<?>') {
        if (e.kind === 'arrayLit' && !e.elements.some((el) => el.spread)) {
            ctx.addImport('java.util.ArrayList');
            if (e.elements.length === 0) return 'new ArrayList<Object>()';
            ctx.addImport('java.util.Arrays');
            const items = e.elements.map((el) => printExpr(ctx, el.expr, printStmtList));
            return `new ArrayList<Object>(Arrays.asList(${items.join(', ')}))`;
        }
        const s = printExpr(ctx, e, printStmtList);
        const src = exprJavaType(ctx, e);
        if (targetType === 'List<?>' && (src.startsWith('List<') || src.startsWith('Pair<'))) return s;
        if (src === 'List<Object>' || src.startsWith('Pair<')) return s;
        ctx.addImport('java.util.List');
        return castExpr(s, src, targetType);
    }
    if (targetType.startsWith('List<') && targetType.endsWith('>')) {
        const elemT = targetType.slice('List<'.length, -1);
        const eu = e.kind === 'paren' ? e.expr : e;
        if (eu.kind === 'arrayLit' && !eu.elements.some((el) => el.spread)) {
            ctx.addImport('java.util.ArrayList');
            ctx.registerTypeImports(targetType);
            if (eu.elements.length === 0) return `new ArrayList<${elemT}>()`;
            ctx.addImport('java.util.Arrays');
            if (elemT === 'CompletableFuture<?>') {
                const items = eu.elements.map((el) => printExpr(ctx, el.expr, printStmtList));
                return `new ArrayList<CompletableFuture<?>>(Arrays.<CompletableFuture<?>>asList(${items.join(', ')}))`;
            }
            const items = eu.elements.map((el) => coerceExpr(ctx, el.expr, elemT, printStmtList));
            return `new ArrayList<${elemT}>(Arrays.asList(${items.join(', ')}))`;
        }
    }
    if (targetType.startsWith('Pair<')) {
        const pairArgs = parsePairTypeArgs(targetType);
        let u: IRExpr = e;
        while (u.kind === 'paren') u = u.expr;
        if (pairArgs && u.kind === 'arrayLit' && u.elements.length === 2 && !u.elements[0].spread && !u.elements[1].spread) {
            ctx.registerTypeImports(targetType);
            const first = coerceExpr(ctx, u.elements[0].expr, pairArgs[0], printStmtList);
            const second = coerceExpr(ctx, u.elements[1].expr, pairArgs[1], printStmtList);
            return `new Pair<>(${first}, ${second})`;
        }
        if (pairArgs && u.kind === 'ternary') {
            ctx.registerTypeImports(targetType);
            const cond = printCondition(ctx, u.cond, printStmtList);
            ctx.enterConditional();
            const thenStr = coerceExpr(ctx, u.thenExpr, targetType, printStmtList);
            const elseStr = coerceExpr(ctx, u.elseExpr, targetType, printStmtList);
            ctx.exitConditional();
            return `((${cond}) ? (${thenStr}) : (${elseStr}))`;
        }
    }
    if (targetType === 'io.github.ccxt.ws.ArrayCache') {
        const s = printExpr(ctx, e, printStmtList);
        const src = exprJavaType(ctx, e);
        if (src === targetType || src.startsWith('io.github.ccxt.ws.ArrayCache.')) return s;
        return castExpr(s, src, targetType);
    }
    if (targetType === 'io.github.ccxt.ws.WsOrderBook') {
        const s = printExpr(ctx, e, printStmtList);
        const src = exprJavaType(ctx, e);
        if (src === targetType || src.startsWith('io.github.ccxt.ws.WsOrderBook.')) return s;
        return castExpr(s, src, targetType);
    }
    if (UNIFIED_TYPED_MAP_CLASSES.has(targetType)) {
        const s = printExpr(ctx, e, printStmtList);
        const src = exprJavaType(ctx, e);
        if (src === targetType) return s;
        ctx.registerTypeImports(targetType);
        const v = ensureRepeatable(ctx, e, src, s, '_raw');
        return `((${v}) == null ? null : new ${targetType}(${v}))`;
    }
    const s = printExpr(ctx, e, printStmtList);
    const src = exprJavaType(ctx, e);
    if (src === targetType) return s;
    ctx.registerTypeImports(targetType);
    return castExpr(s, src, targetType);
}

export function formatFloat(value: number, raw?: string): string {
    if (raw && /^-?[0-9]+\.[0-9]+(?:[eE][+-]?[0-9]+)?$/.test(raw)) return raw;
    const s = String(value);
    return s.includes('.') || s.includes('e') || s.includes('E') ? s : `${s}.0`;
}

function printLocalEmpty(ctx: JavaPrintContext, e: IRExpr, negated: boolean): string | undefined {
    while (e.kind === 'truthy' || e.kind === 'paren') e = e.expr;
    if (e.kind !== 'methodCall' || e.method !== 'isEmpty' || e.receiver.kind !== 'thisRef' || e.args.length !== 1
        || ctx.ownMethods.has(e.method) || (e.calleeSig?.declaringClass && !isJavaBaseClass(e.calleeSig.declaringClass))) return;
    const arg = e.args[0];
    if (arg.kind !== 'varRef') return;
    const binding = ctx.lookupVar(arg.name);
    if (!binding) return;
    const { javaName: name, javaType: type } = binding;
    if (!type.startsWith('List<') && !type.startsWith('Map<') && !type.startsWith('Pair<')
        && type !== 'io.github.ccxt.ws.ArrayCache' && !MAP_SUBTYPE_CLASSES.has(type)) return;
    if (binding.nonNull) return `${negated ? '!' : ''}${name}.isEmpty()`;
    return negated ? `(${name} != null && !${name}.isEmpty())` : `(${name} == null || ${name}.isEmpty())`;
}

export function printCondition(ctx: JavaPrintContext, e: IRExpr, printStmtList?: PrintStmtListFn): string {
    if (e.kind === 'truthy') return printCondition(ctx, e.expr, printStmtList);
    if (e.kind === 'boolLit') return e.value ? 'true' : 'false';
    if (e.kind === 'compare' || e.kind === 'typeCheck' || e.kind === 'strIncludes' || e.kind === 'arrIncludes' || e.kind === 'dictHasKey' || e.kind === 'strStartsWith' || e.kind === 'strEndsWith' || e.kind === 'numberIsInteger') {
        return printExpr(ctx, e, printStmtList);
    }
    if (e.kind === 'logical') {
        if (e.op === 'not') return printLocalEmpty(ctx, e.left, true) ?? `!(${printCondition(ctx, e.left, printStmtList)})`;
        const op = e.op === 'and' ? '&&' : '||';
        const lhs = printCondition(ctx, e.left, printStmtList);
        ctx.enterConditional();
        if (e.op === 'and') ctx.pushScope(e.left);
        const rhs = printCondition(ctx, e.right!, printStmtList);
        if (e.op === 'and') ctx.popScope();
        ctx.exitConditional();
        return `((${lhs}) ${op} (${rhs}))`;
    }
    if (e.kind === 'paren') return `(${printCondition(ctx, e.expr, printStmtList)})`;
    const s = printExpr(ctx, e, printStmtList);
    const jt = exprJavaType(ctx, e);
    if (jt === 'boolean') return s;
    if (jt === 'Boolean') return `Boolean.TRUE.equals(${s})`;
    if (jt === 'Object' && e.kind === 'dictGet' && unwrapNullable(e.type).kind === 'bool') {
        return `Boolean.TRUE.equals(${s})`;
    }
    if (jt === 'String') {
        const v = ensureRepeatable(ctx, e, 'String', s, '_s');
        return `((${v}) != null && !(${v}).isEmpty())`;
    }
    if (jt === 'long' || jt === 'int') return `((${s}) != 0)`;
    if (jt === 'double') {
        const v = ensureRepeatable(ctx, e, 'double', s, '_d');
        return `((${v}) != 0.0 && !Double.isNaN(${v}))`;
    }
    if (jt === 'Long') {
        const v = ensureRepeatable(ctx, e, 'Long', s, '_l');
        return `((${v}) != null && (${v}).longValue() != 0L)`;
    }
    if (jt === 'Integer') {
        const v = ensureRepeatable(ctx, e, 'Integer', s, '_i');
        return `((${v}) != null && (${v}).intValue() != 0)`;
    }
    if (jt === 'Double') {
        const v = ensureRepeatable(ctx, e, 'Double', s, '_d');
        return `((${v}) != null && (${v}).doubleValue() != 0.0 && !Double.isNaN((${v}).doubleValue()))`;
    }
    if (jt === 'Number') {
        const v = ensureRepeatable(ctx, e, 'Number', s, '_n');
        return `((${v}) != null && (${v}).doubleValue() != 0.0 && !Double.isNaN((${v}).doubleValue()))`;
    }
    if (
        MAP_SUBTYPE_CLASSES.has(jt)
        || jt.startsWith('Map<')
        || jt.startsWith('List<')
        || jt.startsWith('Pair<')
        || jt === 'Client'
        || jt === 'Precise'
        || jt === 'byte[]'
        || jt.startsWith('io.github.ccxt.')
    ) {
        return `((${s}) != null)`;
    }
    const v = ensureRepeatable(ctx, e, jt, s, '_b');
    return `((${v}) != null && !Boolean.FALSE.equals(${v}) && !"".equals(${v}))`;
}

export function printExpr(ctx: JavaPrintContext, e: IRExpr, printStmtList?: PrintStmtListFn, asStatement = false): string {
    const baseExpr = ctx.baseExpr?.(e);
    if (baseExpr !== undefined) return baseExpr;
    switch (e.kind) {
    case 'strLit':
        return escapeJavaString(e.value);
    case 'intLit': {
        const n = Math.trunc(e.value);
        return `${n}L`;
    }
    case 'floatLit':
        return formatFloat(e.value, e.raw);
    case 'boolLit':
        return e.value ? 'true' : 'false';
    case 'nullLit':
        return 'null';
    case 'arrayLit': {
        ctx.addImport('java.util.ArrayList');
        ctx.addImport('java.util.Arrays');
        const elemType = isStringArrayLit(ctx, e) ? 'String' : 'Object';
        if (e.elements.length === 0) {
            return `new ArrayList<${elemType}>()`;
        }
        const hasSpread = e.elements.some((el) => el.spread);
        if (!hasSpread) {
            const items = e.elements.map((el) =>
                elemType === 'String' ? coerceExpr(ctx, el.expr, 'String', printStmtList) : printExpr(ctx, el.expr, printStmtList)
            );
            return `new ArrayList<${elemType}>(Arrays.asList(${items.join(', ')}))`;
        }
        ctx.addImport('java.util.List');
        if (!ctx.inConditionalExpr) {
            const tmp = ctx.freshTemp('_list');
            ctx.emitPrelude(`List<Object> ${tmp} = new ArrayList<Object>();`);
            for (const el of e.elements) {
                if (el.spread) {
                    const sv = printExpr(ctx, el.expr, printStmtList);
                    const st = exprJavaType(ctx, el.expr);
                    const ref = ensureRepeatable(ctx, el.expr, st, sv, '_sp');
                    const listArg = st.startsWith('List<') ? ref : `(List<?>) (${ref})`;
                    ctx.emitPrelude(`if ((${ref}) != null) { ${tmp}.addAll(${listArg}); }`);
                } else {
                    ctx.emitPrelude(`${tmp}.add(${printExpr(ctx, el.expr, printStmtList)});`);
                }
            }
            return tmp;
        }
        let acc = 'new ArrayList<Object>()';
        for (const el of e.elements) {
            if (el.spread) {
                acc = `${ctx.thisRefExpr()}.arrayConcat(${acc}, ${printExpr(ctx, el.expr, printStmtList)})`;
            } else {
                acc = `${ctx.thisRefExpr()}.arrayConcat(${acc}, Arrays.asList(${printExpr(ctx, el.expr, printStmtList)}))`;
            }
        }
        return acc;
    }
    case 'dictLit': {
        ctx.addImport('java.util.HashMap');
        ctx.addImport('java.util.Map');
        if (e.entries.length === 0) {
            return 'new HashMap<String, Object>()';
        }
        const hasSpread = e.entries.some((ent) => ent.spread);
        const useAnonMap = ctx.inConditionalExpr
            || ctx.currentMethod?.name === 'describe'
            || ctx.currentMethod?.name === 'describeData';
        if (!hasSpread) {
            if (!useAnonMap) {
                const tmp = ctx.freshTemp('_m');
                ctx.emitPrelude(`Map<String, Object> ${tmp} = new HashMap<String, Object>();`);
                for (const ent of e.entries) {
                    const kStr = coerceMapKey(ctx, ent.key, printStmtList);
                    const vStr = printExpr(ctx, ent.value, printStmtList);
                    ctx.emitPrelude(`${tmp}.put(${kStr}, ${vStr});`);
                }
                return tmp;
            }
            // Anonymous HashMap initializer (also splits huge describe() bytecode across inner classes to avoid JVM 64KB limit).
            ctx.enterAnonClass();
            const puts: string[] = [];
            for (const ent of e.entries) {
                const kStr = coerceMapKey(ctx, ent.key, printStmtList);
                const vStr = printExpr(ctx, ent.value, printStmtList);
                puts.push(`put(${kStr}, ${vStr});`);
            }
            ctx.exitAnonClass();
            return `new HashMap<String, Object>() {{ ${puts.join(' ')} }}`;
        }
        const parts: string[] = [];
        for (const ent of e.entries) {
            if (ent.spread) {
                parts.push(printExpr(ctx, ent.value, printStmtList));
            } else if (!ctx.inConditionalExpr) {
                const tmp = ctx.freshTemp('_m');
                ctx.emitPrelude(`Map<String, Object> ${tmp} = new HashMap<String, Object>();`);
                const kStr = coerceMapKey(ctx, ent.key, printStmtList);
                const vStr = printExpr(ctx, ent.value, printStmtList);
                ctx.emitPrelude(`${tmp}.put(${kStr}, ${vStr});`);
                parts.push(tmp);
            } else {
                ctx.enterAnonClass();
                const kStr = coerceMapKey(ctx, ent.key, printStmtList);
                const vStr = printExpr(ctx, ent.value, printStmtList);
                ctx.exitAnonClass();
                parts.push(`new HashMap<String, Object>() {{ put(${kStr}, ${vStr}); }}`);
            }
        }
        return `${ctx.thisRefExpr()}.extend(${parts.join(', ')})`;
    }
    case 'varRef': {
        if (e.isErrorClass) {
            return `${e.name}.class`;
        }
        if (e.cryptoAlgo && JAVA_CRYPTO_ALGOS.has(e.cryptoAlgo)) {
            return `${e.cryptoAlgo}()`;
        }
        const b = ctx.lookupVar(e.name);
        if (b) return b.javaName;
        if (JAVA_CRYPTO_ALGOS.has(e.name)) {
            return `${e.name}()`;
        }
        if (ctx.mod.metadata.referencedErrors.includes(e.name)) {
            return `${e.name}.class`;
        }
        return javaIdent(e.name);
    }
    case 'thisRef':
        return ctx.thisRefExpr();
    case 'propGet': {
        if (e.target.kind === 'thisRef' && e.isMethodRef) {
            return escapeJavaString(e.prop);
        }
        if (e.target.kind === 'thisRef') {
            return `${ctx.thisRefExpr()}.${e.prop}`;
        }
        const targetStr = printExpr(ctx, e.target, printStmtList);
        const targetType = exprJavaType(ctx, e.target);
        if (
            targetType === 'Precise'
            || targetType === 'Client'
            || targetType === 'io.github.ccxt.ws.WsOrderBook'
            || targetType.startsWith('io.github.ccxt.ws.WsOrderBook.')
        ) {
            return `${targetStr}.${e.prop}`;
        }
        if (e.prop === 'hashmap' && (targetType === 'io.github.ccxt.ws.ArrayCache' || targetType.startsWith('io.github.ccxt.ws.ArrayCache.'))) {
            const ref = ensureRepeatable(ctx, e.target, targetType, targetStr, '_c');
            return `((${ref}) == null ? null : (${ref}).hashmap)`;
        }
        if (e.prop === 'subscriptions' && e.target.type.kind === 'struct') {
            return `((Client) (${targetStr})).subscriptions`;
        }
        const ref = ensureRepeatable(ctx, e.target, targetType, targetStr, '_t');
        const keyLit = escapeJavaString(e.prop);
        if (MAP_SUBTYPE_CLASSES.has(targetType) || targetType.startsWith('Map<')) {
            return `((${ref}) == null ? null : (${ref}).get(${keyLit}))`;
        }
        if (e.prop === 'hashmap' && targetType === 'Object') {
            ctx.addImport('java.util.Map');
            return `((${ref}) instanceof io.github.ccxt.ws.ArrayCache ? ((io.github.ccxt.ws.ArrayCache) (${ref})).hashmap : ((${ref}) == null ? null : ((Map<?, ?>) (${ref})).get(${keyLit})))`;
        }
        if ((e.prop === 'subscriptions' || e.prop === 'futures' || e.prop === 'rejections') && targetType === 'Object') {
            ctx.addImport('java.util.Map');
            return `((${ref}) instanceof Client ? ((Client) (${ref})).${e.prop} : ((${ref}) == null ? null : ((Map<?, ?>) (${ref})).get(${keyLit})))`;
        }
        ctx.addImport('java.util.Map');
        return `((${ref}) == null ? null : ((Map<?, ?>) (${ref})).get(${keyLit}))`;
    }
    case 'propSet': {
        if (e.target.kind === 'thisRef') {
            const fieldType = BASE_FIELD_TYPES[e.prop];
            const valStr = fieldType ? coerceExpr(ctx, e.value, fieldType, printStmtList) : printExpr(ctx, e.value, printStmtList);
            return `${ctx.thisRefExpr()}.${e.prop} = ${valStr}`;
        }
        const targetStr = printExpr(ctx, e.target, printStmtList);
        const targetType = exprJavaType(ctx, e.target);
        if (targetType === 'Precise' && e.prop === 'decimals') {
            return `${targetStr}.decimals = ${coerceExpr(ctx, e.value, 'int', printStmtList)}`;
        }
        if (targetType === 'Client' && (e.prop === 'lastPong' || e.prop === 'keepAlive')) {
            return `${targetStr}.${e.prop} = ${coerceExpr(ctx, e.value, 'long', printStmtList)}`;
        }
        if (targetType === 'Client' && e.prop === 'url') {
            return `${targetStr}.url = ${coerceExpr(ctx, e.value, 'String', printStmtList)}`;
        }
        if (targetType === 'Client' || targetType === 'Precise') {
            return `${targetStr}.${e.prop} = ${printExpr(ctx, e.value, printStmtList)}`;
        }
        const mapValType = extractMapValueType(targetType);
        const valStr = mapValType && mapValType !== 'Object'
            ? coerceExpr(ctx, e.value, mapValType, printStmtList)
            : printExpr(ctx, e.value, printStmtList);
        const keyLit = escapeJavaString(e.prop);
        if (MAP_SUBTYPE_CLASSES.has(targetType) || targetType.startsWith('Map<')) {
            return `(${targetStr}).put(${keyLit}, ${valStr})`;
        }
        ctx.addImport('java.util.Map');
        return `((Map<String, Object>) (${targetStr})).put(${keyLit}, ${valStr})`;
    }
    case 'strConcat': {
        const l = printExpr(ctx, e.left, printStmtList);
        const r = printExpr(ctx, e.right, printStmtList);
        const lt = exprJavaType(ctx, e.left);
        const rt = exprJavaType(ctx, e.right);
        if (lt === 'String' || rt === 'String') {
            return `(${l} + ${r})`;
        }
        return `(String.valueOf(${l}) + String.valueOf(${r}))`;
    }
    case 'numAdd': {
        return printNumBinary(ctx, '+', e.left, e.right, e.type, printStmtList);
    }
    case 'strLen': {
        const t = coerceExpr(ctx, e.target, 'String', printStmtList);
        return `(long) (${t}).length()`;
    }
    case 'arrLen': {
        const t = printExpr(ctx, e.target, printStmtList);
        const tt = exprJavaType(ctx, e.target);
        if (tt.startsWith('List<') || tt.startsWith('Pair<')) return `(long) (${t}).size()`;
        ctx.addImport('java.util.List');
        return `(long) ((List<?>) (${t})).size()`;
    }
    case 'dictLen': {
        const t = printExpr(ctx, e.target, printStmtList);
        const tt = exprJavaType(ctx, e.target);
        if (MAP_SUBTYPE_CLASSES.has(tt) || tt.startsWith('Map<')) return `(long) (${t}).size()`;
        ctx.addImport('java.util.Map');
        return `(long) ((Map<?, ?>) (${t})).size()`;
    }
    case 'bytesLen': {
        const t = coerceExpr(ctx, e.target, 'byte[]', printStmtList);
        return `(long) (${t}).length`;
    }
    case 'strSlice': {
        return printStrSlice(ctx, e.target, e.start, e.end, printStmtList);
    }
    case 'arrSlice': {
        return printArrSlice(ctx, e.target, e.start, e.end, printStmtList);
    }
    case 'bytesSlice': {
        const t = coerceExpr(ctx, e.target, 'byte[]', printStmtList);
        const ref = ensureRepeatable(ctx, e.target, 'byte[]', t, '_b');
        const start = coerceExpr(ctx, e.start, 'int', printStmtList);
        const end = e.end ? coerceExpr(ctx, e.end, 'int', printStmtList) : `(${ref}).length`;
        ctx.addImport('java.util.Arrays');
        return `Arrays.copyOfRange(${ref}, ${start}, ${end})`;
    }
    case 'dictGet': {
        const t = printExpr(ctx, e.target, printStmtList);
        const k = printExpr(ctx, e.key, printStmtList);
        const tt = exprJavaType(ctx, e.target);
        if (ALL_TYPED_MAP_CLASSES.has(tt)) {
            // Cast key to Object so TypedMap.get(Object) is selected instead of DTO-specific
            // get(String) overloads (e.g. Tickers/Balances) that throw on missing keys.
            const ref = ensureRepeatable(ctx, e.target, tt, t, '_d');
            return `((${ref}) == null ? null : (${ref}).get((Object) (${k})))`;
        }
        if (MAP_SUBTYPE_CLASSES.has(tt) || tt.startsWith('Map<')) {
            const ref = ensureRepeatable(ctx, e.target, tt, t, '_d');
            return `((${ref}) == null ? null : (${ref}).get(${k}))`;
        }
        ctx.addImport('java.util.Map');
        const map = ctx.freshTemp('_map');
        return `((Object) (${t}) instanceof Map<?, ?> ${map} ? ${map}.get(${k}) : null)`;
    }
    case 'arrGet': {
        const t = printExpr(ctx, e.target, printStmtList);
        const tt = exprJavaType(ctx, e.target);
        const pairArgs = parsePairTypeArgs(tt);
        const constIdx = extractConstInt(e.index);
        if (pairArgs && constIdx === 0) {
            const ref = ensureRepeatable(ctx, e.target, tt, t, '_p');
            return `((${ref}) == null ? null : (${ref}).first())`;
        }
        if (pairArgs && constIdx === 1) {
            const ref = ensureRepeatable(ctx, e.target, tt, t, '_p');
            return `((${ref}) == null ? null : (${ref}).second())`;
        }
        const idx = coerceExpr(ctx, e.index, 'int', printStmtList);
        const ref = ensureRepeatable(ctx, e.target, tt, t, '_a');
        const iv = ensureRepeatable(ctx, e.index, 'int', idx, '_ix');
        if (tt.startsWith('List<') || tt.startsWith('Pair<')) {
            return `((${ref}) == null || (${iv}) < 0 || (${iv}) >= (${ref}).size() ? null : (${ref}).get(${iv}))`;
        }
        ctx.addImport('java.util.List');
        return `((${ref}) == null || (${iv}) < 0 || (${iv}) >= ((List<?>) (${ref})).size() ? null : ((List<?>) (${ref})).get(${iv}))`;
    }
    case 'strGet': {
        const t = coerceExpr(ctx, e.target, 'String', printStmtList);
        const idx = coerceExpr(ctx, e.index, 'int', printStmtList);
        const ref = ensureRepeatable(ctx, e.target, 'String', t, '_s');
        const iv = ensureRepeatable(ctx, e.index, 'int', idx, '_ix');
        return `((${ref}) == null || (${iv}) < 0 || (${iv}) >= (${ref}).length() ? null : String.valueOf((${ref}).charAt(${iv})))`;
    }
    case 'dictSet': {
        const t = printExpr(ctx, e.target, printStmtList);
        const k = coerceMapKey(ctx, e.key, printStmtList);
        const tt = exprJavaType(ctx, e.target);
        const mapValType = extractMapValueType(tt);
        const v = mapValType && mapValType !== 'Object'
            ? coerceExpr(ctx, e.value, mapValType, printStmtList)
            : printExpr(ctx, e.value, printStmtList);
        if (MAP_SUBTYPE_CLASSES.has(tt) || tt.startsWith('Map<')) {
            if (e.target.kind === 'propGet' && e.target.prop === 'subscriptions' && exprJavaType(ctx, e.target.target) === 'Client'
                && e.value.kind === 'methodCall' && e.value.receiver.kind === 'thisRef' && e.value.method === 'createSafeDictionary'
                && e.value.args[0]?.kind === 'boolLit' && e.value.args[0].value) {
                return `(${t}).putIfAbsent(${k}, ${v})`;
            }
            return `(${t}).put(${k}, ${v})`;
        }
        ctx.addImport('java.util.Map');
        return `((Map<String, Object>) (${t})).put(${k}, ${v})`;
    }
    case 'arrSet': {
        const t = printExpr(ctx, e.target, printStmtList);
        const idx = coerceExpr(ctx, e.index, 'int', printStmtList);
        const v = printExpr(ctx, e.value, printStmtList);
        const tt = exprJavaType(ctx, e.target);
        if (tt === 'List<String>') {
            return `(${t}).set(${idx}, ${coerceExpr(ctx, e.value, 'String', printStmtList)})`;
        }
        if (tt === 'List<Object>') {
            return `(${t}).set(${idx}, ${v})`;
        }
        ctx.addImport('java.util.List');
        return `((List<Object>) (${t})).set(${idx}, ${v})`;
    }
    case 'strIncludes': {
        const t = coerceExpr(ctx, e.target, 'String', printStmtList);
        const s = coerceExpr(ctx, e.search, 'String', printStmtList);
        const ref = ensureRepeatable(ctx, e.target, 'String', t, '_s');
        return `((${ref}) != null && (${ref}).contains(${s}))`;
    }
    case 'arrIncludes':
        return printInArray(ctx, e.item, e.target, printStmtList);
    case 'dictHasKey': {
        const t = printExpr(ctx, e.target, printStmtList);
        const k = printExpr(ctx, e.key, printStmtList);
        const tt = exprJavaType(ctx, e.target);
        const ref = ensureRepeatable(ctx, e.target, tt, t, '_m');
        if (MAP_SUBTYPE_CLASSES.has(tt) || tt.startsWith('Map<')) {
            return `((${ref}) != null && (${ref}).containsKey(${k}))`;
        }
        ctx.addImport('java.util.Map');
        const map = ctx.freshTemp('_map');
        return `((Object) (${ref}) instanceof Map<?, ?> ${map} && ${map}.containsKey(${k}))`;
    }
    case 'strIndexOf': {
        const t = coerceExpr(ctx, e.target, 'String', printStmtList);
        const s = coerceExpr(ctx, e.search, 'String', printStmtList);
        const ref = ensureRepeatable(ctx, e.target, 'String', t, '_s');
        return `(long) ((${ref}) == null ? -1 : (${ref}).indexOf(${s}))`;
    }
    case 'arrIndexOf': {
        const t = printExpr(ctx, e.target, printStmtList);
        const item = printExpr(ctx, e.item, printStmtList);
        const tt = exprJavaType(ctx, e.target);
        const ref = ensureRepeatable(ctx, e.target, tt, t, '_a');
        if (tt.startsWith('List<')) {
            return `(long) ((${ref}) == null ? -1 : (${ref}).indexOf(${item}))`;
        }
        ctx.addImport('java.util.List');
        return `(long) ((${ref}) == null ? -1 : ((List<?>) (${ref})).indexOf(${item}))`;
    }
    case 'strSplit': {
        ctx.addImport('java.util.ArrayList');
        ctx.addImport('java.util.Arrays');
        const t = coerceExpr(ctx, e.target, 'String', printStmtList);
        const sep = coerceExpr(ctx, e.sep, 'String', printStmtList);
        return `new ArrayList<String>(Arrays.asList((${t}).split(java.util.regex.Pattern.quote(${sep}), -1)))`;
    }
    case 'arrJoin': {
        const t = printExpr(ctx, e.target, printStmtList);
        const sep = coerceExpr(ctx, e.sep, 'String', printStmtList);
        const tt = exprJavaType(ctx, e.target);
        if (tt === 'List<String>') {
            return `String.join(${sep}, ${t})`;
        }
        ctx.addImport('java.util.List');
        ctx.addImport('java.util.stream.Collectors');
        return `((List<?>) (${t})).stream().map(x -> x == null ? "" : String.valueOf(x)).collect(Collectors.joining(${sep}))`;
    }
    case 'strReplace': {
        const t = coerceExpr(ctx, e.target, 'String', printStmtList);
        const s = coerceExpr(ctx, e.search, 'String', printStmtList);
        const r = coerceExpr(ctx, e.replacement, 'String', printStmtList);
        return `(${t}).replaceFirst(java.util.regex.Pattern.quote(${s}), java.util.regex.Matcher.quoteReplacement(${r}))`;
    }
    case 'strReplaceAll': {
        const t = coerceExpr(ctx, e.target, 'String', printStmtList);
        const s = coerceExpr(ctx, e.search, 'String', printStmtList);
        const r = coerceExpr(ctx, e.replacement, 'String', printStmtList);
        return `(${t}).replace(${s}, ${r})`;
    }
    case 'strTrim':
        return `(${coerceExpr(ctx, e.target, 'String', printStmtList)}).trim()`;
    case 'strToLower':
        return `(${coerceExpr(ctx, e.target, 'String', printStmtList)}).toLowerCase()`;
    case 'strToUpper':
        return `(${coerceExpr(ctx, e.target, 'String', printStmtList)}).toUpperCase()`;
    case 'strStartsWith': {
        const t = coerceExpr(ctx, e.target, 'String', printStmtList);
        const p = coerceExpr(ctx, e.prefix, 'String', printStmtList);
        const ref = ensureRepeatable(ctx, e.target, 'String', t, '_s');
        return `((${ref}) != null && (${ref}).startsWith(${p}))`;
    }
    case 'strEndsWith': {
        const t = coerceExpr(ctx, e.target, 'String', printStmtList);
        const p = coerceExpr(ctx, e.suffix, 'String', printStmtList);
        const ref = ensureRepeatable(ctx, e.target, 'String', t, '_s');
        return `((${ref}) != null && (${ref}).endsWith(${p}))`;
    }
    case 'strPadStart':
        return printStrPad(ctx, 'start', e.target, e.length, e.padChar, printStmtList);
    case 'strPadEnd':
        return printStrPad(ctx, 'end', e.target, e.length, e.padChar, printStmtList);
    case 'toString': {
        if (e.radix) {
            const num = coerceExpr(ctx, e.target, 'long', printStmtList);
            const rad = coerceExpr(ctx, e.radix, 'int', printStmtList);
            return `Long.toString(${num}, ${rad})`;
        }
        const targetStr = printExpr(ctx, e.target, printStmtList);
        return `String.valueOf(${targetStr})`;
    }
    case 'arrPush': {
        const t = printExpr(ctx, e.target, printStmtList);
        const item = printExpr(ctx, e.item, printStmtList);
        const tt = exprJavaType(ctx, e.target);
        if (tt === 'List<String>') {
            return `(${t}).add(${coerceExpr(ctx, e.item, 'String', printStmtList)})`;
        }
        if (tt.startsWith('List<') && tt !== 'List<?>') {
            return `(${t}).add(${item})`;
        }
        ctx.addImport('java.util.List');
        return `((List<Object>) (${t})).add(${item})`;
    }
    case 'arrPop': {
        const t = printExpr(ctx, e.target, printStmtList);
        const tt = exprJavaType(ctx, e.target);
        const ref = ensureRepeatable(ctx, e.target, tt, t, '_a');
        if (tt.startsWith('List<') && tt !== 'List<?>') {
            return `(${ref}).remove((${ref}).size() - 1)`;
        }
        ctx.addImport('java.util.List');
        return `((List<Object>) (${ref})).remove(((List<?>) (${ref})).size() - 1)`;
    }
    case 'arrShift': {
        const t = printExpr(ctx, e.target, printStmtList);
        const tt = exprJavaType(ctx, e.target);
        if (tt.startsWith('List<') && tt !== 'List<?>') return `(${t}).remove(0)`;
        ctx.addImport('java.util.List');
        return `((List<Object>) (${t})).remove(0)`;
    }
    case 'arrReverse': {
        const t = printExpr(ctx, e.target, printStmtList);
        const tt = exprJavaType(ctx, e.target);
        if (tt.startsWith('List<')) return `java.util.Collections.reverse(${t})`;
        ctx.addImport('java.util.List');
        return `java.util.Collections.reverse((List<?>) (${t}))`;
    }
    case 'arrConcat': {
        ctx.addImport('java.util.ArrayList');
        ctx.addImport('java.util.List');
        const a = printExpr(ctx, e.target, printStmtList);
        const b = printExpr(ctx, e.other, printStmtList);
        if (!ctx.inConditionalExpr) {
            const at = exprJavaType(ctx, e.target);
            const bt = exprJavaType(ctx, e.other);
            const aRef = ensureRepeatable(ctx, e.target, at, a, '_la');
            const bRef = ensureRepeatable(ctx, e.other, bt, b, '_lb');
            const aArg = at.startsWith('List<') ? aRef : `(List<?>) (${aRef})`;
            const bArg = bt.startsWith('List<') ? bRef : `(List<?>) (${bRef})`;
            const tmp = ctx.freshTemp('_cat');
            ctx.emitPrelude(`List<Object> ${tmp} = new ArrayList<Object>();`);
            ctx.emitPrelude(`if ((${aRef}) != null) { ${tmp}.addAll(${aArg}); }`);
            ctx.emitPrelude(`if ((${bRef}) != null) { ${tmp}.addAll(${bArg}); }`);
            return tmp;
        }
        return `${ctx.thisRefExpr()}.arrayConcat(${a}, ${b})`;
    }
    case 'dictKeys': {
        ctx.addImport('java.util.ArrayList');
        const t = printExpr(ctx, e.target, printStmtList);
        const tt = exprJavaType(ctx, e.target);
        if (MAP_SUBTYPE_CLASSES.has(tt) || tt.startsWith('Map<String,')) {
            return `new ArrayList<String>((${t}).keySet())`;
        }
        ctx.addImport('java.util.Map');
        return `new ArrayList<String>(((Map<String, ?>) (${t})).keySet())`;
    }
    case 'dictValues': {
        ctx.addImport('java.util.ArrayList');
        const t = printExpr(ctx, e.target, printStmtList);
        const tt = exprJavaType(ctx, e.target);
        if (MAP_SUBTYPE_CLASSES.has(tt) || tt.startsWith('Map<')) {
            return `new ArrayList<Object>((${t}).values())`;
        }
        ctx.addImport('java.util.Map');
        return `new ArrayList<Object>(((Map<?, ?>) (${t})).values())`;
    }
    case 'dictDelete': {
        const t = printExpr(ctx, e.target, printStmtList);
        const k = printExpr(ctx, e.key, printStmtList);
        const tt = exprJavaType(ctx, e.target);
        if (MAP_SUBTYPE_CLASSES.has(tt) || tt.startsWith('Map<')) {
            return `(${t}).remove(${k})`;
        }
        ctx.addImport('java.util.Map');
        return `((Map<?, ?>) (${t})).remove(${k})`;
    }
    case 'jsonParse':
        return `${ctx.thisRefExpr()}.parseJson(${printExpr(ctx, e.arg, printStmtList)})`;
    case 'jsonStringify':
        return `${ctx.thisRefExpr()}.json(${printExpr(ctx, e.arg, printStmtList)})`;
    case 'promiseAll': {
        ctx.addImport('java.util.ArrayList');
        ctx.addImport('java.util.Arrays');
        ctx.addImport('java.util.List');
        ctx.addImport('java.util.concurrent.CompletableFuture');
        if (e.arg.kind === 'arrayLit' && e.arg.elements.every((el) => !el.spread)) {
            if (e.arg.elements.length === 0) {
                return 'CompletableFuture.<List<Object>>completedFuture(new ArrayList<Object>())';
            }
            const futs: string[] = [];
            for (const el of e.arg.elements) {
                const raw = printExpr(ctx, el.expr, printStmtList);
                const rt = exprJavaType(ctx, el.expr);
                let futExpr: string;
                if (rt.startsWith('CompletableFuture<')) {
                    futExpr = raw;
                } else if (rt === 'io.github.ccxt.ws.Future') {
                    futExpr = `(${raw}).getFuture()`;
                } else {
                    const ref = ensureRepeatable(ctx, el.expr, rt, raw, '_fe');
                    futExpr = `((${ref}) instanceof io.github.ccxt.ws.Future ? ((io.github.ccxt.ws.Future) (${ref})).getFuture() : (CompletableFuture<?>) (${ref}))`;
                }
                if (!ctx.inConditionalExpr && !isSimpleRepeatable(el.expr)) {
                    const fTmp = ctx.freshTemp('_f');
                    ctx.emitPrelude(`CompletableFuture<?> ${fTmp} = ${futExpr};`);
                    futs.push(fTmp);
                } else {
                    futs.push(futExpr);
                }
            }
            const doneVar = ctx.freshTemp('_v');
            return `CompletableFuture.allOf(${futs.join(', ')}).thenApply(${doneVar} -> (List<Object>) new ArrayList<Object>(Arrays.asList(${futs.map((f) => `(${f}).join()`).join(', ')})))`;
        }
        ctx.addImport('java.util.stream.Collectors');
        const argType = exprJavaType(ctx, e.arg);
        if (argType === 'List<CompletableFuture<?>>') {
            const listRaw = printExpr(ctx, e.arg, printStmtList);
            const listRef = ensureRepeatable(ctx, e.arg, 'List<CompletableFuture<?>>', listRaw, '_pl');
            const doneVar = ctx.freshTemp('_pd');
            return `CompletableFuture.allOf(${listRef}.toArray(new CompletableFuture<?>[0])).thenApply(${doneVar} -> (List<Object>) new ArrayList<Object>(${listRef}.stream().<Object>map(CompletableFuture::join).collect(Collectors.toList())))`;
        }
        const listRaw = coerceExpr(ctx, e.arg, 'List<?>', printStmtList);
        const listRef = ensureRepeatable(ctx, e.arg, 'List<?>', listRaw, '_pl');
        const fList = ctx.freshTemp('_pf');
        const itemVar = ctx.freshTemp('_pi');
        const doneVar = ctx.freshTemp('_pd');
        const toCf = `(${itemVar} instanceof io.github.ccxt.ws.Future ? ((io.github.ccxt.ws.Future) ${itemVar}).getFuture() : (CompletableFuture<?>) ${itemVar})`;
        if (!ctx.inConditionalExpr) {
            ctx.emitPrelude(`List<CompletableFuture<?>> ${fList} = (${listRef}).stream().map(${itemVar} -> ${toCf}).collect(Collectors.toList());`);
            return `CompletableFuture.allOf(${fList}.toArray(new CompletableFuture<?>[0])).thenApply(${doneVar} -> (List<Object>) new ArrayList<Object>(${fList}.stream().<Object>map(CompletableFuture::join).collect(Collectors.toList())))`;
        }
        return `CompletableFuture.supplyAsync(() -> { List<CompletableFuture<?>> ${fList} = (${listRef}).stream().map(${itemVar} -> ${toCf}).collect(Collectors.toList()); CompletableFuture.allOf(${fList}.toArray(new CompletableFuture<?>[0])).join(); return (List<Object>) new ArrayList<Object>(${fList}.stream().<Object>map(CompletableFuture::join).collect(Collectors.toList())); })`;
    }
    case 'mathUnary':
        return printMathUnary(ctx, e.op, e.arg, printStmtList);
    case 'mathBinary':
        return printMathBinary(ctx, e.op, e.left, e.right, printStmtList);
    case 'parseInt':
        return printParseToInt(ctx, e.arg, printStmtList);
    case 'parseFloat':
        return `${ctx.thisRefExpr()}.parseNumber(${printExpr(ctx, e.arg, printStmtList)})`;
    case 'dateNow':
        return 'System.currentTimeMillis()';
    case 'numberIsInteger': {
        const v = printExpr(ctx, e.arg, printStmtList);
        const vt = exprJavaType(ctx, e.arg);
        if (vt === 'int' || vt === 'long') return 'true';
        if (vt === 'Integer' || vt === 'Long') return `((${v}) != null)`;
        if (vt === 'double') {
            const ref = ensureRepeatable(ctx, e.arg, 'double', v, '_d');
            return `(${ref} == Math.floor(${ref}) && !Double.isInfinite(${ref}))`;
        }
        if (vt === 'Double') {
            const ref = ensureRepeatable(ctx, e.arg, 'Double', v, '_d');
            return `((${ref}) != null && (${ref}).doubleValue() == Math.floor((${ref}).doubleValue()) && !Double.isInfinite((${ref}).doubleValue()))`;
        }
        return `((${v}) instanceof Number _n && _n.doubleValue() == Math.floor(_n.doubleValue()) && !Double.isInfinite(_n.doubleValue()))`;
    }
    case 'typeCheck':
        return printTypeCheck(ctx, e.check, e.target, e.className, e.negated, printStmtList);
    case 'compare':
        return printCompare(ctx, e.op, e.left, e.right, e.leftType, e.rightType, printStmtList);
    case 'arith':
        return printArith(ctx, e.op, e.left, e.right, e.type, printStmtList);
    case 'update': {
        const op = e.op === 'inc' ? '++' : '--';
        const target = printExpr(ctx, e.operand, printStmtList);
        return e.prefix ? `${op}${target}` : `${target}${op}`;
    }
    case 'logical':
        return printCondition(ctx, e, printStmtList);
    case 'truthy':
        return printCondition(ctx, e.expr, printStmtList);
    case 'nullishCoalesce': {
        const l = printExpr(ctx, e.left, printStmtList);
        const lt = exprJavaType(ctx, e.left);
        const ref = ensureRepeatable(ctx, e.left, lt, l, '_nc');
        ctx.enterConditional();
        const r = printExpr(ctx, e.right, printStmtList);
        ctx.exitConditional();
        return `((${ref}) != null ? (${ref}) : (${r}))`;
    }
    case 'methodCall':
        if (!asStatement && e.receiver.kind === 'thisRef' && !ctx.ownMethods.has(e.method)) {
            const [a, b] = e.args;
            if (e.method === 'sum' && isPrimitiveNumericJavaType(sumType(ctx, e.args))) {
                const widen = e.args.every(x => boxedJavaType(exprJavaType(ctx, x)) === 'Integer');
                return `(${widen ? '(long) ' : ''}${printExpr(ctx, a, printStmtList)} + ${printExpr(ctx, b, printStmtList)})`;
            }
            if (e.method === 'inArray' && e.args.length === 2) return printInArray(ctx, a, b, printStmtList);
            if (e.method === 'binaryConcat' && !e.args.length) return 'new byte[0]';
            if (e.method === 'binaryLength' && e.args.length === 1 && exprJavaType(ctx, a) === 'byte[]') {
                const bytes = printExpr(ctx, a, printStmtList);
                return a.kind === 'varRef' ? `${bytes}.length` : `(${bytes}).length`;
            }
        }
        return (!asStatement ? printLocalEmpty(ctx, e, false) : undefined) ?? printMethodCall(ctx, e, printStmtList);
    case 'superCall': {
        if (ctx.isWs && e.method === 'describeData') {
            const parentWs = ctx.mod.metadata.superClass;
            const parentClass = capitalizeJava(parentWs && !parentWs.endsWith('Rest') ? parentWs : 'binance');
            return `new io.github.ccxt.exchanges.pro.${parentClass}().describeData()`;
        }
        const pad = BASE_CALL_PADS[e.method];
        let args: string[];
        if (pad) args = buildPaddedArgs(ctx, e.method, e.args, pad, printStmtList);
        else args = e.args.map((a) => printExpr(ctx, a, printStmtList));
        return `super.${e.method}(${args.join(', ')})`;
    }
    case 'staticCall': {
        const args = e.args.map((a) => printExpr(ctx, a, printStmtList));
        return `${e.className}.${e.method}(${args.join(', ')})`;
    }
    case 'funcCall': {
        const args = e.args.map((a) => printExpr(ctx, a, printStmtList));
        return `${e.name}(${args.join(', ')})`;
    }
    case 'dynamicCall': {
        const callee = printExpr(ctx, e.callee, printStmtList);
        const args = e.args.map((a) => printExpr(ctx, a, printStmtList));
        return `${ctx.thisRefExpr()}.callDynamically(${[callee, ...args].join(', ')})`;
    }
    case 'newExpr': {
        if (e.targetExpr) {
            const args = e.args.map((a) => printExpr(ctx, a, printStmtList));
            return `${ctx.thisRefExpr()}.dynamicallyCreateInstance(String.valueOf(${printExpr(ctx, e.targetExpr, printStmtList)}), ${args[0] ?? 'new HashMap<String, Object>()'})`;
        }
        if (JAVA_WS_CACHE_CLASSES.has(e.className)) {
            const cls = e.className === 'ArrayCache' ? 'ArrayCache' : `ArrayCache.${e.className}`;
            if (e.args.length === 0) return `new ${cls}()`;
            return `new ${cls}(${coerceExpr(ctx, e.args[0], 'int', printStmtList)})`;
        }
        if (e.className === 'Precise') {
            const args = e.args.map((a) => printExpr(ctx, a, printStmtList));
            return `new Precise(${args.join(', ')})`;
        }
        const restImp = ctx.mod.metadata.restExchangeImports?.find((r) => r.localName === e.className);
        if (restImp) {
            const args = e.args.map((a) => printExpr(ctx, a, printStmtList));
            return `new io.github.ccxt.exchanges.${capitalizeJava(restImp.exchangeId)}(${args.join(', ')})`;
        }
        if (ctx.mod.metadata.referencedErrors.includes(e.className) && e.args.length >= 1) {
            const msgArg = e.args[0];
            const msgStr = printExpr(ctx, msgArg, printStmtList);
            const msgType = exprJavaType(ctx, msgArg);
            let firstArg: string;
            if (msgType === 'String' || msgType === 'null') {
                firstArg = msgStr;
            } else {
                const ref = ensureRepeatable(ctx, msgArg, msgType, msgStr, '_em');
                firstArg = `((${ref}) == null ? null : String.valueOf(${ref}))`;
            }
            const restArgs = e.args.slice(1).map((a) => printExpr(ctx, a, printStmtList));
            return `new ${e.className}(${[firstArg, ...restArgs].join(', ')})`;
        }
        const args = e.args.map((a) => printExpr(ctx, a, printStmtList));
        return `new ${e.className}(${args.join(', ')})`;
    }
    case 'awaitExpr': {
        if (e.expr.kind === 'methodCall' && e.expr.receiver.kind === 'thisRef' && (e.expr.method === 'watch' || e.expr.method === 'watchMultiple')) {
            const raw = printMethodCall(ctx, e.expr, printStmtList, javaTypeOf(e.type));
            return `(${raw}).join()`;
        }
        const inner = printExpr(ctx, e.expr, printStmtList);
        const innerT = exprJavaType(ctx, e.expr);
        if (innerT.startsWith('CompletableFuture<')) {
            return `(${inner}).join()`;
        }
        if (innerT === 'io.github.ccxt.ws.Future') {
            return `(${inner}).getFuture().join()`;
        }
        ctx.addImport('java.util.concurrent.CompletableFuture');
        const ref = ensureRepeatable(ctx, e.expr, innerT, inner, '_aw');
        return `((${ref}) instanceof io.github.ccxt.ws.Future ? ((io.github.ccxt.ws.Future) (${ref})).getFuture().join() : ((CompletableFuture<?>) (${ref})).join())`;
    }
    case 'ternary': {
        const cond = printCondition(ctx, e.cond, printStmtList);
        ctx.enterConditional();
        let thenS = printExpr(ctx, e.thenExpr, printStmtList);
        let elseS = printExpr(ctx, e.elseExpr, printStmtList);
        ctx.exitConditional();
        const lt = exprJavaType(ctx, e.thenExpr);
        const rt = exprJavaType(ctx, e.elseExpr);
        // Avoid Java ternary auto-unboxing NPE when one arm is a boxed Long/Double/Boolean and the other is primitive.
        if (lt === 'Long' && (rt === 'long' || rt === 'int')) {
            elseS = `Long.valueOf(${elseS})`;
        } else if (rt === 'Long' && (lt === 'long' || lt === 'int')) {
            thenS = `Long.valueOf(${thenS})`;
        } else if (lt === 'Double' && isPrimitiveNumericJavaType(rt)) {
            elseS = `Double.valueOf(${elseS})`;
        } else if (rt === 'Double' && isPrimitiveNumericJavaType(lt)) {
            thenS = `Double.valueOf(${thenS})`;
        } else if (lt === 'Long' && rt === 'double') {
            elseS = `Double.valueOf(${elseS})`;
        } else if (rt === 'Long' && lt === 'double') {
            thenS = `Double.valueOf(${thenS})`;
        } else if (lt === 'Boolean' && rt === 'boolean') {
            elseS = `Boolean.valueOf(${elseS})`;
        } else if (rt === 'Boolean' && lt === 'boolean') {
            thenS = `Boolean.valueOf(${thenS})`;
        }
        return `((${cond}) ? (${thenS}) : (${elseS}))`;
    }
    case 'cast': {
        return coerceExpr(ctx, e.expr, javaTypeOf(e.targetType), printStmtList);
    }
    case 'paren':
        return `(${printExpr(ctx, e.expr, printStmtList)})`;
    case 'lambda': {
        const ps = e.params.map((p) => javaIdent(p.name)).join(', ');
        const paramsHead = e.params.length === 1 ? ps : `(${ps})`;
        if (Array.isArray(e.body)) {
            const outer = ctx.inLambda;
            ctx.inLambda = true;
            const bodyLines = printStmtList?.(e.body, 2).join('\n') ?? '';
            ctx.inLambda = outer;
            return `${paramsHead} -> {\n${bodyLines}\n}`;
        }
        ctx.enterConditional();
        const bodyExpr = printExpr(ctx, e.body, printStmtList);
        ctx.exitConditional();
        return `${paramsHead} -> ${bodyExpr}`;
    }
    default:
        return assertNever(e, 'printExpr');
    }
}

function printStrSlice(
    ctx: JavaPrintContext,
    target: IRExpr,
    startExpr: IRExpr,
    endExpr: IRExpr | undefined,
    printStmtList?: PrintStmtListFn,
): string {
    const tStr = coerceExpr(ctx, target, 'String', printStmtList);
    const t = ensureRepeatable(ctx, target, 'String', tStr, '_s');
    const startC = extractConstInt(startExpr);
    const endC = endExpr ? extractConstInt(endExpr) : null;
    if (startC !== null && (endExpr === undefined || endC !== null)) {
        const fromExpr = startC === 0
            ? '0'
            : startC > 0
                ? `Math.min(${startC}, (${t}).length())`
                : `Math.max((${t}).length() - ${-startC}, 0)`;
        if (endExpr === undefined) {
            if (startC === 0) return t;
            return `((${t}) == null ? null : (${t}).substring(${fromExpr}))`;
        }
        const eVal = endC!;
        const toExpr = eVal === 0
            ? '0'
            : eVal > 0
                ? `Math.min(${eVal}, (${t}).length())`
                : `Math.max((${t}).length() - ${-eVal}, 0)`;
        const ordered = startC === 0 || (startC >= 0 && eVal >= 0 && startC <= eVal) || (startC < 0 && eVal < 0 && startC <= eVal);
        const clampedFrom = ordered ? fromExpr : `Math.min(${fromExpr}, ${toExpr})`;
        return `((${t}) == null ? null : (${t}).substring(${clampedFrom}, ${toExpr}))`;
    }
    const startS = coerceExpr(ctx, startExpr, 'int', printStmtList);
    const endS = endExpr ? coerceExpr(ctx, endExpr, 'int', printStmtList) : undefined;
    if (!ctx.inConditionalExpr) {
        const outVar = ctx.freshTemp('_sl');
        const lenVar = ctx.freshTemp('_len');
        const sVar = ctx.freshTemp('_st');
        const fromVar = ctx.freshTemp('_fr');
        const toVar = ctx.freshTemp('_to');
        ctx.emitPrelude(`String ${outVar} = null;`);
        ctx.emitPrelude(`if ((${t}) != null) {`);
        ctx.emitPrelude(`    int ${lenVar} = (${t}).length();`);
        ctx.emitPrelude(`    int ${sVar} = ${startS};`);
        ctx.emitPrelude(`    int ${fromVar} = ${sVar} < 0 ? Math.max(${lenVar} + ${sVar}, 0) : Math.min(${sVar}, ${lenVar});`);
        if (endS !== undefined) {
            const eVar = ctx.freshTemp('_en');
            ctx.emitPrelude(`    int ${eVar} = ${endS};`);
            ctx.emitPrelude(`    int ${toVar} = ${eVar} < 0 ? Math.max(${lenVar} + ${eVar}, 0) : Math.min(${eVar}, ${lenVar});`);
        } else {
            ctx.emitPrelude(`    int ${toVar} = ${lenVar};`);
        }
        ctx.emitPrelude(`    ${outVar} = ${fromVar} >= ${toVar} ? "" : (${t}).substring(${fromVar}, ${toVar});`);
        ctx.emitPrelude('}');
        return outVar;
    }
    const fromExpr = `((${startS}) < 0 ? Math.max((${t}).length() + (${startS}), 0) : Math.min((${startS}), (${t}).length()))`;
    if (endS === undefined) {
        return `((${t}) == null ? null : (${t}).substring(${fromExpr}))`;
    }
    const toExpr = `((${endS}) < 0 ? Math.max((${t}).length() + (${endS}), 0) : Math.min((${endS}), (${t}).length()))`;
    return `((${t}) == null ? null : (${t}).substring(Math.min(${fromExpr}, ${toExpr}), ${toExpr}))`;
}

function printArrSlice(
    ctx: JavaPrintContext,
    target: IRExpr,
    startExpr: IRExpr,
    endExpr: IRExpr | undefined,
    printStmtList?: PrintStmtListFn,
): string {
    ctx.addImport('java.util.ArrayList');
    ctx.addImport('java.util.List');
    const tRaw = printExpr(ctx, target, printStmtList);
    const tt = exprJavaType(ctx, target);
    const listTyped = tt.startsWith('List<') ? tRaw : `(List<?>) (${tRaw})`;
    const t = ensureRepeatable(ctx, target, tt.startsWith('List<') ? tt : 'List<?>', listTyped, '_al');
    const startC = extractConstInt(startExpr);
    const endC = endExpr ? extractConstInt(endExpr) : null;
    if (startC !== null && (endExpr === undefined || endC !== null)) {
        const fromExpr = startC === 0
            ? '0'
            : startC > 0
                ? `Math.min(${startC}, (${t}).size())`
                : `Math.max((${t}).size() - ${-startC}, 0)`;
        const toExpr = endExpr === undefined
            ? `(${t}).size()`
            : endC! === 0
                ? '0'
                : endC! > 0
                    ? `Math.min(${endC!}, (${t}).size())`
                    : `Math.max((${t}).size() - ${-endC!}, 0)`;
        const ordered = startC === 0 || endExpr === undefined || (startC >= 0 && endC! >= 0 && startC <= endC!) || (startC < 0 && endC! < 0 && startC <= endC!);
        const clampedFrom = ordered ? fromExpr : `Math.min(${fromExpr}, ${toExpr})`;
        return `((${t}) == null ? new ArrayList<Object>() : new ArrayList<Object>((${t}).subList(${clampedFrom}, ${toExpr})))`;
    }
    const startS = coerceExpr(ctx, startExpr, 'int', printStmtList);
    const endS = endExpr ? coerceExpr(ctx, endExpr, 'int', printStmtList) : undefined;
    if (!ctx.inConditionalExpr) {
        const outVar = ctx.freshTemp('_sl');
        const lenVar = ctx.freshTemp('_len');
        const sVar = ctx.freshTemp('_st');
        const fromVar = ctx.freshTemp('_fr');
        const toVar = ctx.freshTemp('_to');
        ctx.emitPrelude(`List<Object> ${outVar} = new ArrayList<Object>();`);
        ctx.emitPrelude(`if ((${t}) != null) {`);
        ctx.emitPrelude(`    int ${lenVar} = (${t}).size();`);
        ctx.emitPrelude(`    int ${sVar} = ${startS};`);
        ctx.emitPrelude(`    int ${fromVar} = ${sVar} < 0 ? Math.max(${lenVar} + ${sVar}, 0) : Math.min(${sVar}, ${lenVar});`);
        if (endS !== undefined) {
            const eVar = ctx.freshTemp('_en');
            ctx.emitPrelude(`    int ${eVar} = ${endS};`);
            ctx.emitPrelude(`    int ${toVar} = ${eVar} < 0 ? Math.max(${lenVar} + ${eVar}, 0) : Math.min(${eVar}, ${lenVar});`);
        } else {
            ctx.emitPrelude(`    int ${toVar} = ${lenVar};`);
        }
        ctx.emitPrelude(`    if (${fromVar} < ${toVar}) { ${outVar}.addAll((${t}).subList(${fromVar}, ${toVar})); }`);
        ctx.emitPrelude('}');
        return outVar;
    }
    const fromExpr = `((${startS}) < 0 ? Math.max((${t}).size() + (${startS}), 0) : Math.min((${startS}), (${t}).size()))`;
    const toExpr = endS === undefined
        ? `(${t}).size()`
        : `((${endS}) < 0 ? Math.max((${t}).size() + (${endS}), 0) : Math.min((${endS}), (${t}).size()))`;
    return `((${t}) == null ? new ArrayList<Object>() : new ArrayList<Object>((${t}).subList(Math.min(${fromExpr}, ${toExpr}), ${toExpr})))`;
}

function printStrPad(
    ctx: JavaPrintContext,
    side: 'start' | 'end',
    target: IRExpr,
    lengthExpr: IRExpr,
    padExpr: IRExpr,
    printStmtList?: PrintStmtListFn,
): string {
    const tStr = coerceExpr(ctx, target, 'String', printStmtList);
    const t = ensureRepeatable(ctx, target, 'String', tStr, '_s');
    const lenStr = coerceExpr(ctx, lengthExpr, 'int', printStmtList);
    const len = ensureRepeatable(ctx, lengthExpr, 'int', lenStr, '_pl');
    if (padExpr.kind === 'strLit' && padExpr.value.length === 1) {
        const padLit = escapeJavaString(padExpr.value);
        const padded = side === 'start'
            ? `${padLit}.repeat(${len} - (${t}).length()) + (${t})`
            : `(${t}) + ${padLit}.repeat(${len} - (${t}).length())`;
        return `((${t}) == null ? null : ((${t}).length() >= ${len} ? (${t}) : ${padded}))`;
    }
    const padStr = coerceExpr(ctx, padExpr, 'String', printStmtList);
    const pad = ensureRepeatable(ctx, padExpr, 'String', padStr, '_pc');
    if (!ctx.inConditionalExpr) {
        const outVar = ctx.freshTemp('_pad');
        const sbVar = ctx.freshTemp('_sb');
        const needVar = ctx.freshTemp('_need');
        ctx.emitPrelude(`String ${outVar} = ${t};`);
        ctx.emitPrelude(`if ((${outVar}) != null && (${outVar}).length() < ${len} && (${pad}) != null && !(${pad}).isEmpty()) {`);
        ctx.emitPrelude(`    int ${needVar} = ${len} - (${outVar}).length();`);
        ctx.emitPrelude(`    StringBuilder ${sbVar} = new StringBuilder(${len});`);
        if (side === 'start') {
            ctx.emitPrelude(`    while (${sbVar}.length() < ${needVar}) { ${sbVar}.append(${pad}); }`);
            ctx.emitPrelude(`    if (${sbVar}.length() > ${needVar}) { ${sbVar}.setLength(${needVar}); }`);
            ctx.emitPrelude(`    ${sbVar}.append(${outVar});`);
        } else {
            ctx.emitPrelude(`    ${sbVar}.append(${outVar});`);
            ctx.emitPrelude(`    while (${sbVar}.length() < ${len}) { ${sbVar}.append(${pad}); }`);
            ctx.emitPrelude(`    if (${sbVar}.length() > ${len}) { ${sbVar}.setLength(${len}); }`);
        }
        ctx.emitPrelude(`    ${outVar} = ${sbVar}.toString();`);
        ctx.emitPrelude('}');
        return outVar;
    }
    const padded = side === 'start'
        ? `(${pad}).repeat(${len} - (${t}).length()) + (${t})`
        : `(${t}) + (${pad}).repeat(${len} - (${t}).length())`;
    return `((${t}) == null ? null : ((${t}).length() >= ${len} ? (${t}) : ${padded}))`;
}

function printParseToInt(ctx: JavaPrintContext, arg: IRExpr, printStmtList?: PrintStmtListFn): string {
    const div = arg.kind === 'arith' && arg.op === 'div' ? arg : undefined;
    const value = div?.left ?? arg;
    const bounded = value.kind === 'strLen' || value.kind === 'arrLen' || value.kind === 'dictLen'
        || value.kind === 'bytesLen' || exprJavaType(ctx, value) === 'int';
    if (div?.right?.kind === 'intLit' && Number.isSafeInteger(div.right.value) && div.right.value > 0) {
        if (bounded) return `Long.valueOf(${printExpr(ctx, value, printStmtList)} / ${div.right.value}L)`;
        // A full-width Long can round across a quotient boundary when converted to double.
        if (value.kind === 'varRef' && exprJavaType(ctx, value) === 'Long' && ctx.lookupVar(value.name)?.nonNull) {
            return `Long.valueOf((long) (${printExpr(ctx, value)} / ${div.right.value}.0))`;
        }
    }
    const raw = printExpr(ctx, arg, printStmtList);
    if ((!div && bounded) || (arg.kind === 'intLit' && Number.isSafeInteger(arg.value))
        || (arg.kind === 'mathUnary' && exprJavaType(ctx, arg) === 'long')) return `Long.valueOf(${raw})`;
    return `${ctx.thisRefExpr()}.parseToInt(${raw})`;
}

function printNumBinary(
    ctx: JavaPrintContext,
    op: '+' | '-' | '*' | '/' | '%',
    left: IRExpr,
    right: IRExpr,
    resultType: IRType,
    printStmtList?: PrintStmtListFn,
): string {
    const resU = unwrapNullable(resultType);
    const isInt = op !== '/' && (
        resU.kind === 'int'
        || (isIntegralJavaType(exprJavaType(ctx, left)) && isIntegralJavaType(exprJavaType(ctx, right)))
    );
    if (isInt) {
        const l = coerceExpr(ctx, left, 'long', printStmtList);
        const r = coerceExpr(ctx, right, 'long', printStmtList);
        return `(${l} ${op} ${r})`;
    }
    const l = coerceExpr(ctx, left, 'double', printStmtList);
    const r = coerceExpr(ctx, right, 'double', printStmtList);
    return `(${l} ${op} ${r})`;
}

function printArith(
    ctx: JavaPrintContext,
    op: IRArithOp,
    left: IRExpr,
    right: IRExpr | undefined,
    resultType: IRType,
    printStmtList?: PrintStmtListFn,
): string {
    switch (op) {
    case 'sub': return printNumBinary(ctx, '-', left, right!, resultType, printStmtList);
    case 'mul': return printNumBinary(ctx, '*', left, right!, resultType, printStmtList);
    case 'div': return printNumBinary(ctx, '/', left, right!, resultType, printStmtList);
    case 'mod': return printNumBinary(ctx, '%', left, right!, resultType, printStmtList);
    case 'neg': {
        const u = unwrapNullable(resultType);
        if (u.kind === 'int' || isIntegralJavaType(exprJavaType(ctx, left))) return `(-(${coerceExpr(ctx, left, 'long', printStmtList)}))`;
        return `(-(${coerceExpr(ctx, left, 'double', printStmtList)}))`;
    }
    case 'pos': {
        const u = unwrapNullable(resultType);
        if (u.kind === 'int' || isIntegralJavaType(exprJavaType(ctx, left))) return coerceExpr(ctx, left, 'long', printStmtList);
        return coerceExpr(ctx, left, 'double', printStmtList);
    }
    case 'bitAnd': return `(${coerceExpr(ctx, left, 'long', printStmtList)} & ${coerceExpr(ctx, right!, 'long', printStmtList)})`;
    case 'bitOr': return `(${coerceExpr(ctx, left, 'long', printStmtList)} | ${coerceExpr(ctx, right!, 'long', printStmtList)})`;
    case 'bitXor': return `(${coerceExpr(ctx, left, 'long', printStmtList)} ^ ${coerceExpr(ctx, right!, 'long', printStmtList)})`;
    case 'bitNot': return `(~(${coerceExpr(ctx, left, 'long', printStmtList)}))`;
    case 'shl': return `(${coerceExpr(ctx, left, 'long', printStmtList)} << ${coerceExpr(ctx, right!, 'long', printStmtList)})`;
    case 'shr': return `(${coerceExpr(ctx, left, 'long', printStmtList)} >> ${coerceExpr(ctx, right!, 'long', printStmtList)})`;
    case 'ushr': return `(${coerceExpr(ctx, left, 'long', printStmtList)} >>> ${coerceExpr(ctx, right!, 'long', printStmtList)})`;
    case 'pow': return `Math.pow(${coerceExpr(ctx, left, 'double', printStmtList)}, ${coerceExpr(ctx, right!, 'double', printStmtList)})`;
    default: return assertNever(op, 'printArith');
    }
}

function printMathUnary(ctx: JavaPrintContext, op: IRMathUnaryOp, arg: IRExpr, printStmtList?: PrintStmtListFn): string {
    const a = coerceExpr(ctx, arg, 'double', printStmtList);
    switch (op) {
    case 'floor': return `(long) Math.floor(${a})`;
    case 'ceil': return `(long) Math.ceil(${a})`;
    case 'round': return `Math.round(${a})`;
    case 'abs': return `Math.abs(${a})`;
    case 'log': return `Math.log(${a})`;
    case 'sqrt': return `Math.sqrt(${a})`;
    case 'trunc': return `(long) (${a})`;
    default: return assertNever(op, 'printMathUnary');
    }
}

function printMathBinary(ctx: JavaPrintContext, op: IRMathBinaryOp, left: IRExpr, right: IRExpr, printStmtList?: PrintStmtListFn): string {
    if ((op === 'min' || op === 'max') && isIntegralJavaType(exprJavaType(ctx, left)) && isIntegralJavaType(exprJavaType(ctx, right))) {
        const l = coerceExpr(ctx, left, 'long', printStmtList);
        const r = coerceExpr(ctx, right, 'long', printStmtList);
        return op === 'min' ? `Math.min(${l}, ${r})` : `Math.max(${l}, ${r})`;
    }
    const l = coerceExpr(ctx, left, 'double', printStmtList);
    const r = coerceExpr(ctx, right, 'double', printStmtList);
    switch (op) {
    case 'min': return `Math.min(${l}, ${r})`;
    case 'max': return `Math.max(${l}, ${r})`;
    case 'pow': return `Math.pow(${l}, ${r})`;
    default: return assertNever(op, 'printMathBinary');
    }
}

function printTypeCheck(
    ctx: JavaPrintContext,
    check: IRTypeCheckKind,
    target: IRExpr,
    className: string | undefined,
    negated: boolean | undefined,
    printStmtList?: PrintStmtListFn,
): string {
    const t = printExpr(ctx, target, printStmtList);
    const tt = exprJavaType(ctx, target);
    const objT = (tt === 'Object' || tt === 'null') ? `(${t})` : `((Object) (${t}))`;
    let expr: string;
    switch (check) {
    case 'isArray':
        ctx.addImport('java.util.List');
        expr = `(${objT} instanceof List)`;
        break;
    case 'isString':
        expr = `(${objT} instanceof String)`;
        break;
    case 'isNumber':
        expr = `(${objT} instanceof Number)`;
        break;
    case 'isBool':
        expr = `(${objT} instanceof Boolean)`;
        break;
    case 'isDict':
        ctx.addImport('java.util.Map');
        expr = `(${objT} instanceof Map)`;
        break;
    case 'isNull':
        expr = `((${t}) == null)`;
        break;
    case 'instanceOf':
        expr = `(${objT} instanceof ${className ?? 'Object'})`;
        break;
    default:
        return assertNever(check, 'printTypeCheck');
    }
    return negated ? `!${expr}` : expr;
}

export function printTypedEq(
    ctx: JavaPrintContext,
    negated: boolean,
    l: string,
    lt: string,
    leftExpr: IRExpr | undefined,
    r: string,
    rt: string,
    rightExpr: IRExpr | undefined,
): string {
    const eqOp = negated ? '!=' : '==';
    const neg = negated ? '!' : '';
    if (isPrimitiveNumericJavaType(lt) && isPrimitiveNumericJavaType(rt)) {
        return `((${l}) ${eqOp} (${r}))`;
    }
    if (lt === 'boolean' && rt === 'boolean') {
        return `((${l}) ${eqOp} (${r}))`;
    }
    if ((lt === 'Long' && (rt === 'Long' || rt === 'long')) || (rt === 'Long' && lt === 'long')) {
        return `${neg}java.util.Objects.equals(${l}, ${r})`;
    }
    if (lt === 'Long' && rt === 'int') {
        return `${neg}java.util.Objects.equals(${l}, (long) (${r}))`;
    }
    if (lt === 'int' && rt === 'Long') {
        return `${neg}java.util.Objects.equals((long) (${l}), ${r})`;
    }
    if ((lt === 'Integer' && (rt === 'Integer' || rt === 'int')) || (rt === 'Integer' && lt === 'int')) {
        return `${neg}java.util.Objects.equals(${l}, ${r})`;
    }
    if (isNumericJavaType(lt) && isNumericJavaType(rt)) {
        const lv = leftExpr ? ensureRepeatable(ctx, leftExpr, lt, l, '_cl') : l;
        const rv = rightExpr ? ensureRepeatable(ctx, rightExpr, rt, r, '_cr') : r;
        const lIsPrim = isPrimitiveNumericJavaType(lt);
        const rIsPrim = isPrimitiveNumericJavaType(rt);
        const lVal = lIsPrim ? `(double) (${lv})` : `(${lv}).doubleValue()`;
        const rVal = rIsPrim ? `(double) (${rv})` : `(${rv}).doubleValue()`;
        if (!lIsPrim && !rIsPrim) {
            const eq = `((${lv}) == null ? (${rv}) == null : ((${rv}) != null && Double.compare(${lVal}, ${rVal}) == 0))`;
            return negated ? `!${eq}` : eq;
        }
        if (!lIsPrim) {
            const eq = `((${lv}) != null && Double.compare(${lVal}, ${rVal}) == 0)`;
            return negated ? `!${eq}` : eq;
        }
        const eq = `((${rv}) != null && Double.compare(${lVal}, ${rVal}) == 0)`;
        return negated ? `!${eq}` : eq;
    }
    return `${neg}java.util.Objects.equals(${l}, ${r})`;
}

function printCompare(
    ctx: JavaPrintContext,
    op: IRCompareOp,
    left: IRExpr,
    right: IRExpr,
    leftType: IRType,
    rightType: IRType,
    printStmtList?: PrintStmtListFn,
): string {
    if (op === 'eq' || op === 'neq') {
        if (right.kind === 'nullLit') {
            const l = printExpr(ctx, left, printStmtList);
            return op === 'eq' ? `((${l}) == null)` : `((${l}) != null)`;
        }
        if (left.kind === 'nullLit') {
            const r = printExpr(ctx, right, printStmtList);
            return op === 'eq' ? `((${r}) == null)` : `((${r}) != null)`;
        }
        const l = printExpr(ctx, left, printStmtList);
        const r = printExpr(ctx, right, printStmtList);
        const lt = exprJavaType(ctx, left);
        const rt = exprJavaType(ctx, right);
        return printTypedEq(ctx, op === 'neq', l, lt, left, r, rt, right);
    }
    const l = printExpr(ctx, left, printStmtList);
    const r = printExpr(ctx, right, printStmtList);
    const lt = exprJavaType(ctx, left);
    const rt = exprJavaType(ctx, right);
    const javaOp = op === 'lt' ? '<' : op === 'lte' ? '<=' : op === 'gt' ? '>' : '>=';

    if (isPrimitiveNumericJavaType(lt) && isPrimitiveNumericJavaType(rt)) {
        return `((${l}) ${javaOp} (${r}))`;
    }
    if (isIntegralJavaType(lt) && isIntegralJavaType(rt)) {
        const lv = ensureRepeatable(ctx, left, lt, l, '_cl');
        const rv = ensureRepeatable(ctx, right, rt, r, '_cr');
        const checks: string[] = [];
        const lPrim = lt === 'long' || lt === 'int';
        const rPrim = rt === 'long' || rt === 'int';
        if (!lPrim) checks.push(`(${lv}) != null`);
        if (!rPrim) checks.push(`(${rv}) != null`);
        const lVal = lPrim ? `(${lv})` : `(${lv}).longValue()`;
        const rVal = rPrim ? `(${rv})` : `(${rv}).longValue()`;
        checks.push(`(${lVal} ${javaOp} ${rVal})`);
        return `(${checks.join(' && ')})`;
    }
    if (isNumericJavaType(lt) && isNumericJavaType(rt)) {
        const lv = ensureRepeatable(ctx, left, lt, l, '_cl');
        const rv = ensureRepeatable(ctx, right, rt, r, '_cr');
        const checks: string[] = [];
        const lPrim = isPrimitiveNumericJavaType(lt);
        const rPrim = isPrimitiveNumericJavaType(rt);
        if (!lPrim) checks.push(`(${lv}) != null`);
        if (!rPrim) checks.push(`(${rv}) != null`);
        const lVal = lPrim ? `(double) (${lv})` : `(${lv}).doubleValue()`;
        const rVal = rPrim ? `(double) (${rv})` : `(${rv}).doubleValue()`;
        checks.push(`(${lVal} ${javaOp} ${rVal})`);
        return `(${checks.join(' && ')})`;
    }
    if (lt === 'String' && rt === 'String') {
        const lv = ensureRepeatable(ctx, left, 'String', l, '_cl');
        const rv = ensureRepeatable(ctx, right, 'String', r, '_cr');
        return `((${lv}) != null && (${rv}) != null && (${lv}).compareTo(${rv}) ${javaOp} 0)`;
    }
    const lu = unwrapNullable(leftType);
    const ru = unwrapNullable(rightType);
    if (lu.kind === 'string' || ru.kind === 'string') {
        const lv = ensureRepeatable(ctx, left, lt, l, '_cl');
        const rv = ensureRepeatable(ctx, right, rt, r, '_cr');
        const ls = lt === 'String' ? lv : `(String) (${lv})`;
        const rs = rt === 'String' ? rv : `(String) (${rv})`;
        return `((${lv}) != null && (${rv}) != null && (${ls}).compareTo(${rs}) ${javaOp} 0)`;
    }
    const lv = ensureRepeatable(ctx, left, lt, l, '_cl');
    const rv = ensureRepeatable(ctx, right, rt, r, '_cr');
    const lPrim = isPrimitiveNumericJavaType(lt);
    const rPrim = isPrimitiveNumericJavaType(rt);
    const checks: string[] = [];
    if (!lPrim) checks.push(`(${lv}) != null`);
    if (!rPrim) checks.push(`(${rv}) != null`);
    const lVal = lPrim ? `(double) (${lv})` : (isNumericJavaType(lt) ? `(${lv}).doubleValue()` : `((Number) (${lv})).doubleValue()`);
    const rVal = rPrim ? `(double) (${rv})` : (isNumericJavaType(rt) ? `(${rv}).doubleValue()` : `((Number) (${rv})).doubleValue()`);
    checks.push(`(${lVal} ${javaOp} ${rVal})`);
    return `(${checks.join(' && ')})`;
}

export function printSpawnCall(
    ctx: JavaPrintContext,
    e: Extract<IRExpr, { kind: 'methodCall' }>,
    asStmt: boolean,
    printStmtList?: PrintStmtListFn,
): string {
    const self = ctx.thisRefExpr();
    const isDelay = e.method === 'delay';
    const cbIdx = isDelay ? 1 : 0;
    const cbExpr = e.args[cbIdx];
    const cbName = (cbExpr && cbExpr.kind === 'propGet' && cbExpr.target.kind === 'thisRef') ? cbExpr.prop : undefined;
    const passed = e.args.slice(cbIdx + 1);
    let boundArgs: string[];
    if (cbName) {
        const own = ctx.ownMethods.get(cbName);
        if (own) {
            boundArgs = [];
            for (let i = 0; i < own.paramTypes.length; i++) {
                if (i < passed.length) {
                    boundArgs.push(coerceExpr(ctx, passed[i], own.paramTypes[i], printStmtList));
                } else {
                    const def = own.paramDefaults[i];
                    boundArgs.push(def ? coerceExpr(ctx, def, own.paramTypes[i], printStmtList) : 'null');
                }
            }
        } else if (cbName === 'loadOrderBook') {
            const pts = ['Client', 'Object', 'String', 'Object', 'Object'];
            boundArgs = [];
            for (let i = 0; i < pts.length; i++) {
                boundArgs.push(i < passed.length ? coerceExpr(ctx, passed[i], pts[i], printStmtList) : 'null');
            }
            if (!isDelay && asStmt) {
                return `${self}.spawnOrderBook(${boundArgs.join(', ')})`;
            }
        } else {
            boundArgs = passed.map((a) => printExpr(ctx, a, printStmtList));
        }
        const ref = `${self}::${cbName}`;
        if (isDelay) {
            const ms = printExpr(ctx, e.args[0], printStmtList);
            return `${self}.scheduleCallback(${[ms, ref, ...boundArgs].join(', ')})`;
        }
        const callName = asStmt ? 'spawn' : 'spawnWithResult';
        return `${self}.${callName}(${[ref, ...boundArgs].join(', ')})`;
    }
    const allArgs = e.args.map((a) => printExpr(ctx, a, printStmtList));
    return `${self}.${isDelay ? 'scheduleCallback' : (asStmt ? 'spawn' : 'spawnWithResult')}(${allArgs.join(', ')})`;
}

export function printWatchJoin(ctx: JavaPrintContext, call: Extract<IRExpr, { kind: 'methodCall' }>, type: string, printStmtList?: PrintStmtListFn): string {
    ctx.registerTypeImports(type);
    return `(${printMethodCall(ctx, call, printStmtList, type)}).join()`;
}

function printMethodCall(
    ctx: JavaPrintContext,
    e: Extract<IRExpr, { kind: 'methodCall' }>,
    printStmtList?: PrintStmtListFn,
    watchTypeArg?: string,
): string {
    // Special WS / BaseExchange method translations
    if (e.receiver.kind === 'thisRef') {
        const self = ctx.thisRefExpr();
        // this.delay(ms, this.cb, ...args) -> this.scheduleCallback(ms, this::cb, ...args)
        if (e.method === 'delay' && e.args.length >= 2 && e.args[1].kind === 'propGet' && e.args[1].target.kind === 'thisRef') {
            return printSpawnCall(ctx, e, true, printStmtList);
        }
        // this.spawn(this.cb, ...args) in expression position -> this.spawnWithResult(this::cb, ...args)
        if (e.method === 'spawn' && e.args.length >= 1 && e.args[0].kind === 'propGet' && e.args[0].target.kind === 'thisRef') {
            return printSpawnCall(ctx, e, false, printStmtList);
        }
        // this.fetchPaginatedCallDynamic('method', symbol, since, limit, params, maxEntries, removeRepeated)
        if (e.method === 'fetchPaginatedCallDynamic' && e.args.length >= 1 && e.args[0].kind === 'strLit') {
            const methodName = e.args[0].value;
            if (!e.args[4]) ctx.addImport('java.util.HashMap');
            const mapped: string[] = [
                escapeJavaString(methodName),
                `${self}::${methodName}`,
                e.args[1] ? coerceExpr(ctx, e.args[1], 'String', printStmtList) : 'null',
                e.args[2] ? coerceExpr(ctx, e.args[2], 'Long', printStmtList) : 'null',
                e.args[3] ? coerceExpr(ctx, e.args[3], 'Long', printStmtList) : 'null',
                e.args[4] ? coerceExpr(ctx, e.args[4], 'Map<String, Object>', printStmtList) : 'new HashMap<String, Object>()',
                e.args[5] ? coerceExpr(ctx, e.args[5], 'Long', printStmtList) : 'null',
                e.args[6] ? coerceExpr(ctx, e.args[6], 'Boolean', printStmtList) : 'true',
            ];
            return `${self}.fetchPaginatedCallDynamic(${mapped.join(', ')})`;
        }
        // this.fetchPaginatedCallIncremental('method', symbol, since, limit, params, pageKey, maxEntries)
        if (e.method === 'fetchPaginatedCallIncremental' && e.args.length >= 1 && e.args[0].kind === 'strLit') {
            const methodName = e.args[0].value;
            if (!e.args[4]) ctx.addImport('java.util.HashMap');
            const mapped: string[] = [
                escapeJavaString(methodName),
                `${self}::${methodName}`,
                e.args[1] ? coerceExpr(ctx, e.args[1], 'String', printStmtList) : 'null',
                e.args[2] ? coerceExpr(ctx, e.args[2], 'Long', printStmtList) : 'null',
                e.args[3] ? coerceExpr(ctx, e.args[3], 'Long', printStmtList) : 'null',
                e.args[4] ? coerceExpr(ctx, e.args[4], 'Map<String, Object>', printStmtList) : 'new HashMap<String, Object>()',
                e.args[5] ? coerceExpr(ctx, e.args[5], 'String', printStmtList) : '"page"',
                e.args[6] ? coerceExpr(ctx, e.args[6], 'Long', printStmtList) : 'null',
            ];
            return `${self}.fetchPaginatedCallIncremental(${mapped.join(', ')})`;
        }
        // this.fetchPaginatedCallDeterministic('method', symbol, since, limit, timeframe, params, maxEntries)
        if (e.method === 'fetchPaginatedCallDeterministic' && e.args.length >= 1 && e.args[0].kind === 'strLit') {
            const methodName = e.args[0].value;
            const targetSpec = ctx.ownMethods.get(methodName);
            const takesTimeframe = targetSpec
                ? targetSpec.paramNames[1] === 'timeframe'
                : (/OHLCV$/.test(methodName) || methodName === 'fetchOpenInterestHistory');
            const ref = `${self}::${methodName}`;
            if (!e.args[5]) ctx.addImport('java.util.HashMap');
            const mapped: string[] = [
                escapeJavaString(methodName),
                takesTimeframe ? 'null' : ref,
                takesTimeframe ? ref : 'null',
                e.args[1] ? coerceExpr(ctx, e.args[1], 'String', printStmtList) : 'null',
                e.args[2] ? coerceExpr(ctx, e.args[2], 'Long', printStmtList) : 'null',
                e.args[3] ? coerceExpr(ctx, e.args[3], 'Long', printStmtList) : 'null',
                e.args[4] ? coerceExpr(ctx, e.args[4], 'String', printStmtList) : '"1m"',
                e.args[5] ? coerceExpr(ctx, e.args[5], 'Map<String, Object>', printStmtList) : 'new HashMap<String, Object>()',
                e.args[6] ? coerceExpr(ctx, e.args[6], 'Long', printStmtList) : 'null',
            ];
            return `${self}.fetchPaginatedCallDeterministic(${mapped.join(', ')})`;
        }
        // this.fetchPaginatedCallCursor('method', symbol, since, limit, params, cursorReceived, cursorSent, cursorIncrement, maxEntries)
        if (e.method === 'fetchPaginatedCallCursor' && e.args.length >= 1 && e.args[0].kind === 'strLit') {
            const methodName = e.args[0].value;
            const targetSpec = ctx.ownMethods.get(methodName);
            const slot = (methodName === 'getLeverageTiersPaginated' || methodName === 'fetchPositions') ? 2 : (methodName === 'fetchOpenInterestHistory' ? 1 : 0);
            const expectedArity = [4, 5, 2][slot];
            const fits = methodName !== 'fetchAccounts'
                && targetSpec !== undefined
                && targetSpec.paramNames.length === expectedArity
                && (slot !== 1 || targetSpec.paramNames[1] === 'timeframe');
            const ref = `${self}::${methodName}`;
            const ep0 = (fits && slot === 0) ? ref : 'null';
            const ep1 = (fits && slot === 1) ? ref : 'null';
            const ep2 = (fits && slot === 2) ? ref : 'null';
            let witness = '';
            if (fits && (!e.args[1] || e.args[1].kind === 'nullLit')) {
                const p0Type = targetSpec?.paramTypes[0];
                if (p0Type === 'List<String>') {
                    ctx.addImport('java.util.List');
                    witness = '<List<String>>';
                } else {
                    witness = '<String>';
                }
            }
            if (!e.args[4]) ctx.addImport('java.util.HashMap');
            const mapped: string[] = [
                escapeJavaString(methodName),
                ep0,
                ep1,
                ep2,
                e.args[1] ? printExpr(ctx, e.args[1], printStmtList) : 'null',
                e.args[2] ? coerceExpr(ctx, e.args[2], 'Long', printStmtList) : 'null',
                e.args[3] ? coerceExpr(ctx, e.args[3], 'Long', printStmtList) : 'null',
                e.args[4] ? coerceExpr(ctx, e.args[4], 'Map<String, Object>', printStmtList) : 'new HashMap<String, Object>()',
                e.args[5] ? coerceExpr(ctx, e.args[5], 'String', printStmtList) : 'null',
                e.args[6] ? coerceExpr(ctx, e.args[6], 'String', printStmtList) : 'null',
                e.args[7] ? coerceExpr(ctx, e.args[7], 'Long', printStmtList) : 'null',
                e.args[8] ? coerceExpr(ctx, e.args[8], 'Long', printStmtList) : 'null',
            ];
            return `${self}.${witness}fetchPaginatedCallCursor(${mapped.join(', ')})`;
        }
        // this.fetchWebEndpoint('method', 'endpointMethod', returnAsJson, startRegex, endRegex)
        if (e.method === 'fetchWebEndpoint' && e.args.length >= 2 && e.args[1].kind === 'strLit') {
            const endpointName = e.args[1].value;
            const mapped: string[] = [
                printExpr(ctx, e.args[0], printStmtList),
                `${self}::${endpointName}`,
                e.args[2] ? printExpr(ctx, e.args[2], printStmtList) : 'false',
                e.args[3] ? coerceExpr(ctx, e.args[3], 'String', printStmtList) : 'null',
                e.args[4] ? coerceExpr(ctx, e.args[4], 'String', printStmtList) : 'null',
            ];
            return `${self}.fetchWebEndpoint(${mapped.join(', ')})`;
        }
        // this.watch / this.watchMultiple with optional explicit type witness
        if (e.method === 'watch' || e.method === 'watchMultiple') {
            const pad = BASE_CALL_PADS[e.method];
            const args = buildPaddedArgs(ctx, e.method, e.args, pad, printStmtList);
            const witness = watchTypeArg && watchTypeArg !== 'void' ? `<${watchTypeArg}>` : '<Object>';
            return `${self}.${witness}${e.method}(${args.join(', ')})`;
        }
        if (e.method === 'sum' && sumType(ctx, e.args) === 'Long' && !ctx.ownMethods.has(e.method)) {
            const [a, b] = e.args;
            const left = coerceExpr(ctx, a, 'Long', printStmtList);
            const right = exprJavaType(ctx, b) === 'int' ? printExpr(ctx, b, printStmtList) : coerceExpr(ctx, b, 'Long', printStmtList);
            return `${self}.sum(${left}, ${right})`;
        }
        // Keyed readers accept heterogeneous JSON. TS dictionary assertions must not cast their receiver.
        if (SAFE_READER.test(e.method) && e.args[0]?.kind === 'cast' && javaTypeOf(e.args[0].targetType) === 'Map<String, Object>') {
            e = { ...e, args: [e.args[0].expr, ...e.args.slice(1)] };
        }
        // Java keeps the currencies being loaded in loadState, not in options.
        if (e.method === 'safeDict' && e.args[0]?.kind === 'propGet' && e.args[0].target.kind === 'thisRef'
            && e.args[0].prop === 'options' && e.args[1]?.kind === 'strLit' && e.args[1].value === 'cachedCurrencies') {
            if (e.args.length === 2) return `${self}.cachedCurrenciesForLoad()`;
            if (e.args.length === 3 && e.args[2].kind === 'dictLit' && !e.args[2].entries.length) return `${self}.cachedCurrenciesForLoadOrEmpty()`;
        }
        // this.safeDict/safeDict2/safeList/safeList2: avoid casting non-Map/non-List fallback arg before the call
        if (e.method === 'safeDict' || e.method === 'safeDict2' || e.method === 'safeList' || e.method === 'safeList2') {
            const isDict = e.method === 'safeDict' || e.method === 'safeDict2';
            const defIdx = (e.method === 'safeDict' || e.method === 'safeList') ? 2 : 3;
            const outArgs: string[] = [];
            for (let i = 0; i < defIdx; i++) {
                outArgs.push(i < e.args.length ? printExpr(ctx, e.args[i], printStmtList) : 'null');
            }
            if (e.args.length <= defIdx || e.args[defIdx].kind === 'nullLit') {
                // The container overload is more specific than the Object fallback.
                outArgs.push('null');
            } else if (!isDict && e.args[defIdx].kind === 'arrayLit') {
                outArgs.push(coerceExpr(ctx, e.args[defIdx], 'List<Object>', printStmtList));
            } else {
                outArgs.push(printExpr(ctx, e.args[defIdx], printStmtList));
            }
            return `${self}.${e.method}(${outArgs.join(', ')})`;
        }
        // this.safeTimestampN(obj, keys, ...defaultValue) takes List<Object> for keys (varargs defaultValue)
        if (e.method === 'safeTimestampN' && e.args.length >= 2) {
            const mapped: string[] = [
                printExpr(ctx, e.args[0], printStmtList),
                coerceExpr(ctx, e.args[1], 'List<Object>', printStmtList),
                ...e.args.slice(2).map((a) => printExpr(ctx, a, printStmtList)),
            ];
            return `${self}.safeTimestampN(${mapped.join(', ')})`;
        }
        const coerceIdArg0 = (e.method === 'safeMarket' || e.method === 'safeCurrency' || e.method === 'safeCurrencyCode')
            && e.args.length > 0 && exprJavaType(ctx, e.args[0]) === 'Object';
        // Own class method call: pad trailing defaults and coerce arguments to declared param types
        const own = ctx.ownMethods.get(e.method);
        if (own) {
            const args: string[] = [];
            for (let i = 0; i < own.paramTypes.length; i++) {
                if (i === 0 && coerceIdArg0 && own.paramTypes[i] === 'String') {
                    args.push(`java.util.Objects.toString(${printExpr(ctx, e.args[i], printStmtList)}, null)`);
                } else {
                    const arg = e.args[i] ?? own.paramDefaults[i];
                    args.push(coerceArgument(ctx, e.method, own.paramTypes.length, i, arg, own.paramTypes[i], printStmtList));
                }
            }
            return `${self}.${e.method}(${args.join(', ')})`;
        }
        // Known BaseExchange fixed-arity method call
        const pad = BASE_CALL_PADS[e.method];
        if (pad) {
            const args = buildPaddedArgs(ctx, e.method, e.args, pad, printStmtList, coerceIdArg0);
            return `${self}.${e.method}(${args.join(', ')})`;
        }
        // Inherited REST exchange superclass method (e.g. pro calling REST helper like customParseBidAsk)
        if (e.calleeSig && e.calleeSig.declaringClass
            && !isJavaBaseClass(e.calleeSig.declaringClass)
            && !e.calleeSig.params.some((p) => p.isRest)) {
            const args: string[] = [];
            for (let i = 0; i < e.calleeSig.params.length; i++) {
                const p = e.calleeSig.params[i];
                let pt = javaTypeOf(p.type, p.rawTypeName);
                if (!e.calleeSig.isAsync && pt === 'Double') pt = 'Object';
                if (pt === 'void') pt = 'Object';
                args.push(coerceArgument(ctx, e.method, e.calleeSig.params.length, i, e.args[i], pt, printStmtList));
            }
            return `${self}.${e.method}(${args.join(', ')})`;
        }
        if (e.method === 'parseToInt' && e.args.length === 1) return printParseToInt(ctx, e.args[0], printStmtList);
        // Implicit API or other BaseExchange method (e.g. safeString, hmac, hash, extend, etc.)
        const args = e.args.map((a) => printExpr(ctx, a, printStmtList));
        return `${self}.${e.method}(${args.join(', ')})`;
    }

    // Non-this receiver calls (ArrayCache, WsOrderBook, OrderBookSide, Client, Precise)
    const recv = printExpr(ctx, e.receiver, printStmtList);
    const recvType = exprJavaType(ctx, e.receiver);
    if (e.method === 'getLimit') {
        const sym = e.args[0] ? printExpr(ctx, e.args[0], printStmtList) : 'null';
        const lim = e.args[1] ? printExpr(ctx, e.args[1], printStmtList) : 'null';
        return `io.github.ccxt.ws.ArrayCache.getLimitOf(${recv}, ${sym}, ${lim})`;
    }
    if (e.method === 'append') {
        const item = e.args[0] ? printExpr(ctx, e.args[0], printStmtList) : 'null';
        if (recvType.includes('ArrayCache')) {
            return `(${recv}).append(${item})`;
        }
        return `((io.github.ccxt.ws.ArrayCache) (${recv})).append(${item})`;
    }
    if (e.method === 'limit' && e.args.length === 0) {
        if (recvType === 'io.github.ccxt.ws.WsOrderBook') return `(${recv}).limit()`;
        return `((io.github.ccxt.ws.WsOrderBook) (${recv})).limit()`;
    }
    if (e.method === 'reset') {
        const arg = e.args[0] ? printExpr(ctx, e.args[0], printStmtList) : 'null';
        if (recvType === 'Client' || recvType === 'io.github.ccxt.ws.WsOrderBook' || recvType.startsWith('io.github.ccxt.ws.WsOrderBook.')) {
            return `(${recv}).reset(${arg})`;
        }
        return `((io.github.ccxt.ws.WsOrderBook) (${recv})).reset(${arg})`;
    }
    if (e.method === 'store' || e.method === 'storeArray') {
        const args = e.args.map((a) => printExpr(ctx, a, printStmtList));
        if (recvType === 'io.github.ccxt.ws.OrderBookSide') return `(${recv}).${e.method}(${args.join(', ')})`;
        return `((io.github.ccxt.ws.OrderBookSide) (${recv})).${e.method}(${args.join(', ')})`;
    }
    if (recvType === 'Client' && (e.method === 'future' || e.method === 'reusableFuture') && e.args.length >= 1) {
        return `(${recv}).${e.method}(${coerceExpr(ctx, e.args[0], 'String', printStmtList)})`;
    }
    if ((e.method === 'resolve' || e.method === 'reject') && recvType !== 'Client') {
        const args = e.args.map((a) => printExpr(ctx, a, printStmtList));
        if (recvType === 'io.github.ccxt.ws.Future') return `(${recv}).${e.method}(${args.join(', ')})`;
        return `((io.github.ccxt.ws.Future) (${recv})).${e.method}(${args.join(', ')})`;
    }
    const args = e.args.map((a) => printExpr(ctx, a, printStmtList));
    return `(${recv}).${e.method}(${args.join(', ')})`;
}

function buildPaddedArgs(
    ctx: JavaPrintContext,
    method: string,
    args: IRExpr[],
    pad: { arity: number; defaults: Record<number, string>; paramTypes?: Record<number, string> },
    printStmtList?: PrintStmtListFn,
    idArg0ToString = false,
): string[] {
    const count = Math.max(args.length, pad.arity);
    const out: string[] = [];
    for (let i = 0; i < count; i++) {
        if (i < args.length) {
            const pt = pad.paramTypes?.[i];
            if (i === 0 && idArg0ToString && pt === 'String') {
                out.push(`java.util.Objects.toString(${printExpr(ctx, args[i], printStmtList)}, null)`);
            } else {
                out.push(coerceArgument(ctx, method, count, i, args[i], pt ?? 'Object', printStmtList));
            }
        } else {
            const def = pad.defaults[i] ?? 'null';
            if (def.includes('HashMap')) ctx.addImport('java.util.HashMap');
            if (def.includes('ArrayList')) ctx.addImport('java.util.ArrayList');
            if (def.includes('Arrays.')) ctx.addImport('java.util.Arrays');
            if (def.includes('Map<')) ctx.addImport('java.util.Map');
            if (def.includes('List<')) ctx.addImport('java.util.List');
            out.push(def);
        }
    }
    return out;
}
