// Zero-allocation exhaustive typed IR AST walkers.
// Replaces generic Object.entries/Object.values reflection loops across printers.

import { assertNever, type IRExpr, type IRStmt } from './types.js';

export type IRNode = IRStmt | IRExpr;

function visitStmtList(stmts: readonly IRStmt[], fn: (child: IRNode) => void): void {
    for (let i = 0; i < stmts.length; i++) fn(stmts[i]);
}

function visitExprList(exprs: readonly IRExpr[], fn: (child: IRNode) => void): void {
    for (let i = 0; i < exprs.length; i++) fn(exprs[i]);
}

function everyStmtList(stmts: readonly IRStmt[], pred: (child: IRNode) => boolean): boolean {
    for (let i = 0; i < stmts.length; i++) {
        if (!pred(stmts[i])) return false;
    }
    return true;
}

function everyExprList(exprs: readonly IRExpr[], pred: (child: IRNode) => boolean): boolean {
    for (let i = 0; i < exprs.length; i++) {
        if (!pred(exprs[i])) return false;
    }
    return true;
}

/** Visit every direct IRStmt/IRExpr child of an IR statement or expression without allocating. */
export function forEachIRChild(node: IRNode, fn: (child: IRNode) => void): void {
    switch (node.kind) {
    // Statements
    case 'varDecl':
        if (node.init) fn(node.init);
        return;
    case 'arrayDestructure':
    case 'objectDestructure':
        fn(node.init);
        return;
    case 'assign':
    case 'compoundAssign':
        fn(node.target);
        fn(node.value);
        return;
    case 'exprStmt':
    case 'throwStmt':
        fn(node.expr);
        return;
    case 'returnStmt':
        if (node.value) fn(node.value);
        return;
    case 'ifStmt':
        fn(node.cond);
        visitStmtList(node.thenBody, fn);
        if (node.elseBody) visitStmtList(node.elseBody, fn);
        return;
    case 'forRange':
        fn(node.start);
        fn(node.end);
        fn(node.step);
        visitStmtList(node.body, fn);
        return;
    case 'forLoop':
        if (node.init) fn(node.init);
        if (node.cond) fn(node.cond);
        if (node.update) fn(node.update);
        visitStmtList(node.body, fn);
        return;
    case 'forOf':
        fn(node.iterable);
        visitStmtList(node.body, fn);
        return;
    case 'forIn':
        fn(node.object);
        visitStmtList(node.body, fn);
        return;
    case 'whileStmt':
        fn(node.cond);
        visitStmtList(node.body, fn);
        return;
    case 'switchStmt':
        fn(node.discr);
        for (let i = 0; i < node.cases.length; i++) {
            const c = node.cases[i];
            if (c.test) fn(c.test);
            visitStmtList(c.body, fn);
        }
        return;
    case 'tryStmt':
        visitStmtList(node.tryBody, fn);
        if (node.catchBody) visitStmtList(node.catchBody, fn);
        if (node.finallyBody) visitStmtList(node.finallyBody, fn);
        return;
    case 'blockStmt':
        visitStmtList(node.body, fn);
        return;
    case 'breakStmt':
    case 'continueStmt':
    case 'commentStmt':
        return;

    // Leaf expressions
    case 'strLit':
    case 'intLit':
    case 'floatLit':
    case 'boolLit':
    case 'nullLit':
    case 'varRef':
    case 'thisRef':
    case 'dateNow':
        return;

    // Container literals
    case 'arrayLit':
        for (let i = 0; i < node.elements.length; i++) fn(node.elements[i].expr);
        return;
    case 'dictLit':
        for (let i = 0; i < node.entries.length; i++) {
            const e = node.entries[i];
            fn(e.key);
            fn(e.value);
        }
        return;

    // Single-child target/expr/arg expressions
    case 'propGet':
    case 'strLen':
    case 'arrLen':
    case 'dictLen':
    case 'bytesLen':
    case 'strTrim':
    case 'strToLower':
    case 'strToUpper':
    case 'arrPop':
    case 'arrShift':
    case 'arrReverse':
    case 'dictKeys':
    case 'dictValues':
    case 'typeCheck':
        fn(node.target);
        return;
    case 'toString':
        fn(node.target);
        if (node.radix) fn(node.radix);
        return;
    case 'propSet':
        fn(node.target);
        fn(node.value);
        return;
    case 'jsonParse':
    case 'jsonStringify':
    case 'promiseAll':
    case 'mathUnary':
    case 'parseFloat':
    case 'numberIsInteger':
        fn(node.arg);
        return;
    case 'parseInt':
        fn(node.arg);
        if (node.radix) fn(node.radix);
        return;
    case 'truthy':
    case 'awaitExpr':
    case 'cast':
    case 'paren':
        fn(node.expr);
        return;
    case 'update':
        fn(node.operand);
        return;

    // Binary / slice / indexed / string-op expressions
    case 'strConcat':
    case 'numAdd':
    case 'mathBinary':
    case 'compare':
    case 'nullishCoalesce':
        fn(node.left);
        fn(node.right);
        return;
    case 'arith':
    case 'logical':
        fn(node.left);
        if (node.right) fn(node.right);
        return;
    case 'strSlice':
    case 'arrSlice':
    case 'bytesSlice':
        fn(node.target);
        fn(node.start);
        if (node.end) fn(node.end);
        return;
    case 'dictGet':
    case 'dictHasKey':
    case 'dictDelete':
        fn(node.target);
        fn(node.key);
        return;
    case 'dictSet':
        fn(node.target);
        fn(node.key);
        fn(node.value);
        return;
    case 'arrGet':
    case 'strGet':
        fn(node.target);
        fn(node.index);
        return;
    case 'arrSet':
        fn(node.target);
        fn(node.index);
        fn(node.value);
        return;
    case 'strIncludes':
    case 'strIndexOf':
        fn(node.target);
        fn(node.search);
        return;
    case 'arrIncludes':
    case 'arrIndexOf':
    case 'arrPush':
        fn(node.target);
        fn(node.item);
        return;
    case 'strSplit':
    case 'arrJoin':
        fn(node.target);
        fn(node.sep);
        return;
    case 'strReplace':
    case 'strReplaceAll':
        fn(node.target);
        fn(node.search);
        fn(node.replacement);
        return;
    case 'strStartsWith':
        fn(node.target);
        fn(node.prefix);
        return;
    case 'strEndsWith':
        fn(node.target);
        fn(node.suffix);
        return;
    case 'strPadStart':
    case 'strPadEnd':
        fn(node.target);
        fn(node.length);
        fn(node.padChar);
        return;
    case 'arrConcat':
        fn(node.target);
        fn(node.other);
        return;

    // Calls & control expressions
    case 'methodCall':
        fn(node.receiver);
        visitExprList(node.args, fn);
        return;
    case 'superCall':
    case 'staticCall':
    case 'funcCall':
        visitExprList(node.args, fn);
        return;
    case 'dynamicCall':
        fn(node.callee);
        visitExprList(node.args, fn);
        return;
    case 'newExpr':
        if (node.targetExpr) fn(node.targetExpr);
        visitExprList(node.args, fn);
        return;
    case 'ternary':
        fn(node.cond);
        fn(node.thenExpr);
        fn(node.elseExpr);
        return;
    case 'lambda':
        for (let i = 0; i < node.params.length; i++) {
            const def = node.params[i].defaultValue;
            if (def) fn(def);
        }
        if (Array.isArray(node.body)) visitStmtList(node.body, fn);
        else fn(node.body);
        return;
    default:
        assertNever(node, 'forEachIRChild');
    }
}

/** Short-circuiting universal predicate over direct IRStmt/IRExpr children. */
export function everyIRChild(node: IRNode, pred: (child: IRNode) => boolean): boolean {
    switch (node.kind) {
    case 'varDecl':
        return !node.init || pred(node.init);
    case 'arrayDestructure':
    case 'objectDestructure':
        return pred(node.init);
    case 'assign':
    case 'compoundAssign':
        return pred(node.target) && pred(node.value);
    case 'exprStmt':
    case 'throwStmt':
        return pred(node.expr);
    case 'returnStmt':
        return !node.value || pred(node.value);
    case 'ifStmt':
        return pred(node.cond) && everyStmtList(node.thenBody, pred)
            && (!node.elseBody || everyStmtList(node.elseBody, pred));
    case 'forRange':
        return pred(node.start) && pred(node.end) && pred(node.step) && everyStmtList(node.body, pred);
    case 'forLoop':
        return (!node.init || pred(node.init)) && (!node.cond || pred(node.cond))
            && (!node.update || pred(node.update)) && everyStmtList(node.body, pred);
    case 'forOf':
        return pred(node.iterable) && everyStmtList(node.body, pred);
    case 'forIn':
        return pred(node.object) && everyStmtList(node.body, pred);
    case 'whileStmt':
        return pred(node.cond) && everyStmtList(node.body, pred);
    case 'switchStmt':
        if (!pred(node.discr)) return false;
        for (let i = 0; i < node.cases.length; i++) {
            const c = node.cases[i];
            if (c.test && !pred(c.test)) return false;
            if (!everyStmtList(c.body, pred)) return false;
        }
        return true;
    case 'tryStmt':
        return everyStmtList(node.tryBody, pred)
            && (!node.catchBody || everyStmtList(node.catchBody, pred))
            && (!node.finallyBody || everyStmtList(node.finallyBody, pred));
    case 'blockStmt':
        return everyStmtList(node.body, pred);
    case 'breakStmt':
    case 'continueStmt':
    case 'commentStmt':
    case 'strLit':
    case 'intLit':
    case 'floatLit':
    case 'boolLit':
    case 'nullLit':
    case 'varRef':
    case 'thisRef':
    case 'dateNow':
        return true;
    case 'arrayLit':
        for (let i = 0; i < node.elements.length; i++) {
            if (!pred(node.elements[i].expr)) return false;
        }
        return true;
    case 'dictLit':
        for (let i = 0; i < node.entries.length; i++) {
            const e = node.entries[i];
            if (!pred(e.key) || !pred(e.value)) return false;
        }
        return true;
    case 'propGet':
    case 'strLen':
    case 'arrLen':
    case 'dictLen':
    case 'bytesLen':
    case 'strTrim':
    case 'strToLower':
    case 'strToUpper':
    case 'arrPop':
    case 'arrShift':
    case 'arrReverse':
    case 'dictKeys':
    case 'dictValues':
    case 'typeCheck':
        return pred(node.target);
    case 'toString':
        return pred(node.target) && (!node.radix || pred(node.radix));
    case 'propSet':
        return pred(node.target) && pred(node.value);
    case 'jsonParse':
    case 'jsonStringify':
    case 'promiseAll':
    case 'mathUnary':
    case 'parseFloat':
    case 'numberIsInteger':
        return pred(node.arg);
    case 'parseInt':
        return pred(node.arg) && (!node.radix || pred(node.radix));
    case 'truthy':
    case 'awaitExpr':
    case 'cast':
    case 'paren':
        return pred(node.expr);
    case 'update':
        return pred(node.operand);
    case 'strConcat':
    case 'numAdd':
    case 'mathBinary':
    case 'compare':
    case 'nullishCoalesce':
        return pred(node.left) && pred(node.right);
    case 'arith':
    case 'logical':
        return pred(node.left) && (!node.right || pred(node.right));
    case 'strSlice':
    case 'arrSlice':
    case 'bytesSlice':
        return pred(node.target) && pred(node.start) && (!node.end || pred(node.end));
    case 'dictGet':
    case 'dictHasKey':
    case 'dictDelete':
        return pred(node.target) && pred(node.key);
    case 'dictSet':
        return pred(node.target) && pred(node.key) && pred(node.value);
    case 'arrGet':
    case 'strGet':
        return pred(node.target) && pred(node.index);
    case 'arrSet':
        return pred(node.target) && pred(node.index) && pred(node.value);
    case 'strIncludes':
    case 'strIndexOf':
        return pred(node.target) && pred(node.search);
    case 'arrIncludes':
    case 'arrIndexOf':
    case 'arrPush':
        return pred(node.target) && pred(node.item);
    case 'strSplit':
    case 'arrJoin':
        return pred(node.target) && pred(node.sep);
    case 'strReplace':
    case 'strReplaceAll':
        return pred(node.target) && pred(node.search) && pred(node.replacement);
    case 'strStartsWith':
        return pred(node.target) && pred(node.prefix);
    case 'strEndsWith':
        return pred(node.target) && pred(node.suffix);
    case 'strPadStart':
    case 'strPadEnd':
        return pred(node.target) && pred(node.length) && pred(node.padChar);
    case 'arrConcat':
        return pred(node.target) && pred(node.other);
    case 'methodCall':
        return pred(node.receiver) && everyExprList(node.args, pred);
    case 'superCall':
    case 'staticCall':
    case 'funcCall':
        return everyExprList(node.args, pred);
    case 'dynamicCall':
        return pred(node.callee) && everyExprList(node.args, pred);
    case 'newExpr':
        return (!node.targetExpr || pred(node.targetExpr)) && everyExprList(node.args, pred);
    case 'ternary':
        return pred(node.cond) && pred(node.thenExpr) && pred(node.elseExpr);
    case 'lambda':
        for (let i = 0; i < node.params.length; i++) {
            const def = node.params[i].defaultValue;
            if (def && !pred(def)) return false;
        }
        return Array.isArray(node.body) ? everyStmtList(node.body, pred) : pred(node.body);
    default:
        return assertNever(node, 'everyIRChild');
    }
}

/** Pre-order traversal over a statement list or single IR node. Return false from onNode to skip children. */
export function walkIR(root: IRNode | readonly IRStmt[], onNode: (node: IRNode, parent?: IRNode) => boolean | void): void {
    let currentParent: IRNode | undefined;
    const visit = (n: IRNode): void => {
        if (onNode(n, currentParent) === false) return;
        const prev = currentParent;
        currentParent = n;
        forEachIRChild(n, visit);
        currentParent = prev;
    };
    if (Array.isArray(root)) {
        for (let i = 0; i < root.length; i++) visit(root[i]);
    } else {
        visit(root as IRNode);
    }
}

/** Short-circuiting universal predicate over all IR nodes in a subtree or statement list. */
export function everyIRNode(root: IRNode | readonly IRStmt[], pred: (node: IRNode) => boolean): boolean {
    const check = (n: IRNode): boolean => pred(n) && everyIRChild(n, check);
    if (Array.isArray(root)) {
        for (let i = 0; i < root.length; i++) {
            if (!check(root[i])) return false;
        }
        return true;
    }
    return check(root as IRNode);
}

/** Short-circuiting existential predicate over all IR nodes in a subtree or statement list. */
export function someIRNode(root: IRNode | readonly IRStmt[], pred: (node: IRNode) => boolean): boolean {
    return !everyIRNode(root, (n) => !pred(n));
}
