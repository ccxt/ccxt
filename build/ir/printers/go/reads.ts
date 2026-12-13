import type { IRExpr, IRMethod, IRStmt } from '../../types.js';

type Decl = Extract<IRStmt, { kind: 'varDecl' }>;
type ReadUse = {
    emptyAsNil?: boolean; decl?: Decl; assignedTo?: string; returned?: boolean; boxed?: boolean;
    joined?: boolean; membership?: boolean; concatReturn?: boolean; mapRows?: boolean; callerBag?: boolean;
};
const usages = new WeakMap<ReadonlyMap<string, IRMethod>, WeakMap<IRExpr, ReadUse>>();

// A nil collection and a fresh empty literal agree on length, lookups and
// safe reads, but not on presence, writes, serialization or escaping calls.
function insensitive(methods: ReadonlyMap<string, IRMethod>, ref: IRExpr, parent?: IRExpr | IRStmt): boolean {
    if (!parent) return false;
    switch (parent.kind) {
    case 'arrLen': case 'dictLen': case 'arrGet': case 'dictHasKey': case 'dictKeys': case 'dictValues':
        return parent.target === ref;
    case 'methodCall':
        if (parent.receiver.kind !== 'thisRef' || methods.has(parent.method)) return false;
        if (parent.args[0] === ref && /^safe(?:Dict|List|String(?:Lower|Upper)?|Integer|Number|Float|Timestamp|Bool|Value)[2N]?$/.test(parent.method)) return true;
        // These base parsers iterate their input into a fresh result; an
        // exchange override or a helper like ArrayConcat has no such proof.
        if (parent.calleeSig?.declaringClass !== 'BaseExchange') return false;
        if (parent.method === 'handleDeltas') return parent.args[1] === ref;
        return parent.args[0] === ref && /^parse(?:Orders|Trades|WsTrades|Transactions|Accounts|Positions)$/.test(parent.method);
    default:
        return false;
    }
}

// Index the IR once per module. Same-name bindings in sibling scopes can
// veto an optimization, never enable one: every use must be insensitive.
export function collectionReadUse(methods: ReadonlyMap<string, IRMethod>, call: IRExpr): ReadUse | undefined {
    const cached = usages.get(methods);
    if (cached) return cached.get(call);
    const index = new WeakMap<IRExpr, ReadUse>();
    usages.set(methods, index);
    for (const method of methods.values()) {
        const declarations: Decl[] = [];
        const observed = new Set<string>();
        const lists: Decl[] = [];
        const uses = new Map<string, (IRExpr | IRStmt)[]>();
        const mapReads = new Set<IRExpr>();
        const returned = new Set<IRExpr>();
        const readers: Extract<IRExpr, { kind: 'methodCall' }>[] = [];
        const sources = new Map<string, IRExpr[]>();
        const bags = new Set(method.params.filter(p => p.type.kind === 'dict' && (p.isOptional || p.defaultValue)).map(p => p.name));
        function source(name: string, value: IRExpr): void {
            const values = sources.get(name) ?? [];
            values.push(value);
            sources.set(name, values);
        }
        // A copy, a nested options dictionary or an omit/extend result may
        // still hold native Go slices. A name collision can only widen a read.
        function fromBag(value: IRExpr, seen: Set<string>): boolean {
            switch (value.kind) {
            case 'varRef':
                if (bags.has(value.name) || /params|options?$|^query$|subscription/i.test(value.name)) return true;
                if (seen.has(value.name)) return false;
                seen.add(value.name);
                return sources.get(value.name)?.some(v => fromBag(v, seen)) ?? false;
            case 'cast': case 'paren': return fromBag(value.expr, seen);
            case 'propGet': return value.prop === 'options' || value.prop === 'subscriptions' || fromBag(value.target, seen);
            case 'dictGet': case 'arrGet': return fromBag(value.target, seen);
            case 'ternary': return fromBag(value.thenExpr, seen) || fromBag(value.elseExpr, seen);
            case 'methodCall':
                if (value.receiver.kind !== 'thisRef' || methods.has(value.method)) return false;
                if (value.method === 'extend' || value.method === 'deepExtend') return value.args.some(a => fromBag(a, seen));
                return /^(?:omit(?:Dict)?|safe(?:Dict|List|Value)[2N]?)$/.test(value.method) && !!value.args[0] && fromBag(value.args[0], seen);
            default: return false;
            }
        }
        function visit(node: unknown, parent?: IRExpr | IRStmt): void {
            if (!node || typeof node !== 'object') return;
            if (Array.isArray(node)) {
                for (const item of node) visit(item, parent);
                return;
            }
            const n = node as IRExpr | IRStmt;
            if (n.kind === 'varRef') {
                if (!insensitive(methods, n, parent)) observed.add(n.name);
                if (parent) {
                    const refs = uses.get(n.name) ?? [];
                    refs.push(parent);
                    uses.set(n.name, refs);
                }
                return;
            }
            if (n.kind === 'returnStmt' && n.value) returned.add(n.value);
            if (n.kind === 'varDecl' && n.init) source(n.name, n.init);
            if (n.kind === 'assign' && n.target.kind === 'varRef') source(n.target.name, n.value);
            if (n.kind === 'arrGet' && (parent?.kind === 'varDecl' && parent.varType.kind === 'dict'
                || parent?.kind === 'dictGet' && parent.target === n)) mapReads.add(n);
            if (n.kind === 'varDecl' && n.isConst && !n.isMutated && n.init && (n.init.kind === 'arrayLit'
                || n.init.kind === 'awaitExpr' && n.init.expr.kind === 'promiseAll'
                || n.init.kind === 'methodCall' && n.init.receiver.kind === 'thisRef' && n.init.method === 'marketCodes')) lists.push(n);
            if (n.kind === 'methodCall' && n.receiver.kind === 'thisRef' && /^safe(?:Dict|List)[2N]?$/.test(n.method)) {
                if (n.method !== 'safeDict' && n.method !== 'safeDict2') readers.push(n);
                if (parent?.kind === 'varDecl') declarations.push(parent);
                else if (parent?.kind === 'assign' && parent.target.kind === 'varRef') index.set(n, { assignedTo: parent.target.name });
                else if (parent?.kind === 'returnStmt') index.set(n, { returned: true });
                else if (parent?.kind === 'arrayLit' || parent?.kind === 'dictLit' || parent?.kind === 'arrPush' || parent?.kind === 'dictSet') {
                    // Payloads put the result straight into an interface. A typed
                    // nil there would no longer compare equal to nil.
                    index.set(n, { boxed: true });
                }
            }
            for (const [k, child] of Object.entries(node)) {
                if (k !== 'type' && k !== 'varType' && k !== 'calleeSig' && k !== 'span' && k !== 'comments') visit(child, n.kind ? n : parent);
            }
        }
        visit(method.body);
        for (const decl of lists) {
            const refs = uses.get(decl.name);
            if (!refs?.length) continue;
            const init = decl.init!;
            if (init.kind === 'arrayLit' && refs.every(p => p.kind === 'arrJoin' || p.kind === 'arrLen')) {
                index.set(init, { joined: true });
            } else if (init.kind === 'methodCall' && !methods.has('inArray') && refs.every(p =>
                (p.kind === 'compare' && (p.left.kind === 'nullLit' || p.right.kind === 'nullLit'))
                || (p.kind === 'methodCall' && p.receiver.kind === 'thisRef' && p.method === 'inArray'
                    && p.args[1]?.kind === 'varRef' && p.args[1].name === decl.name))) {
                index.set(init, { membership: true });
            } else if (init.kind === 'awaitExpr' && !methods.has('arraysConcat') && refs.every(p => p.kind === 'methodCall'
                && p.receiver.kind === 'thisRef' && p.method === 'arraysConcat' && p.args.length === 1 && returned.has(p))) {
                index.set(init.expr, { concatReturn: true });
            }
        }
        for (const decl of declarations) {
            // A map-row projection preserves positions, not arbitrary values.
            // Only admit immutable lists whose elements are always viewed as
            // dictionaries. Aliases, tuple reads and escaping lists stay raw.
            const refs = uses.get(decl.name);
            const mapRows = decl.isConst && !decl.isMutated && refs?.some(p => p.kind === 'arrGet' && mapReads.has(p))
                && refs.every(p => p.kind === 'arrLen' || p.kind === 'arrGet' && mapReads.has(p) && p.target.kind === 'varRef' && p.target.name === decl.name);
            index.set(decl.init!, {
                decl,
                mapRows,
                emptyAsNil: decl.isConst && !decl.isMutated && !observed.has(decl.name),
            });
        }
        for (const read of readers) {
            if (read.args[0] && fromBag(read.args[0], new Set())) index.set(read, { ...index.get(read), callerBag: true });
        }
    }
    return index.get(call);
}
