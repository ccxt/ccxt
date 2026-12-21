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
import { everyIRChild, someIRNode, type IRNode } from '../../walk.js';
import {
    BASE_CALL_SPECS,
    CURRENCY_FIELDS,
    EXCHANGE_FIELDS,
    MARKET_FIELDS,
    TYPED_UNIFIED_METHODS,
    type BaseArgKind,
    type BaseCallSpec,
} from './contracts.js';
import { exchangeField, freshTmp, lookupVarTy, type RustMethodContext } from './context.js';
import { isNullLit, printBoolExpr, printExpr, printRawIndexMapLit, printRawVecLit, printThisMethodCall, printThrowExpr, typedEqExpr } from './expr.js';
import { computeLastUseNodes } from './liveness.js';
import {
    canMoveExpr,
    coerce,
    escapeRustString,
    irTypeToRustTy,
    isCopyTy,
    isOptionalTy,
    isRefTy,
    makeOptionalTy,
    owned,
    rustIdent,
    rustTyToSyntax,
    toCacheKeyRef,
    toIntoValueArg,
    toOptStrArg,
    toOwnedTy,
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
    if (ctx.lastUseNodes === undefined) {
        ctx.lastUseNodes = computeLastUseNodes(ctx.method, ctx.params);
    }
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
            && stmt.init.target.kind === 'varRef' && (ctx.vars.get(stmt.init.target.name) === 'Dict' || ctx.vars.get(stmt.init.target.name) === 'IndexMap')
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
function everyNode(value: IRNode | readonly IRNode[] | undefined, test: (node: LocalNode, parent?: LocalNode) => boolean, parent?: LocalNode): boolean {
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

function everyNodeWithAncestors(
    value: IRNode | readonly IRNode[] | undefined,
    test: (node: LocalNode, ancestors: readonly LocalNode[]) => boolean,
): boolean {
    if (!value) return true;
    const ancestors: LocalNode[] = [];
    const check = (node: IRNode): boolean => {
        if (!test(node, ancestors)) return false;
        ancestors.push(node);
        const ok = everyIRChild(node, check);
        ancestors.pop();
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

const SAFE_KEY_READER_PREFIXES = [
    'safeString', 'safeInteger', 'safeTimestamp', 'safeFloat',
    'safeNumber', 'safeBool', 'safeValue', 'safeDict', 'safeList',
] as const;

function isSafeKeyReaderMethod(method: string): boolean {
    return SAFE_KEY_READER_PREFIXES.some((p) => method.startsWith(p));
}

function baseSpecArgKind(spec: BaseCallSpec, idx: number): BaseArgKind | null {
    if (idx < spec.fixedArgs.length) return spec.fixedArgs[idx];
    if (spec.restKind === 'slice_val') return 'val';
    if (spec.restKind === 'slice_ref_val') return 'ref_val';
    return null;
}

/**
 * If `node` sits on the `.target`/`.operand` spine of an enclosing mutation,
 * returns `{ mutNode, depth }` where `depth` is the number of indexing hops between `mutNode` and `node`.
 */
function findEnclosingMutationSpine(
    node: LocalNode,
    ancestors: readonly LocalNode[],
): { mutNode: LocalNode; depth: number } | null {
    let cur: LocalNode = node;
    let depth = 0;
    for (let i = ancestors.length - 1; i >= 0; i--) {
        const anc = ancestors[i];
        if ((anc.kind === 'paren' || anc.kind === 'cast') && anc.expr === cur) {
            cur = anc;
            continue;
        }
        if ((anc.kind === 'dictGet' || anc.kind === 'arrGet' || anc.kind === 'propGet') && anc.target === cur) {
            depth += 1;
            cur = anc;
            continue;
        }
        if (
            ((anc.kind === 'assign' || anc.kind === 'compoundAssign'
                || anc.kind === 'dictSet' || anc.kind === 'arrSet' || anc.kind === 'propSet'
                || anc.kind === 'arrPush' || anc.kind === 'dictDelete'
                || anc.kind === 'arrReverse' || anc.kind === 'arrPop' || anc.kind === 'arrShift') && anc.target === cur)
            || (anc.kind === 'update' && anc.operand === cur)
        ) {
            return { mutNode: anc, depth };
        }
        return null;
    }
    return null;
}

export function readsIndexedRow(body: IRStmt[], name: string): boolean {
    return !everyNode(body, node => {
        if (node.kind === 'arrGet') return node.target.kind !== 'varRef' || node.target.name !== name;
        if (node.kind !== 'methodCall' || !node.method.startsWith('safe')) return true;
        const [row, key] = node.args;
        return !(row?.kind === 'varRef' && row.name === name && key?.kind === 'intLit');
    });
}

// Only literal defaults can be shared across exchanges and requests.
function isStaticDefault(expr: IRExpr): boolean {
    if (expr.kind === 'dictLit') {
        return expr.entries.every(e => !e.spread && e.key.kind === 'strLit' && isStaticDefault(e.value));
    }
    return isNullLit(expr) || expr.kind === 'boolLit' || expr.kind === 'strLit' || expr.kind === 'intLit' || expr.kind === 'floatLit';
}

// Unknown uses (including a future mutation or escape) must keep ordinary per-call construction.
function onlyExtended(body: IRStmt[], decl: VarDecl): boolean {
    let used = false;
    const valid = everyNode(body, (node, parent) => {
        if (node !== decl && bindsName(node, decl.name)) return false;
        if (node.kind !== 'varRef' || node.name !== decl.name) return true;
        used = true;
        return parent?.kind === 'methodCall' && parent.receiver.kind === 'thisRef'
            && parent.method === 'extend' && parent.args[0] === node;
    });
    return valid && used;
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
    if (call.method === 'safeValue' && call.args.length === 2 && source.kind === 'varRef' && (ctx.vars.get(source.name) === 'Dict' || ctx.vars.get(source.name) === 'IndexMap')) {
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

function isNonRecordDictOrValueRhs(ctx: RustMethodContext, rhs: IRExpr): boolean {
    if (rhs.kind === 'paren' || rhs.kind === 'cast') return isNonRecordDictOrValueRhs(ctx, rhs.expr);
    if (isNullLit(rhs)) return true;
    if (rhs.kind === 'dictLit' || rhs.kind === 'dictGet' || rhs.kind === 'arrGet') return true;
    if (rhs.kind === 'varRef') {
        const vty = toOwnedTy(lookupVarTy(ctx, rhs.name));
        return vty === 'Dict' || vty === 'OptDict' || vty === 'IndexMap' || vty === 'Value';
    }
    if (rhs.kind === 'methodCall' && rhs.receiver.kind === 'thisRef') {
        const m = rhs.method;
        if (
            m === 'parseMarket' || m === 'parseCurrency'
            || m === 'safeMarketStructure' || m === 'safeCurrencyStructure'
            || m === 'extend' || m === 'deepExtend' || m === 'omit' || m === 'keysort'
            || m.startsWith('safeDict') || m.startsWith('safeValue')
        ) {
            return true;
        }
    }
    return false;
}

function hasNonDictWrite(ctx: RustMethodContext, stmt: VarDecl): boolean {
    if (!stmt.isMutated) return false;
    return !everyNode(ctx.method.body, (node) => {
        if (node.kind === 'assign' && node.target.kind === 'varRef' && node.target.name === stmt.name) {
            const rhs = node.value;
            if (isNullLit(rhs)) return false;
            if (rhs.kind === 'dictLit') return true;
            if (rhs.kind === 'varRef') {
                const vty = toOwnedTy(lookupVarTy(ctx, rhs.name));
                return vty === 'Dict' || vty === 'IndexMap';
            }
            if (rhs.kind === 'methodCall' && rhs.receiver.kind === 'thisRef') {
                return rhs.method === 'extend' || rhs.method === 'deepExtend' || rhs.method === 'omit' || rhs.method === 'keysort';
            }
            return false;
        }
        if (node.kind === 'arrayDestructure' && node.targets.some((t) => t?.name === stmt.name)) return false;
        return true;
    });
}

/**
 * True when a `Market` / `OptMarket` (or `Currency` / `OptCurrency`) local is
 * genuinely constructed, assigned, read, or passed as a typed Rust record struct.
 * When false, keeping `Dict` / `OptDict` avoids `Market::from_value` (30+ field clones).
 */
function isAccessedAsRecordStruct(
    ctx: RustMethodContext,
    stmt: VarDecl,
    record: 'Market' | 'Currency',
): boolean {
    const name = stmt.name;
    const optRecord: RustTy = record === 'Market' ? 'OptMarket' : 'OptCurrency';
    const refRecord: RustTy = record === 'Market' ? 'MarketRef' : 'CurrencyRef';
    const optRefRecord: RustTy = record === 'Market' ? 'OptMarketRef' : 'OptCurrencyRef';
    const baseArgTag: BaseArgKind = record === 'Market' ? 'opt_market' : 'opt_currency';
    const fieldsMap = record === 'Market' ? MARKET_FIELDS : CURRENCY_FIELDS;

    return !everyNodeWithAncestors(ctx.method.body, (node, ancestors) => {
        if (node !== stmt && bindsName(node, name)) return false;
        if (node.kind === 'arrayDestructure' && node.targets.some((t) => t?.name === name)) {
            return false;
        }
        if (node.kind !== 'varRef' || node.name !== name) return true;
        if (ancestors.some((a) => a.kind === 'lambda')) return false;

        // Skip analyzing the initializer of `stmt` itself if `stmt.init` doesn't mention `name`,
        // otherwise reject self-referential init.
        if (ancestors.includes(stmt)) return false;

        const mut = findEnclosingMutationSpine(node, ancestors);
        if (mut) {
            if (mut.depth === 0 && mut.mutNode.kind === 'assign') {
                return isNonRecordDictOrValueRhs(ctx, mut.mutNode.value);
            }
            if (mut.depth === 1 && (mut.mutNode.kind === 'assign' || mut.mutNode.kind === 'dictSet' || mut.mutNode.kind === 'propSet' || mut.mutNode.kind === 'dictDelete')) {
                return true;
            }
            return false;
        }

        const parent = ancestors[ancestors.length - 1];
        if (!parent) return false;

        // Direct struct field read (`market.spot`, `market['symbol']`)
        if (parent.kind === 'propGet' && parent.target === node) {
            return !fieldsMap[parent.prop];
        }
        if (parent.kind === 'dictGet' && parent.target === node) {
            if (parent.key.kind === 'strLit' && fieldsMap[parent.key.value]) return false;
            return true;
        }

        // Return statement: keep struct only if method itself returns Market/OptMarket/Currency/OptCurrency
        if (parent.kind === 'returnStmt' && parent.value === node) {
            return ctx.retTy !== record && ctx.retTy !== optRecord;
        }

        // Assignment / declaration into another local: check target local's type
        if (parent.kind === 'varDecl' && parent.init === node) {
            const targetDeclTy = irTypeToRustTy(parent.varType, parent.rawTypeName);
            return targetDeclTy !== record && targetDeclTy !== optRecord;
        }
        if (parent.kind === 'assign' && parent.value === node && parent.target.kind === 'varRef') {
            const targetTy = toOwnedTy(lookupVarTy(ctx, parent.target.name));
            return targetTy !== record && targetTy !== optRecord;
        }

        // Read-only dictionary / value expressions
        if (
            (parent.kind === 'typeCheck' && parent.target === node)
            || (parent.kind === 'truthy' && parent.expr === node)
            || (parent.kind === 'logical' && parent.op === 'not' && parent.left === node)
            || (parent.kind === 'dictHasKey' && parent.target === node)
            || (parent.kind === 'dictLen' && parent.target === node)
            || (parent.kind === 'dictKeys' && parent.target === node)
            || (parent.kind === 'dictValues' && parent.target === node)
            || (parent.kind === 'forIn' && parent.object === node)
            || (parent.kind === 'dictLit' || parent.kind === 'arrayLit')
            || (parent.kind === 'arrPush' && parent.item === node)
            || (parent.kind === 'dictSet' && parent.value === node)
            || (parent.kind === 'assign' && parent.value === node && parent.target.kind !== 'varRef')
        ) {
            return true;
        }
        if (parent.kind === 'compare' && (parent.left === node || parent.right === node)) {
            const other = parent.left === node ? parent.right : parent.left;
            return isNullLit(other);
        }

        // Method calls: check if parameter expects Market / Currency struct
        if (parent.kind === 'methodCall') {
            const argIdx = parent.args.indexOf(node);
            if (argIdx < 0) return false;
            if (parent.receiver.kind !== 'thisRef') {
                return parent.method === 'resolve' && argIdx === 0;
            }
            const m = parent.method;
            if (parent.isImplicitApi) return true;
            if (argIdx === 0 && isSafeKeyReaderMethod(m)) return true;
            if (m === 'extend' || m === 'deepExtend' || m === 'omit' || m === 'keysort' || m === 'isEmpty' || m === 'isDictionary' || m === 'inArray' || m === 'json' || m.startsWith('urlencode') || m === 'rawencode') {
                return true;
            }
            const ownSig = ctx.ownMethodSigs.get(m);
            if (ownSig) {
                const pty = ownSig.paramTys[argIdx];
                return pty !== record && pty !== optRecord && pty !== refRecord && pty !== optRefRecord;
            }
            if (!ctx.ownMethods.has(m)) {
                const spec = ctx.base?.calls.get(m) ?? BASE_CALL_SPECS[m];
                if (spec) {
                    return baseSpecArgKind(spec, argIdx) !== baseArgTag;
                }
            }
            return false;
        }

        return false;
    });
}

/**
 * True when an `arrayLit`-initialized `List` local can stay an unwrapped `Vec<Value>` (`VecValue`)
 * without any extra clone or unsupported trait escape against `value.rs`.
 */
function canUseVecValueLocal(ctx: RustMethodContext, stmt: VarDecl): boolean {
    const name = stmt.name;
    if (!everyNode(stmt.init, (n) => n.kind !== 'varRef' || n.name !== name)) return false;
    return everyNodeWithAncestors(ctx.method.body, (node, ancestors) => {
        if (node === stmt || ancestors.includes(stmt)) return true;
        if (bindsName(node, name)) return false;
        if (node.kind === 'arrayDestructure' && node.targets.some((t) => t?.name === name)) return false;
        if (node.kind !== 'varRef' || node.name !== name) return true;
        if (ancestors.some((a) => a.kind === 'lambda')) return false;

        const parent = ancestors[ancestors.length - 1];
        const grandparent = ancestors[ancestors.length - 2];
        if (!parent) return false;

        const mut = findEnclosingMutationSpine(node, ancestors);
        if (mut) {
            if (mut.depth === 0 && (mut.mutNode.kind === 'arrPush' || mut.mutNode.kind === 'arrReverse' || mut.mutNode.kind === 'arrSet') && grandparent?.kind === 'exprStmt') {
                return true;
            }
            if (mut.depth === 1 && parent.kind === 'arrGet' && mut.mutNode.kind === 'assign') {
                return true;
            }
            return false;
        }

        // Zero-copy borrowed reads
        if (
            ((parent.kind === 'arrLen' || parent.kind === 'dictLen' || parent.kind === 'bytesLen'
                || parent.kind === 'arrGet' || parent.kind === 'arrIncludes' || parent.kind === 'arrIndexOf'
                || parent.kind === 'arrJoin' || parent.kind === 'arrSlice' || parent.kind === 'typeCheck') && parent.target === node)
            || (parent.kind === 'arrConcat' && (parent.target === node || parent.other === node))
            || (parent.kind === 'truthy' && parent.expr === node)
            || (parent.kind === 'logical' && parent.op === 'not' && parent.left === node)
            || (parent.kind === 'forOf' && parent.iterable === node)
            || (parent.kind === 'arrayDestructure' && parent.init === node)
        ) {
            return true;
        }
        if (parent.kind === 'compare' && (parent.left === node || parent.right === node)) {
            const other = parent.left === node ? parent.right : parent.left;
            return isNullLit(other);
        }

        const isLastUse = Boolean(ctx.lastUseNodes?.has(node));

        if (parent.kind === 'methodCall') {
            const argIdx = parent.args.indexOf(node);
            if (argIdx < 0) return false;
            if (parent.receiver.kind !== 'thisRef') {
                return isLastUse && parent.method === 'resolve' && argIdx === 0;
            }
            const m = parent.method;
            if (argIdx === 0 && isSafeKeyReaderMethod(m)) return true;
            if (m === 'isEmpty' && argIdx === 0) return true;
            if (parent.isImplicitApi) return isLastUse;
            const ownSig = ctx.ownMethodSigs.get(m);
            if (ownSig) {
                const pty = ownSig.paramTys[argIdx];
                return isLastUse && (pty === 'Value' || pty === 'List' || pty === 'OptList');
            }
            if (!ctx.ownMethods.has(m)) {
                const spec = ctx.base?.calls.get(m) ?? BASE_CALL_SPECS[m];
                if (spec) {
                    const kind = baseSpecArgKind(spec, argIdx);
                    if (kind === 'key_read' || kind === 'container_arg' || kind === 'ws_hash_list' || kind === 'opt_vec_val' || kind === 'ref_slice') {
                        return true;
                    }
                    if (isLastUse && (kind === 'val' || kind === 'into_val' || kind === 'list')) {
                        return true;
                    }
                    return false;
                }
            }
            if (TYPED_UNIFIED_METHODS.has(m)) {
                return isLastUse;
            }
            return false;
        }

        if (!isLastUse) return false;

        // Last-use move escapes (excluding local-to-local aliases)
        if (parent.kind === 'returnStmt' && parent.value === node) {
            if (ctx.base && ctx.method.name === 'parsePredictionPositions') return false;
            return ctx.retTy === 'Value' || ctx.retTy === 'List' || ctx.retTy === 'OptList';
        }
        if (parent.kind === 'dictLit' || parent.kind === 'arrayLit') return true;
        if (parent.kind === 'arrPush' && parent.item === node) return true;
        if (parent.kind === 'dictSet' && parent.value === node) return true;
        if (parent.kind === 'assign' && parent.value === node && parent.target.kind !== 'varRef') return true;

        return false;
    });
}

/**
 * True when a `dictLit`-initialized `Dict` local can stay an unwrapped `IndexMap<String, Value>` (`IndexMap`)
 * without hitting `OmitSource`/`Rows`/`EncodeOperand` or non-last-use `Value`/`Dict` escapes.
 */
function canUseIndexMapLocal(ctx: RustMethodContext, stmt: VarDecl): boolean {
    const name = stmt.name;
    if (ctx.base && ctx.method.name === 'safeTrade' && name === 'emptyFee') return false;
    if (!everyNode(stmt.init, (n) => n.kind !== 'varRef' || n.name !== name)) return false;
    return everyNodeWithAncestors(ctx.method.body, (node, ancestors) => {
        if (node === stmt || ancestors.includes(stmt)) return true;
        if (bindsName(node, name)) return false;
        if (node.kind === 'arrayDestructure' && node.targets.some((t) => t?.name === name)) return false;
        if (node.kind !== 'varRef' || node.name !== name) return true;
        if (ancestors.some((a) => a.kind === 'lambda')) return false;

        const parent = ancestors[ancestors.length - 1];
        const grandparent = ancestors[ancestors.length - 2];
        const greatGrandparent = ancestors[ancestors.length - 3];
        if (!parent) return false;

        const mut = findEnclosingMutationSpine(node, ancestors);
        if (mut) {
            if (mut.depth === 0 && (mut.mutNode.kind === 'dictSet' || mut.mutNode.kind === 'propSet' || mut.mutNode.kind === 'dictDelete') && grandparent?.kind === 'exprStmt') {
                return true;
            }
            if (mut.depth === 1 && (parent.kind === 'dictGet' || parent.kind === 'propGet')) {
                if (mut.mutNode.kind === 'assign') return true;
                if (mut.mutNode.kind === 'arrPush' && greatGrandparent?.kind === 'exprStmt') return true;
            }
            return false;
        }

        // Zero-copy borrowed reads
        if (
            ((parent.kind === 'dictGet' || parent.kind === 'propGet' || parent.kind === 'dictHasKey'
                || parent.kind === 'dictLen' || parent.kind === 'dictKeys' || parent.kind === 'dictValues'
                || parent.kind === 'typeCheck') && parent.target === node)
            || (parent.kind === 'truthy' && parent.expr === node)
            || (parent.kind === 'logical' && parent.op === 'not' && parent.left === node)
            || (parent.kind === 'forIn' && parent.object === node)
            || (parent.kind === 'objectDestructure' && parent.init === node)
        ) {
            return true;
        }
        if (parent.kind === 'compare' && (parent.left === node || parent.right === node)) {
            const other = parent.left === node ? parent.right : parent.left;
            return isNullLit(other);
        }

        const isLastUse = Boolean(ctx.lastUseNodes?.has(node));

        if (parent.kind === 'methodCall') {
            const argIdx = parent.args.indexOf(node);
            if (argIdx < 0) return false;
            if (parent.receiver.kind !== 'thisRef') {
                return isLastUse && parent.method === 'resolve' && argIdx === 0;
            }
            const m = parent.method;
            // Allow OmitSource on last-use moves (zero-clone Value::Map move)
            if (m === 'omit') return argIdx === 0 && isLastUse;
            // Exclude safeOrder / safeTicker `with_fields` head and parseTradesHelper / parseOrders `extend_parsed`
            if (ctx.base && (ctx.method.name === 'safeOrder' || ctx.method.name === 'safeTicker') && m === 'extend' && grandparent?.kind === 'returnStmt' && argIdx === 0) {
                return false;
            }
            if (ctx.base && (ctx.method.name === 'parseTradesHelper' || ctx.method.name === 'parseOrders') && m === 'extend') {
                return false;
            }
            if (argIdx === 0 && isSafeKeyReaderMethod(m)) return true;
            if ((m === 'isEmpty' || m === 'isDictionary') && argIdx === 0) return true;
            if ((m === 'extend' || m === 'deepExtend') && parent.args.length === 2 && argIdx === 1) {
                return true;
            }
            if (m === 'extend' || m === 'deepExtend') {
                return isLastUse;
            }
            if (parent.isImplicitApi) return isLastUse;
            const ownSig = ctx.ownMethodSigs.get(m);
            if (ownSig) {
                const pty = ownSig.paramTys[argIdx];
                return isLastUse && (pty === 'Value' || pty === 'Dict' || pty === 'OptDict');
            }
            if (!ctx.ownMethods.has(m)) {
                const spec = ctx.base?.calls.get(m) ?? BASE_CALL_SPECS[m];
                if (spec) {
                    const kind = baseSpecArgKind(spec, argIdx);
                    // Allow last-use move into owned/trait consumers (zero-clone move)
                    if (kind === 'key_read' || kind === 'container_arg' || kind === 'ref_map' || kind === 'opt_ref_map') {
                        return true;
                    }
                    if (isLastUse && (kind === 'val' || kind === 'into_val' || kind === 'dict' || kind === 'extend_head' || kind === 'omit_source' || kind === 'rows' || kind === 'encode_op')) {
                        return true;
                    }
                    return false;
                }
            }
            if (TYPED_UNIFIED_METHODS.has(m)) {
                return isLastUse;
            }
            return false;
        }

        if (!isLastUse) return false;

        // Last-use move escapes (excluding local-to-local aliases)
        if (parent.kind === 'returnStmt' && parent.value === node) {
            return !ctx.isDescribe && (ctx.retTy === 'Value' || ctx.retTy === 'Dict' || ctx.retTy === 'OptDict');
        }
        if (parent.kind === 'dictLit') return true;
        if (parent.kind === 'arrayLit') {
            return parent.elements.every((el) => el.expr !== node || !el.spread);
        }
        if (parent.kind === 'arrPush' && parent.item === node) return true;
        if (parent.kind === 'dictSet' && parent.value === node) return true;
        if (parent.kind === 'assign' && parent.value === node && parent.target.kind !== 'varRef') return true;

        return false;
    });
}

const SAFE_INT_METHODS = new Set([
    'safeInteger', 'safeInteger2', 'safeIntegerN',
    'safeIntegerProduct', 'safeIntegerProduct2', 'safeIntegerProductN',
    'safeIntegerOmitZero',
    'safeTimestamp', 'safeTimestamp2', 'safeTimestampN',
]);

function integralWrite(ctx: RustMethodContext, rhs: IRExpr, selfName?: string): boolean {
    if (rhs.kind === 'varRef') {
        if (selfName && rhs.name === selfName) return true;
        if (ctx.vars.has(rhs.name) || ctx.params.has(rhs.name)) {
            return unwrapOptionalTy(toOwnedTy(lookupVarTy(ctx, rhs.name))) === 'i64';
        }
        return unwrapNullable(rhs.type).kind === 'int';
    }
    if (rhs.kind === 'paren' || rhs.kind === 'cast') return integralWrite(ctx, rhs.expr, selfName);
    if (rhs.kind === 'intLit' || rhs.kind === 'strLen' || rhs.kind === 'arrLen'
        || rhs.kind === 'dictLen' || rhs.kind === 'bytesLen'
        || rhs.kind === 'strIndexOf' || rhs.kind === 'arrIndexOf'
        || rhs.kind === 'parseInt' || rhs.kind === 'dateNow') {
        return true;
    }
    if (rhs.kind === 'mathUnary') {
        if (rhs.op === 'floor' || rhs.op === 'ceil' || rhs.op === 'round' || rhs.op === 'trunc') return true;
        if (rhs.op === 'abs') return integralWrite(ctx, rhs.arg, selfName);
        return false;
    }
    if (rhs.kind === 'numAdd' || (rhs.kind === 'mathBinary' && rhs.op !== 'pow')
        || (rhs.kind === 'arith' && ['sub', 'mul', 'mod', 'bitAnd', 'bitOr', 'bitXor', 'shl', 'shr', 'ushr'].includes(rhs.op))) {
        return integralWrite(ctx, rhs.left, selfName) && !!rhs.right && integralWrite(ctx, rhs.right, selfName);
    }
    if (rhs.kind === 'arith' && (rhs.op === 'neg' || rhs.op === 'pos' || rhs.op === 'bitNot')) {
        return rhs.op === 'bitNot' || integralWrite(ctx, rhs.left, selfName);
    }
    if (rhs.kind === 'ternary') {
        const tNull = isNullLit(rhs.thenExpr);
        const eNull = isNullLit(rhs.elseExpr);
        if (tNull && eNull) return false;
        return (tNull || integralWrite(ctx, rhs.thenExpr, selfName)) && (eNull || integralWrite(ctx, rhs.elseExpr, selfName));
    }
    if (rhs.kind === 'nullishCoalesce') {
        return integralWrite(ctx, rhs.left, selfName) && integralWrite(ctx, rhs.right, selfName);
    }
    if (rhs.kind === 'methodCall' && rhs.receiver.kind === 'thisRef') {
        if (SAFE_INT_METHODS.has(rhs.method)) return true;
        if (rhs.method === 'sum') return rhs.args.length > 0 && rhs.args.every((a) => integralWrite(ctx, a, selfName));
        const spec = ctx.base?.calls.get(rhs.method) ?? BASE_CALL_SPECS[rhs.method];
        if (spec && unwrapOptionalTy(spec.retTy) === 'i64') return true;
        const ownSig = ctx.ownMethodSigs.get(rhs.method);
        if (ownSig && unwrapOptionalTy(ownSig.retTy) === 'i64') return true;
    }
    return unwrapNullable(rhs.type).kind === 'int';
}

// Reconcile writes with the initializer. TS permits batch requests to replace
// a map with a list, and some numeric API fields must remain decimal strings.
function reconcileWrites(ctx: RustMethodContext, stmt: VarDecl, initial: RustTy): RustTy {
    if (stmt.isConst || !stmt.isMutated) return initial;
    const scalar = (ty: RustTy) => {
        const base = unwrapOptionalTy(toOwnedTy(ty));
        if (base === 'String') return 'string';
        if (base === 'i64' || base === 'f64') return 'number';
        if (base === 'IndexMap') return 'Dict';
        if (base === 'VecValue') return 'List';
        return base;
    };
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
        if (start === 'number' && integralWrite(ctx, rhs, stmt.name)) return true;
        const ty = rhs.kind === 'varRef' ? toOwnedTy(lookupVarTy(ctx, rhs.name))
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
    const ownedInitTy: RustTy | null = initExpr ? toOwnedTy(initExpr.ty) : null;
    if (stmt.init?.kind === 'newExpr' && stmt.init.className === 'Precise') return 'Precise';
    if (ownedInitTy === 'ClientHandle') return 'ClientHandle';
    if (ownedInitTy === 'RestInstance') return 'RestInstance';
    if (ownedInitTy === 'Flight') return 'Flight';
    if (ownedInitTy === 'Side') return 'Side';
    if (ownedInitTy === 'Book' || ownedInitTy === 'OptBook') {
        return stmt.isMutated ? 'OptBook' : ownedInitTy;
    }
    if (ownedInitTy === 'Cache' || ownedInitTy === 'OptCache') {
        return stmt.isMutated ? 'OptCache' : ownedInitTy;
    }

    const explicitNonNull = EXPLICIT_NON_NULL_RAW.has((stmt.rawTypeName ?? '').trim());

    let declTy = irTypeToRustTy(stmt.varType, stmt.rawTypeName);
    // Keep Dict / OptDict when OptMarket / Market (or OptCurrency / Currency) locals are never used as record structs.
    const initIsDict = ownedInitTy === 'Dict' || ownedInitTy === 'OptDict' || ownedInitTy === 'IndexMap';
    if (
        (declTy === 'Market' || declTy === 'OptMarket')
        && ownedInitTy !== 'Market' && ownedInitTy !== 'OptMarket'
        && (!stmt.init || initIsDict || isNonRecordDictOrValueRhs(ctx, stmt.init))
        && !isAccessedAsRecordStruct(ctx, stmt, 'Market')
    ) {
        declTy = (stmt.init && !isNullLit(stmt.init) && ownedInitTy === 'Dict' && !hasNonDictWrite(ctx, stmt))
            ? 'Dict'
            : 'OptDict';
    } else if (
        (declTy === 'Currency' || declTy === 'OptCurrency')
        && ownedInitTy !== 'Currency' && ownedInitTy !== 'OptCurrency'
        && (!stmt.init || initIsDict || isNonRecordDictOrValueRhs(ctx, stmt.init))
        && !isAccessedAsRecordStruct(ctx, stmt, 'Currency')
    ) {
        declTy = (stmt.init && !isNullLit(stmt.init) && ownedInitTy === 'Dict' && !hasNonDictWrite(ctx, stmt))
            ? 'Dict'
            : 'OptDict';
    }

    // Selecting a number from a boxed array must preserve the element's JSON number kind.
    if (ctx.retTy === 'Value' && declTy === 'f64' && ownedInitTy === 'Value' && stmt.isConst && stmt.init?.kind === 'arrGet'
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
    if (declTy === 'OptBook' && ownedInitTy === 'Dict') return 'Dict';
    if (stmt.init?.kind === 'methodCall') {
        // parseToNumeric intentionally returns integer or float according to
        // the input spelling. Retain that distinction on the wire.
        if (stmt.init.method === 'parseToNumeric') return 'Value';
        if (stmt.init.method === 'omit' && ownedInitTy === 'Value') return 'Value';
    }
    if (declTy === 'Value') {
        if (!initExpr && stmt.isMutated) return inferNullLocal(ctx, stmt);
        if (ownedInitTy === 'Value' && !stmt.isMutated) return inferCallLocal(ctx, stmt);
    }
    // Upgrade non-optional declTy if initialized with null/undefined
    if ((!stmt.init || isNullLit(stmt.init)) && declTy !== 'Value' && !isOptionalTy(declTy)) {
        declTy = makeOptionalTy(declTy);
    }
    if (ownedInitTy && ownedInitTy !== 'Value' && ownedInitTy !== 'Void') {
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
            if (declTy === 'f64' && ownedInitTy === 'OptI64') return 'i64';
            if (declTy === 'OptF64' && ownedInitTy === 'i64') return 'i64';
            if (declTy === 'OptF64' && ownedInitTy === 'OptI64') return 'OptI64';
            if (declTy === 'OptF64' && ownedInitTy === 'f64') return 'f64';
            if (declTy === 'OptI64' && ownedInitTy === 'i64') return 'i64';
        } else {
            // An inferred or `: number` local can stay integral when every reassignment is proven integral.
            const rawTrim = (stmt.rawTypeName ?? '').trim();
            let hasNullWrite = false;
            if ((!rawTrim || rawTrim === 'number') && declTy === 'f64'
                && (ownedInitTy === 'i64' || (explicitNonNull && ownedInitTy === 'OptI64'))
                && everyNode(ctx.method.body, node => {
                    if (node !== stmt && bindsName(node, stmt.name)) return false;
                    if (node.kind === 'arrayDestructure') return node.targets.every(t => t?.name !== stmt.name);
                    if (node.kind !== 'assign' && node.kind !== 'compoundAssign') return true;
                    if (node.target.kind !== 'varRef' || node.target.name !== stmt.name) return true;
                    if (node.kind === 'assign' && isNullLit(node.value)) { hasNullWrite = true; return true; }
                    return (node.kind === 'assign' || (node.op !== 'div' && node.op !== 'strConcat')) && integralWrite(ctx, node.value, stmt.name);
                })) return hasNullWrite && !explicitNonNull ? 'OptI64' : 'i64';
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
    case 'Dict': return 'Dict::default()';
    case 'IndexMap': return 'IndexMap::new()';
    case 'List': return 'List::default()';
    case 'VecValue': case 'VecString': return 'Vec::new()';
    case 'String': return 'String::new()';
    case 'i64': return '0i64';
    case 'f64': return '0.0f64';
    case 'bool': return 'false';
    default: return 'Value::Null';
    }
}

// The destination pins the EndpointBody implementation. Move the shared
// container out of a dynamic response without an inline variant switch.
function localWrite(ctx: RustMethodContext, value: TypedExpr, ty: RustTy): string {
    if (value.ty === 'Value' && (ty === 'OptDict' || ty === 'OptList') && canMoveExpr(value, ctx)) {
        return `EndpointBody::from_body(${value.code})`;
    }
    return coerce(value, ty, ctx);
}

function bodyMutatesLocal(body: readonly IRStmt[], name: string): boolean {
    const rootOf = (e: IRExpr): string | undefined => {
        let cur = e;
        while (true) {
            if (cur.kind === 'paren' || cur.kind === 'cast') cur = cur.expr;
            else if (cur.kind === 'dictGet' || cur.kind === 'arrGet' || cur.kind === 'propGet') cur = cur.target;
            else break;
        }
        return cur.kind === 'varRef' ? cur.name : undefined;
    };
    return someIRNode(body, (n) => {
        if (n.kind === 'arrayDestructure') return n.targets.some((t) => t?.name === name);
        if (n.kind === 'update') return rootOf(n.operand) === name;
        if (n.kind === 'assign' || n.kind === 'compoundAssign') return rootOf(n.target) === name;
        if (n.kind === 'propSet' || n.kind === 'dictSet' || n.kind === 'dictDelete' || n.kind === 'arrSet'
            || n.kind === 'arrPush' || n.kind === 'arrPop' || n.kind === 'arrShift' || n.kind === 'arrReverse') {
            return rootOf(n.target) === name;
        }
        if (n.kind === 'methodCall') {
            if (n.receiver.kind === 'varRef' && n.receiver.name === name
                && ['reduce', 'store', 'storeArray', 'limit', 'reset', 'append', 'clear'].includes(n.method)) {
                return true;
            }
            if (n.receiver.kind === 'thisRef' && (n.method === 'handleDelta' || n.method === 'handleBookDelta')
                && n.args[0]?.kind === 'varRef' && n.args[0].name === name) {
                return true;
            }
        }
        return false;
    });
}

function countLocalBindings(body: readonly IRStmt[], name: string): number {
    let count = 0;
    someIRNode(body, (n) => {
        if (n.kind === 'varDecl' && n.name === name) count++;
        else if ((n.kind === 'forRange' || n.kind === 'forOf' || n.kind === 'forIn') && n.varName === name) count++;
        else if (n.kind === 'arrayDestructure' && n.targets.some((t) => t?.name === name)) count++;
        else if (n.kind === 'objectDestructure' && n.targets.some((t) => t.name === name)) count++;
        return false;
    });
    return count;
}

function tryBorrowImmutableLocal(
    ctx: RustMethodContext,
    stmt: VarDecl,
    ownedTy: RustTy,
    initExpr: TypedExpr | null,
): { ty: RustTy; borrowsSelf: boolean; rootName?: string } | null {
    if (stmt.isMutated || !stmt.init || isNullLit(stmt.init) || !initExpr) return null;
    if (ctx.cacheRows.has(stmt.name)) return null;
    if (countLocalBindings(ctx.method.body, stmt.name) !== 1) return null;
    if (bodyMutatesLocal(ctx.method.body, stmt.name)) return null;
    if (stmt.init.kind === 'varRef' && !isRefTy(initExpr.ty) && canMoveExpr(initExpr, ctx)) return null;
    const isBorrowable = Boolean(initExpr.place) || isRefTy(initExpr.ty);
    if (!isBorrowable) return null;

    let refTy: RustTy | null = null;
    const it = initExpr.ty;
    switch (ownedTy) {
    case 'Value':
        if (it === 'ValRef' || (it === 'Value' && initExpr.place)) refTy = 'ValRef';
        break;
    case 'Dict':
        if (it === 'DictRef' || it === 'OptDictRef' || it === 'ValRef'
            || (initExpr.place && (it === 'Dict' || it === 'OptDict' || it === 'Value'))) refTy = 'DictRef';
        break;
    case 'OptDict':
        if (it === 'DictRef' || it === 'OptDictRef' || it === 'ValRef'
            || (initExpr.place && (it === 'Dict' || it === 'OptDict' || it === 'Value'))) refTy = 'OptDictRef';
        break;
    case 'List':
        if (it === 'ListRef' || it === 'OptListRef' || it === 'ValRef'
            || (initExpr.place && (it === 'List' || it === 'OptList' || it === 'Value'))) refTy = 'ListRef';
        break;
    case 'OptList':
        if (it === 'ListRef' || it === 'OptListRef' || it === 'ValRef'
            || (initExpr.place && (it === 'List' || it === 'OptList' || it === 'Value'))) refTy = 'OptListRef';
        break;
    case 'String':
        if (it === 'StrRef' || (initExpr.place && it === 'String')) refTy = 'StrRef';
        break;
    case 'OptString':
        if (it === 'StrRef' || it === 'OptStrRef' || (initExpr.place && (it === 'String' || it === 'OptString'))) refTy = 'OptStrRef';
        break;
    case 'Market':
        if (it === 'MarketRef' || (initExpr.place && it === 'Market')) refTy = 'MarketRef';
        break;
    case 'OptMarket':
        if (it === 'MarketRef' || it === 'OptMarketRef' || (initExpr.place && (it === 'Market' || it === 'OptMarket'))) refTy = 'OptMarketRef';
        break;
    case 'Currency':
        if (it === 'CurrencyRef' || (initExpr.place && it === 'Currency')) refTy = 'CurrencyRef';
        break;
    case 'OptCurrency':
        if (it === 'CurrencyRef' || it === 'OptCurrencyRef' || (initExpr.place && (it === 'Currency' || it === 'OptCurrency'))) refTy = 'OptCurrencyRef';
        break;
    case 'ClientHandle':
        if (it === 'ClientHandleRef' || (initExpr.place && it === 'ClientHandle')) refTy = 'ClientHandleRef';
        break;
    default:
        return null;
    }
    if (!refTy) return null;

    // Walk down to the syntactic owner root so we never borrow from a temporary.
    let cur: IRExpr = stmt.init;
    let usesLocalOptions = false;
    while (true) {
        if (cur.kind === 'paren' || cur.kind === 'cast') cur = cur.expr;
        else if (cur.kind === 'dictGet' || cur.kind === 'arrGet') cur = cur.target;
        else if (cur.kind === 'propGet') {
            if (cur.target.kind === 'thisRef' && ctx.localOptions && cur.prop === 'options') usesLocalOptions = true;
            cur = cur.target;
        } else if (
            cur.kind === 'methodCall' && cur.receiver.kind === 'thisRef'
            && (cur.method === 'safeDict' || cur.method === 'safeDict2' || cur.method === 'safeDictN'
                || cur.method === 'safeList' || cur.method === 'safeList2' || cur.method === 'safeListN')
            && cur.args[0]
        ) {
            cur = cur.args[0];
        } else break;
    }
    if (cur.kind === 'thisRef') {
        if (ctx.mutatesThis || usesLocalOptions) return null;
        return { ty: refTy, borrowsSelf: true };
    }
    if (cur.kind === 'varRef') {
        if (ctx.catchVar && cur.name === ctx.catchVar) return null;
        if (!ctx.vars.has(cur.name) && !ctx.params.has(cur.name)) return null;
        const rootName = ctx.varBorrowRoot?.get(cur.name) ?? cur.name;
        if (rootName === '__self__') {
            if (ctx.mutatesThis) return null;
            return { ty: refTy, borrowsSelf: true, rootName: '__self__' };
        }
        if (rootName === stmt.name) return null;
        if (bodyMutatesLocal(ctx.method.body, rootName)) return null;
        return { ty: refTy, borrowsSelf: Boolean(initExpr.borrowsSelf), rootName };
    }
    return null;
}

type LoopExit = IRStmt & { kind: 'breakStmt' | 'continueStmt' };

function collectLoopExits(stmts: IRStmt[], exits: LoopExit[], inSwitch = false): void {
    for (const stmt of stmts) {
        switch (stmt.kind) {
        case 'breakStmt':
            if (!inSwitch) exits.push(stmt);
            break;
        case 'continueStmt':
            exits.push(stmt);
            break;
        case 'blockStmt':
            collectLoopExits(stmt.body, exits, inSwitch);
            break;
        case 'ifStmt':
            collectLoopExits(stmt.thenBody, exits, inSwitch);
            if (stmt.elseBody) collectLoopExits(stmt.elseBody, exits, inSwitch);
            break;
        case 'switchStmt':
            for (const arm of stmt.cases) collectLoopExits(arm.body, exits, true);
            break;
        case 'tryStmt':
            collectLoopExits(stmt.tryBody, exits, inSwitch);
            if (stmt.catchBody) collectLoopExits(stmt.catchBody, exits, inSwitch);
            if (stmt.finallyBody) collectLoopExits(stmt.finallyBody, exits, inSwitch);
            break;
        }
    }
}

function loopExitCode(kind: LoopExit['kind'], flag?: string): string {
    if (flag) return `${flag} = true; return None;`;
    return kind === 'breakStmt' ? 'break;' : 'continue;';
}

export function printStmt(ctx: RustMethodContext, lines: string[], stmt: IRStmt, level: number): void {
    printComments(ctx, lines, stmt.comments, level);
    const pad = ind(ctx, level);
    switch (stmt.kind) {
    case 'commentStmt':
        return;
    case 'varDecl': {
        const rn = rustIdent(stmt.name);
        let initExpr: TypedExpr | null = null;
        let ty: RustTy;
        if (stmt.init?.kind === 'arrayLit') {
            ty = reconcileWrites(ctx, stmt, resolveVarDeclTy(ctx, stmt, { code: '', ty: 'List' }));
            if (ty === 'List' && canUseVecValueLocal(ctx, stmt)) {
                ty = 'VecValue';
                if (!(ctx.base && ctx.method.name === 'parseTradesHelper' && rn === 'result' && !stmt.init.elements.length && ctx.vars.has('tradesArray'))) {
                    initExpr = printRawVecLit(ctx, stmt.init);
                }
            } else {
                initExpr = printExpr(ctx, stmt.init);
            }
        } else if (stmt.init?.kind === 'dictLit') {
            ty = reconcileWrites(ctx, stmt, resolveVarDeclTy(ctx, stmt, { code: '', ty: 'Dict' }));
            // Share literal market defaults before lowering single-use maps to IndexMap.
            if (ctx.base && ctx.method.name === 'safeMarketStructure' && stmt.isConst && ty === 'Dict'
                && isStaticDefault(stmt.init) && onlyExtended(ctx.method.body, stmt)) {
                const literals = ctx.method.body.filter(s => s.kind === 'varDecl' && s.init?.kind === 'dictLit');
                if (literals.length === 1 && literals[0] === stmt) {
                    const template = printExpr(ctx, stmt.init);
                    ctx.vars.set(stmt.name, ty);
                    lines.push(`${pad}static MARKET_DEFAULTS: LazyLock<Dict> = LazyLock::new(|| ${template.code});`,
                        `${pad}let ${rn} = MARKET_DEFAULTS.clone();`);
                    return;
                }
            }
            if (ty === 'Dict' && canUseIndexMapLocal(ctx, stmt)) {
                ty = 'IndexMap';
                initExpr = printRawIndexMapLit(ctx, stmt.init);
            } else {
                initExpr = printExpr(ctx, stmt.init);
            }
        } else {
            initExpr = stmt.init && !isNullLit(stmt.init) ? printExpr(ctx, stmt.init) : null;
            ty = reconcileWrites(ctx, stmt, resolveVarDeclTy(ctx, stmt, initExpr));
        }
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
        const borrowed = tryBorrowImmutableLocal(ctx, stmt, ty, initExpr);
        if (borrowed) {
            ty = borrowed.ty;
            if (borrowed.borrowsSelf) {
                ctx.varBorrowsSelf ??= new Set();
                ctx.varBorrowsSelf.add(stmt.name);
            }
            if (borrowed.rootName) {
                ctx.varBorrowRoot ??= new Map();
                ctx.varBorrowRoot.set(stmt.name, borrowed.rootName);
            } else if (borrowed.borrowsSelf) {
                ctx.varBorrowRoot ??= new Map();
                ctx.varBorrowRoot.set(stmt.name, '__self__');
            }
        }
        ctx.vars.set(stmt.name, ty);
        // Reuse immutable empty fees and size the output for one trade per input.
        if (ctx.base && ctx.method.name === 'safeTrade' && rn === 'emptyFee' && ty === 'Dict'
            && stmt.init?.kind === 'dictLit' && stmt.init.entries.every(e => !e.spread && e.key.kind === 'strLit' && isNullLit(e.value))) {
            lines.push(`${pad}static EMPTY_FEE: LazyLock<Dict> = LazyLock::new(|| ${initExpr!.code});`,
                `${pad}let emptyFee = EMPTY_FEE.clone();`);
            return;
        }
        if (ctx.base && ctx.method.name === 'parseTradesHelper' && rn === 'result' && (ty === 'List' || ty === 'VecValue')
            && stmt.init?.kind === 'arrayLit' && !stmt.init.elements.length && ctx.vars.has('tradesArray')) {
            lines.push(ty === 'VecValue'
                ? `${pad}let mut result: Vec<Value> = Vec::with_capacity(tradesArray.len());`
                : `${pad}let mut result: List = Arc::new(Vec::with_capacity(tradesArray.len()));`);
            return;
        }
        const rhs = initExpr ? coerce(initExpr, ty, ctx) : defaultInitForTy(ty);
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
                lines.push(`${pad}${rn} = ${localWrite(ctx, value, lookupVarTy(ctx, name))};`);
            } else {
                ctx.vars.set(name, ty);
                lines.push(`${pad}let mut ${rn}: ${rustTyToSyntax(ty)} = ${coerce(value, ty, ctx)};`);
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
            lines.push(`${pad}let (${tmp0}, ${tmp1}) = ${owned(ctx, initExpr)};`);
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
        // General array destructuring from slice / `List` / `VecValue` / `Value`
        const targetMentionsInit = Boolean(initExpr.varName && stmt.targets.some((t) => t?.name === initExpr.varName));
        const tmp = freshTmp(ctx, '__destr');
        const hasValueTarget = stmt.targets.some((t) => t && (reassign ? lookupVarTy(ctx, t.name) : irTypeToRustTy(t.type)) === 'Value');
        const canConsumeOwned = hasValueTarget && (!initExpr.place || canMoveExpr(initExpr, ctx)) && (initExpr.ty === 'VecValue' || initExpr.ty === 'List' || initExpr.ty === 'Value');
        if (canConsumeOwned) {
            const vecExpr = initExpr.ty === 'VecValue'
                ? owned(ctx, initExpr)
                : `Arc::unwrap_or_clone(${coerce(initExpr, 'List', ctx)})`;
            lines.push(`${pad}let mut ${tmp} = (${vecExpr}).into_iter();`);
            for (let i = 0; i < stmt.targets.length; i++) {
                const t = stmt.targets[i];
                if (!t) {
                    lines.push(`${pad}${tmp}.next();`);
                    continue;
                }
                const targetTy = reassign ? lookupVarTy(ctx, t.name) : irTypeToRustTy(t.type);
                bind(t.name, typed(`${tmp}.next().unwrap_or(Value::Null)`, 'Value'), targetTy);
            }
            return;
        }
        if (!targetMentionsInit && (initExpr.ty === 'ListRef' || ((initExpr.ty === 'List' || initExpr.ty === 'VecValue') && initExpr.place))) {
            lines.push(`${pad}let ${tmp}: &[Value] = (${initExpr.code}).as_slice();`);
        } else if (!targetMentionsInit && (initExpr.ty === 'ValRef' || (initExpr.ty === 'Value' && initExpr.place))) {
            lines.push(`${pad}let ${tmp}: &[Value] = if let Some(__a) = (${initExpr.code}).as_array() { __a.as_slice() } else { &[][..] };`);
        } else if (initExpr.ty === 'VecValue') {
            lines.push(`${pad}let ${tmp}: Vec<Value> = ${owned(ctx, initExpr)};`);
        } else {
            lines.push(`${pad}let ${tmp}: List = ${coerce(initExpr, 'List', ctx)};`);
        }
        for (let i = 0; i < stmt.targets.length; i++) {
            const t = stmt.targets[i];
            if (!t) continue;
            const targetTy = reassign ? lookupVarTy(ctx, t.name) : irTypeToRustTy(t.type);
            const elemVal: TypedExpr = targetTy === 'Value'
                ? typed(`${tmp}.get(${i}usize).cloned().unwrap_or(Value::Null)`, 'Value')
                : { code: `${tmp}.get(${i}usize).unwrap_or(&NULL)`, ty: 'ValRef' };
            bind(t.name, elemVal, targetTy);
        }
        return;
    }
    case 'objectDestructure': {
        const initExpr = printExpr(ctx, stmt.init);
        const tmp = freshTmp(ctx, '__destr');
        let isOptMap = false;
        if (initExpr.ty === 'DictRef') {
            lines.push(`${pad}let ${tmp} = ${initExpr.code};`);
        } else if ((initExpr.ty === 'Dict' || initExpr.ty === 'IndexMap') && initExpr.place) {
            lines.push(`${pad}let ${tmp} = &(${initExpr.code});`);
        } else if (initExpr.ty === 'OptDictRef') {
            lines.push(`${pad}let ${tmp} = ${initExpr.code};`);
            isOptMap = true;
        } else if (initExpr.ty === 'OptDict' && initExpr.place) {
            lines.push(`${pad}let ${tmp} = (${initExpr.code}).as_ref();`);
            isOptMap = true;
        } else if (initExpr.ty === 'ValRef' || (initExpr.ty === 'Value' && initExpr.place)) {
            lines.push(`${pad}let ${tmp} = (${initExpr.code}).as_map();`);
            isOptMap = true;
        } else if (initExpr.ty === 'IndexMap') {
            lines.push(`${pad}let ${tmp} = ${owned(ctx, initExpr)};`);
        } else {
            lines.push(`${pad}let ${tmp}: Dict = ${coerce(initExpr, 'Dict', ctx)};`);
        }
        for (const t of stmt.targets) {
            const rn = rustIdent(t.name);
            const ty = irTypeToRustTy(t.type);
            ctx.vars.set(t.name, ty);
            const kLit = escapeRustString(t.key);
            const fieldVal: TypedExpr = ty === 'Value'
                ? typed(
                    isOptMap
                        ? `(if let Some(__d) = ${tmp} { __d.get(${kLit}).cloned().unwrap_or(Value::Null) } else { Value::Null })`
                        : `${tmp}.get(${kLit}).cloned().unwrap_or(Value::Null)`,
                    'Value',
                )
                : {
                    code: isOptMap
                        ? `(if let Some(__d) = ${tmp} { __d.get(${kLit}).unwrap_or(&NULL) } else { &NULL })`
                        : `${tmp}.get(${kLit}).unwrap_or(&NULL)`,
                    ty: 'ValRef',
                };
            lines.push(`${pad}let mut ${rn}: ${rustTyToSyntax(ty)} = ${coerce(fieldVal, ty, ctx)};`);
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
                lines.push(`${pad}return with_fields([`);
                for (const entry of fields.entries) {
                    if (!entry.spread && entry.key.kind === 'strLit') {
                        lines.push(`${pad}    (${escapeRustString(entry.key.value)}, ${coerce(printExpr(ctx, entry.value), 'Value', ctx)}),`);
                    }
                }
                lines.push(`${pad}], ${rustIdent(head.name)});`);
                return;
            }
        }
        if (ctx.isDescribe) {
            const valExpr = stmt.value ? coerce(printExpr(ctx, stmt.value), 'Dict', ctx) : 'Dict::default()';
            lines.push(`${pad}return ${valExpr};`);
            return;
        }
        if (ctx.inTrySync) {
            const lbl = ctx.tryLabel!;
            if (ctx.retTy === 'Void') {
                if (stmt.value) {
                    const e = printExpr(ctx, stmt.value);
                    lines.push(e.place ? `${pad}let _ = &(${e.code});` : `${pad}let _ = ${e.code};`);
                }
                lines.push(`${pad}break '${lbl} Ok(Some(()));`);
            } else {
                const val = stmt.value ? coerce(printExpr(ctx, stmt.value), ctx.retTy, ctx) : defaultInitForTy(ctx.retTy);
                lines.push(`${pad}break '${lbl} Ok(Some(${val}));`);
            }
            return;
        }
        if (ctx.inTryAsync) {
            if (ctx.retTy === 'Void') {
                if (stmt.value) {
                    const e = printExpr(ctx, stmt.value);
                    lines.push(e.place ? `${pad}let _ = &(${e.code});` : `${pad}let _ = ${e.code};`);
                }
                lines.push(`${pad}return Some(());`);
            } else {
                const val = stmt.value ? coerce(printExpr(ctx, stmt.value), ctx.retTy, ctx) : defaultInitForTy(ctx.retTy);
                lines.push(`${pad}return Some(${val});`);
            }
            return;
        }
        if (ctx.retTy === 'Void') {
            if (stmt.value) {
                const e = printExpr(ctx, stmt.value);
                if (e.ty === 'Void') {
                    lines.push(`${pad}${e.code};`);
                } else if (e.place) {
                    lines.push(`${pad}let _ = &(${e.code});`);
                } else {
                    lines.push(`${pad}let _ = ${e.code};`);
                }
            }
            lines.push(`${pad}return${ctx.fallible ? ' Ok(())' : ''};`);
            return;
        }
        if (ctx.base && stmt.value) {
            if (ctx.method.name === 'handleTriggerPricesAndParams' && stmt.value.kind === 'arrayLit') {
                const items = stmt.value.elements.map((el, i) => coerce(printExpr(ctx, el.expr), i === 3 ? 'Dict' : 'OptString', ctx));
                lines.push(`${pad}return (${items.join(', ')});`);
                return;
            }
            if (ctx.method.name === 'parsePredictionPositions') {
                const rows = coerce(printExpr(ctx, stmt.value), 'List', ctx);
                lines.push(`${pad}return (${rows}).iter().filter_map(|v| if let Value::Dict(d) = v { Some(Arc::clone(d)) } else { None }).collect();`);
                return;
            }
            if (ctx.method.name === 'safeSymbol') {
                const sym = coerce(printExpr(ctx, stmt.value), 'String', ctx);
                const body = `if __sym.is_empty() { Value::Null } else { Value::from(__sym) }`;
                lines.push(`${pad}let __sym = ${sym};`);
                lines.push(`${pad}return ${ctx.fallible ? `Ok(${body})` : body};`);
                return;
            }
        }
        const val = stmt.value ? coerce(printExpr(ctx, stmt.value), ctx.retTy, ctx) : defaultInitForTy(ctx.retTy);
        lines.push(`${pad}return ${ctx.fallible ? `Ok(${val})` : val};`);
        return;
    }
    case 'throwStmt': {
        const errStr = printThrowExpr(ctx, stmt.expr);
        if (ctx.inTrySync) {
            lines.push(`${pad}break '${ctx.tryLabel!} Err((${errStr}).to_string());`);
            return;
        }
        if (ctx.fallible) lines.push(`${pad}return Err((${errStr}).to_string());`);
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
        const start = coerce(printExpr(ctx, stmt.start), 'i64', ctx);
        const end = coerce(printExpr(ctx, stmt.end), 'i64', ctx);
        const step = coerce(printExpr(ctx, stmt.step), 'i64', ctx);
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
        const iterExpr = printExpr(ctx, stmt.iterable);
        const refVars = collectReferencedVarNames(stmt.iterable);
        const canBorrowContainer = !isAnyVarMutatedInStmts(stmt.body, refVars)
            && !(iterExpr.borrowsSelf && bodyMayMutateSelf(stmt.body));
        const canBorrowLoopVar = !isVarMutatedOrShadowedInStmts(stmt.body, stmt.varName);
        const restore = (): void => {
            if (prevTy !== undefined) ctx.vars.set(stmt.varName, prevTy); else ctx.vars.delete(stmt.varName);
        };
        const emitValRefSliceLoop = (sliceCode: string): void => {
            if (elemTy === 'Value' && canBorrowLoopVar) {
                ctx.vars.set(stmt.varName, 'ValRef');
                lines.push(`${pad}for ${v} in (${sliceCode}).iter() {`);
                printStmts(ctx, lines, stmt.body, level + 1);
                lines.push(`${pad}}`);
            } else {
                ctx.vars.set(stmt.varName, elemTy);
                lines.push(`${pad}for __item in (${sliceCode}).iter() {`);
                lines.push(`${pad}    let mut ${v}: ${rustTyToSyntax(elemTy)} = ${coerce({ code: '__item', ty: 'ValRef' }, elemTy, ctx)};`);
                printStmts(ctx, lines, stmt.body, level + 1);
                lines.push(`${pad}}`);
            }
        };
        if (iterExpr.ty === 'VecString' || iterExpr.ty === 'OptVecString') {
            if (!iterExpr.place || canMoveExpr(iterExpr, ctx)) {
                ctx.vars.set(stmt.varName, elemTy);
                const vecCode = iterExpr.ty === 'OptVecString' ? `(${iterExpr.code}).unwrap_or_default()` : iterExpr.code;
                lines.push(`${pad}for __item in ${vecCode} {`);
                lines.push(`${pad}    let mut ${v}: ${rustTyToSyntax(elemTy)} = ${coerce(typed('__item', 'String'), elemTy, ctx)};`);
                printStmts(ctx, lines, stmt.body, level + 1);
                lines.push(`${pad}}`);
                restore();
                return;
            }
            if (canBorrowContainer) {
                const strSlice = iterExpr.ty === 'OptVecString'
                    ? `(if let Some(__v) = (${iterExpr.code}).as_ref() { __v.as_slice() } else { &[] as &[String] })`
                    : `(${iterExpr.code}).as_slice()`;
                if (elemTy === 'String' && canBorrowLoopVar) {
                    ctx.vars.set(stmt.varName, 'StrRef');
                    lines.push(`${pad}for __item in ${strSlice}.iter() {`);
                    lines.push(`${pad}    let ${v}: &str = __item.as_str();`);
                    printStmts(ctx, lines, stmt.body, level + 1);
                    lines.push(`${pad}}`);
                } else {
                    ctx.vars.set(stmt.varName, elemTy);
                    lines.push(`${pad}for __item in ${strSlice}.iter() {`);
                    lines.push(`${pad}    let mut ${v}: ${rustTyToSyntax(elemTy)} = ${coerce({ code: '__item.as_str()', ty: 'StrRef' }, elemTy, ctx)};`);
                    printStmts(ctx, lines, stmt.body, level + 1);
                    lines.push(`${pad}}`);
                }
                restore();
                return;
            }
        }
        if (iterExpr.ty === 'VecValue' && (!iterExpr.place || canMoveExpr(iterExpr, ctx))) {
            ctx.vars.set(stmt.varName, elemTy);
            lines.push(`${pad}for __item in ${iterExpr.code} {`);
            lines.push(`${pad}    let mut ${v}: ${rustTyToSyntax(elemTy)} = ${coerce(typed('__item', 'Value'), elemTy, ctx)};`);
            printStmts(ctx, lines, stmt.body, level + 1);
            lines.push(`${pad}}`);
            restore();
            return;
        }
        if ((Boolean(iterExpr.place) || isRefTy(iterExpr.ty)) && canBorrowContainer) {
            if (iterExpr.ty === 'List' || iterExpr.ty === 'ListRef' || iterExpr.ty === 'VecValue') {
                emitValRefSliceLoop(`(${iterExpr.code}).as_slice()`);
                restore();
                return;
            }
            if (iterExpr.ty === 'OptList' || iterExpr.ty === 'OptListRef') {
                const optRef = iterExpr.ty === 'OptListRef' ? iterExpr.code : `(${iterExpr.code}).as_ref()`;
                emitValRefSliceLoop(`if let Some(__a) = ${optRef} { __a.as_slice() } else { &[] as &[Value] }`);
                restore();
                return;
            }
            if (iterExpr.ty === 'Bytes') {
                emitValRefSliceLoop(`(${iterExpr.code}).0.as_slice()`);
                restore();
                return;
            }
            if (iterExpr.ty === 'OptBytes') {
                emitValRefSliceLoop(`if let Some(__b) = (${iterExpr.code}).as_ref() { __b.0.as_slice() } else { &[] as &[Value] }`);
                restore();
                return;
            }
            if (iterExpr.ty === 'Value' || iterExpr.ty === 'ValRef') {
                emitValRefSliceLoop(`if let Some(__a) = (${iterExpr.code}).as_array() { __a.as_slice() } else { &[] as &[Value] }`);
                restore();
                return;
            }
        }
        const tmpIter = freshTmp(ctx, '__iter');
        lines.push(`${pad}let ${tmpIter}: List = ${coerce(iterExpr, 'List', ctx)};`);
        emitValRefSliceLoop(`${tmpIter}.as_slice()`);
        restore();
        return;
    }
    case 'forIn': {
        const v = rustIdent(stmt.varName);
        const prevTy = ctx.vars.get(stmt.varName);
        const tmpDict = freshTmp(ctx, '__dict');
        const objExpr = printExpr(ctx, stmt.object);
        const refVars = collectReferencedVarNames(stmt.object);
        const canBorrowContainer = !isAnyVarMutatedInStmts(stmt.body, refVars)
            && !(objExpr.borrowsSelf && bodyMayMutateSelf(stmt.body));
        const canBorrowLoopVar = !isVarMutatedOrShadowedInStmts(stmt.body, stmt.varName);
        const restore = (): void => {
            if (prevTy !== undefined) ctx.vars.set(stmt.varName, prevTy); else ctx.vars.delete(stmt.varName);
        };
        const emitKeysLoop = (keysExpr: string, lvl: number): void => {
            const lpad = ind(ctx, lvl);
            if (canBorrowLoopVar) {
                ctx.vars.set(stmt.varName, 'StrRef');
                lines.push(`${lpad}for __k in ${keysExpr} {`);
                lines.push(`${lpad}    let ${v}: &str = __k.as_str();`);
                printStmts(ctx, lines, stmt.body, lvl + 1);
                lines.push(`${lpad}}`);
            } else {
                ctx.vars.set(stmt.varName, 'String');
                lines.push(`${lpad}for __k in ${keysExpr} {`);
                lines.push(`${lpad}    let mut ${v}: String = __k.clone();`);
                printStmts(ctx, lines, stmt.body, lvl + 1);
                lines.push(`${lpad}}`);
            }
        };
        if ((Boolean(objExpr.place) || isRefTy(objExpr.ty)) && canBorrowContainer) {
            if (objExpr.ty === 'Dict' || objExpr.ty === 'DictRef' || objExpr.ty === 'IndexMap') {
                emitKeysLoop(`(${objExpr.code}).keys()`, level);
                restore();
                return;
            }
            if (objExpr.ty === 'OptDict' || objExpr.ty === 'OptDictRef') {
                const optRef = objExpr.ty === 'OptDictRef' ? objExpr.code : `(${objExpr.code}).as_ref()`;
                lines.push(`${pad}if let Some(${tmpDict}) = ${optRef} {`);
                emitKeysLoop(`${tmpDict}.keys()`, level + 1);
                lines.push(`${pad}}`);
                restore();
                return;
            }
            if (objExpr.ty === 'Value' || objExpr.ty === 'ValRef') {
                lines.push(`${pad}if let Some(${tmpDict}) = (${objExpr.code}).as_map() {`);
                emitKeysLoop(`${tmpDict}.keys()`, level + 1);
                lines.push(`${pad}}`);
                restore();
                return;
            }
        }
        if (objExpr.ty === 'IndexMap') {
            lines.push(`${pad}let ${tmpDict} = ${owned(ctx, objExpr)};`);
            emitKeysLoop(`${tmpDict}.keys()`, level);
            restore();
            return;
        }
        lines.push(`${pad}let ${tmpDict}: Dict = ${coerce(objExpr, 'Dict', ctx)};`);
        emitKeysLoop(`${tmpDict}.keys()`, level);
        restore();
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
        const discrVars = collectReferencedVarNames(stmt.discr);
        const testsSafe = stmt.cases.every((c) => !c.test || (
            everyNode(c.test, (n) => {
                if (n.kind === 'awaitExpr' || n.kind === 'lambda') return false;
                if (discrExpr.borrowsSelf && n.kind === 'superCall') return false;
                if (discrExpr.borrowsSelf && n.kind === 'methodCall' && n.receiver.kind === 'thisRef') {
                    return isSafeKeyReaderMethod(n.method);
                }
                if ((n.kind === 'assign' || n.kind === 'compoundAssign' || n.kind === 'dictSet' || n.kind === 'arrSet' || n.kind === 'propSet') && n.target.kind === 'varRef') {
                    return !discrVars.has(n.target.name);
                }
                if (n.kind === 'update' && n.operand.kind === 'varRef') {
                    return !discrVars.has(n.operand.name);
                }
                return true;
            })
        ));
        lines.push(`${pad}{`);
        let discrTy: RustTy;
        if (testsSafe && isRefTy(discrExpr.ty)) {
            discrTy = discrExpr.ty;
            lines.push(`${pad}    let ${discrTmp}: ${rustTyToSyntax(discrTy)} = ${discrExpr.code};`);
        } else if (testsSafe && discrExpr.place && discrExpr.ty === 'String') {
            discrTy = 'StrRef';
            lines.push(`${pad}    let ${discrTmp}: &str = (${discrExpr.code}).as_str();`);
        } else if (testsSafe && discrExpr.place && discrExpr.ty === 'OptString') {
            discrTy = 'OptStrRef';
            lines.push(`${pad}    let ${discrTmp}: Option<&str> = (${discrExpr.code}).as_deref();`);
        } else if (testsSafe && discrExpr.place && discrExpr.ty === 'Value') {
            discrTy = 'ValRef';
            lines.push(`${pad}    let ${discrTmp}: &Value = &(${discrExpr.code});`);
        } else {
            discrTy = toOwnedTy(discrExpr.ty);
            lines.push(`${pad}    let ${discrTmp}: ${rustTyToSyntax(discrTy)} = ${coerce(discrExpr, discrTy, ctx)};`);
        }
        let first = true;
        for (const c of stmt.cases) {
            if (c.test) {
                const tExpr = printExpr(ctx, c.test);
                const cond = typedEqExpr({ code: discrTmp, ty: discrTy, place: true }, tExpr, false, ctx);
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
        const exitDispatch: string[] = [];
        if (ctx.isAsync) {
            // Relay jumps across the async block. Loops declared inside it
            // still handle their own jumps.
            const exits: LoopExit[] = [];
            collectLoopExits(stmt.tryBody, exits);
            const outerFlags = ctx.loopExitFlags;
            if (exits.length) {
                const flags = new Map(outerFlags);
                for (const kind of ['breakStmt', 'continueStmt'] as const) {
                    const matching = exits.filter(exit => exit.kind === kind);
                    if (!matching.length) continue;
                    const flag = `${resTmp}_${kind === 'breakStmt' ? 'break' : 'continue'}`;
                    lines.push(`${pad}let mut ${flag} = false;`);
                    for (const exit of matching) flags.set(exit, flag);
                    exitDispatch.push(`${pad}if ${flag} { ${loopExitCode(kind, outerFlags?.get(matching[0]))} }`);
                }
                ctx.loopExitFlags = flags;
            }
            const typedTry = ctx.base && !everyNode(stmt.tryBody, node => node.kind !== 'breakStmt');
            ctx.inTryAsync = true;
            lines.push(typedTry ? `${pad}let ${resTmp} = call_typed(async {`
                : `${pad}let ${resTmp} = FutureExt::catch_unwind(AssertUnwindSafe(async {`);
            printStmts(ctx, lines, stmt.tryBody, level + 1);
            lines.push(`${pad}    #[allow(unreachable_code)]`);
            lines.push(`${pad}    None::<${retSyntax}>`);
            lines.push(typedTry ? `${pad}}).await;` : `${pad}})).await;`);
            ctx.inTryAsync = prevAsync;
            ctx.loopExitFlags = outerFlags;
            if (!stmt.finallyBody?.length) lines.push(...exitDispatch);
            lines.push(`${pad}if let Ok(Some(__ret)) = ${resTmp} {`);
            lines.push(`${pad}    return ${prevAsync ? 'Some(__ret)' : '__ret'};`);
            if (stmt.catchBody && stmt.catchBody.length > 0) {
                const errName = stmt.catchVar ?? '__err';
                const rn = rustIdent(errName);
                lines.push(`${pad}} else if let Err(__payload) = ${resTmp} {`);
                const payload = typedTry ? 'Box::new(__payload.to_string())' : '__payload';
                lines.push(`${pad}    let ${rn} = CaughtError::from_panic(${payload});`);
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
            lines.push(`${pad}let ${resTmp}: std::result::Result<Option<${retSyntax}>, String> = ('${lbl}: {`);
            printStmts(ctx, lines, stmt.tryBody, level + 1);
            lines.push(`${pad}    #[allow(unreachable_code)]`);
            lines.push(`${pad}    Ok(None)`);
            lines.push(`${pad}});`);
            ctx.inTrySync = prevSync;
            ctx.tryLabel = prevLabel;
            lines.push(`${pad}if let Ok(Some(__ret)) = ${resTmp} {`);
            lines.push(`${pad}    ${prevSync ? `break '${prevLabel!} Ok(Some(__ret));` : `return ${ctx.fallible ? 'Ok(__ret)' : '__ret'};`}`);
            if (stmt.catchBody && stmt.catchBody.length > 0) {
                const errName = stmt.catchVar ?? '__err';
                const rn = rustIdent(errName);
                lines.push(`${pad}} else if let Err(__try_err) = ${resTmp} {`);
                lines.push(`${pad}    let ${rn} = CaughtError::from_panic(Box::new(__try_err));`);
                ctx.catchVar = errName;
                printStmts(ctx, lines, stmt.catchBody, level + 1);
                ctx.catchVar = prevCatch;
            }
            lines.push(`${pad}}`);
        }
        if (stmt.finallyBody && stmt.finallyBody.length > 0) {
            printStmts(ctx, lines, stmt.finallyBody, level);
            lines.push(...exitDispatch);
        }
        return;
    }
    case 'breakStmt':
    case 'continueStmt':
        lines.push(`${pad}${loopExitCode(stmt.kind, ctx.loopExitFlags?.get(stmt))}`);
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

function collectReferencedVarNames(expr: IRExpr): Set<string> {
    const out = new Set<string>();
    everyNode(expr, (n) => {
        if (n.kind === 'varRef' && !n.cryptoAlgo && !n.isErrorClass && n.name !== 'undefined' && n.name !== 'null') {
            out.add(n.name);
        }
        return true;
    });
    return out;
}

function isAnyVarMutatedInStmts(stmts: readonly IRStmt[], vars: Set<string>): boolean {
    if (vars.size === 0) return false;
    return someIRNode(stmts, (node) => {
        if (node.kind === 'lambda') return true;
        if (node.kind === 'arrayDestructure') {
            return node.targets.some((t) => Boolean(t && vars.has(t.name)));
        }
        if (
            node.kind === 'assign' || node.kind === 'compoundAssign'
            || node.kind === 'dictSet' || node.kind === 'arrSet' || node.kind === 'propSet'
            || node.kind === 'arrPush' || node.kind === 'dictDelete'
            || node.kind === 'arrReverse' || node.kind === 'arrPop' || node.kind === 'arrShift'
        ) {
            if (node.target.kind === 'varRef' && vars.has(node.target.name)) return true;
            const root = collectAccessChain(node.target)?.root;
            if (root?.kind === 'varRef' && vars.has(root.name)) return true;
        }
        if (node.kind === 'update') {
            if (node.operand.kind === 'varRef' && vars.has(node.operand.name)) return true;
            const root = collectAccessChain(node.operand)?.root;
            if (root?.kind === 'varRef' && vars.has(root.name)) return true;
        }
        return false;
    });
}

function bodyMayMutateSelf(stmts: readonly IRStmt[]): boolean {
    return someIRNode(stmts, (node) => {
        if (node.kind === 'awaitExpr' || node.kind === 'lambda' || node.kind === 'superCall') return true;
        if (node.kind === 'methodCall' && node.receiver.kind === 'thisRef') {
            return !isSafeKeyReaderMethod(node.method);
        }
        if (
            node.kind === 'assign' || node.kind === 'compoundAssign'
            || node.kind === 'dictSet' || node.kind === 'arrSet' || node.kind === 'propSet'
            || node.kind === 'arrPush' || node.kind === 'dictDelete'
            || node.kind === 'arrReverse' || node.kind === 'arrPop' || node.kind === 'arrShift'
        ) {
            if (node.target.kind === 'propGet' && node.target.target.kind === 'thisRef') return true;
            const root = collectAccessChain(node.target)?.root;
            if (root?.kind === 'propGet' && root.target.kind === 'thisRef') return true;
        }
        if (node.kind === 'update') {
            if (node.operand.kind === 'propGet' && node.operand.target.kind === 'thisRef') return true;
            const root = collectAccessChain(node.operand)?.root;
            if (root?.kind === 'propGet' && root.target.kind === 'thisRef') return true;
        }
        return false;
    });
}

function isVarMutatedOrShadowedInStmts(stmts: readonly IRStmt[], name: string): boolean {
    const single = new Set([name]);
    if (isAnyVarMutatedInStmts(stmts, single)) return true;
    return someIRNode(stmts, (node) => bindsName(node as LocalNode, name));
}

function emitValueMutatePath(
    ctx: RustMethodContext,
    lines: string[],
    rootExpr: string,
    keys: IRExpr[],
    valExpr: string,
    level: number,
    rootKind: 'value' | 'dict' | 'opt_dict' = 'value',
): void {
    const pad = ind(ctx, level);
    const vTmp = freshTmp(ctx, '__val');
    lines.push(`${pad}{`);
    lines.push(`${pad}    let ${vTmp} = ${valExpr};`);
    const keyTmps: Array<{ intOptCode: string; strName: string }> = [];
    for (let idx = 0; idx < keys.length; idx++) {
        const ke = printExpr(ctx, keys[idx]);
        const ks = freshTmp(ctx, '__ks');
        const isLast = idx === keys.length - 1;
        if (!isLast) {
            lines.push(`${pad}    let ${ks} = ${coerce(ke, 'String', ctx)};`);
            keyTmps.push({ intOptCode: 'None::<i64>', strName: ks });
        } else if (ke.ty === 'i64') {
            const ki = freshTmp(ctx, '__ki');
            lines.push(`${pad}    let ${ki}: i64 = ${ke.code};`);
            lines.push(`${pad}    let ${ks} = ${ki}.to_string();`);
            keyTmps.push({ intOptCode: `Some(${ki})`, strName: ks });
        } else if (ke.ty === 'OptI64') {
            const ki = freshTmp(ctx, '__ki');
            lines.push(`${pad}    let ${ki}: Option<i64> = ${ke.code};`);
            lines.push(`${pad}    let ${ks} = ${coerce(typed(ki, 'OptI64'), 'String', ctx)};`);
            keyTmps.push({ intOptCode: ki, strName: ks });
        } else if (ke.ty === 'Value' || ke.ty === 'ValRef') {
            const ki = freshTmp(ctx, '__ki');
            if (ke.place || ke.ty === 'ValRef') {
                lines.push(`${pad}    let ${ki}: Option<i64> = (${ke.code}).as_i64();`);
                lines.push(`${pad}    let ${ks} = ${coerce(ke, 'String', ctx)};`);
            } else {
                const kv = freshTmp(ctx, '__kv');
                lines.push(`${pad}    let ${kv}: Value = ${ke.code};`);
                lines.push(`${pad}    let ${ki}: Option<i64> = ${kv}.as_i64();`);
                lines.push(`${pad}    let ${ks} = ${coerce(typed(kv, 'Value'), 'String', ctx)};`);
            }
            keyTmps.push({ intOptCode: ki, strName: ks });
        } else {
            lines.push(`${pad}    let ${ks} = ${coerce(ke, 'String', ctx)};`);
            keyTmps.push({ intOptCode: 'None::<i64>', strName: ks });
        }
    }
    let cur: string;
    let rootTmp: string | undefined;
    if (rootKind === 'dict') {
        rootTmp = freshTmp(ctx, '__rt');
        lines.push(`${pad}    let mut ${rootTmp} = Value::Dict(std::mem::take(&mut ${rootExpr}));`);
        cur = `&mut ${rootTmp}`;
    } else if (rootKind === 'opt_dict') {
        rootTmp = freshTmp(ctx, '__rt');
        lines.push(`${pad}    let mut ${rootTmp} = if let Some(__d) = ${rootExpr}.take() { Value::Dict(__d) } else { Value::Map(IndexMap::new()) };`);
        cur = `&mut ${rootTmp}`;
    } else {
        cur = rootExpr;
    }
    for (let i = 0; i < keyTmps.length - 1; i++) {
        const { strName } = keyTmps[i];
        const nextCur = freshTmp(ctx, '__m');
        lines.push(`${pad}    if !matches!(${cur}, Value::Dict(_)) { *${cur} = Value::Map(IndexMap::new()); }`);
        lines.push(`${pad}    let ${nextCur}: &mut Value = if let Value::Dict(__d) = ${cur} { Arc::make_mut(__d).entry(${strName}).or_insert(Value::Map(IndexMap::new())) } else { unreachable!() };`);
        cur = nextCur;
    }
    const last = keyTmps[keyTmps.length - 1];
    lines.push(`${pad}    if let Value::Dict(__d) = ${cur} {`);
    lines.push(`${pad}        if !try_book_meta_write(&*__d, ${last.strName}.as_str(), &${vTmp}) {`);
    lines.push(`${pad}            Arc::make_mut(__d).insert(${last.strName}, ${vTmp});`);
    lines.push(`${pad}        }`);
    lines.push(`${pad}    } else if let Value::Arr(__a) = ${cur} {`);
    lines.push(`${pad}        if let Some(__i) = ${last.intOptCode} {`);
    lines.push(`${pad}            let __v = Arc::make_mut(__a);`);
    lines.push(`${pad}            if __i >= 0 && (__i as usize) < __v.len() { __v[__i as usize] = ${vTmp}; }`);
    lines.push(`${pad}        }`);
    lines.push(`${pad}    }`);
    if (rootTmp && rootKind === 'dict') {
        lines.push(`${pad}    if let Value::Dict(__d) = ${rootTmp} { ${rootExpr} = __d; }`);
    } else if (rootTmp && rootKind === 'opt_dict') {
        lines.push(`${pad}    if let Value::Dict(__d) = ${rootTmp} { ${rootExpr} = Some(__d); }`);
    }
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
        const rhs = isNullLit(value) ? defaultInitForTy(ty) : localWrite(ctx, printExpr(ctx, value), ty);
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
                lines.push(`${pad}self.${field.rustField} = ${coerce(val, 'Value', ctx)};`);
                return;
            case 'opt_string':
                lines.push(`${pad}self.${field.rustField} = ${coerce(val, 'OptString', ctx)};`);
                return;
            case 'dict':
                lines.push(`${pad}self.${field.rustField} = ${coerce(val, 'Dict', ctx)};`);
                return;
            case 'opt_dict':
                lines.push(`${pad}self.${field.rustField} = ${coerce(val, 'OptDict', ctx)};`);
                return;
            case 'list':
                lines.push(`${pad}self.${field.rustField} = ${coerce(val, 'List', ctx)};`);
                return;
            case 'opt_cache':
                lines.push(`${pad}self.${field.rustField} = ${coerce(val, 'OptCache', ctx)};`);
                return;
            case 'book_map': {
                const dCode = coerce(val, 'Dict', ctx);
                lines.push(`${pad}{ let __d = ${dCode}; let mut __drop: Vec<String> = Vec::new(); for __k in self.${field.rustField}.keys() { if !__d.contains_key(__k) { __drop.push(__k.clone()); } } for __k in __drop { self.${field.rustField}.shift_remove(&__k); } for (__k, __v) in __d.iter() { let __b = Book::from_ref(__v); CacheStore::put(&mut self.${field.rustField}, __k, __b); } }`);
                return;
            }
            case 'cache_map': {
                const dCode = coerce(val, 'Dict', ctx);
                lines.push(`${pad}{ let __d = ${dCode}; let mut __drop: Vec<String> = Vec::new(); for __k in self.${field.rustField}.keys() { if !__d.contains_key(__k) { __drop.push(__k.clone()); } } for __k in __drop { self.${field.rustField}.shift_remove(&__k); } for (__k, __v) in __d.iter() { let __c = Cache::from_ref(__v); CacheStore::put(&mut self.${field.rustField}, __k, __c); } }`);
                return;
            }
            case 'cache_shelf': {
                const dCode = coerce(val, 'Dict', ctx);
                lines.push(`${pad}{ let __d = ${dCode}; let mut __drop: Vec<String> = Vec::new(); for __k in self.${field.rustField}.keys() { if !__d.contains_key(__k) { __drop.push(__k.clone()); } } for __k in __drop { self.${field.rustField}.shift_remove(&__k); } for (__k, __v) in __d.iter() { if let Value::Dict(__inner) = __v { CacheShelves::ensure(&mut self.${field.rustField}, __k); if let Some(__m) = self.${field.rustField}.get_mut(__k) { let mut __idrop: Vec<String> = Vec::new(); for __ik in __m.keys() { if !__inner.contains_key(__ik) { __idrop.push(__ik.clone()); } } for __ik in __idrop { __m.shift_remove(&__ik); } } for (__ik, __iv) in __inner.iter() { let __c = Cache::from_ref(__iv); CacheShelves::put2(&mut self.${field.rustField}, __k, __ik, __c); } } } }`);
                return;
            }
            default:
                return assertNever(field.kind, 'emitAssign.field');
            }
        }
        lines.push(`${pad}self.${rustIdent(target.prop)} = ${coerce(val, 'Value', ctx)};`);
        return;
    }
    // 3. Precise fields
    if (target.kind === 'propGet' && target.target.kind === 'varRef' && lookupVarTy(ctx, target.target.name) === 'Precise') {
        const rn = rustIdent(target.target.name);
        const val = printExpr(ctx, value);
        if (target.prop === 'decimals') {
            lines.push(`${pad}${rn}.decimals = ${coerce(val, 'i64', ctx)};`);
            return;
        }
        if (target.prop === 'integer') {
            lines.push(`${pad}${rn}.integer = ${coerce(val, 'String', ctx)};`);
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
                    const bVal = (val.ty === 'Book' || val.ty === 'OptBook') ? owned(ctx, val) : coerce(val, 'OptBook', ctx);
                    lines.push(`${pad}{ let __key = ${toCacheKeyRef(k)}; let __book = ${bVal}; CacheStore::put(&mut self.${field.rustField}, __key, __book); }`);
                    return;
                }
                if (field.kind === 'cache_map' && keys.length === 1) {
                    const k = printExpr(ctx, keys[0]);
                    const cVal = (val.ty === 'Cache' || val.ty === 'OptCache') ? owned(ctx, val) : coerce(val, 'OptCache', ctx);
                    lines.push(`${pad}{ let __key = ${toCacheKeyRef(k)}; let __cache = ${cVal}; CacheStore::put(&mut self.${field.rustField}, __key, __cache); }`);
                    return;
                }
                if (field.kind === 'cache_shelf' && keys.length === 1) {
                    const k = printExpr(ctx, keys[0]);
                    lines.push(`${pad}CacheShelves::ensure(&mut self.${field.rustField}, ${toCacheKeyRef(k)});`);
                    return;
                }
                if (field.kind === 'cache_shelf' && keys.length === 2) {
                    const k0 = printExpr(ctx, keys[0]);
                    const k1 = printExpr(ctx, keys[1]);
                    const cVal = (val.ty === 'Cache' || val.ty === 'OptCache') ? owned(ctx, val) : coerce(val, 'OptCache', ctx);
                    lines.push(`${pad}{ let __k0 = ${toCacheKeyRef(k0)}; let __k1 = ${toCacheKeyRef(k1)}; let __cache = ${cVal}; CacheShelves::put2(&mut self.${field.rustField}, __k0, __k1, __cache); }`);
                    return;
                }
                if (field.kind === 'dict' && keys.length === 1) {
                    const k = coerce(printExpr(ctx, keys[0]), 'String', ctx);
                    if (ctx.localOptions && root.prop === 'options') {
                        lines.push(`${pad}{ let __key = ${k}; let __item = ${coerce(val, 'Value', ctx)}; self.set_shared_option(__key, __item); }`);
                        return;
                    }
                    lines.push(`${pad}{ let __key = ${k}; let __item = ${coerce(val, 'Value', ctx)}; Arc::make_mut(&mut self.${field.rustField}).insert(__key, __item); }`);
                    return;
                }
                if (field.kind === 'dict') {
                    if (ctx.localOptions && root.prop === 'options') {
                        const tmp = freshTmp(ctx, '__fd');
                        const k0 = coerce(printExpr(ctx, keys[0]), 'String', ctx);
                        lines.push(`${pad}{ let __k0 = ${k0}; let mut ${tmp} = self.shared_options_dict();`);
                        emitValueMutatePath(ctx, lines, tmp, keys, coerce(val, 'Value', ctx), level + 1, 'dict');
                        lines.push(`${pad}    if let Some(__v) = Arc::make_mut(&mut ${tmp}).shift_remove(__k0.as_str()) { self.set_shared_option(__k0, __v); } }`);
                        return;
                    }
                    emitValueMutatePath(ctx, lines, `self.${field.rustField}`, keys, coerce(val, 'Value', ctx), level, 'dict');
                    return;
                }
                if (field.kind === 'opt_dict') {
                    emitValueMutatePath(ctx, lines, `self.${field.rustField}`, keys, coerce(val, 'Value', ctx), level, 'opt_dict');
                    return;
                }
                if (field.kind === 'value') {
                    emitValueMutatePath(ctx, lines, `&mut self.${field.rustField}`, keys, coerce(val, 'Value', ctx), level);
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
                        if (kExpr.ty === 'List' || kExpr.ty === 'ListRef' || kExpr.ty === 'VecValue') {
                            lines.push(`${pad}for __ki in (${kExpr.code}).iter() { ${rn}.remove_subscription(__ki.as_str()); }`);
                        } else if (kExpr.ty === 'String' || kExpr.ty === 'StrRef' || kExpr.ty === 'OptString' || kExpr.ty === 'OptStrRef') {
                            lines.push(`${pad}${rn}.remove_subscription(${toOptStrArg(kExpr)});`);
                        } else {
                            lines.push(`${pad}{ let __k = ${coerce(kExpr, 'Value', ctx)}; if let Value::Arr(__ks) = &__k { for __ki in __ks.iter() { ${rn}.remove_subscription(__ki.as_str()); } } else { ${rn}.remove_subscription(__k.as_str()); } }`);
                        }
                        return;
                    }
                    const newDict = coerce(printExpr(ctx, value), 'Dict', ctx);
                    lines.push(`${pad}{ let __nd = ${newDict}; let __old = ${rn}.subscriptions.clone(); for __ok in __old.keys() { if !__nd.contains_key(__ok) { ${rn}.remove_subscription(__ok.as_str()); } } for (__nk, __nv) in __nd.iter() { if __old.get(__nk) != Some(__nv) { ${rn}.add_subscription(__nk.as_str(), __nv.clone()); } } }`);
                    return;
                }
                if (keys.length === 2) {
                    const k = printExpr(ctx, keys[1]);
                    const v = coerce(printExpr(ctx, value), 'Value', ctx);
                    lines.push(`${pad}${rn}.add_subscription(${toStrArg(k)}, ${v});`);
                    return;
                }
            }
        }
        // 4c. `local[k]... = val`
        if (root.kind === 'varRef') {
            const rn = rustIdent(root.name);
            const rty = lookupVarTy(ctx, root.name);
            let val = printExpr(ctx, value);
            // Lazy nested market defaults are constant too. Keep each literal in its own scope.
            if (ctx.base && ctx.method.name === 'safeMarketStructure' && value.kind === 'dictLit'
                && val.ty === 'Dict' && isStaticDefault(value)) {
                val = typed(`{ static DEFAULT: LazyLock<Dict> = LazyLock::new(|| ${val.code}); DEFAULT.clone() }`, 'Dict');
            }
            // Typed records keep their wire representation in `raw`. Rebuild
            // projected fields as well, so future native reads see the write.
            if (ctx.base && (rty === 'OptMarket' || rty === 'OptCurrency') && keys.length === 1) {
                const key = coerce(printExpr(ctx, keys[0]), 'String', ctx);
                const record = rty === 'OptMarket' ? 'Market' : 'Currency';
                lines.push(`${pad}{ let __key = ${key}; let __item = ${coerce(val, 'Value', ctx)}; if let Some(__row) = &mut ${rn} { if let Value::Dict(__d) = &mut __row.raw { Arc::make_mut(__d).insert(__key, __item); } *__row = ${record}::from_value(std::mem::take(&mut __row.raw)); } }`);
                return;
            }
            if ((rty === 'Currency' || rty === 'Market') && keys.length === 1) {
                const key = coerce(printExpr(ctx, keys[0]), 'String', ctx);
                lines.push(`${pad}{ let __key = ${key}; let __item = ${coerce(val, 'Value', ctx)}; if let Value::Dict(__d) = &mut ${rn}.raw { Arc::make_mut(__d).insert(__key, __item); } ${rn} = ${rty}::from_value(${rn}.raw); }`);
                return;
            }
            // Direct OrderBook metadata write: `orderbook['nonce'] = val`, `orderbook['timestamp'] = val`, etc.
            if ((rty === 'Book' || rty === 'OptBook') && keys.length === 1 && keys[0].kind === 'strLit') {
                lines.push(`${pad}${rn}.set_book_meta(${escapeRustString(keys[0].value)}, ${coerce(val, 'Value', ctx)});`);
                return;
            }
            // Direct single-key IndexMap write: `request['symbol'] = ...`
            if (rty === 'IndexMap' && keys.length === 1) {
                const k = coerce(printExpr(ctx, keys[0]), 'String', ctx);
                const row = ctx.cacheRows.get(root.name);
                const writeThrough = row ? ` (${row.cache}).put_hashmap(${row.symbol}, Some(__key.as_str()), __item.clone());` : '';
                lines.push(`${pad}{ let __key = ${k}; let __item = ${coerce(val, 'Value', ctx)};${writeThrough} ${rn}.insert(__key, __item); }`);
                return;
            }
            // Direct single-key Dict write: `request['symbol'] = ...`
            if (rty === 'Dict' && keys.length === 1) {
                const k = coerce(printExpr(ctx, keys[0]), 'String', ctx);
                // Evaluate the source operands before taking a mutable borrow of
                // the container, e.g. result[k] = extend(result[k], patch).
                const row = ctx.cacheRows.get(root.name);
                const writeThrough = row ? ` (${row.cache}).put_hashmap(${row.symbol}, Some(__key.as_str()), __item.clone());` : '';
                lines.push(`${pad}{ let __key = ${k}; let __item = ${coerce(val, 'Value', ctx)};${writeThrough} Arc::make_mut(&mut ${rn}).insert(__key, __item); }`);
                return;
            }
            if (rty === 'OptDict' && keys.length === 1) {
                const k = coerce(printExpr(ctx, keys[0]), 'String', ctx);
                lines.push(`${pad}{ let __key = ${k}; let __item = ${coerce(val, 'Value', ctx)}; if let Some(__d) = &mut ${rn} { Arc::make_mut(__d).insert(__key, __item); } }`);
                return;
            }
            // Direct single-index VecValue write
            if (rty === 'VecValue' && keys.length === 1) {
                const i = coerce(printExpr(ctx, keys[0]), 'i64', ctx);
                lines.push(`${pad}{ let __i = ${i}; let __item = ${coerce(val, 'Value', ctx)}; if __i >= 0 && (__i as usize) < ${rn}.len() { ${rn}[__i as usize] = __item; } }`);
                return;
            }
            // Direct single-index List write
            if (rty === 'List' && keys.length === 1) {
                const i = coerce(printExpr(ctx, keys[0]), 'i64', ctx);
                lines.push(`${pad}{ let __i = ${i}; let __item = ${coerce(val, 'Value', ctx)}; let __v = Arc::make_mut(&mut ${rn}); if __i >= 0 && (__i as usize) < __v.len() { __v[__i as usize] = __item; } }`);
                return;
            }
            // Nested numeric list updates, e.g. ohlcvs[candle][i_high].
            if (ctx.base && rty === 'List' && keys.length === 2) {
                const [row, col] = keys.map(k => coerce(printExpr(ctx, k), 'i64', ctx));
                lines.push(`${pad}{ let __i = ${row}; let __j = ${col}; let __item = ${coerce(val, 'Value', ctx)}; if let Some(Value::Arr(__row)) = Arc::make_mut(&mut ${rn}).get_mut(__i as usize) { if let Some(__cell) = Arc::make_mut(__row).get_mut(__j as usize) { *__cell = __item; } } }`);
                return;
            }
            // Multi-level Dict / OptDict / Value path
            if (rty === 'Dict') {
                emitValueMutatePath(ctx, lines, rn, keys, coerce(val, 'Value', ctx), level, 'dict');
                return;
            }
            if (rty === 'OptDict') {
                emitValueMutatePath(ctx, lines, rn, keys, coerce(val, 'Value', ctx), level, 'opt_dict');
                return;
            }
            if (rty === 'Value') {
                emitValueMutatePath(ctx, lines, `&mut ${rn}`, keys, coerce(val, 'Value', ctx), level);
                return;
            }
            if (ctx.base) throw new Error(`Unsupported base assignment to ${root.name} (${rty}) in ${ctx.method.name}`);
            lines.push(val.place ? `${pad}let _ = &(${val.code});` : `${pad}let _ = ${val.code};`);
            return;
        }
    }
    if (ctx.base) throw new Error(`Unsupported base assignment to ${target.kind} in ${ctx.method.name}`);
    const ignored = printExpr(ctx, value);
    lines.push(ignored.place ? `${pad}let _ = &(${ignored.code});` : `${pad}let _ = ${ignored.code};`);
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
            lines.push(`${pad}${rn} ${sym} ${coerce(printExpr(ctx, value), 'i64', ctx)};`);
            return;
        }
        if ((op === 'numAdd' || op === 'sub' || op === 'mul' || op === 'div' || op === 'mod') && ty === 'f64') {
            const sym = op === 'numAdd' ? '+=' : op === 'sub' ? '-=' : op === 'mul' ? '*=' : op === 'div' ? '/=' : '%=';
            lines.push(`${pad}${rn} ${sym} ${coerce(printExpr(ctx, value), 'f64', ctx)};`);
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
        if (ty === 'VecValue' || ty === 'VecString') {
            lines.push(`${pad}${rn}.reverse();`);
            return;
        }
        if (ty === 'List') {
            lines.push(`${pad}Arc::make_mut(&mut ${rn}).reverse();`);
            return;
        }
        if (ty === 'OptList') {
            lines.push(`${pad}if let Some(__a) = &mut ${rn} { Arc::make_mut(__a).reverse(); }`);
            return;
        }
        if (ty === 'Value') {
            lines.push(`${pad}if let Value::Arr(__a) = &mut ${rn} { Arc::make_mut(__a).reverse(); }`);
            return;
        }
    }
    const e = (expr.kind === 'methodCall' && expr.receiver.kind === 'thisRef')
        ? printThisMethodCall(ctx, expr, false, true)
        : printExpr(ctx, expr);
    if (e.ty === 'Void') {
        lines.push(`${pad}${e.code};`);
    } else if (e.place) {
        lines.push(`${pad}let _ = &(${e.code});`);
    } else {
        lines.push(`${pad}let _ = ${e.code};`);
    }
}

function emitArrPush(ctx: RustMethodContext, lines: string[], target: IRExpr, item: IRExpr, level: number): void {
    const pad = ind(ctx, level);
    const itemExpr = printExpr(ctx, item);
    if (target.kind === 'varRef') {
        const rn = rustIdent(target.name);
        const ty = lookupVarTy(ctx, target.name);
        if (ty === 'VecString') {
            lines.push(`${pad}${rn}.push(${coerce(itemExpr, 'String', ctx)});`);
            return;
        }
        const itemVal = coerce(itemExpr, 'Value', ctx);
        if (ty === 'List') {
            lines.push(`${pad}Arc::make_mut(&mut ${rn}).push(${itemVal});`);
            return;
        }
        if (ty === 'OptList') {
            lines.push(`${pad}if let Some(__a) = &mut ${rn} { Arc::make_mut(__a).push(${itemVal}); }`);
            return;
        }
        if (ty === 'VecValue') {
            lines.push(`${pad}${rn}.push(${itemVal});`);
            return;
        }
        if (ty === 'Value') {
            lines.push(`${pad}if let Value::Arr(__a) = &mut ${rn} { Arc::make_mut(__a).push(${itemVal}); }`);
            return;
        }
    }
    const itemVal = coerce(itemExpr, 'Value', ctx);
    const chain = collectAccessChain(target);
    if (chain && chain.root.kind === 'varRef') {
        const rn = rustIdent(chain.root.name);
        const rty = lookupVarTy(ctx, chain.root.name);
        const lastKey = chain.keys[chain.keys.length - 1];
        if (chain.keys.length === 1 && lastKey.kind === 'strLit' && lastKey.value === 'cache' && (rty === 'Book' || rty === 'OptBook')) {
            lines.push(`${pad}${rn}.cache_push(${itemVal});`);
            return;
        }
        const kStr = coerce(printExpr(ctx, lastKey), 'String', ctx);
        if (rty === 'IndexMap') {
            lines.push(`${pad}{ let __v = ${itemVal}; let __ks = ${kStr}; if let Some(Value::Arr(__a)) = ${rn}.get_mut(&__ks) { Arc::make_mut(__a).push(__v); } }`);
            return;
        }
        if (rty === 'Dict') {
            lines.push(`${pad}{ let __v = ${itemVal}; let __ks = ${kStr}; if let Some(Value::Arr(__a)) = Arc::make_mut(&mut ${rn}).get_mut(&__ks) { Arc::make_mut(__a).push(__v); } }`);
            return;
        }
        if (rty === 'Value') {
            lines.push(`${pad}{ let __v = ${itemVal}; let __ks = ${kStr}; if let Value::Dict(__d) = &mut ${rn} { if let Some(Value::Arr(__a)) = Arc::make_mut(__d).get_mut(&__ks) { Arc::make_mut(__a).push(__v); } } }`);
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
        if (ty === 'IndexMap') {
            lines.push(`${pad}${rn}.shift_remove(${toStrArg(kExpr)});`);
            return;
        }
        if (ty === 'Dict') {
            lines.push(`${pad}Arc::make_mut(&mut ${rn}).shift_remove(${toStrArg(kExpr)});`);
            return;
        }
        if (ty === 'OptDict') {
            lines.push(`${pad}if let Some(__d) = &mut ${rn} { Arc::make_mut(__d).shift_remove(${toStrArg(kExpr)}); }`);
            return;
        }
        if (ty === 'Value') {
            lines.push(`${pad}if let Value::Dict(__d) = &mut ${rn} { Arc::make_mut(__d).shift_remove(${toStrArg(kExpr)}); }`);
            return;
        }
    }
    if (target.kind === 'propGet' && target.target.kind === 'thisRef') {
        const field = exchangeField(ctx, target.prop, true);
        if (ctx.base && field?.kind === 'value') {
            lines.push(`${pad}if let Value::Dict(__d) = &mut self.${field.rustField} { Arc::make_mut(__d).shift_remove(${toStrArg(kExpr)}); }`);
            return;
        }
        if (field?.kind === 'dict') {
            lines.push(`${pad}Arc::make_mut(&mut self.${field.rustField}).shift_remove(${toStrArg(kExpr)});`);
            return;
        }
        if (field?.kind === 'book_map' || field?.kind === 'cache_map') {
            lines.push(`${pad}CacheStore::forget(&mut self.${field.rustField}, ${toCacheKeyRef(kExpr)});`);
            return;
        }
        if (field?.kind === 'cache_shelf') {
            lines.push(`${pad}CacheShelves::forget(&mut self.${field.rustField}, ${toCacheKeyRef(kExpr)});`);
            return;
        }
    }
    if (target.kind === 'dictGet' && target.target.kind === 'propGet' && target.target.target.kind === 'thisRef') {
        const field = EXCHANGE_FIELDS[target.target.prop];
        if (field?.kind === 'cache_shelf') {
            const sym = printExpr(ctx, target.key);
            lines.push(`${pad}CacheShelves::forget2(&mut self.${field.rustField}, ${toCacheKeyRef(sym)}, ${toCacheKeyRef(kExpr)});`);
            return;
        }
    }
    if (target.kind === 'propGet' && (target.prop === 'subscriptions' || target.prop === 'futures')) {
        const recv = printExpr(ctx, target.target);
        const rmFn = target.prop === 'subscriptions' ? 'remove_subscription' : 'remove_future';
        if ((recv.ty === 'ClientHandle' || recv.ty === 'ClientHandleRef') && target.target.kind === 'varRef') {
            lines.push(`${pad}${rustIdent(target.target.name)}.${rmFn}(${toOptStrArg(kExpr)});`);
            return;
        }
        lines.push(`${pad}{ let mut __c = ClientHandle::from_value(&(${coerce(recv, 'Value', ctx)})); __c.${rmFn}(${toOptStrArg(kExpr)}); }`);
        return;
    }
    if (ctx.base) throw new Error(`Unsupported base delete from ${target.kind} in ${ctx.method.name}`);
    lines.push(kExpr.place ? `${pad}let _ = &(${kExpr.code});` : `${pad}let _ = ${kExpr.code};`);
}
