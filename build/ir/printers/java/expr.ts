// Pure exhaustive-switch Java expression printer for the Typed IR.
// Uses assertNever on every closed union in build/ir/types.ts.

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
import {
    BASE_CALL_PADS,
    BASE_FIELD_TYPES,
    BASE_METHOD_RETURNS,
    JAVA_CRYPTO_ALGOS,
    JAVA_WS_CACHE_CLASSES,
    escapeJavaString,
    javaIdent,
    javaTypeOf,
} from './types.js';

export type PrintStmtListFn = (stmts: IRStmt[], level: number) => string[];

const MAP_SUBTYPE_CLASSES = new Set([
    'Map<String, Object>',
    'Order',
    'Trade',
    'Ticker',
    'Balances',
    'MarketInterface',
    'OrderBook',
    'io.github.ccxt.types.CurrencyInterface',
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

function isStringArrayLit(ctx: JavaPrintContext, e: Extract<IRExpr, { kind: 'arrayLit' }>): boolean {
    if (e.elements.some((el) => el.spread)) return false;
    const elem = e.type.kind === 'array' ? unwrapNullable(e.type.elem) : null;
    if (!elem || elem.kind !== 'string') return false;
    return e.elements.every((el) => {
        const et = exprJavaType(ctx, el.expr);
        return et === 'String' || et === 'null';
    });
}

/** Exact static Java type of the expression emitted by printExpr(ctx, e). */
export function exprJavaType(ctx: JavaPrintContext, e: IRExpr): string {
    switch (e.kind) {
    case 'strLit': return 'String';
    case 'intLit': return 'Long';
    case 'floatLit': return 'Double';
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
        if (e.prop === 'subscriptions' && (tt === 'Client' || e.target.type.kind === 'struct')) return 'Map<String, Object>';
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
        if (tt === 'Map<String, Map<String, Object>>') return 'Map<String, Object>';
        if (tt === 'Map<String, Client>') return 'Client';
        return 'Object';
    }
    case 'arrGet': {
        const tt = exprJavaType(ctx, e.target);
        if (tt === 'List<String>') return 'String';
        return 'Object';
    }
    case 'strGet':
        return 'Object';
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
        return 'CompletableFuture<Object>';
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
            if (e.isImplicitApi) return 'CompletableFuture<?>';
            const known = BASE_METHOD_RETURNS[e.method];
            if (known) return known;
            if (e.method === 'hash') return e.args.length === 2 ? 'String' : 'Object';
            if (e.method === 'omit') {
                return (e.args.length >= 2 && MAP_SUBTYPE_CLASSES.has(exprJavaType(ctx, e.args[0]))) ? 'Map<String, Object>' : 'Object';
            }
            if (e.method === 'omitZero') {
                return (e.args.length >= 1 && exprJavaType(ctx, e.args[0]) === 'String') ? 'String' : 'Object';
            }
            if (e.method === 'sum') {
                if (e.args.length === 2) {
                    const a0 = exprJavaType(ctx, e.args[0]);
                    const a1 = exprJavaType(ctx, e.args[1]);
                    if (a0 === 'Long' && (a1 === 'Long' || a1 === 'int')) return 'Long';
                }
                return 'Number';
            }
            if (e.method === 'watch' || e.method === 'watchMultiple') return 'CompletableFuture<Object>';
            if (e.calleeSig && e.calleeSig.declaringClass
                && e.calleeSig.declaringClass !== 'BaseExchange'
                && e.calleeSig.declaringClass !== 'Exchange'
                && e.calleeSig.declaringClass !== 'PredictionExchange') {
                const rt = javaTypeOf(e.calleeSig.returnType, e.calleeSig.rawReturnTypeName);
                return (!e.calleeSig.isAsync && rt === 'Double') ? 'Object' : rt;
            }
            return 'Object';
        }
        if (e.method === 'getLimit') return 'Long';
        if (e.method === 'limit' && e.args.length === 0) return 'io.github.ccxt.ws.WsOrderBook';
        if (e.method === 'reduce' && exprJavaType(ctx, e.receiver) === 'Precise') return 'Precise';
        if (e.method === 'append' || e.method === 'resolve' || e.method === 'reject' || e.method === 'reset' || e.method === 'store' || e.method === 'storeArray') return 'void';
        return 'Object';
    }
    case 'superCall': {
        if (e.method === 'describe') return 'Map<String, Object>';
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
        if (lt === 'null') return rt;
        if (rt === 'null') return lt;
        if (isIntegralJavaType(lt) && isIntegralJavaType(rt)) {
            return (lt === 'long' || lt === 'int') && (rt === 'long' || rt === 'int') ? 'long' : 'Long';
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
    if (src === 'Object' || src === 'null') {
        return `(${targetType}) (${s})`;
    }
    return `(${targetType}) (Object) (${s})`;
}

/** Coerce a printed Java expression to a required Java target type. */
export function coerceExpr(ctx: JavaPrintContext, e: IRExpr, targetType: string, printStmtList?: PrintStmtListFn): string {
    if (targetType === 'Object' || targetType === 'void') {
        return printExpr(ctx, e, printStmtList);
    }
    if (e.kind === 'nullLit') {
        if (targetType === 'int') return '0';
        if (targetType === 'long') return '0L';
        if (targetType === 'double') return '0.0';
        if (targetType === 'boolean') return 'false';
        if (targetType === 'Map<String, Object>') { ctx.addImport('java.util.Map'); return '(Map<String, Object>) null'; }
        if (targetType === 'List<Object>') { ctx.addImport('java.util.List'); return '(List<Object>) null'; }
        return 'null';
    }
    if (targetType === 'Long') {
        if (e.kind === 'intLit') return `${Math.trunc(e.value)}L`;
        if (e.kind === 'floatLit') return `${Math.trunc(e.value)}L`;
        const s = printExpr(ctx, e, printStmtList);
        const src = exprJavaType(ctx, e);
        if (src === 'Long') return s;
        if (src === 'long' || src === 'int') return `Long.valueOf(${s})`;
        ctx.useHelper('toLong');
        return `_irToLong(${s})`;
    }
    if (targetType === 'long') {
        if (e.kind === 'intLit') return `${Math.trunc(e.value)}L`;
        if (e.kind === 'floatLit') return `${Math.trunc(e.value)}L`;
        const s = printExpr(ctx, e, printStmtList);
        const src = exprJavaType(ctx, e);
        if (src === 'long') return s;
        if (src === 'int') return `(long) (${s})`;
        ctx.useHelper('toLongPrim');
        return `_irToLongPrim(${s})`;
    }
    if (targetType === 'Double') {
        if (e.kind === 'intLit') return `${e.value}.0`;
        if (e.kind === 'floatLit') return formatFloat(e.value, e.raw);
        const s = printExpr(ctx, e, printStmtList);
        const src = exprJavaType(ctx, e);
        if (src === 'Double') return s;
        if (src === 'double' || src === 'long' || src === 'int') return `Double.valueOf(${s})`;
        ctx.useHelper('toDouble');
        return `_irToDouble(${s})`;
    }
    if (targetType === 'double') {
        if (e.kind === 'intLit') return `${e.value}.0`;
        if (e.kind === 'floatLit') return formatFloat(e.value, e.raw);
        const s = printExpr(ctx, e, printStmtList);
        const src = exprJavaType(ctx, e);
        if (src === 'double') return s;
        if (src === 'long' || src === 'int') return `(double) (${s})`;
        ctx.useHelper('toDoublePrim');
        return `_irToDoublePrim(${s})`;
    }
    if (targetType === 'int') {
        if (e.kind === 'intLit') return `${Math.trunc(e.value)}`;
        const s = printExpr(ctx, e, printStmtList);
        const src = exprJavaType(ctx, e);
        if (src === 'int') return s;
        if (src === 'long' || src === 'double') return `(int) (${s})`;
        ctx.useHelper('toInt');
        return `_irToInt(${s})`;
    }
    if (targetType === 'Boolean' || targetType === 'boolean') {
        if (e.kind === 'boolLit') return e.value ? 'true' : 'false';
        const s = printExpr(ctx, e, printStmtList);
        const src = exprJavaType(ctx, e);
        if (src === 'boolean') return s;
        if (src === 'Boolean') return targetType === 'boolean' ? `Boolean.TRUE.equals(${s})` : s;
        if (targetType === 'boolean') {
            ctx.useHelper('truthy');
            return `_irTruthy(${s})`;
        }
        return castExpr(s, src, 'Boolean');
    }
    if (targetType === 'String') {
        if (e.kind === 'strLit') return escapeJavaString(e.value);
        const s = printExpr(ctx, e, printStmtList);
        const src = exprJavaType(ctx, e);
        if (src === 'String') return s;
        return castExpr(s, src, 'String');
    }
    if (targetType === 'byte[]') {
        const s = printExpr(ctx, e, printStmtList);
        const src = exprJavaType(ctx, e);
        if (src === 'byte[]') return s;
        return castExpr(s, src, 'byte[]');
    }
    if (targetType === 'Map<String, Object>') {
        const s = printExpr(ctx, e, printStmtList);
        const src = exprJavaType(ctx, e);
        if (MAP_SUBTYPE_CLASSES.has(src)) return s;
        ctx.addImport('java.util.Map');
        return castExpr(s, src, 'Map<String, Object>');
    }
    if (targetType === 'List<String>') {
        const s = printExpr(ctx, e, printStmtList);
        const src = exprJavaType(ctx, e);
        if (src === 'List<String>') return s;
        ctx.addImport('java.util.List');
        return castExpr(s, src, 'List<String>');
    }
    if (targetType === 'List<Object>') {
        if (e.kind === 'arrayLit' && !e.elements.some((el) => el.spread)) {
            ctx.addImport('java.util.ArrayList');
            ctx.addImport('java.util.Arrays');
            if (e.elements.length === 0) return 'new ArrayList<Object>()';
            const items = e.elements.map((el) => printExpr(ctx, el.expr, printStmtList));
            return `new ArrayList<Object>(Arrays.asList(${items.join(', ')}))`;
        }
        const s = printExpr(ctx, e, printStmtList);
        const src = exprJavaType(ctx, e);
        if (src === 'List<Object>') return s;
        ctx.addImport('java.util.List');
        return castExpr(s, src, 'List<Object>');
    }
    if (targetType === 'Order' || targetType === 'Trade' || targetType === 'Ticker' || targetType === 'Balances' || targetType === 'MarketInterface' || targetType === 'io.github.ccxt.types.CurrencyInterface') {
        const s = printExpr(ctx, e, printStmtList);
        const src = exprJavaType(ctx, e);
        if (src === targetType) return s;
        ctx.useHelper('wrap');
        ctx.registerTypeImports(targetType);
        return `_irWrap(${s}, ${targetType}.class, ${targetType}::new)`;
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

export function printCondition(ctx: JavaPrintContext, e: IRExpr, printStmtList?: PrintStmtListFn): string {
    if (e.kind === 'truthy') return printCondition(ctx, e.expr, printStmtList);
    if (e.kind === 'boolLit') return e.value ? 'true' : 'false';
    if (e.kind === 'compare' || e.kind === 'typeCheck' || e.kind === 'strIncludes' || e.kind === 'arrIncludes' || e.kind === 'dictHasKey' || e.kind === 'strStartsWith' || e.kind === 'strEndsWith' || e.kind === 'numberIsInteger') {
        return printExpr(ctx, e, printStmtList);
    }
    if (e.kind === 'logical') {
        if (e.op === 'not') return `!(${printCondition(ctx, e.left, printStmtList)})`;
        const op = e.op === 'and' ? '&&' : '||';
        return `((${printCondition(ctx, e.left, printStmtList)}) ${op} (${printCondition(ctx, e.right!, printStmtList)}))`;
    }
    if (e.kind === 'paren') return `(${printCondition(ctx, e.expr, printStmtList)})`;
    const s = printExpr(ctx, e, printStmtList);
    const jt = exprJavaType(ctx, e);
    if (jt === 'boolean') return s;
    if (jt === 'Boolean') return `Boolean.TRUE.equals(${s})`;
    ctx.useHelper('truthy');
    return `_irTruthy(${s})`;
}

export function printExpr(ctx: JavaPrintContext, e: IRExpr, printStmtList?: PrintStmtListFn): string {
    switch (e.kind) {
    case 'strLit':
        return escapeJavaString(e.value);
    case 'intLit': {
        const n = Math.trunc(e.value);
        if (n > 2147483647 || n < -2147483648) return `${n}L`;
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
        ctx.useHelper('concatList');
        let acc = `new ArrayList<Object>()`;
        for (const el of e.elements) {
            if (el.spread) {
                acc = `_irConcatList(${acc}, ${printExpr(ctx, el.expr, printStmtList)})`;
            } else {
                acc = `_irConcatList(${acc}, Arrays.asList(${printExpr(ctx, el.expr, printStmtList)}))`;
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
        if (!hasSpread) {
            ctx.useHelper('map');
            const pairs: string[] = [];
            for (const ent of e.entries) {
                pairs.push(`${printExpr(ctx, ent.key, printStmtList)}, ${printExpr(ctx, ent.value, printStmtList)}`);
            }
            if (pairs.length > 4) {
                return `_irMap(\n            ${pairs.join(',\n            ')}\n        )`;
            }
            return `_irMap(${pairs.join(', ')})`;
        }
        const parts: string[] = [];
        for (const ent of e.entries) {
            if (ent.spread) {
                parts.push(printExpr(ctx, ent.value, printStmtList));
            } else {
                ctx.useHelper('map');
                parts.push(`_irMap(${printExpr(ctx, ent.key, printStmtList)}, ${printExpr(ctx, ent.value, printStmtList)})`);
            }
        }
        return `this.extend(${parts.join(', ')})`;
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
        return 'this';
    case 'propGet': {
        if (e.target.kind === 'thisRef' && e.isMethodRef) {
            return escapeJavaString(e.prop);
        }
        const targetStr = printExpr(ctx, e.target, printStmtList);
        if (e.target.kind === 'thisRef') {
            return `this.${e.prop}`;
        }
        const targetType = exprJavaType(ctx, e.target);
        if (targetType === 'Precise' || targetType === 'Client' || targetType === 'io.github.ccxt.ws.WsOrderBook') {
            return `${targetStr}.${e.prop}`;
        }
        if (e.prop === 'subscriptions' && e.target.type.kind === 'struct') {
            return `((Client) (${targetStr})).subscriptions`;
        }
        ctx.useHelper('get');
        return `_irGet(${targetStr}, ${escapeJavaString(e.prop)})`;
    }
    case 'propSet': {
        const targetStr = printExpr(ctx, e.target, printStmtList);
        if (e.target.kind === 'thisRef') {
            const fieldType = BASE_FIELD_TYPES[e.prop];
            const valStr = fieldType ? coerceExpr(ctx, e.value, fieldType, printStmtList) : printExpr(ctx, e.value, printStmtList);
            return `this.${e.prop} = ${valStr}`;
        }
        const targetType = exprJavaType(ctx, e.target);
        if (targetType === 'Precise' && e.prop === 'decimals') {
            return `${targetStr}.decimals = ${coerceExpr(ctx, e.value, 'int', printStmtList)}`;
        }
        if ((e.prop === 'subscriptions' || e.prop === 'futures' || e.prop === 'rejections')
            && (targetType === 'Client' || e.target.type.kind === 'struct')) {
            ctx.useHelper('replaceMap');
            ctx.addImport('java.util.Map');
            const recv = targetType === 'Client' ? targetStr : `((Client) (${targetStr}))`;
            return `_irReplaceMap(${recv}.${e.prop}, ${printExpr(ctx, e.value, printStmtList)})`;
        }
        if (targetType === 'Client' || targetType === 'Precise' || targetType === 'io.github.ccxt.ws.WsOrderBook') {
            return `${targetStr}.${e.prop} = ${printExpr(ctx, e.value, printStmtList)}`;
        }
        ctx.useHelper('set');
        return `_irSet(${targetStr}, ${escapeJavaString(e.prop)}, ${printExpr(ctx, e.value, printStmtList)})`;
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
        if (tt.startsWith('List<')) return `(long) (${t}).size()`;
        ctx.addImport('java.util.List');
        return `(long) ((List<?>) (${t})).size()`;
    }
    case 'dictLen': {
        const t = printExpr(ctx, e.target, printStmtList);
        const tt = exprJavaType(ctx, e.target);
        if (tt === 'Map<String, Object>') return `(long) (${t}).size()`;
        ctx.addImport('java.util.Map');
        return `(long) ((Map<?, ?>) (${t})).size()`;
    }
    case 'bytesLen': {
        const t = coerceExpr(ctx, e.target, 'byte[]', printStmtList);
        return `(long) (${t}).length`;
    }
    case 'strSlice': {
        ctx.useHelper('sliceStr');
        const t = coerceExpr(ctx, e.target, 'String', printStmtList);
        const start = coerceExpr(ctx, e.start, 'int', printStmtList);
        const end = e.end ? `Integer.valueOf(${coerceExpr(ctx, e.end, 'int', printStmtList)})` : 'null';
        return `_irSliceStr(${t}, ${start}, ${end})`;
    }
    case 'arrSlice': {
        ctx.useHelper('sliceList');
        ctx.addImport('java.util.ArrayList');
        ctx.addImport('java.util.List');
        const t = printExpr(ctx, e.target, printStmtList);
        const start = coerceExpr(ctx, e.start, 'int', printStmtList);
        const end = e.end ? `Integer.valueOf(${coerceExpr(ctx, e.end, 'int', printStmtList)})` : 'null';
        return `_irSliceList((List<?>) (${t}), ${start}, ${end})`;
    }
    case 'bytesSlice': {
        const t = coerceExpr(ctx, e.target, 'byte[]', printStmtList);
        const start = coerceExpr(ctx, e.start, 'int', printStmtList);
        const end = e.end ? coerceExpr(ctx, e.end, 'int', printStmtList) : `(${t}).length`;
        ctx.addImport('java.util.Arrays');
        return `Arrays.copyOfRange(${t}, ${start}, ${end})`;
    }
    case 'dictGet': {
        const t = printExpr(ctx, e.target, printStmtList);
        const k = printExpr(ctx, e.key, printStmtList);
        const tt = exprJavaType(ctx, e.target);
        if (tt === 'Map<String, Object>' || tt.startsWith('Map<') || tt === 'io.github.ccxt.ws.WsOrderBook') {
            return `(${t} == null ? null : (${t}).get(${k}))`;
        }
        ctx.useHelper('get');
        return `_irGet(${t}, ${k})`;
    }
    case 'arrGet': {
        const t = printExpr(ctx, e.target, printStmtList);
        const idx = coerceExpr(ctx, e.index, 'int', printStmtList);
        const tt = exprJavaType(ctx, e.target);
        if (tt.startsWith('List<')) {
            return `(${t} == null || (${idx}) < 0 || (${idx}) >= (${t}).size() ? null : (${t}).get(${idx}))`;
        }
        ctx.useHelper('get');
        return `_irGet(${t}, ${idx})`;
    }
    case 'strGet': {
        ctx.useHelper('get');
        return `_irGet(${printExpr(ctx, e.target, printStmtList)}, ${coerceExpr(ctx, e.index, 'int', printStmtList)})`;
    }
    case 'dictSet': {
        const t = printExpr(ctx, e.target, printStmtList);
        const k = printExpr(ctx, e.key, printStmtList);
        const v = printExpr(ctx, e.value, printStmtList);
        const tt = exprJavaType(ctx, e.target);
        if (tt === 'Map<String, Object>') {
            return `(${t}).put(${coerceExpr(ctx, e.key, 'String', printStmtList)}, ${v})`;
        }
        if (tt === 'io.github.ccxt.ws.WsOrderBook') {
            return `(${t}).put(${coerceExpr(ctx, e.key, 'String', printStmtList)}, ${v})`;
        }
        ctx.useHelper('set');
        return `_irSet(${t}, ${k}, ${v})`;
    }
    case 'arrSet': {
        ctx.useHelper('set');
        return `_irSet(${printExpr(ctx, e.target, printStmtList)}, ${coerceExpr(ctx, e.index, 'int', printStmtList)}, ${printExpr(ctx, e.value, printStmtList)})`;
    }
    case 'strIncludes': {
        const t = coerceExpr(ctx, e.target, 'String', printStmtList);
        const s = coerceExpr(ctx, e.search, 'String', printStmtList);
        return `((${t}) != null && (${t}).contains(${s}))`;
    }
    case 'arrIncludes': {
        const t = printExpr(ctx, e.target, printStmtList);
        const item = printExpr(ctx, e.item, printStmtList);
        return `this.inArray(${item}, ${t})`;
    }
    case 'dictHasKey': {
        const t = printExpr(ctx, e.target, printStmtList);
        const k = printExpr(ctx, e.key, printStmtList);
        const tt = exprJavaType(ctx, e.target);
        if (tt === 'Map<String, Object>' || tt.startsWith('Map<') || tt === 'io.github.ccxt.ws.WsOrderBook') {
            return `((${t}) != null && (${t}).containsKey(${k}))`;
        }
        ctx.addImport('java.util.Map');
        return `((${t}) instanceof Map<?, ?> _m && _m.containsKey(${k}))`;
    }
    case 'strIndexOf': {
        const t = coerceExpr(ctx, e.target, 'String', printStmtList);
        const s = coerceExpr(ctx, e.search, 'String', printStmtList);
        return `(long) ((${t}) == null ? -1 : (${t}).indexOf(${s}))`;
    }
    case 'arrIndexOf': {
        const t = printExpr(ctx, e.target, printStmtList);
        const item = printExpr(ctx, e.item, printStmtList);
        ctx.addImport('java.util.List');
        return `(long) ((${t}) instanceof List<?> _l ? _l.indexOf(${item}) : -1)`;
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
        return `((${t}) != null && (${t}).startsWith(${p}))`;
    }
    case 'strEndsWith': {
        const t = coerceExpr(ctx, e.target, 'String', printStmtList);
        const p = coerceExpr(ctx, e.suffix, 'String', printStmtList);
        return `((${t}) != null && (${t}).endsWith(${p}))`;
    }
    case 'strPadStart': {
        ctx.useHelper('padStart');
        return `_irPadStart(${coerceExpr(ctx, e.target, 'String', printStmtList)}, ${coerceExpr(ctx, e.length, 'int', printStmtList)}, ${coerceExpr(ctx, e.padChar, 'String', printStmtList)})`;
    }
    case 'strPadEnd': {
        ctx.useHelper('padEnd');
        return `_irPadEnd(${coerceExpr(ctx, e.target, 'String', printStmtList)}, ${coerceExpr(ctx, e.length, 'int', printStmtList)}, ${coerceExpr(ctx, e.padChar, 'String', printStmtList)})`;
    }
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
        if (tt.startsWith('List<')) {
            return `(${t}).add(${item})`;
        }
        ctx.addImport('java.util.List');
        return `((List<Object>) (${t})).add(${item})`;
    }
    case 'arrPop': {
        const t = printExpr(ctx, e.target, printStmtList);
        ctx.addImport('java.util.List');
        return `((List<Object>) (${t})).remove(((List<?>) (${t})).size() - 1)`;
    }
    case 'arrShift': {
        const t = printExpr(ctx, e.target, printStmtList);
        ctx.addImport('java.util.List');
        return `((List<Object>) (${t})).remove(0)`;
    }
    case 'arrReverse': {
        const t = printExpr(ctx, e.target, printStmtList);
        ctx.addImport('java.util.List');
        return `java.util.Collections.reverse((List<?>) (${t}))`;
    }
    case 'arrConcat': {
        ctx.useHelper('concatList');
        ctx.addImport('java.util.ArrayList');
        ctx.addImport('java.util.List');
        return `_irConcatList(${printExpr(ctx, e.target, printStmtList)}, ${printExpr(ctx, e.other, printStmtList)})`;
    }
    case 'dictKeys': {
        ctx.addImport('java.util.ArrayList');
        const t = printExpr(ctx, e.target, printStmtList);
        const tt = exprJavaType(ctx, e.target);
        if (tt === 'Map<String, Object>' || tt.startsWith('Map<String,')) {
            return `new ArrayList<String>((${t}).keySet())`;
        }
        ctx.addImport('java.util.Map');
        return `new ArrayList<String>(((Map<String, ?>) (${t})).keySet())`;
    }
    case 'dictValues': {
        ctx.addImport('java.util.ArrayList');
        const t = printExpr(ctx, e.target, printStmtList);
        const tt = exprJavaType(ctx, e.target);
        if (tt === 'Map<String, Object>' || tt.startsWith('Map<')) {
            return `new ArrayList<Object>((${t}).values())`;
        }
        ctx.addImport('java.util.Map');
        return `new ArrayList<Object>(((Map<?, ?>) (${t})).values())`;
    }
    case 'dictDelete': {
        const t = printExpr(ctx, e.target, printStmtList);
        const k = printExpr(ctx, e.key, printStmtList);
        const tt = exprJavaType(ctx, e.target);
        if (tt === 'Map<String, Object>' || tt.startsWith('Map<')) {
            return `(${t}).remove(${k})`;
        }
        ctx.addImport('java.util.Map');
        return `((Map<?, ?>) (${t})).remove(${k})`;
    }
    case 'jsonParse':
        return `this.parseJson(${printExpr(ctx, e.arg, printStmtList)})`;
    case 'jsonStringify':
        return `this.json(${printExpr(ctx, e.arg, printStmtList)})`;
    case 'promiseAll': {
        ctx.addImport('java.util.ArrayList');
        ctx.addImport('java.util.Arrays');
        ctx.addImport('java.util.concurrent.CompletableFuture');
        if (e.arg.kind === 'arrayLit' && e.arg.elements.every((el) => !el.spread)) {
            const futs = e.arg.elements.map((el) => printExpr(ctx, el.expr, printStmtList));
            if (futs.length === 0) {
                return `CompletableFuture.completedFuture(new ArrayList<Object>())`;
            }
            return `CompletableFuture.allOf(${futs.join(', ')}).thenApply(_v -> new ArrayList<Object>(Arrays.asList(${futs.map((f) => `(${f}).join()`).join(', ')})))`;
        }
        return `this.promiseAll(${printExpr(ctx, e.arg, printStmtList)})`;
    }
    case 'mathUnary':
        return printMathUnary(ctx, e.op, e.arg, printStmtList);
    case 'mathBinary':
        return printMathBinary(ctx, e.op, e.left, e.right, printStmtList);
    case 'parseInt':
        return `this.parseToInt(${printExpr(ctx, e.arg, printStmtList)})`;
    case 'parseFloat':
        return `this.parseNumber(${printExpr(ctx, e.arg, printStmtList)})`;
    case 'dateNow':
        return 'System.currentTimeMillis()';
    case 'numberIsInteger': {
        const v = printExpr(ctx, e.arg, printStmtList);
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
    case 'logical': {
        if (e.op === 'not') {
            return `!(${printCondition(ctx, e.left, printStmtList)})`;
        }
        const op = e.op === 'and' ? '&&' : '||';
        return `((${printCondition(ctx, e.left, printStmtList)}) ${op} (${printCondition(ctx, e.right!, printStmtList)}))`;
    }
    case 'truthy':
        return printCondition(ctx, e.expr, printStmtList);
    case 'nullishCoalesce': {
        const l = printExpr(ctx, e.left, printStmtList);
        const r = printExpr(ctx, e.right, printStmtList);
        return `((${l}) != null ? (${l}) : (${r}))`;
    }
    case 'methodCall':
        return printMethodCall(ctx, e, printStmtList);
    case 'superCall': {
        const args = e.args.map((a) => printExpr(ctx, a, printStmtList));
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
        return `this.callDynamically(${[callee, ...args].join(', ')})`;
    }
    case 'newExpr': {
        if (e.targetExpr) {
            const args = e.args.map((a) => printExpr(ctx, a, printStmtList));
            return `this.dynamicallyCreateInstance(String.valueOf(${printExpr(ctx, e.targetExpr, printStmtList)}), ${args[0] ?? 'new HashMap<String, Object>()'})`;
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
        ctx.addImport('java.util.concurrent.CompletableFuture');
        return `((CompletableFuture<?>) (${inner})).join()`;
    }
    case 'ternary': {
        const cond = printCondition(ctx, e.cond, printStmtList);
        const thenS = printExpr(ctx, e.thenExpr, printStmtList);
        const elseS = printExpr(ctx, e.elseExpr, printStmtList);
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
            const bodyLines = printStmtList ? printStmtList(e.body, 2).join('\n') : '';
            return `${paramsHead} -> {\n${bodyLines}\n}`; 
        }
        return `${paramsHead} -> ${printExpr(ctx, e.body, printStmtList)}`;
    }
    default:
        return assertNever(e, 'printExpr');
    }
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
    let expr: string;
    switch (check) {
    case 'isArray':
        ctx.addImport('java.util.List');
        expr = `((${t}) instanceof List)`;
        break;
    case 'isString':
        expr = `((${t}) instanceof String)`;
        break;
    case 'isNumber':
        expr = `((${t}) instanceof Number)`;
        break;
    case 'isBool':
        expr = `((${t}) instanceof Boolean)`;
        break;
    case 'isDict':
        ctx.addImport('java.util.Map');
        expr = `((${t}) instanceof Map)`;
        break;
    case 'isNull':
        expr = `((${t}) == null)`;
        break;
    case 'instanceOf':
        expr = `((${t}) instanceof ${className ?? 'Object'})`;
        break;
    default:
        return assertNever(check, 'printTypeCheck');
    }
    return negated ? `!${expr}` : expr;
}

function printCompare(
    ctx: JavaPrintContext,
    op: IRCompareOp,
    left: IRExpr,
    right: IRExpr,
    _leftType: IRType,
    _rightType: IRType,
    printStmtList?: PrintStmtListFn,
): string {
    if (op === 'eq' || op === 'neq') {
        const neg = op === 'neq' ? '!' : '';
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
        if (lt === 'String' && rt === 'String') {
            return `${neg}java.util.Objects.equals(${l}, ${r})`;
        }
        if ((lt === 'boolean' || lt === 'Boolean') && (rt === 'boolean' || rt === 'Boolean')) {
            return `${neg}java.util.Objects.equals(${l}, ${r})`;
        }
        ctx.useHelper('eq');
        return `${neg}_irEq(${l}, ${r})`;
    }
    const l = printExpr(ctx, left, printStmtList);
    const r = printExpr(ctx, right, printStmtList);
    const javaOp = op === 'lt' ? '<' : op === 'lte' ? '<=' : op === 'gt' ? '>' : '>=';
    ctx.useHelper('cmp');
    return `(_irCmp(${l}, ${r}) ${javaOp} 0)`;
}

function printMethodCall(
    ctx: JavaPrintContext,
    e: Extract<IRExpr, { kind: 'methodCall' }>,
    printStmtList?: PrintStmtListFn,
    watchTypeArg?: string,
): string {
    // Special WS / BaseExchange method translations
    if (e.receiver.kind === 'thisRef') {
        // this.delay(ms, this.cb, ...args) -> this.scheduleCallback(ms, this::cb, ...args)
        if (e.method === 'delay' && e.args.length >= 2 && e.args[1].kind === 'propGet' && e.args[1].target.kind === 'thisRef') {
            const ms = printExpr(ctx, e.args[0], printStmtList);
            const cb = `this::${e.args[1].prop}`;
            const rest = e.args.slice(2).map((a) => printExpr(ctx, a, printStmtList));
            return `this.scheduleCallback(${[ms, cb, ...rest].join(', ')})`;
        }
        // this.fetchPaginatedCallDynamic('method', symbol, since, limit, params, maxEntries, removeRepeated)
        if (e.method === 'fetchPaginatedCallDynamic' && e.args.length >= 1 && e.args[0].kind === 'strLit') {
            const methodName = e.args[0].value;
            const mapped: string[] = [
                escapeJavaString(methodName),
                `this::${methodName}`,
                e.args[1] ? coerceExpr(ctx, e.args[1], 'String', printStmtList) : 'null',
                e.args[2] ? coerceExpr(ctx, e.args[2], 'Long', printStmtList) : 'null',
                e.args[3] ? coerceExpr(ctx, e.args[3], 'Long', printStmtList) : 'null',
                e.args[4] ? coerceExpr(ctx, e.args[4], 'Map<String, Object>', printStmtList) : 'new HashMap<String, Object>()',
                e.args[5] ? coerceExpr(ctx, e.args[5], 'Long', printStmtList) : 'null',
                e.args[6] ? coerceExpr(ctx, e.args[6], 'Boolean', printStmtList) : 'true',
            ];
            return `this.fetchPaginatedCallDynamic(${mapped.join(', ')})`;
        }
        // this.watch / this.watchMultiple with optional explicit type witness
        if (e.method === 'watch' || e.method === 'watchMultiple') {
            const pad = BASE_CALL_PADS[e.method];
            const args = buildPaddedArgs(ctx, e.args, pad, printStmtList);
            const witness = watchTypeArg && watchTypeArg !== 'void' ? `<${watchTypeArg}>` : '<Object>';
            return `this.${witness}${e.method}(${args.join(', ')})`;
        }
        // Own class method call: pad trailing defaults and coerce arguments to declared param types
        const own = ctx.ownMethods.get(e.method);
        if (own) {
            const args: string[] = [];
            for (let i = 0; i < own.paramTypes.length; i++) {
                if (i < e.args.length) {
                    args.push(coerceExpr(ctx, e.args[i], own.paramTypes[i], printStmtList));
                } else {
                    const def = own.paramDefaults[i];
                    if (def) {
                        args.push(coerceExpr(ctx, def, own.paramTypes[i], printStmtList));
                    } else {
                        args.push('null');
                    }
                }
            }
            return `this.${e.method}(${args.join(', ')})`;
        }
        // Known BaseExchange fixed-arity method call
        const pad = BASE_CALL_PADS[e.method];
        if (pad) {
            const args = buildPaddedArgs(ctx, e.args, pad, printStmtList);
            return `this.${e.method}(${args.join(', ')})`;
        }
        // Inherited REST exchange superclass method (e.g. pro calling REST helper like customParseBidAsk)
        if (e.calleeSig && e.calleeSig.declaringClass
            && e.calleeSig.declaringClass !== 'BaseExchange'
            && e.calleeSig.declaringClass !== 'Exchange'
            && e.calleeSig.declaringClass !== 'PredictionExchange'
            && !e.calleeSig.params.some((p) => p.isRest)) {
            const args: string[] = [];
            for (let i = 0; i < e.calleeSig.params.length; i++) {
                const p = e.calleeSig.params[i];
                let pt = javaTypeOf(p.type, p.rawTypeName);
                if (!e.calleeSig.isAsync && pt === 'Double') pt = 'Object';
                if (i < e.args.length) {
                    args.push(coerceExpr(ctx, e.args[i], pt === 'void' ? 'Object' : pt, printStmtList));
                } else {
                    args.push('null');
                }
            }
            return `this.${e.method}(${args.join(', ')})`;
        }
        // Implicit API or other BaseExchange method (e.g. safeString, hmac, hash, extend, etc.)
        const args = e.args.map((a) => printExpr(ctx, a, printStmtList));
        return `this.${e.method}(${args.join(', ')})`;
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
        if (recvType === 'io.github.ccxt.ws.WsOrderBook') return `(${recv}).reset(${arg})`;
        return `((io.github.ccxt.ws.WsOrderBook) (${recv})).reset(${arg})`;
    }
    if (e.method === 'store' || e.method === 'storeArray') {
        const args = e.args.map((a) => printExpr(ctx, a, printStmtList));
        if (recvType === 'io.github.ccxt.ws.OrderBookSide') return `(${recv}).${e.method}(${args.join(', ')})`;
        return `((io.github.ccxt.ws.OrderBookSide) (${recv})).${e.method}(${args.join(', ')})`;
    }
    const args = e.args.map((a) => printExpr(ctx, a, printStmtList));
    return `(${recv}).${e.method}(${args.join(', ')})`;
}

function buildPaddedArgs(
    ctx: JavaPrintContext,
    args: IRExpr[],
    pad: { arity: number; defaults: Record<number, string>; paramTypes?: Record<number, string> },
    printStmtList?: PrintStmtListFn,
): string[] {
    const count = Math.max(args.length, pad.arity);
    const out: string[] = [];
    for (let i = 0; i < count; i++) {
        if (i < args.length) {
            const pt = pad.paramTypes?.[i];
            out.push(pt ? coerceExpr(ctx, args[i], pt, printStmtList) : printExpr(ctx, args[i], printStmtList));
        } else {
            const def = pad.defaults[i] ?? 'null';
            if (def.includes('HashMap')) ctx.addImport('java.util.HashMap');
            if (def.includes('ArrayList')) ctx.addImport('java.util.ArrayList');
            if (def.includes('Map<')) ctx.addImport('java.util.Map');
            if (def.includes('List<')) ctx.addImport('java.util.List');
            out.push(def);
        }
    }
    return out;
}
