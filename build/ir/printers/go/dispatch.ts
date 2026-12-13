import type { IRExpr, IRMethod, IRStmt } from '../../types.js';

type Decl = Extract<IRStmt, { kind: 'varDecl' }>;
type Assign = Extract<IRStmt, { kind: 'assign' }>;
type Ref = Extract<IRExpr, { kind: 'varRef' }>;
type Call = Extract<IRExpr, { kind: 'dynamicCall' }>;
type Node = IRStmt | IRExpr;
type Signature = {
    isAsync: boolean;
    requiredCount: number;
    hasOptionalArgs: boolean;
    params: { goType: string }[];
};

// The nullable-key lookup itself handles k === undefined. Fold only a
// repeated local, never a repeated call or a different condition.
export function dispatchLookup(expr: IRExpr): { table: Ref; keys: IRExpr[] } | undefined {
    let e = expr;
    if (e.kind === 'ternary') {
        const cond = e.cond.kind === 'paren' ? e.cond.expr : e.cond;
        if (cond.kind !== 'compare' || cond.op !== 'eq' || cond.left.kind !== 'varRef' || cond.right.kind !== 'nullLit'
            || e.thenExpr.kind !== 'nullLit' || e.elseExpr.kind !== 'methodCall' || e.elseExpr.method !== 'safeValue'
            || e.elseExpr.args[1]?.kind !== 'varRef' || e.elseExpr.args[1].name !== cond.left.name) return undefined;
        e = e.elseExpr;
    }
    if (e.kind === 'dictGet' && e.target.kind === 'varRef') return { table: e.target, keys: [e.key] };
    if (e.kind !== 'methodCall' || e.receiver.kind !== 'thisRef' || e.args[0]?.kind !== 'varRef') return undefined;
    if ((e.method !== 'safeValue' || e.args.length !== 2) && (e.method !== 'safeValue2' || e.args.length !== 3)) return undefined;
    return { table: e.args[0], keys: e.args.slice(1) };
}

// Zero represents a missing key. Share the numbering across a method: a
// handler can be selected by more than one table, including a nested lookup.
export class GoDispatch {
    private readonly ids = new Map<string, number>();
    private readonly joinedDecls = new Set<Decl>();
    private indexed = false;
    readonly constants = new Map<IRExpr, number>();
    readonly calls = new Map<Call, Set<string>>();

    readonly guards = new Set<IRExpr>();
    readonly splits = new Map<Assign, Ref[]>();
    readonly aliases = new Map<Ref, string>();

    constructor(private readonly method: IRMethod, private readonly sigs: ReadonlyMap<string, Signature>, private readonly client: string) {}

    id(method: string): number {
        if (!this.ids.has(method)) this.ids.set(method, this.ids.size + 1);
        return this.ids.get(method)!;
    }

    accepts(name: string, count: number, message: string): boolean {
        const sig = this.sigs.get(name);
        return !!sig && !sig.isAsync && sig.requiredCount >= 2 && sig.requiredCount <= count
            && (sig.hasOptionalArgs || sig.requiredCount === count) && sig.params[0].goType === this.client
            && (sig.params[1].goType === message || sig.params[1].goType === 'any');
    }

    // GoLocals handles ordinary, lexically scoped single-table calls. For a
    // join, require unique bindings and prove all sources and consumers as a
    // unit. Never turn a method value passed to a subscription into an ID.
    joined(decl: Decl): boolean {
        if (!this.indexed) {
            this.indexed = true;
            this.indexJoins();
        }
        return this.joinedDecls.has(decl);
    }

    private references() {
        const decls = new Map<string, Decl>();
        const blocked = new Set(this.method.params.map(p => p.name));
        const refs = new Map<string, Ref[]>();
        const parents = new Map<Node, Node>();
        const callees = new Set<string>();
        let lambdaDepth = 0;
        const visit = (node: Node, parent?: Node): void => {
            if (parent) parents.set(node, parent);
            if (node.kind === 'varDecl') {
                if (decls.has(node.name) || (parent?.kind === 'forLoop' && parent.init === node)) blocked.add(node.name);
                decls.set(node.name, node);
            } else if (node.kind === 'varRef') {
                if (lambdaDepth) blocked.add(node.name);
                if (!refs.has(node.name)) refs.set(node.name, []);
                refs.get(node.name)!.push(node);
            } else if (node.kind === 'dynamicCall' && node.callee.kind === 'varRef') {
                callees.add(node.callee.name);
            } else if (node.kind === 'lambda') {
                lambdaDepth++;
                node.params.forEach(p => blocked.add(p.name));
            } else if ('targets' in node) {
                for (const t of node.targets) if (t) blocked.add(t.name);
            } else if ('varName' in node) {
                blocked.add(node.varName);
            } else if (node.kind === 'tryStmt' && node.catchVar) {
                blocked.add(node.catchVar);
            }

            // Descend through expression/statement children, not spans, types
            // or resolved signatures. Entries, elements and cases wrap nodes.
            for (const child of Object.values(node) as unknown[]) {
                if (child && typeof child === 'object' && 'kind' in child && 'type' in child) visit(child as IRExpr, node);
            }
            if ('args' in node) node.args.forEach(arg => visit(arg, node));
            if (node.kind === 'dictLit') node.entries.forEach(e => { visit(e.key, node); visit(e.value, node); });
            if (node.kind === 'arrayLit') node.elements.forEach(e => visit(e.expr, node));
            if (node.kind === 'forLoop' && node.init) visit(node.init, node);
            if ('body' in node && Array.isArray(node.body)) node.body.forEach(s => visit(s, node));
            if (node.kind === 'lambda') lambdaDepth--;
            if (node.kind === 'ifStmt') {
                node.thenBody.forEach(s => visit(s, node));
                node.elseBody?.forEach(s => visit(s, node));
            }
            if (node.kind === 'tryStmt') {
                node.tryBody.forEach(s => visit(s, node));
                node.catchBody?.forEach(s => visit(s, node));
                node.finallyBody?.forEach(s => visit(s, node));
            }
            if (node.kind === 'switchStmt') for (const c of node.cases) {
                if (c.test) visit(c.test, node);
                c.body.forEach(s => visit(s, node));
            }
        };
        this.method.body.forEach(s => visit(s));
        return { decls, blocked, refs, parents, callees };
    }

    private indexJoins(): void {
        const { decls, blocked, refs, parents, callees } = this.references();
        for (const name of callees) {
            const decl = decls.get(name);
            if (!decl || blocked.has(name)) continue;
            const tables = new Set<Decl>();
            const reads = new Set<IRExpr>();
            const constants = new Map<IRExpr, string | undefined>();
            const collect = (e: IRExpr): boolean => {
                if (e.kind === 'nullLit') {
                    constants.set(e, undefined);
                    return true;
                }
                if (e.kind === 'propGet' && e.isMethodRef && e.target.kind === 'thisRef') {
                    constants.set(e, e.prop);
                    return true;
                }
                if (e.kind === 'ternary') return collect(e.thenExpr) && collect(e.elseExpr);
                const lookup = dispatchLookup(e);
                if (!lookup || blocked.has(lookup.table.name) || !lookup.keys.every(({ type }) =>
                    type.kind === 'string' || (type.kind === 'nullable' && type.inner.kind === 'string'))) return false;
                const table = decls.get(lookup.table.name);
                if (!table?.isConst || table.init?.kind !== 'dictLit' || !table.init.entries.length) return false;
                reads.add(lookup.table);
                if (tables.has(table)) return true;
                tables.add(table);
                return table.init.entries.every(entry => !entry.spread && entry.key.kind === 'strLit' && collect(entry.value));
            };

            let uses = refs.get(name)!;
            let split: Assign | undefined;
            if (decl.init && !collect(decl.init)) {
                // A top-level unconditional assignment kills a previous dynamic
                // callback. Give the suffix a separate Go local, never retype
                // the callback or assignments in conditional branches.
                if (!dispatchLookup(decl.init) || !this.method.body.includes(decl) || tables.size) continue;
                const index = uses.findIndex(ref => {
                    const s = parents.get(ref);
                    return s?.kind === 'assign' && s.target === ref && this.method.body.includes(s);
                });
                if (index < 0 || !uses.slice(0, index).some(ref => parents.get(ref)?.kind === 'dynamicCall')) continue;
                split = parents.get(uses[index]) as Assign;
                uses = uses.slice(index);
            }
            const calls: Call[] = [];
            const guards: IRExpr[] = [];
            if (!uses.every(ref => {
                const p = parents.get(ref);
                if (p?.kind === 'assign' && p.target === ref) return collect(p.value);
                if (p?.kind === 'compare' && (p.op === 'eq' || p.op === 'neq') && (p.left === ref ? p.right : p.left).kind === 'nullLit') {
                    guards.push(p);
                    return true;
                }
                if (p?.kind !== 'dynamicCall' || p.callee !== ref || parents.get(p)?.kind !== 'exprStmt'
                    || (p.args.length !== 2 && p.args.length !== 3) || !p.args.every(a => a.kind === 'varRef')) return false;
                calls.push(p);
                return true;
            }) || !calls.length || !tables.size) continue;
            if (![...tables].every(t => refs.get(t.name)!.every(ref => {
                const p = parents.get(ref);
                return reads.has(ref) || ((p?.kind === 'dictKeys' || p?.kind === 'dictHasKey') && p.target === ref);
            }))) continue;
            const names = new Set([...constants.values()].filter((n): n is string => !!n));
            if (!names.size || !calls.every(call => {
                const [client, message] = call.args;
                const type = message.type.kind === 'array' ? '[]any' : 'map[string]any';
                return client.type.kind === 'class' && client.type.name === 'Client'
                    && (message.type.kind === 'dict' || message.type.kind === 'array' || message.type.kind === 'union')
                    && [...names].every(n => this.accepts(n, call.args.length, type));
            })) continue;
            for (const t of tables) this.joinedDecls.add(t);
            for (const [e, n] of constants) this.constants.set(e, n ? this.id(n) : 0);
            for (const call of calls) this.calls.set(call, names);
            for (const guard of guards) this.guards.add(guard);
            if (split) this.splits.set(split, uses);
            else this.joinedDecls.add(decl);
        }
    }
}