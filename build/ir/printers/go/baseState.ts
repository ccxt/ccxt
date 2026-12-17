// BaseExchange stores the TS dictionaries in several different kinds of
// shared storage. Keep reads, publication and reset on the same Go contract.
import type { IRExpr, IRStmt } from '../../types.js';
import { capitalize, coerceGoExpr, emitExpr, safeGoName, type GoEmitCtx, type GoExprResult } from '../go.js';
import { isUrlsApi, readOnlyTable, viewedTables } from './views.js';

type Call = Extract<IRExpr, { kind: 'methodCall' }>;
type Decl = Extract<IRStmt, { kind: 'varDecl' }>;
type Field = Extract<IRExpr, { kind: 'propGet' }>;

function thisCall(expr: IRExpr | undefined, name: string): expr is Call {
    return expr?.kind === 'methodCall' && expr.receiver.kind === 'thisRef' && expr.method === name && !expr.isImplicitApi;
}

function thisField(expr: IRExpr, name: string): boolean {
    return expr.kind === 'propGet' && expr.target.kind === 'thisRef' && expr.prop === name;
}

function local(expr: IRExpr | undefined, name: string): boolean {
    return expr?.kind === 'varRef' && expr.name === name;
}

function unparen(expr: IRExpr): IRExpr {
    while (expr.kind === 'paren') expr = expr.expr;
    return expr;
}

function peer(ctx: GoEmitCtx, field: Field): string | undefined {
    if (field.target.kind === 'varRef' && ctx.lookupVarType(field.target.name) === '*BaseExchange') {
        return safeGoName(field.target.name);
    }
}

function clientOwner(ctx: GoEmitCtx, field: Field): string | undefined {
    if (field.target.kind !== 'varRef') return;
    const type = ctx.lookupVarType(field.target.name);
    if (type === '*Client' || type === '*WSClient') return safeGoName(field.target.name);
}

const boxes = new Set(['ids', 'symbols', 'codes']);
const auxiliary = new Set(['baseCurrencies', 'quoteCurrencies', 'transactions']);
const mapConsumers = new Set(['keysort', 'indexBy', 'setMarkets', 'deepExtend', 'toArray', 'isEmpty']);
// Mark the individual argument, not every use of a table. SafeValue and
// single-key readers can use the sync.Map directly, without building a view.
const viewReads = new WeakSet<IRExpr>();

function fieldRead(ctx: GoEmitCtx, expr: Field): GoExprResult | undefined {
    const prop = expr.prop;
    const field = capitalize(prop);
    if (expr.target.kind === 'thisRef') {
        if (prop === 'countries') return { code: 'this.Countries', goType: 'map[string]any' };
        if (prop === 'fetchHistoryCacheSize' || prop === 'minFundingAddressLength') return { code: `this.${field}`, goType: 'int' };
        if (prop === 'accounts') return { code: 'this.Accounts', goType: '[]any' };
        if (viewReads.has(expr)) return { code: `SafeMapView(this.${field})`, goType: 'map[string]any' };
    } else if (prop === 'futures') {
        // Let ordinary map reads and key iteration use one published snapshot.
        const client = clientOwner(ctx, expr);
        if (client) return { code: `${client}.GetFutures()`, goType: 'map[string]*Future' };
    } else {
        const source = peer(ctx, expr);
        if (!source) return;
        if (prop === 'id') return { code: `${source}.Id`, goType: 'string' };
        if (prop === 'options') return { code: `${source}.Options`, goType: '*sync.Map' };
        if (boxes.has(prop)) return { code: `${source}.${field}.Get()`, goType: '[]string' };
        if (viewedTables.has(prop)) return { code: `SafeMapView(${source}.${field})`, goType: 'map[string]any' };
        if (prop === 'baseCurrencies' || prop === 'quoteCurrencies') return { code: `${source}.${field}Table()`, goType: 'map[string]any' };
    }
}

function fieldWrite(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'propSet' }>): GoExprResult | undefined {
    const { prop, value } = expr;
    const field = capitalize(prop);
    if (boxes.has(prop)) {
        const rhs = emitExpr(ctx, value, '[]string');
        return { code: `this.${field}.Set(${coerceGoExpr(ctx, rhs.code, rhs.goType, '[]string')})`, goType: '' };
    }
    if (prop === 'accounts') {
        const rhs = emitExpr(ctx, value);
        return { code: `this.Accounts = ${coerceGoExpr(ctx, rhs.code, rhs.goType, '[]any')}`, goType: '' };
    }
    const empty = thisCall(value, 'createSafeDictionary') && (!value.args.length || value.args.length === 1 && value.args[0].kind === 'boolLit');
    if (auxiliary.has(prop)) {
        const source = thisCall(value, 'mapToSafeMap') && value.args.length === 1 ? value.args[0] : value;
        const table = empty ? 'map[string]any{}' : emitExpr(ctx, source, 'map[string]any').code;
        return { code: `this.Publish${field}(${table})`, goType: '' };
    }
    if (empty) {
        // The TS flag selects a concurrent dictionary. The Go field already
        // owns that storage; let the common printer choose its exact row type.
        return emitExpr(ctx, { ...expr, value: { kind: 'dictLit', entries: [], type: value.type } });
    }
}

// The Go rate limiter uses -1 rather than a nullable float. Match the whole
// undefined-or-(configured-exchange-and-sentinel) test, not an arbitrary OR.
function rateLimitGuard(left: IRExpr, right: IRExpr): boolean {
    if (left.kind !== 'compare' || left.op !== 'eq' || !thisField(left.left, 'rateLimit') || left.right.kind !== 'nullLit'
        || right.kind !== 'logical' || right.op !== 'and' || !right.right) return false;
    const id = unparen(right.left);
    const rate = unparen(right.right);
    return id.kind === 'compare' && id.op === 'neq' && thisField(id.left, 'id') && id.right.kind === 'nullLit'
        && rate.kind === 'compare' && rate.op === 'eq' && thisField(rate.left, 'rateLimit')
        && rate.right.kind === 'arith' && rate.right.op === 'neg' && rate.right.left.kind === 'intLit' && rate.right.left.value === 1;
}

function stateGuard(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'logical' }>): GoExprResult | undefined {
    if (!expr.right) return;
    const left = unparen(expr.left);
    const right = unparen(expr.right);
    if (expr.op === 'or') {
        if (rateLimitGuard(left, right)) return { code: 'this.RateLimit == -1', goType: 'bool' };
        // Both null and undefined lower to nullLit. An initialized but empty
        // sync.Map also means that the source has not loaded its markets.
        if (left.kind === 'compare' && left.op === 'eq' && left.right.kind === 'nullLit'
            && right.kind === 'compare' && right.op === 'eq' && right.right.kind === 'nullLit'
            && left.left.kind === 'propGet' && left.left.prop === 'markets' && right.left.kind === 'propGet' && right.left.prop === 'markets') {
            const source = peer(ctx, left.left);
            if (source && source === peer(ctx, right.left)) return { code: `SafeMapIsNil(${source}.Markets)`, goType: 'bool' };
        }
    }
    if (expr.op !== 'and' || right.kind !== 'dictHasKey') return;
    if (left.kind === 'compare' && left.op === 'neq' && left.right.kind === 'nullLit' && right.key.kind === 'varRef'
        && thisField(left.left, 'markets_by_id') && thisField(right.target, 'markets_by_id')) {
        // A successful Load already implies the table is nonempty.
        return emitExpr(ctx, right);
    }
    if (left.kind === 'logical' && left.op === 'and' && left.right && thisField(right.target, 'currencies_by_id')) {
        const key = unparen(left.left);
        const table = unparen(left.right);
        if (key.kind !== 'compare' || key.op !== 'neq' || key.right.kind !== 'nullLit' || key.left.kind !== 'varRef'
            || !local(right.key, key.left.name) || ctx.lookupVarType(key.left.name) !== '*string'
            || table.kind !== 'compare' || table.op !== 'neq' || table.right.kind !== 'nullLit' || !thisField(table.left, 'currencies_by_id')) return;
        const id = safeGoName(key.left.name);
        const ok = ctx.nextTmp('ok');
        ctx.hoist(`var ${ok} bool`);
        ctx.hoist(`if ${id} != nil {`);
        ctx.hoist(`\t_, ${ok} = this.CurrenciesByIdMap.Get()[*${id}]`);
        ctx.hoist('}');
        return { code: ok, goType: 'bool' };
    }
}

function clientTable(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'dictKeys' | 'dictHasKey' | 'dictDelete' }>): GoExprResult | undefined {
    const table = expr.target;
    if (table.kind !== 'propGet' || (table.prop !== 'subscriptions' && table.prop !== 'futures')) return;
    const client = clientOwner(ctx, table);
    if (!client) return;
    if (table.prop === 'subscriptions') {
        if (expr.kind === 'dictKeys') return { code: `${client}.SubscriptionKeys()`, goType: '[]string' };
        const key = emitExpr(ctx, expr.key).code;
        return expr.kind === 'dictHasKey' ? { code: `${client}.SubscriptionHas(${key})`, goType: 'bool' }
            : { code: `${client}.SubscriptionDel(${key})`, goType: '' };
    }
    if (expr.kind === 'dictHasKey' && expr.key.kind !== 'strLit') {
        return { code: `${client}.FutureHas(${emitExpr(ctx, expr.key).code})`, goType: 'bool' };
    }
    if (expr.kind === 'dictDelete') {
        // GetFutures is a published snapshot. Only the store owner can remove
        // a future; discarding it must neither resolve it nor retain an error.
        const key = emitExpr(ctx, expr.key);
        const hash = coerceGoExpr(ctx, key.code, key.goType, 'string');
        return { code: `${client}.storeCall(storeSettle, ${hash}, func(*Future) {})`, goType: '' };
    }
}

export function emitStateExpr(ctx: GoEmitCtx, expr: IRExpr): GoExprResult | undefined {
    switch (expr.kind) {
    case 'propGet':
        return fieldRead(ctx, expr);
    case 'propSet':
        if (expr.target.kind === 'thisRef') return fieldWrite(ctx, expr);
        break;
    case 'logical':
        return stateGuard(ctx, expr);
    case 'typeCheck':
        if (expr.check === 'isString' && isUrlsApi(expr.target)) {
            const ok = ctx.nextTmp('isString');
            ctx.hoist(`_, ${ok} := ${emitExpr(ctx, expr.target).code}.(string)`);
            return { code: expr.negated ? `!${ok}` : ok, goType: 'bool' };
        }
        break;
    case 'methodCall': {
        const arg = expr.args[0];
        if (expr.receiver.kind === 'thisRef' && mapConsumers.has(expr.method) && arg?.kind === 'propGet'
            && arg.target.kind === 'thisRef' && viewedTables.has(arg.prop)) viewReads.add(arg);
        if (expr.method === 'storeArray' && expr.receiver.kind === 'varRef' && ctx.lookupVarType(expr.receiver.name) === 'any' && expr.args.length === 1) {
            return { code: `${safeGoName(expr.receiver.name)}.(*OrderBookSide).StoreArray(${emitExpr(ctx, arg).code})`, goType: '' };
        }
        break;
    }
    case 'awaitExpr':
        if (thisCall(expr.expr, 'throttle') && expr.expr.args.length === 1) {
            // Throttle is a hand-written <-chan bool, not AsyncResult[bool].
            ctx.hoist(`<-this.Throttle(${emitExpr(ctx, expr.expr.args[0]).code})`);
            return { code: '', goType: '' };
        }
        break;
    case 'dictValues':
        if (thisField(expr.target, 'clients')) {
            const clients = ctx.nextTmp('clients');
            ctx.hoist('this.wsClientsMu.Lock()');
            ctx.hoist(`${clients} := make([]*WSClient, 0, len(this.Clients))`);
            ctx.hoist('for _, client := range this.Clients {');
            ctx.hoist(`\t${clients} = append(${clients}, client)`);
            ctx.hoist('}');
            ctx.hoist('this.wsClientsMu.Unlock()');
            return { code: clients, goType: '[]*WSClient' };
        }
        break;
    case 'dictGet':
        if (thisField(expr.target, 'currencies_by_id') && expr.key.kind === 'varRef' && ctx.lookupVarType(expr.key.name) === '*string') {
            return { code: `this.CurrenciesByIdMap.Get()[*${safeGoName(expr.key.name)}]`, goType: 'map[string]any' };
        }
        break;
    case 'dictHasKey':
    case 'dictKeys':
    case 'dictDelete':
        return clientTable(ctx, expr);
    }
}

// The request book owns all three slots. Only combine adjacent null writes,
// leaving any intervening observable operation in its original position.
function resetRequestBook(ctx: GoEmitCtx, first: IRStmt): boolean {
    const body = ctx.ownMethods.get('cleanRestData')?.body;
    if (!body) return false;
    const index = body.indexOf(first);
    if (index < 0) return false;
    const fields = ['last_http_response', 'last_response_headers', 'last_request_headers'];
    for (const [offset, field] of fields.entries()) {
        const stmt = body[index + offset];
        if (stmt?.kind !== 'exprStmt' || stmt.expr.kind !== 'propSet' || stmt.expr.target.kind !== 'thisRef'
            || stmt.expr.prop !== field || stmt.expr.value.kind !== 'nullLit') return false;
    }
    for (const stmt of body.slice(index + 1, index + fields.length)) ctx.views.folded.add(stmt);
    return true;
}

// nextNonce owns both the critical section and the per-instance last value.
// Require the entire seed/max/increment/store protocol, including the binding
// identities and the unit step, before folding it into the runtime operation.
function nonceUpdate(ctx: GoEmitCtx, stmt: IRStmt, indent: string): string[] | undefined {
    const body = ctx.ownMethods.get('incrementingNonce')?.body.filter(s => s.kind !== 'commentStmt');
    if (!body || body.length !== 7 || body[1] !== stmt || ctx.inAsyncBody || ctx.currentRetGoType !== 'int64') return;
    const [current, , last, next, write, unlock, ret] = body;
    if (current.kind !== 'varDecl' || !current.isConst || !thisCall(current.init, 'nonce') || current.init.args.length
        || ctx.lookupVarType(current.name) !== 'int64' || last.kind !== 'varDecl' || !last.isConst || !thisCall(last.init, 'safeInteger')
        || last.init.args.length !== 3 || next.kind !== 'varDecl' || !next.isConst || next.init?.kind !== 'ternary') return;
    const [options, key, initial] = last.init.args;
    const test = unparen(next.init.cond);
    const step = next.init.elseExpr;
    if (!thisField(options, 'options') || key.kind !== 'strLit' || key.value !== 'lastNonce' || initial.kind !== 'intLit' || initial.value !== 0
        || test.kind !== 'compare' || test.op !== 'gt' || !local(test.left, current.name) || !local(test.right, last.name)
        || !local(next.init.thenExpr, current.name) || step.kind !== 'numAdd' || !local(step.left, last.name)
        || step.right.kind !== 'intLit' || step.right.value !== 1 || write.kind !== 'exprStmt' || write.expr.kind !== 'dictSet'
        || !thisField(write.expr.target, 'options') || write.expr.key.kind !== 'strLit' || write.expr.key.value !== key.value
        || !local(write.expr.value, next.name) || unlock.kind !== 'exprStmt' || !thisCall(unlock.expr, 'unlockLastNonce') || unlock.expr.args.length
        || ret.kind !== 'returnStmt' || !local(ret.value, next.name)) return;
    for (const folded of [last, next, write, unlock]) ctx.views.folded.add(folded);
    const name = ctx.declareVar(next.name, 'int64');
    return [`${indent}var ${name} int64 = this.nextNonce(${safeGoName(current.name)})`];
}

// loadTradingLimits takes a local snapshot, then writes merged rows back
// through the alias. Redirect the writer only; keep the old snapshot for the
// merge. Reject a shadowed alias, a different row, or any other escaping use.
function planMarketUpdate(ctx: GoEmitCtx, decl: Decl, source: Field): boolean {
    const method = ctx.ownMethods.get('loadTradingLimits');
    const outer = method?.body[0];
    const inner = outer?.kind === 'ifStmt' ? outer.thenBody[0] : undefined;
    if (!method || outer?.kind !== 'ifStmt' || inner?.kind !== 'ifStmt' || !inner.thenBody.includes(decl)) return false;
    const loop = inner.thenBody[inner.thenBody.indexOf(decl) + 2];
    if (loop?.kind !== 'forRange' || loop.varName === decl.name || loop.body.length !== 2) return false;
    const [key, write] = loop.body;
    if (key.kind !== 'varDecl' || key.name === decl.name || write.kind !== 'exprStmt' || write.expr.kind !== 'dictSet'
        || !local(write.expr.target, decl.name) || !local(write.expr.key, key.name) || !thisCall(write.expr.value, 'deepExtend')) return false;
    const row = write.expr.value.args[0];
    if (row?.kind !== 'dictGet' || !local(row.target, decl.name) || !local(row.key, key.name)) return false;
    const store = { ...write, expr: { ...write.expr, target: source } };
    const updated = { ...inner, thenBody: inner.thenBody.map(s => s === loop ? { ...loop, body: [key, store] } : s) };
    const parent = { ...outer, thenBody: outer.thenBody.map(s => s === inner ? updated : s) };
    if (!readOnlyTable({ ...method, body: [parent, ...method.body.slice(1)] }, decl.name)) return false;
    ctx.views.cacheTargets.set(write.expr.target, source);
    return true;
}

// A projection may have an inferred string[] annotation despite pushing
// market dictionaries. Check the producer and consumer on the lowered IR.
function marketRows(ctx: GoEmitCtx, stmt: Decl): boolean {
    const body = ctx.ownMethods.get('setMarkets')?.body;
    if (!body || !ctx.isPrediction || !body.includes(stmt)) return false;
    const index = body.indexOf(stmt);
    const loop = body[index + 1];
    const stored = body[index + 2];
    return loop?.kind === 'forRange' && loop.varName !== stmt.name && stored?.kind === 'varDecl'
        && stored.init?.kind === 'superCall' && stored.init.method === 'setMarkets' && local(stored.init.args[0], stmt.name)
        && !loop.body.some(s => s.kind === 'varDecl' && s.name === stmt.name)
        && loop.body.some(s => s.kind === 'exprStmt' && s.expr.kind === 'arrPush' && local(s.expr.target, stmt.name) && s.expr.item.type.kind === 'dict');
}

// Fetch2 receives list bodies as well as dictionaries. The map-only option
// overload loses a list before Sign or AddFetchCache can see the request.
// Preserve the raw second slot through both retry-option reads.
function requestOption(ctx: GoEmitCtx, stmt: Extract<IRStmt, { kind: 'arrayDestructure' }>, indent: string): string[] | undefined {
    const call = stmt.init;
    if (!stmt.isConst || stmt.targets.length !== 2 || !thisCall(call, 'handleOptionIntegerAndParams') || call.args.length !== 4) return;
    const [option, rest] = stmt.targets;
    const [payload, path, key] = call.args;
    if (!option || !rest || payload.kind !== 'varRef' || ctx.lookupVarType(payload.name) !== 'any'
        || path.kind !== 'varRef' || ctx.lookupVarType(path.name) !== 'string' || key.kind !== 'strLit'
        || !ctx.ownMethods.get('fetch2')?.body.includes(stmt)) return;
    const args = call.args.map(arg => emitExpr(ctx, arg).code).join(', ');
    const pair = ctx.nextTmp('option');
    const value = ctx.declareVar(option.name, '*int64');
    const remaining = ctx.declareVar(rest.name, 'any');
    return [...ctx.drainPending(indent), `${indent}${pair} := this.HandleOptionIntegerAndParamsNullable(${args})`,
        `${indent}${value}, _ := ${pair}[0].(*int64)`, `${indent}${remaining} := ${pair}[1]`];
}

// Subscription pairs may be JSON []any rows or typed []string pairs; widen via
// listValueToTypedSlice so SafeString reads preserve missing-cell behavior for both.
function subscriptionPair(ctx: GoEmitCtx, stmt: Decl, read: Extract<IRExpr, { kind: 'arrGet' }>, indent: string): string[] | undefined {
    if (read.target.kind !== 'varRef' || read.index.kind !== 'varRef' || ctx.lookupVarType(read.target.name) !== '[]any') return;
    const list = read.target.name;
    for (const branch of ctx.ownMethods.get('cleanCache')?.body ?? []) {
        if (branch.kind !== 'ifStmt') continue;
        const [rows, loop] = branch.thenBody;
        if (rows?.kind !== 'varDecl' || rows.name !== list || !thisCall(rows.init, 'safeList')
            || rows.init.args[1]?.kind !== 'strLit' || rows.init.args[1].value !== 'symbolsAndTimeframes'
            || loop?.kind !== 'forRange' || loop.body[0] !== stmt || loop.varName !== read.index.name
            || loop.end.kind !== 'arrLen' || !local(loop.end.target, list)) continue;
        const row = emitExpr(ctx, read);
        if (row.goType !== 'any') return;
        const name = ctx.declareVar(stmt.name, '[]any');
        return [...ctx.drainPending(indent), `${indent}${name} := listValueToTypedSlice(${row.code})`];
    }
}

function stateLocal(ctx: GoEmitCtx, stmt: Decl, indent: string): string[] | undefined {
    const init = stmt.init;
    if (!init || !stmt.isConst) return;
    if (init.kind === 'arrGet' && stmt.varType.kind === 'array') return subscriptionPair(ctx, stmt, init, indent);
    if (init.kind === 'varRef' && stmt.rawTypeName === 'object' && ctx.lookupVarType(init.name) === 'any') {
        const method = ctx.ownMethods.get('fetch2');
        if (method?.body.includes(stmt) && method.params[3]?.name === init.name) {
            return [`${indent}${ctx.declareVar(stmt.name, 'any')} := ${safeGoName(init.name)}`];
        }
    }
    if (init.kind === 'propGet' && init.target.kind === 'thisRef') {
        if (init.prop === 'markets' && stmt.isMutated && planMarketUpdate(ctx, stmt, init)) viewReads.add(init);
        if ((init.prop === 'currencies' || init.prop === 'currencies_by_id') && !stmt.isMutated && ctx.ownMethods.get('currency')?.body.includes(stmt)) {
            const field = init.prop === 'currencies' ? 'CurrenciesMap' : 'CurrenciesByIdMap';
            const name = ctx.declareVar(stmt.name, 'map[string]map[string]any');
            return [`${indent}${name} := this.${field}.Get()`];
        }
    }
    if (init.kind === 'arrayLit' && !init.elements.length && marketRows(ctx, stmt)) {
        return [`${indent}${ctx.declareVar(stmt.name, '[]any')} := []any{}`];
    }
    // The raw currency table can contain pointer fields. Use the same plain rows as indexed reads.
    if (thisCall(init, 'safeDict') && init.args.length === 2 && thisField(init.args[0], 'currencies_by_id')) {
        const key = init.args[1];
        if (key.kind === 'varRef' && ctx.lookupVarType(key.name) === '*string') {
            const id = safeGoName(key.name);
            const name = ctx.declareVar(stmt.name, 'map[string]any');
            return [
                `${indent}var ${name} map[string]any`,
                `${indent}if ${id} != nil {`,
                `${indent}\t${name} = this.CurrenciesByIdMap.Get()[*${id}]`,
                `${indent}}`,
            ];
        }
    }
    if (thisCall(init, 'safeDict') && init.args.length === 2 && thisField(init.args[0], 'currencies')
        && ctx.ownMethods.get('currencyId')?.body.includes(stmt)) {
        const code = emitExpr(ctx, init.args[1]).code;
        const name = ctx.declareVar(stmt.name, 'map[string]any');
        return [...ctx.drainPending(indent), `${indent}${name}, _ := SafeMapGet(this.Currencies, ${code}).(map[string]any)`];
    }
    if (!thisCall(init, 'safeList') || init.args.length !== 3) return;
    const [target, key, fallback] = init.args;
    if (fallback.kind !== 'arrayLit' || fallback.elements.length) return;
    const tagCodes = thisField(target, 'options') && key.kind === 'strLit' && key.value === 'withdrawTagRequiredCurrencies';
    if (target.kind === 'propGet' && (thisField(target, 'markets_by_id') || tagCodes
        || target.prop === 'options' && peer(ctx, target) && key.kind === 'strLit' && key.value === 'marketHelperProps')) {
        const table = emitExpr(ctx, target).code;
        const index = emitExpr(ctx, key).code;
        const name = ctx.declareVar(stmt.name, '[]any');
        const lines = [...ctx.drainPending(indent), `${indent}${name}, _ := SafeMapGet(${table}, ${index}).([]any)`];
        if (tagCodes) lines.push(`${indent}if ${name} == nil {`, `${indent}\t${name} = []any{}`, `${indent}}`);
        return lines;
    }
    const clean = ctx.ownMethods.get('cleanCache');
    if (key.kind === 'strLit' && (key.value === 'symbols' || key.value === 'symbolsAndTimeframes') && target.kind === 'varRef'
        && ctx.lookupVarType(target.name) === 'any' && clean?.params[0]?.name === target.name
        && clean.body.some(s => s === stmt || s.kind === 'ifStmt' && s.thenBody.includes(stmt))) {
        const source = safeGoName(target.name);
        const map = ctx.nextTmp('subscriptionMap');
        const name = ctx.declareVar(stmt.name, '[]any');
        return [`${indent}${map}, _ := ${source}.(map[string]any)`, `${indent}${name} := listValueToTypedSlice(${map}[${emitExpr(ctx, key).code}])`];
    }
}

export function emitStateStmt(ctx: GoEmitCtx, stmt: IRStmt, indent: string): string[] | undefined {
    if (stmt.kind === 'varDecl') return stateLocal(ctx, stmt, indent);
    if (stmt.kind === 'arrayDestructure') return requestOption(ctx, stmt, indent);
    // The nullable retry limit controls the final loop. As in the Go base,
    // no limit means no attempts, not a dereference of an absent integer.
    if (stmt.kind === 'forRange' && ctx.inAsyncBody && stmt.end.kind === 'varRef' && ctx.lookupVarType(stmt.end.name) === '*int64') {
        const body = ctx.ownMethods.get('fetch2')?.body;
        const ret = body?.at(-1);
        if (body?.at(-2) === stmt && ret?.kind === 'returnStmt' && ret.value?.kind === 'nullLit') {
            ctx.hoist(`if ${safeGoName(stmt.end.name)} == nil {`);
            ctx.hoist('\treturn nil');
            ctx.hoist('}');
        }
    }
    if (stmt.kind === 'returnStmt' && stmt.value?.kind === 'propGet' && stmt.value.target.kind === 'thisRef' && viewedTables.has(stmt.value.prop)) {
        viewReads.add(stmt.value);
    }
    if (stmt.kind !== 'exprStmt') return;
    if (thisCall(stmt.expr, 'lockLastNonce') && !stmt.expr.args.length) return nonceUpdate(ctx, stmt, indent);
    if (stmt.expr.kind === 'propSet' && stmt.expr.prop === 'last_http_response' && resetRequestBook(ctx, stmt)) {
        return [`${indent}this.handOffRequestBook(requestBookOp{kind: requestBookReset})`];
    }
}
