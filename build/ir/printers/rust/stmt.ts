// Exhaustive-switch typed statement printer for the Rust Typed IR printer.
// Native typed `let`, native tuple destructuring, zero closures, zero `match Value::`.

import {
    assertNever,
    type IRComments,
    type IRExpr,
    type IRStmt,
} from '../../types.js';
import { indentOf, splitCommentLines } from '../../printer.js';
import { EXCHANGE_FIELDS } from './contracts.js';
import { freshTmp, lookupVarTy, type RustMethodContext } from './context.js';
import { isNullLit, printBoolExpr, printExpr, printThrowExpr } from './expr.js';
import {
    coerce,
    escapeRustString,
    irTypeToRustTy,
    isCopyTy,
    isOptionalTy,
    makeOptionalTy,
    rustIdent,
    rustTyToSyntax,
    toCacheKeyRef,
    toIntoValueArg,
    toOptStrArg,
    toStrArg,
    typed,
    unwrapOptionalTy,
    type RustTy,
    type TypedExpr,
} from './types.js';

function ind(ctx: RustMethodContext, level: number): string {
    return indentOf(level, ctx.indentUnit);
}

function printComments(ctx: RustMethodContext, lines: string[], comments: IRComments | undefined, level: number): void {
    if (!comments?.leading || comments.leading.length === 0) return;
    const pad = ind(ctx, level);
    for (const c of comments.leading) {
        for (const line of splitCommentLines(c)) {
            if (line.length === 0) continue;
            if (line.startsWith('//')) {
                lines.push(`${pad}${line}`);
            } else {
                lines.push(`${pad}// ${line}`);
            }
        }
    }
}

export function printStmts(ctx: RustMethodContext, lines: string[], stmts: IRStmt[], level: number): void {
    for (const stmt of stmts) {
        printStmt(ctx, lines, stmt, level);
    }
}

const EXPLICIT_NON_NULL_RAW = new Set(['string', 'number', 'int', 'boolean', 'Dict', 'List', 'object']);

function resolveVarDeclTy(stmt: Extract<IRStmt, { kind: 'varDecl' }>, initExpr: TypedExpr | null): RustTy {
    if (stmt.init?.kind === 'newExpr' && stmt.init.className === 'Precise') return 'Precise';
    if (initExpr?.ty === 'ClientHandle' || initExpr?.ty === 'ClientHandleRef') return 'ClientHandle';
    if (initExpr?.ty === 'Flight') return 'Flight';
    if (initExpr?.ty === 'Side' || initExpr?.ty === 'SideRef') return 'Side';
    if (initExpr?.ty === 'Book' || initExpr?.ty === 'OptBook') {
        return stmt.isMutated ? 'OptBook' : initExpr.ty;
    }
    if (initExpr?.ty === 'Cache' || initExpr?.ty === 'OptCache') {
        return stmt.isMutated ? 'OptCache' : initExpr.ty;
    }

    const explicitNonNull = EXPLICIT_NON_NULL_RAW.has((stmt.rawTypeName ?? '').trim());

    let declTy = irTypeToRustTy(stmt.varType, stmt.rawTypeName);
    // Upgrade non-optional declTy if initialized with null/undefined
    if ((!stmt.init || isNullLit(stmt.init)) && declTy !== 'Value' && !isOptionalTy(declTy)) {
        declTy = makeOptionalTy(declTy);
    }
    if (initExpr && initExpr.ty !== 'Value' && initExpr.ty !== 'Void') {
        // Convert StrRef -> String for owned locals
        const ownedInitTy: RustTy =
            initExpr.ty === 'StrRef' ? 'String'
            : initExpr.ty === 'OptStrRef' ? 'OptString'
            : initExpr.ty === 'MarketRef' ? 'Market'
            : initExpr.ty === 'OptMarketRef' ? 'OptMarket'
            : initExpr.ty === 'CurrencyRef' ? 'Currency'
            : initExpr.ty === 'OptCurrencyRef' ? 'OptCurrency'
            : initExpr.ty;

        // Under tsconfig `strictNullChecks: false`, unannotated TS variables strip `| undefined`
        // from their inferred type (e.g. `const filled = this.safeNumber2(...)` gets `float`).
        // Preserve optionality from `ownedInitTy` unless the author wrote an explicit non-null type.
        if (!explicitNonNull && isOptionalTy(ownedInitTy)) {
            if (declTy === 'Value' || declTy === unwrapOptionalTy(ownedInitTy)) {
                return ownedInitTy;
            }
            if (declTy === 'f64' && ownedInitTy === 'OptI64') {
                return 'OptI64';
            }
            if (declTy === 'OptF64' && ownedInitTy === 'OptI64' && !stmt.isMutated) {
                return 'OptI64';
            }
        }

        if (!stmt.isMutated) {
            // Immutable local: prefer sharper non-optional type when initializer guarantees it
            if (declTy === 'Value') return ownedInitTy;
            if (declTy === ownedInitTy) return ownedInitTy;
            if (declTy === makeOptionalTy(ownedInitTy)) return ownedInitTy;
            if (declTy === 'f64' && ownedInitTy === 'i64') return 'i64';
            if (declTy === 'OptF64' && ownedInitTy === 'i64') return 'i64';
            if (declTy === 'OptF64' && ownedInitTy === 'OptI64') return 'OptI64';
            if (declTy === 'OptF64' && ownedInitTy === 'f64') return 'f64';
            if (declTy === 'OptI64' && ownedInitTy === 'i64') return 'i64';
        } else {
            // Mutable local: keep declared type if concrete, otherwise adopt initializer type
            if (declTy === 'Value' && (ownedInitTy === 'Dict' || ownedInitTy === 'List' || ownedInitTy === 'String' || ownedInitTy === 'i64' || ownedInitTy === 'f64' || ownedInitTy === 'bool')) {
                return ownedInitTy;
            }
        }
    }
    return declTy;
}

function defaultInitForTy(ty: RustTy): string {
    if (isOptionalTy(ty)) return 'None';
    switch (ty) {
    case 'Dict': return 'crate::value::Dict::default()';
    case 'List': return 'crate::value::List::default()';
    case 'String': return 'String::new()';
    case 'i64': return '0i64';
    case 'f64': return '0.0f64';
    case 'bool': return 'false';
    default: return 'Value::Null';
    }
}

export function printStmt(ctx: RustMethodContext, lines: string[], stmt: IRStmt, level: number): void {
    printComments(ctx, lines, stmt.comments, level);
    const pad = ind(ctx, level);
    switch (stmt.kind) {
    case 'commentStmt':
        return;
    case 'varDecl': {
        const rn = rustIdent(stmt.name);
        const initExpr = stmt.init && !isNullLit(stmt.init) ? printExpr(ctx, stmt.init) : null;
        const ty = resolveVarDeclTy(stmt, initExpr);
        ctx.vars.set(stmt.name, ty);
        const rhs = initExpr ? coerce(initExpr, ty) : defaultInitForTy(ty);
        const mutKw = (stmt.isMutated || !isCopyTy(ty)) ? 'mut ' : '';
        lines.push(`${pad}let ${mutKw}${rn}: ${rustTyToSyntax(ty)} = ${rhs};`);
        return;
    }
    case 'arrayDestructure': {
        const initExpr = printExpr(ctx, stmt.init);
        // Native 1- or 2-target tuple destructuring from `handle_*_and_params` / `handle_until_option`!
        if (
            (stmt.targets.length === 1 || stmt.targets.length === 2)
            && (initExpr.ty === 'TupleValDict' || initExpr.ty === 'TupleOptStrDict' || initExpr.ty === 'TupleStrDict'
                || initExpr.ty === 'TupleOptBoolDict' || initExpr.ty === 'TupleOptI64Dict' || initExpr.ty === 'TupleDictDict')
        ) {
            const t0 = stmt.targets[0];
            const t1 = stmt.targets[1];
            const firstElemTy: RustTy =
                initExpr.ty === 'TupleOptStrDict' ? 'OptString'
                : initExpr.ty === 'TupleStrDict' ? 'String'
                : initExpr.ty === 'TupleOptBoolDict' ? 'OptBool'
                : initExpr.ty === 'TupleOptI64Dict' ? 'OptI64'
                : initExpr.ty === 'TupleDictDict' ? 'Dict'
                : 'Value';
            const tmp0 = freshTmp(ctx, '__d0');
            const tmp1 = freshTmp(ctx, '__d1');
            lines.push(`${pad}let (${tmp0}, ${tmp1}) = ${initExpr.code};`);
            if (t0) {
                const rn0 = rustIdent(t0.name);
                const targetTy0 = irTypeToRustTy(t0.type);
                let ty0: RustTy;
                if (isOptionalTy(firstElemTy)) {
                    ty0 = firstElemTy;
                } else if (firstElemTy === 'Value') {
                    ty0 = (targetTy0 !== 'Value' && !isOptionalTy(targetTy0) && targetTy0 !== 'Dict' && targetTy0 !== 'List')
                        ? makeOptionalTy(targetTy0)
                        : targetTy0;
                } else {
                    ty0 = targetTy0 !== 'Value' ? targetTy0 : firstElemTy;
                }
                ctx.vars.set(t0.name, ty0);
                lines.push(`${pad}let mut ${rn0}: ${rustTyToSyntax(ty0)} = ${coerce(typed(tmp0, firstElemTy), ty0)};`);
            }
            if (t1) {
                const rn1 = rustIdent(t1.name);
                const ty1: RustTy = 'Dict';
                ctx.vars.set(t1.name, ty1);
                lines.push(`${pad}let mut ${rn1}: ${rustTyToSyntax(ty1)} = ${tmp1};`);
            }
            return;
        }
        // General array destructuring from `List` / `Value`
        const tmp = freshTmp(ctx, '__destr');
        const listCode = coerce(initExpr, 'List');
        lines.push(`${pad}let ${tmp}: crate::value::List = ${listCode};`);
        for (let i = 0; i < stmt.targets.length; i++) {
            const t = stmt.targets[i];
            if (!t) continue;
            const rn = rustIdent(t.name);
            const ty = irTypeToRustTy(t.type);
            ctx.vars.set(t.name, ty);
            const elemVal = typed(`${tmp}.get(${i}usize).cloned().unwrap_or(Value::Null)`, 'Value');
            lines.push(`${pad}let mut ${rn}: ${rustTyToSyntax(ty)} = ${coerce(elemVal, ty)};`);
        }
        return;
    }
    case 'objectDestructure': {
        const tmp = freshTmp(ctx, '__destr');
        const dictCode = coerce(printExpr(ctx, stmt.init), 'Dict');
        lines.push(`${pad}let ${tmp}: crate::value::Dict = ${dictCode};`);
        for (const t of stmt.targets) {
            const rn = rustIdent(t.name);
            const ty = irTypeToRustTy(t.type);
            ctx.vars.set(t.name, ty);
            const fieldVal = typed(`${tmp}.get(${escapeRustString(t.key)}).cloned().unwrap_or(Value::Null)`, 'Value');
            lines.push(`${pad}let mut ${rn}: ${rustTyToSyntax(ty)} = ${coerce(fieldVal, ty)};`);
        }
        return;
    }
    case 'assign': {
        emitAssign(ctx, lines, stmt.target, stmt.value, level);
        return;
    }
    case 'compoundAssign': {
        emitCompoundAssign(ctx, lines, stmt.op, stmt.target, stmt.value, level);
        return;
    }
    case 'exprStmt': {
        emitExprStmt(ctx, lines, stmt.expr, level);
        return;
    }
    case 'returnStmt': {
        if (ctx.isDescribe) {
            const valExpr = stmt.value ? coerce(printExpr(ctx, stmt.value), 'Dict') : 'crate::value::Dict::default()';
            lines.push(`${pad}return ${valExpr};`);
            return;
        }
        if (ctx.inTrySync) {
            const lbl = ctx.tryLabel!;
            if (ctx.retTy === 'Void') {
                if (stmt.value) {
                    lines.push(`${pad}let _ = ${printExpr(ctx, stmt.value).code};`);
                }
                lines.push(`${pad}break '${lbl} Ok(Some(()));`);
            } else {
                const val = stmt.value ? coerce(printExpr(ctx, stmt.value), ctx.retTy) : defaultInitForTy(ctx.retTy);
                lines.push(`${pad}break '${lbl} Ok(Some(${val}));`);
            }
            return;
        }
        if (ctx.inTryAsync) {
            if (ctx.retTy === 'Void') {
                if (stmt.value) {
                    lines.push(`${pad}let _ = ${printExpr(ctx, stmt.value).code};`);
                }
                lines.push(`${pad}return Some(());`);
            } else {
                const val = stmt.value ? coerce(printExpr(ctx, stmt.value), ctx.retTy) : defaultInitForTy(ctx.retTy);
                lines.push(`${pad}return Some(${val});`);
            }
            return;
        }
        if (ctx.retTy === 'Void') {
            if (stmt.value) {
                const e = printExpr(ctx, stmt.value);
                if (e.ty === 'Void') {
                    lines.push(`${pad}${e.code};`);
                } else {
                    lines.push(`${pad}let _ = ${e.code};`);
                }
            }
            lines.push(`${pad}return;`);
            return;
        }
        const val = stmt.value ? coerce(printExpr(ctx, stmt.value), ctx.retTy) : defaultInitForTy(ctx.retTy);
        lines.push(`${pad}return ${val};`);
        return;
    }
    case 'throwStmt': {
        const errStr = printThrowExpr(ctx, stmt.expr);
        if (ctx.inTrySync) {
            lines.push(`${pad}break '${ctx.tryLabel!} Err((${errStr}).to_string());`);
            return;
        }
        lines.push(`${pad}panic!("{}", ${errStr});`);
        return;
    }
    case 'ifStmt': {
        const cond = printBoolExpr(ctx, stmt.cond);
        lines.push(`${pad}if ${cond} {`);
        printStmts(ctx, lines, stmt.thenBody, level + 1);
        if (stmt.elseBody && stmt.elseBody.length > 0) {
            if (stmt.elseBody.length === 1 && stmt.elseBody[0].kind === 'ifStmt' && !stmt.elseBody[0].comments?.leading?.length) {
                const elseLines: string[] = [];
                printStmt(ctx, elseLines, stmt.elseBody[0], level);
                if (elseLines.length > 0) {
                    elseLines[0] = `${pad}} else ${elseLines[0].trimStart()}`;
                    lines.push(...elseLines);
                }
            } else {
                lines.push(`${pad}} else {`);
                printStmts(ctx, lines, stmt.elseBody, level + 1);
                lines.push(`${pad}}`);
            }
        } else {
            lines.push(`${pad}}`);
        }
        return;
    }
    case 'forRange': {
        const v = rustIdent(stmt.varName);
        const prevTy = ctx.vars.get(stmt.varName);
        ctx.vars.set(stmt.varName, 'i64');
        const start = coerce(printExpr(ctx, stmt.start), 'i64');
        const end = coerce(printExpr(ctx, stmt.end), 'i64');
        const step = coerce(printExpr(ctx, stmt.step), 'i64');
        const endTmp = freshTmp(ctx, '__end');
        const stepTmp = freshTmp(ctx, '__step');
        const cmp = stmt.direction === 'up'
            ? (stmt.inclusive ? '<=' : '<')
            : (stmt.inclusive ? '>=' : '>');
        const stepOp = stmt.direction === 'up' ? '+=' : '-=';
        lines.push(`${pad}{`);
        lines.push(`${pad}    let mut ${v}: i64 = ${start};`);
        lines.push(`${pad}    let ${endTmp}: i64 = ${end};`);
        lines.push(`${pad}    let ${stepTmp}: i64 = ${step};`);
        lines.push(`${pad}    while ${v} ${cmp} ${endTmp} {`);
        printStmts(ctx, lines, stmt.body, level + 2);
        lines.push(`${pad}        ${v} ${stepOp} ${stepTmp};`);
        lines.push(`${pad}    }`);
        lines.push(`${pad}}`);
        if (prevTy !== undefined) ctx.vars.set(stmt.varName, prevTy); else ctx.vars.delete(stmt.varName);
        return;
    }
    case 'forLoop': {
        const firstFlag = freshTmp(ctx, '__first');
        lines.push(`${pad}{`);
        if (stmt.init) {
            printStmt(ctx, lines, stmt.init, level + 1);
        }
        lines.push(`${pad}    let mut ${firstFlag}: bool = true;`);
        const condStr = stmt.cond ? printBoolExpr(ctx, stmt.cond) : 'true';
        if (stmt.update) {
            const updLines: string[] = [];
            emitExprStmt(ctx, updLines, stmt.update, 0);
            const updInline = updLines.map((l) => l.trim()).join(' ');
            lines.push(`${pad}    while { if !${firstFlag} { ${updInline} } ${firstFlag} = false; ${condStr} } {`);
        } else {
            lines.push(`${pad}    while ${condStr} {`);
        }
        printStmts(ctx, lines, stmt.body, level + 2);
        lines.push(`${pad}    }`);
        lines.push(`${pad}}`);
        return;
    }
    case 'forOf': {
        const v = rustIdent(stmt.varName);
        const elemTy = irTypeToRustTy(stmt.varType);
        const prevTy = ctx.vars.get(stmt.varName);
        ctx.vars.set(stmt.varName, elemTy);
        const tmpIter = freshTmp(ctx, '__iter');
        const iterExpr = printExpr(ctx, stmt.iterable);
        lines.push(`${pad}let ${tmpIter}: crate::value::List = ${coerce(iterExpr, 'List')};`);
        lines.push(`${pad}for __item in ${tmpIter}.iter().cloned() {`);
        lines.push(`${pad}    let mut ${v}: ${rustTyToSyntax(elemTy)} = ${coerce(typed('__item', 'Value'), elemTy)};`);
        printStmts(ctx, lines, stmt.body, level + 1);
        lines.push(`${pad}}`);
        if (prevTy !== undefined) ctx.vars.set(stmt.varName, prevTy); else ctx.vars.delete(stmt.varName);
        return;
    }
    case 'forIn': {
        const v = rustIdent(stmt.varName);
        const prevTy = ctx.vars.get(stmt.varName);
        ctx.vars.set(stmt.varName, 'String');
        const tmpDict = freshTmp(ctx, '__dict');
        const objExpr = printExpr(ctx, stmt.object);
        lines.push(`${pad}let ${tmpDict}: crate::value::Dict = ${coerce(objExpr, 'Dict')};`);
        lines.push(`${pad}for ${v} in ${tmpDict}.keys().cloned() {`);
        printStmts(ctx, lines, stmt.body, level + 1);
        lines.push(`${pad}}`);
        if (prevTy !== undefined) ctx.vars.set(stmt.varName, prevTy); else ctx.vars.delete(stmt.varName);
        return;
    }
    case 'whileStmt': {
        lines.push(`${pad}while ${printBoolExpr(ctx, stmt.cond)} {`);
        printStmts(ctx, lines, stmt.body, level + 1);
        lines.push(`${pad}}`);
        return;
    }
    case 'switchStmt': {
        const discrTmp = freshTmp(ctx, '__sw');
        const discrExpr = printExpr(ctx, stmt.discr);
        const discrTy: RustTy = discrExpr.ty === 'StrRef' ? 'String' : discrExpr.ty;
        lines.push(`${pad}{`);
        lines.push(`${pad}    let ${discrTmp}: ${rustTyToSyntax(discrTy)} = ${coerce(discrExpr, discrTy)};`);
        let first = true;
        for (const c of stmt.cases) {
            if (c.test) {
                const tExpr = printExpr(ctx, c.test);
                const cond = (discrTy === 'String' && (tExpr.ty === 'StrRef' || tExpr.ty === 'String'))
                    ? `${discrTmp}.as_str() == ${toStrArg(tExpr)}`
                    : (discrTy === 'i64' && tExpr.ty === 'i64')
                        ? `${discrTmp} == (${tExpr.code})`
                        : `${coerce(typed(`${discrTmp}.clone()`, discrTy), 'Value')} == ${coerce(tExpr, 'Value')}`;
                lines.push(`${pad}    ${first ? 'if' : '} else if'} ${cond} {`);
                first = false;
            } else {
                lines.push(`${pad}    ${first ? '{' : '} else {'}`);
                first = false;
            }
            printStmts(ctx, lines, c.body.filter((s) => s.kind !== 'breakStmt'), level + 2);
        }
        if (!first) {
            lines.push(`${pad}    }`);
        }
        lines.push(`${pad}}`);
        return;
    }
    case 'tryStmt': {
        const resTmp = freshTmp(ctx, '__try');
        const retSyntax = rustTyToSyntax(ctx.retTy);
        const prevSync = ctx.inTrySync;
        const prevAsync = ctx.inTryAsync;
        const prevLabel = ctx.tryLabel;
        const prevCatch = ctx.catchVar;
        if (ctx.isAsync) {
            ctx.inTryAsync = true;
            lines.push(`${pad}let ${resTmp} = futures::FutureExt::catch_unwind(std::panic::AssertUnwindSafe(async {`);
            printStmts(ctx, lines, stmt.tryBody, level + 1);
            lines.push(`${pad}    #[allow(unreachable_code)]`);
            lines.push(`${pad}    None::<${retSyntax}>`);
            lines.push(`${pad}})).await;`);
            ctx.inTryAsync = prevAsync;
            lines.push(`${pad}if let Ok(Some(__ret)) = ${resTmp} {`);
            lines.push(`${pad}    return __ret;`);
            if (stmt.catchBody && stmt.catchBody.length > 0) {
                const errName = stmt.catchVar ?? '__err';
                const rn = rustIdent(errName);
                lines.push(`${pad}} else if let Err(__payload) = ${resTmp} {`);
                lines.push(`${pad}    let ${rn} = crate::error::CaughtError::from_panic(__payload);`);
                ctx.catchVar = errName;
                printStmts(ctx, lines, stmt.catchBody, level + 1);
                ctx.catchVar = prevCatch;
            }
            lines.push(`${pad}}`);
        } else {
            // Sync try/catch: labeled block returning Result<Option<Ret>, String> — ZERO closures!
            const lbl = freshTmp(ctx, '__try_blk');
            ctx.inTrySync = true;
            ctx.tryLabel = lbl;
            lines.push(`${pad}let ${resTmp}: Result<Option<${retSyntax}>, String> = ('${lbl}: {`);
            printStmts(ctx, lines, stmt.tryBody, level + 1);
            lines.push(`${pad}    #[allow(unreachable_code)]`);
            lines.push(`${pad}    Ok(None)`);
            lines.push(`${pad}});`);
            ctx.inTrySync = prevSync;
            ctx.tryLabel = prevLabel;
            lines.push(`${pad}if let Ok(Some(__ret)) = ${resTmp} {`);
            lines.push(`${pad}    return __ret;`);
            if (stmt.catchBody && stmt.catchBody.length > 0) {
                const errName = stmt.catchVar ?? '__err';
                const rn = rustIdent(errName);
                lines.push(`${pad}} else if let Err(__try_err) = ${resTmp} {`);
                lines.push(`${pad}    let ${rn} = crate::error::CaughtError::from_panic(Box::new(__try_err));`);
                ctx.catchVar = errName;
                printStmts(ctx, lines, stmt.catchBody, level + 1);
                ctx.catchVar = prevCatch;
            }
            lines.push(`${pad}}`);
        }
        if (stmt.finallyBody && stmt.finallyBody.length > 0) {
            printStmts(ctx, lines, stmt.finallyBody, level);
        }
        return;
    }
    case 'breakStmt':
        lines.push(`${pad}break;`);
        return;
    case 'continueStmt':
        lines.push(`${pad}continue;`);
        return;
    case 'blockStmt':
        lines.push(`${pad}{`);
        printStmts(ctx, lines, stmt.body, level + 1);
        lines.push(`${pad}}`);
        return;
    default:
        assertNever(stmt, 'printStmt');
    }
}

// ---------------------------------------------------------------------------
// Assignments, Mutations, Array Push, Dict Delete (zero closures, zero match Value::)
// ---------------------------------------------------------------------------

function collectAccessChain(expr: IRExpr): { root: IRExpr; keys: IRExpr[] } | null {
    const keys: IRExpr[] = [];
    let cur: IRExpr = expr;
    while (true) {
        if (cur.kind === 'dictGet') {
            keys.unshift(cur.key);
            cur = cur.target;
        } else if (cur.kind === 'arrGet') {
            keys.unshift(cur.index);
            cur = cur.target;
        } else if (cur.kind === 'propGet' && cur.target.kind !== 'thisRef') {
            keys.unshift({ kind: 'strLit', value: cur.prop, type: { kind: 'string' } });
            cur = cur.target;
        } else {
            break;
        }
    }
    if (keys.length === 0) return null;
    return { root: cur, keys };
}

function emitValueMutatePath(ctx: RustMethodContext, lines: string[], rootMutExpr: string, keys: IRExpr[], valExpr: string, level: number): void {
    const pad = ind(ctx, level);
    const vTmp = freshTmp(ctx, '__val');
    lines.push(`${pad}{`);
    lines.push(`${pad}    let ${vTmp} = ${valExpr};`);
    const keyTmps: Array<{ name: string; strName: string }> = [];
    for (const k of keys) {
        const ke = printExpr(ctx, k);
        const kt = freshTmp(ctx, '__k');
        const ks = freshTmp(ctx, '__ks');
        lines.push(`${pad}    let ${kt} = ${coerce(ke, 'Value')};`);
        lines.push(`${pad}    let ${ks} = ${coerce(ke, 'String')};`);
        keyTmps.push({ name: kt, strName: ks });
    }
    let cur = rootMutExpr;
    for (let i = 0; i < keyTmps.length - 1; i++) {
        const { strName } = keyTmps[i];
        const nextCur = freshTmp(ctx, '__m');
        lines.push(`${pad}    if !matches!(${cur}, Value::Dict(_)) { *${cur} = Value::Map(indexmap::IndexMap::new()); }`);
        lines.push(`${pad}    let ${nextCur}: &mut Value = if let Value::Dict(__d) = ${cur} { std::sync::Arc::make_mut(__d).entry(${strName}).or_insert(Value::Map(indexmap::IndexMap::new())) } else { unreachable!() };`);
        cur = nextCur;
    }
    const last = keyTmps[keyTmps.length - 1];
    lines.push(`${pad}    if let Value::Dict(__d) = ${cur} {`);
    lines.push(`${pad}        if matches!(${last.strName}.as_str(), "timestamp" | "datetime" | "nonce" | "symbol" | "checksum" | "cache") && __d.contains_key("__book_id") {`);
    lines.push(`${pad}            let mut __b = crate::pro::order_book::Book::from_value(Value::Dict(std::sync::Arc::clone(__d)));`);
    lines.push(`${pad}            __b.set_book_meta(${last.strName}.as_str(), ${vTmp});`);
    lines.push(`${pad}        } else {`);
    lines.push(`${pad}            std::sync::Arc::make_mut(__d).insert(${last.strName}, ${vTmp});`);
    lines.push(`${pad}        }`);
    lines.push(`${pad}    } else if let Value::Arr(__a) = ${cur} {`);
    lines.push(`${pad}        if let Some(__i) = ${last.name}.as_i64() {`);
    lines.push(`${pad}            let __v = std::sync::Arc::make_mut(__a);`);
    lines.push(`${pad}            if __i >= 0 && (__i as usize) < __v.len() { __v[__i as usize] = ${vTmp}; }`);
    lines.push(`${pad}        }`);
    lines.push(`${pad}    }`);
    lines.push(`${pad}}`);
}

function emitAssign(ctx: RustMethodContext, lines: string[], target: IRExpr, value: IRExpr, level: number): void {
    const pad = ind(ctx, level);
    // 1. Direct local variable assignment
    if (target.kind === 'varRef') {
        const rn = rustIdent(target.name);
        const ty = lookupVarTy(ctx, target.name);
        const rhs = isNullLit(value) ? defaultInitForTy(ty) : coerce(printExpr(ctx, value), ty);
        lines.push(`${pad}${rn} = ${rhs};`);
        return;
    }
    // 2. Direct `this.<field> = value`
    if (target.kind === 'propGet' && target.target.kind === 'thisRef') {
        const field = EXCHANGE_FIELDS[target.prop];
        const val = printExpr(ctx, value);
        if (field) {
            switch (field.kind) {
            case 'value':
                lines.push(`${pad}self.${field.rustField} = ${coerce(val, 'Value')};`);
                return;
            case 'opt_string':
                lines.push(`${pad}self.${field.rustField} = ${coerce(val, 'OptString')};`);
                return;
            case 'dict':
                lines.push(`${pad}self.${field.rustField} = ${coerce(val, 'Dict')};`);
                return;
            case 'opt_dict':
                lines.push(`${pad}self.${field.rustField} = ${coerce(val, 'OptDict')};`);
                return;
            case 'list':
                lines.push(`${pad}self.${field.rustField} = ${coerce(val, 'List')};`);
                return;
            case 'opt_cache':
                lines.push(`${pad}self.${field.rustField} = ${coerce(val, 'OptCache')};`);
                return;
            case 'book_map': {
                const dCode = coerce(val, 'Dict');
                lines.push(`${pad}{ let __d = ${dCode}; let mut __drop: Vec<String> = Vec::new(); for __k in self.${field.rustField}.keys() { if !__d.contains_key(__k) { __drop.push(__k.clone()); } } for __k in __drop { self.${field.rustField}.shift_remove(&__k); } for (__k, __v) in __d.iter() { let __b: Option<crate::pro::order_book::Book> = Option::from(__v.clone()); crate::pro::cache::CacheStore::put(&mut self.${field.rustField}, __k, __b); } }`);
                return;
            }
            case 'cache_map': {
                const dCode = coerce(val, 'Dict');
                lines.push(`${pad}{ let __d = ${dCode}; let mut __drop: Vec<String> = Vec::new(); for __k in self.${field.rustField}.keys() { if !__d.contains_key(__k) { __drop.push(__k.clone()); } } for __k in __drop { self.${field.rustField}.shift_remove(&__k); } for (__k, __v) in __d.iter() { let __c: Option<crate::pro::cache::Cache> = Option::from(__v.clone()); crate::pro::cache::CacheStore::put(&mut self.${field.rustField}, __k, __c); } }`);
                return;
            }
            case 'cache_shelf': {
                const dCode = coerce(val, 'Dict');
                lines.push(`${pad}{ let __d = ${dCode}; let mut __drop: Vec<String> = Vec::new(); for __k in self.${field.rustField}.keys() { if !__d.contains_key(__k) { __drop.push(__k.clone()); } } for __k in __drop { self.${field.rustField}.shift_remove(&__k); } for (__k, __v) in __d.iter() { if let Value::Dict(__inner) = __v { crate::pro::cache::CacheShelves::ensure(&mut self.${field.rustField}, __k); if let Some(__m) = self.${field.rustField}.get_mut(__k) { let mut __idrop: Vec<String> = Vec::new(); for __ik in __m.keys() { if !__inner.contains_key(__ik) { __idrop.push(__ik.clone()); } } for __ik in __idrop { __m.shift_remove(&__ik); } } for (__ik, __iv) in __inner.iter() { let __c: Option<crate::pro::cache::Cache> = Option::from(__iv.clone()); crate::pro::cache::CacheShelves::put2(&mut self.${field.rustField}, __k, __ik, __c); } } } }`);
                return;
            }
            default:
                return assertNever(field.kind, 'emitAssign.field');
            }
        }
        lines.push(`${pad}self.${rustIdent(target.prop)} = ${coerce(val, 'Value')};`);
        return;
    }
    // 3. Precise fields
    if (target.kind === 'propGet' && target.target.kind === 'varRef' && lookupVarTy(ctx, target.target.name) === 'Precise') {
        const rn = rustIdent(target.target.name);
        const val = printExpr(ctx, value);
        if (target.prop === 'decimals') {
            lines.push(`${pad}${rn}.decimals = ${coerce(val, 'i64')};`);
            return;
        }
        if (target.prop === 'integer') {
            lines.push(`${pad}${rn}.integer = ${coerce(val, 'String')};`);
            return;
        }
    }
    // 4. Indexed / chained assignments
    const chain = collectAccessChain(target);
    if (chain) {
        const { root, keys } = chain;
        // 4a. `this.<field>[k]... = val`
        if (root.kind === 'propGet' && root.target.kind === 'thisRef') {
            const field = EXCHANGE_FIELDS[root.prop];
            if (field) {
                const val = printExpr(ctx, value);
                if (field.kind === 'book_map' && keys.length === 1) {
                    const k = printExpr(ctx, keys[0]);
                    const bVal = (val.ty === 'Book' || val.ty === 'OptBook') ? val.code : coerce(val, 'OptBook');
                    lines.push(`${pad}crate::pro::cache::CacheStore::put(&mut self.${field.rustField}, ${toCacheKeyRef(k)}, ${bVal});`);
                    return;
                }
                if (field.kind === 'cache_map' && keys.length === 1) {
                    const k = printExpr(ctx, keys[0]);
                    const cVal = (val.ty === 'Cache' || val.ty === 'OptCache') ? val.code : coerce(val, 'OptCache');
                    lines.push(`${pad}crate::pro::cache::CacheStore::put(&mut self.${field.rustField}, ${toCacheKeyRef(k)}, ${cVal});`);
                    return;
                }
                if (field.kind === 'cache_shelf' && keys.length === 1) {
                    const k = printExpr(ctx, keys[0]);
                    lines.push(`${pad}crate::pro::cache::CacheShelves::ensure(&mut self.${field.rustField}, ${toCacheKeyRef(k)});`);
                    return;
                }
                if (field.kind === 'cache_shelf' && keys.length === 2) {
                    const k0 = printExpr(ctx, keys[0]);
                    const k1 = printExpr(ctx, keys[1]);
                    const cVal = (val.ty === 'Cache' || val.ty === 'OptCache') ? val.code : coerce(val, 'OptCache');
                    lines.push(`${pad}crate::pro::cache::CacheShelves::put2(&mut self.${field.rustField}, ${toCacheKeyRef(k0)}, ${toCacheKeyRef(k1)}, ${cVal});`);
                    return;
                }
                if (field.kind === 'dict' && keys.length === 1) {
                    const k = coerce(printExpr(ctx, keys[0]), 'String');
                    lines.push(`${pad}std::sync::Arc::make_mut(&mut self.${field.rustField}).insert(${k}, ${coerce(val, 'Value')});`);
                    return;
                }
                if (field.kind === 'dict') {
                    const tmp = freshTmp(ctx, '__fd');
                    lines.push(`${pad}{ let mut ${tmp} = Value::Dict(std::sync::Arc::clone(&self.${field.rustField}));`);
                    emitValueMutatePath(ctx, lines, `&mut ${tmp}`, keys, coerce(val, 'Value'), level + 1);
                    lines.push(`${pad}    if let Value::Dict(__d) = ${tmp} { self.${field.rustField} = __d; } }`);
                    return;
                }
                if (field.kind === 'opt_dict') {
                    const tmp = freshTmp(ctx, '__fd');
                    lines.push(`${pad}{ let mut ${tmp} = if let Some(__d) = self.${field.rustField}.clone() { Value::Dict(__d) } else { Value::Map(indexmap::IndexMap::new()) };`);
                    emitValueMutatePath(ctx, lines, `&mut ${tmp}`, keys, coerce(val, 'Value'), level + 1);
                    lines.push(`${pad}    if let Value::Dict(__d) = ${tmp} { self.${field.rustField} = Some(__d); } }`);
                    return;
                }
                if (field.kind === 'value') {
                    emitValueMutatePath(ctx, lines, `&mut self.${field.rustField}`, keys, coerce(val, 'Value'), level);
                    return;
                }
            }
        }
        // 4b. `client.subscriptions = ...` / `client.subscriptions[k] = val`
        if (root.kind === 'varRef' && keys[0].kind === 'strLit' && keys[0].value === 'subscriptions') {
            const rty = lookupVarTy(ctx, root.name);
            if (rty === 'ClientHandle' || rty === 'ClientHandleRef') {
                const rn = rustIdent(root.name);
                if (keys.length === 1) {
                    if (value.kind === 'methodCall' && value.receiver.kind === 'thisRef' && value.method === 'omit' && value.args.length >= 2) {
                        const kExpr = printExpr(ctx, value.args[1]);
                        if (kExpr.ty === 'List' || kExpr.ty === 'VecValue') {
                            lines.push(`${pad}for __ki in (${kExpr.code}).iter() { ${rn}.remove_subscription(__ki.as_str()); }`);
                        } else if (kExpr.ty === 'String' || kExpr.ty === 'StrRef' || kExpr.ty === 'OptString') {
                            lines.push(`${pad}${rn}.remove_subscription(${toOptStrArg(kExpr)});`);
                        } else {
                            lines.push(`${pad}{ let __k = ${coerce(kExpr, 'Value')}; if let Value::Arr(__ks) = &__k { for __ki in __ks.iter() { ${rn}.remove_subscription(__ki.as_str()); } } else { ${rn}.remove_subscription(__k.as_str()); } }`);
                        }
                        return;
                    }
                    const newDict = coerce(printExpr(ctx, value), 'Dict');
                    lines.push(`${pad}{ let __nd = ${newDict}; let __old = ${rn}.subscriptions.clone(); for __ok in __old.keys() { if !__nd.contains_key(__ok) { ${rn}.remove_subscription(__ok.as_str()); } } for (__nk, __nv) in __nd.iter() { if __old.get(__nk) != Some(__nv) { ${rn}.add_subscription(__nk.as_str(), __nv.clone()); } } }`);
                    return;
                }
                if (keys.length === 2) {
                    const k = printExpr(ctx, keys[1]);
                    const v = coerce(printExpr(ctx, value), 'Value');
                    lines.push(`${pad}${rn}.add_subscription(${toStrArg(k)}, ${v});`);
                    return;
                }
            }
        }
        // 4c. `local[k]... = val`
        if (root.kind === 'varRef') {
            const rn = rustIdent(root.name);
            const rty = lookupVarTy(ctx, root.name);
            const val = printExpr(ctx, value);
            // Direct OrderBook metadata write: `orderbook['nonce'] = val`, `orderbook['timestamp'] = val`, etc.
            if ((rty === 'Book' || rty === 'OptBook') && keys.length === 1 && keys[0].kind === 'strLit') {
                lines.push(`${pad}${rn}.set_book_meta(${escapeRustString(keys[0].value)}, ${coerce(val, 'Value')});`);
                return;
            }
            // Direct single-key Dict write: `request['symbol'] = ...`
            if (rty === 'Dict' && keys.length === 1) {
                const k = coerce(printExpr(ctx, keys[0]), 'String');
                lines.push(`${pad}std::sync::Arc::make_mut(&mut ${rn}).insert(${k}, ${coerce(val, 'Value')});`);
                return;
            }
            if (rty === 'OptDict' && keys.length === 1) {
                const k = coerce(printExpr(ctx, keys[0]), 'String');
                lines.push(`${pad}if let Some(__d) = &mut ${rn} { std::sync::Arc::make_mut(__d).insert(${k}, ${coerce(val, 'Value')}); }`);
                return;
            }
            // Direct single-index List write
            if (rty === 'List' && keys.length === 1) {
                const i = coerce(printExpr(ctx, keys[0]), 'i64');
                lines.push(`${pad}{ let __i = ${i}; let __v = std::sync::Arc::make_mut(&mut ${rn}); if __i >= 0 && (__i as usize) < __v.len() { __v[__i as usize] = ${coerce(val, 'Value')}; } }`);
                return;
            }
            // Multi-level Dict / OptDict / Value path
            if (rty === 'Dict') {
                const tmp = freshTmp(ctx, '__dv');
                lines.push(`${pad}{ let mut ${tmp} = Value::Dict(std::sync::Arc::clone(&${rn}));`);
                emitValueMutatePath(ctx, lines, `&mut ${tmp}`, keys, coerce(val, 'Value'), level + 1);
                lines.push(`${pad}    if let Value::Dict(__d) = ${tmp} { ${rn} = __d; } }`);
                return;
            }
            if (rty === 'OptDict') {
                const tmp = freshTmp(ctx, '__dv');
                lines.push(`${pad}{ let mut ${tmp} = if let Some(__d) = ${rn}.clone() { Value::Dict(__d) } else { Value::Map(indexmap::IndexMap::new()) };`);
                emitValueMutatePath(ctx, lines, `&mut ${tmp}`, keys, coerce(val, 'Value'), level + 1);
                lines.push(`${pad}    if let Value::Dict(__d) = ${tmp} { ${rn} = Some(__d); } }`);
                return;
            }
            if (rty === 'Value') {
                emitValueMutatePath(ctx, lines, `&mut ${rn}`, keys, coerce(val, 'Value'), level);
                return;
            }
            lines.push(`${pad}let _ = ${val.code};`);
            return;
        }
    }
    lines.push(`${pad}let _ = ${printExpr(ctx, value).code};`);
}

function emitCompoundAssign(
    ctx: RustMethodContext,
    lines: string[],
    op: 'numAdd' | 'strConcat' | 'sub' | 'mul' | 'div' | 'mod',
    target: IRExpr,
    value: IRExpr,
    level: number,
): void {
    const pad = ind(ctx, level);
    if (target.kind === 'varRef') {
        const rn = rustIdent(target.name);
        const ty = lookupVarTy(ctx, target.name);
        if (op === 'strConcat' && ty === 'String') {
            const v = printExpr(ctx, value);
            lines.push(`${pad}${rn}.push_str(${toStrArg(v)});`);
            return;
        }
        if ((op === 'numAdd' || op === 'sub' || op === 'mul' || op === 'mod') && ty === 'i64') {
            const sym = op === 'numAdd' ? '+=' : op === 'sub' ? '-=' : op === 'mul' ? '*=' : '%=';
            lines.push(`${pad}${rn} ${sym} ${coerce(printExpr(ctx, value), 'i64')};`);
            return;
        }
        if ((op === 'numAdd' || op === 'sub' || op === 'mul' || op === 'div' || op === 'mod') && ty === 'f64') {
            const sym = op === 'numAdd' ? '+=' : op === 'sub' ? '-=' : op === 'mul' ? '*=' : op === 'div' ? '/=' : '%=';
            lines.push(`${pad}${rn} ${sym} ${coerce(printExpr(ctx, value), 'f64')};`);
            return;
        }
    }
    const rhs: IRExpr = op === 'numAdd'
        ? { kind: 'numAdd', left: target, right: value, type: target.type }
        : op === 'strConcat'
            ? { kind: 'strConcat', left: target, right: value, type: { kind: 'string' } }
            : { kind: 'arith', op, left: target, right: value, type: target.type };
    emitAssign(ctx, lines, target, rhs, level);
}

function emitExprStmt(ctx: RustMethodContext, lines: string[], expr: IRExpr, level: number): void {
    const pad = ind(ctx, level);
    if (expr.kind === 'arrPush') {
        emitArrPush(ctx, lines, expr.target, expr.item, level);
        return;
    }
    if (expr.kind === 'dictDelete') {
        emitDictDelete(ctx, lines, expr.target, expr.key, level);
        return;
    }
    if (expr.kind === 'update') {
        const delta: IRExpr = { kind: 'intLit', value: 1, type: { kind: 'int' } };
        emitCompoundAssign(ctx, lines, expr.op === 'inc' ? 'numAdd' : 'sub', expr.operand, delta, level);
        return;
    }
    if (expr.kind === 'dictSet') {
        emitAssign(ctx, lines, { kind: 'dictGet', target: expr.target, key: expr.key, type: expr.value.type }, expr.value, level);
        return;
    }
    if (expr.kind === 'arrSet') {
        emitAssign(ctx, lines, { kind: 'arrGet', target: expr.target, index: expr.index, type: expr.value.type }, expr.value, level);
        return;
    }
    if (expr.kind === 'propSet') {
        emitAssign(ctx, lines, { kind: 'propGet', target: expr.target, prop: expr.prop, type: expr.value.type }, expr.value, level);
        return;
    }
    if (expr.kind === 'arrReverse' && expr.target.kind === 'varRef') {
        const rn = rustIdent(expr.target.name);
        const ty = lookupVarTy(ctx, expr.target.name);
        if (ty === 'List') {
            lines.push(`${pad}std::sync::Arc::make_mut(&mut ${rn}).reverse();`);
            return;
        }
        if (ty === 'OptList') {
            lines.push(`${pad}if let Some(__a) = &mut ${rn} { std::sync::Arc::make_mut(__a).reverse(); }`);
            return;
        }
        if (ty === 'Value') {
            lines.push(`${pad}if let Value::Arr(__a) = &mut ${rn} { std::sync::Arc::make_mut(__a).reverse(); }`);
            return;
        }
    }
    const e = printExpr(ctx, expr);
    if (e.ty === 'Void') {
        lines.push(`${pad}${e.code};`);
    } else {
        lines.push(`${pad}let _ = ${e.code};`);
    }
}

function emitArrPush(ctx: RustMethodContext, lines: string[], target: IRExpr, item: IRExpr, level: number): void {
    const pad = ind(ctx, level);
    const itemVal = coerce(printExpr(ctx, item), 'Value');
    if (target.kind === 'varRef') {
        const rn = rustIdent(target.name);
        const ty = lookupVarTy(ctx, target.name);
        if (ty === 'List') {
            lines.push(`${pad}std::sync::Arc::make_mut(&mut ${rn}).push(${itemVal});`);
            return;
        }
        if (ty === 'OptList') {
            lines.push(`${pad}if let Some(__a) = &mut ${rn} { std::sync::Arc::make_mut(__a).push(${itemVal}); }`);
            return;
        }
        if (ty === 'VecValue') {
            lines.push(`${pad}${rn}.push(${itemVal});`);
            return;
        }
        if (ty === 'VecString') {
            lines.push(`${pad}${rn}.push(${coerce(printExpr(ctx, item), 'String')});`);
            return;
        }
        if (ty === 'Value') {
            lines.push(`${pad}if let Value::Arr(__a) = &mut ${rn} { std::sync::Arc::make_mut(__a).push(${itemVal}); }`);
            return;
        }
    }
    const chain = collectAccessChain(target);
    if (chain && chain.root.kind === 'varRef') {
        const rn = rustIdent(chain.root.name);
        const rty = lookupVarTy(ctx, chain.root.name);
        const lastKey = chain.keys[chain.keys.length - 1];
        if (chain.keys.length === 1 && lastKey.kind === 'strLit' && lastKey.value === 'cache' && (rty === 'Book' || rty === 'OptBook')) {
            lines.push(`${pad}${rn}.cache_push(${itemVal});`);
            return;
        }
        const kStr = coerce(printExpr(ctx, lastKey), 'String');
        if (rty === 'Dict') {
            lines.push(`${pad}{ let __v = ${itemVal}; let __ks = ${kStr}; if let Some(Value::Arr(__a)) = std::sync::Arc::make_mut(&mut ${rn}).get_mut(&__ks) { std::sync::Arc::make_mut(__a).push(__v); } }`);
            return;
        }
        if (rty === 'Value') {
            lines.push(`${pad}{ let __v = ${itemVal}; let __ks = ${kStr}; if let Value::Dict(__d) = &mut ${rn} { if let Some(Value::Arr(__a)) = std::sync::Arc::make_mut(__d).get_mut(&__ks) { std::sync::Arc::make_mut(__a).push(__v); } } }`);
            return;
        }
    }
    lines.push(`${pad}let _ = ${itemVal};`);
}

function emitDictDelete(ctx: RustMethodContext, lines: string[], target: IRExpr, key: IRExpr, level: number): void {
    const pad = ind(ctx, level);
    const kExpr = printExpr(ctx, key);
    if (target.kind === 'varRef') {
        const rn = rustIdent(target.name);
        const ty = lookupVarTy(ctx, target.name);
        if (ty === 'Dict') {
            lines.push(`${pad}std::sync::Arc::make_mut(&mut ${rn}).shift_remove(${toStrArg(kExpr)});`);
            return;
        }
        if (ty === 'OptDict') {
            lines.push(`${pad}if let Some(__d) = &mut ${rn} { std::sync::Arc::make_mut(__d).shift_remove(${toStrArg(kExpr)}); }`);
            return;
        }
        if (ty === 'Value') {
            lines.push(`${pad}if let Value::Dict(__d) = &mut ${rn} { std::sync::Arc::make_mut(__d).shift_remove(${toStrArg(kExpr)}); }`);
            return;
        }
    }
    if (target.kind === 'propGet' && target.target.kind === 'thisRef') {
        const field = EXCHANGE_FIELDS[target.prop];
        if (field?.kind === 'dict') {
            lines.push(`${pad}std::sync::Arc::make_mut(&mut self.${field.rustField}).shift_remove(${toStrArg(kExpr)});`);
            return;
        }
        if (field?.kind === 'book_map' || field?.kind === 'cache_map') {
            lines.push(`${pad}crate::pro::cache::CacheStore::forget(&mut self.${field.rustField}, ${toCacheKeyRef(kExpr)});`);
            return;
        }
        if (field?.kind === 'cache_shelf') {
            lines.push(`${pad}crate::pro::cache::CacheShelves::forget(&mut self.${field.rustField}, ${toCacheKeyRef(kExpr)});`);
            return;
        }
    }
    if (target.kind === 'dictGet' && target.target.kind === 'propGet' && target.target.target.kind === 'thisRef') {
        const field = EXCHANGE_FIELDS[target.target.prop];
        if (field?.kind === 'cache_shelf') {
            const sym = printExpr(ctx, target.key);
            lines.push(`${pad}crate::pro::cache::CacheShelves::forget2(&mut self.${field.rustField}, ${toCacheKeyRef(sym)}, ${toCacheKeyRef(kExpr)});`);
            return;
        }
    }
    if (target.kind === 'propGet' && (target.prop === 'subscriptions' || target.prop === 'futures')) {
        const recv = printExpr(ctx, target.target);
        const rmFn = target.prop === 'subscriptions' ? 'remove_subscription' : 'remove_future';
        if (recv.ty === 'ClientHandle' && target.target.kind === 'varRef') {
            lines.push(`${pad}${rustIdent(target.target.name)}.${rmFn}(${toOptStrArg(kExpr)});`);
            return;
        }
        lines.push(`${pad}{ let mut __c = crate::pro::ws_client::ClientHandle::from_value(&(${coerce(recv, 'Value')})); __c.${rmFn}(${toOptStrArg(kExpr)}); }`);
        return;
    }
    lines.push(`${pad}let _ = ${kExpr.code};`);
}
