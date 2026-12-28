import type { IRExpr, IRMethod, IRStmt } from '../../types.js';
import { forEachIRChild } from '../../walk.js';

type Decl = Extract<IRStmt, { kind: 'varDecl' }>;
type Call = Extract<IRExpr, { kind: 'methodCall' }>;
type Node = IRStmt | IRExpr;
type Use = { ref: Extract<IRExpr, { kind: 'varRef' }>; parent: Node; outer?: Node };
type StructUse = {
    forwarded?: boolean;
    guarded?: boolean;
    writes?: Call[];
    assignedTo?: string;
    destructured?: boolean;
    indexedRows?: boolean;
    nestedLists?: boolean;
    orderRows?: boolean;
    tickerStore?: boolean;
    outcomeFields?: boolean;
    networkTable?: boolean;
    boxed?: boolean;
};

export function outcomeInfo(call: Call): boolean {
    const [, key, fallback] = call.args;
    return call.receiver.kind === 'thisRef' && call.method === 'safeDict' && call.args.length === 3
        && key.kind === 'strLit' && key.value === 'info' && fallback.kind === 'dictLit' && !fallback.entries.length;
}

// Only pointer-backed string fields have the same absence contract as
// safeString. A non-empty or computed default still needs the ordinary call.
export function structStringField(call: Call, type: string): string | undefined {
    const [, key, fallback] = call.args;
    if (call.receiver.kind !== 'thisRef' || call.method !== 'safeString' || key?.kind !== 'strLit'
        || call.args.length > 3 || (fallback && (fallback.kind !== 'strLit' || fallback.value !== ''))) return;
    if (type === 'Ticker' && key.value === 'symbol') return 'Symbol';
    if (type === 'PredictionOutcome' && ['outcome', 'outcomeId', 'market', 'marketId', 'event', 'id', 'label'].includes(key.value)) {
        return key.value[0].toUpperCase() + key.value.slice(1);
    }
}

function tickerStore(uses: Use[]): boolean {
    let stored = false;
    let boxes = 0;
    for (const { ref, parent: p, outer } of uses) {
        if (p.kind === 'dictGet' && p.target === ref && p.key.kind === 'strLit' && p.key.value === 'symbol'
            && outer?.kind === 'varDecl' && outer.varType.kind === 'nullable' && outer.varType.inner.kind === 'string') continue;
        if (p.kind === 'dictSet' && p.value === ref) {
            if (p.target.kind === 'propGet' && p.target.target.kind === 'thisRef'
                && (p.target.prop === 'tickers' || p.target.prop === 'bidsasks')) stored = true;
            else if (p.target.kind === 'varRef') boxes++;
            else return false;
        } else if (p.kind === 'arrPush' && p.item === ref) boxes++;
        else if (p.kind === 'methodCall' && p.args[0] === ref) {
            if (structStringField(p, 'Ticker')) continue;
            if (p.method !== 'resolve' || p.receiver.kind !== 'varRef' || p.receiver.type.kind !== 'class' || p.receiver.type.name !== 'Client') return false;
            boxes++;
        } else return false;
    }
    // More than one untyped consumer should share a single map projection.
    return stored && boxes <= 1;
}

// Both sinks take any. Share one projection so an absent snapshot reaches
// both as untyped nil and a present one retains the same dictionary identity.
function boxedSink({ ref, parent: call }: Use): boolean {
    if (call.kind !== 'methodCall' || call.args[0] !== ref || call.receiver.kind !== 'varRef' || call.receiver.type.kind !== 'class') return false;
    const type = call.receiver.type.name;
    return (call.method === 'resolve' && (type === 'Client' || type === 'Future'))
        || (call.method === 'append' && type.startsWith('ArrayCache'));
}

// Index by node identity, not by a generated variable name. Only a value
// whose *entire* use is a return may conflate a miss with the zero struct.
// Same-name reads in sibling scopes can veto, but never enable, forwarding.
const indexes = new WeakMap<ReadonlyMap<string, IRMethod>, WeakMap<Node, StructUse>>();
export function structUse(methods: ReadonlyMap<string, IRMethod>, node: Node): StructUse | undefined {
    const cached = indexes.get(methods);
    if (cached) return cached.get(node);
    const index = new WeakMap<Node, StructUse>();
    indexes.set(methods, index);
    for (const method of methods.values()) {
        const decls: Decl[] = [];
        const reads = new Map<string, Use[]>();
        const bindings = new Set(method.params.map(p => p.name));
        const shadows = new Set<string>();
        const guarded = new WeakSet<Decl>();
        function bind(name: string): void {
            if (bindings.has(name)) shadows.add(name);
            bindings.add(name);
        }
        let curParent: Node | undefined;
        let curOuter: Node | undefined;
        const visitChild = (child: Node): void => visit(child, curParent, curOuter);
        function visitBlock(stmts: readonly IRStmt[] | undefined, parent?: Node, outer?: Node): void {
            if (!stmts) return;
            for (let i = 0; i < stmts.length; i++) {
                const child = stmts[i];
                if (child.kind === 'varDecl' && guardedReturn(child, stmts[i + 1], stmts[i + 2])) guarded.add(child);
                visit(child, parent, outer);
            }
        }
        function visit(n: Node, parent?: Node, outer?: Node): void {
            if (n.kind === 'varRef' && parent) {
                const uses = reads.get(n.name) ?? [];
                uses.push({ ref: n, parent, outer });
                reads.set(n.name, uses);
                return;
            }
            if (n.kind === 'varDecl') {
                bind(n.name);
                decls.push(n);
            } else if ('varName' in n) bind(n.varName);
            else if ('targets' in n) n.targets.forEach(t => { if (t) bind(t.name); });
            else if (n.kind === 'lambda') n.params.forEach(p => bind(p.name));
            else if (n.kind === 'tryStmt' && n.catchVar) bind(n.catchVar);
            if (n.kind === 'returnStmt' && n.value) index.set(uncast(n.value), { forwarded: true });
            if (n.kind === 'compare' && (n.op === 'eq' || n.op === 'neq') && n.right.kind === 'nullLit'
                && n.left.kind === 'methodCall' && n.left.method === 'safeDict' && n.left.args.length === 2) index.set(n.left, { guarded: true });
            if (n.kind === 'assign' && n.target.kind === 'varRef') index.set(uncast(n.value), { assignedTo: n.target.name });
            if (n.kind === 'arrayDestructure') index.set(uncast(n.init), { destructured: true });
            switch (n.kind) {
            case 'ifStmt':
                visit(n.cond, n, parent);
                visitBlock(n.thenBody, n, parent);
                visitBlock(n.elseBody, n, parent);
                return;
            case 'forRange':
                visit(n.start, n, parent);
                visit(n.end, n, parent);
                visit(n.step, n, parent);
                visitBlock(n.body, n, parent);
                return;
            case 'forLoop':
                if (n.init) visit(n.init, n, parent);
                if (n.cond) visit(n.cond, n, parent);
                if (n.update) visit(n.update, n, parent);
                visitBlock(n.body, n, parent);
                return;
            case 'forOf':
                visit(n.iterable, n, parent);
                visitBlock(n.body, n, parent);
                return;
            case 'forIn':
                visit(n.object, n, parent);
                visitBlock(n.body, n, parent);
                return;
            case 'whileStmt':
                visit(n.cond, n, parent);
                visitBlock(n.body, n, parent);
                return;
            case 'switchStmt':
                visit(n.discr, n, parent);
                for (let i = 0; i < n.cases.length; i++) {
                    const c = n.cases[i];
                    if (c.test) visit(c.test, n, parent);
                    visitBlock(c.body, n, parent);
                }
                return;
            case 'tryStmt':
                visitBlock(n.tryBody, n, parent);
                visitBlock(n.catchBody, n, parent);
                visitBlock(n.finallyBody, n, parent);
                return;
            case 'blockStmt':
                visitBlock(n.body, n, parent);
                return;
            case 'lambda':
                for (let i = 0; i < n.params.length; i++) {
                    const def = n.params[i].defaultValue;
                    if (def) visit(def, n, parent);
                }
                if (Array.isArray(n.body)) visitBlock(n.body, n, parent);
                else visit(n.body, n, parent);
                return;
            default: {
                const prevP = curParent;
                const prevO = curOuter;
                curParent = n;
                curOuter = parent;
                forEachIRChild(n, visitChild);
                curParent = prevP;
                curOuter = prevO;
            }
            }
        }
        visitBlock(method.body);
        for (const decl of decls) {
            const uses = reads.get(decl.name);
            if (!uses?.length || shadows.has(decl.name)) continue;
            const init = decl.init && uncast(decl.init);
            const facts: StructUse = {};
            // A re-bound row remains typed only if every producer agrees.
            const writes: Call[] = [];
            const consumers = uses.filter(({ ref, parent: p }) => {
                if (p.kind !== 'assign' || p.target !== ref) return true;
                const source = p.value.kind === 'awaitExpr' ? p.value.expr : p.value;
                if (source.kind !== 'methodCall' || source.receiver.kind !== 'thisRef' || source.isImplicitApi) return true;
                if ((source.type.kind === 'promise') !== (p.value.kind === 'awaitExpr')) return true;
                writes.push(source);
                return false;
            });
            if (!consumers.length || (!init && !writes.length)) continue;
            if (writes.length) facts.writes = writes;
            if (consumers.every(({ parent: p, outer }) => p.kind === 'returnStmt' || (p.kind === 'cast' && outer?.kind === 'returnStmt'))) facts.forwarded = true;
            if (!methods.has('safeString') && tickerStore(consumers)) facts.tickerStore = true;
            if (!init || decl.isMutated || !decl.isConst || writes.length) {
                if (writes.length && (facts.forwarded || facts.tickerStore)) index.set(decl, facts);
                continue;
            }
            if (guarded.has(decl) && uses.length === 2) {
                facts.guarded = true;
                for (const { ref } of uses) if (index.get(ref)?.forwarded) index.set(ref, { guarded: true, forwarded: true });
            }
            if (init.kind === 'awaitExpr') {
                if (uses.every(boxedSink)) facts.boxed = true;
                // Base ParseOrders distinguishes []any from an order-id dictionary.
                if (!methods.has('parseOrders') && uses.every(({ ref, parent }) => parent.kind === 'methodCall'
                    && parent.receiver.kind === 'thisRef' && parent.method === 'parseOrders' && parent.args[0] === ref)) facts.orderRows = true;
                // A JSON list reader needs the nested lists projected along with their parent rows.
                if (!methods.has('safeList') && uses.some(({ parent }) => parent.kind === 'arrGet')
                    && uses.every(({ ref, parent, outer }) => parent.kind === 'arrLen'
                        || (parent.kind === 'arrGet' && parent.target === ref && outer?.kind === 'methodCall' && outer.receiver.kind === 'thisRef'
                            && outer.method === 'safeList' && outer.args[0] === parent))) facts.nestedLists = true;
                // Project snapshots once, only for indexed iteration into
                // dictionary locals. A slice used for a single row stays typed.
                if (uses.some(({ parent, outer }) => parent.kind === 'arrLen' && outer?.kind === 'forRange')
                    && uses.every(({ ref, parent: p, outer }) => p.kind === 'arrLen'
                        || (p.kind === 'arrGet' && p.target === ref && outer?.kind === 'varDecl' && outer.varType.kind === 'struct'))) facts.indexedRows = true;
                if (!methods.has('safeString') && !methods.has('safeDict') && uses.every(({ ref, parent: p }) => p.kind === 'methodCall' && p.args[0] === ref
                    && (structStringField(p, 'PredictionOutcome') || outcomeInfo(p)))) facts.outcomeFields = true;
                if (uses.some(({ ref, parent: p }) => p.kind === 'methodCall' && p.receiver.kind === 'thisRef'
                    && p.method === 'selectNetworkKeyFromNetworks' && p.args[2] === ref)) facts.networkTable = true;
            }
            if (Object.keys(facts).length) {
                index.set(decl, facts);
                index.set(init, facts);
            }
        }
    }
    return index.get(node);
}

function uncast(expr: IRExpr): IRExpr {
    return expr.kind === 'cast' ? expr.expr : expr;
}

// For `const row = safeDict(...); if (!present) throw ...; return row`
// a pointer retains presence until the guard, then the return can dereference.
function guardedReturn(decl: Decl, guard?: IRStmt, ret?: IRStmt): boolean {
    if (guard?.kind !== 'ifStmt' || guard.elseBody || guard.thenBody.length !== 1 || guard.thenBody[0].kind !== 'throwStmt'
        || ret?.kind !== 'returnStmt' || !ret.value || !decl.init) return false;
    const read = uncast(decl.init);
    const returned = uncast(ret.value);
    const test = guard.cond;
    return read.kind === 'methodCall' && read.method === 'safeDict' && read.args.length === 2 && read.receiver.kind === 'thisRef'
        && returned.kind === 'varRef' && returned.name === decl.name && test.kind === 'compare' && test.op === 'eq'
        && test.left.kind === 'varRef' && test.left.name === decl.name && test.right.kind === 'nullLit';
}

type Value = { code: string; goType: string };

// A channel uses the zero struct for undefined. A synchronous parser does
// not: only adapt receives, and only when their consumer needs a projection.
export function projectChannel(pkg: string, value: Value, toMap: string, target: 'any' | 'map[string]any'): Value {
    const adapter = target === 'any' ? 'StructBox' : 'StructResultMap';
    return { code: `${pkg}${adapter}(${value.code}, ${pkg}${toMap})`, goType: target };
}

interface ReadContext {
    ownMethods: ReadonlyMap<string, IRMethod>;
    currentRetGoType: string;
    pkgPrefix: string;
    lookupVarType(name: string): string | undefined;
    nextTmp(prefix: string): string;
    hoist(line: string): void;
}

// Select a single channel row rather than projecting the entire collection
// to untyped maps and rebuilding the row. For a presence test keep comma-ok:
// an existing zero row is not the same as an absent key.
export function structRead(ctx: ReadContext, call: Call, emit: (expr: IRExpr) => Value, converter: (row: string) => string | undefined): Value | undefined {
    const [obj, key, fallback] = call.args;
    if (obj?.kind !== 'varRef' || !key || call.args.length > 3 || call.isImplicitApi || ctx.ownMethods.has(call.method)
        || (fallback && fallback.kind !== 'nullLit' && (fallback.kind !== 'dictLit' || fallback.entries.length))) return;
    const collection = ctx.lookupVarType(obj.name);
    const slice = collection?.startsWith('[]');
    if (!collection || (!slice && !collection.startsWith('map[string]'))) return;
    const row = collection.slice(slice ? 2 : 'map[string]'.length);
    const toMap = converter(row);
    if (!toMap) return;
    const use = row === ctx.currentRetGoType ? structUse(ctx.ownMethods, call) : undefined;
    const direct = use?.forwarded;
    const goType = direct ? row : use?.guarded ? `*${row}` : 'map[string]any';
    const initial = !direct && fallback?.kind === 'dictLit' ? ' = map[string]any{}' : '';
    if (slice) {
        const variable = direct && key.kind === 'varRef' && ctx.lookupVarType(key.name) === 'int64';
        if ((!variable && (key.kind !== 'intLit' || key.value < 0)) || row !== ctx.currentRetGoType || (!direct && call.method !== 'safeDict')) return;
        const table = emit(obj).code;
        const result = ctx.nextTmp('row');
        const i = emit(key).code;
        const lookup = `${table}[${i}]`;
        // For a read-only projection select one row, not a list of maps.
        const selected = direct ? lookup : use?.guarded ? `&${lookup}` : `${ctx.pkgPrefix}${toMap}(${lookup})`;
        ctx.hoist(`var ${result} ${goType}${initial}`);
        const bounds = variable ? `${i} >= 0 && ${i} < int64(len(${table}))` : `len(${table}) > ${i}`;
        ctx.hoist(`if ${bounds} {`);
        ctx.hoist(`\t${result} = ${selected}`);
        ctx.hoist('}');
        return { code: result, goType };
    }
    if (!direct && !use?.guarded && (call.method !== 'safeDict' || row !== `${ctx.pkgPrefix}DepositAddress`)) return;
    const symbol = key.kind === 'dictGet' && key.target.kind === 'varRef' && ctx.lookupVarType(key.target.name) === 'map[string]any'
        && key.key.kind === 'strLit' && key.key.value === 'symbol' && !ctx.ownMethods.has('safeString');
    if (key.kind === 'varRef') {
        const type = ctx.lookupVarType(key.name);
        if (type !== 'string' && type !== '*string') return;
    } else if (!symbol && key.kind !== 'strLit' && !(key.kind === 'methodCall' && key.receiver.kind === 'thisRef' && key.method === 'safeString'
        && !ctx.ownMethods.has(key.method))) return;
    const table = emit(obj).code;
    const k = symbol ? { code: `this.SafeString(${emit(key.target).code}, "symbol")`, goType: '*string' } : emit(key);
    const nullable = k.goType === '*string';
    if (direct && !nullable) return { code: `${table}[${k.code}]`, goType: row };
    const result = ctx.nextTmp('row');
    ctx.hoist(`var ${result} ${goType}${initial}`);
    const pad = nullable ? '\t' : '';
    const ptr = nullable && key.kind !== 'varRef' ? ctx.nextTmp('key') : k.code;
    if (nullable) ctx.hoist(`if ${ptr !== k.code ? `${ptr} := ${k.code}; ` : ''}${ptr} != nil {`);
    const lookup = `${table}[${nullable ? '*' : ''}${ptr}]`;
    if (direct) ctx.hoist(`${pad}${result} = ${lookup}`);
    else {
        ctx.hoist(`${pad}if value, ok := ${lookup}; ok {`);
        ctx.hoist(`${pad}\t${result} = ${use?.guarded ? '&value' : `${ctx.pkgPrefix}${toMap}(value)`}`);
        ctx.hoist(`${pad}}`);
    }
    if (nullable) ctx.hoist('}');
    return { code: result, goType };
}