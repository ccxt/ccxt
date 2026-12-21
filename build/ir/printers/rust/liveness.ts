// Sound backward dataflow liveness & last-use move analysis for the Rust Typed IR printer.
// Identifies specific `varRef` AST nodes proven dead on all outgoing control-flow paths
// so owned consumers can MOVE locals/params instead of emitting `.clone()`.

import {
    assertNever,
    type IRExpr,
    type IRMethod,
    type IRStmt,
} from '../../types.js';
import { someIRNode } from '../../walk.js';
import { ERROR_CONSTRUCTORS } from './contracts.js';
import type { RustTy } from './types.js';

const NON_OPTIONAL_PARAM_TYS = new Set<RustTy>([
    'Dict', 'List', 'String', 'i64', 'f64', 'bool', 'Market', 'Currency', 'Bytes', 'VecString', 'IndexMap', 'VecValue',
]);

interface VarSym {
    readonly id: number;
    readonly name: string;
    readonly loopDepth: number;
    readonly tryAsyncDepth: number;
    readonly nonOptional: boolean;
    movable: boolean;
}

const BUILTIN_CONST_NAMES = new Set<string>([
    'undefined', 'null', 'Infinity', 'NaN',
    'DECIMAL_PLACES', 'SIGNIFICANT_DIGITS', 'TICK_SIZE',
    'ROUND', 'TRUNCATE', 'NO_PADDING', 'PAD_WITH_ZERO',
    'secp256k1', 'sha256', 'sha512', 'sha384', 'sha1', 'md5', 'keccak',
]);

function isNullLitExpr(e: IRExpr): boolean {
    if (e.kind === 'paren') return isNullLitExpr(e.expr);
    if (e.kind === 'nullLit') return true;
    if (e.kind === 'varRef' && (e.name === 'undefined' || e.name === 'null')) return true;
    return false;
}

function collectRootAndKeys(expr: IRExpr): { root: IRExpr; keys: IRExpr[] } | null {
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
            cur = cur.target;
        } else {
            break;
        }
    }
    return { root: cur, keys };
}

/**
 * Compute the set of `varRef` `IRExpr` nodes in `method` that are provably the
 * last read of their binding and safe to move in generated Rust.
 */
export function computeLastUseNodes(method: IRMethod, paramTypes?: ReadonlyMap<string, RustTy>): Set<IRExpr> {
    let nextSymId = 1;
    const symsById: VarSym[] = [];
    const nodeToSym = new Map<IRExpr, VarSym>();
    const nonMovableNodes = new Set<IRExpr>();
    const directAssignTargetSym = new Map<IRStmt, VarSym>();
    const arrayDestrReassignSyms = new Map<IRStmt, VarSym[]>();

    // -----------------------------------------------------------------------
    // Pass 1: Forward lexical scope resolution (handles shadowing & depths)
    // -----------------------------------------------------------------------
    type Scope = Map<string, VarSym>;

    const makeSym = (name: string, loopDepth: number, tryAsyncDepth: number, movable = true, nonOptional = false): VarSym => {
        const sym: VarSym = {
            id: nextSymId++,
            name,
            loopDepth,
            tryAsyncDepth,
            nonOptional,
            movable,
        };
        symsById[sym.id] = sym;
        return sym;
    };

    const rootScope: Scope = new Map();
    for (const p of method.params) {
        const pTy = paramTypes?.get(p.name);
        const nonOpt = pTy !== undefined && NON_OPTIONAL_PARAM_TYS.has(pTy);
        rootScope.set(p.name, makeSym(p.name, 0, 0, true, nonOpt));
    }

    const bindExpr = (expr: IRExpr | undefined, scope: Scope): void => {
        if (!expr) return;
        switch (expr.kind) {
        case 'strLit':
        case 'intLit':
        case 'floatLit':
        case 'boolLit':
        case 'nullLit':
        case 'thisRef':
        case 'dateNow':
            return;
        case 'varRef': {
            if (expr.cryptoAlgo || expr.isErrorClass || ERROR_CONSTRUCTORS[expr.name] || BUILTIN_CONST_NAMES.has(expr.name)) {
                return;
            }
            const sym = scope.get(expr.name);
            if (sym) {
                nodeToSym.set(expr, sym);
            }
            return;
        }
        case 'paren':
        case 'cast':
        case 'truthy':
        case 'awaitExpr':
        case 'toString': {
            bindExpr(expr.kind === 'toString' ? expr.target : expr.expr, scope);
            if (expr.kind === 'toString' && expr.radix) bindExpr(expr.radix, scope);
            return;
        }
        case 'propGet':
            bindExpr(expr.target, scope);
            return;
        case 'propSet':
            if (expr.target.kind === 'varRef') nonMovableNodes.add(expr.target);
            bindExpr(expr.target, scope);
            bindExpr(expr.value, scope);
            return;
        case 'dictGet':
            bindExpr(expr.target, scope);
            bindExpr(expr.key, scope);
            return;
        case 'arrGet':
        case 'strGet':
            bindExpr(expr.target, scope);
            bindExpr(expr.index, scope);
            return;
        case 'dictSet': {
            const chain = collectRootAndKeys(expr.target);
            if (chain?.root.kind === 'varRef') nonMovableNodes.add(chain.root);
            bindExpr(expr.target, scope);
            bindExpr(expr.key, scope);
            bindExpr(expr.value, scope);
            return;
        }
        case 'arrSet': {
            const chain = collectRootAndKeys(expr.target);
            if (chain?.root.kind === 'varRef') nonMovableNodes.add(chain.root);
            bindExpr(expr.target, scope);
            bindExpr(expr.index, scope);
            bindExpr(expr.value, scope);
            return;
        }
        case 'dictDelete': {
            const chain = collectRootAndKeys(expr.target);
            if (chain?.root.kind === 'varRef') nonMovableNodes.add(chain.root);
            bindExpr(expr.target, scope);
            bindExpr(expr.key, scope);
            return;
        }
        case 'arrPush': {
            const chain = collectRootAndKeys(expr.target);
            if (chain?.root.kind === 'varRef') nonMovableNodes.add(chain.root);
            bindExpr(expr.target, scope);
            bindExpr(expr.item, scope);
            return;
        }
        case 'arrPop':
        case 'arrShift':
        case 'arrReverse':
        case 'strLen':
        case 'arrLen':
        case 'dictLen':
        case 'bytesLen':
        case 'strTrim':
        case 'strToLower':
        case 'strToUpper':
        case 'dictKeys':
        case 'dictValues': {
            if ((expr.kind === 'arrPop' || expr.kind === 'arrShift' || expr.kind === 'arrReverse') && expr.target.kind === 'varRef') {
                nonMovableNodes.add(expr.target);
            }
            bindExpr(expr.target, scope);
            return;
        }
        case 'strConcat':
        case 'numAdd':
        case 'compare':
        case 'mathBinary':
        case 'nullishCoalesce':
            bindExpr(expr.left, scope);
            bindExpr(expr.right, scope);
            return;
        case 'arith':
        case 'logical':
            bindExpr(expr.left, scope);
            bindExpr(expr.right, scope);
            return;
        case 'update':
            if (expr.operand.kind === 'varRef') nonMovableNodes.add(expr.operand);
            bindExpr(expr.operand, scope);
            return;
        case 'strSlice':
        case 'arrSlice':
        case 'bytesSlice':
            bindExpr(expr.target, scope);
            bindExpr(expr.start, scope);
            bindExpr(expr.end, scope);
            return;
        case 'strIncludes':
        case 'strIndexOf':
            bindExpr(expr.target, scope);
            bindExpr(expr.search, scope);
            return;
        case 'arrIncludes':
        case 'arrIndexOf':
            bindExpr(expr.target, scope);
            bindExpr(expr.item, scope);
            return;
        case 'dictHasKey':
            bindExpr(expr.target, scope);
            bindExpr(expr.key, scope);
            return;
        case 'strSplit':
        case 'arrJoin':
            bindExpr(expr.target, scope);
            bindExpr(expr.sep, scope);
            return;
        case 'strReplace':
        case 'strReplaceAll':
            bindExpr(expr.target, scope);
            bindExpr(expr.search, scope);
            bindExpr(expr.replacement, scope);
            return;
        case 'strStartsWith':
            bindExpr(expr.target, scope);
            bindExpr(expr.prefix, scope);
            return;
        case 'strEndsWith':
            bindExpr(expr.target, scope);
            bindExpr(expr.suffix, scope);
            return;
        case 'strPadStart':
        case 'strPadEnd':
            bindExpr(expr.target, scope);
            bindExpr(expr.length, scope);
            bindExpr(expr.padChar, scope);
            return;
        case 'arrConcat':
            bindExpr(expr.target, scope);
            bindExpr(expr.other, scope);
            return;
        case 'jsonParse':
        case 'jsonStringify':
        case 'promiseAll':
        case 'mathUnary':
        case 'parseFloat':
        case 'numberIsInteger':
            bindExpr(expr.arg, scope);
            return;
        case 'parseInt':
            bindExpr(expr.arg, scope);
            bindExpr(expr.radix, scope);
            return;
        case 'typeCheck':
            bindExpr(expr.target, scope);
            return;
        case 'arrayLit':
            for (const el of expr.elements) bindExpr(el.expr, scope);
            return;
        case 'dictLit':
            for (const entry of expr.entries) {
                if (!entry.spread) bindExpr(entry.key, scope);
                bindExpr(entry.value, scope);
            }
            return;
        case 'methodCall': {
            // Receiver methods that mutate or borrow a local receiver in place must not move it.
            if (expr.receiver.kind === 'varRef' && ['reduce', 'toString', 'store', 'storeArray', 'limit', 'reset', 'append', 'getLimit', 'clear', 'resolve', 'reject', 'future', 'reusableFuture', 'send'].includes(expr.method)) {
                nonMovableNodes.add(expr.receiver);
            }
            // `self.handle_delta(&mut side, ...)` / `handle_book_delta` borrows local mutably in place.
            if (expr.receiver.kind === 'thisRef' && (expr.method === 'handleDelta' || expr.method === 'handleBookDelta') && expr.args[0]?.kind === 'varRef') {
                nonMovableNodes.add(expr.args[0]);
            }
            bindExpr(expr.receiver, scope);
            for (const a of expr.args) bindExpr(a, scope);
            return;
        }
        case 'superCall':
        case 'staticCall':
        case 'funcCall':
        case 'newExpr':
            for (const a of expr.args) bindExpr(a, scope);
            return;
        case 'dynamicCall':
            bindExpr(expr.callee, scope);
            for (const a of expr.args) bindExpr(a, scope);
            return;
        case 'ternary':
            bindExpr(expr.cond, scope);
            bindExpr(expr.thenExpr, scope);
            bindExpr(expr.elseExpr, scope);
            return;
        case 'lambda': {
            const child: Scope = new Map(scope);
            for (const p of expr.params) {
                child.set(p.name, makeSym(p.name, 999, 999, false));
            }
            if (Array.isArray(expr.body)) {
                bindStmts(expr.body, child, new Set(), 999, 999);
            } else {
                bindExpr(expr.body, child);
            }
            return;
        }
        default:
            assertNever(expr, 'liveness.bindExpr');
        }
    };

    const isSafeShapeMethod = (m: string): boolean =>
        m === 'safeDict' || m === 'safeDict2' || m === 'safeDictN'
        || m === 'safeList' || m === 'safeList2' || m === 'safeListN';
    const findBorrowRootRef = (expr: IRExpr | undefined): { ref: IRExpr; bare: boolean } | undefined => {
        let cur = expr;
        let bare = true;
        while (cur) {
            if (cur.kind === 'paren' || cur.kind === 'cast') cur = cur.expr;
            else if (cur.kind === 'dictGet' || cur.kind === 'arrGet' || cur.kind === 'propGet') { cur = cur.target; bare = false; }
            else if (cur.kind === 'methodCall' && cur.receiver.kind === 'thisRef' && isSafeShapeMethod(cur.method) && cur.args[0]) {
                cur = cur.args[0];
                bare = false;
            } else break;
        }
        return cur?.kind === 'varRef' ? { ref: cur, bare } : undefined;
    };
    const borrowAliasCandidates: Array<{ symId: number; rootId: number; bare: boolean }> = [];

    const bindStmt = (
        stmt: IRStmt,
        scope: Scope,
        declaredLocals: Set<string>,
        loopDepth: number,
        tryAsyncDepth: number,
    ): void => {
        switch (stmt.kind) {
        case 'commentStmt':
        case 'breakStmt':
        case 'continueStmt':
            return;
        case 'varDecl': {
            bindExpr(stmt.init, scope);
            // `cacheRows` write-through captures `cache` and `symbol` expressions for later `row[k] = v`.
            if (stmt.isConst && stmt.init?.kind === 'methodCall' && stmt.init.method === 'safeDict') {
                const [source, symbol] = stmt.init.args;
                if (source?.kind === 'propGet' && source.prop === 'hashmap' && symbol?.kind === 'varRef') {
                    const symVar = scope.get(symbol.name);
                    if (symVar) symVar.movable = false;
                    if (source.target.kind === 'varRef') {
                        const cacheVar = scope.get(source.target.name);
                        if (cacheVar) cacheVar.movable = false;
                    }
                }
            }
            const sym = makeSym(stmt.name, loopDepth, tryAsyncDepth, true);
            if (!stmt.isMutated && stmt.init) {
                const br = findBorrowRootRef(stmt.init);
                if (br) {
                    const rootSym = nodeToSym.get(br.ref);
                    if (rootSym && rootSym.id !== sym.id) {
                        borrowAliasCandidates.push({ symId: sym.id, rootId: rootSym.id, bare: br.bare });
                    }
                }
            }
            scope.set(stmt.name, sym);
            declaredLocals.add(stmt.name);
            return;
        }
        case 'arrayDestructure': {
            bindExpr(stmt.init, scope);
            const reassign = !stmt.isConst && stmt.targets.every((t) => !t || declaredLocals.has(t.name));
            if (reassign) {
                const syms: VarSym[] = [];
                for (const t of stmt.targets) {
                    if (!t) continue;
                    const s = scope.get(t.name);
                    if (s) syms.push(s);
                }
                arrayDestrReassignSyms.set(stmt, syms);
            } else {
                for (const t of stmt.targets) {
                    if (!t) continue;
                    const sym = makeSym(t.name, loopDepth, tryAsyncDepth, true);
                    scope.set(t.name, sym);
                    declaredLocals.add(t.name);
                }
            }
            return;
        }
        case 'objectDestructure': {
            bindExpr(stmt.init, scope);
            for (const t of stmt.targets) {
                const sym = makeSym(t.name, loopDepth, tryAsyncDepth, true);
                scope.set(t.name, sym);
                declaredLocals.add(t.name);
            }
            return;
        }
        case 'assign': {
            if (stmt.target.kind === 'varRef') {
                const sym = scope.get(stmt.target.name);
                if (sym) directAssignTargetSym.set(stmt, sym);
            } else {
                const chain = collectRootAndKeys(stmt.target);
                if (chain?.root.kind === 'varRef') nonMovableNodes.add(chain.root);
                bindExpr(stmt.target, scope);
            }
            bindExpr(stmt.value, scope);
            return;
        }
        case 'compoundAssign': {
            const chain = collectRootAndKeys(stmt.target);
            if (chain?.root.kind === 'varRef') nonMovableNodes.add(chain.root);
            if (stmt.target.kind === 'varRef') {
                nonMovableNodes.add(stmt.target);
            } else {
                // Non-varRef compound assignments print `stmt.target` twice (read + write).
                someIRNode(stmt.target, (n) => {
                    if (n.kind === 'varRef') nonMovableNodes.add(n);
                    return false;
                });
            }
            bindExpr(stmt.target, scope);
            bindExpr(stmt.value, scope);
            return;
        }
        case 'exprStmt':
            bindExpr(stmt.expr, scope);
            return;
        case 'returnStmt':
            bindExpr(stmt.value, scope);
            return;
        case 'throwStmt':
            bindExpr(stmt.expr, scope);
            return;
        case 'ifStmt': {
            bindExpr(stmt.cond, scope);
            bindStmts(stmt.thenBody, new Map(scope), new Set(declaredLocals), loopDepth, tryAsyncDepth);
            if (stmt.elseBody && stmt.elseBody.length > 0) {
                bindStmts(stmt.elseBody, new Map(scope), new Set(declaredLocals), loopDepth, tryAsyncDepth);
            }
            return;
        }
        case 'forRange': {
            const loopScope: Scope = new Map(scope);
            const loopLocals = new Set(declaredLocals);
            loopScope.set(stmt.varName, makeSym(stmt.varName, loopDepth, tryAsyncDepth, false));
            loopLocals.add(stmt.varName);
            bindExpr(stmt.start, loopScope);
            bindExpr(stmt.end, loopScope);
            bindExpr(stmt.step, loopScope);
            bindStmts(stmt.body, loopScope, loopLocals, loopDepth + 1, tryAsyncDepth);
            return;
        }
        case 'forLoop': {
            const loopScope: Scope = new Map(scope);
            const loopLocals = new Set(declaredLocals);
            if (stmt.init) {
                bindStmt(stmt.init, loopScope, loopLocals, loopDepth, tryAsyncDepth);
            }
            bindExpr(stmt.cond, loopScope);
            bindExpr(stmt.update, loopScope);
            bindStmts(stmt.body, new Map(loopScope), new Set(loopLocals), loopDepth + 1, tryAsyncDepth);
            return;
        }
        case 'forOf': {
            bindExpr(stmt.iterable, scope);
            const loopScope: Scope = new Map(scope);
            const loopLocals = new Set(declaredLocals);
            loopScope.set(stmt.varName, makeSym(stmt.varName, loopDepth + 1, tryAsyncDepth, true));
            loopLocals.add(stmt.varName);
            bindStmts(stmt.body, loopScope, loopLocals, loopDepth + 1, tryAsyncDepth);
            return;
        }
        case 'forIn': {
            bindExpr(stmt.object, scope);
            const loopScope: Scope = new Map(scope);
            const loopLocals = new Set(declaredLocals);
            loopScope.set(stmt.varName, makeSym(stmt.varName, loopDepth + 1, tryAsyncDepth, true));
            loopLocals.add(stmt.varName);
            bindStmts(stmt.body, loopScope, loopLocals, loopDepth + 1, tryAsyncDepth);
            return;
        }
        case 'whileStmt': {
            bindExpr(stmt.cond, scope);
            bindStmts(stmt.body, new Map(scope), new Set(declaredLocals), loopDepth + 1, tryAsyncDepth);
            return;
        }
        case 'switchStmt': {
            bindExpr(stmt.discr, scope);
            for (const c of stmt.cases) {
                bindExpr(c.test, scope);
                const filtered = c.body.filter((s) => s.kind !== 'breakStmt');
                bindStmts(filtered, new Map(scope), new Set(declaredLocals), loopDepth, tryAsyncDepth);
            }
            return;
        }
        case 'tryStmt': {
            const bodyAsyncDepth = method.isAsync ? tryAsyncDepth + 1 : tryAsyncDepth;
            bindStmts(stmt.tryBody, new Map(scope), new Set(declaredLocals), loopDepth, bodyAsyncDepth);
            if (stmt.catchBody && stmt.catchBody.length > 0) {
                const catchScope: Scope = new Map(scope);
                const catchLocals = new Set(declaredLocals);
                const errName = stmt.catchVar ?? '__err';
                catchScope.set(errName, makeSym(errName, loopDepth, tryAsyncDepth, false));
                catchLocals.add(errName);
                bindStmts(stmt.catchBody, catchScope, catchLocals, loopDepth, tryAsyncDepth);
            }
            if (stmt.finallyBody && stmt.finallyBody.length > 0) {
                bindStmts(stmt.finallyBody, new Map(scope), new Set(declaredLocals), loopDepth, tryAsyncDepth);
            }
            return;
        }
        case 'blockStmt':
            bindStmts(stmt.body, new Map(scope), new Set(declaredLocals), loopDepth, tryAsyncDepth);
            return;
        default:
            assertNever(stmt, 'liveness.bindStmt');
        }
    };

    const bindStmts = (
        stmts: readonly IRStmt[],
        scope: Scope,
        declaredLocals: Set<string>,
        loopDepth: number,
        tryAsyncDepth: number,
    ): void => {
        for (const s of stmts) {
            bindStmt(s, scope, declaredLocals, loopDepth, tryAsyncDepth);
        }
    };

    bindStmts(method.body, rootScope, new Set(), 0, 0);

    // Keep a borrow root live whenever an immutable local alias borrowing from it is read.
    const symRefCount = new Map<number, number>();
    for (const sym of nodeToSym.values()) {
        symRefCount.set(sym.id, (symRefCount.get(sym.id) ?? 0) + 1);
    }
    const borrowRootsBySym = new Map<number, number[]>();
    for (const cand of borrowAliasCandidates) {
        if (cand.bare && (symRefCount.get(cand.rootId) ?? 0) <= 1) continue;
        const roots = [cand.rootId];
        const anc = borrowRootsBySym.get(cand.rootId);
        if (anc) {
            for (const id of anc) {
                if (!roots.includes(id)) roots.push(id);
            }
        }
        borrowRootsBySym.set(cand.symId, roots);
    }

    // -----------------------------------------------------------------------
    // Fast memoized `exprSyms(expr)` helper for symmetric multi-operand safety
    // -----------------------------------------------------------------------
    // Non-optional Rust params compared to null/undefined emit literal `false`/`true` without reading the variable.
    const isDeadNonOptionalNullCompare = (expr: IRExpr): boolean => {
        if (expr.kind !== 'compare' || (expr.op !== 'eq' && expr.op !== 'neq')) return false;
        if (isNullLitExpr(expr.right) && expr.left.kind === 'varRef') {
            return Boolean(nodeToSym.get(expr.left)?.nonOptional);
        }
        if (isNullLitExpr(expr.left) && expr.right.kind === 'varRef') {
            return Boolean(nodeToSym.get(expr.right)?.nonOptional);
        }
        return false;
    };

    const symsCache = new WeakMap<IRExpr, Set<number>>();

    const getExprSyms = (expr: IRExpr | undefined): Set<number> => {
        if (!expr) return new Set();
        const cached = symsCache.get(expr);
        if (cached) return cached;
        const out = new Set<number>();
        const addFrom = (child: IRExpr | undefined): void => {
            if (!child) return;
            for (const id of getExprSyms(child)) out.add(id);
        };
        switch (expr.kind) {
        case 'strLit': case 'intLit': case 'floatLit': case 'boolLit':
        case 'nullLit': case 'thisRef': case 'dateNow':
            break;
        case 'varRef': {
            const sym = nodeToSym.get(expr);
            if (sym) {
                out.add(sym.id);
                const roots = borrowRootsBySym.get(sym.id);
                if (roots) {
                    for (const rootId of roots) out.add(rootId);
                }
            }
            break;
        }
        case 'paren': case 'cast': case 'truthy': case 'awaitExpr':
            addFrom(expr.expr);
            break;
        case 'toString':
            addFrom(expr.target);
            addFrom(expr.radix);
            break;
        case 'propGet':
        case 'arrPop': case 'arrShift': case 'arrReverse':
        case 'strLen': case 'arrLen': case 'dictLen': case 'bytesLen':
        case 'strTrim': case 'strToLower': case 'strToUpper':
        case 'dictKeys': case 'dictValues': case 'typeCheck':
            addFrom(expr.target);
            break;
        case 'propSet':
            addFrom(expr.target);
            addFrom(expr.value);
            break;
        case 'dictGet': case 'dictDelete': case 'dictHasKey':
            addFrom(expr.target);
            addFrom(expr.key);
            break;
        case 'arrGet': case 'strGet':
            addFrom(expr.target);
            addFrom(expr.index);
            break;
        case 'dictSet':
            addFrom(expr.target);
            addFrom(expr.key);
            addFrom(expr.value);
            break;
        case 'arrSet':
            addFrom(expr.target);
            addFrom(expr.index);
            addFrom(expr.value);
            break;
        case 'arrPush': case 'arrIncludes': case 'arrIndexOf':
            addFrom(expr.target);
            addFrom(expr.item);
            break;
        case 'compare':
            if (isDeadNonOptionalNullCompare(expr)) break;
            addFrom(expr.left);
            addFrom(expr.right);
            break;
        case 'strConcat': case 'numAdd': case 'mathBinary':
        case 'nullishCoalesce': case 'arith': case 'logical':
            addFrom(expr.left);
            addFrom(expr.right);
            break;
        case 'update':
            addFrom(expr.operand);
            break;
        case 'strSlice': case 'arrSlice': case 'bytesSlice':
            addFrom(expr.target);
            addFrom(expr.start);
            addFrom(expr.end);
            break;
        case 'strIncludes': case 'strIndexOf':
            addFrom(expr.target);
            addFrom(expr.search);
            break;
        case 'strSplit': case 'arrJoin':
            addFrom(expr.target);
            addFrom(expr.sep);
            break;
        case 'strReplace': case 'strReplaceAll':
            addFrom(expr.target);
            addFrom(expr.search);
            addFrom(expr.replacement);
            break;
        case 'strStartsWith':
            addFrom(expr.target);
            addFrom(expr.prefix);
            break;
        case 'strEndsWith':
            addFrom(expr.target);
            addFrom(expr.suffix);
            break;
        case 'strPadStart': case 'strPadEnd':
            addFrom(expr.target);
            addFrom(expr.length);
            addFrom(expr.padChar);
            break;
        case 'arrConcat':
            addFrom(expr.target);
            addFrom(expr.other);
            break;
        case 'jsonParse': case 'jsonStringify': case 'promiseAll':
        case 'mathUnary': case 'parseFloat': case 'numberIsInteger':
            addFrom(expr.arg);
            break;
        case 'parseInt':
            addFrom(expr.arg);
            addFrom(expr.radix);
            break;
        case 'arrayLit':
            for (const el of expr.elements) addFrom(el.expr);
            break;
        case 'dictLit':
            for (const en of expr.entries) {
                if (!en.spread) addFrom(en.key);
                addFrom(en.value);
            }
            break;
        case 'methodCall':
            addFrom(expr.receiver);
            for (const a of expr.args) addFrom(a);
            break;
        case 'superCall': case 'staticCall': case 'funcCall': case 'newExpr':
            for (const a of expr.args) addFrom(a);
            break;
        case 'dynamicCall':
            addFrom(expr.callee);
            for (const a of expr.args) addFrom(a);
            break;
        case 'ternary':
            addFrom(expr.cond);
            addFrom(expr.thenExpr);
            addFrom(expr.elseExpr);
            break;
        case 'lambda': {
            const collectStmtSyms = (s: IRStmt): void => {
                switch (s.kind) {
                case 'commentStmt': case 'breakStmt': case 'continueStmt': break;
                case 'varDecl': addFrom(s.init); break;
                case 'arrayDestructure': case 'objectDestructure': addFrom(s.init); break;
                case 'assign': case 'compoundAssign': addFrom(s.target); addFrom(s.value); break;
                case 'exprStmt': addFrom(s.expr); break;
                case 'returnStmt': addFrom(s.value); break;
                case 'throwStmt': addFrom(s.expr); break;
                case 'ifStmt':
                    addFrom(s.cond);
                    s.thenBody.forEach(collectStmtSyms);
                    s.elseBody?.forEach(collectStmtSyms);
                    break;
                case 'forRange':
                    addFrom(s.start); addFrom(s.end); addFrom(s.step);
                    s.body.forEach(collectStmtSyms);
                    break;
                case 'forLoop':
                    if (s.init) collectStmtSyms(s.init);
                    addFrom(s.cond); addFrom(s.update);
                    s.body.forEach(collectStmtSyms);
                    break;
                case 'forOf': addFrom(s.iterable); s.body.forEach(collectStmtSyms); break;
                case 'forIn': addFrom(s.object); s.body.forEach(collectStmtSyms); break;
                case 'whileStmt': addFrom(s.cond); s.body.forEach(collectStmtSyms); break;
                case 'switchStmt':
                    addFrom(s.discr);
                    for (const c of s.cases) { addFrom(c.test); c.body.forEach(collectStmtSyms); }
                    break;
                case 'tryStmt':
                    s.tryBody.forEach(collectStmtSyms);
                    s.catchBody?.forEach(collectStmtSyms);
                    s.finallyBody?.forEach(collectStmtSyms);
                    break;
                case 'blockStmt': s.body.forEach(collectStmtSyms); break;
                default: assertNever(s, 'liveness.collectStmtSyms');
                }
            };
            if (Array.isArray(expr.body)) expr.body.forEach(collectStmtSyms);
            else addFrom(expr.body);
            break;
        }
        default:
            assertNever(expr, 'liveness.getExprSyms');
        }
        symsCache.set(expr, out);
        return out;
    };

    // -----------------------------------------------------------------------
    // Pass 2: Backward dataflow liveness & `lastUseNodes` marking
    // -----------------------------------------------------------------------
    const lastUseNodes = new Set<IRExpr>();

    const unionSets = (a: ReadonlySet<number>, b: ReadonlySet<number>): Set<number> => {
        const out = new Set<number>(a);
        for (const x of b) out.add(x);
        return out;
    };

    // Only symbols declared at or outside `outerLoopDepth` carry liveness across loop iterations.
    const filterOuterLoopLive = (syms: ReadonlySet<number>, outerLoopDepth: number): Set<number> => {
        const out = new Set<number>();
        for (const id of syms) {
            const sym = symsById[id];
            if (sym && sym.loopDepth <= outerLoopDepth) out.add(id);
        }
        return out;
    };

    interface FlowEnv {
        readonly loopDepth: number;
        readonly tryAsyncDepth: number;
        readonly pinnedLive: ReadonlySet<number>;
        readonly breakLive: ReadonlySet<number>;
        readonly continueLive: ReadonlySet<number>;
    }

    /**
     * Symmetric multi-operand rule: if a variable `v` appears in 2+ sibling
     * operands of the same call/operator, neither operand moves `v` (prevents
     * both E0505 move-while-borrowed across call arguments and E0382 from
     * helper templates that bind operands in a different order).
     */
    const visitMultiOperands = (
        ops: readonly (IRExpr | undefined)[],
        liveAfter: ReadonlySet<number>,
        env: FlowEnv,
    ): Set<number> => {
        const present: IRExpr[] = [];
        for (const op of ops) {
            if (op) present.push(op);
        }
        if (present.length === 0) return new Set(liveAfter);
        if (present.length === 1) return visitExpr(present[0], new Set(liveAfter), env);

        const perOpSyms = present.map((op) => getExprSyms(op));
        const combined = new Set<number>(liveAfter);
        for (let i = 0; i < present.length; i++) {
            const liveForI = new Set<number>(liveAfter);
            for (let j = 0; j < present.length; j++) {
                if (i === j) continue;
                for (const id of perOpSyms[j]) liveForI.add(id);
            }
            const beforeI = visitExpr(present[i], liveForI, env);
            for (const id of beforeI) combined.add(id);
        }
        return combined;
    };

    const flattenConcatParts = (expr: IRExpr, out: IRExpr[]): void => {
        if (expr.kind === 'strConcat') {
            flattenConcatParts(expr.left, out);
            flattenConcatParts(expr.right, out);
        } else {
            out.push(expr);
        }
    };

    const visitExpr = (expr: IRExpr | undefined, liveAfter: Set<number>, env: FlowEnv): Set<number> => {
        if (!expr) return liveAfter;
        switch (expr.kind) {
        case 'strLit':
        case 'intLit':
        case 'floatLit':
        case 'boolLit':
        case 'nullLit':
        case 'thisRef':
        case 'dateNow':
            return liveAfter;
        case 'varRef': {
            const sym = nodeToSym.get(expr);
            if (!sym) return liveAfter;
            if (
                !liveAfter.has(sym.id)
                && !env.pinnedLive.has(sym.id)
                && sym.movable
                && sym.loopDepth === env.loopDepth
                && sym.tryAsyncDepth === env.tryAsyncDepth
                && !nonMovableNodes.has(expr)
            ) {
                lastUseNodes.add(expr);
            } else {
                lastUseNodes.delete(expr);
            }
            const before = new Set(liveAfter);
            before.add(sym.id);
            const roots = borrowRootsBySym.get(sym.id);
            if (roots) {
                for (const rootId of roots) before.add(rootId);
            }
            return before;
        }
        case 'paren':
        case 'cast':
        case 'truthy':
        case 'awaitExpr':
            return visitExpr(expr.expr, liveAfter, env);
        case 'toString':
            return visitMultiOperands([expr.target, expr.radix], liveAfter, env);
        case 'propGet':
        case 'arrPop':
        case 'arrShift':
        case 'arrReverse':
        case 'strLen':
        case 'arrLen':
        case 'dictLen':
        case 'bytesLen':
        case 'strTrim':
        case 'strToLower':
        case 'strToUpper':
        case 'dictKeys':
        case 'dictValues':
        case 'typeCheck':
            return visitExpr(expr.target, liveAfter, env);
        case 'propSet':
            return visitMultiOperands([expr.target, expr.value], liveAfter, env);
        case 'dictGet':
        case 'dictDelete':
        case 'dictHasKey':
            return visitMultiOperands([expr.target, expr.key], liveAfter, env);
        case 'arrGet':
        case 'strGet':
            return visitMultiOperands([expr.target, expr.index], liveAfter, env);
        case 'dictSet':
            return visitMultiOperands([expr.target, expr.key, expr.value], liveAfter, env);
        case 'arrSet':
            return visitMultiOperands([expr.target, expr.index, expr.value], liveAfter, env);
        case 'arrPush':
        case 'arrIncludes':
        case 'arrIndexOf':
            return visitMultiOperands([expr.target, expr.item], liveAfter, env);
        case 'strConcat': {
            const parts: IRExpr[] = [];
            flattenConcatParts(expr, parts);
            return visitMultiOperands(parts, liveAfter, env);
        }
        case 'compare':
            if (isDeadNonOptionalNullCompare(expr)) return liveAfter;
            return visitMultiOperands([expr.left, expr.right], liveAfter, env);
        case 'numAdd':
        case 'mathBinary':
        case 'arith':
            return visitMultiOperands([expr.left, expr.right], liveAfter, env);
        case 'logical': {
            if (expr.op === 'not') {
                return visitExpr(expr.left, liveAfter, env);
            }
            // Short-circuit: `left` runs first and materializes an owned local/bool;
            // `right` runs conditionally afterwards (if skipped, `liveAfter` still applies).
            const beforeRight = visitExpr(expr.right, new Set(liveAfter), env);
            const afterLeft = unionSets(liveAfter, beforeRight);
            return visitExpr(expr.left, afterLeft, env);
        }
        case 'nullishCoalesce': {
            const beforeRight = visitExpr(expr.right, new Set(liveAfter), env);
            const afterLeft = unionSets(liveAfter, beforeRight);
            return visitExpr(expr.left, afterLeft, env);
        }
        case 'update':
            return visitExpr(expr.operand, liveAfter, env);
        case 'strSlice':
        case 'arrSlice':
        case 'bytesSlice':
            return visitMultiOperands([expr.target, expr.start, expr.end], liveAfter, env);
        case 'strIncludes':
        case 'strIndexOf':
            return visitMultiOperands([expr.target, expr.search], liveAfter, env);
        case 'strSplit':
        case 'arrJoin':
            return visitMultiOperands([expr.target, expr.sep], liveAfter, env);
        case 'strReplace':
        case 'strReplaceAll':
            return visitMultiOperands([expr.target, expr.search, expr.replacement], liveAfter, env);
        case 'strStartsWith':
            return visitMultiOperands([expr.target, expr.prefix], liveAfter, env);
        case 'strEndsWith':
            return visitMultiOperands([expr.target, expr.suffix], liveAfter, env);
        case 'strPadStart':
        case 'strPadEnd':
            return visitMultiOperands([expr.target, expr.length, expr.padChar], liveAfter, env);
        case 'arrConcat':
            return visitMultiOperands([expr.target, expr.other], liveAfter, env);
        case 'jsonParse':
        case 'jsonStringify':
        case 'promiseAll':
        case 'mathUnary':
        case 'parseFloat':
        case 'numberIsInteger':
            return visitExpr(expr.arg, liveAfter, env);
        case 'parseInt':
            return visitMultiOperands([expr.arg, expr.radix], liveAfter, env);
        case 'arrayLit': {
            const hasSpread = expr.elements.some((el) => el.spread);
            if (!hasSpread) {
                return visitMultiOperands(expr.elements.map((el) => el.expr), liveAfter, env);
            }
            // Spread array emits sequential `__arr.push(...)` / `__arr.extend(...)` statements.
            let cur = new Set(liveAfter);
            for (let i = expr.elements.length - 1; i >= 0; i--) {
                cur = visitExpr(expr.elements[i].expr, cur, env);
            }
            return cur;
        }
        case 'dictLit': {
            // `printDictLit` emits sequential `__m.insert(k, v);` statements,
            // so earlier entries drop temporary borrows before later entries run.
            let cur = new Set(liveAfter);
            for (let i = expr.entries.length - 1; i >= 0; i--) {
                const entry = expr.entries[i];
                if (entry.spread || entry.key.kind === 'strLit') {
                    cur = visitExpr(entry.value, cur, env);
                } else {
                    cur = visitMultiOperands([entry.key, entry.value], cur, env);
                }
            }
            return cur;
        }
        case 'methodCall': {
            if (expr.receiver.kind === 'thisRef') {
                return visitMultiOperands(expr.args, liveAfter, env);
            }
            return visitMultiOperands([expr.receiver, ...expr.args], liveAfter, env);
        }
        case 'superCall':
        case 'staticCall':
        case 'funcCall':
        case 'newExpr':
            return visitMultiOperands(expr.args, liveAfter, env);
        case 'dynamicCall':
            return visitMultiOperands([expr.callee, ...expr.args], liveAfter, env);
        case 'ternary': {
            const beforeThen = isNullLitExpr(expr.thenExpr)
                ? new Set(liveAfter)
                : visitExpr(expr.thenExpr, new Set(liveAfter), env);
            const beforeElse = isNullLitExpr(expr.elseExpr)
                ? new Set(liveAfter)
                : visitExpr(expr.elseExpr, new Set(liveAfter), env);
            const afterCond = unionSets(beforeThen, beforeElse);
            return visitExpr(expr.cond, afterCond, env);
        }
        case 'lambda': {
            const before = new Set(liveAfter);
            for (const id of getExprSyms(expr)) before.add(id);
            return before;
        }
        default:
            return assertNever(expr, 'liveness.visitExpr');
        }
    };

    const visitStmt = (stmt: IRStmt, liveAfter: Set<number>, env: FlowEnv): Set<number> => {
        switch (stmt.kind) {
        case 'commentStmt':
            return liveAfter;
        case 'breakStmt':
            return unionSets(env.breakLive, env.pinnedLive);
        case 'continueStmt':
            return unionSets(env.continueLive, env.pinnedLive);
        case 'returnStmt': {
            const exitLive = new Set(env.pinnedLive);
            const call = stmt.value;
            if (
                (method.name === 'safeOrder' || method.name === 'safeTicker')
                && call?.kind === 'methodCall' && call.receiver.kind === 'thisRef'
                && call.method === 'extend' && call.args.length === 2
                && call.args[0].kind === 'varRef' && call.args[1].kind === 'dictLit'
            ) {
                // `stmt.ts` lowers `return this.extend(head, { ... })` to `with_fields([...], head)`,
                // evaluating the field entries BEFORE moving `head`.
                const afterHead = visitExpr(call.args[0], exitLive, env);
                return visitExpr(call.args[1], afterHead, env);
            }
            return stmt.value ? visitExpr(stmt.value, exitLive, env) : exitLive;
        }
        case 'throwStmt': {
            const exitLive = new Set(env.pinnedLive);
            return visitExpr(stmt.expr, exitLive, env);
        }
        case 'varDecl': {
            if (!stmt.init || isNullLitExpr(stmt.init)) {
                return liveAfter;
            }
            return visitExpr(stmt.init, liveAfter, env);
        }
        case 'arrayDestructure': {
            const reassigned = arrayDestrReassignSyms.get(stmt);
            const afterInit = new Set(liveAfter);
            if (reassigned) {
                for (const s of reassigned) {
                    if (!env.pinnedLive.has(s.id)) afterInit.delete(s.id);
                }
            }
            return visitExpr(stmt.init, afterInit, env);
        }
        case 'objectDestructure':
            return visitExpr(stmt.init, liveAfter, env);
        case 'assign': {
            const directSym = directAssignTargetSym.get(stmt);
            if (directSym) {
                const afterRhs = new Set(liveAfter);
                if (!env.pinnedLive.has(directSym.id)) {
                    afterRhs.delete(directSym.id);
                }
                return isNullLitExpr(stmt.value) ? afterRhs : visitExpr(stmt.value, afterRhs, env);
            }
            const chain = collectRootAndKeys(stmt.target);
            const afterOps = new Set(liveAfter);
            if (chain?.root.kind === 'varRef') {
                const rootSym = nodeToSym.get(chain.root);
                if (rootSym) afterOps.add(rootSym.id);
            }
            return visitMultiOperands([stmt.target, stmt.value], afterOps, env);
        }
        case 'compoundAssign': {
            const chain = collectRootAndKeys(stmt.target);
            const afterOps = new Set(liveAfter);
            if (chain?.root.kind === 'varRef') {
                const rootSym = nodeToSym.get(chain.root);
                if (rootSym) afterOps.add(rootSym.id);
            }
            if (stmt.target.kind === 'varRef') {
                const tSym = nodeToSym.get(stmt.target);
                if (tSym) afterOps.add(tSym.id);
            }
            return visitMultiOperands([stmt.target, stmt.value], afterOps, env);
        }
        case 'exprStmt': {
            const e = stmt.expr;
            if (e.kind === 'arrPush' || e.kind === 'dictDelete' || e.kind === 'dictSet' || e.kind === 'arrSet' || e.kind === 'propSet' || e.kind === 'arrReverse') {
                const chain = collectRootAndKeys(e.target);
                const afterOps = new Set(liveAfter);
                if (chain?.root.kind === 'varRef') {
                    const rootSym = nodeToSym.get(chain.root);
                    if (rootSym) afterOps.add(rootSym.id);
                }
                return visitExpr(e, afterOps, env);
            }
            return visitExpr(e, liveAfter, env);
        }
        case 'ifStmt': {
            const beforeThen = visitStmts(stmt.thenBody, new Set(liveAfter), env);
            const beforeElse = stmt.elseBody && stmt.elseBody.length > 0
                ? visitStmts(stmt.elseBody, new Set(liveAfter), env)
                : new Set(liveAfter);
            const afterCond = unionSets(beforeThen, beforeElse);
            return visitExpr(stmt.cond, afterCond, env);
        }
        case 'forRange': {
            const headerSyms = unionSets(
                unionSets(getExprSyms(stmt.start), getExprSyms(stmt.end)),
                getExprSyms(stmt.step),
            );
            const baseLoopLive = unionSets(liveAfter, headerSyms);
            const bodySyms = filterOuterLoopLive(collectStmtsSyms(stmt.body), env.loopDepth);
            const fullLoopLive = unionSets(baseLoopLive, bodySyms);
            const loopEnv: FlowEnv = {
                ...env,
                loopDepth: env.loopDepth + 1,
                breakLive: liveAfter,
                continueLive: fullLoopLive,
            };
            const beforeBody = visitStmts(stmt.body, new Set(fullLoopLive), loopEnv);
            const afterHeader = unionSets(liveAfter, filterOuterLoopLive(beforeBody, env.loopDepth));
            return visitMultiOperands([stmt.start, stmt.end, stmt.step], afterHeader, env);
        }
        case 'forLoop': {
            const condUpdSyms = unionSets(getExprSyms(stmt.cond), getExprSyms(stmt.update));
            const bodySyms = filterOuterLoopLive(collectStmtsSyms(stmt.body), env.loopDepth);
            const fullLoopLive = unionSets(unionSets(liveAfter, condUpdSyms), bodySyms);
            const loopEnv: FlowEnv = {
                ...env,
                loopDepth: env.loopDepth + 1,
                breakLive: liveAfter,
                continueLive: fullLoopLive,
            };
            visitStmts(stmt.body, new Set(fullLoopLive), loopEnv);
            visitExpr(stmt.update, new Set(fullLoopLive), loopEnv);
            visitExpr(stmt.cond, new Set(fullLoopLive), loopEnv);
            if (stmt.init) {
                return visitStmt(stmt.init, new Set(fullLoopLive), env);
            }
            return fullLoopLive;
        }
        case 'forOf': {
            const bodySyms = filterOuterLoopLive(collectStmtsSyms(stmt.body), env.loopDepth);
            const fullLoopLive = unionSets(liveAfter, bodySyms);
            const loopEnv: FlowEnv = {
                ...env,
                loopDepth: env.loopDepth + 1,
                breakLive: liveAfter,
                continueLive: fullLoopLive,
            };
            const beforeBody = visitStmts(stmt.body, new Set(fullLoopLive), loopEnv);
            const afterIter = unionSets(liveAfter, filterOuterLoopLive(beforeBody, env.loopDepth));
            return visitExpr(stmt.iterable, afterIter, env);
        }
        case 'forIn': {
            const bodySyms = filterOuterLoopLive(collectStmtsSyms(stmt.body), env.loopDepth);
            const fullLoopLive = unionSets(liveAfter, bodySyms);
            const loopEnv: FlowEnv = {
                ...env,
                loopDepth: env.loopDepth + 1,
                breakLive: liveAfter,
                continueLive: fullLoopLive,
            };
            const beforeBody = visitStmts(stmt.body, new Set(fullLoopLive), loopEnv);
            const afterObj = unionSets(liveAfter, filterOuterLoopLive(beforeBody, env.loopDepth));
            return visitExpr(stmt.object, afterObj, env);
        }
        case 'whileStmt': {
            const condSyms = getExprSyms(stmt.cond);
            const bodySyms = filterOuterLoopLive(collectStmtsSyms(stmt.body), env.loopDepth);
            const fullLoopLive = unionSets(unionSets(liveAfter, condSyms), bodySyms);
            const loopEnv: FlowEnv = {
                ...env,
                loopDepth: env.loopDepth + 1,
                breakLive: liveAfter,
                continueLive: fullLoopLive,
            };
            visitStmts(stmt.body, new Set(fullLoopLive), loopEnv);
            visitExpr(stmt.cond, new Set(fullLoopLive), loopEnv);
            return fullLoopLive;
        }
        case 'switchStmt': {
            let fallthrough = new Set(liveAfter);
            for (let k = stmt.cases.length - 1; k >= 0; k--) {
                const c = stmt.cases[k];
                const filtered = c.body.filter((s) => s.kind !== 'breakStmt');
                const beforeBody = visitStmts(filtered, new Set(liveAfter), env);
                if (c.test) {
                    const afterTest = unionSets(beforeBody, fallthrough);
                    fallthrough = visitExpr(c.test, afterTest, env);
                } else {
                    fallthrough = beforeBody;
                }
            }
            return visitExpr(stmt.discr, fallthrough, env);
        }
        case 'tryStmt': {
            const afterFinally = stmt.finallyBody && stmt.finallyBody.length > 0
                ? visitStmts(stmt.finallyBody, new Set(liveAfter), env)
                : new Set(liveAfter);
            const beforeCatch = stmt.catchBody && stmt.catchBody.length > 0
                ? visitStmts(stmt.catchBody, new Set(afterFinally), env)
                : new Set(afterFinally);
            const escapeLive = unionSets( unionSets(env.pinnedLive, afterFinally), beforeCatch );
            const tryEnv: FlowEnv = {
                ...env,
                tryAsyncDepth: method.isAsync ? env.tryAsyncDepth + 1 : env.tryAsyncDepth,
                pinnedLive: escapeLive,
            };
            return visitStmts(stmt.tryBody, new Set(escapeLive), tryEnv);
        }
        case 'blockStmt':
            return visitStmts(stmt.body, liveAfter, env);
        default:
            return assertNever(stmt, 'liveness.visitStmt');
        }
    };

    const collectStmtsSyms = (stmts: readonly IRStmt[]): Set<number> => {
        const out = new Set<number>();
        const addExpr = (e: IRExpr | undefined): void => {
            if (!e) return;
            for (const id of getExprSyms(e)) out.add(id);
        };
        const walk = (s: IRStmt): void => {
            switch (s.kind) {
            case 'commentStmt': case 'breakStmt': case 'continueStmt': return;
            case 'varDecl': addExpr(s.init); return;
            case 'arrayDestructure': case 'objectDestructure': addExpr(s.init); return;
            case 'assign': case 'compoundAssign': addExpr(s.target); addExpr(s.value); return;
            case 'exprStmt': addExpr(s.expr); return;
            case 'returnStmt': addExpr(s.value); return;
            case 'throwStmt': addExpr(s.expr); return;
            case 'ifStmt':
                addExpr(s.cond);
                s.thenBody.forEach(walk);
                s.elseBody?.forEach(walk);
                return;
            case 'forRange':
                addExpr(s.start); addExpr(s.end); addExpr(s.step);
                s.body.forEach(walk);
                return;
            case 'forLoop':
                if (s.init) walk(s.init);
                addExpr(s.cond); addExpr(s.update);
                s.body.forEach(walk);
                return;
            case 'forOf': addExpr(s.iterable); s.body.forEach(walk); return;
            case 'forIn': addExpr(s.object); s.body.forEach(walk); return;
            case 'whileStmt': addExpr(s.cond); s.body.forEach(walk); return;
            case 'switchStmt':
                addExpr(s.discr);
                for (const c of s.cases) { addExpr(c.test); c.body.forEach(walk); }
                return;
            case 'tryStmt':
                s.tryBody.forEach(walk);
                s.catchBody?.forEach(walk);
                s.finallyBody?.forEach(walk);
                return;
            case 'blockStmt': s.body.forEach(walk); return;
            default: assertNever(s, 'liveness.collectStmtsSyms');
            }
        };
        for (const s of stmts) walk(s);
        return out;
    };

    const visitStmts = (stmts: readonly IRStmt[], liveAfter: Set<number>, env: FlowEnv): Set<number> => {
        let cur = new Set(liveAfter);
        for (let i = stmts.length - 1; i >= 0; i--) {
            // Account for `stmt.ts` single-use alias fold:
            // `const col = result[key]; col.push(item);` -> `emitArrPush(result[key], item)`.
            if (i > 0) {
                const prev = stmts[i - 1];
                const curr = stmts[i];
                if (
                    prev.kind === 'varDecl' && prev.isConst && prev.init?.kind === 'dictGet'
                    && prev.init.target.kind === 'varRef'
                    && (prev.init.key.kind === 'varRef' || prev.init.key.kind === 'strLit')
                    && curr.kind === 'exprStmt' && curr.expr.kind === 'arrPush'
                    && curr.expr.target.kind === 'varRef' && curr.expr.target.name === prev.name
                ) {
                    const aliasSym = nodeToSym.get(curr.expr.target);
                    if (aliasSym && !cur.has(aliasSym.id) && !getExprSyms(curr.expr.item).has(aliasSym.id)) {
                        const targetSym = nodeToSym.get(prev.init.target);
                        const afterFold = new Set(cur);
                        if (targetSym) afterFold.add(targetSym.id);
                        cur = visitMultiOperands([prev.init.key, curr.expr.item], afterFold, env);
                        if (targetSym) cur.add(targetSym.id);
                        i--;
                        continue;
                    }
                }
            }
            cur = visitStmt(stmts[i], cur, env);
        }
        return cur;
    };

    const rootEnv: FlowEnv = {
        loopDepth: 0,
        tryAsyncDepth: 0,
        pinnedLive: new Set(),
        breakLive: new Set(),
        continueLive: new Set(),
    };
    visitStmts(method.body, new Set(), rootEnv);

    return lastUseNodes;
}
