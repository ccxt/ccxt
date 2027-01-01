import type { IRExpr, IRMethod, IRStmt, IRType } from '../../types.js';
import { forEachIRChild } from '../../walk.js';

type Decl = Extract<IRStmt, { kind: 'varDecl' }>;
type Slot = NonNullable<Extract<IRStmt, { kind: 'arrayDestructure' }>['targets'][number]>;
type Call = Extract<IRExpr, { kind: 'methodCall' }>;
type Ref = Extract<IRExpr, { kind: 'varRef' }>;
type Use = { ref: Ref; parent: IRStmt | IRExpr };
type Write = { expr: IRExpr; slot?: number };
interface Binding {
    init?: IRExpr;
    reads: Use[];
    writes: Write[];
    nullChecked?: boolean;
    presenceBit?: boolean;
    shapeChecked?: boolean;
    guardedListCopy?: boolean;
    unsupported?: boolean;
}

interface LocalContext {
    currentRetGoType: string;
    q(type: string): string;
    lookupVarType(name: string): string | undefined;
    irTypeToGo(type: IRType, opts: { structAsMap: boolean }): string;
    localCallType(call: Call, slot?: number): string | undefined;
}

const dict = 'map[string]any';
const list = '[]any';
const wsUrlConsumers = new Set(['watch', 'watchMultiple', 'client', 'implodeHostname', 'waitForPendingUnsubscribe', 'subscriptionExistsForHash']);
// filterByArray and filterByArrayTickers also accept dictionaries. A call to
// one of those alone does not establish that the received value is a list.
const filterInputs = new Set([
    'filterBySinceLimit', 'filterBySymbolSinceLimit', 'filterBySymbolsSinceLimit', 'filterByCurrencySinceLimit',
    'filterByValueSinceLimit', 'filterByOutcomeSinceLimit', 'filterByOutcomesSinceLimit', 'filterByArrayPositions',
]);
const safeReaders = new Set([
    'safeDict', 'safeList', 'safeString', 'safeStringLower', 'safeStringUpper', 'safeStringList', 'safeInteger',
    'safeBool', 'safeFloat', 'safeNumber', 'safeTimestamp', 'safeValue',
].flatMap(name => [name, name + '2', name + 'N']));
const dictConsumers = new Set(['extend', 'deepExtend', 'parseOrder', 'parseWsPosition', 'parseBorrowRate', 'parseSwapMarket', 'parseWSSwapOrder', 'parseMarket', 'ibkrBalanceCode', 'cleanCache', 'throwBroadlyMatchedException']);
const lighterSigners = new Set([
    'lighterSignCreateGroupedOrders', 'lighterSignCreateOrder', 'lighterSignCancelOrder', 'lighterSignWithdraw',
    'lighterSignCreateSubAccount', 'lighterSignCancelAllOrders', 'lighterSignModifyOrder', 'lighterSignTransfer',
    'lighterSignUpdateLeverage', 'lighterSignUpdateMargin', 'lighterSignApproveIntegrator', 'lighterSignChangePubkey',
]);

// lighter_exchange.go builds these heterogeneous slices from TxInfo.GetTxType(),
// GetTxInfo() and, for the L1 methods, GetL1SignatureBody(). The IR normalizes
// exchange-specific base declarations to Exchange.
function signerSlot(e: IRExpr, slot: number): string | undefined {
    const call = e.kind === 'awaitExpr' ? e.expr : e;
    if (call.kind !== 'methodCall' || call.receiver.kind !== 'thisRef') return undefined;
    const owner = call.calleeSig?.declaringClass;
    if ((owner === 'Exchange' || owner === 'LighterExchange') && lighterSigners.has(call.method)) {
        if (slot === 2 && (call.method === 'lighterSignApproveIntegrator' || call.method === 'lighterSignChangePubkey')) return 'string';
    } else if (!call.calleeSig || !['signAndCreateOrder', 'signAndCancelOrder', 'signAndCancelAllOrders'].includes(call.method)) {
        return undefined;
    }
    return ['uint8', 'string'][slot];
}

function isThisCall(e: IRExpr, name: string): e is Call {
    return e.kind === 'methodCall' && e.receiver.kind === 'thisRef' && e.method === name;
}

function isNilTest({ ref, parent }: Use): boolean {
    return parent.kind === 'compare' && (parent.op === 'eq' || parent.op === 'neq')
        && (parent.left === ref ? parent.right : parent.left).kind === 'nullLit';
}

function isReceiver({ ref, parent }: Use, name: string): boolean {
    return parent.kind === 'methodCall' && parent.receiver === ref && parent.method === name;
}

// Analyse only when an erased declaration needs it. Index by declaration, not
// spelling: sibling blocks often bind e.g. `response` to different shapes.
export class GoLocals {
    private readonly bindings = new Map<Decl | Slot, Binding>();
    private readonly refs = new Map<Ref, Binding>();
    private readonly scopes: Map<string, Binding | undefined>[] = [];
    private readonly guards = new Set<IRExpr>();
    readonly standaloneCalls = new Set<IRExpr>();
    private readonly initializers = new Map<IRExpr, Binding>();
    private readonly indexedUses = new WeakMap<IRExpr, IRExpr | IRStmt>();
    private readonly shapeTargets: IRExpr[] = [];
    private readonly guardedStrings = new WeakMap<IRExpr, IRExpr>();
    private readonly copiedChecks = new WeakSet<IRExpr>();
    readonly stringViews = new WeakMap<IRExpr, string>();
    readonly sharedFlags = new WeakMap<IRExpr, string>();
    private readonly guardedSlices = new WeakMap<IRExpr, IRExpr>();
    private readonly sliceViews = new WeakMap<IRExpr, string>();
    private readonly shapeValues = new WeakSet<IRExpr>();
    private readonly firstSlots = new WeakMap<IRExpr, Binding>();
    private readonly projected = new Map<IRExpr, { ref: Ref; presence: boolean }>();

    private readonly parameters = new Map<string, Binding>();
    private readonly blockBindings = new Map<IRStmt[], Binding>();
    private readonly listReaders = new WeakSet<IRExpr>();
    readonly endpointViews = new WeakMap<IRExpr, string>();
    private readonly frameFallbacks = new Map<Binding, Ref>();

    // Intermediate dictionary reads may project a frame; the escaping choice still needs the original array.
    frameChoice(decl: Decl, expr: Extract<IRExpr, { kind: 'ternary' }>): typeof expr {
        const b = this.bindings.get(decl);
        const alt = expr.elseExpr;
        if (!b?.shapeChecked || b.unsupported || b.writes.length || alt.kind !== 'varRef' || !decl.isConst) return expr;
        const source = this.refs.get(alt);
        if (!source || source.unsupported || source.writes.length) return expr;
        const pick = expr.thenExpr;
        const root = this.frameFallbacks.get(source);
        if (!root && !(source === this.parameters.get(alt.name) && isThisCall(pick, 'safeDict')
            && pick.args[0]?.kind === 'varRef' && this.refs.get(pick.args[0]) === source
            && pick.args[2]?.kind === 'varRef' && this.refs.get(pick.args[2]) === source)) return expr;
        if (root && (pick.kind !== 'varRef' || pick.type.kind !== 'dict')) return expr;
        if (b.reads.some(u => u.parent.kind === 'ternary') && b.reads.every(({ parent: p, ref }) =>
            (p.kind === 'methodCall' && isThisCall(p, 'safeDict') && p.args[0] === ref && p.args[1]?.kind === 'strLit')
            || (p.kind === 'ternary' && p.elseExpr === ref && p.thenExpr.kind === 'varRef' && p.thenExpr.type.kind === 'dict' && this.initializers.has(p)))) {
            this.frameFallbacks.set(b, root ?? alt);
            return { ...expr, type: { kind: 'dict', value: { kind: 'any' } } };
        }
        if (!root) return expr;
        const cond: IRExpr = { kind: 'typeCheck', check: 'isNull', target: alt, negated: true, type: { kind: 'bool' } };
        return { ...expr, type: { kind: 'any' }, elseExpr: { kind: 'ternary', cond, thenExpr: alt, elseExpr: root, type: { kind: 'any' } } };
    }

    // A polymorphic endpoint needs both its typed projection and the original wire value.
    endpointLocal(decl: Decl): string | undefined {
        const b = this.bindings.get(decl);
        if (!b?.shapeChecked || b.unsupported || !b.writes.length || !b.reads.length) return undefined;
        const calls = b.writes.filter(w => w.slot === undefined && w.expr.kind === 'awaitExpr' && w.expr.expr.kind === 'methodCall' && w.expr.expr.isImplicitApi);
        if (!calls.length) return undefined;
        const type = this.writeType(calls[0]);
        if ((type !== dict && type !== list) || !calls.every(w => this.writeType(w) === type)) return undefined;
        const wrapped = b.writes.filter(w => !calls.includes(w));
        if (wrapped.length && !(type === list && wrapped.length === 1 && wrapped[0].expr.kind === 'arrayLit'
            && wrapped[0].expr.elements.length === 1 && b.reads.some(u => u.parent === wrapped[0].expr))) return undefined;
        if (type === list && (!wrapped.length || !b.reads.every(u => u.parent.kind === 'typeCheck' && u.parent.check === 'isArray'
            || u.parent === wrapped[0].expr || u.parent.kind === 'varDecl' && u.parent.varType.kind === 'array'))) return undefined;
        if (type === dict && !b.reads.every(({ parent: p, ref }) => p.kind === 'varDecl' || p.kind === 'typeCheck' && p.check === 'isArray'
            || p.kind === 'assign' && p.target.type.kind === 'array' || p.kind === 'methodCall' && isThisCall(p, 'safeList') && p.args[0] === ref && p.args[1]?.kind === 'strLit')) return undefined;
        for (const { parent, ref } of b.reads) {
            const projected = type === list ? parent !== wrapped[0].expr : parent.kind === 'methodCall';
            this.endpointViews.set(ref, projected ? type : 'any');
        }
        return this.ctx.q('EndpointResult') + `[${type}]`;
    }

    constructor(private readonly ctx: LocalContext, private readonly method: IRMethod) {
        // Include parameter defaults, which can read an earlier argument. A
        // write requires a binding but does not count as a read in Go.
        this.scopes.push(this.parameters);
        for (const param of method.params) {
            if (param.defaultValue) this.expr(param.defaultValue, param.defaultValue);
            this.parameters.set(param.name, { reads: [], writes: [] });
        }
        this.block(method.body);
        this.scopes.pop();
        // Inspect the complete set of writes, including those after a guard
        // in a loop. A TS cast or fallback alias does not change a JSON value.
        for (const target of this.shapeTargets) this.traceShape(target);
    }

    copiesString(check: IRExpr): boolean {
        return this.copiedChecks.has(check);
    }

    stringView(ref: Ref): string | undefined {
        const check = this.guardedStrings.get(ref);
        const binding = this.refs.get(ref);
        return check && binding && !binding.unsupported && !binding.writes.length ? this.stringViews.get(check) : undefined;
    }

    // Market classification is stable across a request. Share repeated reads only on an unwritten market binding.
    marketFlags(decl: Decl): Map<string, Call[]> {
        const fields = new Map<string, Call[]>();
        const b = this.bindings.get(decl);
        if (!decl.isConst || !decl.init || !isThisCall(decl.init, 'market') || !b || b.unsupported || b.writes.length) return fields;
        for (const { ref, parent: p } of b.reads) {
            if ((p.kind === 'dictSet' || p.kind === 'propSet') && p.target === ref) return new Map();
            if (p.kind !== 'methodCall' || !isThisCall(p, 'safeBool') || p.args[0] !== ref || p.args.length !== 3
                || p.args[1].kind !== 'strLit' || p.args[2].kind !== 'boolLit' || p.args[2].value
                || !['spot', 'swap', 'linear', 'inverse', 'future', 'option', 'contract', 'stock'].includes(p.args[1].value)) continue;
            const key = p.args[1].value;
            const calls = fields.get(key) ?? [];
            calls.push(p);
            fields.set(key, calls);
        }
        return fields;
    }

    recordSliceView(check: IRExpr, name: string): void {
        this.sliceViews.set(check, name);
    }

    sliceView(ref: Ref): string | undefined {
        const check = this.guardedSlices.get(ref);
        const binding = this.refs.get(ref);
        return check && binding && !binding.unsupported && !binding.writes.length ? this.sliceViews.get(check) : undefined;
    }

    parameterUsage(name: string): 'read' | 'written' | 'unused' {
        const binding = this.parameters.get(name);
        if (!binding || binding.reads.length) return 'read';
        return binding.writes.length || binding.unsupported ? 'written' : 'unused';
    }

    needsBlank(decl: Decl | Slot | IRStmt[]): boolean {
        const binding = Array.isArray(decl) ? this.blockBindings.get(decl) : this.bindings.get(decl);
        return binding?.reads.length === 0;
    }

    private lookup(name: string): Binding | undefined {
        for (let i = this.scopes.length - 1; i >= 0; --i) {
            if (this.scopes[i].has(name)) return this.scopes[i].get(name);
        }
        return undefined;
    }

    private bind(decl: Decl | Slot, init?: IRExpr): void {
        const binding: Binding = { init, reads: [], writes: [] };
        this.scopes[this.scopes.length - 1].set(decl.name, binding);
        this.bindings.set(decl, binding);
        if (init) this.initializers.set(init, binding);
    }

    private block(body: IRStmt[], shadow?: string, elseBranch = false): void {
        const scope = new Map<string, Binding | undefined>();
        if (shadow) {
            const binding: Binding = { reads: [], writes: [] };
            scope.set(shadow, binding);
            this.blockBindings.set(body, binding);
        }
        this.scopes.push(scope);
        for (const s of body) {
            switch (s.kind) {
            case 'varDecl':
                if (s.init) this.expr(s.init, s);
                this.bind(s, s.init);
                break;
            case 'arrayDestructure':
            case 'objectDestructure':
                this.expr(s.init, s);
                s.targets.forEach((t, i) => {
                    if (!t) return;
                    const prev = !s.isConst && this.lookup(t.name);
                    if (!prev) this.bind(t);
                    else if (s.kind === 'arrayDestructure') prev.writes.push({ expr: s.init, slot: i });
                    else prev.unsupported = true;
                    if (s.kind === 'arrayDestructure' && i === 0) this.firstSlots.set(s.init, prev || this.bindings.get(t)!);
                });
                break;
            case 'assign':
            case 'compoundAssign':
                if (s.target.kind === 'varRef') {
                    const binding = this.lookup(s.target.name);
                    if (binding) {
                        if (s.kind === 'assign') binding.writes.push({ expr: s.value });
                        else binding.unsupported = true;
                    }
                } else this.expr(s.target, s);
                this.expr(s.value, s);
                break;
            case 'ifStmt': {
                // A chained `else if` can bypass emitStmt entirely.
                if (!elseBranch || body.length !== 1) this.guards.add(s.cond);
                this.expr(s.cond, s);
                // Only a copy under this binding's own Array.isArray guard
                // proves the alternate shape; sibling scopes may reuse names.
                const guard = s.cond.kind === 'varRef' ? this.refs.get(s.cond) : undefined;
                const check = guard && !guard.unsupported && !guard.writes.length ? guard.init : s.cond;
                if (check?.kind === 'typeCheck' && check.check === 'isString' && !check.negated && check.target.kind === 'varRef') {
                    const source = this.refs.get(check.target);
                    const start = source?.reads.length;
                    this.block(s.thenBody);
                    for (const { ref, parent } of source?.reads.slice(start) ?? []) {
                        const isCopy = parent.kind === 'assign' && parent.value === ref && parent.target.kind === 'varRef';
                        const isStrCast = parent.kind === 'cast' && parent.expr === ref
                            && (parent.targetType.kind === 'string' || (parent.targetType.kind === 'nullable' && parent.targetType.inner.kind === 'string'));
                        const isStrOp = (parent.kind === 'strSplit' || parent.kind === 'strLen' || parent.kind === 'strSlice'
                            || parent.kind === 'strIndexOf' || parent.kind === 'strIncludes' || parent.kind === 'strStartsWith'
                            || parent.kind === 'strEndsWith' || parent.kind === 'strToLower' || parent.kind === 'strToUpper'
                            || parent.kind === 'strTrim' || parent.kind === 'strReplace' || parent.kind === 'strReplaceAll')
                            && parent.target === ref;
                        if (!isCopy && !isStrCast && !isStrOp) continue;
                        this.guardedStrings.set(ref, check);
                        this.copiedChecks.add(check);
                    }
                } else if (s.cond.kind === 'typeCheck' && s.cond.check === 'isArray' && !s.cond.negated && s.cond.target.kind === 'varRef') {
                    const source = this.refs.get(s.cond.target);
                    const start = source?.reads.length;
                    this.block(s.thenBody);
                    // Reuse the checked slice only for list operations dominated
                    // by this guard. Other calls still receive the original box.
                    for (const { ref, parent } of source?.reads.slice(start) ?? []) {
                        if ((parent.kind === 'arrGet' || parent.kind === 'arrLen') && parent.target === ref
                            || parent.kind === 'assign' && parent.value === ref && parent.target.type.kind === 'array'
                            || parent.kind === 'varDecl' && parent.init === ref && parent.varType.kind === 'array') this.guardedSlices.set(ref, s.cond);
                    }
                    if (source && s.thenBody.some(t => t.kind === 'assign' && t.target.kind === 'varRef' && t.target.type.kind === 'array'
                        && t.value.kind === 'varRef' && this.refs.get(t.value) === source)) source.guardedListCopy = true;
                } else this.block(s.thenBody);
                if (s.elseBody) this.block(s.elseBody, undefined, true);
                break;
            }
            case 'exprStmt':
                if (s.expr.kind === 'dynamicCall' || s.expr.kind === 'methodCall') this.standaloneCalls.add(s.expr);
                this.expr(s.expr, s);
                break;
            case 'switchStmt':
                this.expr(s.discr, s);
                for (const c of s.cases) {
                    if (c.test) this.expr(c.test, s);
                    this.block(c.body);
                }
                break;
            case 'tryStmt':
                this.block(s.tryBody);
                if (s.catchBody) this.block(s.catchBody, s.catchVar);
                if (s.finallyBody) this.block(s.finallyBody);
                break;
            case 'forLoop':
                this.scopes.push(new Map());
                if (s.init?.kind === 'varDecl') {
                    if (s.init.init) this.expr(s.init.init, s.init);
                    this.bind(s.init, s.init.init);
                } else if (s.init) this.block([s.init]);
                if (s.cond) this.expr(s.cond, s);
                if (s.update) this.expr(s.update, s);
                this.block(s.body);
                this.scopes.pop();
                break;
            default:
                this.children(s);
                if ('body' in s) this.block(s.body, 'varName' in s ? s.varName : undefined);
            }
        }
        this.scopes.pop();
    }

    private expr(e: IRExpr, parent: IRExpr | IRStmt): void {
        if (e.kind === 'arrGet') this.indexedUses.set(e, parent);
        if (e.kind === 'typeCheck' && e.check !== 'isNull' && e.check !== 'instanceOf') this.shapeTargets.push(e.target);
        if (e.kind === 'methodCall' && isThisCall(e, 'isDictionary') && e.args[0]) this.shapeTargets.push(e.args[0]);
        let tested = e.kind === 'typeCheck' && e.check === 'isNull' ? e.target
            : e.kind === 'compare' && (e.op === 'eq' || e.op === 'neq')
                ? (e.left.kind === 'nullLit' ? e.right : e.right.kind === 'nullLit' ? e.left : undefined) : undefined;
        while (tested?.kind === 'paren' || tested?.kind === 'cast') tested = tested.expr;
        if (tested?.kind === 'varRef') {
            const binding = this.lookup(tested.name);
            if (binding) binding.nullChecked = true;
        }
        if (e.kind === 'varRef') {
            const binding = this.lookup(e.name);
            if (binding) {
                this.refs.set(e, binding);
                if (parent.kind === 'update') binding.unsupported = true;
                binding.reads.push({ ref: e, parent });
            }
        } else if (e.kind === 'arrayLit') {
            for (const el of e.elements) this.expr(el.expr, e);
        } else if (e.kind === 'dictLit') {
            if (parent.kind === 'methodCall' && parent.receiver.kind === 'thisRef' && parent.args[0] === e
                && /^safeList[2N]?$/.test(parent.method)) this.listReaders.add(e);
            for (const entry of e.entries) {
                this.expr(entry.key, e);
                this.expr(entry.value, e);
            }
        } else if (e.kind === 'lambda') {
            this.scopes.push(new Map(e.params.map(p => [p.name, undefined])));
            if (Array.isArray(e.body)) this.block(e.body);
            else this.expr(e.body, e);
            this.scopes.pop();
        } else this.children(e);
    }

    private curChildParent?: IRExpr | IRStmt;
    private readonly visitChildExpr = (child: IRExpr | IRStmt): void => {
        if ('type' in child) this.expr(child, this.curChildParent!);
    };

    private children(node: IRExpr | IRStmt): void {
        const prev = this.curChildParent;
        this.curChildParent = node;
        forEachIRChild(node, this.visitChildExpr);
        this.curChildParent = prev;
    }

    // A task list is a closed binding, not a particular variable spelling.
    // Include replacement literals (including [] in a catch) in the same plan.
    promiseItems(decl: Decl) {
        const binding = this.bindings.get(decl);
        if (!binding || binding.unsupported || binding.init?.kind !== 'arrayLit') return undefined;
        const literals = [binding.init];
        const pushes: Extract<IRExpr, { kind: 'arrPush' }>[] = [];
        let all: Extract<IRExpr, { kind: 'promiseAll' }> | undefined;
        let readsLength = false;
        for (const { parent, ref } of binding.reads) {
            if (parent.kind === 'arrPush' && parent.target === ref && !all) pushes.push(parent);
            else if (parent.kind === 'arrLen') readsLength = true;
            else if (parent.kind === 'promiseAll' && !all) all = parent;
            else return undefined;
        }
        if (!all) return undefined;
        for (const { expr, slot } of binding.writes) {
            if (slot !== undefined || expr.kind !== 'arrayLit') return undefined;
            literals.push(expr);
        }
        if (literals.some(lit => lit.elements.some(el => el.spread))) return undefined;
        const items = literals.flatMap(lit => lit.elements.map(el => el.expr)).concat(pushes.map(p => p.item));
        return { items, literals, pushes, all, readsLength };
    }

    // Only direct statements and if branches can use a single mixed-task
    // slot. A push in a loop could otherwise silently overwrite a live task.
    promisePushMode(push: IRExpr, body = this.method.body): 'direct' | 'conditional' | undefined {
        for (const s of body) {
            if (s.kind === 'exprStmt' && s.expr === push) return 'direct';
            if (s.kind === 'ifStmt' && (this.promisePushMode(push, s.thenBody)
                || (s.elseBody && this.promisePushMode(push, s.elseBody)))) return 'conditional';
        }
        return undefined;
    }

    private traceShape(value: IRExpr): void {
        if (this.shapeValues.has(value)) return;
        this.shapeValues.add(value);
        if (value.kind === 'paren' || value.kind === 'cast') this.traceShape(value.expr);
        if (value.kind === 'ternary') {
            this.traceShape(value.thenExpr);
            this.traceShape(value.elseExpr);
        }
        if (value.kind !== 'varRef') return;
        const source = this.refs.get(value);
        if (!source || source.shapeChecked) return;
        // A list-only guard observes exactly the nil-on-mismatch endpoint projection.
        if (!source.unsupported && !source.writes.length && source.init?.kind === 'awaitExpr'
            && source.init.expr.kind === 'methodCall' && source.init.expr.isImplicitApi && this.writeType({ expr: source.init }) === list
            && source.reads.every(({ parent: p, ref }) => (p.kind === 'typeCheck' && p.check === 'isArray')
                || (p.kind === 'assign' && p.value === ref && p.target.type.kind === 'array') || p.kind === 'arrLen'
                || (p.kind === 'methodCall' && isThisCall(p, 'safeDict') && p.args[0] === ref && p.args[1]?.type.kind === 'int'))) return;
        source.shapeChecked = true;
        if (source.init) this.traceShape(source.init);
        for (const write of source.writes) if (write.slot === undefined) this.traceShape(write.expr);
    }

    shapeValue(value: IRExpr): boolean {
        return this.shapeValues.has(value) || (value.kind === 'varRef' && !!this.refs.get(value)?.shapeChecked);
    }

    checksShape(decl: Decl | Slot): boolean {
        return !!this.bindings.get(decl)?.shapeChecked;
    }

    checksNull(decl: Decl | Slot): boolean {
        return !!this.bindings.get(decl)?.nullChecked;
    }

    checksFirstSlot(value: IRExpr): boolean {
        return !!this.firstSlots.get(value)?.nullChecked;
    }

    credentialFallback(ref: Ref): boolean {
        const init = this.refs.get(ref)?.init;
        const call = init?.kind === 'arrGet' && init.index.kind === 'intLit' && init.index.value === 0 ? init.target : init;
        if (call?.kind !== 'methodCall' || call.receiver.kind !== 'thisRef') return false;
        const fallback = call.method === 'safeString' ? call.args[2] : call.method === 'handleOptionStringAndParams' ? call.args[3] : undefined;
        return fallback?.kind === 'propGet' && fallback.target.kind === 'thisRef' && fallback.type.kind === 'string';
    }

    // A type guard observes the original value, not the zero result of a
    // failed projection. A typed reader (e.g. SafeList) can stay concrete.
    guardedType(decl: Decl, type: string, initial?: string): string {
        const binding = this.bindings.get(decl);
        if (!binding) return type;
        // A projected SafeValue guard already stores `value != nil`, not
        // the nullable value. Its consumers test that boolean directly.
        if (binding.presenceBit) return 'bool';
        if (binding.shapeChecked) {
            // A concrete first write does not prove that a later alias or
            // cast has the same shape. Only an immutable source can narrow.
            if (binding.writes.length || !initial) return 'any';
            type = initial;
        }
        if (!binding.nullChecked || !['string', 'bool', 'int64', 'float64'].includes(type)) return type;
        if (initial === `*${type}` || (type === 'float64' && initial === '*int64' && !binding.writes.length)) return initial;
        if (binding.writes.some(w => isThisCall(w.expr, 'safeValue'))) return 'any';
        if (!initial || initial === 'any' || type !== 'string' || binding.writes.some(w => w.expr.kind === 'nullLit')) return `*${type}`;
        return type;
    }

    cacheSource(expr: IRExpr): IRExpr | undefined {
        if (expr.kind !== 'varRef') return expr;
        const binding = this.refs.get(expr);
        if (binding && !binding.unsupported && !binding.writes.length) return binding.init;
    }

    promiseConcat(decl: Decl): boolean {
        return this.bindings.get(decl)?.reads.some(({ ref, parent }) => parent.kind === 'methodCall'
            && isThisCall(parent, 'arraysConcat') && parent.args[0] === ref) ?? false;
    }

    // Keep SafeValue's exact absence semantics (including empty strings).
    // Only the presence bit is observed; no assumption about the payload.
    presenceOnly(decl: Decl): boolean {
        const b = this.bindings.get(decl);
        if (!b || b.unsupported || b.writes.length || !b.reads.length) return false;
        if (!b.reads.every(isNilTest)) return false;
        b.presenceBit = true;
        for (const { ref, parent } of b.reads) this.projected.set(parent as IRExpr, { ref, presence: true });
        return true;
    }

    // A dispatch table is closed only when each lookup is bound locally and
    // then called for effect with the same two argument types. Don't adapt
    // functions that escape or whose return values are observed.
    dispatchTable(decl: Decl): boolean;
    dispatchTable(call: Extract<IRExpr, { kind: 'dynamicCall' }>): { targets?: Set<string> } | undefined;
    dispatchTable(decl: Decl | Extract<IRExpr, { kind: 'dynamicCall' }>): boolean | { targets?: Set<string> } | undefined {
        if (decl.kind === 'dynamicCall') {
            // A boxed handler can come from several tables, conditional lookups
            // or a subscription stored outside this method. Only restrict the
            // possible signatures when all sources are known local references.
            if (decl.callee.kind !== 'varRef' || !this.standaloneCalls.has(decl)) return undefined;
            const handler = this.refs.get(decl.callee);
            if (!handler || handler.unsupported) return {};
            const targets = new Set<string>();
            const visited = new Set<IRExpr>();
            const collect = (e: IRExpr): boolean => {
                if (visited.has(e) || e.kind === 'nullLit') return true;
                visited.add(e);
                if (e.kind === 'propGet' && e.isMethodRef && e.target.kind === 'thisRef') {
                    targets.add(e.prop);
                    return true;
                }
                if (e.kind === 'ternary') return collect(e.thenExpr) && collect(e.elseExpr);
                const source = e.kind === 'dictGet' ? e.target : e.kind === 'methodCall' && e.receiver.kind === 'thisRef'
                    && ((e.method === 'safeValue' && e.args.length === 2) || (e.method === 'safeValue2' && e.args.length === 3)) ? e.args[0] : undefined;
                const table = source?.kind === 'varRef' ? this.refs.get(source) : undefined;
                if (!table || table.unsupported || table.writes.length || table.init?.kind !== 'dictLit') return false;
                // A const dictionary can still be mutated or passed elsewhere.
                if (!table.reads.every(({ ref, parent }) =>
                    (parent.kind === 'dictGet' || parent.kind === 'dictKeys' || parent.kind === 'dictHasKey') && parent.target === ref
                    || parent.kind === 'methodCall' && parent.receiver.kind === 'thisRef' && parent.args[0] === ref
                        && (parent.method === 'safeValue' || parent.method === 'safeValue2'))) return false;
                return table.init.entries.every(entry => collect(entry.value));
            };
            if (handler.init && !collect(handler.init)) return {};
            if (!handler.writes.every(w => w.slot === undefined && collect(w.expr))) return {};
            return targets.size ? { targets } : {};
        }
        const table = this.bindings.get(decl);
        if (!table || table.unsupported || table.writes.length || !table.reads.length) return false;
        const guards: Use[] = [];
        let called = false;
        const lookups = new Set<IRExpr>();
        for (const { ref, parent } of table.reads) {
            if (parent.kind === 'dictKeys' && parent.target === ref) continue;
            if (parent.kind === 'methodCall' && parent.method === 'safeValue' && parent.receiver.kind === 'thisRef' && parent.args.length === 2 && parent.args[0] === ref) {
                const key = parent.args[1].type;
                if (key.kind !== 'string' && !(key.kind === 'nullable' && key.inner.kind === 'string')) return false;
            } else if (parent.kind !== 'dictGet' || parent.target !== ref) return false;
            lookups.add(parent);
        }
        // A handler may be rebound to a different key of this exact table.
        // Every lookup must feed one such local; never box a nil function.
        const bound = new Set<IRExpr>();
        for (const lookup of lookups) {
            const handler = this.initializers.get(lookup);
            if (!handler) continue;
            if (handler.unsupported || !handler.reads.length) return false;
            bound.add(lookup);
            for (const { expr, slot } of handler.writes) {
                if (slot !== undefined || !lookups.has(expr)) return false;
                bound.add(expr);
            }
            for (const use of handler.reads) {
                const call = use.parent;
                if (isNilTest(use) && call.kind === 'compare' && this.guards.has(call)) {
                    guards.push(use);
                    continue;
                }
                if (call.kind !== 'dynamicCall' || call.callee !== use.ref || !this.standaloneCalls.has(call) || call.args.length !== 2) return false;
                const [client, message] = call.args;
                if (client.type.kind !== 'class' || client.type.name !== 'Client' || message.type.kind !== 'dict') return false;
                called = true;
            }
        }
        if (!called || bound.size !== lookups.size) return false;
        for (const { ref, parent } of guards) this.projected.set(parent as IRExpr, { ref, presence: false });
        return true;
    }

    guard(expr: IRExpr): { ref: Ref; presence: boolean } | undefined {
        return this.projected.get(expr);
    }

    // An empty array built only from string-producing expressions can stay
    // []string through Join. Reject aliases, other writes and escaping slices.
    joinedStringList(decl: Decl): boolean {
        const b = this.bindings.get(decl);
        return !!b && !b.unsupported && !b.writes.length && b.reads.some(({ parent }) => parent.kind === 'arrJoin')
            && b.reads.every(({ parent, ref }) => (parent.kind === 'arrJoin' || parent.kind === 'arrLen') && parent.target === ref
                || parent.kind === 'arrPush' && parent.target === ref && (parent.item.kind === 'strLit' || parent.item.kind === 'strConcat'));
    }

    // WatchMultiple accepts native string hashes as well as a boxed list.
    watchHashes(decl: Decl, stringParam: (name: string, index: number) => boolean): boolean {
        const b = this.bindings.get(decl);
        if (!b || b.unsupported || b.writes.length) return false;
        let typed = false;
        for (const { parent, ref } of b.reads) {
            if (parent.kind === 'arrPush' && parent.target === ref && (parent.item.kind === 'strLit' || parent.item.kind === 'strConcat')) continue;
            if (parent.kind !== 'methodCall' || parent.receiver.kind !== 'thisRef') return false;
            const index = parent.args.indexOf(ref);
            if (parent.method === 'watchMultiple' && (index === 1 || index === 3)) continue;
            if (!stringParam(parent.method, index)) return false;
            typed = true;
        }
        return typed;
    }

    firstSplitCell(ref: Ref): boolean {
        const b = this.refs.get(ref);
        return !!b && !b.unsupported && !b.writes.length && b.init?.kind === 'strSplit'
            && b.init.sep.kind === 'strLit' && b.init.sep.value.length > 0;
    }

    // Both branches replace the same slice. Select the list once before its string projection.
    stringBranch(stmt: Extract<IRStmt, { kind: 'ifStmt' }>, planned = false): { name: string; yes: Call; no: Call } | undefined {
        if (stmt.thenBody.length !== 1 || stmt.elseBody?.length !== 1) return;
        const a = stmt.thenBody[0], b = stmt.elseBody[0];
        if (a.kind !== 'assign' || b.kind !== 'assign' || a.target.kind !== 'varRef' || b.target.kind !== 'varRef'
            || a.target.name !== b.target.name || !planned && this.ctx.lookupVarType(a.target.name) !== '[]string') return;
        const yes = a.value.kind === 'cast' ? a.value.expr : a.value;
        const no = b.value.kind === 'cast' ? b.value.expr : b.value;
        if (!isThisCall(yes, 'safeList') || !isThisCall(no, 'safeList') || yes.args.length !== 3 || no.args.length !== 3
            || yes.args[2].kind !== 'varRef' || no.args[2].kind !== 'varRef' || yes.args[2].name !== no.args[2].name
            || !planned && this.ctx.lookupVarType(yes.args[2].name) !== '[]string' || no.args[0].kind !== 'propGet'
            || no.args[0].target.kind !== 'thisRef' || no.args[0].prop !== 'options') return;
        return { name: a.target.name, yes, no };
    }

    // A symbol-list helper may receive either a raw column or an already normalized list.
    symbolListInput(name: string): '[]any' | 'any' | undefined {
        const b = this.parameters.get(name);
        if (!b || b.unsupported || b.writes.length || !b.reads.length) return;
        if (b.reads.every(({ parent, ref }) => parent.kind === 'methodCall' && isThisCall(parent, 'inArray') && parent.args[1] === ref)) return '[]any';
        if (b.reads.every(({ parent, ref }) => parent.kind === 'methodCall' && isThisCall(parent, 'marketSymbols') && parent.args[0] === ref
            || parent.kind === 'dictLit' && parent.entries.some(e => e.key.kind === 'strLit' && e.key.value === 'symbols' && e.value === ref))) return 'any';
    }

    rawSymbolCalls(): [string, number][] {
        const sites: [string, number][] = [];
        const record = (b: Binding) => {
            if (b.unsupported || b.writes.length) return;
            for (const { parent, ref } of b.reads) {
                if (parent.kind === 'methodCall' && parent.receiver.kind === 'thisRef') sites.push([parent.method, parent.args.indexOf(ref)]);
            }
        };
        if (this.method.name === 'watchTradesForSymbols' || this.method.name === 'watchOrderBookForSymbols') {
            const first = this.method.params[0];
            if (first) record(this.parameters.get(first.name)!);
        }
        for (const stmt of this.method.body) {
            if (stmt.kind !== 'varDecl' || !stmt.init) continue;
            const init = stmt.init.kind === 'cast' ? stmt.init.expr : stmt.init;
            if (init.kind === 'methodCall' && init.receiver.kind === 'thisRef' && (init.method === 'getListFromArrayIndex'
                || init.method === 'safeList' && init.args[1]?.kind === 'strLit' && init.args[1].value === 'symbols')) record(this.bindings.get(stmt)!);
        }
        return sites;
    }

    rawListConsumer(decl: Decl, mixed: (method: string, index: number) => boolean): boolean {
        const b = this.bindings.get(decl);
        return !!b && !b.unsupported && !b.writes.length && !!b.reads.length && b.reads.every(({ parent, ref }) =>
            parent.kind === 'methodCall' && parent.receiver.kind === 'thisRef' && mixed(parent.method, parent.args.indexOf(ref)));
    }

    literalStringTable(decl: Decl): boolean {
        const b = this.bindings.get(decl);
        return !!b && !b.unsupported && !b.writes.length && !!b.reads.length && b.init?.kind === 'dictLit' && !!b.init.entries.length
            && b.init.entries.every(entry => entry.key.kind === 'strLit' && entry.value.kind === 'arrayLit'
                && entry.value.elements.every(e => !e.spread && e.expr.kind === 'strLit'))
            && b.reads.every(({ parent, ref }) => parent.kind === 'methodCall' && isThisCall(parent, 'safeList') && parent.args[0] === ref
                && parent.args[1]?.kind === 'varRef' && ['string', '*string'].includes(this.ctx.lookupVarType(parent.args[1].name) ?? '')
                && parent.args[2]?.kind === 'arrayLit' && !parent.args[2].elements.length);
    }

    membershipChoice(decl: Decl): boolean {
        const b = this.bindings.get(decl);
        if (!b || b.unsupported || b.writes.length !== 2 || !b.reads.some(isNilTest)) return false;
        const [one, many] = b.writes;
        return one.expr.kind === 'arrayLit' && one.expr.elements.length === 1 && !one.expr.elements[0].spread
            && one.expr.elements[0].expr.kind === 'varRef' && many.expr.kind === 'varRef' && this.ctx.lookupVarType(many.expr.name) === 'any'
            && this.refs.get(one.expr.elements[0].expr) === this.refs.get(many.expr)
            && b.reads.every(use => isNilTest(use) || use.parent.kind === 'methodCall' && isThisCall(use.parent, 'inArray') && use.parent.args[1] === use.ref);
    }

    // Keep endpoint cells boxed until the append to a filtered string list.
    filteredCells(decl: Decl): boolean {
        const b = this.bindings.get(decl);
        if (!b || b.unsupported || b.init?.kind !== 'arrayLit' || b.init.elements.length) return false;
        if (b.writes.length === 1 && b.writes[0].expr.kind === 'varRef' && this.ctx.lookupVarType(b.writes[0].expr.name) === list) {
            return b.reads.some(u => u.parent.kind === 'arrGet') && b.reads.every(({ parent }) => {
                if (parent.kind === 'arrLen') return true;
                if (parent.kind !== 'arrGet') return false;
                const use = this.indexedUses.get(parent);
                return use?.kind === 'arrPush' && use.item === parent
                    || use?.kind === 'methodCall' && isThisCall(use, 'inArray') && use.args[0] === parent;
            });
        }
        return false;
    }

    readonly stringSlots = new WeakSet<IRExpr>();

    readonly stringLoops = new WeakMap<IRStmt, { read: Call; source: string }>();
    readonly stringCells = new WeakMap<IRExpr, string>();
    readonly stringSources = new WeakMap<IRStmt, string>();

    // Fuse a string projection with its only loop. Skipping non-string cells
    // is observable if the index also escapes or the loop visits another list.
    planStringLoop(decl: Decl, allocate: () => string): string | false {
        const b = this.bindings.get(decl);
        if (!b || b.unsupported || !decl.init || !this.method.body.includes(decl)) return false;
        const direct = isThisCall(decl.init, 'safeList') && !b.writes.length && decl.init.args[2]?.kind === 'arrayLit'
            && !decl.init.args[2].elements.length;
        const branch = this.method.body.find(s => s.kind === 'ifStmt' && s.thenBody.length === 1 && s.elseBody?.length === 1
            && s.thenBody[0].kind === 'assign' && s.elseBody[0].kind === 'assign'
            && s.thenBody[0].value === b.writes[0]?.expr && s.elseBody[0].value === b.writes[1]?.expr);
        if (!direct && (branch?.kind !== 'ifStmt' || b.writes.length !== 2 || !this.stringBranch(branch, true)
            || !(decl.init.kind === 'nullLit' || decl.init.kind === 'arrayLit'))) return false;
        const uses = b.reads.filter(({ parent, ref }) => !(parent.kind === 'methodCall' && parent.args[2] === ref
            && b.writes.some(w => w.expr === parent || w.expr.kind === 'cast' && w.expr.expr === parent)));
        if (uses.length !== 2 || !direct && (decl.init.kind === 'arrayLit') !== (uses.length < b.reads.length)) return false;
        const [length, read] = uses.map(u => u.parent);
        if (length.kind !== 'arrLen' || read.kind !== 'methodCall' || !isThisCall(read, 'safeString') || read.args[0] !== uses[1].ref
            || read.args[1]?.kind !== 'varRef' || read.args.length > 3 || read.args[2] && read.args[2].kind !== 'strLit') return false;
        const loop = this.method.body.find(s => s.kind === 'forRange' && s.end === length);
        if (loop?.kind !== 'forRange' || loop.inclusive || loop.direction !== 'up' || loop.start.kind !== 'intLit' || loop.start.value !== 0
            || loop.step.kind !== 'intLit' || loop.step.value !== 1 || this.method.body.indexOf(loop) <= this.method.body.indexOf(branch ?? decl)) return false;
        const index = this.blockBindings.get(loop.body);
        if (!index || index.unsupported || index.writes.length || index.reads.length !== 1 || index.reads[0].ref !== read.args[1]) return false;
        const source = allocate();
        this.stringLoops.set(loop, { read, source });
        if (branch) this.stringSources.set(branch, source);
        return source;
    }

    readonly stringJoins = new WeakSet<IRExpr>();

    joinedOption(decl: Decl): boolean {
        const b = this.bindings.get(decl);
        if (!b || b.unsupported || !b.init || !isThisCall(b.init, 'safeList2') || b.init.args.length !== 3
            || !b.writes.every(w => w.slot === undefined && w.expr.kind === 'arrayLit' && w.expr.elements.every(e => !e.spread && e.expr.kind === 'strLit'))
            || !b.reads.every(u => isNilTest(u) || u.parent.kind === 'arrJoin' && u.parent.target === u.ref && u.parent.sep.kind === 'strLit')) return false;
        const join = b.reads.find(u => u.parent.kind === 'arrJoin')?.parent;
        if (join?.kind !== 'arrJoin') return false;
        for (const { parent } of b.reads) if (parent.kind === 'arrJoin') this.stringJoins.add(parent);
        return true;
    }

    stringReads(decl: Decl, paired = false): 'scalar' | 'indexed' | undefined {
        const b = this.bindings.get(decl);
        if (!b || b.unsupported || b.writes.length || !b.reads.length) return;
        let length = false;
        const slots: IRExpr[] = [];
        for (const { parent, ref } of b.reads) {
            if (parent.kind === 'arrLen' && parent.target === ref) length = true;
            else if (paired && parent.kind === 'arrGet' && parent.target === ref && this.initializers.has(parent)) slots.push(parent);
            else if (!(parent.kind === 'methodCall' && isThisCall(parent, 'safeString') && parent.args[0] === ref)) return;
        }
        if (slots.length && length) return;
        for (const slot of slots) this.stringSlots.add(slot);
        return length ? 'indexed' : 'scalar';
    }

    symbolChoice(decl: Decl): boolean {
        const b = this.bindings.get(decl);
        return !!b && !b.unsupported && !b.writes.length && b.reads.length === 1
            && b.reads.every(({ parent, ref }) => parent.kind === 'methodCall' && isThisCall(parent, 'marketSymbols') && parent.args[0] === ref);
    }

    // ArrayConcat returns a heterogeneous list. SafeString handles each slot independently.
    positionalStrings(decl: Decl): boolean {
        const b = this.bindings.get(decl);
        if (!b || b.unsupported || !b.writes.length) return false;
        if (!b.writes.every(({ expr, slot }) => slot === undefined && (isThisCall(expr, 'arrayConcat') || isThisCall(expr, 'safeList')
            || expr.kind === 'varRef' && this.ctx.lookupVarType(expr.name) === list))) return false;
        return b.reads.every(({ parent, ref }) => (parent.kind === 'arrLen' || parent.kind === 'arrPush') && parent.target === ref
            || parent.kind === 'methodCall' && parent.args[0] === ref && (isThisCall(parent, 'safeString') || isThisCall(parent, 'arrayConcat')));
    }

    exceptionTable(decl: Decl): boolean {
        const b = this.bindings.get(decl);
        return !!b && !b.unsupported && !b.writes.length && b.reads.length > 0 && b.reads.every(({ parent, ref }) =>
            parent.kind === 'methodCall' && parent.receiver.kind === 'thisRef' && parent.args[0] === ref
            && (parent.method === 'throwExactlyMatchedException' || parent.method === 'throwBroadlyMatchedException'));
    }

    isInitializer(expr: IRExpr): boolean {
        return this.initializers.has(expr);
    }

    // Only the signer consumes a raw seed and a boxed byte list identically.
    binarySeed(expr: IRExpr): boolean {
        const b = this.initializers.get(expr);
        return !!b && !b.unsupported && !b.writes.length && !!b.reads.length && b.reads.every(({ parent, ref }) =>
            parent.kind === 'methodCall' && parent.receiver.kind === 'thisRef' && parent.args[1] === ref && (parent.method === 'eddsa' || parent.method === 'jwt'));
    }

    readonly presentLists = new WeakSet<IRExpr>();

    // A typed nil []any or []string is absent to ArrayConcat, not an empty input.
    presentList(expr: IRExpr, concat?: IRExpr): boolean {
        const literal = (e: IRExpr) => e.kind === 'arrayLit' && !e.elements.some(el => el.spread);
        const present = (e: IRExpr) => this.presentLists.has(e) || literal(e) || e.kind === 'ternary' && literal(e.thenExpr) && literal(e.elseExpr);
        if (expr.kind !== 'varRef') return present(expr);
        const b = this.refs.get(expr);
        // A self-concat preserves presence when both inputs pass this check.
        return !!b?.init && !b.unsupported && present(b.init) && b.writes.every(w => w.slot === undefined && (w.expr === concat || present(w.expr)))
            && b.reads.every(({ parent }) => parent.kind !== 'arrPop' && parent.kind !== 'arrShift');
    }

    // Published dictionaries (e.g. decoded WS frames passed to REST parsers)
    // have JSON-shaped fields. Keep native slices on internal subscription bags.
    needsListFields(expr: IRExpr): boolean {
        return this.listReaders.has(expr) || (this.ctx.currentRetGoType === dict
            && !!this.initializers.get(expr)?.reads.some(({ parent }) => parent.kind === 'returnStmt'));
    }

    // A ticker may have been resolved directly from the typed ticker cache,
    // not from the untyped map returned by a parseWs* method.
    readsTicker(decl: Decl): boolean {
        return this.ctx.currentRetGoType === this.ctx.q('map[string]Ticker') && !!this.bindings.get(decl)?.reads.some(({ ref, parent: p }) =>
            p.kind === 'methodCall' && p.method === 'safeString' && p.args[0] === ref && p.args[1]?.kind === 'strLit' && p.args[1].value === 'symbol');
    }

    private writeType({ expr, slot }: Write): string | undefined {
        const e = expr.kind === 'awaitExpr' ? expr.expr : expr;
        if (e.kind === 'methodCall' && e.receiver.kind === 'thisRef') {
            if (slot !== undefined && expr.type.kind === 'tuple' && expr.type.elems[slot]?.kind === 'dict') return dict;
            if (e.isImplicitApi && expr.kind !== 'awaitExpr') return undefined;
            if (slot === undefined) {
                const raw = e.type.kind === 'nullable' ? e.type.inner : e.type;
                if ((e.method === 'omit' || e.method === 'safeDict' || e.method === 'safeDict2') && raw.kind === 'dict') return dict;
                if ((e.method === 'safeList' || e.method === 'safeList2') && raw.kind === 'array') return list;
                if (e.method === 'outcome' && e.calleeSig?.declaringClass === 'PredictionExchange') return dict;
            }
            return this.ctx.localCallType(e, slot);
        }
        if (slot !== undefined) return undefined;
        if (e.kind === 'dictLit') return dict;
        if (e.kind === 'arrayLit' && !e.elements.length) return list;
        if (e.kind === 'varRef') {
            const type = e.type.kind === 'nullable' ? e.type.inner : e.type;
            if (type.kind === 'dict' || type.kind === 'struct') return dict;
        }
        if (e.kind === 'newExpr' && e.className.startsWith('ArrayCache')) return this.ctx.q('WsArrayCache');
        if (e.kind === 'propGet' && e.target.kind === 'thisRef' && e.type.kind === 'class' && e.type.name.startsWith('ArrayCache')) return this.ctx.q('WsArrayCache');
        return undefined;
    }

    // Narrow only when every non-null write has the same nillable shape.
    // Mixed list/map endpoints and genuinely polymorphic locals stay boxed.
    private join(binding: Binding): string | undefined {
        let result: string | undefined;
        for (const write of binding.writes) {
            if (write.expr.kind === 'nullLit') continue;
            const t = this.writeType(write);
            if (!t || (result && result !== t)) return undefined;
            result = t;
        }
        if (result === dict || result === list || result === this.ctx.q('WsArrayCache') || result === this.ctx.q('OrderBookInterface')) return result;
        if (result === '*float64' || result === '*int64' || result === '*string' || result === '*bool') return result;
        return undefined;
    }

    // Sign's params is a JSON value, despite its TS Dict annotation. In
    // particular Omit passes through a list unchanged. Trace the binding, not
    // the local spelling, through copies and successive path-key omissions.
    signPayload(decl: Decl): boolean {
        const param = this.method.params[3];
        if (this.method.name !== 'sign' || !param || this.ctx.lookupVarType(param.name) !== 'any') return false;
        const payload = this.parameters.get(param.name);
        const seen = new Set<Binding>();
        const followsParams = (expr: IRExpr): boolean => {
            while (expr.kind === 'cast' || expr.kind === 'paren') {
                // A list projection inside an array guard is already concrete.
                if (expr.kind === 'cast' && expr.type.kind === 'array') return false;
                expr = expr.expr;
            }
            if (isThisCall(expr, 'omit') && expr.args[0]) return followsParams(expr.args[0]);
            if (expr.kind !== 'varRef') return false;
            const source = this.refs.get(expr);
            return !!source && (source === payload || visit(source));
        };
        const visit = (binding: Binding): boolean => {
            if (seen.has(binding)) return false;
            seen.add(binding);
            return (!!binding.init && followsParams(binding.init)) || binding.writes.some(w => w.slot === undefined && followsParams(w.expr));
        };
        const binding = this.bindings.get(decl);
        // Key sorting and URL encoding observe only the dictionary projection.
        if (binding?.init && isThisCall(binding.init, 'omit') && !binding.unsupported && !binding.writes.length
            && binding.reads.length && binding.reads.every(({ parent: p, ref }) => p.kind === 'dictKeys'
                || (p.kind === 'methodCall' && p.receiver.kind === 'thisRef' && p.args[0] === ref && (p.method === 'keysort' || p.method === 'urlencode')))) return false;
        return !!binding && visit(binding);
    }

    // A TS Dict annotation can describe just one branch of a REST response.
    // Prefer a concrete carrier when all writes agree, but don't convert an
    // actual list into a dictionary (or vice versa) at the assignment site.
    reboundType(decl: Decl, type: string, initial?: string): string {
        const b = this.bindings.get(decl);
        if (!b || b.unsupported || !b.writes.length) return type;
        // A decimal size may be explicitly switched from a number to a
        // string for serialization. Coercing it back loses wire precision.
        const baseVarType = decl.varType.kind === 'nullable' ? decl.varType.inner : decl.varType;
        if ((decl.rawTypeName === 'any' || baseVarType.kind === 'union') && (type === '*float64' || type === 'float64') && b.writes.some(({ expr, slot }) => {
            if (slot !== undefined || expr.kind !== 'varRef') return false;
            const written = this.ctx.lookupVarType(expr.name);
            return written === 'string' || written === '*string';
        })) return 'any';
        if (type !== dict && type !== list && type !== 'string') return type;
        // ParseTickers accepts both list and dictionary responses; a Dict
        // annotation alone cannot prove which a dynamic endpoint will return.
        if (type === dict && b.reads.some(({ ref, parent }) => parent.kind === 'methodCall' && parent.method === 'parseTickers' && parent.args[0] === ref)
            && b.writes.some(w => w.expr.kind === 'awaitExpr' && this.writeType(w) === 'any')) return 'any';
        const payloadOnly = b.reads.every(({ parent }) => parent.kind === 'dictLit');
        if (type === 'string') return payloadOnly && b.writes.some(w => w.slot === undefined && w.expr.kind === 'dictLit') ? 'any' : type;
        if (type === dict && (initial === list || b.guardedListCopy)) return 'any';
        const opposite = type === dict ? list : dict;
        for (const w of b.writes) {
            if (w.slot !== undefined) continue;
            const e = w.expr;
            if (e.kind === 'awaitExpr' && e.expr.kind === 'methodCall' && e.expr.isImplicitApi && this.writeType(w) === opposite) {
                return (!b.init || b.init.kind === 'nullLit') && this.join(b) === opposite ? opposite : 'any';
            }
            if (type === dict && (e.kind === 'arrayLit' || isThisCall(e, 'arraySlice') || payloadOnly && isThisCall(e, 'safeNumber'))) return 'any';
            if (type === list && e.kind === 'cast' && e.targetType.kind === 'array' && e.expr.kind === 'varRef') {
                // A narrowing cast at the read does not change the Go type of
                // a reference bound exclusively to dictionary endpoints.
                const source = this.refs.get(e.expr);
                if (source && (!source.init || source.init.kind === 'nullLit') && this.join(source) === dict) return 'any';
            }
        }
        return type;
    }

    // Some uninitialized bindings have a broader TS annotation than the Go
    // values assigned on every branch. Check the actual producers and uses.
    resolvedWriteType(decl: Decl): string | undefined {
        const binding = this.bindings.get(decl);
        if (!binding || binding.unsupported || !binding.writes.length) return undefined;
        // A candle handed to a WS cache is a row, not a Dict. Append converts
        // the typed parser result to its original list at the cache boundary.
        if (!decl.init && binding.writes.every(w => w.slot === undefined && isThisCall(w.expr, 'parseWsOHLCV') && this.writeType(w) === this.ctx.q('OHLCV'))
            && binding.reads.every(({ parent, ref }) => parent.kind === 'methodCall' && parent.method === 'append' && parent.args[0] === ref)) return this.ctx.q('OHLCV');
        // A nil seed keeps its absence until every read is flow-narrowed.
        if (decl.varType.kind === 'any' && !binding.shapeChecked && binding.reads.length && binding.reads.every(u =>
            isNilTest(u) || u.parent.kind === 'strConcat' || u.parent.kind === 'dictLit'
            || (u.parent.kind === 'varDecl' && u.parent.varType.kind === 'nullable'))) {
            const strings = binding.writes.every(({ expr, slot }) => slot === undefined
                && (expr.type.kind === 'string' || (expr.type.kind === 'nullable' && expr.type.inner.kind === 'string')));
            if (strings) return binding.reads.every(u => u.ref.type.kind === 'string')
                && binding.writes.every(w => w.expr.type.kind === 'string') ? 'string' : '*string';
            if (binding.reads.every(u => u.parent.kind === 'dictLit') && binding.writes.every(({ expr, slot }) => slot === undefined
                && expr.kind === 'varRef' && expr.type.kind === 'nullable' && expr.type.inner.kind === 'float'
                && this.ctx.lookupVarType(expr.name) === '*float64')) return '*float64';
        }
        if (!binding.reads.every(u => u.parent.kind === 'arrayLit')) return undefined;
        const slots = binding.writes.map(w => w.slot === undefined ? undefined : signerSlot(w.expr, w.slot));
        return slots.every(t => t === slots[0]) ? slots[0] : undefined;
    }

    private isUrlRead(e: IRExpr): boolean {
        if (e.kind === 'ternary') return this.isUrlRead(e.thenExpr) && this.isUrlRead(e.elseExpr);
        if (isThisCall(e, 'safeDict') && e.args[0]) return this.isUrlRead(e.args[0]);
        if (e.kind !== 'dictGet') return false;
        let target = e.target;
        while (target.kind === 'dictGet' || target.kind === 'paren' || target.kind === 'cast') {
            target = target.kind === 'dictGet' ? target.target : target.expr;
        }
        if (target.kind === 'propGet') return target.target.kind === 'thisRef' && target.prop === 'urls';
        if (target.kind !== 'varRef') return false;
        const source = this.refs.get(target);
        return !!source?.init && !source.writes.length && this.isUrlRead(source.init);
    }

    // A numeric TS assertion does not make a nullable Go reader non-nil.
    // Follow immutable aliases by lexical binding, including loop-local rows.
    private numberSource(expr: IRExpr): string | undefined {
        while (expr.kind === 'paren' || expr.kind === 'cast') expr = expr.expr;
        if (expr.kind === 'varRef') {
            const source = this.refs.get(expr);
            if (!source?.init || source.unsupported || source.writes.length) return undefined;
            expr = source.init;
        }
        if (expr.kind === 'floatLit') return 'float64';
        if (expr.kind === 'methodCall' && expr.receiver.kind === 'thisRef') return this.ctx.localCallType(expr);
        return undefined;
    }

    numericRebind(decl: Decl, type: string, initial: string): string | undefined {
        const b = this.bindings.get(decl);
        if (!b || b.unsupported || !b.writes.length || b.writes.some(w => w.slot !== undefined)) return undefined;
        // An optional ID can be a string or a JSON number. Keep the raw value
        // through a missing-option fallback and any cache stores; the source
        // already specifies exactly where to convert it to an integer.
        if (type === '*int64' && initial === 'any' && b.nullChecked && b.writes.every(w => w.expr.kind === 'dictGet')
            && b.reads.some(({ parent }) => parent.kind === 'methodCall' && isThisCall(parent, 'parseToInt'))
            && b.reads.every(u => isNilTest(u) || (u.parent.kind === 'methodCall' && isThisCall(u.parent, 'parseToInt'))
                || ((u.parent.kind === 'assign' || u.parent.kind === 'dictSet') && u.parent.value === u.ref))) return 'any';
        // The TS number alias is wider than the Go type of many counters.
        // Prove all writes by binding, not by the spelling of a loop local.
        if (type === 'float64' && (initial === 'int64' || (initial === '*int64' && b.init && this.hasIntegerDefault(b.init)))
            && b.writes.every(w => this.integerWrite(w.expr, b))) return 'int64';
        if (type === '*float64' && b.init?.kind === 'intLit' && b.writes.every(w => w.expr.kind === 'parseInt')) return 'int64';
        // Avoid eager dereferences of ParseNumber/SafeNumber before fallback
        // assignments (including `x = this.safeNumber(...) as number`).
        if (initial === `*${type}` && b.writes.every(w => w.expr.kind === 'nullLit' || this.numberSource(w.expr) === initial)) return initial;
        if (type !== 'int64' || b.init?.kind !== 'intLit') return undefined;
        // An integer seed does not imply integral writes. A tier boundary can
        // be absent, and a running sum of fractional amounts must not truncate.
        if (b.writes.every(w => this.numberSource(w.expr) === '*float64')) return '*float64';
        if (b.writes.every(({ expr }) => isThisCall(expr, 'sum') && expr.args.some(a => a.kind === 'varRef' && this.refs.get(a) === b)
            && expr.args.some(a => this.numberSource(a) === '*float64' || this.numberSource(a) === 'float64'))) return '*float64';
        return undefined;
    }

    // Only the payload observes these numbers. Preserve the integer/float
    // distinction of ParseToNumeric and the []any shape used by Go signers.
    numericPayload(decl: Decl, allowPush = false): boolean {
        const b = this.bindings.get(decl);
        if (!b || b.unsupported || !b.reads.length) return false;
        if (b.writes.length && (allowPush || !b.writes.every(w => w.slot === undefined && isThisCall(w.expr, 'parseToNumeric')))) return false;
        if (!allowPush && !b.writes.length && (!b.init || !isThisCall(b.init, 'parseToNumeric'))) return false;
        return b.reads.every(({ parent, ref }) => (parent.kind === 'dictLit' && parent.entries.some(entry => entry.value === ref))
            || (parent.kind === 'dictSet' && parent.value === ref)
            || (parent.kind === 'assign' && parent.target.kind === 'dictGet' && parent.value === ref)
            || (!allowPush && parent.kind === 'methodCall' && isThisCall(parent, 'numberToString') && parent.args[0] === ref)
            || (allowPush ? parent.kind === 'arrPush' && parent.target === ref : parent.kind === 'arrayLit'));
    }

    isIntegerSum(e: IRExpr): e is Call {
        return isThisCall(e, 'sum') && e.args.length > 0 && e.args.every(arg => this.isInteger(arg));
    }

    // Both wire payloads and precision formatters accept the original numeric
    // box. Follow a copy or a choice, but never round an integer through Num.
    precisionInput(expr: IRExpr): boolean {
        if (expr.kind !== 'ternary' && expr.kind !== 'varRef') return false;
        const b = this.initializers.get(expr);
        if (!b || b.unsupported || !b.reads.length || b.writes.some(w => w.slot !== undefined || w.expr.kind !== 'varRef')) return false;
        const parsed = (v: IRExpr) => {
            if (v.kind !== 'varRef') return false;
            const source = this.refs.get(v);
            if (!source || source.unsupported) return false;
            // `absent ? -1 : entry` must not round an opaque row ID through
            // ParseToInt. Its use in Sum doesn't prove the original is int64.
            if (expr.kind === 'ternary' && expr.type.kind === 'int' && v.type.kind === 'any'
                && source === this.parameters.get(v.name) && this.ctx.lookupVarType(v.name) === 'any') return true;
            if (!source.init) return false;
            return source.writes.length === 0 ? isThisCall(source.init, 'parseToNumeric')
                : source.init.kind === 'intLit' && source.writes.every(w => w.slot === undefined && w.expr.kind === 'parseInt');
        };
        const source = expr.kind === 'ternary' ? parsed(expr.thenExpr) || parsed(expr.elseExpr) : parsed(expr);
        return source && b.reads.every(({ parent, ref }) => {
            if (parent.kind === 'varDecl') return parent.rawTypeName === 'any';
            if (parent.kind === 'dictSet') return parent.value === ref;
            if (parent.kind === 'dictLit') return parent.entries.some(e => e.value === ref);
            if (parent.kind !== 'methodCall' || parent.receiver.kind !== 'thisRef') return false;
            if (parent.method === 'sum') return true;
            return parent.method === 'numberToString' ? parent.args[0] === ref
                : ['costToPrecision', 'costToPredictionPrecision', 'amountToPrecision'].includes(parent.method) && parent.args[1] === ref;
        });
    }

    feedsPrecision(decl: Decl): boolean {
        const b = this.bindings.get(decl);
        return !!b && !b.unsupported && !b.writes.length && !!b.reads.length && b.reads.every(({ parent, ref }) =>
            (parent.kind === 'ternary' && this.precisionInput(parent)) || (parent.kind === 'varDecl' && this.precisionInput(ref)));
    }

    private integerWrite(e: IRExpr, self: Binding): boolean {
        if (e.kind === 'intLit') return true;
        if (e.kind === 'paren') return this.integerWrite(e.expr, self);
        if (e.kind === 'varRef') {
            const b = this.refs.get(e);
            if (b === self) return true;
            if (!b || b.unsupported) return false;
            if (b === this.parameters.get(e.name)) return e.type.kind === 'int' && this.ctx.lookupVarType(e.name)?.endsWith('int64') === true;
            if (b.init && !b.writes.length) return this.integerWrite(b.init, self);
            return b.init?.kind === 'intLit' && b.writes.every(w => w.slot === undefined && isThisCall(w.expr, 'parseToInt'));
        }
        if (e.kind === 'numAdd' || (e.kind === 'arith' && (e.op === 'mul' || e.op === 'sub'))) {
            return this.integerWrite(e.left, self) && !!e.right && this.integerWrite(e.right, self);
        }
        if (e.kind !== 'methodCall' || e.receiver.kind !== 'thisRef') return false;
        if (e.method === 'sum') return e.args.length > 1 && e.args.every(arg => this.integerWrite(arg, self));
        return this.ctx.localCallType(e) === 'int64' || this.hasIntegerDefault(e);
    }

    hasIntegerDefault(e: IRExpr): boolean {
        if (e.kind !== 'methodCall' || e.receiver.kind !== 'thisRef' || !['safeInteger', 'safeInteger2', 'safeIntegerN'].includes(e.method)
            || this.ctx.localCallType(e) !== '*int64') return false;
        const fallback = e.args[e.method === 'safeInteger2' ? 3 : 2];
        return !!fallback && (this.isInteger(fallback) || this.isIntegerSum(fallback)
            || (fallback.kind === 'arith' && fallback.op === 'neg' && fallback.left.kind === 'intLit'));
    }

    // A non-null read of a nullable TS binding carries the lowerer's flow
    // proof. An `as number` on a reader is not such a proof.
    narrowedInteger(e: IRExpr): boolean {
        if (e.kind !== 'varRef' || (e.type.kind !== 'int' && e.type.kind !== 'float')) return false;
        const b = this.refs.get(e);
        if (!b) return false;
        if (b === this.parameters.get(e.name)) return this.method.params.some(p => p.name === e.name && p.type.kind === 'nullable');
        if (b.init?.kind === 'varRef' && !b.writes.length && this.narrowedInteger(b.init)) return true;
        if (b.init?.kind === 'nullLit' && !b.unsupported && b.writes.length && b.writes.every(w => w.slot === undefined
            && w.expr.kind !== 'cast' && (w.expr.type.kind === 'int' || w.expr.type.kind === 'float'))) return true;
        return b.init?.type.kind === 'nullable' || this.isInteger(e);
    }

    // A non-null read of an immutable nullable scalar binding carries TS's flow proof.
    narrowedScalar(e: IRExpr): boolean {
        if (e.kind !== 'varRef' || !['string', 'int', 'float', 'bool'].includes(e.type.kind)) return false;
        const b = this.refs.get(e);
        if (!b || b.unsupported || b.writes.length) return false;
        if (b === this.parameters.get(e.name)) return this.method.params.some(p => p.name === e.name && p.type.kind === 'nullable');
        return b.init?.type.kind === 'nullable';
    }

    private isInteger(e: IRExpr): boolean {
        if (e.kind === 'intLit') return true;
        if (e.kind === 'varRef') {
            const type = this.ctx.lookupVarType(e.name);
            if (type === 'int64' || type === 'int') return true;
            const b = this.refs.get(e);
            return (type === '*int64' || type === 'float64') && !!b?.init && !b.unsupported && !b.writes.length && this.isInteger(b.init);
        }
        if (e.kind !== 'methodCall' || e.receiver.kind !== 'thisRef') return false;
        return this.ctx.localCallType(e) === 'int64' || (e.method === 'safeInteger' && e.args[2]?.kind === 'intLit');
    }

    integerTextChoice(decl: Decl): boolean {
        const b = this.bindings.get(decl);
        if (!b || b.unsupported || b.writes.length || !b.reads.length || b.init?.kind !== 'ternary' || decl.varType.kind !== 'union') return false;
        const arms = [b.init.thenExpr, b.init.elseExpr];
        return arms.some(a => a.kind === 'intLit') && arms.some(a => a.type.kind === 'string')
            && b.reads.every(({ parent, ref }) => parent.kind === 'methodCall' && isThisCall(parent, 'parseToInt') && parent.args[0] === ref);
    }

    dispatchUse(decl: Decl): Extract<IRExpr, { kind: 'dynamicCall' }> | undefined {
        const b = this.bindings.get(decl);
        if (!b || b.unsupported || b.writes.length || b.reads.length !== 1) return undefined;
        const { parent, ref } = b.reads[0];
        if (parent.kind === 'dynamicCall' && parent.args[2] === ref) return parent;
        return undefined;
    }

    private useType(reads: Use[]): string | undefined {
        let shape: string | undefined;
        for (const use of reads) {
            const { parent: p, ref } = use;
            let t: string | undefined;
            if (isNilTest(use)) continue;
            if (p.kind === 'methodCall' && p.receiver.kind === 'thisRef' && p.args[0] === ref) {
                if (safeReaders.has(p.method)) {
                    const key = p.args[1];
                    if (key?.kind === 'strLit' || (key?.kind === 'arrayLit' && key.elements.length && key.elements.every(el => el.expr.kind === 'strLit'))) t = dict;
                    else if (key?.kind === 'intLit') t = list;
                } else if (dictConsumers.has(p.method)) t = dict;
                else if (p.method === 'parseOrders' || p.method === 'parsePredictionTrades' || p.method === 'parseMarginModificationRow') t = list;
            } else if ((p.kind === 'dictGet' || p.kind === 'dictSet' || p.kind === 'dictKeys' || p.kind === 'dictValues' || p.kind === 'dictHasKey') && p.target === ref) {
                t = dict;
            } else if ((p.kind === 'arrGet' || p.kind === 'arrPush' || p.kind === 'arrLen') && p.target === ref) {
                t = list;
            } else if (p.kind === 'methodCall' && (p.method === 'extend' || p.method === 'deepExtend' || (p.method === 'parsePredictionTicker' && p.args[1] === ref))) {
                t = dict;
            } else if (p.kind === 'dictSet' && p.value === ref || p.kind === 'arrPush' && p.item === ref || p.kind === 'dictLit' || p.kind === 'methodCall' && p.method === 'json') {
                continue;
            } else if (p.kind === 'cast') {
                t = this.ctx.irTypeToGo(p.targetType, { structAsMap: true });
            }
            if (!t || (shape && shape !== t)) return undefined;
            shape = t;
        }
        return shape;
    }

    infer(decl: Decl | Slot, expr?: IRExpr, slot?: number): string | undefined {
        const binding = this.bindings.get(decl);
        if (!binding || binding.unsupported || binding.shapeChecked) return undefined;
        const { reads, writes } = binding;
        if (!expr || expr.kind === 'nullLit') {
            if (reads.some(u => isReceiver(u, 'getLimit')) && writes.length && writes.every(w => w.slot === undefined && (w.expr.kind === 'awaitExpr'
                || isThisCall(w.expr, 'requireValue') && w.expr.args[0]?.kind === 'varRef' && this.refs.get(w.expr.args[0]) === binding))) return this.ctx.q('ArrayCacheInterface');
            return this.join(binding);
        }
        if (!reads.length) return undefined;
        if (slot !== undefined && !writes.length) {
            const type = signerSlot(expr, slot);
            if (type) return type;
        }

        if (slot === undefined && isThisCall(expr, 'safeValue') && expr.args.length === 2) {
            const obj = expr.args[0];
            if (obj.kind === 'propGet' && obj.target.kind === 'thisRef' && obj.prop === 'clients' && !writes.length) return this.ctx.q('ClientInterface');
            if (isThisCall(obj, 'safeDict') && obj.args[0]?.kind === 'propGet' && obj.args[0].target.kind === 'thisRef'
                && obj.args[0].prop === 'ohlcvs' && (!writes.length || this.join(binding) === this.ctx.q('WsArrayCache'))) return this.ctx.q('WsArrayCache');
            if (writes.length && this.join(binding) === dict && this.useType(reads) === dict) return dict;
        }

        if (slot === undefined && this.isUrlRead(expr)
            && writes.every(w => w.slot === undefined && this.isUrlRead(w.expr))
            && reads.some(({ parent, ref }) => parent.kind === 'methodCall' && parent.args[0] === ref && wsUrlConsumers.has(parent.method))
            && reads.every(({ parent }) => parent.kind === 'methodCall' || parent.kind === 'dictLit')) return 'string';

        if (reads.some(u => isReceiver(u, 'append')) && (!writes.length || this.join(binding) === this.ctx.q('WsArrayCache'))) return this.ctx.q('WsArrayCache');
        if (expr.kind === 'varRef' && writes.length && this.join(binding) === dict && this.useType(reads) === dict
            && writes.every(w => isThisCall(w.expr, 'extend') && w.expr.args.some(a => a.kind === 'varRef' && this.refs.get(a) === this.refs.get(expr)))) return dict;
        if (writes.length) return undefined;
        if (slot === undefined && isThisCall(expr, 'handleOption')) {
            const fallback = expr.args[2];
            if (fallback?.kind === 'arrayLit' && reads.every(({ parent: p, ref }) => p.kind === 'arrayLit'
                || (p.kind === 'methodCall' && ((p.method === 'inArray' && p.args[1] === ref) || (p.method === 'omit' && p.args[1] === ref))))) return list;
            if (fallback?.kind === 'dictLit' && reads.every(({ parent: p, ref }) => p.kind === 'methodCall' && safeReaders.has(p.method) && p.args[0] === ref)) return dict;
            if (fallback?.kind === 'intLit' && reads.every(({ parent: p, ref }) => p.kind === 'newExpr' && p.args[0] === ref
                && p.type.kind === 'class' && p.type.name.startsWith('ArrayCache'))) return 'int64';
        }
        if (slot === undefined && isThisCall(expr, 'safeValue') && expr.args.length === 2) {
            if (reads.every(u => isReceiver(u, 'reject'))) return this.ctx.q('*Future');
            if (reads.every(({ parent: p, ref }) => p.kind === 'methodCall' && isThisCall(p, 'arrayConcat') && p.args[1] === ref)) return list;
            if (reads.some(u => u.parent.kind === 'methodCall' && isThisCall(u.parent, 'parseCurrency'))
                && reads.every(({ parent: p, ref }) => p.kind === 'methodCall' && p.args[0] === ref && (p.method === 'parseCurrency' || safeReaders.has(p.method)))) return dict;
            const key = expr.args[1];
            if (key.kind === 'strLit' && key.value === 'fee' && reads.every(u => isNilTest(u) || (u.parent.kind === 'dictSet'
                && u.parent.target.type.kind === 'struct' && u.parent.target.type.name === 'Order' && u.parent.key.kind === 'strLit'
                && u.parent.key.value === key.value && u.parent.value === u.ref))) return dict;
        }
        if (isThisCall(expr, 'sum') && reads.every(({ parent: p, ref }) => p.kind === 'methodCall' && isThisCall(p, 'currencyToPrecision') && p.args[1] === ref)) return '*float64';
        if (isThisCall(expr, 'parseJson') && reads.some(u => !isNilTest(u))) {
            if (reads.every(u => isNilTest(u) || (u.parent.kind === 'assign' && u.parent.target.type.kind === 'array'))) return list;
            if (reads.every(u => isNilTest(u) || (u.parent.kind === 'methodCall' && isThisCall(u.parent, 'handleUnsubscription') && u.parent.args[1] === u.ref))) return dict;
        }
        if (expr.kind === 'arrGet' && expr.type.kind === 'union' && reads.every(({ parent: p, ref }) => p.kind === 'methodCall'
            && isThisCall(p, 'safeString') && p.args[0] === ref && p.args[1]?.type.kind === 'string')) return dict;
        if (reads.some(u => isReceiver(u, 'getLimit'))) return this.ctx.q('ArrayCacheInterface');
        if (reads.some(u => isReceiver(u, 'store'))) return this.ctx.q('IOrderBookSide');
        if (reads.some(u => isReceiver(u, 'limit') || isReceiver(u, 'reset'))) return this.ctx.q('OrderBookInterface');
        if (isThisCall(expr, 'handleOption') && reads.every(({ parent: p, ref }) => {
            if (p.kind !== 'compare' || (p.op !== 'eq' && p.op !== 'neq')) return false;
            const other = p.left === ref ? p.right : p.left;
            return other.kind === 'boolLit' && other.value;
        })) return 'bool';
        if (this.isIntegerSum(expr)) return 'int64';

        if (expr.kind === 'awaitExpr') {
            if (slot === undefined && isThisCall(expr.expr, 'watch')) {
                const ret = this.ctx.currentRetGoType;
                if (ret === this.ctx.q('map[string]Ticker') && reads.every(({ parent: p, ref }) => (p.kind === 'dictSet' && p.value === ref)
                    || (p.kind === 'methodCall' && isThisCall(p, 'filterByArrayTickers') && p.args[0] === ref))) return dict;
                if (ret === this.ctx.q('[]Order') && reads.every(({ parent: p, ref }) => p.kind === 'arrayLit' || (p.kind === 'dictLit'
                    && p.entries.some(e => e.key.kind === 'strLit' && e.key.value === 'info' && e.value === ref)))) return dict;
            }
            if (isThisCall(expr.expr, 'loadAccount') && expr.expr.calleeSig
                && reads.every(({ parent: p, ref }) => p.kind === 'methodCall' && lighterSigners.has(p.method) && p.args[0] === ref)) return this.ctx.q('LighterSigner');
            // A sole return already performs this exact boundary conversion.
            if (slot === undefined && reads.every(u => u.parent.kind === 'returnStmt')) {
                const ret = this.ctx.currentRetGoType;
                if (ret && ret !== 'any' && !ret.startsWith('*')) return ret;
            }
            if (reads.every(({ parent: p, ref }) => p.kind === 'methodCall' && p.args[0] === ref && filterInputs.has(p.method)
                || p.kind === 'returnStmt' && this.ctx.currentRetGoType.startsWith('[]'))) return list;
        }
        // The resolver may carry a value OR a *string (e.g. FindTimeframe).
        if (slot !== undefined && reads.some(({ parent: p, ref }) => p.kind === 'methodCall' && p.method === 'createOHLCVObject' && (p.args[0] === ref || p.args[1] === ref))) return '*string';
        if (expr.kind === 'arrGet' || expr.kind === 'dictGet' || expr.kind === 'awaitExpr' || expr.kind === 'jsonParse' || expr.kind === 'ternary'
            || isThisCall(expr, 'parseJson') || isThisCall(expr, 'safeValue') || isThisCall(expr, 'safeValue2') || isThisCall(expr, 'handleOption')) {
            return this.useType(reads);
        }
        return undefined;
    }
}