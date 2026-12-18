// Dynamic members of the base runtime are not ordinary Go selectors. Keep
// their actual ABI here so the shared await emitter still owns Err / Value.
import type { IRExpr, IRStmt } from '../../types.js';
import { capitalize, emitExpr, safeGoName, type GoEmitCtx, type GoExprResult } from '../go.js';

const proxyCallbacks = new Set([
    'proxy', 'proxyUrlCallback', 'proxy_url_callback', 'httpProxyCallback', 'http_proxy_callback',
    'httpsProxyCallback', 'https_proxy_callback', 'socksProxyCallback', 'socks_proxy_callback',
]);
const proxyFields = new Set([
    ...proxyCallbacks, 'proxyUrl', 'proxy_url', 'httpProxy', 'http_proxy', 'httpsProxy', 'https_proxy', 'socksProxy', 'socks_proxy',
    'wsProxy', 'ws_proxy', 'wssProxy', 'wss_proxy', 'wsSocksProxy', 'ws_socks_proxy',
]);
const proxyChecks = ['checkProxyUrlSettings', 'checkProxySettings', 'checkWsProxySettings'];

function callArgs(ctx: GoEmitCtx, args: IRExpr[]): string {
    const depth = args.length > 1 ? ctx.exprDepth + 1 : ctx.exprDepth;
    return ctx.withExprDepth(depth, () => args.map(arg => emitExpr(ctx, arg).code).join(', '));
}

function methodKey(value: string): IRExpr {
    return { kind: 'strLit', type: { kind: 'string' }, value };
}

function isIndexedCall(expr: IRExpr): expr is Extract<IRExpr, { kind: 'dynamicCall' }> & { callee: Extract<IRExpr, { kind: 'dictGet' }> } {
    return expr.kind === 'dynamicCall' && expr.callee.kind === 'dictGet' && expr.callee.target.kind === 'thisRef';
}

function dispatch(ctx: GoEmitCtx, method: 'CallDynamically' | 'callInternal', args: IRExpr[]): GoExprResult {
    return { code: `this.${method}(${callArgs(ctx, args)})`, goType: '<-chan AsyncResult[any]>' };
}

export function emitDynamicExpr(ctx: GoEmitCtx, expr: IRExpr): GoExprResult | undefined {
    if (isIndexedCall(expr)) {
        return dispatch(ctx, 'CallDynamically', [expr.callee.key, ...expr.args]);
    }
    if (expr.kind === 'methodCall' && expr.receiver.kind === 'thisRef') {
        if (proxyCallbacks.has(expr.method)) return dispatch(ctx, 'CallDynamically', [methodKey(expr.method), ...expr.args]);
        if (expr.method === 'callInternal') return dispatch(ctx, 'callInternal', expr.args);
        if (expr.method === 'callDynamically' || expr.method === 'CallDynamically') return dispatch(ctx, 'CallDynamically', expr.args);
    }
    if (expr.kind === 'propGet' && expr.target.kind === 'thisRef' && proxyFields.has(expr.prop)) {
        return { code: `this.${capitalize(expr.prop)}`, goType: 'any' };
    }
    // A standalone typeof in the IR is a string-valued typeCheck, not the
    // boolean isString predicate. A nil interface has no reflected type.
    if (expr.kind === 'compare' && (expr.op === 'eq' || expr.op === 'neq') && expr.right.kind === 'strLit' && expr.right.value === 'function'
        && expr.left.kind === 'typeCheck' && expr.left.type.kind === 'string' && expr.left.target.kind === 'propGet'
        && expr.left.target.target.kind === 'thisRef' && proxyCallbacks.has(expr.left.target.prop)) {
        ctx.imports.useStd('reflect');
        const type = ctx.nextTmp('proxyType');
        ctx.hoist(`${type} := reflect.TypeOf(${emitExpr(ctx, expr.left.target).code})`);
        const code = expr.op === 'eq' ? `${type} != nil && ${type}.Kind() == reflect.Func` : `${type} == nil || ${type}.Kind() != reflect.Func`;
        return { code: `(${code})`, goType: 'bool' };
    }
    // The page counter's (i + 1).toString() becomes the first argument of
    // FormatInt. That call supplies the grouping and a second argument.
    if (expr.kind === 'toString' && expr.target.kind === 'paren' && expr.target.type.kind === 'int' && expr.target.expr.kind === 'numAdd') {
        const target = expr.target.expr;
        return ctx.withExprDepth(ctx.exprDepth + 1, () => emitExpr(ctx, { ...expr, target }));
    }
    // Exception tables contain the constructors themselves. Use the typed
    // lookup (including the guarded pointer key), never the className text.
    if (expr.kind === 'newExpr' && expr.targetExpr?.kind === 'dictGet' && expr.targetExpr.target.kind === 'varRef'
        && ctx.lookupVarType(expr.targetExpr.target.name) === 'map[string]func(...any) error') {
        const constructor = emitExpr(ctx, expr.targetExpr);
        return { code: `${constructor.code}(${callArgs(ctx, expr.args)})`, goType: 'error' };
    }
}

// Assign to the final any binding on each arm. A proxy callback must not
// run on the other arm, and a pagination key can be either an index or text.
function assignChoice(ctx: GoEmitCtx, name: string, choice: Extract<IRExpr, { kind: 'ternary' }>, indent: string): string[] {
    const test = emitExpr(ctx, choice.cond.kind === 'paren' ? choice.cond.expr : choice.cond);
    const arm = (value: IRExpr) => {
        const result = emitExpr(ctx, value);
        return [...ctx.drainPending(indent + '\t'), `${indent}\t${name} = ${result.code}`];
    };
    return [...ctx.drainPending(indent), `${indent}if ${test.code} {`, ...arm(choice.thenExpr),
        `${indent}} else {`, ...arm(choice.elseExpr), `${indent}}`];
}

// The source already carries a loop-exit flag across each retry's try/catch.
// Mark only the breaks paired with that flag; the post-try break and any
// nested loop/switch breaks must remain native (even inside an outer try).
const tryExits = new WeakSet<IRStmt>();
function markTryExits(body: IRStmt[], flag: string): void {
    for (const [i, stmt] of body.entries()) {
        if (stmt.kind === 'ifStmt') {
            markTryExits(stmt.thenBody, flag);
            if (stmt.elseBody) markTryExits(stmt.elseBody, flag);
        } else if (stmt.kind === 'blockStmt') {
            markTryExits(stmt.body, flag);
        } else if (stmt.kind === 'breakStmt') {
            const write = body[i - 1];
            if (write?.kind === 'assign' && write.target.kind === 'varRef' && write.target.name === flag
                && write.value.kind === 'boolLit' && write.value.value) tryExits.add(stmt);
        }
    }
}

export function emitDynamicStmt(ctx: GoEmitCtx, stmt: IRStmt, indent: string): string[] | undefined {
    if (stmt.kind === 'forRange') {
        for (const [i, attempt] of stmt.body.entries()) {
            const guard = stmt.body[i + 1];
            if (attempt.kind === 'tryStmt' && guard?.kind === 'ifStmt' && guard.cond.kind === 'varRef'
                && guard.thenBody[0]?.kind === 'breakStmt' && ctx.lookupVarType(guard.cond.name) === 'bool') {
                markTryExits(attempt.tryBody, guard.cond.name);
            }
        }
    }
    if (stmt.kind === 'breakStmt' && ctx.inTryDepth && tryExits.has(stmt)) return [`${indent}return`];
    if (stmt.kind === 'varDecl') {
        // Proxy settings can carry a callback result or a boxed pointer.
        // Cursor tokens from safeValue are opaque until explicitly incremented.
        if (stmt.init?.kind === 'nullLit' && ((proxyFields.has(stmt.name) && proxyChecks.some(name => ctx.ownMethods.get(name)?.body.includes(stmt)))
            || (stmt.name === 'cursorValue' && ctx.ownMethods.get('fetchPaginatedCallCursor')?.body.includes(stmt)))) {
            return [`${indent}var ${ctx.declareVar(stmt.name, 'any')} any`];
        }
        if (stmt.isConst && stmt.name === 'key' && stmt.varType.kind === 'union' && stmt.init?.kind === 'ternary'
            && stmt.init.thenExpr.kind === 'intLit' && stmt.init.elseExpr.kind === 'strLit' && ctx.lookupVarType(stmt.name) === undefined) {
            const test = stmt.init.cond.kind === 'paren' ? stmt.init.cond.expr : stmt.init.cond;
            if (test.kind === 'compare' && test.right.kind === 'strLit' && test.right.value === 'fetchOHLCV') {
                const name = ctx.declareVar(stmt.name, 'any');
                return [`${indent}var ${name} any`, ...assignChoice(ctx, name, stmt.init, indent)];
            }
        }
        // The matcher's parameter named `string` shadows the Go type. Infer
        // the key instead of spelling *string. Likewise, pass the sorted
        // cursor result straight to FilterBySinceLimit's boxed input.
        if (stmt.isConst && stmt.init?.kind === 'methodCall' && stmt.init.receiver.kind === 'thisRef'
            && ((stmt.init.method === 'findBroadlyMatchedKey' && ctx.lookupVarType('string'))
                || (stmt.init.method === 'sortCursorPaginatedResult' && ctx.ownMethods.get('fetchPaginatedCallCursor')?.body.includes(stmt)))
            && !ctx.isDeclaredInCurrentScope(stmt.name)) {
            const result = emitExpr(ctx, stmt.init);
            const name = ctx.declareVar(stmt.name, result.goType);
            return [...ctx.drainPending(indent), `${indent}${name} := ${result.code}`];
        }
    }
    // The dynamic runtime returns AsyncResult[any] even where TS narrowed
    // this[method] to one concrete method. Project List results only after
    // the await has checked Err, without shadowing an existing response.
    const page = stmt.kind === 'varDecl' ? stmt.init : stmt.kind === 'assign' ? stmt.value : undefined;
    if (page?.kind === 'awaitExpr' && isIndexedCall(page.expr)) {
        if (stmt.kind === 'varDecl' && stmt.varType.kind === 'array' && stmt.varType.elem.kind === 'any' && !ctx.isDeclaredInCurrentScope(stmt.name)) {
            const result = emitExpr(ctx, page);
            const name = ctx.declareVar(stmt.name, '[]any');
            return [...ctx.drainPending(indent), `${indent}${name}, _ := ${result.code}.([]any)`];
        }
        if (stmt.kind === 'assign' && stmt.target.kind === 'varRef' && ctx.lookupVarType(stmt.target.name) === '[]any') {
            const result = emitExpr(ctx, page);
            return [...ctx.drainPending(indent), `${indent}${safeGoName(stmt.target.name)}, _ = ${result.code}.([]any)`];
        }
    }
    if (stmt.kind === 'assign' && stmt.target.kind === 'varRef' && proxyFields.has(stmt.target.name)
        && ctx.lookupVarType(stmt.target.name) === 'any' && stmt.value.kind === 'ternary') {
        const { cond } = stmt.value;
        const test = cond.kind === 'paren' ? cond.expr : cond;
        if (test.kind === 'varRef' && ctx.lookupVarType(test.name) === 'bool') return assignChoice(ctx, safeGoName(stmt.target.name), stmt.value, indent);
    }
    if (stmt.kind !== 'exprStmt') return;
    const expr = stmt.expr;
    // A prediction search warms the cache through the exchange's dynamic
    // override. Calls consuming the typed event list use normal dispatch.
    if (ctx.isPrediction && expr.kind === 'awaitExpr' && expr.expr.kind === 'methodCall'
        && expr.expr.receiver.kind === 'thisRef' && expr.expr.method === 'fetchEvents') {
        const call = expr.expr;
        emitExpr(ctx, { ...expr, expr: { ...call, method: 'callInternal', snakeMethod: 'call_internal', args: [methodKey(call.method), ...call.args] } });
        return ctx.drainPending(indent);
    }
    if (expr.kind === 'dictSet' && expr.target.kind === 'varRef' && ctx.lookupVarType(expr.target.name) === 'map[string]any'
        && expr.key.kind === 'cast' && expr.key.targetType.kind === 'string' && expr.key.expr.kind === 'varRef'
        && (expr.key.expr.name === 'pageKey' || expr.key.expr.name === 'cursorSent') && ctx.lookupVarType(expr.key.expr.name) === '*string') {
        // `as string` does not make an optional pagination key present.
        const map = emitExpr(ctx, expr.target);
        const key = emitExpr(ctx, expr.key.expr);
        const value = emitExpr(ctx, expr.value);
        // The incremental page writes to the optional params map. The cursor
        // write targets the OmitDict result inside the retry's try block.
        const guard = expr.key.expr.name === 'pageKey' ? `${map.code} != nil && ${key.code} != nil` : `${key.code} != nil`;
        return [`${indent}if ${guard} {`, ...ctx.drainPending(indent + '\t'),
            `${indent}\t${map.code}[*${key.code}] = ${value.code}`, `${indent}}`];
    }
}
