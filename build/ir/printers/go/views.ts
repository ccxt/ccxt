import type { IRExpr, IRMethod, IRStmt } from '../../types.js';
import { everyIRChild, everyIRNode, type IRNode } from '../../walk.js';

// Only these BaseExchange tables invalidate a shared view on every write.
export const tableWriters = new Map([
    ['markets', 'AddMarketsEntry'], ['markets_by_id', 'AddMarketsByIdEntry'],
    ['currencies', 'AddCurrenciesEntry'], ['currencies_by_id', 'AddCurrenciesByIdEntry'],
]);
export const viewedTables = new Set(tableWriters.keys());

type Decl = Extract<IRStmt, { kind: 'varDecl' }>;
type Call = Extract<IRExpr, { kind: 'methodCall' }>;

function thisField(expr: IRExpr, prop: string): boolean {
    return expr.kind === 'propGet' && expr.target.kind === 'thisRef' && expr.prop === prop;
}

function thisCall(expr: IRExpr | undefined, method: string): expr is Call {
    return expr?.kind === 'methodCall' && expr.receiver.kind === 'thisRef' && expr.method === method && !expr.isImplicitApi;
}

// Go keeps the counter outside Options and seeds it on first use. Only fold
// the complete scalar read/increment/write/return protocol: a per-URL table,
// a different seed or step, or any observable work inside the lock stays put.
export function requestIdCounter(body: IRStmt[]) {
    const stmts = body.filter(s => s.kind !== 'commentStmt');
    const lock = stmts[0];
    if (lock?.kind !== 'exprStmt' || !thisCall(lock.expr, 'lockId') || lock.expr.args.length) return;
    let i = 1;
    const first = stmts[i];
    const alias = first?.kind === 'varDecl' && first.isConst && first.init && thisField(first.init, 'options') ? first : undefined;
    if (alias) i++;
    const options = (e: IRExpr) => alias ? e.kind === 'varRef' && e.name === alias.name : thisField(e, 'options');
    const candidate = stmts[i];
    const previous = candidate?.kind === 'varDecl' && candidate.isConst && thisCall(candidate.init, 'safeInteger') ? candidate : undefined;
    if (previous) i++;
    const next = stmts[i++];
    if (next?.kind !== 'varDecl' || !next.isConst || !next.init) return;
    const sum = next.init;
    const args = sum.kind === 'numAdd' ? [sum.left, sum.right] : thisCall(sum, 'sum') ? sum.args : [];
    if (args.length !== 2 || args[1].kind !== 'intLit' || args[1].value !== 1) return;
    if (previous && (args[0].kind !== 'varRef' || args[0].name !== previous.name)) return;
    const read = previous ? previous.init : args[0];
    if (!thisCall(read, 'safeInteger') || read.args.length !== 3 || !options(read.args[0])) return;
    const [, key, seed] = read.args;
    if (key.kind !== 'strLit' || seed.kind !== 'intLit' || seed.value !== 0) return;
    const write = stmts[i++];
    if (write?.kind !== 'exprStmt' || write.expr.kind !== 'dictSet' || !options(write.expr.target)
        || write.expr.key.kind !== 'strLit' || write.expr.key.value !== key.value
        || write.expr.value.kind !== 'varRef' || write.expr.value.name !== next.name) return;
    if (alias) {
        const replace = stmts[i++];
        if (replace?.kind !== 'exprStmt' || replace.expr.kind !== 'propSet' || replace.expr.target.kind !== 'thisRef'
            || replace.expr.prop !== 'options' || !options(replace.expr.value)) return;
    }
    const unlock = stmts[i++];
    const ret = stmts[i++];
    if (i !== stmts.length || unlock?.kind !== 'exprStmt' || !thisCall(unlock.expr, 'unlockId') || unlock.expr.args.length
        || ret?.kind !== 'returnStmt' || ret.value?.kind !== 'varRef' || ret.value.name !== next.name) return;
    return { key: key.value, next, ret };
}

// A raw urls.api value is not necessarily a dictionary (e.g. backups). Only
// project the view when an index operation or a dictionary reader requires it.
export function isUrlsApi(expr: IRExpr): boolean {
    return expr.kind === 'dictGet' && thisField(expr.target, 'urls') && expr.key.kind === 'strLit' && expr.key.value === 'api';
}

export function refreshAfterWrite(stmt: IRStmt): string | undefined {
    const write = stmt.kind === 'exprStmt' ? stmt.expr : stmt;
    if (write.kind !== 'assign' && write.kind !== 'dictSet' && write.kind !== 'dictDelete' && write.kind !== 'propSet') return;
    let target = write.target;
    const prop = write.kind === 'propSet' && target.kind === 'thisRef' ? write.prop
        : write.kind === 'assign' && target.kind === 'propGet' && target.target.kind === 'thisRef' ? target.prop : undefined;
    if (prop === 'currencies' || prop === 'currencies_by_id') return 'RefreshCurrenciesViews';
    while (target.kind === 'dictGet' || target.kind === 'cast' || target.kind === 'paren') {
        target = target.kind === 'dictGet' ? target.target : target.expr;
    }
    if (prop === 'urls' || thisField(target, 'urls')) return 'RefreshUrlsViews';
}

function safeUrlReader(expr?: IRExpr): expr is Call {
    if (expr?.kind !== 'methodCall' || expr.receiver.kind !== 'thisRef' || expr.isImplicitApi
        || expr.args.length < 2 || expr.args.length > 3 || expr.args[1].kind !== 'strLit') return false;
    const fallback = expr.args[2];
    if (expr.method === 'safeString') return !fallback || (fallback.kind === 'strLit' && fallback.value === '');
    return expr.method === 'safeDict' && (!fallback || (fallback.kind === 'dictLit' && !fallback.entries.length));
}

export function inlineUrlString(call: Call): string[] | undefined {
    if (!safeUrlReader(call) || call.method !== 'safeString' || call.args[1].kind !== 'strLit') return;
    const path = [call.args[1].value];
    let source = call.args[0];
    while (safeUrlReader(source) && source.method === 'safeDict' && source.args[1].kind === 'strLit') {
        const [table, key] = source.args;
        if (thisField(table, 'urls') && key.value === 'api') return path;
        if (path.length === 2) return;
        path.unshift(key.value);
        if (isUrlsApi(table)) return path;
        source = table;
    }
    return undefined;
}

// Match only references belonging to this declaration. A shadow, destructured
// binding, closure or unsupported write within its scope vetoes a cache alias.
function aliasUses(body: IRStmt[], start: number, decl: Decl, accept: (ref: IRExpr, owner: IRExpr | IRStmt) => boolean): boolean {
    const name = decl.name;
    let curParent: IRNode | undefined;
    const check = (n: IRNode): boolean => {
        const parent = curParent;
        if (n.kind === 'varRef') return n.name !== name || (!!parent && accept(n, parent));
        if (n.kind === 'lambda' || (n.kind === 'varDecl' && n.name === name)
            || ('varName' in n && n.varName === name) || ('catchVar' in n && n.catchVar === name)
            || ('targets' in n && n.targets.some(t => t?.name === name))) return false;
        let lhs = n.kind === 'update' ? n.operand : n.kind === 'assign' || n.kind === 'compoundAssign' ? n.target : undefined;
        while (lhs?.kind === 'paren' || lhs?.kind === 'cast') lhs = lhs.expr;
        if (lhs?.kind === 'dictGet' && lhs.target.kind === 'varRef' && lhs.target.name === name) return false;
        const prev = curParent;
        curParent = n;
        const ok = everyIRChild(n, check);
        curParent = prev;
        return ok;
    };
    for (let i = start + 1; i < body.length; i++) {
        if (!check(body[i])) return false;
    }
    return true;
}

function everyNode(value: IRNode | readonly IRStmt[] | undefined, accept: (node: IRExpr | IRStmt) => boolean): boolean {
    return value ? everyIRNode(value, accept) : true;
}

export class GoViews {
    private readonly closureFree = new WeakMap<IRMethod, boolean>();
    readonly folded = new WeakSet<IRStmt>();
    readonly boundedReads = new WeakSet<IRExpr>();
    readonly cacheTargets = new WeakMap<IRExpr, IRExpr>();
    readonly urlReads = new WeakMap<IRExpr, string[]>();
    readonly urlStrings = new WeakSet<IRExpr>();
    readonly entryReads = new WeakMap<IRExpr, IRExpr>();
    readonly entries = new WeakMap<IRExpr, string>();
    readonly subscriptionGroups = new WeakMap<Decl, { client: string; key: string }>();
    readonly subscriptionTargets = new WeakMap<IRExpr, Extract<IRExpr, { kind: 'propGet' }>>();

    // The two symbol indexes embed ArrayCache, but only the side index
    // overrides Append. Resolve the writer without changing the stored cache.
    cacheWrapper(source: IRExpr | undefined, methods: Map<string, IRMethod>): string | undefined {
        if (!source) return;
        if (source.kind === 'ternary') {
            const first = this.cacheWrapper(source.thenExpr, methods);
            return first && first === this.cacheWrapper(source.elseExpr, methods) ? first : undefined;
        }
        const field = thisCall(source, 'safeValue') ? source.args[0] : source.kind === 'dictGet' ? source.target : source;
        if (field?.kind !== 'propGet' || field.target.kind !== 'thisRef') return;
        const types = new Set<string>();
        for (const method of methods.values()) {
            const known = everyNode(method.body, n => {
                const value = n.kind === 'propSet' && n.target.kind === 'thisRef' && n.prop === field.prop ? n.value
                    : (n.kind === 'dictSet' || n.kind === 'assign') && thisField(n.target, field.prop) ? n.value : undefined;
                if (!value || value.kind === 'nullLit') return true;
                if (value.kind !== 'newExpr' || value.type.kind !== 'class') return false;
                if (value.type.name === 'ArrayCache') return true;
                if (value.type.name !== 'ArrayCacheBySymbolById' && value.type.name !== 'ArrayCacheBySymbolBySide') return false;
                types.add(value.type.name);
                return types.size === 1;
            });
            if (!known) return;
        }
        return types.values().next().value;
    }

    // The guard covers the same index and slice header only while both bindings stay unchanged.
    planLoop(loop: Extract<IRStmt, { kind: 'forRange' }>, method: IRMethod): void {
        const { start, end, step, varName } = loop;
        if (loop.direction !== 'up' || loop.inclusive || start.kind !== 'intLit' || start.value !== 0
            || step.kind !== 'intLit' || step.value !== 1 || end.kind !== 'arrLen' || end.target.kind !== 'varRef') return;
        const source = end.target.name;
        const matches = (name?: string) => name === source || name === varName;
        const reads: Call[] = [];
        const stable = everyNode(loop.body, n => {
            if (n.kind === 'lambda' || (n.kind === 'varDecl' && matches(n.name)) || ('varName' in n && matches(n.varName))
                || ('catchVar' in n && matches(n.catchVar)) || ('targets' in n && n.targets.some(t => matches(t?.name)))) return false;
            let write = n.kind === 'update' ? n.operand : n.kind === 'assign' || n.kind === 'compoundAssign'
                || n.kind === 'arrPush' || n.kind === 'arrPop' || n.kind === 'arrShift' ? n.target : undefined;
            while (write?.kind === 'cast' || write?.kind === 'paren') write = write.expr;
            if (write?.kind === 'varRef' && matches(write.name)) return false;
            if (n.kind === 'methodCall' && n.receiver.kind === 'thisRef' && (n.method === 'safeDict' || n.method === 'safeList')
                && n.args[0]?.kind === 'varRef' && n.args[0].name === source
                && n.args[1]?.kind === 'varRef' && n.args[1].name === varName) reads.push(n);
            return true;
        });
        if (!stable || !reads.length) return;
        // A callback defined outside the loop can still rebind a captured slice.
        if (!this.closureFree.has(method)) this.closureFree.set(method, everyNode(method.body, n => n.kind !== 'lambda'));
        if (this.closureFree.get(method)) for (const read of reads) this.boundedReads.add(read);
    }

    // A successful Load proves both that the table is populated and that
    // the key exists. Reuse its row only at the first unconditional read,
    // before any call, key reassignment or shadowing can intervene.
    entryGuard(stmt: Extract<IRStmt, { kind: 'ifStmt' }>) {
        const unwrap = (e: IRExpr) => {
            while (e.kind === 'paren') e = e.expr;
            return e;
        };
        const cond = unwrap(stmt.cond);
        const pair = cond.kind === 'logical' && cond.op === 'and' && cond.right ? cond : undefined;
        const has = pair?.right ? unwrap(pair.right) : cond;
        if (has.kind !== 'dictHasKey' || has.target.kind !== 'propGet' || has.target.target.kind !== 'thisRef'
            || !viewedTables.has(has.target.prop) || has.key.kind !== 'varRef') return stmt;
        if (pair) {
            const check = unwrap(pair.left);
            if (check.kind !== 'compare' || check.op !== 'neq' || check.right.kind !== 'nullLit'
                || !thisField(check.left, has.target.prop)) return stmt;
        }
        const first = stmt.thenBody[0];
        let read = first?.kind === 'varDecl' ? first.init : first?.kind === 'returnStmt' ? first.value
            : first?.kind === 'assign' && first.target.kind === 'varRef' ? first.value : undefined;
        while (read?.kind === 'cast' || read?.kind === 'paren') read = read.expr;
        if (thisCall(read, 'safeDict')) read = read.args[0];
        if (read?.kind !== 'dictGet' || !thisField(read.target, has.target.prop)
            || read.key.kind !== 'varRef' || read.key.name !== has.key.name) return stmt;
        this.entryReads.set(has, read);
        return { ...stmt, cond: has };
    }

    // Let the usual ternary printer keep the pointer type on both paths;
    // neither key may be evaluated before its branch has been selected.
    urlChoice(expr: IRExpr): boolean {
        if (expr.kind === 'ternary' && expr.type.kind !== 'any') return false;
        const branches = expr.kind === 'ternary' ? [expr.thenExpr, expr.elseExpr] : [expr];
        if (!branches.every(e => e.kind === 'dictGet' && (isUrlsApi(e.target)
            || (e.target.kind === 'dictGet' && isUrlsApi(e.target.target))))) return false;
        for (const branch of branches) this.urlStrings.add(branch);
        return true;
    }

    // Fuse a guarded createSafeDictionary(true) with the following safeDict read.
    // A client owns the outer table, but multiple watchers share the inner channel table.
    private subscriptionGroup(body: IRStmt[], i: number, decl: Decl, read: Call): void {
        const [table, key, fallback] = read.args;
        const guard = body[i - 1];
        if (table?.kind !== 'propGet' || table.prop !== 'subscriptions' || table.target.kind !== 'varRef'
            || key?.kind !== 'varRef' || fallback?.kind !== 'dictLit' || fallback.entries.length
            || guard?.kind !== 'ifStmt' || guard.elseBody?.length || guard.thenBody.length !== 1
            || guard.cond.kind !== 'logical' || guard.cond.op !== 'not') return;
        const client = table.target.name;
        const same = (e: IRExpr, k: IRExpr) => e.kind === 'propGet' && e.prop === 'subscriptions'
            && e.target.kind === 'varRef' && e.target.name === client && k.kind === 'varRef' && k.name === key.name;
        let has = guard.cond.left;
        while (has.kind === 'paren') has = has.expr;
        const write = guard.thenBody[0];
        if (has.kind !== 'dictHasKey' || !same(has.target, has.key) || write.kind !== 'exprStmt' || write.expr.kind !== 'dictSet'
            || !same(write.expr.target, write.expr.key) || !thisCall(write.expr.value, 'createSafeDictionary')) return;
        const flag = write.expr.value.args[0];
        if (flag?.kind !== 'boolLit' || !flag.value || !aliasUses(body, i, decl, (ref, owner) =>
            ((owner.kind === 'dictGet' || owner.kind === 'dictSet' || owner.kind === 'dictHasKey') && owner.target === ref)
            || (owner.kind === 'methodCall' && thisCall(owner, 'extend') && owner.args[0]?.kind === 'dictLit'
                && !owner.args[0].entries.length && owner.args[1] === ref && owner.args.length === 2))) return;
        this.subscriptionGroups.set(decl, { client, key: key.name });
        this.folded.add(guard);
    }

    plan(body: IRStmt[], caches: Record<string, string>, methods: ReadonlyMap<string, IRMethod>): void {
        for (const [i, decl] of body.entries()) {
            if (decl.kind !== 'varDecl' || !decl.isConst || !decl.init) continue;
            const init = decl.init;
            if (thisCall(init, 'safeDict') && !methods.has('safeDict') && !methods.has('createSafeDictionary') && !methods.has('extend')) {
                this.subscriptionGroup(body, i, decl, init);
            }
            if (init.kind === 'propGet' && init.prop === 'subscriptions' && init.target.kind === 'varRef'
                && ((init.target.type.kind === 'class' && init.target.type.name === 'Client')
                    || (init.target.type.kind === 'struct' && (init.target.type.name === 'default' || init.target.type.name === 'Client')))) {
                this.subscriptionAlias(body, i, decl, init, methods);
            }
            if (init.kind === 'propGet' && init.target.kind === 'thisRef'
                && (caches[init.prop] === 'OrderBookInterface' || caches[init.prop] === 'WsArrayCache' || caches[init.prop] === 'Ticker')) {
                this.cacheAlias(body, i, decl, init);
            }
            // A shallow ToMap still shares the nested timeframe dictionaries.
            // Recognize a single row read, with a writable empty fallback.
            const row = body[i + 1];
            if (init.kind === 'propGet' && thisField(init, 'ohlcvs') && !methods.has('safeDict')
                && row?.kind === 'varDecl' && row.isConst && thisCall(row.init, 'safeDict')) {
                const [table, key, fallback] = row.init.args;
                if (row.init.args.length === 3 && table.kind === 'varRef' && table.name === decl.name && key.kind === 'varRef'
                    && fallback.kind === 'dictLit' && !fallback.entries.length) this.cacheAlias(body, i, decl, init, row.init);
            }
            if (methods.has('safeDict') || methods.has('safeString') || !safeUrlReader(init) || init.method !== 'safeDict') continue;
            if (thisField(init.args[0], 'urls') && init.args[1].kind === 'strLit' && init.args[1].value === 'api') this.urlReads.set(init, []);
            else if (isUrlsApi(init.args[0]) && init.args[1].kind === 'strLit') this.urlReads.set(init, [init.args[1].value]);
            const path = this.urlReads.get(init);
            if (!path || decl.isMutated) continue;
            // A single, immediately following safe lookup can project the leaf
            // directly. Do not move a read across a call or a config change.
            const next = body[i + 1];
            if (next?.kind !== 'varDecl' || !safeUrlReader(next.init)) continue;
            const read = next.init;
            const [source, key] = read.args;
            if (source.kind !== 'varRef' || source.name !== decl.name || key.kind !== 'strLit'
                || (path.length && read.method === 'safeDict') || !aliasUses(body, i, decl, ref => ref === source)) continue;
            this.urlReads.set(read, [...path, key.value]);
            this.folded.add(decl);
        }
    }

    // A cached table copied out, updated by key and immediately written back
    // is an entry operation. Replace would also roll back concurrent updates
    // to unrelated keys. Require every write and write-back to be paired.
    private cacheAlias(body: IRStmt[], i: number, decl: Decl, field: Extract<IRExpr, { kind: 'propGet' }>, row?: Call): void {
        const targets: IRExpr[] = [];
        const stores = new Set<IRExpr>();
        const writeBacks = new Set<IRStmt>();
        function pairs(block: IRStmt[]): void {
            for (const [j, s] of block.entries()) {
                if (s.kind === 'ifStmt') {
                    pairs(s.thenBody);
                    if (s.elseBody) pairs(s.elseBody);
                } else if (s.kind === 'forRange' || s.kind === 'forLoop' || s.kind === 'forOf') {
                    pairs(s.body);
                } else if (s.kind === 'exprStmt' && s.expr.kind === 'dictSet' && s.expr.target.kind === 'varRef' && s.expr.target.name === decl.name) {
                    const next = block[j + 1];
                    if (next?.kind === 'exprStmt' && next.expr.kind === 'propSet' && next.expr.target.kind === 'thisRef'
                        && next.expr.prop === field.prop && next.expr.value.kind === 'varRef' && next.expr.value.name === decl.name) {
                        stores.add(s.expr);
                        stores.add(next.expr);
                        writeBacks.add(next);
                    }
                }
            }
        }
        pairs(body.slice(i + 1));
        if (!writeBacks.size || !aliasUses(body, i, decl, (ref, owner) => {
            if (owner.kind === 'propSet') return stores.has(owner);
            if (row && owner === row) return ref === row.args[0];
            if (row && owner.kind !== 'dictSet') return false;
            if (owner.kind !== 'dictGet' && owner.kind !== 'dictHasKey' && !(owner.kind === 'dictSet' && stores.has(owner))) return false;
            if (owner.target !== ref) return false;
            targets.push(ref);
            return true;
        })) return;
        if (row) this.cacheTargets.set(row, field);
        for (const target of targets) this.cacheTargets.set(target, field);
        for (const write of writeBacks) this.folded.add(write);
        this.folded.add(decl);
    }

    // A local alias of client.subscriptions used only for keyed lookups,
    // paired entry stores or omit deletions must operate on the live owner
    // rather than snapshotting and replaying stale entries over concurrent updates.
    private subscriptionAlias(body: IRStmt[], i: number, decl: Decl, field: Extract<IRExpr, { kind: 'propGet' }>, methods: ReadonlyMap<string, IRMethod>): void {
        const client = (field.target as Extract<IRExpr, { kind: 'varRef' }>).name;
        const stableClient = body.slice(i + 1).every(s => everyNode(s, n => {
            if (n.kind === 'varDecl' && n.name === client) return false;
            if (n.kind === 'assign' && n.target.kind === 'varRef' && n.target.name === client) return false;
            return true;
        }));
        if (!stableClient) return;
        const targets: IRExpr[] = [];
        const stores = new Set<IRExpr>();
        const writeBacks = new Set<IRStmt>();
        const omits = new Set<IRExpr>();
        function pairs(block: IRStmt[]): void {
            for (const [j, s] of block.entries()) {
                if (s.kind === 'ifStmt') {
                    pairs(s.thenBody);
                    if (s.elseBody) pairs(s.elseBody);
                } else if (s.kind === 'forRange' || s.kind === 'forLoop' || s.kind === 'forOf') {
                    pairs(s.body);
                } else if (s.kind === 'exprStmt' && s.expr.kind === 'dictSet' && s.expr.target.kind === 'varRef' && s.expr.target.name === decl.name) {
                    const next = block[j + 1];
                    if (next?.kind === 'exprStmt' && next.expr.kind === 'propSet'
                        && next.expr.target.kind === 'varRef' && next.expr.target.name === client
                        && next.expr.prop === 'subscriptions'
                        && next.expr.value.kind === 'varRef' && next.expr.value.name === decl.name) {
                        stores.add(s.expr);
                        stores.add(next.expr);
                        writeBacks.add(next);
                    }
                } else if (s.kind === 'exprStmt' && s.expr.kind === 'propSet'
                    && s.expr.target.kind === 'varRef' && s.expr.target.name === client
                    && s.expr.prop === 'subscriptions'
                    && thisCall(s.expr.value, 'omit') && s.expr.value.args.length === 2
                    && s.expr.value.args[0].kind === 'varRef' && s.expr.value.args[0].name === decl.name) {
                    omits.add(s.expr.value);
                }
            }
        }
        pairs(body.slice(i + 1));
        if (!aliasUses(body, i, decl, (ref, owner) => {
            if (owner.kind === 'propSet') return stores.has(owner);
            if (owner.kind === 'methodCall' && omits.has(owner)) return owner.args[0] === ref;
            if (owner.kind === 'methodCall' && owner.receiver.kind === 'thisRef' && !owner.isImplicitApi && !methods.has(owner.method)
                && owner.args[0] === ref) {
                if ((owner.method === 'safeString' || owner.method === 'safeBool') && owner.args.length >= 2 && owner.args.length <= 3) {
                    targets.push(ref);
                    return true;
                }
                if (owner.method === 'safeValue' && owner.args.length === 2) {
                    targets.push(ref);
                    return true;
                }
                if (owner.method === 'safeDict' && owner.args.length >= 2 && owner.args.length <= 3
                    && (!owner.args[2] || (owner.args[2].kind === 'dictLit' && !owner.args[2].entries.length))) {
                    targets.push(ref);
                    return true;
                }
                if (owner.method === 'safeDict2' && owner.args.length >= 3 && owner.args.length <= 4
                    && (!owner.args[3] || (owner.args[3].kind === 'dictLit' && !owner.args[3].entries.length))) {
                    targets.push(ref);
                    return true;
                }
            }
            if (owner.kind !== 'dictGet' && owner.kind !== 'dictHasKey' && owner.kind !== 'dictKeys' && owner.kind !== 'dictValues' && !(owner.kind === 'dictSet' && stores.has(owner))) return false;
            if (owner.target !== ref) return false;
            targets.push(ref);
            return true;
        })) return;
        if (!targets.length && !omits.size) return;
        for (const target of targets) this.subscriptionTargets.set(target, field);
        for (const write of writeBacks) this.folded.add(write);
        this.folded.add(decl);
    }
}

// A const binding isn't necessarily read-only. Check every reference (including
// those in nested blocks); an alias, escape, write or unknown consumer needs a
// private snapshot. Checking same-spelled shadows too can only veto a view.
export function readOnlyTable(method: IRMethod, name: string): boolean {
    let curParent: IRNode | undefined;
    const check = (n: IRNode): boolean => {
        const parent = curParent;
        let lhs = n.kind === 'update' ? n.operand : n.kind === 'assign' || n.kind === 'compoundAssign' ? n.target : undefined;
        while (lhs?.kind === 'paren' || lhs?.kind === 'cast') lhs = lhs.expr;
        if (lhs?.kind === 'dictGet' && lhs.target.kind === 'varRef' && lhs.target.name === name) return false;
        if (n.kind === 'varRef' && n.name === name) {
            if (!parent) return false;
            if (parent.kind === 'dictKeys' || parent.kind === 'dictValues' || parent.kind === 'dictLen'
                || parent.kind === 'dictHasKey' || parent.kind === 'dictGet') return parent.target === n;
            if (parent.kind === 'compare') return (parent.left === n ? parent.right : parent.left).kind === 'nullLit';
            return parent.kind === 'methodCall' && parent.receiver.kind === 'thisRef' && parent.args[0] === n
                && (parent.method === 'safeDict' || parent.method === 'safeValue');
        }
        const prev = curParent;
        curParent = n;
        const ok = everyIRChild(n, check);
        curParent = prev;
        return ok;
    };
    for (let i = 0; i < method.body.length; i++) {
        if (!check(method.body[i])) return false;
    }
    return true;
}

// A single new ticker is often returned by symbol. The table has exactly
// one guarded store and no other users, so build it at its channel type.
export function singleTickerTable(body: IRStmt[], lookup: (name: string) => string | undefined) {
    if (body.length !== 4) return;
    const [table, key, guard, ret] = body;
    if (table?.kind !== 'varDecl' || !table.isConst || table.init?.kind !== 'dictLit' || table.init.entries.length
        || key.kind !== 'varDecl' || !key.isConst || key.init?.kind !== 'methodCall' || key.init.receiver.kind !== 'thisRef'
        || key.init.method !== 'safeString' || key.init.args.length !== 2 || guard.kind !== 'ifStmt' || guard.elseBody
        || guard.thenBody.length !== 1 || ret.kind !== 'returnStmt' || ret.value?.kind !== 'varRef' || ret.value.name !== table.name) return;
    const [row, field] = key.init.args;
    const write = guard.thenBody[0];
    if (row.kind !== 'varRef' || lookup(row.name) !== 'map[string]any' || field.kind !== 'strLit' || field.value !== 'symbol'
        || guard.cond.kind !== 'compare' || guard.cond.op !== 'neq' || guard.cond.left.kind !== 'varRef' || guard.cond.left.name !== key.name
        || guard.cond.right.kind !== 'nullLit' || write.kind !== 'exprStmt' || write.expr.kind !== 'dictSet') return;
    const { target, key: index, value } = write.expr;
    if (target.kind === 'varRef' && target.name === table.name && index.kind === 'varRef' && index.name === key.name
        && value.kind === 'varRef' && value.name === row.name) return { table, cond: guard.cond, symbol: key.name };
}