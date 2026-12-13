import type { IRExpr, IRMethod, IRStmt } from '../../types.js';

type Decl = Extract<IRStmt, { kind: 'varDecl' }>;
type ReadUse = { emptyAsNil?: boolean; decl?: Decl; assignedTo?: string; returned?: boolean; boxed?: boolean };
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
        function visit(node: unknown, parent?: IRExpr | IRStmt): void {
            if (!node || typeof node !== 'object') return;
            if (Array.isArray(node)) {
                for (const item of node) visit(item, parent);
                return;
            }
            const n = node as IRExpr | IRStmt;
            if (n.kind === 'varRef') {
                if (!insensitive(methods, n, parent)) observed.add(n.name);
                return;
            }
            if (n.kind === 'methodCall' && n.receiver.kind === 'thisRef' && /^safe(?:Dict|List)[2N]?$/.test(n.method)) {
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
        for (const decl of declarations) {
            index.set(decl.init!, {
                decl,
                emptyAsNil: decl.isConst && !decl.isMutated && !observed.has(decl.name),
            });
        }
    }
    return index.get(call);
}
