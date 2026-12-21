// Native Java 17/21 lowering for this.safeBool / this.safeDict / this.safeList.
// Preserves exact BaseExchange/SafeMethods semantics:
// - ConcurrentHashMap-safe non-null key checks whenever key is not a string literal
// - TypedMap.get((Object) key) to avoid DTO-specific get(String) NoSuchElementException
// - Raw Map/List casts before .get() on parameterized subtypes (e.g. Map<String, Map<...>>,
//   List<Map<...>>) so lookupExpr is Object and never trips Java 21 unconditional pattern errors
// - Single evaluation of receiver & key (prelude hoisting outside conditional exprs)
// - Eager default evaluation (effectful defaults stay on runtime safe*)
// - Preserves ownMethods overrides, non-this calls, and cachedCurrenciesForLoad*

import type { IRExpr } from '../../types.js';
import type { JavaPrintContext } from './context.js';
import {
    MAP_SUBTYPE_CLASSES,
    coerceExpr,
    exprJavaType,
    isSimpleRepeatable,
    printExpr,
    type PrintStmtListFn,
} from './expr.js';
import { ALL_TYPED_MAP_CLASSES, escapeJavaString, javaTypeOf } from './types.js';

type MethodCallExpr = Extract<IRExpr, { kind: 'methodCall' }>;
type SafeShapeMethod = 'safeBool' | 'safeDict' | 'safeList';

const BARE_ATOM_RE = /^[A-Za-z_$][A-Za-z0-9_$]*(?:\.[A-Za-z_$][A-Za-z0-9_$]*)*$/;
const NUMERIC_STRING_RE = /^[+-]?\d+$/;
const NON_NEG_INT_STRING_RE = /^\d+$/;
const CLIENT_FINAL_MAP_FIELDS = new Set(['subscriptions', 'rejections', 'futures']);

function unwrapParen(e: IRExpr): IRExpr {
    let cur = e;
    while (cur.kind === 'paren') cur = cur.expr;
    return cur;
}

function wrapAtom(code: string): string {
    return BARE_ATOM_RE.test(code) ? code : `(${code})`;
}

/**
 * Mirrors expr.ts:2215: keyed readers accept heterogeneous JSON, so TS `as Dict`
 * assertions on the receiver must not erase the runtime shape check.
 */
export function unwrapSafeReceiver(arg: IRExpr): IRExpr {
    let cur = unwrapParen(arg);
    if (cur.kind === 'cast' && javaTypeOf(cur.targetType) === 'Map<String, Object>') {
        cur = unwrapParen(cur.expr);
    }
    return cur;
}

/**
 * Mirrors expr.ts:2219: Java keeps in-flight loadMarkets currencies in loadState,
 * not in this.options. Keep cachedCurrenciesForLoad*() intact.
 */
export function isCachedCurrenciesSafeDict(e: MethodCallExpr): boolean {
    if (e.method !== 'safeDict' || e.receiver.kind !== 'thisRef') return false;
    if (e.args.length < 2) return false;
    const recv = unwrapSafeReceiver(e.args[0]);
    if (recv.kind !== 'propGet' || recv.target.kind !== 'thisRef' || recv.prop !== 'options') return false;
    const key = unwrapParen(e.args[1]);
    if (key.kind !== 'strLit' || key.value !== 'cachedCurrencies') return false;
    if (e.args.length === 2) return true;
    const def = unwrapParen(e.args[2]);
    return e.args.length === 3 && def.kind === 'dictLit' && def.entries.length === 0;
}

function isSafeShapeMethod(name: string): name is SafeShapeMethod {
    return name === 'safeBool' || name === 'safeDict' || name === 'safeList';
}

function isSimpleRepeatableReceiver(ctx: JavaPrintContext, e: IRExpr): boolean {
    if (isSimpleRepeatable(e)) return true;
    const u = unwrapParen(e);
    if (u.kind === 'propGet' && CLIENT_FINAL_MAP_FIELDS.has(u.prop)) {
        const t = unwrapParen(u.target);
        if (t.kind === 'varRef' && exprJavaType(ctx, t) === 'Client') {
            return true;
        }
    }
    return false;
}

function isPureSimpleKey(e: IRExpr): boolean {
    const u = unwrapParen(e);
    if (
        u.kind === 'strLit'
        || u.kind === 'intLit'
        || u.kind === 'floatLit'
        || u.kind === 'boolLit'
        || u.kind === 'nullLit'
        || u.kind === 'varRef'
        || u.kind === 'thisRef'
    ) {
        return true;
    }
    return u.kind === 'propGet' && u.target.kind === 'thisRef';
}

/**
 * Strict purity check for fallback/default expressions.
 * Only side-effect-free, non-throwing expressions may move into a lazy branch;
 * effectful defaults (method calls, dynamic reads, mutations) remain on runtime
 * this.safe* so eager evaluation is preserved.
 */
function isPureDefaultExpr(ctx: JavaPrintContext, e: IRExpr | undefined, allowNonEmptyArray: boolean): boolean {
    if (!e) return true;
    const u = unwrapParen(e);
    switch (u.kind) {
    case 'nullLit':
    case 'boolLit':
    case 'strLit':
    case 'intLit':
    case 'floatLit':
    case 'varRef':
    case 'thisRef':
        return true;
    case 'propGet':
        return u.target.kind === 'thisRef';
    case 'dictLit':
        // Empty {} -> new HashMap<String, Object>(). Non-empty dict literals stay on runtime
        // to avoid double-brace anonymous subclasses inside conditional expressions.
        return u.entries.length === 0;
    case 'arrayLit':
        if (u.elements.length === 0) return true;
        if (!allowNonEmptyArray) return false;
        return u.elements.every((el) => !el.spread && isPureDefaultExpr(ctx, el.expr, false));
    case 'cast': {
        if (!isPureDefaultExpr(ctx, u.expr, allowNonEmptyArray)) return false;
        if (u.targetType.kind === 'any') return true;
        return exprJavaType(ctx, u.expr) === javaTypeOf(u.targetType);
    }
    default:
        return false;
    }
}

interface ReceiverInfo {
    category: 'map' | 'list' | 'object';
    javaType: string;
    needsObjectKeyCast: boolean;
    needsRawCast: boolean;
}

function classifyReceiver(recvType: string): ReceiverInfo | null {
    if (recvType === 'Map<String, Object>') {
        return { category: 'map', javaType: recvType, needsObjectKeyCast: false, needsRawCast: false };
    }
    if (ALL_TYPED_MAP_CLASSES.has(recvType)) {
        return { category: 'map', javaType: recvType, needsObjectKeyCast: true, needsRawCast: false };
    }
    if (recvType === 'io.github.ccxt.ws.WsOrderBook' || recvType.startsWith('io.github.ccxt.ws.WsOrderBook.')) {
        return { category: 'map', javaType: recvType, needsObjectKeyCast: false, needsRawCast: false };
    }
    if (recvType.startsWith('Map<String, ') && recvType.endsWith('>')) {
        return { category: 'map', javaType: recvType, needsObjectKeyCast: false, needsRawCast: true };
    }
    if (
        recvType === 'List<Object>'
        || recvType === 'List<?>'
        || recvType === 'OHLCV'
        || recvType.startsWith('Pair<')
        || recvType === 'io.github.ccxt.ws.ArrayCache'
        || recvType.startsWith('io.github.ccxt.ws.ArrayCache.')
        || recvType === 'io.github.ccxt.ws.OrderBookSide'
    ) {
        return { category: 'list', javaType: recvType, needsObjectKeyCast: false, needsRawCast: false };
    }
    if (recvType.startsWith('List<') && recvType.endsWith('>')) {
        return { category: 'list', javaType: recvType, needsObjectKeyCast: false, needsRawCast: true };
    }
    if (recvType === 'Object') {
        return { category: 'object', javaType: recvType, needsObjectKeyCast: false, needsRawCast: false };
    }
    return null;
}

interface KeyPlan {
    mode: 'mapStrLit' | 'mapString' | 'mapPrimToStr' | 'mapObjToStr' | 'listConst' | 'listInt' | 'listLong' | 'listBoxInt' | 'listBoxLong';
    javaType: string;
    constInt?: number;
    strLitValue?: string;
    needsKeyHoist: boolean;
}

function classifyKey(ctx: JavaPrintContext, recv: ReceiverInfo, rawKey: IRExpr): KeyPlan | null {
    const k = unwrapParen(rawKey);
    const kt = exprJavaType(ctx, k);
    const simple = isPureSimpleKey(k);

    if (recv.category === 'map') {
        if (k.kind === 'strLit') {
            return { mode: 'mapStrLit', javaType: 'String', strLitValue: k.value, needsKeyHoist: false };
        }
        if (k.kind === 'intLit') {
            return { mode: 'mapStrLit', javaType: 'String', strLitValue: String(Math.trunc(k.value)), needsKeyHoist: false };
        }
        if (kt === 'String') {
            return { mode: 'mapString', javaType: 'String', needsKeyHoist: !simple };
        }
        if (kt === 'int' || kt === 'long' || kt === 'double' || kt === 'boolean') {
            return { mode: 'mapPrimToStr', javaType: kt, needsKeyHoist: !simple };
        }
        if (kt === 'Object' || kt === 'Long' || kt === 'Integer' || kt === 'Double' || kt === 'Number' || kt === 'Boolean') {
            return { mode: 'mapObjToStr', javaType: kt, needsKeyHoist: !simple };
        }
        return null;
    }

    if (recv.category === 'object') {
        if (k.kind === 'strLit') {
            // Numeric string literals like "0" could index a List at runtime.
            if (NUMERIC_STRING_RE.test(k.value)) return null;
            return { mode: 'mapStrLit', javaType: 'String', strLitValue: k.value, needsKeyHoist: false };
        }
        if (kt === 'String') {
            return { mode: 'mapString', javaType: 'String', needsKeyHoist: !simple };
        }
        return null;
    }

    // recv.category === 'list'
    if (k.kind === 'intLit') {
        const n = Math.trunc(k.value);
        if (!Number.isSafeInteger(n) || n < 0 || n > 2147483647) return null;
        return { mode: 'listConst', javaType: 'int', constInt: n, needsKeyHoist: false };
    }
    if (k.kind === 'strLit' && NON_NEG_INT_STRING_RE.test(k.value)) {
        const n = Number(k.value);
        if (!Number.isSafeInteger(n) || n < 0 || n > 2147483647) return null;
        return { mode: 'listConst', javaType: 'int', constInt: n, needsKeyHoist: false };
    }
    if (kt === 'int') {
        return { mode: 'listInt', javaType: 'int', needsKeyHoist: !simple };
    }
    if (kt === 'long') {
        return { mode: 'listLong', javaType: 'long', needsKeyHoist: !simple };
    }
    if (kt === 'Integer') {
        return { mode: 'listBoxInt', javaType: 'Integer', needsKeyHoist: !simple };
    }
    if (kt === 'Long') {
        return { mode: 'listBoxLong', javaType: 'Long', needsKeyHoist: !simple };
    }
    return null;
}

interface SafeShapePlan {
    method: SafeShapeMethod;
    recvExpr: IRExpr;
    keyExpr: IRExpr;
    defExpr: IRExpr | undefined;
    recv: ReceiverInfo;
    key: KeyPlan;
    needsRecvHoist: boolean;
}

function analyzeSafeShape(ctx: JavaPrintContext, e: MethodCallExpr): SafeShapePlan | null {
    if (e.receiver.kind !== 'thisRef') return null;
    if (!isSafeShapeMethod(e.method)) return null;
    if (ctx.currentMethod?.name === e.method) return null;
    if (ctx.ownMethods.has(e.method) && !ctx.isBaseExchange) return null;
    if (e.args.length !== 2 && e.args.length !== 3) return null;
    if (isCachedCurrenciesSafeDict(e)) return null;

    const recvExpr = unwrapSafeReceiver(e.args[0]);
    const keyExpr = e.args[1];
    const defExpr = e.args.length === 3 ? e.args[2] : undefined;

    if (!isPureDefaultExpr(ctx, defExpr, e.method === 'safeList')) return null;

    const recvType = exprJavaType(ctx, recvExpr);
    const recv = classifyReceiver(recvType);
    if (!recv) return null;

    const key = classifyKey(ctx, recv, keyExpr);
    if (!key) return null;

    if (defExpr) {
        const defU = unwrapParen(defExpr);
        if (defU.kind !== 'nullLit') {
            if (e.method === 'safeBool') {
                if (defU.kind !== 'boolLit') {
                    const dt = exprJavaType(ctx, defU);
                    if (dt !== 'Boolean' && dt !== 'boolean') return null;
                }
            } else if (e.method === 'safeDict') {
                if (defU.kind !== 'dictLit') {
                    const dt = exprJavaType(ctx, defU);
                    if (!MAP_SUBTYPE_CLASSES.has(dt)) return null;
                }
            } else if (e.method === 'safeList') {
                if (defU.kind !== 'arrayLit') {
                    const dt = exprJavaType(ctx, defU);
                    if (!dt.startsWith('List<')) return null;
                }
            }
        }
    }

    // Single-evaluation & eager-evaluation gates:
    // - Object receiver appears ONCE in `recv instanceof Map<?, ?> _m`.
    // - Map / List receiver appears multiple times (null check + .get / .size).
    // - Non-pure/non-simple key must be evaluated eagerly before receiver short-circuiting
    //   (and once), which requires prelude hoisting.
    const recvRepeatable = isSimpleRepeatableReceiver(ctx, recvExpr);
    const recvAppearsMultipleTimes = recv.category !== 'object';
    const needsRecvHoist = !recvRepeatable && (recvAppearsMultipleTimes || key.needsKeyHoist);
    const needsPrelude = needsRecvHoist || key.needsKeyHoist;
    if (needsPrelude && ctx.inConditionalExpr) return null;

    return {
        method: e.method,
        recvExpr,
        keyExpr,
        defExpr,
        recv,
        key,
        needsRecvHoist,
    };
}

export function canLowerSafeShape(ctx: JavaPrintContext, e: IRExpr): boolean {
    const u = unwrapParen(e);
    if (u.kind !== 'methodCall') return false;
    return analyzeSafeShape(ctx, u) !== null;
}

/**
 * Returns the exact static Java type produced when `e` is natively lowered,
 * or `null` if `e` will not be lowered natively.
 */
export function nativeSafeShapeType(ctx: JavaPrintContext, e: MethodCallExpr): string | null {
    const plan = analyzeSafeShape(ctx, e);
    if (!plan) return null;
    if (plan.method === 'safeBool') {
        const defU = plan.defExpr ? unwrapParen(plan.defExpr) : undefined;
        if (defU?.kind === 'boolLit') return 'boolean';
        return 'Boolean';
    }
    if (plan.method === 'safeDict') return 'Map<String, Object>';
    if (plan.method === 'safeList') return 'List<Object>';
    return null;
}

interface PreparedLookup {
    /** Positive guards that guarantee lookupExpr is safe (and in scope for any pattern var). */
    posGuards: string[];
    /** Negative short-circuit guards (disjunction) for safeBool(..., true). */
    negGuards: string[];
    /** Single lookup expression returning Object (safe for any instanceof pattern). */
    lookupExpr: string;
}

function prepareLookup(
    ctx: JavaPrintContext,
    plan: SafeShapePlan,
    printStmtList?: PrintStmtListFn,
): PreparedLookup {
    // 1. Evaluate receiver first (left-to-right order).
    let recvCode = printExpr(ctx, plan.recvExpr, printStmtList);
    if (plan.needsRecvHoist) {
        const rTmp = ctx.freshTemp('_r');
        ctx.registerTypeImports(plan.recv.javaType);
        ctx.emitPrelude(`${plan.recv.javaType} ${rTmp} = ${recvCode};`);
        recvCode = rTmp;
    }
    const recvAtom = wrapAtom(recvCode);

    // 2. Evaluate key second (eager & single-eval when hoisted).
    let keyCode = '';
    if (plan.key.mode !== 'mapStrLit' && plan.key.mode !== 'listConst') {
        keyCode = printExpr(ctx, plan.keyExpr, printStmtList);
        if (plan.key.needsKeyHoist) {
            const kTmp = ctx.freshTemp('_k');
            ctx.registerTypeImports(plan.key.javaType);
            ctx.emitPrelude(`${plan.key.javaType} ${kTmp} = ${keyCode};`);
            keyCode = kTmp;
        }
    }
    const keyAtom = keyCode ? wrapAtom(keyCode) : '';

    // 3. Build Map / Object / List guards & lookup expression.
    if (plan.recv.category === 'map' || plan.recv.category === 'object') {
        let mapRef: string;
        const posGuards: string[] = [];
        const negGuards: string[] = [];

        if (plan.recv.category === 'object') {
            ctx.addImport('java.util.Map');
            const mVar = ctx.freshTemp('_m');
            posGuards.push(`${recvAtom} instanceof Map<?, ?> ${mVar}`);
            negGuards.push(`!(${recvAtom} instanceof Map<?, ?> ${mVar})`);
            mapRef = mVar;
        } else {
            posGuards.push(`${recvAtom} != null`);
            negGuards.push(`${recvAtom} == null`);
            if (plan.recv.needsRawCast) {
                ctx.addImport('java.util.Map');
                mapRef = `((Map<?, ?>) ${recvAtom})`;
            } else {
                mapRef = recvAtom;
            }
        }

        let getArg: string;
        switch (plan.key.mode) {
        case 'mapStrLit':
            getArg = escapeJavaString(plan.key.strLitValue!);
            break;
        case 'mapString':
            posGuards.push(`${keyAtom} != null`);
            negGuards.push(`${keyAtom} == null`);
            getArg = keyCode;
            break;
        case 'mapPrimToStr':
            getArg = `String.valueOf(${keyCode})`;
            break;
        case 'mapObjToStr':
            posGuards.push(`${keyAtom} != null`);
            negGuards.push(`${keyAtom} == null`);
            getArg = `String.valueOf(${keyCode})`;
            break;
        default:
            throw new Error(`Unexpected map key mode: ${plan.key.mode}`);
        }

        const finalGetArg = plan.recv.needsObjectKeyCast ? `(Object) ${wrapAtom(getArg)}` : getArg;
        return {
            posGuards,
            negGuards,
            lookupExpr: `${mapRef}.get(${finalGetArg})`,
        };
    }

    // plan.recv.category === 'list'
    const posGuards: string[] = [`${recvAtom} != null`];
    const negGuards: string[] = [`${recvAtom} == null`];
    let idxExpr: string;
    switch (plan.key.mode) {
    case 'listConst': {
        const n = plan.key.constInt!;
        posGuards.push(`${n} < ${recvAtom}.size()`);
        negGuards.push(`${n} >= ${recvAtom}.size()`);
        idxExpr = String(n);
        break;
    }
    case 'listInt':
        posGuards.push(`${keyAtom} >= 0`, `${keyAtom} < ${recvAtom}.size()`);
        negGuards.push(`${keyAtom} < 0`, `${keyAtom} >= ${recvAtom}.size()`);
        idxExpr = keyCode;
        break;
    case 'listLong':
        posGuards.push(`${keyAtom} >= 0L`, `${keyAtom} < ${recvAtom}.size()`);
        negGuards.push(`${keyAtom} < 0L`, `${keyAtom} >= ${recvAtom}.size()`);
        idxExpr = `(int) ${keyAtom}`;
        break;
    case 'listBoxInt':
        posGuards.push(`${keyAtom} != null`, `${keyAtom}.intValue() >= 0`, `${keyAtom}.intValue() < ${recvAtom}.size()`);
        negGuards.push(`${keyAtom} == null`, `${keyAtom}.intValue() < 0`, `${keyAtom}.intValue() >= ${recvAtom}.size()`);
        idxExpr = `${keyAtom}.intValue()`;
        break;
    case 'listBoxLong':
        posGuards.push(`${keyAtom} != null`, `${keyAtom}.longValue() >= 0L`, `${keyAtom}.longValue() < ${recvAtom}.size()`);
        negGuards.push(`${keyAtom} == null`, `${keyAtom}.longValue() < 0L`, `${keyAtom}.longValue() >= ${recvAtom}.size()`);
        idxExpr = `${keyAtom}.intValue()`;
        break;
    default:
        throw new Error(`Unexpected list key mode: ${plan.key.mode}`);
    }
    let listLookupRef = recvAtom;
    if (plan.recv.needsRawCast) {
        ctx.addImport('java.util.List');
        listLookupRef = `((List<?>) ${recvAtom})`;
    }
    return {
        posGuards,
        negGuards,
        lookupExpr: `${listLookupRef}.get(${idxExpr})`,
    };
}

function emitSafeBoolFalse(ctx: JavaPrintContext, plan: SafeShapePlan, printStmtList?: PrintStmtListFn): string {
    const { posGuards, lookupExpr } = prepareLookup(ctx, plan, printStmtList);
    return `(${posGuards.join(' && ')} && Boolean.TRUE.equals(${lookupExpr}))`;
}

function emitSafeBoolTrue(ctx: JavaPrintContext, plan: SafeShapePlan, printStmtList?: PrintStmtListFn): string {
    const { negGuards, lookupExpr } = prepareLookup(ctx, plan, printStmtList);
    if (plan.recv.category === 'object' && negGuards.length > 1) {
        // Keep pattern variable in scope across remaining disjuncts explicitly.
        return `(${negGuards[0]} || (${negGuards.slice(1).join(' || ')} || !Boolean.FALSE.equals(${lookupExpr})))`;
    }
    return `(${negGuards.join(' || ')} || !Boolean.FALSE.equals(${lookupExpr}))`;
}

/**
 * Condition-position lowering for this.safeBool / safeDict / safeList.
 * Returns null when not eligible so printCondition falls back cleanly.
 */
export function printSafeShapeCondition(
    ctx: JavaPrintContext,
    e: IRExpr,
    printStmtList?: PrintStmtListFn,
): string | null {
    const u = unwrapParen(e);
    if (u.kind !== 'methodCall') return null;
    const plan = analyzeSafeShape(ctx, u);
    if (!plan) return null;
    const defU = plan.defExpr ? unwrapParen(plan.defExpr) : undefined;
    if (plan.method === 'safeBool') {
        // Boolean.TRUE.equals(safeBool(m, k, null)) === safeBool(m, k, false)
        if (!defU || defU.kind === 'nullLit' || (defU.kind === 'boolLit' && !defU.value)) {
            return emitSafeBoolFalse(ctx, plan, printStmtList);
        }
        if (defU.kind === 'boolLit' && defU.value) {
            return emitSafeBoolTrue(ctx, plan, printStmtList);
        }
        return null;
    }
    // Truthiness of safeDict(m, k) / safeList(m, k) with null/omitted default is != null.
    if (!defU || defU.kind === 'nullLit') {
        const { posGuards, lookupExpr } = prepareLookup(ctx, plan, printStmtList);
        if (plan.method === 'safeDict') {
            ctx.addImport('java.util.Map');
            return `(${posGuards.join(' && ')} && ${lookupExpr} instanceof Map<?, ?>)`;
        }
        ctx.addImport('java.util.List');
        return `(${posGuards.join(' && ')} && ${lookupExpr} instanceof List<?>)`;
    }
    return null;
}

/**
 * Null-comparison lowering for `this.safeBool/safeDict/safeList(m, k) == null` / `!= null`
 * (when default is omitted or nullLit): emits zero ternaries and zero casts.
 */
export function printSafeShapeNullCompare(
    ctx: JavaPrintContext,
    e: IRExpr,
    isEq: boolean,
    printStmtList?: PrintStmtListFn,
): string | null {
    const u = unwrapParen(e);
    if (u.kind !== 'methodCall') return null;
    const plan = analyzeSafeShape(ctx, u);
    if (!plan) return null;
    const defU = plan.defExpr ? unwrapParen(plan.defExpr) : undefined;
    if (defU && defU.kind !== 'nullLit') return null;
    const { posGuards, lookupExpr } = prepareLookup(ctx, plan, printStmtList);
    let targetType: string;
    if (plan.method === 'safeBool') {
        targetType = 'Boolean';
    } else if (plan.method === 'safeDict') {
        ctx.addImport('java.util.Map');
        targetType = 'Map<?, ?>';
    } else {
        ctx.addImport('java.util.List');
        targetType = 'List<?>';
    }
    const present = `(${posGuards.join(' && ')} && ${lookupExpr} instanceof ${targetType})`;
    return isEq ? `!${present}` : present;
}

/**
 * Lower this.safeBool / this.safeDict / this.safeList to native Java.
 * Returns null when not eligible so printMethodCall falls back to runtime.
 */
export function printNativeSafeShape(
    ctx: JavaPrintContext,
    e: MethodCallExpr,
    printStmtList?: PrintStmtListFn,
    listTargetType?: string,
): string | null {
    const plan = analyzeSafeShape(ctx, e);
    if (!plan) return null;
    const defU = plan.defExpr ? unwrapParen(plan.defExpr) : undefined;

    if (plan.method === 'safeBool') {
        if (defU?.kind === 'boolLit') {
            return defU.value
                ? emitSafeBoolTrue(ctx, plan, printStmtList)
                : emitSafeBoolFalse(ctx, plan, printStmtList);
        }
        const { posGuards, lookupExpr } = prepareLookup(ctx, plan, printStmtList);
        const bVar = ctx.freshTemp('_b');
        let defCode = 'null';
        if (defU && defU.kind !== 'nullLit') {
            ctx.enterConditional();
            const rawDef = printExpr(ctx, defU, printStmtList);
            const dt = exprJavaType(ctx, defU);
            ctx.exitConditional();
            defCode = dt === 'boolean' ? `Boolean.valueOf(${rawDef})` : rawDef;
        }
        return `(${posGuards.join(' && ')} && ${lookupExpr} instanceof Boolean ${bVar} ? ${bVar} : ${defCode})`;
    }

    if (plan.method === 'safeDict') {
        ctx.addImport('java.util.Map');
        const { posGuards, lookupExpr } = prepareLookup(ctx, plan, printStmtList);
        const dVar = ctx.freshTemp('_d');
        let defCode = 'null';
        if (defU && defU.kind !== 'nullLit') {
            if (defU.kind === 'dictLit') {
                ctx.addImport('java.util.HashMap');
                defCode = 'new HashMap<String, Object>()';
            } else {
                ctx.enterConditional();
                defCode = printExpr(ctx, defU, printStmtList);
                ctx.exitConditional();
            }
        }
        return `(${posGuards.join(' && ')} && ${lookupExpr} instanceof Map<?, ?> ${dVar} ? (Map<String, Object>) ${dVar} : ${defCode})`;
    }

    // plan.method === 'safeList'
    const resType = (listTargetType && listTargetType.startsWith('List<') && listTargetType.endsWith('>'))
        ? listTargetType
        : 'List<Object>';
    ctx.addImport('java.util.List');
    ctx.registerTypeImports(resType);
    const { posGuards, lookupExpr } = prepareLookup(ctx, plan, printStmtList);
    const lVar = ctx.freshTemp('_l');
    const matchedExpr = resType === 'List<?>' ? lVar : `(${resType}) ${lVar}`;
    let defCode = 'null';
    if (defU && defU.kind !== 'nullLit') {
        if (defU.kind === 'arrayLit') {
            ctx.addImport('java.util.ArrayList');
            const elemT = resType === 'List<?>' ? 'Object' : resType.slice('List<'.length, -1);
            if (defU.elements.length === 0) {
                defCode = `new ArrayList<${elemT}>()`;
            } else {
                ctx.addImport('java.util.Arrays');
                ctx.enterConditional();
                const items = defU.elements.map((el) => {
                    const eu = unwrapParen(el.expr);
                    if (defU.elements.length === 1 && eu.kind === 'nullLit') {
                        return `(${elemT}) null`;
                    }
                    if (elemT === 'CompletableFuture<?>') {
                        return printExpr(ctx, el.expr, printStmtList);
                    }
                    return coerceExpr(ctx, el.expr, elemT, printStmtList);
                });
                ctx.exitConditional();
                const asList = elemT === 'CompletableFuture<?>' ? 'Arrays.<CompletableFuture<?>>asList' : 'Arrays.asList';
                defCode = `new ArrayList<${elemT}>(${asList}(${items.join(', ')}))`;
            }
        } else {
            ctx.enterConditional();
            const rawDef = printExpr(ctx, defU, printStmtList);
            const dt = exprJavaType(ctx, defU);
            ctx.exitConditional();
            if (dt === resType || resType === 'List<?>') {
                defCode = rawDef;
            } else {
                defCode = `(${resType}) (List<?>) ${wrapAtom(rawDef)}`;
            }
        }
    }
    return `(${posGuards.join(' && ')} && ${lookupExpr} instanceof List<?> ${lVar} ? ${matchedExpr} : ${defCode})`;
}
