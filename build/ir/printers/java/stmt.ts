// Pure exhaustive-switch Java statement printer for the Typed IR.
// Uses assertNever on IRStmt.

import {
    assertNever,
    unwrapNullable,
    type IRExpr,
    type IRStmt,
    type IRType,
} from '../../types.js';
import type { JavaPrintContext } from './context.js';
import {
    coerceExpr,
    exprJavaType,
    printCondition,
    printExpr,
} from './expr.js';
import {
    BASE_FIELD_TYPES,
    JAVA_WS_CACHE_CLASSES,
    escapeJavaString,
    javaTypeOf,
} from './types.js';

function isThisZeroArgCall(s: IRStmt, methodName: string): boolean {
    return s.kind === 'exprStmt'
        && s.expr.kind === 'methodCall'
        && s.expr.receiver.kind === 'thisRef'
        && s.expr.method === methodName
        && s.expr.args.length === 0;
}

function exprReferencesVar(e: IRExpr | undefined, name: string): boolean {
    if (!e) return false;
    if (e.kind === 'varRef') return e.name === name;
    for (const v of Object.values(e)) {
        if (Array.isArray(v)) {
            for (const item of v) {
                if (item && typeof item === 'object' && exprReferencesVar(item as IRExpr, name)) return true;
            }
        } else if (v && typeof v === 'object' && 'kind' in v) {
            if (exprReferencesVar(v as IRExpr, name)) return true;
        }
    }
    return false;
}

function stmtListReferencesVar(stmts: readonly IRStmt[], name: string): boolean {
    for (const s of stmts) {
        for (const [k, v] of Object.entries(s)) {
            if (k === 'body' || k === 'thenBody' || k === 'elseBody' || k === 'tryBody' || k === 'catchBody' || k === 'finallyBody') {
                if (Array.isArray(v) && stmtListReferencesVar(v as IRStmt[], name)) return true;
            } else if (k === 'cases' && Array.isArray(v)) {
                for (const c of v as Array<{ test?: IRExpr; body: IRStmt[] }>) {
                    if (exprReferencesVar(c.test, name) || stmtListReferencesVar(c.body, name)) return true;
                }
            } else if (k === 'init' && s.kind === 'forLoop' && v) {
                if (stmtListReferencesVar([v as IRStmt], name)) return true;
            } else if (v && typeof v === 'object' && 'kind' in v) {
                if (exprReferencesVar(v as IRExpr, name)) return true;
            }
        }
    }
    return false;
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
                const hoisted = new Set<string>();
                for (const st of inner) {
                    if (st.kind === 'varDecl' && stmtListReferencesVar(after, st.name)) {
                        const jType = resolveVarDeclJavaType(ctx, st.varType, st.rawTypeName, st.init);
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
                        const initStr = st.init !== undefined
                            ? coerceExpr(ctx, st.init, binding.javaType, printBody)
                            : defaultZeroForType(binding.javaType);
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
        out.push(...printStmt(ctx, s, level));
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

function resolveVarDeclJavaType(ctx: JavaPrintContext, varType: IRType, rawTypeName: string | undefined, init?: IRExpr): string {
    if (init) {
        if (init.kind === 'methodCall' && init.receiver.kind === 'thisRef') {
            if (init.method === 'orderBook') return 'io.github.ccxt.ws.WsOrderBook';
            if (init.method === 'client') return 'Client';
        }
        if (init.kind === 'newExpr' && JAVA_WS_CACHE_CLASSES.has(init.className)) {
            return javaTypeOf({ kind: 'class', name: init.className });
        }
        if (init.kind === 'newExpr' && init.className === 'Precise') {
            return 'Precise';
        }
    }
    const base = ctx.localVarJavaType(varType, rawTypeName, init);
    if (base === 'Double') {
        if (!init || init.kind === 'nullLit') {
            return 'Object';
        }
        const initT = exprJavaType(ctx, init);
        if (initT === 'Long' || initT === 'long' || initT === 'int') {
            return 'Long';
        }
        if (initT === 'Number' || initT === 'Object') {
            return 'Object';
        }
    }
    return base;
}

export function printStmt(ctx: JavaPrintContext, s: IRStmt, level: number): string[] {
    const ind = ctx.ind(level);
    const out: string[] = [];
    ctx.emitLeadingComments(s.comments, ind, out);
    const printBody = (body: IRStmt[], lvl: number) => printStmtList(ctx, body, lvl);

    switch (s.kind) {
    case 'commentStmt':
        return out;

    case 'varDecl': {
        const jType = resolveVarDeclJavaType(ctx, s.varType, s.rawTypeName, s.init);
        // Print init BEFORE declaring var so shadowing (e.g. `const market = this.safeMarket(id, market)`) sees outer binding.
        const initStr = s.init !== undefined
            ? coerceExpr(ctx, s.init, jType, printBody)
            : defaultZeroForType(jType);
        const binding = ctx.declareVar(s.name, jType, s.varType);
        out.push(`${ind}${jType} ${binding.javaName} = ${initStr};`);
        return out;
    }

    case 'arrayDestructure': {
        const tmp = ctx.freshTemp('_arr');
        const initStr = printExpr(ctx, s.init, printBody);
        out.push(`${ind}Object ${tmp} = ${initStr};`);
        ctx.useHelper('get');
        const pairMethod = (s.init.kind === 'methodCall' && s.init.receiver.kind === 'thisRef') ? s.init.method : undefined;
        for (let i = 0; i < s.targets.length; i++) {
            const target = s.targets[i];
            if (!target) continue;
            const rawRead = `_irGet(${tmp}, ${i})`;
            const existing = !s.isConst ? ctx.lookupVar(target.name) : undefined;
            if (existing) {
                const val = coerceRawToType(ctx, rawRead, existing.javaType);
                out.push(`${ind}${existing.javaName} = ${val};`);
            } else {
                let jType = ctx.localVarJavaType(target.type, undefined, undefined);
                if (pairMethod === 'handleOptionIntegerAndParams' || pairMethod === 'handleOptionIntegerAndParams2') {
                    jType = i === 0 ? 'Long' : i === 1 ? 'Map<String, Object>' : jType;
                } else if (pairMethod === 'handleOptionStringAndParams' || pairMethod === 'handleOptionStringAndParams2') {
                    jType = i === 0 ? 'String' : i === 1 ? 'Map<String, Object>' : jType;
                } else if (pairMethod === 'handleOptionBoolAndParams' || pairMethod === 'handleOptionBoolAndParams2') {
                    jType = i === 0 ? 'Boolean' : i === 1 ? 'Map<String, Object>' : jType;
                }
                const val = coerceRawToType(ctx, rawRead, jType);
                const binding = ctx.declareVar(target.name, jType, target.type);
                out.push(`${ind}${jType} ${binding.javaName} = ${val};`);
            }
        }
        return out;
    }

    case 'objectDestructure': {
        const tmp = ctx.freshTemp('_obj');
        const initStr = printExpr(ctx, s.init, printBody);
        out.push(`${ind}Object ${tmp} = ${initStr};`);
        ctx.useHelper('get');
        for (const target of s.targets) {
            const rawRead = `_irGet(${tmp}, ${escapeJavaString(target.key)})`;
            const existing = !s.isConst ? ctx.lookupVar(target.name) : undefined;
            if (existing) {
                const val = coerceRawToType(ctx, rawRead, existing.javaType);
                out.push(`${ind}${existing.javaName} = ${val};`);
            } else {
                const jType = ctx.localVarJavaType(target.type, undefined, undefined);
                const val = coerceRawToType(ctx, rawRead, jType);
                const binding = ctx.declareVar(target.name, jType, target.type);
                out.push(`${ind}${jType} ${binding.javaName} = ${val};`);
            }
        }
        return out;
    }

    case 'assign': {
        out.push(`${ind}${printAssign(ctx, s.target, s.value, printBody)};`);
        return out;
    }

    case 'compoundAssign': {
        out.push(`${ind}${printCompoundAssign(ctx, s.op, s.target, s.value, printBody)};`);
        return out;
    }

    case 'exprStmt': {
        out.push(`${ind}${printExprStmt(ctx, s.expr, printBody)};`);
        return out;
    }

    case 'returnStmt': {
        const retType = ctx.currentMethod?.coreReturnType ?? 'Object';
        if (retType === 'void') {
            if (s.value && s.value.kind !== 'nullLit') {
                out.push(`${ind}${printExprStmt(ctx, s.value, printBody)};`);
            }
            out.push(`${ind}return;`);
        } else if (!s.value) {
            out.push(`${ind}return null;`);
        } else {
            const val = coerceExpr(ctx, s.value, retType, printBody);
            out.push(`${ind}return ${val};`);
        }
        return out;
    }

    case 'throwStmt': {
        const exprStr = printExpr(ctx, s.expr, printBody);
        const jt = exprJavaType(ctx, s.expr);
        if (jt === 'Throwable' || jt === 'Exception' || jt === 'Object') {
            out.push(`${ind}throw (${exprStr} instanceof RuntimeException ? (RuntimeException) (${exprStr}) : new RuntimeException((Throwable) (${exprStr})));`);
        } else {
            out.push(`${ind}throw ${exprStr};`);
        }
        return out;
    }

    case 'ifStmt': {
        const cond = printCondition(ctx, s.cond, printBody);
        out.push(`${ind}if (${cond}) {`);
        ctx.pushScope();
        out.push(...printStmtList(ctx, s.thenBody, level + 1));
        ctx.popScope();
        if (s.elseBody && s.elseBody.length > 0) {
            if (s.elseBody.length === 1 && s.elseBody[0].kind === 'ifStmt' && !s.elseBody[0].comments?.leading?.length) {
                const nested = printStmt(ctx, s.elseBody[0], level);
                const firstLine = nested[0].trimStart();
                out.push(`${ind}} else ${firstLine}`);
                out.push(...nested.slice(1));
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
        const startStr = coerceExpr(ctx, s.start, 'int', printBody);
        const endStr = coerceExpr(ctx, s.end, 'int', printBody);
        const stepStr = coerceExpr(ctx, s.step, 'int', printBody);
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
            initPart = initLines.map((l) => l.trim()).join(' ').replace(/;$/, '');
        }
        const condPart = s.cond ? printCondition(ctx, s.cond, printBody) : '';
        const updatePart = s.update ? printExpr(ctx, s.update, printBody) : '';
        out.push(`${ind}for (${initPart}; ${condPart}; ${updatePart}) {`);
        out.push(...printStmtList(ctx, s.body, level + 1));
        ctx.popScope();
        out.push(`${ind}}`);
        return out;
    }

    case 'forOf': {
        ctx.pushScope();
        ctx.addImport('java.util.List');
        const iterStr = printExpr(ctx, s.iterable, printBody);
        const iterType = exprJavaType(ctx, s.iterable);
        const rawVar = ctx.freshTemp('_item');
        const jType = ctx.localVarJavaType(s.varType, undefined, undefined);
        const binding = ctx.declareVar(s.varName, jType, s.varType);
        const listExpr = iterType.startsWith('List<') ? iterStr : `(List<?>) (${iterStr})`;
        if (jType === 'Object' || (iterType === 'List<String>' && jType === 'String')) {
            out.push(`${ind}for (${jType} ${binding.javaName} : ${listExpr}) {`);
        } else {
            out.push(`${ind}for (Object ${rawVar} : ${listExpr}) {`);
            out.push(`${ctx.ind(level + 1)}${jType} ${binding.javaName} = ${coerceRawToType(ctx, rawVar, jType)};`);
        }
        out.push(...printStmtList(ctx, s.body, level + 1));
        ctx.popScope();
        out.push(`${ind}}`);
        return out;
    }

    case 'forIn': {
        ctx.pushScope();
        ctx.addImport('java.util.Map');
        const objStr = printExpr(ctx, s.object, printBody);
        const objType = exprJavaType(ctx, s.object);
        const rawKey = ctx.freshTemp('_k');
        const binding = ctx.declareVar(s.varName, 'String', { kind: 'string' });
        const mapExpr = objType.startsWith('Map<') ? objStr : `((Map<?, ?>) (${objStr}))`;
        out.push(`${ind}for (Object ${rawKey} : (${mapExpr}).keySet()) {`);
        out.push(`${ctx.ind(level + 1)}String ${binding.javaName} = String.valueOf(${rawKey});`);
        out.push(...printStmtList(ctx, s.body, level + 1));
        ctx.popScope();
        out.push(`${ind}}`);
        return out;
    }

    case 'whileStmt': {
        const cond = printCondition(ctx, s.cond, printBody);
        out.push(`${ind}while (${cond}) {`);
        ctx.pushScope();
        out.push(...printStmtList(ctx, s.body, level + 1));
        ctx.popScope();
        out.push(`${ind}}`);
        return out;
    }

    case 'switchStmt': {
        const discrTmp = ctx.freshTemp('_sw');
        out.push(`${ind}Object ${discrTmp} = ${printExpr(ctx, s.discr, printBody)};`);
        ctx.useHelper('eq');
        let first = true;
        for (const c of s.cases) {
            ctx.emitLeadingComments(c.comments, ind, out);
            if (c.test) {
                const kw = first ? 'if' : '} else if';
                first = false;
                out.push(`${ind}${kw} (_irEq(${discrTmp}, ${printExpr(ctx, c.test, printBody)})) {`);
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

function coerceRawToType(ctx: JavaPrintContext, rawExpr: string, jType: string): string {
    if (jType === 'Object') return rawExpr;
    if (jType === 'Long') { ctx.useHelper('toLong'); return `_irToLong(${rawExpr})`; }
    if (jType === 'Double') { ctx.useHelper('toDouble'); return `_irToDouble(${rawExpr})`; }
    if (jType === 'int') { ctx.useHelper('toInt'); return `_irToInt(${rawExpr})`; }
    if (jType === 'Boolean') return `(Boolean) (${rawExpr})`;
    if (jType === 'boolean') { ctx.useHelper('truthy'); return `_irTruthy(${rawExpr})`; }
    ctx.registerTypeImports(jType);
    return `(${jType}) (${rawExpr})`;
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
    const s = printExpr(ctx, e, printBody);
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
