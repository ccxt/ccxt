// Exhaustive-switch typed statement printer for the Rust Typed IR printer.
// Native typed `let`, native tuple destructuring, zero closures, zero `match Value::`.

import {
    assertNever,
    unwrapNullable,
    type IRComments,
    type IRExpr,
    type IRStmt,
    type IRType,
} from '../../types.js';
import { indentOf, splitCommentLines } from '../../printer.js';
import { everyIRChild, type IRNode } from '../../walk.js';
import { BASE_CALL_SPECS, EXCHANGE_FIELDS } from './contracts.js';
import { exchangeField, freshTmp, lookupVarTy, type RustMethodContext } from './context.js';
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
    // A shadowing declaration must not change the type of later outer reads.
    const outer = ctx.vars;
    const outerRows = ctx.cacheRows;
    if (stmts !== ctx.method.body) {
        ctx.vars = new Map(outer);
        ctx.cacheRows = new Map(outerRows);
    }
    for (let i = 0; i < stmts.length; i++) {
        const stmt = stmts[i];
        const next = stmts[i + 1];
        // `const col = result[key]; col.push(x)` must update the original
        // dictionary's Arc, not a detached copy. Fold only single-use aliases.
        if (ctx.base && stmt.kind === 'varDecl' && stmt.isConst && stmt.init?.kind === 'dictGet'
            && stmt.init.target.kind === 'varRef' && ctx.vars.get(stmt.init.target.name) === 'Dict'
            && (stmt.init.key.kind === 'varRef' || stmt.init.key.kind === 'strLit')
            && next?.kind === 'exprStmt' && next.expr.kind === 'arrPush'
            && next.expr.target.kind === 'varRef' && next.expr.target.name === stmt.name
            && everyNode([next.expr.item, ...stmts.slice(i + 2)], n => n.kind !== 'varRef' || n.name !== stmt.name)) {
            emitArrPush(ctx, lines, stmt.init, next.expr.item, level);
            i++;
            continue;
        }
        printStmt(ctx, lines, stmt, level);
    }
    ctx.vars = outer;
    ctx.cacheRows = outerRows;
}

const EXPLICIT_NON_NULL_RAW = new Set(['string', 'number', 'int', 'boolean', 'Dict', 'List', 'object']);

type VarDecl = Extract<IRStmt, { kind: 'varDecl' }>;
type LocalNode = IRStmt | IRExpr;

// Visit executable IR, including expressions inside entries, cases and loop updates.
// Never print ahead: the RHS may reference locals not yet in ctx.vars.
function everyNode(value: IRNode | readonly IRStmt[] | undefined, test: (node: LocalNode, parent?: LocalNode) => boolean, parent?: LocalNode): boolean {
    if (!value) return true;
    let curParent: IRNode | undefined = parent;
    const check = (node: IRNode): boolean => {
        if (!test(node, curParent)) return false;
        const prev = curParent;
        curParent = node;
        const ok = everyIRChild(node, check);
        curParent = prev;
        return ok;
    };
    if (Array.isArray(value)) {
        for (let i = 0; i < value.length; i++) {
            if (!check(value[i])) return false;
        }
        return true;
    }
    return check(value as IRNode);
}

export function readsIndexedRow(body: IRStmt[], name: string): boolean {
    return !everyNode(body, node => {
        if (node.kind === 'arrGet') return node.target.kind !== 'varRef' || node.target.name !== name;
        if (node.kind !== 'methodCall' || !node.method.startsWith('safe')) return true;
        const [row, key] = node.args;
        return !(row?.kind === 'varRef' && row.name === name && key?.kind === 'intLit');
    });
}

function bindsName(node: LocalNode, name: string): boolean {
    switch (node.kind) {
    case 'varDecl': return node.name === name;
    case 'forRange': case 'forOf': case 'forIn': return node.varName === name;
    case 'tryStmt': return node.catchVar === name;
    case 'lambda': return node.params.some((p) => p.name === name);
    case 'objectDestructure': return node.targets.some((t) => t.name === name);
    case 'arrayDestructure': return node.isConst && node.targets.some((t) => t?.name === name);
    default: return false;
    }
}

// A null initializer contributes absence, not a payload type. Require every
// non-null write (including destructuring assignments) to prove the same type.
function inferNullLocal(ctx: RustMethodContext, decl: VarDecl): RustTy {
    const name = decl.name;
    let result: RustTy | undefined;
    const accept = (type: IRType): boolean => {
        const t = unwrapNullable(type);
        if (t.kind !== 'string' && t.kind !== 'bool' && t.kind !== 'int' && t.kind !== 'float'
            && t.kind !== 'dict' && t.kind !== 'array' && t.kind !== 'bytes') return false;
        const ty = makeOptionalTy(irTypeToRustTy(t));
        result ??= ty;
        return result === ty;
    };
    const valid = everyNode(ctx.method.body, (node) => {
        if (node !== decl && bindsName(node, name)) return false;
        if (node.kind === 'assign' || node.kind === 'compoundAssign' || node.kind === 'dictSet'
            || node.kind === 'arrSet' || node.kind === 'propSet') {
            if (node.target.kind === 'varRef' && node.target.name === name) {
                // A direct field update on an established dictionary does not
                // replace the binding. Do not infer its type from a key alone.
                if (node.kind === 'dictSet' || node.kind === 'propSet') return result === 'OptDict';
                return node.kind === 'assign' && (isNullLit(node.value) || accept(node.value.type));
            }
            const root = collectAccessChain(node.target)?.root;
            if (root?.kind === 'varRef' && root.name === name) return false;
        }
        if (node.kind === 'update' && node.operand.kind === 'varRef' && node.operand.name === name) return false;
        if (node.kind === 'arrayDestructure') {
            const tuple = unwrapNullable(node.init.type);
            return node.targets.every((t, i) => t?.name !== name
                || (tuple.kind === 'tuple' && i < tuple.elems.length && accept(tuple.elems[i])));
        }
        return true;
    });
    return valid && result ? result : 'Value';
}

function inferCallLocal(ctx: RustMethodContext, decl: VarDecl): RustTy {
    const call = decl.init;
    if (call?.kind !== 'methodCall' || call.receiver.kind !== 'thisRef') return 'Value';
    // A handler table is emitted as string method names. A lookup can miss,
    // but cannot produce any other payload if the literal is never mutated.
    const source = call.args[0];
    if (call.method === 'safeValue' && call.args.length === 2 && source.kind === 'varRef' && ctx.vars.get(source.name) === 'Dict') {
        let found = false;
        const homogeneous = everyNode(ctx.method.body, (node) => {
            if (!bindsName(node, source.name)) return true;
            if (found || node.kind !== 'varDecl' || node.isMutated || node.init?.kind !== 'dictLit') return false;
            found = true;
            return node.init.entries.length > 0 && node.init.entries.every(({ spread, value }) => !spread
                && (value.kind === 'strLit' || (value.kind === 'propGet' && value.target.kind === 'thisRef' && value.isMethodRef)));
        });
        if (homogeneous && found) return 'OptString';
    }
    // A default argument alone is not a type guarantee. Strict comparisons
    // against bool literals already project Value via as_bool(); do it once.
    let compared = false;
    const onlyBool = everyNode(ctx.method.body, (node, parent) => {
        if (node !== decl && bindsName(node, decl.name)) return false;
        if (node.kind !== 'varRef' || node.name !== decl.name) return true;
        if (parent?.kind !== 'compare' || (parent.op !== 'eq' && parent.op !== 'neq')) return false;
        compared = true;
        return (parent.left === node ? parent.right : parent.left).kind === 'boolLit';
    });
    return onlyBool && compared ? 'OptBool' : 'Value';
}

function integralWrite(ctx: RustMethodContext, rhs: IRExpr): boolean {
    if (rhs.kind === 'varRef') return unwrapOptionalTy(lookupVarTy(ctx, rhs.name)) === 'i64';
    if (rhs.kind === 'paren' || rhs.kind === 'cast') return integralWrite(ctx, rhs.expr);
    if (rhs.kind === 'numAdd' || (rhs.kind === 'mathBinary' && rhs.op !== 'pow')
        || (rhs.kind === 'arith' && ['sub', 'mul', 'mod'].includes(rhs.op))) {
        return integralWrite(ctx, rhs.left) && !!rhs.right && integralWrite(ctx, rhs.right);
    }
    return unwrapNullable(rhs.type).kind === 'int';
}

// Reconcile writes with the initializer. TS permits batch requests to replace
// a map with a list, and some numeric API fields must remain decimal strings.
function reconcileWrites(ctx: RustMethodContext, stmt: VarDecl, initial: RustTy): RustTy {
    if (stmt.isConst || !stmt.isMutated) return initial;
    const scalar = (ty: RustTy) => unwrapOptionalTy(ty) === 'String' || ty === 'StrRef' ? 'string'
        : ['i64', 'f64'].includes(unwrapOptionalTy(ty)) ? 'number' : unwrapOptionalTy(ty);
    const start = scalar(initial);
    if (!['string', 'number', 'Dict', 'List'].includes(start)) return initial;
    const transport = ['sign', 'request', 'fetch2'].includes(ctx.method.name);
    let result = initial;
    let receivesEndpoint = false;
    let parsedAsRows = false;
    everyNode(ctx.method.body, node => {
        if (start === 'Dict' && node.kind === 'methodCall' && node.method.startsWith('parse')
            && BASE_CALL_SPECS[node.method]?.fixedArgs[0] === 'into_val'
            && node.args[0]?.kind === 'varRef' && node.args[0].name === stmt.name) parsedAsRows = true;
        if (node.kind !== 'assign' && node.kind !== 'compoundAssign') return true;
        if (node.target.kind !== 'varRef' || node.target.name !== stmt.name) return true;
        const rhs = node.value;
        if (isNullLit(rhs)) return true;
        if (rhs.kind === 'awaitExpr' && rhs.expr.kind === 'methodCall' && rhs.expr.isImplicitApi) receivesEndpoint = true;
        if (start === 'number' && integralWrite(ctx, rhs)) return true;
        const ty = rhs.kind === 'varRef' ? lookupVarTy(ctx, rhs.name)
            : rhs.kind === 'methodCall' && rhs.method === 'sum' && rhs.args.some(arg =>
                unwrapNullable(arg.type).kind === 'float' || (arg.kind === 'methodCall' && arg.method.startsWith('safeNumber'))) ? 'f64'
            : rhs.kind === 'arrayLit' || rhs.kind === 'arrSlice' ? 'List'
            : rhs.kind === 'dictLit' ? 'Dict' : irTypeToRustTy(rhs.type);
        const shape = scalar(ty);
        if (start === 'number' && unwrapOptionalTy(ty) === 'f64' && stmt.rawTypeName !== 'int' && stmt.rawTypeName !== 'Int') {
            result = isOptionalTy(result) ? 'OptF64' : 'f64';
        }
        if (node.kind === 'assign' && ((shape !== start && ['string', 'number', 'Dict', 'List'].includes(shape))
            || (transport && rhs.kind === 'varRef' && ty === 'Value' && start === 'Dict'))) {
            result = 'Value';
            return false;
        }
        return true;
    });
    // Unlike ordinary Dict reads, a row parser accepts both list and map
    // responses. EndpointBody<Dict> would discard a top-level array.
    return receivesEndpoint && parsedAsRows ? 'Value' : result;
}

function resolveVarDeclTy(ctx: RustMethodContext, stmt: VarDecl, initExpr: TypedExpr | null): RustTy {
    if (stmt.init?.kind === 'newExpr' && stmt.init.className === 'Precise') return 'Precise';
    if (initExpr?.ty === 'ClientHandle' || initExpr?.ty === 'ClientHandleRef') return 'ClientHandle';
    if (initExpr?.ty === 'RestInstance') return 'RestInstance';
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
    // Selecting a number from a boxed array must preserve the element's JSON number kind.
    if (ctx.retTy === 'Value' && declTy === 'f64' && initExpr?.ty === 'Value' && stmt.isConst && stmt.init?.kind === 'arrGet'
        && !everyNode(ctx.method.body, n => !(n.kind === 'returnStmt' && n.value?.kind === 'varRef' && n.value.name === stmt.name))) return 'Value';
    // Cursor tokens can be opaque strings even when the TS seed is annotated
    // Int. A dynamic safeValue write is not evidence for an integer coercion.
    if (ctx.base && declTy === 'OptI64' && stmt.isMutated && stmt.init && isNullLit(stmt.init)
        && !everyNode(ctx.method.body, n => !(n.kind === 'assign' && n.target.kind === 'varRef' && n.target.name === stmt.name
            && n.value.kind === 'methodCall' && n.value.method === 'safeValue'))) return 'Value';
    if (stmt.varType.kind === 'promise' && stmt.init?.kind === 'methodCall' && stmt.init.method === 'safeValue') {
        return makeOptionalTy(declTy);
    }
    if (stmt.init?.kind === 'awaitExpr' && stmt.init.expr.kind === 'methodCall' && stmt.init.expr.method === 'fetchRestOrderBookSafe') {
        return 'Dict';
    }
    // A REST snapshot is a plain dictionary, never a shared WS book marker.
    if (ctx.base && stmt.init?.kind === 'awaitExpr' && stmt.init.expr.kind === 'methodCall' && stmt.init.expr.method === 'fetchOrderBook') return 'Dict';
    if (declTy === 'OptBook' && initExpr?.ty === 'Dict') return 'Dict';
    if (stmt.init?.kind === 'methodCall') {
        // parseToNumeric intentionally returns integer or float according to
        // the input spelling. Retain that distinction on the wire.
        if (stmt.init.method === 'parseToNumeric') return 'Value';
        if (stmt.init.method === 'omit' && initExpr?.ty === 'Value') return 'Value';
    }
    if (declTy === 'Value') {
        if (!initExpr && stmt.isMutated) return inferNullLocal(ctx, stmt);
        if (initExpr?.ty === 'Value' && !stmt.isMutated) return inferCallLocal(ctx, stmt);
    }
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
            if (declTy === 'OptF64' && ownedInitTy === 'OptI64') {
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
            // An inferred number can stay integral only if every reassignment is proven integral.
            if (!stmt.rawTypeName && declTy === 'f64' && ownedInitTy === 'i64' && everyNode(ctx.method.body, node => {
                if (node !== stmt && bindsName(node, stmt.name)) return false;
                if (node.kind === 'arrayDestructure') return node.targets.every(t => t?.name !== stmt.name);
                if (node.kind !== 'assign' && node.kind !== 'compoundAssign') return true;
                if (node.target.kind !== 'varRef' || node.target.name !== stmt.name) return true;
                return (node.kind === 'assign' || (node.op !== 'div' && node.op !== 'strConcat')) && integralWrite(ctx, node.value);
            })) return 'i64';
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

// The destination pins the EndpointBody implementation. Move the shared
// container out of a dynamic response without an inline variant switch.
function localWrite(value: TypedExpr, ty: RustTy): string {
    if (value.ty === 'Value' && (ty === 'OptDict' || ty === 'OptList')) {
        return `crate::value::EndpointBody::from_body(${value.code})`;
    }
    return coerce(value, ty);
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
        const ty = reconcileWrites(ctx, stmt, resolveVarDeclTy(ctx, stmt, initExpr));
        ctx.cacheRows.delete(stmt.name);
        if (stmt.isConst && stmt.init?.kind === 'methodCall' && stmt.init.method === 'safeDict') {
            const [source, symbol] = stmt.init.args;
            if (source?.kind === 'propGet' && source.prop === 'hashmap' && symbol?.kind === 'varRef'
                && (source.target.kind === 'varRef' || (source.target.kind === 'propGet' && source.target.target.kind === 'thisRef'))) {
                const cache = printExpr(ctx, source.target);
                if (cache.ty === 'Cache' || cache.ty === 'OptCache') {
                    ctx.cacheRows.set(stmt.name, { cache: cache.code, symbol: toOptStrArg(printExpr(ctx, symbol)) });
                }
            }
        }
        ctx.vars.set(stmt.name, ty);
        // Reuse immutable empty fees and size the output for one trade per input.
        if (ctx.base && ctx.method.name === 'safeTrade' && rn === 'emptyFee' && ty === 'Dict'
            && stmt.init?.kind === 'dictLit' && stmt.init.entries.every(e => !e.spread && e.key.kind === 'strLit' && isNullLit(e.value))) {
            lines.push(`${pad}static EMPTY_FEE: std::sync::LazyLock<crate::value::Dict> = std::sync::LazyLock::new(|| ${initExpr!.code});`,
                `${pad}let emptyFee = EMPTY_FEE.clone();`);
            return;
        }
        if (ctx.base && ctx.method.name === 'parseTradesHelper' && rn === 'result' && ty === 'List'
            && stmt.init?.kind === 'arrayLit' && !stmt.init.elements.length && ctx.vars.has('tradesArray')) {
            lines.push(`${pad}let mut result: crate::value::List = std::sync::Arc::new(Vec::with_capacity(tradesArray.len()));`);
            return;
        }
        const rhs = initExpr ? coerce(initExpr, ty) : defaultInitForTy(ty);
        const mutKw = (stmt.isMutated || !isCopyTy(ty)) ? 'mut ' : '';
        const syntax = ty === 'RestInstance' && stmt.init?.kind === 'newExpr'
            ? ctx.restExchangeImports.get(stmt.init.className)! : rustTyToSyntax(ty);
        lines.push(`${pad}let ${mutKw}${rn}: ${syntax} = ${rhs};`);
        return;
    }
    case 'arrayDestructure': {
        const initExpr = printExpr(ctx, stmt.init);
        // [x, params] = ... must update the original bindings even inside a
        // branch. Shadowing them with new lets loses both writes and types.
        const reassign = !stmt.isConst && stmt.targets.every((t) => !t || ctx.vars.has(t.name));
        const bind = (name: string, value: TypedExpr, ty: RustTy): void => {
            const rn = rustIdent(name);
            if (reassign) {
                lines.push(`${pad}${rn} = ${localWrite(value, lookupVarTy(ctx, name))};`);
            } else {
                ctx.vars.set(name, ty);
                lines.push(`${pad}let mut ${rn}: ${rustTyToSyntax(ty)} = ${coerce(value, ty)};`);
            }
        };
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
                bind(t0.name, typed(tmp0, firstElemTy), ty0);
            }
            if (t1) {
                bind(t1.name, typed(tmp1, 'Dict'), 'Dict');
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
            const elemVal = typed(`${tmp}.get(${i}usize).cloned().unwrap_or(Value::Null)`, 'Value');
            bind(t.name, elemVal, irTypeToRustTy(t.type));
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
        // Evaluate normalized fields before moving the original map into the result.
        const call = stmt.value;
        if (ctx.base && (ctx.method.name === 'safeOrder' || ctx.method.name === 'safeTicker')
            && call?.kind === 'methodCall' && call.receiver.kind === 'thisRef' && call.method === 'extend' && call.args.length === 2) {
            const [head, fields] = call.args;
            if (head.kind === 'varRef' && fields.kind === 'dictLit' && fields.entries.every(e => !e.spread && e.key.kind === 'strLit')) {
                lines.push(`${pad}return crate::value::with_fields([`);
                for (const entry of fields.entries) {
                    if (!entry.spread && entry.key.kind === 'strLit') {
                        lines.push(`${pad}    (${escapeRustString(entry.key.value)}, ${coerce(printExpr(ctx, entry.value), 'Value')}),`);
                    }
                }
                lines.push(`${pad}], ${rustIdent(head.name)});`);
                return;
            }
        }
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
        if (ctx.base && stmt.value) {
            if (ctx.method.name === 'handleTriggerPricesAndParams' && stmt.value.kind === 'arrayLit') {
                const items = stmt.value.elements.map((el, i) => coerce(printExpr(ctx, el.expr), i === 3 ? 'Dict' : 'OptString'));
                lines.push(`${pad}return (${items.join(', ')});`);
                return;
            }
            if (ctx.method.name === 'parsePredictionPositions') {
                const rows = coerce(printExpr(ctx, stmt.value), 'List');
                lines.push(`${pad}return (${rows}).iter().filter_map(|v| if let Value::Dict(d) = v { Some(d.clone()) } else { None }).collect();`);
                return;
            }
            if (ctx.method.name === 'safeSymbol') {
                const sym = coerce(printExpr(ctx, stmt.value), 'String');
                const body = `if __sym.is_empty() { Value::Null } else { Value::from(__sym) }`;
                lines.push(`${pad}let __sym = ${sym};`);
                lines.push(`${pad}return ${ctx.base?.fallible ? `Ok(${body})` : body};`);
                return;
            }
        }
        const val = stmt.value ? coerce(printExpr(ctx, stmt.value), ctx.retTy) : defaultInitForTy(ctx.retTy);
        lines.push(`${pad}return ${ctx.base?.fallible ? `Ok(${val})` : val};`);
        return;
    }
    case 'throwStmt': {
        const errStr = printThrowExpr(ctx, stmt.expr);
        if (ctx.inTrySync) {
            lines.push(`${pad}break '${ctx.tryLabel!} Err((${errStr}).to_string());`);
            return;
        }
        if (ctx.base?.fallible) lines.push(`${pad}return Err((${errStr}).to_string());`);
        else lines.push(`${pad}panic!("{}", ${errStr});`);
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
        // Update in the condition so that both fall-through and continue
        // advance the counter; a break still skips the update.
        const first = freshTmp(ctx, '__first');
        lines.push(`${pad}    let mut ${first} = true;`);
        lines.push(`${pad}    while { if !${first} { ${v} ${stepOp} ${stepTmp}; } ${first} = false; ${v} ${cmp} ${endTmp} } {`);
        printStmts(ctx, lines, stmt.body, level + 2);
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
        let cond = stmt.cond;
        while (cond.kind === 'paren') cond = cond.expr;
        lines.push(cond.kind === 'boolLit' && cond.value ? `${pad}loop {` : `${pad}while ${printBoolExpr(ctx, stmt.cond)} {`);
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
            // A break cannot jump across an async block. Carry it back to the
            // surrounding loop; breaks in loops *inside* the try stay local.
            const exits: IRStmt[] = [];
            const collect = (s: IRStmt): void => {
                if (s.kind === 'breakStmt') exits.push(s);
                if (s.kind === 'blockStmt') s.body.forEach(collect);
                if (s.kind === 'ifStmt') { s.thenBody.forEach(collect); s.elseBody?.forEach(collect); }
            };
            if (ctx.breakFlags) stmt.tryBody.forEach(collect);
            const flag = `${resTmp}_break`;
            if (exits.length) {
                lines.push(`${pad}let mut ${flag} = false;`);
                for (const exit of exits) ctx.breakFlags!.set(exit, flag);
            }
            const typedTry = ctx.base && !everyNode(stmt.tryBody, node => node.kind !== 'breakStmt');
            ctx.inTryAsync = true;
            lines.push(typedTry ? `${pad}let ${resTmp} = crate::runtime::call_typed(async {`
                : `${pad}let ${resTmp} = futures::FutureExt::catch_unwind(std::panic::AssertUnwindSafe(async {`);
            printStmts(ctx, lines, stmt.tryBody, level + 1);
            lines.push(`${pad}    #[allow(unreachable_code)]`);
            lines.push(`${pad}    None::<${retSyntax}>`);
            lines.push(typedTry ? `${pad}}).await;` : `${pad}})).await;`);
            ctx.inTryAsync = prevAsync;
            if (exits.length) lines.push(`${pad}if ${flag} { break; }`);
            lines.push(`${pad}if let Ok(Some(__ret)) = ${resTmp} {`);
            lines.push(`${pad}    return ${prevAsync ? 'Some(__ret)' : '__ret'};`);
            if (stmt.catchBody && stmt.catchBody.length > 0) {
                const errName = stmt.catchVar ?? '__err';
                const rn = rustIdent(errName);
                lines.push(`${pad}} else if let Err(__payload) = ${resTmp} {`);
                const payload = typedTry ? 'Box::new(__payload.to_string())' : '__payload';
                lines.push(`${pad}    let ${rn} = crate::error::CaughtError::from_panic(${payload});`);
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
    case 'breakStmt': {
        const flag = ctx.breakFlags?.get(stmt);
        lines.push(flag ? `${pad}${flag} = true; return None;` : `${pad}break;`);
        return;
    }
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
        if (cur.kind === 'paren' || cur.kind === 'cast') {
            cur = cur.expr;
        } else if (cur.kind === 'dictGet') {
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
    // Fire-and-forget spawn queues a callback. A consumed spawn instead needs
    // the resolved payload; the runtime queue returns only a null sentinel.
    if (ctx.isAsync && value.kind === 'methodCall' && value.method === 'spawn' && value.receiver.kind === 'thisRef') {
        const [ref, ...args] = value.args;
        if (ref?.kind === 'propGet' && ref.target.kind === 'thisRef' && ctx.ownMethods.get(ref.prop)?.isAsync) {
            value = { ...value, method: ref.prop, args, calleeSig: undefined };
        }
    }
    // 1. Direct local variable assignment
    if (target.kind === 'varRef') {
        const rn = rustIdent(target.name);
        const ty = lookupVarTy(ctx, target.name);
        const rhs = isNullLit(value) ? defaultInitForTy(ty) : localWrite(printExpr(ctx, value), ty);
        lines.push(`${pad}${rn} = ${rhs};`);
        return;
    }
    // 2. Direct `this.<field> = value`
    if (target.kind === 'propGet' && target.target.kind === 'thisRef') {
        const field = exchangeField(ctx, target.prop, true);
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
            const field = exchangeField(ctx, root.prop, true);
            if (field) {
                const val = printExpr(ctx, value);
                if (field.kind === 'book_map' && keys.length === 1) {
                    const k = printExpr(ctx, keys[0]);
                    const bVal = (val.ty === 'Book' || val.ty === 'OptBook') ? val.code : coerce(val, 'OptBook');
                    lines.push(`${pad}{ let __key = ${toCacheKeyRef(k)}; let __book = ${bVal}; crate::pro::cache::CacheStore::put(&mut self.${field.rustField}, __key, __book); }`);
                    return;
                }
                if (field.kind === 'cache_map' && keys.length === 1) {
                    const k = printExpr(ctx, keys[0]);
                    const cVal = (val.ty === 'Cache' || val.ty === 'OptCache') ? val.code : coerce(val, 'OptCache');
                    lines.push(`${pad}{ let __key = ${toCacheKeyRef(k)}; let __cache = ${cVal}; crate::pro::cache::CacheStore::put(&mut self.${field.rustField}, __key, __cache); }`);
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
                    lines.push(`${pad}{ let __k0 = ${toCacheKeyRef(k0)}; let __k1 = ${toCacheKeyRef(k1)}; let __cache = ${cVal}; crate::pro::cache::CacheShelves::put2(&mut self.${field.rustField}, __k0, __k1, __cache); }`);
                    return;
                }
                if (field.kind === 'dict' && keys.length === 1) {
                    const k = coerce(printExpr(ctx, keys[0]), 'String');
                    const dest = ctx.localOptions && root.prop === 'options' ? '__options' : `self.${field.rustField}`;
                    lines.push(`${pad}{ let __key = ${k}; let __item = ${coerce(val, 'Value')}; std::sync::Arc::make_mut(&mut ${dest}).insert(__key, __item); }`);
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
            // Typed records keep their wire representation in `raw`. Rebuild
            // projected fields as well, so future native reads see the write.
            if (ctx.base && (rty === 'OptMarket' || rty === 'OptCurrency') && keys.length === 1) {
                const key = coerce(printExpr(ctx, keys[0]), 'String');
                const record = rty === 'OptMarket' ? 'Market' : 'Currency';
                lines.push(`${pad}{ let __key = ${key}; let __item = ${coerce(val, 'Value')}; if let Some(__row) = &mut ${rn} { if let Value::Dict(__d) = &mut __row.raw { std::sync::Arc::make_mut(__d).insert(__key, __item); } *__row = crate::types::${record}::from_value(std::mem::take(&mut __row.raw)); } }`);
                return;
            }
            if ((rty === 'Currency' || rty === 'Market') && keys.length === 1) {
                const key = coerce(printExpr(ctx, keys[0]), 'String');
                lines.push(`${pad}{ let __key = ${key}; let __item = ${coerce(val, 'Value')}; if let Value::Dict(__d) = &mut ${rn}.raw { std::sync::Arc::make_mut(__d).insert(__key, __item); } ${rn} = crate::types::${rty}::from_value(${rn}.raw); }`);
                return;
            }
            // Direct OrderBook metadata write: `orderbook['nonce'] = val`, `orderbook['timestamp'] = val`, etc.
            if ((rty === 'Book' || rty === 'OptBook') && keys.length === 1 && keys[0].kind === 'strLit') {
                lines.push(`${pad}${rn}.set_book_meta(${escapeRustString(keys[0].value)}, ${coerce(val, 'Value')});`);
                return;
            }
            // Direct single-key Dict write: `request['symbol'] = ...`
            if (rty === 'Dict' && keys.length === 1) {
                const k = coerce(printExpr(ctx, keys[0]), 'String');
                // Evaluate the source operands before taking a mutable borrow of
                // the container, e.g. result[k] = extend(result[k], patch).
                const row = ctx.cacheRows.get(root.name);
                const writeThrough = row ? ` (${row.cache}).put_hashmap(${row.symbol}, Some(__key.as_str()), __item.clone());` : '';
                lines.push(`${pad}{ let __key = ${k}; let __item = ${coerce(val, 'Value')};${writeThrough} std::sync::Arc::make_mut(&mut ${rn}).insert(__key, __item); }`);
                return;
            }
            if (rty === 'OptDict' && keys.length === 1) {
                const k = coerce(printExpr(ctx, keys[0]), 'String');
                lines.push(`${pad}{ let __key = ${k}; let __item = ${coerce(val, 'Value')}; if let Some(__d) = &mut ${rn} { std::sync::Arc::make_mut(__d).insert(__key, __item); } }`);
                return;
            }
            // Direct single-index List write
            if (rty === 'List' && keys.length === 1) {
                const i = coerce(printExpr(ctx, keys[0]), 'i64');
                lines.push(`${pad}{ let __i = ${i}; let __item = ${coerce(val, 'Value')}; let __v = std::sync::Arc::make_mut(&mut ${rn}); if __i >= 0 && (__i as usize) < __v.len() { __v[__i as usize] = __item; } }`);
                return;
            }
            // Nested numeric list updates, e.g. ohlcvs[candle][i_high].
            if (ctx.base && rty === 'List' && keys.length === 2) {
                const [row, col] = keys.map(k => coerce(printExpr(ctx, k), 'i64'));
                lines.push(`${pad}{ let __i = ${row}; let __j = ${col}; let __item = ${coerce(val, 'Value')}; if let Some(Value::Arr(__row)) = std::sync::Arc::make_mut(&mut ${rn}).get_mut(__i as usize) { if let Some(__cell) = std::sync::Arc::make_mut(__row).get_mut(__j as usize) { *__cell = __item; } } }`);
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
            if (ctx.base) throw new Error(`Unsupported base assignment to ${root.name} (${rty}) in ${ctx.method.name}`);
            lines.push(`${pad}let _ = ${val.code};`);
            return;
        }
    }
    if (ctx.base) throw new Error(`Unsupported base assignment to ${target.kind} in ${ctx.method.name}`);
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
        const field = exchangeField(ctx, target.prop, true);
        if (ctx.base && field?.kind === 'value') {
            lines.push(`${pad}if let Value::Dict(__d) = &mut self.${field.rustField} { std::sync::Arc::make_mut(__d).shift_remove(${toStrArg(kExpr)}); }`);
            return;
        }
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
    if (ctx.base) throw new Error(`Unsupported base delete from ${target.kind} in ${ctx.method.name}`);
    lines.push(`${pad}let _ = ${kExpr.code};`);
}
