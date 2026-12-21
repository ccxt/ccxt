import type { IRExpr, IRMethod, IRStmt } from '../../types.js';
import { forEachIRChild, type IRNode } from '../../walk.js';

type Decl = Extract<IRStmt, { kind: 'varDecl' }>;
type ReadUse = {
    emptyAsNil?: boolean; decl?: Decl; assignedTo?: string; returned?: boolean; boxed?: boolean;
    joined?: boolean; membership?: boolean; concatReturn?: boolean; mapRows?: boolean; callerBag?: boolean; decoded?: boolean;
    readOnlyList?: boolean; indexed?: boolean; dictElements?: boolean;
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
        const wsMessage = /^handle/.test(method.name)
            && method.params[0]?.type.kind === 'class' && method.params[0].type.name === 'Client'
            && method.params[1]?.type.kind === 'dict' && method.params[1].name === 'message'
            ? method.params[1].name : undefined;
        const unknownSources = new Set(method.params.map(p => p.name).filter(n => n !== wsMessage));
        const mutated = new Set<string>();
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
                if (bags.has(value.name) || /params|options?$|^query$|subscription/i.test(value.name)
                    && !sources.get(value.name)?.every(v => v.kind === 'methodCall' && (v.method === 'safeDict' || v.method === 'safeList')
                        && v.args[0]?.kind === 'varRef' && method.params[1]?.name === v.args[0].name
                        && method.params[0]?.type.kind === 'class' && method.params[0].type.name === 'Client')) return true;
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
        // A Promise.all result is decoded only when all tasks, including
        // conditional pushes, come from implicit endpoints.
        function endpointTask(value: IRExpr, seen: Set<string>, batch: boolean): boolean {
            if (value.kind === 'varRef') {
                if (seen.has(value.name) || unknownSources.has(value.name)) return false;
                const next = new Set(seen).add(value.name);
                return !!sources.get(value.name)?.every(v => endpointTask(v, next, batch)) && (!batch || !!uses.get(value.name)?.every(p =>
                    p.kind === 'promiseAll' || p.kind === 'arrPush' && p.target.kind === 'varRef' && p.target.name === value.name && endpointTask(p.item, next, false)));
            }
            if (batch) return value.kind === 'arrayLit' && value.elements.every(el => !el.spread && endpointTask(el.expr, seen, false));
            return value.kind === 'methodCall' && value.isImplicitApi === true;
        }
        // JSON arrays decode to []any. Every producer, including fallback
        // dictionaries and writes from sibling scopes, must agree.
        function decoded(value: IRExpr, seen: Set<string>): boolean {
            switch (value.kind) {
            case 'varRef': {
                if (seen.has(value.name) || unknownSources.has(value.name) || mutated.has(value.name)) return false;
                if (value.name === wsMessage) return true;
                const writes = sources.get(value.name);
                return !!writes && writes.every(v => decoded(v, new Set(seen).add(value.name)));
            }
            case 'nullLit': case 'jsonParse': return true;
            case 'dictLit': return value.entries.length === 0;
            case 'arrayLit': return value.elements.length === 0;
            case 'cast': case 'paren': return decoded(value.expr, seen);
            case 'dictGet': case 'arrGet': return decoded(value.target, seen);
            case 'awaitExpr': return value.expr.kind === 'promiseAll' ? endpointTask(value.expr.arg, seen, true)
                : value.expr.kind === 'methodCall' && value.expr.isImplicitApi === true;
            case 'methodCall':
                return value.receiver.kind === 'thisRef' && !methods.has(value.method) && /^safe(?:Dict|List|Value)$/.test(value.method)
                    && !!value.args[0] && decoded(value.args[0], seen) && (!value.args[2] || decoded(value.args[2], seen));
            default: return false;
            }
        }
        let curParent: IRNode | undefined;
        const visit = (n: IRNode): void => {
            const parent = curParent;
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
            if ('varName' in n) unknownSources.add(n.varName);
            if (n.kind === 'tryStmt' && n.catchVar) unknownSources.add(n.catchVar);
            if (n.kind === 'lambda') for (const param of n.params) unknownSources.add(param.name);
            if (n.kind === 'dictSet' || n.kind === 'arrSet' || n.kind === 'propSet' || n.kind === 'arrPush') {
                let base = n.target;
                while (base.kind === 'dictGet' || base.kind === 'arrGet') base = base.target;
                if (base.kind === 'varRef') mutated.add(base.name);
            }
            if (n.kind === 'varDecl' && n.init) source(n.name, n.init);
            if (n.kind === 'arrayDestructure' || n.kind === 'objectDestructure') {
                for (const target of n.targets) if (target) {
                    if (n.kind === 'arrayDestructure' && n.init.kind === 'awaitExpr' && n.init.expr.kind === 'promiseAll') source(target.name, n.init);
                    else unknownSources.add(target.name);
                }
            }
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
            const prevParent = curParent;
            curParent = n;
            forEachIRChild(n, visit);
            curParent = prevParent;
        };
        for (let i = 0; i < method.body.length; i++) visit(method.body[i]);
        // A write through an alias also invalidates its source's wire shape.
        for (const name of mutated) for (let value of sources.get(name) ?? []) {
            while (value.kind === 'cast' || value.kind === 'paren') value = value.expr;
            if (value.kind === 'varRef') mutated.add(value.name);
        }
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
            const dictElements = decl.isConst && !decl.isMutated && refs?.some(p => p.kind === 'methodCall' && p.method === 'safeDict')
                && refs.every(p => p.kind === 'arrLen' || p.kind === 'compare' && (p.left.kind === 'nullLit' || p.right.kind === 'nullLit')
                    || p.kind === 'methodCall' && p.method === 'safeDict' && p.receiver.kind === 'thisRef' && !methods.has(p.method)
                        && p.args[0]?.kind === 'varRef' && p.args[0].name === decl.name && p.args[1]?.type.kind === 'int');
            const readOnlyList = decl.isConst && !decl.isMutated && refs?.every(p =>
                p.kind === 'arrLen' || p.kind === 'arrGet' || p.kind === 'dictSet' || p.kind === 'dictLit'
                || p.kind === 'assign' && p.value.kind === 'varRef' && p.value.name === decl.name && p.target.type.kind === 'array' && p.target.type.elem.kind === 'string'
                || p.kind === 'compare' && (p.left.kind === 'nullLit' || p.right.kind === 'nullLit')
                || p.kind === 'methodCall' && p.receiver.kind === 'thisRef' && !methods.has(p.method)
                    && /^(?:safeString|safeInteger|safeNumber|inArray|arrayConcat|marketIds|safeList|json)$/.test(p.method));
            index.set(decl.init!, {
                decl,
                mapRows,
                dictElements,
                readOnlyList,
                membership: readOnlyList && refs?.every(p => p.kind === 'methodCall' && p.method === 'inArray'
                    && p.args[1]?.kind === 'varRef' && p.args[1].name === decl.name && p.args[0].type.kind === 'string'),
                indexed: refs?.some(p => p.kind === 'arrLen' || p.kind === 'arrGet'),
                emptyAsNil: decl.isConst && !decl.isMutated && !observed.has(decl.name),
            });
        }
        for (const read of readers) {
            if (!read.args[0]) continue;
            if (fromBag(read.args[0], new Set())) index.set(read, { ...index.get(read), callerBag: true });
            else if ((read.method === 'safeList2' || index.get(read)?.mapRows) && decoded(read.args[0], new Set())) {
                index.set(read, { ...index.get(read), decoded: true });
            }
        }
    }
    return index.get(call);
}
