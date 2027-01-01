// Pure exhaustive-switch Java statement printer for the Typed IR.
// Uses assertNever on IRStmt. ZERO Helpers.* calls, ZERO pasted private helper methods.

import {
    assertNever,
    unwrapNullable,
    type IRExpr,
    type IRStmt,
    type IRType,
} from '../../types.js';
import { someIRNode } from '../../walk.js';
import type { JavaPrintContext } from './context.js';
import { returnKind } from './usage.js';
import {
    MAP_SUBTYPE_CLASSES,
    boxedJavaType,
    coerceExpr,
    coerceMapKey,
    exprJavaType,
    extractMapValueType,
    isIntegralJavaType,
    isNumericJavaType,
    isSimpleRepeatable,
    printCondition,
    printExpr,
    printSpawnCall,
    printTypedEq,
    printWatchJoin,
} from './expr.js';
import {
    ALL_TYPED_MAP_CLASSES,
    JAVA_WS_CACHE_CLASSES,
    UNIFIED_TYPED_MAP_CLASSES,
    capitalizeJava,
    escapeJavaString,
    javaTypeOf,
    parsePairTypeArgs,
} from './types.js';

const CLIENT_FINAL_MAP_FIELDS = new Set(['subscriptions', 'futures', 'rejections']);

function isThisZeroArgCall(s: IRStmt, methodName: string): boolean {
    return s.kind === 'exprStmt'
        && s.expr.kind === 'methodCall'
        && s.expr.receiver.kind === 'thisRef'
        && s.expr.method === methodName
        && s.expr.args.length === 0;
}

function exprReferencesVar(e: IRExpr | undefined, name: string): boolean {
    return e ? someIRNode(e, (n) => n.kind === 'varRef' && n.name === name) : false;
}

function stmtListReferencesVar(stmts: readonly IRStmt[], name: string): boolean {
    return someIRNode(stmts, (n) => n.kind === 'varRef' && n.name === name);
}

function unwrapParen(e: IRExpr): IRExpr {
    let cur = e;
    while (cur.kind === 'paren') cur = cur.expr;
    return cur;
}

function isThisOptionsExpr(e: IRExpr): boolean {
    const u = unwrapParen(e);
    return u.kind === 'propGet' && u.target.kind === 'thisRef' && u.prop === 'options';
}

function isOptionsRef(e: IRExpr, aliasName: string | undefined): boolean {
    const u = unwrapParen(e);
    if (isThisOptionsExpr(u)) return true;
    return aliasName !== undefined && u.kind === 'varRef' && u.name === aliasName;
}

function extractSafeIntCounterRead(e: IRExpr, aliasName: string | undefined): string | null {
    const u = unwrapParen(e);
    if (u.kind !== 'methodCall' || u.receiver.kind !== 'thisRef' || u.method !== 'safeInteger') return null;
    if (u.args.length !== 3) return null;
    if (!isOptionsRef(u.args[0], aliasName)) return null;
    const keyArg = unwrapParen(u.args[1]);
    if (keyArg.kind !== 'strLit') return null;
    const defArg = unwrapParen(u.args[2]);
    if (defArg.kind !== 'intLit' || Math.trunc(defArg.value) !== 0) return null;
    return keyArg.value;
}

interface LockIdCounterMatch {
    varName: string;
    key: string;
    step: number;
}

/**
 * Recognize owner-serialized options counter RMW spans inside `this.lockId(); ...; this.unlockId();`
 * and lower them to a single `BaseExchange.nextCounter(key, step)` call with zero monitors.
 */
function matchLockIdCounterSpan(inner: IRStmt[]): LockIdCounterMatch | null {
    const stmts = inner.filter((st) => st.kind !== 'commentStmt');
    let idx = 0;
    let aliasName: string | undefined;

    // Optional: const options = this.options;
    if (idx < stmts.length) {
        const st = stmts[idx];
        if (st.kind === 'varDecl' && st.init && isThisOptionsExpr(st.init)) {
            aliasName = st.name;
            idx++;
        }
    }

    // Optional: const prev = this.safeInteger(options, 'K', 0);
    let prevName: string | undefined;
    let prevKey: string | undefined;
    if (idx < stmts.length) {
        const st = stmts[idx];
        if (st.kind === 'varDecl' && st.init) {
            const k = extractSafeIntCounterRead(st.init, aliasName);
            if (k !== null) {
                prevName = st.name;
                prevKey = k;
                idx++;
            }
        }
    }

    // Required: const next = this.sum(prev, step) or prev + step;
    if (idx >= stmts.length) return null;
    const nextStmt = stmts[idx];
    if (nextStmt.kind !== 'varDecl' || !nextStmt.init) return null;
    const nextInit = unwrapParen(nextStmt.init);
    let lhsExpr: IRExpr | undefined;
    let rhsExpr: IRExpr | undefined;
    if (nextInit.kind === 'methodCall' && nextInit.receiver.kind === 'thisRef' && nextInit.method === 'sum' && nextInit.args.length === 2) {
        lhsExpr = nextInit.args[0];
        rhsExpr = nextInit.args[1];
    } else if (nextInit.kind === 'numAdd') {
        lhsExpr = nextInit.left;
        rhsExpr = nextInit.right;
    } else {
        return null;
    }
    const stepExpr = unwrapParen(rhsExpr);
    if (stepExpr.kind !== 'intLit') return null;
    const step = Math.trunc(stepExpr.value);

    let key: string | undefined;
    const lhsU = unwrapParen(lhsExpr);
    if (prevName !== undefined && lhsU.kind === 'varRef' && lhsU.name === prevName) {
        key = prevKey;
    } else {
        const inlineKey = extractSafeIntCounterRead(lhsU, aliasName);
        if (inlineKey !== null) key = inlineKey;
    }
    if (key === undefined) return null;
    idx++;

    // Required: options[key] = next;
    if (idx >= stmts.length) return null;
    const writeStmt = stmts[idx];
    let writeOk = false;
    if (writeStmt.kind === 'assign' && writeStmt.target.kind === 'dictGet') {
        const wKey = unwrapParen(writeStmt.target.key);
        const wVal = unwrapParen(writeStmt.value);
        writeOk = isOptionsRef(writeStmt.target.target, aliasName)
            && wKey.kind === 'strLit' && wKey.value === key
            && wVal.kind === 'varRef' && wVal.name === nextStmt.name;
    } else if (writeStmt.kind === 'exprStmt' && writeStmt.expr.kind === 'dictSet') {
        const wKey = unwrapParen(writeStmt.expr.key);
        const wVal = unwrapParen(writeStmt.expr.value);
        writeOk = isOptionsRef(writeStmt.expr.target, aliasName)
            && wKey.kind === 'strLit' && wKey.value === key
            && wVal.kind === 'varRef' && wVal.name === nextStmt.name;
    }
    if (!writeOk) return null;
    idx++;

    // Optional: this.options = options;
    if (idx < stmts.length && aliasName !== undefined) {
        const wb = stmts[idx];
        let wbOk = false;
        if (wb.kind === 'assign' && isThisOptionsExpr(wb.target)) {
            const v = unwrapParen(wb.value);
            wbOk = v.kind === 'varRef' && v.name === aliasName;
        } else if (wb.kind === 'exprStmt' && wb.expr.kind === 'propSet' && wb.expr.target.kind === 'thisRef' && wb.expr.prop === 'options') {
            const v = unwrapParen(wb.expr.value);
            wbOk = v.kind === 'varRef' && v.name === aliasName;
        }
        if (wbOk) idx++;
    }

    if (idx !== stmts.length) return null;
    return { varName: nextStmt.name, key, step };
}

function flushPrelude(prelude: string[], ind: string, out: string[]): void {
    for (const line of prelude) {
        out.push(`${ind}${line}`);
    }
}

export function printStmtList(ctx: JavaPrintContext, stmts: IRStmt[], level: number): string[] {
    const out: string[] = [];
    const ind = ctx.ind(level);
    const printBody = (body: IRStmt[], lvl: number) => printStmtList(ctx, body, lvl);
    for (let i = 0; i < stmts.length; i++) {
        const s = stmts[i];
        if (isThisZeroArgCall(s, 'lockId')) {
            let unlockIdx = -1;
            for (let j = i + 1; j < stmts.length; j++) {
                if (isThisZeroArgCall(stmts[j], 'unlockId')) {
                    unlockIdx = j;
                    break;
                }
            }
            if (unlockIdx !== -1) {
                const inner = stmts.slice(i + 1, unlockIdx);
                const after = stmts.slice(unlockIdx + 1);
                const counterMatch = matchLockIdCounterSpan(inner);
                if (counterMatch) {
                    const binding = ctx.declareVar(counterMatch.varName, 'Long', { kind: 'int' });
                    out.push(`${ind}Long ${binding.javaName} = ${ctx.thisRefExpr()}.nextCounter(${escapeJavaString(counterMatch.key)}, ${counterMatch.step}L);`);
                    i = unlockIdx;
                    continue;
                }
                const hoisted = new Set<string>();
                for (const st of inner) {
                    if (st.kind === 'varDecl' && stmtListReferencesVar(after, st.name)) {
                        const jType = resolveVarDeclJavaType(ctx, st.varType, st.rawTypeName, st.init, st.name, st.isConst);
                        const binding = ctx.declareVar(st.name, jType, st.varType);
                        out.push(`${ind}${jType} ${binding.javaName} = ${defaultZeroForType(jType)};`);
                        hoisted.add(st.name);
                    }
                }
                out.push(`${ind}synchronized (this) {`);
                ctx.pushScope();
                for (const st of inner) {
                    if (st.kind === 'varDecl' && hoisted.has(st.name)) {
                        const binding = ctx.lookupVar(st.name)!;
                        ctx.pushPreludeFrame();
                        const initStr = st.init !== undefined
                            ? coerceExpr(ctx, st.init, binding.javaType, printBody)
                            : defaultZeroForType(binding.javaType);
                        flushPrelude(ctx.popPreludeFrame(), ctx.ind(level + 1), out);
                        out.push(`${ctx.ind(level + 1)}${binding.javaName} = ${initStr};`);
                    } else {
                        out.push(...printStmt(ctx, st, level + 1));
                    }
                }
                ctx.popScope();
                out.push(`${ind}}`);
                i = unlockIdx;
                continue;
            }
        }
        out.push(...printStmt(ctx, s, level, stmts[i + 1]));
    }
    return out;
}

export function definitelyExits(stmts: IRStmt[]): boolean {
    for (const s of stmts) {
        switch (s.kind) {
        case 'returnStmt':
        case 'throwStmt':
            return true;
        case 'ifStmt':
            if (s.elseBody && definitelyExits(s.thenBody) && definitelyExits(s.elseBody)) {
                return true;
            }
            break;
        case 'blockStmt':
            if (definitelyExits(s.body)) return true;
            break;
        case 'tryStmt':
            if (s.finallyBody && definitelyExits(s.finallyBody)) return true;
            if (s.catchBody && definitelyExits(s.tryBody) && definitelyExits(s.catchBody)) return true;
            break;
        default:
            break;
        }
    }
    return false;
}

function commonLocalType(types: Set<string>): string {
    if (types.size === 1) return [...types][0];
    const all = [...types];
    if (all.every(isIntegralJavaType)) return 'Long';
    if (all.every(isNumericJavaType)) return 'Number';
    if (all.every(t => MAP_SUBTYPE_CLASSES.has(t))) return 'Map<String, Object>';
    if (all.every(t => t.startsWith('List<') || t.startsWith('Pair<'))) return 'List<Object>';
    if (all.every(t => t.startsWith('io.github.ccxt.ws.ArrayCache'))) return 'io.github.ccxt.ws.ArrayCache';
    return 'Object';
}

function isDynamicRead(init: IRExpr): boolean {
    const e = unwrapParen(init);
    if (e.kind === 'ternary') return (e.thenExpr.kind === 'nullLit' || isDynamicRead(e.thenExpr))
        && (e.elseExpr.kind === 'nullLit' || isDynamicRead(e.elseExpr));
    return e.kind === 'dictGet' || e.kind === 'arrGet' || e.kind === 'jsonParse' || e.kind === 'awaitExpr'
        || (e.kind === 'methodCall' && e.receiver.kind === 'thisRef' && /^(?:safeValue[2N]?|parseJson|handleOption)$/.test(e.method));
}

// Keep the runtime method signature (often Object) separate from the type we can
// bind at a declaration. coerceExpr emits the one cast at the read boundary.
function localProducerType(ctx: JavaPrintContext, init: IRExpr): string {
    const e = unwrapParen(init);
    if (e.kind === 'methodCall' && e.receiver.kind === 'thisRef') {
        if (e.method === 'filterByArray' || e.method === 'filterOutByArray') {
            const indexed = e.args[3];
            if (!indexed || indexed.kind === 'nullLit') return 'Map<String, Object>';
            if (indexed.kind === 'boolLit') return indexed.value ? 'Map<String, Object>' : 'List<Object>';
        }
        if (e.method === 'handleOption') {
            const def = e.args[2];
            switch (def?.kind) {
            case 'arrayLit': return 'List<Object>';
            case 'dictLit': case 'boolLit': case 'strLit': case 'intLit': case 'floatLit': return boxedJavaType(exprJavaType(ctx, def));
            }
        }
    }
    const src = boxedJavaType(exprJavaType(ctx, e));
    return src === 'void' || src === 'null' ? 'Object' : src;
}

function compatibleCheck(type: string, check: string): boolean {
    switch (check) {
    case 'isDict': return type.startsWith('Map<') || MAP_SUBTYPE_CLASSES.has(type);
    case 'isArray': return type.startsWith('List<') || type.startsWith('Pair<') || type.startsWith('io.github.ccxt.ws.ArrayCache');
    case 'isString': return type === 'String';
    case 'isBool': return type === 'Boolean';
    case 'isNumber': return isNumericJavaType(type);
    default: return false;
    }
}

function resolveVarDeclJavaType(ctx: JavaPrintContext, varType: IRType, rawTypeName: string | undefined, init?: IRExpr, varName?: string, isConst?: boolean): string {
    if (init) {
        if (init.kind === 'methodCall' && init.receiver.kind === 'thisRef') {
            if (init.method === 'orderBook') return 'io.github.ccxt.ws.WsOrderBook';
            if (init.method === 'client') return 'Client';
            if (init.method === 'modPow') {
                ctx.addImport('java.math.BigInteger');
                return 'BigInteger';
            }
            if (init.method === 'convertToBigInt') {
                return (init.args.length === 1 && exprJavaType(ctx, init.args[0]) === 'String') ? 'String' : 'Object';
            }
            if (init.method === 'spawn') return 'io.github.ccxt.ws.Future';
            if (init.method === 'safeValue' && init.args.length === 2 && (!rawTypeName || rawTypeName === 'any')) {
                const valType = extractMapValueType(exprJavaType(ctx, init.args[0]));
                if (valType && valType !== 'Object') return valType;
            }
            if (init.method === 'omit' && exprJavaType(ctx, init) === 'Object') {
                // omit preserves a list body rather than returning a dictionary.
                if (ctx.currentMethod?.name === 'sign' && ctx.hasListRequestBody) return 'Object';
                if (unwrapNullable(varType).kind !== 'dict' && rawTypeName !== 'Dict') return 'Object';
            }
            const own = ctx.ownMethods.get(init.method);
            if (own && own.publicReturnType === 'Object' && unwrapNullable(varType).kind === 'int' && !rawTypeName) {
                return 'Object';
            }
        }
        if (init.kind === 'methodCall' && exprJavaType(ctx, init.receiver) === 'Client' && (init.method === 'future' || init.method === 'reusableFuture')) {
            return 'io.github.ccxt.ws.Future';
        }
        if (init.kind === 'newExpr' && JAVA_WS_CACHE_CLASSES.has(init.className)) {
            return javaTypeOf({ kind: 'class', name: init.className });
        }
        if (init.kind === 'newExpr' && init.className === 'Precise') {
            return 'Precise';
        }
        if (init.kind === 'newExpr' && !init.targetExpr) {
            // Some exceptions (InvalidNonce, BadRequest, ...) lower as structural types.
            if (ctx.mod.metadata.referencedErrors.includes(init.className)) return exprJavaType(ctx, init);
            const restImp = ctx.mod.metadata.restExchangeImports?.find((r) => r.localName === init.className);
            if (restImp) return `io.github.ccxt.exchanges.${capitalizeJava(restImp.exchangeId)}`;
        }
    }
    let base = ctx.localVarJavaType(varType, rawTypeName, init);
    const empty = !init || init.kind === 'nullLit';
    const assignments = varName && !isConst ? ctx.assignedTypes(varName) : undefined;
    const writes = assignments?.types;
    const assigned = assignments?.kinds;
    // Preserve List<CompletableFuture<?>> for Promise.all accumulators populated exclusively
    // with CompletableFuture expressions so Promise.all avoids materializing a staging list.
    if (
        varName
        && ctx.promiseAllVars.has(varName)
        && (ctx.varDeclCounts.get(varName) ?? 0) === 1
        && (!writes || writes.size === 0)
        && !ctx.varMutatedAsArray.has(varName)
        && !ctx.varPassedToCall.has(varName)
        && init
    ) {
        const initU = unwrapParen(init);
        if (initU.kind === 'arrayLit' && !initU.elements.some((el) => el.spread)) {
            const pushes = ctx.varPushes.get(varName) ?? [];
            const isCfExpr = (item: IRExpr): boolean => {
                const it = exprJavaType(ctx, item);
                if (it.startsWith('CompletableFuture<')) return true;
                return item.kind === 'varRef' && !ctx.lookupVar(item.name) && item.type.kind === 'promise';
            };
            if (
                (initU.elements.length > 0 || pushes.length > 0)
                && initU.elements.every((el) => isCfExpr(el.expr))
                && pushes.every((item) => isCfExpr(item))
            ) {
                ctx.addImport('java.util.List');
                ctx.addImport('java.util.concurrent.CompletableFuture');
                return 'List<CompletableFuture<?>>';
            }
        }
    }
    // Preserve Pair<A, B> on non-destructured tuple locals when never reassigned or mutated.
    if (
        base === 'List<Object>'
        && init
        && (!writes || writes.size === 0)
        && (!varName || ((ctx.varDeclCounts.get(varName) ?? 0) <= 1 && !ctx.varMutatedAsArray.has(varName)))
    ) {
        const initT = exprJavaType(ctx, init);
        if (initT.startsWith('Pair<') && !ctx.varPushes.get(varName ?? '')?.length) {
            ctx.registerTypeImports(initT);
            return initT;
        }
    }
    // A TS dictionary annotation does not constrain a polymorphic JSON response or fallback.
    if (base === 'Map<String, Object>' && (!empty && exprJavaType(ctx, init) === 'Object' || writes?.has('Object'))
        && (!varName || !ctx.localUsage.get(varName)?.has(base))) return 'Object';
    // A TS Dict annotation can also describe an API payload whose Java signature
    // is a list. Follow the actual write set rather than casting a list to Map.
    if (empty && writes?.size && (base === 'Map<String, Object>' || base === 'List<Object>') && !writes.has('Object')) {
        base = commonLocalType(writes);
    }
    if (base === 'Object') {
        const candidate = empty ? undefined : localProducerType(ctx, init);
        const inferred = new Set(writes);
        if (candidate) inferred.add(candidate);
        const uses = varName ? ctx.localUsage.get(varName) : undefined;
        if (inferred.size === 0 || inferred.has('Object')) {
            // A dynamic read can be narrowed at its source if all consumers agree.
            // A later consumer doesn't constrain an overwritten initial value, nor
            // does it rule out an explicit union (e.g. Dict | List API payloads).
            if (unwrapNullable(varType).kind === 'union') return 'Object';
            if (!empty && writes?.size && writes.has('Object')) return 'Object';
            if (uses?.size !== 1 || (!empty && !isDynamicRead(init))) return 'Object';
            inferred.delete('Object');
            inferred.add([...uses][0]);
            if (!empty) {
                const u = unwrapParen(init);
                if (u.kind === 'methodCall' && u.receiver.kind === 'thisRef' && /^safeValue[2N]?$/.test(u.method)) {
                    const def = u.args[u.method === 'safeValue2' ? 3 : 2];
                    if (def && def.kind !== 'nullLit') inferred.add(localProducerType(ctx, def));
                }
            }
        }
        base = commonLocalType(inferred);
    }
    if (!isConst && varName) {
        if (assigned && assigned.size > 0) {
            if (base === 'Map<String, Object>' && (assigned.has('array') || assigned.has('string') || assigned.has('bool') || assigned.has('int') || assigned.has('float'))) {
                return 'Object';
            }
            if ((base === 'List<Object>' || base === 'List<String>') && (assigned.has('dict') || assigned.has('string') || assigned.has('bool') || assigned.has('int') || assigned.has('float'))) {
                return 'Object';
            }
            if (base === 'String' && (assigned.has('dict') || assigned.has('array') || assigned.has('bool') || assigned.has('int') || assigned.has('float'))) {
                return 'Object';
            }
            if (base === 'Boolean' && (assigned.has('dict') || assigned.has('array') || assigned.has('string') || assigned.has('int') || assigned.has('float'))) {
                return 'Object';
            }
            if (base === 'Long') {
                if (assigned.has('dict') || assigned.has('array') || assigned.has('string') || assigned.has('bool')) return 'Object';
                if (!rawTypeName && assigned.has('float')) return 'Number';
            }
            if (base === 'Double' && (assigned.has('dict') || assigned.has('array') || assigned.has('string') || assigned.has('bool'))) {
                return 'Object';
            }
        }
    }
    const checks = varName ? ctx.typeCheckedVars.get(varName) : undefined;
    if (checks && [...checks].some(check => !compatibleCheck(base, check))
        && (!rawTypeName || base !== javaTypeOf(varType, rawTypeName))
        && (!init || (init.kind !== 'dictLit' && init.kind !== 'arrayLit' && init.kind !== 'strLit'))) return 'Object';
    if (base === 'Double') {
        if (empty) {
            if (writes?.has('Number')) return 'Number';
            if (assigned?.has('int')) return assigned.has('float') ? 'Number' : 'Long';
            return 'Double';
        }
        const initT = exprJavaType(ctx, init);
        if (isIntegralJavaType(initT)) {
            if (assigned?.has('float')) return 'Number';
            return 'Long';
        }
        if (initT === 'Number') {
            return 'Number';
        }
        if (initT === 'Object') {
            // handleOption accepts Number defaults but returns an erased Object.
            if (init.kind === 'methodCall' && init.method === 'handleOption') return 'Double';
            return 'Object';
        }
    }
    return base;
}

function detectClientMapAlias(ctx: JavaPrintContext, init: IRExpr | undefined): { recvVar: string; field: string } | undefined {
    if (!init) return undefined;
    const u = unwrapParen(init);
    if (u.kind !== 'propGet' || !CLIENT_FINAL_MAP_FIELDS.has(u.prop)) return undefined;
    const recv = unwrapParen(u.target);
    if (recv.kind !== 'varRef') return undefined;
    const rt = exprJavaType(ctx, recv);
    if (rt === 'Client' || recv.type.kind === 'struct') {
        return { recvVar: recv.name, field: u.prop };
    }
    return undefined;
}

function isSameClientMapRef(ctx: JavaPrintContext, e: IRExpr, recvVar: string, field: string): boolean {
    const u = unwrapParen(e);
    if (u.kind === 'varRef') {
        const b = ctx.lookupVar(u.name);
        return b?.clientMapAlias?.recvVar === recvVar && b?.clientMapAlias?.field === field;
    }
    if (u.kind === 'propGet' && u.prop === field) {
        const r = unwrapParen(u.target);
        return r.kind === 'varRef' && r.name === recvVar;
    }
    return false;
}

function printClientMapReassign(
    ctx: JavaPrintContext,
    targetProp: Extract<IRExpr, { kind: 'propGet' }>,
    value: IRExpr,
    ind: string,
    out: string[],
    printBody: (stmts: IRStmt[], lvl: number) => string[],
): void {
    ctx.pushPreludeFrame();
    const recvStr = printExpr(ctx, targetProp.target, printBody);
    const recvType = exprJavaType(ctx, targetProp.target);
    const recv = recvType === 'Client' ? recvStr : `((Client) (${recvStr}))`;
    const mapExpr = `${recv}.${targetProp.prop}`;
    const recvU = unwrapParen(targetProp.target);
    const recvVar = recvU.kind === 'varRef' ? recvU.name : undefined;

    // No-op self-reassignment: client.subscriptions = subscriptions (already mutated in place)
    if (recvVar && isSameClientMapRef(ctx, value, recvVar, targetProp.prop)) {
        flushPrelude(ctx.popPreludeFrame(), ind, out);
        return;
    }

    // Direct removal: client.subscriptions = this.omit(subscriptions, key...)
    const valU = unwrapParen(value);
    if (
        recvVar
        && valU.kind === 'methodCall'
        && valU.receiver.kind === 'thisRef'
        && valU.method === 'omit'
        && valU.args.length >= 2
        && isSameClientMapRef(ctx, valU.args[0], recvVar, targetProp.prop)
    ) {
        const keyPrints: Array<{ expr: string; jType: string; node: IRExpr }> = [];
        for (let k = 1; k < valU.args.length; k++) {
            const arg = valU.args[k];
            keyPrints.push({ expr: printExpr(ctx, arg, printBody), jType: exprJavaType(ctx, arg), node: arg });
        }
        flushPrelude(ctx.popPreludeFrame(), ind, out);
        for (const kp of keyPrints) {
            if (kp.jType === 'String') {
                if (kp.node.kind === 'varRef' || kp.node.kind === 'strLit') {
                    out.push(`${ind}if (${kp.expr} != null) { ${mapExpr}.remove(${kp.expr}); }`);
                } else {
                    const kt = ctx.freshTemp('_rk');
                    out.push(`${ind}String ${kt} = ${kp.expr};`);
                    out.push(`${ind}if (${kt} != null) { ${mapExpr}.remove(${kt}); }`);
                }
            } else if (kp.jType.startsWith('List<')) {
                ctx.addImport('java.util.List');
                const lt = ctx.freshTemp('_rks');
                const it = ctx.freshTemp('_rk');
                out.push(`${ind}List<?> ${lt} = ${kp.expr};`);
                out.push(`${ind}if (${lt} != null) { for (Object ${it} : ${lt}) { if (${it} != null) { ${mapExpr}.remove(String.valueOf(${it})); } } }`);
            } else {
                ctx.addImport('java.util.List');
                const kt = ctx.freshTemp('_rk');
                const it = ctx.freshTemp('_rki');
                out.push(`${ind}Object ${kt} = ${kp.expr};`);
                out.push(`${ind}if (${kt} instanceof List<?> _rkl) { for (Object ${it} : _rkl) { if (${it} != null) { ${mapExpr}.remove(String.valueOf(${it})); } } } else if (${kt} != null) { ${mapExpr}.remove(String.valueOf(${kt})); }`);
            }
        }
        return;
    }

    // Empty dict clear: client.subscriptions = {}
    if (valU.kind === 'dictLit' && valU.entries.length === 0) {
        flushPrelude(ctx.popPreludeFrame(), ind, out);
        out.push(`${ind}${mapExpr}.clear();`);
        return;
    }

    // General in-place replacement of final ConcurrentHashMap field (zero helpers)
    ctx.addImport('java.util.Map');
    const srcStr = coerceExpr(ctx, value, 'Map<String, Object>', printBody);
    flushPrelude(ctx.popPreludeFrame(), ind, out);
    const srcVar = ctx.freshTemp('_src');
    const entVar = ctx.freshTemp('_e');
    out.push(`${ind}Map<String, Object> ${srcVar} = ${srcStr};`);
    out.push(`${ind}if (${srcVar} != null && ${srcVar} != ${mapExpr}) {`);
    out.push(`${ind}${ctx.unit}${mapExpr}.keySet().retainAll(${srcVar}.keySet());`);
    out.push(`${ind}${ctx.unit}for (Map.Entry<String, Object> ${entVar} : ${srcVar}.entrySet()) {`);
    out.push(`${ind}${ctx.unit}${ctx.unit}if (${entVar}.getKey() != null && ${entVar}.getValue() != null) {`);
    out.push(`${ind}${ctx.unit}${ctx.unit}${ctx.unit}${mapExpr}.put(${entVar}.getKey(), ${entVar}.getValue());`);
    out.push(`${ind}${ctx.unit}${ctx.unit}}`);
    out.push(`${ind}${ctx.unit}}`);
    out.push(`${ind}}`);
}

export function printStmt(ctx: JavaPrintContext, s: IRStmt, level: number, next?: IRStmt): string[] {
    const ind = ctx.ind(level);
    const out: string[] = [];
    ctx.emitLeadingComments(s.comments, ind, out);
    const printBody = (body: IRStmt[], lvl: number) => printStmtList(ctx, body, lvl);

    switch (s.kind) {
    case 'commentStmt':
        return out;

    case 'varDecl': {
        const jType = ctx.baseLocal?.(s.name, s.init) ?? resolveVarDeclJavaType(ctx, s.varType, s.rawTypeName, s.init, s.name, s.isConst);
        // Direct population for `Map<String, Object> x = { ... };` avoids a redundant temp map.
        if (
            jType === 'Map<String, Object>'
            && ctx.currentMethod?.name !== 'describe'
            && ctx.currentMethod?.name !== 'describeData'
            && s.init?.kind === 'dictLit'
            && s.init.entries.length > 0
            && !s.init.entries.some((ent) => ent.spread)
            && !exprReferencesVar(s.init, s.name)
        ) {
            ctx.addImport('java.util.HashMap');
            ctx.addImport('java.util.Map');
            const binding = ctx.declareVar(s.name, jType, s.varType);
            out.push(`${ind}Map<String, Object> ${binding.javaName} = new HashMap<String, Object>();`);
            for (const ent of s.init.entries) {
                ctx.pushPreludeFrame();
                const kStr = coerceMapKey(ctx, ent.key, printBody);
                const vStr = printExpr(ctx, ent.value, printBody);
                flushPrelude(ctx.popPreludeFrame(), ind, out);
                out.push(`${ind}${binding.javaName}.put(${kStr}, ${vStr});`);
            }
            return out;
        }
        // Print init BEFORE declaring var so shadowing (e.g. `const market = this.safeMarket(id, market)`) sees outer binding.
        const clientAlias = detectClientMapAlias(ctx, s.init);
        ctx.pushPreludeFrame();
        const initStr = s.init !== undefined
            ? coerceExpr(ctx, s.init, jType, printBody)
            : defaultZeroForType(jType);
        flushPrelude(ctx.popPreludeFrame(), ind, out);
        const binding = ctx.declareVar(s.name, jType, s.varType);
        if (clientAlias) binding.clientMapAlias = clientAlias;
        if (s.isConst && s.init) binding.constInit = unwrapParen(s.init);
        out.push(`${ind}${jType} ${binding.javaName} = ${initStr};`);
        return out;
    }

    case 'arrayDestructure': {
        const tmp = ctx.freshTemp('_arr');
        ctx.pushPreludeFrame();
        const initStr = printExpr(ctx, s.init, printBody);
        const initType = exprJavaType(ctx, s.init);
        flushPrelude(ctx.popPreludeFrame(), ind, out);
        const pairArgs = parsePairTypeArgs(initType);
        const pairMethod = (s.init.kind === 'methodCall' && s.init.receiver.kind === 'thisRef') ? s.init.method : undefined;

        let elemSourceType: 'pair' | 'list' | 'objList';
        if (pairArgs) {
            elemSourceType = 'pair';
            ctx.registerTypeImports(initType);
            out.push(`${ind}${initType} ${tmp} = ${initStr};`);
        } else if (initType.startsWith('List<')) {
            elemSourceType = 'list';
            ctx.registerTypeImports(initType);
            out.push(`${ind}${initType} ${tmp} = ${initStr};`);
        } else {
            elemSourceType = 'objList';
            ctx.addImport('java.util.List');
            out.push(`${ind}List<?> ${tmp} = (List<?>) (${initStr});`);
        }

        for (let i = 0; i < s.targets.length; i++) {
            const target = s.targets[i];
            if (!target) continue;
            let rawRead: string;
            let rawType: string;
            if (elemSourceType === 'pair' && pairArgs && i === 0) {
                rawRead = `${tmp}.first()`;
                rawType = pairArgs[0];
            } else if (elemSourceType === 'pair' && pairArgs && i === 1) {
                rawRead = `${tmp}.second()`;
                rawType = pairArgs[1];
            } else {
                rawRead = `(${tmp} == null || ${i} >= ${tmp}.size() ? null : ${tmp}.get(${i}))`;
                rawType = (elemSourceType === 'list' && initType === 'List<String>') ? 'String' : 'Object';
            }
            const existing = !s.isConst ? ctx.lookupVar(target.name) : undefined;
            if (existing) {
                existing.clientMapAlias = undefined;
                const val = coerceRawToType(ctx, rawRead, rawType, existing.javaType);
                out.push(`${ind}${existing.javaName} = ${val};`);
            } else {
                let jType = ctx.localVarJavaType(target.type, undefined, undefined);
                if (pairMethod === 'handleOptionAndParams' || pairMethod === 'handleOptionAndParams2') {
                    jType = i === 0 ? 'Object' : i === 1 ? 'Map<String, Object>' : jType;
                } else if (pairMethod === 'handleOptionIntegerAndParams' || pairMethod === 'handleOptionIntegerAndParams2') {
                    jType = i === 0 ? 'Long' : i === 1 ? 'Map<String, Object>' : jType;
                } else if (pairMethod === 'handleOptionStringAndParams' || pairMethod === 'handleOptionStringAndParams2') {
                    jType = i === 0 ? 'String' : i === 1 ? 'Map<String, Object>' : jType;
                } else if (pairMethod === 'handleOptionBoolAndParams' || pairMethod === 'handleOptionBoolAndParams2') {
                    jType = i === 0 ? 'Boolean' : i === 1 ? 'Map<String, Object>' : jType;
                }
                if (jType === 'Object') {
                    const uses = ctx.localUsage.get(target.name);
                    if (rawType !== 'Object') jType = rawType;
                    else if (uses?.size === 1 && s.isConst) jType = [...uses][0];
                }
                jType = ctx.baseLocal?.(target.name, s.init, i) ?? jType;
                const val = coerceRawToType(ctx, rawRead, rawType, jType);
                const binding = ctx.declareVar(target.name, jType, target.type);
                out.push(`${ind}${jType} ${binding.javaName} = ${val};`);
            }
        }
        return out;
    }

    case 'objectDestructure': {
        const tmp = ctx.freshTemp('_obj');
        ctx.pushPreludeFrame();
        const initStr = printExpr(ctx, s.init, printBody);
        const initType = exprJavaType(ctx, s.init);
        flushPrelude(ctx.popPreludeFrame(), ind, out);
        if (MAP_SUBTYPE_CLASSES.has(initType) || initType.startsWith('Map<')) {
            ctx.registerTypeImports(initType);
            out.push(`${ind}${initType} ${tmp} = ${initStr};`);
        } else {
            ctx.addImport('java.util.Map');
            out.push(`${ind}Map<?, ?> ${tmp} = (Map<?, ?>) (${initStr});`);
        }
        for (const target of s.targets) {
            const rawRead = `(${tmp} == null ? null : ${tmp}.get(${escapeJavaString(target.key)}))`;
            const existing = !s.isConst ? ctx.lookupVar(target.name) : undefined;
            if (existing) {
                existing.clientMapAlias = undefined;
                const val = coerceRawToType(ctx, rawRead, 'Object', existing.javaType);
                out.push(`${ind}${existing.javaName} = ${val};`);
            } else {
                const jType = ctx.localVarJavaType(target.type, undefined, undefined);
                const val = coerceRawToType(ctx, rawRead, 'Object', jType);
                const binding = ctx.declareVar(target.name, jType, target.type);
                out.push(`${ind}${jType} ${binding.javaName} = ${val};`);
            }
        }
        return out;
    }

    case 'assign': {
        if (
            s.target.kind === 'propGet'
            && CLIENT_FINAL_MAP_FIELDS.has(s.target.prop)
            && (exprJavaType(ctx, s.target.target) === 'Client' || s.target.target.type.kind === 'struct')
        ) {
            printClientMapReassign(ctx, s.target, s.value, ind, out, printBody);
            return out;
        }
        if (s.target.kind === 'varRef') {
            const existing = ctx.lookupVar(s.target.name);
            if (existing) existing.clientMapAlias = undefined;
        }
        ctx.pushPreludeFrame();
        const stmtStr = printAssign(ctx, s.target, s.value, printBody);
        flushPrelude(ctx.popPreludeFrame(), ind, out);
        out.push(`${ind}${stmtStr};`);
        return out;
    }

    case 'compoundAssign': {
        ctx.pushPreludeFrame();
        const stmtStr = printCompoundAssign(ctx, s.op, s.target, s.value, printBody);
        flushPrelude(ctx.popPreludeFrame(), ind, out);
        out.push(`${ind}${stmtStr};`);
        return out;
    }

    case 'exprStmt': {
        if (s.expr.kind === 'dynamicCall') {
            printDynamicCallSwitch(ctx, s.expr, ind, out, printBody);
            return out;
        }
        if (
            s.expr.kind === 'methodCall'
            && s.expr.receiver.kind === 'thisRef'
            && s.expr.method === 'spawn'
            && s.expr.args.length >= 1
            && s.expr.args[0].kind === 'propGet'
            && s.expr.args[0].target.kind === 'thisRef'
        ) {
            ctx.pushPreludeFrame();
            const stmtStr = printSpawnCall(ctx, s.expr, true, printBody);
            flushPrelude(ctx.popPreludeFrame(), ind, out);
            out.push(`${ind}${stmtStr};`);
            return out;
        }
        if (
            s.expr.kind === 'propSet'
            && CLIENT_FINAL_MAP_FIELDS.has(s.expr.prop)
            && (exprJavaType(ctx, s.expr.target) === 'Client' || s.expr.target.type.kind === 'struct')
        ) {
            const syntheticTarget: Extract<IRExpr, { kind: 'propGet' }> = {
                kind: 'propGet',
                target: s.expr.target,
                prop: s.expr.prop,
                type: s.expr.type,
            };
            printClientMapReassign(ctx, syntheticTarget, s.expr.value, ind, out, printBody);
            return out;
        }
        ctx.pushPreludeFrame();
        const stmtStr = printExprStmt(ctx, s.expr, printBody);
        flushPrelude(ctx.popPreludeFrame(), ind, out);
        out.push(`${ind}${stmtStr};`);
        return out;
    }

    case 'returnStmt': {
        let project = ctx.currentMethod?.projectResult;
        if (!ctx.inAsyncCore || ctx.baseReturn || ctx.inLambda) project = undefined;
        let retType = ctx.currentMethod?.coreReturnType ?? 'Object';
        if (project || (ctx.inLambda && ctx.currentMethod?.projectResult)) retType = 'Object';
        if (retType === 'void') {
            if (s.value && s.value.kind !== 'nullLit') {
                ctx.pushPreludeFrame();
                const stmtStr = printExprStmt(ctx, s.value, printBody);
                flushPrelude(ctx.popPreludeFrame(), ind, out);
                out.push(`${ind}${stmtStr};`);
            }
            out.push(`${ind}return;`);
        } else if (!s.value) {
            out.push(`${ind}return ${project?.('null') ?? 'null'};`);
        } else {
            ctx.pushPreludeFrame();
            let val: string;
            const valType = exprJavaType(ctx, s.value);
            let resultType = valType;
            const watched = s.value.kind === 'awaitExpr' ? s.value.expr : s.value;
            if (ctx.inAsyncCore && ctx.baseReturn) {
                val = ctx.baseReturn(s.value);
            } else if (ctx.inAsyncCore && watched.kind === 'methodCall' && watched.receiver.kind === 'thisRef'
                && (watched.method === 'watch' || watched.method === 'watchMultiple')) {
                if (retType === 'Long' || retType === 'Double') {
                    const nVar = ctx.freshTemp('_n');
                    const joinedWatch = printWatchJoin(ctx, watched, 'Object', printBody);
                    val = `((${joinedWatch}) instanceof Number ${nVar} ? ${retType}.valueOf(${nVar}.${retType.toLowerCase()}Value()) : null)`;
                } else if (retType !== 'Object' && !ALL_TYPED_MAP_CLASSES.has(retType)) {
                    val = printWatchJoin(ctx, watched, retType, printBody);
                } else {
                    // Watch returns the raw payload; project DTOs only after joining it.
                    resultType = returnKind(ctx) ?? 'Object';
                    if (s.value.kind === 'awaitExpr' && valType !== 'Object') resultType = valType;
                    val = printWatchJoin(ctx, watched, resultType, printBody);
                }
            } else if (ctx.inAsyncCore && (valType.startsWith('CompletableFuture<') || valType === 'io.github.ccxt.ws.Future' || s.value.type.kind === 'promise')) {
                const raw = printExpr(ctx, s.value, printBody);
                let joined: string;
                let joinedType: string;
                if (valType.startsWith('CompletableFuture<')) {
                    joined = `(${raw}).join()`;
                    const innerT = valType.slice('CompletableFuture<'.length, -1);
                    joinedType = innerT === '?' ? 'Object' : innerT;
                } else if (valType === 'io.github.ccxt.ws.Future') {
                    joined = `(${raw}).getFuture().join()`;
                    joinedType = 'Object';
                } else {
                    ctx.addImport('java.util.concurrent.CompletableFuture');
                    let ref = raw;
                    if (!isSimpleRepeatable(s.value)) {
                        ref = ctx.freshTemp('_aw');
                        ctx.emitPrelude(`Object ${ref} = ${raw};`);
                    }
                    joined = `((${ref}) instanceof io.github.ccxt.ws.Future ? ((io.github.ccxt.ws.Future) (${ref})).getFuture().join() : ((CompletableFuture<?>) (${ref})).join())`;
                    joinedType = 'Object';
                }
                resultType = joinedType;
                if (retType === 'Object' || joinedType === retType) {
                    val = joined;
                } else if (retType === 'Long' || retType === 'Double') {
                    const nVar = ctx.freshTemp('_n');
                    const objJoined = joinedType === 'Object' ? joined : `(Object) (${joined})`;
                    val = `((${objJoined}) instanceof Number ${nVar} ? ${retType}.valueOf(${nVar}.${retType.toLowerCase()}Value()) : null)`;
                } else {
                    val = coerceRawToType(ctx, joined, joinedType, retType);
                }
            } else {
                val = coerceExpr(ctx, s.value, retType, printBody);
            }
            flushPrelude(ctx.popPreludeFrame(), ind, out);
            if (project) {
                val = project(val);
            } else if (ctx.inAsyncCore && !ctx.baseReturn && !ctx.inLambda && retType === 'Object') {
                ctx.inferredCoreType = mergeCoreTypes(ctx.inferredCoreType, resultType);
            }
            out.push(`${ind}return ${val};`);
        }
        return out;
    }

    case 'throwStmt': {
        ctx.pushPreludeFrame();
        const exprStr = printExpr(ctx, s.expr, printBody);
        const jt = exprJavaType(ctx, s.expr);
        flushPrelude(ctx.popPreludeFrame(), ind, out);
        if (jt === 'Throwable' || jt === 'Exception' || jt === 'Object') {
            out.push(`${ind}throw (${exprStr} instanceof RuntimeException ? (RuntimeException) (${exprStr}) : new RuntimeException((Throwable) (${exprStr})));`);
        } else {
            out.push(`${ind}throw ${exprStr};`);
        }
        return out;
    }

    case 'ifStmt': {
        ctx.pushPreludeFrame();
        const test = s.cond;
        let cond = printCondition(ctx, test, printBody);
        if (next?.kind === 'varDecl' && !s.elseBody && test.kind === 'typeCheck' && test.check === 'isString' && test.negated
            && test.target.kind === 'varRef' && exprJavaType(ctx, test.target) === 'Object' && !ctx.varAssignments.has(test.target.name)
            && s.thenBody.length === 1 && s.thenBody[0].kind === 'returnStmt' && s.thenBody[0].value?.kind === 'nullLit') {
            const source = printExpr(ctx, test.target, printBody);
            const text = ctx.declareVar(test.target.name, 'String', { kind: 'string' });
            text.stringPattern = true;
            cond = `!(${source} instanceof String ${text.javaName})`;
        }
        flushPrelude(ctx.popPreludeFrame(), ind, out);
        out.push(`${ind}if (${cond}) {`);
        ctx.pushScope();
        out.push(...printStmtList(ctx, s.thenBody, level + 1));
        ctx.popScope();
        if (s.elseBody && s.elseBody.length > 0) {
            if (s.elseBody.length === 1 && s.elseBody[0].kind === 'ifStmt' && !s.elseBody[0].comments?.leading?.length) {
                const nested = printStmt(ctx, s.elseBody[0], level);
                if (nested.length > 0 && nested[0].startsWith(`${ind}if (`)) {
                    out.push(`${ind}} else ${nested[0].slice(ind.length)}`);
                    out.push(...nested.slice(1));
                } else {
                    out.push(`${ind}} else {`);
                    for (const line of nested) {
                        out.push(line.length > 0 ? `${ctx.unit}${line}` : line);
                    }
                    out.push(`${ind}}`);
                }
            } else {
                out.push(`${ind}} else {`);
                ctx.pushScope();
                out.push(...printStmtList(ctx, s.elseBody, level + 1));
                ctx.popScope();
                out.push(`${ind}}`);
            }
        } else {
            out.push(`${ind}}`);
        }
        return out;
    }

    case 'forRange': {
        ctx.pushScope();
        ctx.pushPreludeFrame();
        const startStr = coerceExpr(ctx, s.start, 'int', printBody);
        flushPrelude(ctx.popPreludeFrame(), ind, out);
        ctx.enterConditional();
        const endStr = coerceExpr(ctx, s.end, 'int', printBody);
        const stepStr = coerceExpr(ctx, s.step, 'int', printBody);
        ctx.exitConditional();
        const binding = ctx.declareVar(s.varName, 'int', { kind: 'int' });
        const cmpOp = s.direction === 'up' ? (s.inclusive ? '<=' : '<') : (s.inclusive ? '>=' : '>');
        const update = s.direction === 'up'
            ? (stepStr === '1' ? `${binding.javaName}++` : `${binding.javaName} += ${stepStr}`)
            : (stepStr === '1' ? `${binding.javaName}--` : `${binding.javaName} -= ${stepStr}`);
        out.push(`${ind}for (int ${binding.javaName} = ${startStr}; ${binding.javaName} ${cmpOp} ${endStr}; ${update}) {`);
        out.push(...printStmtList(ctx, s.body, level + 1));
        ctx.popScope();
        out.push(`${ind}}`);
        return out;
    }

    case 'forLoop': {
        ctx.pushScope();
        let initPart = '';
        if (s.init) {
            const initLines = printStmt(ctx, s.init, 0);
            if (initLines.length > 1) {
                for (const pre of initLines.slice(0, -1)) {
                    out.push(`${ind}${pre.trim()}`);
                }
            }
            initPart = (initLines[initLines.length - 1] ?? '').trim().replace(/;$/, '');
        }
        ctx.enterConditional();
        const condPart = s.cond ? printCondition(ctx, s.cond, printBody) : '';
        const updatePart = s.update ? printExpr(ctx, s.update, printBody) : '';
        ctx.exitConditional();
        out.push(`${ind}for (${initPart}; ${condPart}; ${updatePart}) {`);
        out.push(...printStmtList(ctx, s.body, level + 1));
        ctx.popScope();
        out.push(`${ind}}`);
        return out;
    }

    case 'forOf': {
        ctx.pushScope();
        ctx.addImport('java.util.List');
        ctx.pushPreludeFrame();
        const iterStr = printExpr(ctx, s.iterable, printBody);
        const iterType = exprJavaType(ctx, s.iterable);
        flushPrelude(ctx.popPreludeFrame(), ind, out);
        const rawVar = ctx.freshTemp('_item');
        const jType = ctx.localVarJavaType(s.varType, undefined, undefined);
        const binding = ctx.declareVar(s.varName, jType, s.varType);
        const listExpr = iterType.startsWith('List<') ? iterStr : `(List<?>) (${iterStr})`;
        if (jType === 'Object' || (iterType === 'List<String>' && jType === 'String')) {
            out.push(`${ind}for (${jType} ${binding.javaName} : ${listExpr}) {`);
        } else {
            out.push(`${ind}for (Object ${rawVar} : ${listExpr}) {`);
            out.push(`${ctx.ind(level + 1)}${jType} ${binding.javaName} = ${coerceRawToType(ctx, rawVar, 'Object', jType)};`);
        }
        out.push(...printStmtList(ctx, s.body, level + 1));
        ctx.popScope();
        out.push(`${ind}}`);
        return out;
    }

    case 'forIn': {
        ctx.pushScope();
        ctx.addImport('java.util.Map');
        ctx.pushPreludeFrame();
        const objStr = printExpr(ctx, s.object, printBody);
        const objType = exprJavaType(ctx, s.object);
        flushPrelude(ctx.popPreludeFrame(), ind, out);
        const rawKey = ctx.freshTemp('_k');
        const binding = ctx.declareVar(s.varName, 'String', { kind: 'string' });
        const mapExpr = (MAP_SUBTYPE_CLASSES.has(objType) || objType.startsWith('Map<')) ? objStr : `((Map<?, ?>) (${objStr}))`;
        out.push(`${ind}for (Object ${rawKey} : (${mapExpr}).keySet()) {`);
        out.push(`${ctx.ind(level + 1)}String ${binding.javaName} = String.valueOf(${rawKey});`);
        out.push(...printStmtList(ctx, s.body, level + 1));
        ctx.popScope();
        out.push(`${ind}}`);
        return out;
    }

    case 'whileStmt': {
        ctx.enterConditional();
        const cond = printCondition(ctx, s.cond, printBody);
        ctx.exitConditional();
        out.push(`${ind}while (${cond}) {`);
        ctx.pushScope();
        out.push(...printStmtList(ctx, s.body, level + 1));
        ctx.popScope();
        out.push(`${ind}}`);
        return out;
    }

    case 'switchStmt': {
        const discrTmp = ctx.freshTemp('_sw');
        ctx.pushPreludeFrame();
        const discrStr = printExpr(ctx, s.discr, printBody);
        const rawDiscrType = exprJavaType(ctx, s.discr);
        const discrType = (rawDiscrType === 'null' || rawDiscrType === 'void') ? 'Object' : rawDiscrType;
        flushPrelude(ctx.popPreludeFrame(), ind, out);
        ctx.registerTypeImports(discrType);
        out.push(`${ind}${discrType} ${discrTmp} = ${discrStr};`);
        let first = true;
        for (const c of s.cases) {
            ctx.emitLeadingComments(c.comments, ind, out);
            if (c.test) {
                const kw = first ? 'if' : '} else if';
                first = false;
                ctx.enterConditional();
                const testStr = printExpr(ctx, c.test, printBody);
                const testType = exprJavaType(ctx, c.test);
                const eqExpr = printTypedEq(ctx, false, discrTmp, discrType, undefined, testStr, testType, c.test);
                ctx.exitConditional();
                out.push(`${ind}${kw} (${eqExpr}) {`);
            } else {
                out.push(first ? `${ind}{` : `${ind}} else {`);
                first = false;
            }
            ctx.pushScope();
            const bodyNoBreak = c.body.filter((st) => st.kind !== 'breakStmt');
            out.push(...printStmtList(ctx, bodyNoBreak, level + 1));
            ctx.popScope();
        }
        if (!first) {
            out.push(`${ind}}`);
        }
        return out;
    }

    case 'tryStmt': {
        out.push(`${ind}try {`);
        ctx.pushScope();
        out.push(...printStmtList(ctx, s.tryBody, level + 1));
        ctx.popScope();
        if (s.catchBody) {
            const rawEx = ctx.freshTemp('_ex');
            out.push(`${ind}} catch (Throwable ${rawEx}) {`);
            ctx.pushScope();
            if (s.catchVar) {
                const binding = ctx.declareVar(s.catchVar, 'Throwable', { kind: 'any' });
                out.push(`${ctx.ind(level + 1)}Throwable ${binding.javaName} = (${rawEx} instanceof java.util.concurrent.CompletionException && ${rawEx}.getCause() != null) ? ${rawEx}.getCause() : ${rawEx};`);
            }
            out.push(...printStmtList(ctx, s.catchBody, level + 1));
            ctx.popScope();
        }
        if (s.finallyBody) {
            out.push(`${ind}} finally {`);
            ctx.pushScope();
            out.push(...printStmtList(ctx, s.finallyBody, level + 1));
            ctx.popScope();
        }
        out.push(`${ind}}`);
        return out;
    }

    case 'breakStmt':
        out.push(`${ind}break;`);
        return out;

    case 'continueStmt':
        out.push(`${ind}continue;`);
        return out;

    case 'blockStmt': {
        out.push(`${ind}{`);
        ctx.pushScope();
        out.push(...printStmtList(ctx, s.body, level + 1));
        ctx.popScope();
        out.push(`${ind}}`);
        return out;
    }

    default:
        return assertNever(s, 'printStmt');
    }
}

function defaultZeroForType(jType: string): string {
    if (jType === 'int') return '0';
    if (jType === 'long') return '0L';
    if (jType === 'double') return '0.0';
    if (jType === 'boolean') return 'false';
    return 'null';
}

// Infer from joined Java values in their lexical scopes, not the erased public future.
function mergeCoreTypes(previous: string | undefined, type: string): string | undefined {
    if (type === 'null') return previous;
    if (type === 'void') return 'Object';
    const next = boxedJavaType(type);
    if (!previous || previous === next) return next;
    if (previous.startsWith('List<') && next.startsWith('List<')) return 'List<?>';
    if (MAP_SUBTYPE_CLASSES.has(previous) && MAP_SUBTYPE_CLASSES.has(next)) return 'Map<String, Object>';
    if (isNumericJavaType(previous) && isNumericJavaType(next)) return 'Number';
    return 'Object';
}

function coerceRawToType(ctx: JavaPrintContext, rawExpr: string, rawType: string, jType: string): string {
    if (jType === 'Object' || rawType === jType) return rawExpr;
    if (jType === 'Map<String, Object>' && MAP_SUBTYPE_CLASSES.has(rawType)) return rawExpr;
    if (jType === 'List<Object>' && rawType.startsWith('Pair<')) return rawExpr;
    if (jType === 'Long') {
        if (rawType === 'long' || rawType === 'int') return `Long.valueOf(${rawExpr})`;
        const nVar = ctx.freshTemp('_n');
        const objExpr = rawType === 'Object' ? rawExpr : `(Object) (${rawExpr})`;
        return `((${objExpr}) instanceof Number ${nVar} ? Long.valueOf(${nVar}.longValue()) : null)`;
    }
    if (jType === 'Double') {
        if (rawType === 'double' || rawType === 'long' || rawType === 'int') return `Double.valueOf(${rawExpr})`;
        const nVar = ctx.freshTemp('_n');
        const objExpr = rawType === 'Object' ? rawExpr : `(Object) (${rawExpr})`;
        return `((${objExpr}) instanceof Number ${nVar} ? Double.valueOf(${nVar}.doubleValue()) : null)`;
    }
    if (jType === 'Number') {
        if (isNumericJavaType(rawType)) return rawExpr;
        return `(Number) (${rawExpr})`;
    }
    if (jType === 'int') {
        if (rawType === 'long' || rawType === 'double') return `(int) (${rawExpr})`;
        if (isNumericJavaType(rawType)) return `java.util.Objects.requireNonNullElse(${rawExpr}, 0).intValue()`;
        return `java.util.Objects.requireNonNullElse((Number) (${rawExpr}), 0).intValue()`;
    }
    if (jType === 'Boolean') {
        if (rawType === 'boolean') return `Boolean.valueOf(${rawExpr})`;
        return `(Boolean) (${rawExpr})`;
    }
    if (jType === 'boolean') {
        if (rawType === 'Boolean') return `Boolean.TRUE.equals(${rawExpr})`;
        return `Boolean.TRUE.equals(${rawExpr})`;
    }
    if (UNIFIED_TYPED_MAP_CLASSES.has(jType)) {
        ctx.registerTypeImports(jType);
        return `((${rawExpr}) == null ? null : new ${jType}(${rawExpr}))`;
    }
    if (boxedJavaType(rawType) === jType) return rawExpr;
    ctx.registerTypeImports(jType);
    if (rawType === 'null' || (rawType === 'Object' && !jType.includes('<'))) {
        return `(${jType}) (${rawExpr})`;
    }
    return `(${jType}) (Object) (${rawExpr})`;
}

function printDynamicCallSwitch(
    ctx: JavaPrintContext,
    dc: Extract<IRExpr, { kind: 'dynamicCall' }>,
    ind: string,
    out: string[],
    printBody: (stmts: IRStmt[], lvl: number) => string[],
): void {
    ctx.pushPreludeFrame();
    const rawCallee = printExpr(ctx, dc.callee, printBody);
    const calleeType = exprJavaType(ctx, dc.callee);
    let calleeStr: string;
    if (calleeType === 'String') {
        if (isSimpleRepeatable(dc.callee)) {
            calleeStr = rawCallee;
        } else {
            calleeStr = ctx.freshTemp('_fn');
            ctx.emitPrelude(`String ${calleeStr} = ${rawCallee};`);
        }
    } else {
        let calleeObj = rawCallee;
        if (!isSimpleRepeatable(dc.callee)) {
            calleeObj = ctx.freshTemp('_fno');
            ctx.emitPrelude(`Object ${calleeObj} = ${rawCallee};`);
        }
        calleeStr = ctx.freshTemp('_fn');
        ctx.emitPrelude(`String ${calleeStr} = ((${calleeObj}) == null ? null : String.valueOf(${calleeObj}));`);
    }
    const argRefs: string[] = [];
    const argTypes: string[] = [];
    for (const arg of dc.args) {
        const printed = printExpr(ctx, arg, printBody);
        const at = exprJavaType(ctx, arg);
        if (isSimpleRepeatable(arg)) {
            argRefs.push(printed);
            argTypes.push(at);
        } else {
            const declT = (at === 'null' || at === 'void') ? 'Object' : at;
            ctx.registerTypeImports(declT);
            const tmp = ctx.freshTemp('_da');
            ctx.emitPrelude(`${declT} ${tmp} = ${printed};`);
            argRefs.push(tmp);
            argTypes.push(declT);
        }
    }
    flushPrelude(ctx.popPreludeFrame(), ind, out);
    const argc = dc.args.length;
    const allCandidates = Array.from(ctx.wsDynamicHandlers).sort();
    let eligible = allCandidates.filter((name) => {
        const spec = ctx.ownMethods.get(name);
        if (!spec) return false;
        if (spec.paramTypes.length === argc) return true;
        if (spec.paramTypes.length > argc) {
            return spec.paramOptional.slice(argc).every(Boolean);
        }
        return false;
    });
    if (eligible.length === 0) {
        eligible = allCandidates.filter((name) => {
            const spec = ctx.ownMethods.get(name);
            return spec !== undefined && spec.paramTypes.length >= argc;
        });
    }
    const self = ctx.thisRefExpr();
    const innerInd = `${ind}${ctx.unit}`;
    out.push(`${ind}switch (${calleeStr}) {`);
    for (const name of eligible) {
        const spec = ctx.ownMethods.get(name)!;
        const callArgs: string[] = [];
        for (let i = 0; i < spec.paramTypes.length; i++) {
            if (i < argc) {
                callArgs.push(coerceRawToType(ctx, argRefs[i], argTypes[i], spec.paramTypes[i]));
            } else {
                callArgs.push('null');
            }
        }
        out.push(`${innerInd}case ${escapeJavaString(name)} -> ${self}.${name}(${callArgs.join(', ')});`);
    }
    out.push(`${innerInd}case null, default -> throw new RuntimeException("Method not found: " + ${calleeStr} + " with ${argc} args on " + ${self}.getClass().getName());`);
    out.push(`${ind}}`);
}

function printAssign(ctx: JavaPrintContext, target: IRExpr, value: IRExpr, printBody: (stmts: IRStmt[], lvl: number) => string[]): string {
    if (target.kind === 'varRef') {
        const b = ctx.lookupVar(target.name);
        if (b) {
            return `${b.javaName} = ${coerceExpr(ctx, value, b.javaType, printBody)}`;
        }
    }
    if (target.kind === 'propGet') {
        return printExpr(ctx, { kind: 'propSet', target: target.target, prop: target.prop, value, type: value.type }, printBody);
    }
    if (target.kind === 'dictGet') {
        return printExpr(ctx, { kind: 'dictSet', target: target.target, key: target.key, value, type: value.type }, printBody);
    }
    if (target.kind === 'arrGet') {
        return printExpr(ctx, { kind: 'arrSet', target: target.target, index: target.index, value, type: value.type }, printBody);
    }
    return `${printExpr(ctx, target, printBody)} = ${printExpr(ctx, value, printBody)}`;
}

function printCompoundAssign(
    ctx: JavaPrintContext,
    op: 'numAdd' | 'strConcat' | 'sub' | 'mul' | 'div' | 'mod',
    target: IRExpr,
    value: IRExpr,
    printBody: (stmts: IRStmt[], lvl: number) => string[],
): string {
    if (target.kind === 'propGet' && target.prop === 'decimals' && exprJavaType(ctx, target.target) === 'Precise') {
        const recv = printExpr(ctx, target.target, printBody);
        const rhs = coerceExpr(ctx, value, 'int', printBody);
        const jOp = op === 'numAdd' ? '+=' : op === 'sub' ? '-=' : op === 'mul' ? '*=' : op === 'div' ? '/=' : '%=';
        return `${recv}.decimals ${jOp} ${rhs}`;
    }
    if (op === 'strConcat') {
        const synthetic: IRExpr = { kind: 'strConcat', left: target, right: value, type: { kind: 'string' } };
        return printAssign(ctx, target, synthetic, printBody);
    }
    const synthetic: IRExpr = op === 'numAdd'
        ? { kind: 'numAdd', left: target, right: value, type: target.type }
        : { kind: 'arith', op, left: target, right: value, type: target.type };
    return printAssign(ctx, target, synthetic, printBody);
}

function printExprStmt(ctx: JavaPrintContext, e: IRExpr, printBody: (stmts: IRStmt[], lvl: number) => string[]): string {
    if (e.kind === 'paren') return printExprStmt(ctx, e.expr, printBody);
    const s = printExpr(ctx, e, printBody, true);
    // Java allows assignments, method calls, new expressions, and inc/dec as statements.
    if (
        e.kind === 'methodCall' || e.kind === 'superCall' || e.kind === 'staticCall' || e.kind === 'funcCall'
        || e.kind === 'dynamicCall' || e.kind === 'newExpr' || e.kind === 'awaitExpr'
        || e.kind === 'propSet' || e.kind === 'dictSet' || e.kind === 'arrSet'
        || e.kind === 'arrPush' || e.kind === 'arrPop' || e.kind === 'arrShift' || e.kind === 'arrReverse'
        || e.kind === 'dictDelete' || e.kind === 'update'
    ) {
        return s;
    }
    // Fallback for expression statements that Java forbids standalone (e.g. ternary/logical).
    return `Object ${ctx.freshTemp('_unused')} = ${s}`;
}
