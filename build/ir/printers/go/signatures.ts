import { isNullableType, unwrapNullable, type IRExpr, type IRMethod, type IRParam, type IRStmt, type IRType } from '../../types.js';
import { forEachIRChild, type IRNode } from '../../walk.js';

type Call = Extract<IRExpr, { kind: 'methodCall' }>;
interface Binding {
    param?: IRParam;
    init?: IRExpr;
    integer?: boolean;
    compound?: boolean;
    writes?: IRExpr[];
    tag?: 'array' | 'pointer' | 'requiredString' | 'payload';
}

// A number alias inside a tuple can be erased by the checker. The spelling
// on the declaration survives on both a local method and a resolved Pro call.
function integerAnnotation(raw?: string, slot?: number): boolean {
    if (slot === undefined) return raw === 'int';
    const type = raw?.trim();
    const tuple = type?.startsWith('Promise<') && type.endsWith('>') ? type.slice(8, -1).trim() : type;
    return !!tuple && /^\[[\w\s,]+\]$/.test(tuple) && tuple.slice(1, -1).split(',')[slot]?.trim() === 'int';
}

function canBeArray(type: IRType): boolean {
    if (type.kind === 'nullable') return canBeArray(type.inner);
    if (type.kind === 'union') return type.members.some(canBeArray);
    return type.kind === 'array' || type.kind === 'tuple';
}

// Collect direct calls once, before planning any signature: helpers may be
// declared after their callers. Keep lexical identity through nested blocks.
export class GoSignatureFacts {
    private readonly calls = new Map<string, Call[]>();
    private readonly forwardedStrings = new WeakSet<IRExpr>();
    private readonly escaped = new Set<string>();
    private readonly nullable = new WeakSet<IRParam>();
    private readonly dynamic = new WeakSet<IRParam>();
    private readonly inputs = new WeakMap<IRParam, IRType>();
    private readonly parameterRefs = new WeakMap<IRExpr, IRParam>();
    private readonly integers = new WeakSet<IRParam>();
    private readonly integerResults = new Set<string>();
    private arrayPayload = false;
    private arrayRequest = false;
    private nullableUrl = false;

    constructor(methods: IRMethod[], channelType: (name: string) => string | undefined, baseType: (name: string) => string | undefined) {
        const refs = new WeakMap<IRExpr, Binding>();
        const returns = new Map<IRMethod, IRExpr[]>();
        const candidates = new Set(methods.map(m => m.name));
        const spawned = new Map<string, IRExpr[][]>();
        const spawnTargets = new WeakSet<IRExpr>();
        const openCallbacks = new Set<string>();
        const floats = new WeakSet<IRParam>();
        const floatResults = new Set<string>();
        const bounds = new Map<IRParam, Set<string>>();
        const integerSlot = (expr: IRExpr, slot: number): boolean => {
            if (expr.kind === 'awaitExpr' || expr.kind === 'paren') return integerSlot(expr.expr, slot);
            const binding = refs.get(expr);
            if (binding?.init && !binding.compound && !binding.writes) return integerSlot(binding.init, slot);
            return expr.kind === 'methodCall' && integerAnnotation(expr.calleeSig?.rawReturnTypeName, slot);
        };
        const scalar = (expr: IRExpr): IRParam | undefined => {
            if (expr.kind === 'cast' || expr.kind === 'paren') return scalar(expr.expr);
            return refs.get(expr)?.param;
        };
        // A runtime shape test can be on a fallback alias of the parameter
        // (e.g. a decoded message or the original, unwrapped message).
        const testShape = (expr: IRExpr, check: Extract<IRExpr, { kind: 'typeCheck' }>['check']): void => {
            if (expr.kind === 'cast' || expr.kind === 'paren') return testShape(expr.expr, check);
            if (expr.kind === 'ternary') {
                testShape(expr.thenExpr, check);
                // A wrapper's decoded data may be an array without making its envelope one.
                const read = expr.thenExpr;
                const envelope = check === 'isArray' && read.kind === 'methodCall' && read.method === 'safeDict'
                    && read.receiver.kind === 'thisRef' && scalar(expr.elseExpr)?.type.kind === 'dict'
                    && read.args[0] && scalar(read.args[0]) === scalar(expr.elseExpr);
                if (!envelope) testShape(expr.elseExpr, check);
            }
            const binding = refs.get(expr);
            if (binding?.init && !binding.writes && !binding.compound) testShape(binding.init, check);
            const param = binding?.param;
            if (!param) return;
            const kind = unwrapNullable(param.type).kind;
            if (check === 'isArray' ? !canBeArray(param.type)
                : check === 'isString' ? kind !== 'string'
                : check === 'isNumber' ? kind !== 'float' && kind !== 'int'
                : check === 'isBool' ? kind !== 'bool'
                : check === 'isDict' && kind !== 'dict' && kind !== 'struct') this.dynamic.add(param);
        };
        const arrayArg = (arg: IRExpr | undefined, scope: Map<string, Binding>): boolean => {
            if (!arg) return false;
            if (arg.kind === 'cast' || arg.kind === 'paren') return arrayArg(arg.expr, scope);
            return arg.kind === 'arrayLit' || canBeArray(arg.type) || (arg.kind === 'varRef' && scope.get(arg.name)?.tag === 'array');
        };
        const stringChannel = (arg: IRExpr | undefined) => arg?.kind === 'awaitExpr' && arg.expr.kind === 'methodCall'
            && arg.expr.receiver.kind === 'thisRef' && channelType(arg.expr.method) === '*string';
        for (const method of methods) {
            if (method.name === 'describe') continue;
            const bindings = new Map<string, Binding>();
            for (const p of method.params) {
                const tag = !p.isOptional && !p.defaultValue && p.type.kind === 'string' ? 'requiredString' : undefined;
                bindings.set(p.name, { param: p, tag });
            }
            if (method.name === 'sign' && method.params[3]) bindings.get(method.params[3].name)!.tag = 'payload';
            for (const comment of method.comments?.leading ?? []) {
                if (comment.kind !== 'jsdoc' || method.isOverride || method.baseDeclaringClass) continue;
                for (const [, type, name] of comment.text.matchAll(/@param\s+\{(int|integer|float)\}\s+\[?(\w+)(?=[\s=\]])/gi)) {
                    const p = bindings.get(name)?.param;
                    if (p?.type.kind === 'float') (type.toLowerCase() === 'float' ? floats : this.integers).add(p);
                }
                if (/@returns?\s+\{int(?:eger)?\}/i.test(comment.text)) this.integerResults.add(method.name);
                if (/@returns?\s+\{float\}/i.test(comment.text)) floatResults.add(method.name);
            }
            let lambdaDepth = 0;
            let curScope: Map<string, Binding> = bindings;
            const visitCur = (child: IRNode): void => visit(child, curScope);
            const visitBlock = (stmts: readonly IRStmt[] | undefined, scope: Map<string, Binding>): void => {
                if (!stmts || !stmts.length) return;
                let block = scope;
                for (let i = 0; i < stmts.length; i++) {
                    const k = stmts[i].kind;
                    if (k === 'varDecl' || k === 'arrayDestructure' || k === 'objectDestructure') {
                        block = new Map(scope);
                        break;
                    }
                }
                for (let i = 0; i < stmts.length; i++) visit(stmts[i], block);
            };
            const visit = (node: IRNode | undefined, scope: Map<string, Binding>): void => {
                if (!node) return;
                if (node.kind === 'varRef') {
                    const binding = scope.get(node.name);
                    if (binding) refs.set(node, binding);
                    if (binding?.param?.type.kind === 'any') this.parameterRefs.set(node, binding.param);
                    return;
                } else if (node.kind === 'varDecl') {
                    visit(node.init, scope);
                    const tag = node.isConst && stringChannel(node.init) ? 'pointer'
                        : node.isConst && arrayArg(node.init, scope) ? 'array' : undefined;
                    scope.set(node.name, { init: node.init, tag, integer: node.rawTypeName === 'int' });
                    return;
                } else if (node.kind === 'arrayDestructure' || node.kind === 'objectDestructure') {
                    visit(node.init, scope);
                    for (const [slot, target] of node.targets.entries()) {
                        if (!target) continue;
                        if (node.kind === 'arrayDestructure' && node.isConst && integerSlot(node.init, slot)) {
                            scope.set(target.name, { integer: true });
                        } else scope.delete(target.name);
                    }
                    return;
                } else if (node.kind === 'lambda') {
                    scope = new Map(scope);
                    for (const p of node.params) scope.delete(p.name);
                    lambdaDepth++;
                    if (Array.isArray(node.body)) visitBlock(node.body, scope);
                    else visit(node.body, scope);
                    lambdaDepth--;
                    return;
                } else if (node.kind === 'forOf' || node.kind === 'forIn' || node.kind === 'forRange') {
                    scope = new Map(scope);
                    if (node.kind === 'forRange') scope.set(node.varName, { integer: true });
                    else scope.delete(node.varName);
                } else if (node.kind === 'forLoop') {
                    scope = new Map(scope);
                } else if (node.kind === 'tryStmt' && node.catchVar) {
                    visitBlock(node.tryBody, scope);
                    const caught = new Map(scope);
                    caught.delete(node.catchVar);
                    visitBlock(node.catchBody, caught);
                    visitBlock(node.finallyBody, scope);
                    return;
                } else if (node.kind === 'returnStmt' && node.value && !lambdaDepth && method.returnType.kind === 'float') {
                    const values = returns.get(method) ?? [];
                    values.push(node.value);
                    returns.set(method, values);
                } else if ((node.kind === 'assign' || node.kind === 'compoundAssign') && node.target.kind === 'varRef') {
                    const binding = scope.get(node.target.name);
                    if (binding) {
                        if (node.kind === 'compoundAssign') binding.compound = true;
                        else (binding.writes ??= []).push(node.value);
                    }
                } else if (node.kind === 'propGet' && node.target.kind === 'thisRef' && node.isMethodRef) {
                    this.escaped.add(node.prop);
                    if (!spawnTargets.has(node)) openCallbacks.add(node.prop);
                } else if (node.kind === 'methodCall' && node.receiver.kind === 'thisRef') {
                    // Implicit endpoints forward the first argument as the fourth
                    // parameter of sign, even when its TS annotation says Dict.
                    const payload = node.isImplicitApi ? node.args[0]
                        : ['sign', 'request', 'fetch2'].includes(node.method) ? node.args[3] : undefined;
                    if (arrayArg(payload, scope)) this.arrayPayload = true;
                    if (node.method === 'requestPrivate' && arrayArg(node.args[1], scope)) this.arrayRequest = true;
                    const first = node.args[0];
                    if (node.method === 'spawn' && first?.kind === 'propGet' && first.target.kind === 'thisRef' && first.isMethodRef) {
                        spawnTargets.add(first);
                        const sites = spawned.get(first.prop) ?? [];
                        sites.push(node.args.slice(1));
                        spawned.set(first.prop, sites);
                    }
                    if (node.method === 'unSubscribe' && first && (isNullableType(first.type) || stringChannel(first)
                        || (first.kind === 'varRef' && scope.get(first.name)?.tag === 'pointer'))) this.nullableUrl = true;
                    if (!node.isImplicitApi && (candidates.has(node.method) || node.calleeSig?.params.some(p => p.type.kind === 'float'))) {
                        const sites = this.calls.get(node.method) ?? [];
                        sites.push(node);
                        this.calls.set(node.method, sites);
                        for (const arg of node.args) {
                            if (arg.kind === 'varRef' && scope.get(arg.name)?.tag === 'requiredString') this.forwardedStrings.add(arg);
                        }
                    }
                } else if (method.name === 'sign' && ((node.kind === 'typeCheck' && node.check === 'isArray')
                    || node.kind === 'arrGet' || node.kind === 'arrSlice' || node.kind === 'arrLen' || node.kind === 'arrPush')
                    && node.target.kind === 'varRef' && scope.get(node.target.name)?.tag === 'payload') {
                    this.arrayPayload = true;
                }
                switch (node.kind) {
                case 'ifStmt':
                    visit(node.cond, scope);
                    visitBlock(node.thenBody, scope);
                    visitBlock(node.elseBody, scope);
                    break;
                case 'forRange':
                    visit(node.start, scope);
                    visit(node.end, scope);
                    visit(node.step, scope);
                    visitBlock(node.body, scope);
                    break;
                case 'forLoop':
                    visit(node.init, scope);
                    visit(node.cond, scope);
                    visit(node.update, scope);
                    visitBlock(node.body, scope);
                    break;
                case 'forOf':
                    visit(node.iterable, scope);
                    visitBlock(node.body, scope);
                    break;
                case 'forIn':
                    visit(node.object, scope);
                    visitBlock(node.body, scope);
                    break;
                case 'whileStmt':
                    visit(node.cond, scope);
                    visitBlock(node.body, scope);
                    break;
                case 'switchStmt':
                    visit(node.discr, scope);
                    for (let i = 0; i < node.cases.length; i++) {
                        const c = node.cases[i];
                        if (c.test) visit(c.test, scope);
                        visitBlock(c.body, scope);
                    }
                    break;
                case 'tryStmt':
                    visitBlock(node.tryBody, scope);
                    visitBlock(node.catchBody, scope);
                    visitBlock(node.finallyBody, scope);
                    break;
                case 'blockStmt':
                    visitBlock(node.body, scope);
                    break;
                default: {
                    const prevScope = curScope;
                    curScope = scope;
                    forEachIRChild(node, visitCur);
                    curScope = prevScope;
                }
                }
                if (node.kind === 'typeCheck' && node.check !== 'isNull') testShape(node.target, node.check);
                const checked = node.kind === 'compare' ? (node.left.kind === 'nullLit' ? node.right : node.right.kind === 'nullLit' ? node.left : undefined)
                    : node.kind === 'typeCheck' && node.check === 'isNull' ? node.target : undefined;
                const param = checked && scalar(checked);
                if (param) this.nullable.add(param);
                if (node.kind === 'compare' && node.right.kind === 'intLit' && (node.op === 'lt' || node.op === 'gt')) {
                    const input = scalar(node.left);
                    if (input?.type.kind === 'float') {
                        const limits = bounds.get(input) ?? new Set<string>();
                        limits.add(node.op);
                        bounds.set(input, limits);
                    }
                }
            };
            visitBlock(method.body, bindings);
        }

        // Carry unanimous concrete inputs through unmodified parameter forwards.
        const input = (arg: IRExpr): IRType | undefined => {
            const ref = refs.get(arg);
            const type = unwrapNullable(arg.type);
            if (type.kind === 'dict' || (type.kind === 'struct' && type.name === 'MarketInterface')) return { kind: 'dict', value: { kind: 'any' } };
            if (ref?.writes || ref?.compound) return;
            if (type.kind === 'class' && type.name === 'OrderBook') return type;
            if (arg.kind === 'strLit' || (arg.type.kind === 'float' && ref?.param?.type.kind === 'float' && !ref.param.isOptional)) return arg.type;
            return ref?.param && this.inputs.get(ref.param);
        };
        let changed: boolean;
        do {
            changed = false;
            for (const method of methods) {
                if (method.isOverride || method.baseDeclaringClass || openCallbacks.has(method.name)) continue;
                for (const [i, p] of method.params.entries()) {
                    if (p.type.kind !== 'any' || p.isRest || this.dynamic.has(p) || this.inputs.has(p)) continue;
                    const args = (this.calls.get(method.name) ?? []).map(site => site.args[i]);
                    for (const site of spawned.get(method.name) ?? []) args.push(site[i]);
                    const supplied = args.filter(a => a && a.kind !== 'nullLit');
                    if (!supplied.length || (supplied.length !== args.length && p.defaultValue?.kind !== 'nullLit')) continue;
                    const type = input(supplied[0]);
                    if (!type || (p.isOptional && type.kind !== 'dict') || !supplied.every(a => input(a)?.kind === type.kind)) continue;
                    this.inputs.set(p, type);
                    changed = true;
                }
            }
        } while (changed);

        // The TS checker widens many integer producers to number. Prove each
        // argument on every call, including forwards through other helpers.
        // Never take a single integer use as proof for a mixed numeric slot.
        const checkingWrites = new Set<Binding>();
        const integer = (expr: IRExpr): boolean => {
            if (expr.kind === 'cast' || expr.kind === 'paren') return integer(expr.expr);
            if (expr.kind === 'varRef') {
                const binding = refs.get(expr);
                if (!binding) return unwrapNullable(expr.type).kind === 'int';
                if (binding.compound) return false;
                // Induction over a loop-carried integer: prove its seed first,
                // then assume that invariant only while verifying every write.
                if (checkingWrites.has(binding)) return true;
                const source = binding.param ? this.integers.has(binding.param) || unwrapNullable(binding.param.type).kind === 'int' || integerAnnotation(binding.param.rawTypeName)
                    : binding.integer || (binding.init ? integer(binding.init) : unwrapNullable(expr.type).kind === 'int');
                if (!source || !binding.writes) return source;
                checkingWrites.add(binding);
                const result = binding.writes.every(integer);
                checkingWrites.delete(binding);
                return result;
            }
            if (expr.kind === 'ternary') return integer(expr.thenExpr) && integer(expr.elseExpr);
            if (expr.kind === 'arrGet' && expr.index.kind === 'intLit' && integerSlot(expr.target, expr.index.value)) return true;
            if (expr.kind === 'numAdd' || expr.kind === 'arith') {
                if (expr.kind === 'arith' && (expr.op === 'div' || expr.op === 'pow')) return false;
                return integer(expr.left) && (!expr.right || integer(expr.right));
            }
            if (expr.kind === 'methodCall' && expr.receiver.kind === 'thisRef' && !expr.isImplicitApi) {
                if (candidates.has(expr.method)) return this.integerResults.has(expr.method) || expr.type.kind === 'int';
                if (expr.method === 'sum') return expr.args.length > 0 && expr.args.every(integer);
                const result = baseType(expr.method);
                if (result) return result === 'int64' || result === '*int64';
            }
            return expr.kind === 'intLit' || unwrapNullable(expr.type).kind === 'int';
        };
        do {
            changed = false;
            for (const method of methods) {
                if (method.baseDeclaringClass || method.isOverride || this.escaped.has(method.name)) continue;
                const sites = this.calls.get(method.name);
                for (const [i, p] of method.params.entries()) {
                    if (p.type.kind !== 'float' || p.isOptional || this.integers.has(p) || floats.has(p)) continue;
                    // A numeric type discriminator may be called only by a
                    // subclass. Its range validation supplies the two bounds.
                    if (sites?.length ? sites.every(site => site.args[i] && integer(site.args[i]))
                        : p.name === 'type' && bounds.get(p)?.size === 2) {
                        this.integers.add(p);
                        changed = true;
                    }
                }
                const results = returns.get(method);
                if (results?.length && !floatResults.has(method.name) && !this.integerResults.has(method.name) && results.every(integer)) {
                    this.integerResults.add(method.name);
                    changed = true;
                }
            }
        } while (changed);
    }

    integerParam(name: string, p: IRParam, index: number): boolean {
        if (this.integers.has(p) || integerAnnotation(p.rawTypeName)) return true;
        if ((name === 'customParseBidAsk' || name === 'customParseOrderBook') && p.type.kind === 'float'
            && (p.name === 'priceKey' || p.name === 'amountKey')) return true;
        // The resolved declaration on a subclass has no body or JSDoc.
        const sites = this.calls.get(name);
        return p.name === 'type' && !!sites?.length && sites.every(site => site.calleeSig?.params[index] === p && site.args[index]?.kind === 'intLit');
    }

    integerReturn(name: string, raw?: string, slot?: number): boolean {
        return integerAnnotation(raw, slot) || (slot === undefined && this.integerResults.has(name));
    }

    nullChecked(p: IRParam): boolean {
        return this.nullable.has(p);
    }

    runtimeTested(p: IRParam): boolean {
        return this.dynamic.has(p);
    }

    inputType(p: IRParam): IRType {
        return this.inputs.get(p) ?? p.type;
    }

    mixedInput(expr: Extract<IRExpr, { kind: 'ternary' }>): boolean {
        return expr.type.kind === 'string' && [expr.thenExpr, expr.elseExpr].some(arg => {
            const param = this.parameterRefs.get(arg);
            return param && this.inputs.get(param)?.kind === 'float';
        });
    }

    hasCalls(name: string): boolean {
        return this.calls.has(name);
    }

    payloadType(name: string, index: number, type: IRType): string | undefined {
        if (name === 'sign' && index === 3 && this.arrayPayload) return 'any';
        if (name === 'requestPrivate' && index === 1 && this.arrayRequest) return 'any';
        if (name === 'unSubscribe' && index === 0 && type.kind === 'string' && this.nullableUrl) return '*string';
        return undefined;
    }

    // These are internal calls, not options-based public wrappers. Leave
    // polymorphic key types and methods used as callbacks on the variadic ABI.
    concreteHelper(name: string, params: IRParam[], own?: IRMethod): boolean {
        if (this.escaped.has(name) || ((own?.baseDeclaringClass || own?.isOverride) && name !== 'parseOHLCVs')) return false;
        if (name === 'customParseOrderBook') {
            // Pro may call the inherited REST implementation; use only the
            // declaration shape, also available on the resolved callee.
            return params.length === 8 && params[5].type.kind === 'float' && params[6].type.kind === 'float'
                && params[7].name === 'market';
        }
        if (name === 'customParseBidAsk') {
            return params.length === 4 && params[1].type.kind === 'float' && params[2].type.kind === 'float'
                && params[3].name === 'market';
        }
        const sites = this.calls.get(name);
        if (sites?.some(c => c.args.length > params.length)) return false;
        // Resolved inherited signatures retain the default flag but not the literal.
        return params.some(p => {
            if (!p.isOptional) return false;
            const kind = unwrapNullable(p.type).kind;
            if (kind === 'bool') return !own || p.defaultValue?.kind === 'boolLit' || (!sites?.length && p.defaultValue?.kind === 'nullLit');
            return kind === 'int' && p.defaultValue?.kind === 'intLit';
        }) && params.every(p => !p.isRest && (!p.isOptional || p.defaultValue?.kind === 'boolLit'
            || p.defaultValue?.kind === 'dictLit' || p.defaultValue?.kind === 'nullLit' || p.defaultValue?.kind === 'intLit'
            || p.defaultValue?.kind === 'strLit' || (!own && 'hasDefault' in p && p.hasDefault)));
    }

    // A public options wrapper can require a value even where the shared
    // core accepts a pointer. Never narrow unified overrides or absent args.
    wrapperType(method: IRMethod, index: number, core: string): string | undefined {
        if (method.baseDeclaringClass || method.isOverride || this.escaped.has(method.name)) return undefined;
        const param = method.params[index];
        if (param.isOptional || param.defaultValue || param.isRest) return undefined;
        const sites = this.calls.get(method.name);
        if (!sites?.length || sites.some(c => !c.args[index])) return undefined;
        const args = sites.map(c => c.args[index]);
        const numeric = args.every(a => a.type.kind === 'int' || a.type.kind === 'float');
        if (method.name.startsWith('fetch')) {
            if (core === 'any' && param.name === 'params' && method.params.length === 1 && args.every(a => a.type.kind === 'dict')) return 'map[string]any';
            if (core === '*int64' && numeric && args.some(a => a.type.kind === 'int')) return 'int64';
            // A guarded nullable local can also have a string flow type. Require
            // a literal or a non-optional caller parameter as evidence of the ABI.
            if (core === '*string' && args.every(a => a.type.kind === 'string')
                && args.some(a => a.kind === 'strLit' || this.forwardedStrings.has(a))) return 'string';
        }
        // The create-order facade takes an amount by value. Batch/edit calls
        // can still forward a nullable amount directly to the core.
        const result = method.returnType.kind === 'promise' ? method.returnType.inner : method.returnType;
        if (core === '*float64' && param.name === 'amount' && method.name.startsWith('create')
            && (numeric || (result.kind === 'struct' && result.name === 'PredictionOrder'))) return 'float64';
        return undefined;
    }
}
