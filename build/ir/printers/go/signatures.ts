import { isNullableType, type IRExpr, type IRMethod, type IRParam, type IRStmt, type IRType } from '../../types.js';

type Call = Extract<IRExpr, { kind: 'methodCall' }>;
type Binding = 'array' | 'pointer' | 'requiredString' | 'payload';

function canBeArray(type: IRType): boolean {
    if (type.kind === 'nullable') return canBeArray(type.inner);
    if (type.kind === 'union') return type.members.some(canBeArray);
    return type.kind === 'array' || type.kind === 'tuple';
}

// Collect direct calls once, before planning any signature: helpers may be
// declared after their callers. Only follow const bindings in their own block.
export class GoSignatureFacts {
    private readonly calls = new Map<string, Call[]>();
    private readonly forwardedStrings = new WeakSet<IRExpr>();
    private readonly escaped = new Set<string>();
    private arrayPayload = false;
    private arrayRequest = false;
    private nullableUrl = false;

    constructor(methods: IRMethod[], channelType: (name: string) => string | undefined) {
        const candidates = new Set(methods.filter(m => !m.baseDeclaringClass && !m.isOverride
            && (m.isAsync || m.returnType.kind === 'promise') && /^(?:fetch|create|subscribe|unSubscribe|negotiate)/.test(m.name))
            .map(m => m.name));
        const arrayArg = (arg: IRExpr | undefined, scope: Map<string, Binding>): boolean => {
            if (!arg) return false;
            if (arg.kind === 'cast' || arg.kind === 'paren') return arrayArg(arg.expr, scope);
            return arg.kind === 'arrayLit' || canBeArray(arg.type) || (arg.kind === 'varRef' && scope.get(arg.name) === 'array');
        };
        const stringChannel = (arg: IRExpr | undefined) => arg?.kind === 'awaitExpr' && arg.expr.kind === 'methodCall'
            && arg.expr.receiver.kind === 'thisRef' && channelType(arg.expr.method) === '*string';
        for (const method of methods) {
            if (method.name === 'describe') continue;
            const bindings = new Map<string, Binding>();
            for (const p of method.params) {
                if (!p.isOptional && !p.defaultValue && p.type.kind === 'string') bindings.set(p.name, 'requiredString');
            }
            if (method.name === 'sign' && method.params[3]) bindings.set(method.params[3].name, 'payload');
            const visit = (value: unknown, scope: Map<string, Binding>): void => {
                if (!value || typeof value !== 'object') return;
                if (Array.isArray(value)) {
                    const block = new Map(scope);
                    for (const item of value) visit(item, block);
                    return;
                }
                const node = value as IRExpr | IRStmt;
                if (node.kind === 'varDecl') {
                    if (node.isConst && stringChannel(node.init)) scope.set(node.name, 'pointer');
                    else if (node.isConst && arrayArg(node.init, scope)) scope.set(node.name, 'array');
                    else scope.delete(node.name);
                } else if (node.kind === 'arrayDestructure' || node.kind === 'objectDestructure') {
                    for (const target of node.targets) if (target) scope.delete(target.name);
                } else if (node.kind === 'lambda') {
                    scope = new Map(scope);
                    for (const p of node.params) scope.delete(p.name);
                } else if (node.kind === 'forOf' || node.kind === 'forIn' || node.kind === 'forRange') {
                    scope = new Map(scope);
                    scope.delete(node.varName);
                } else if (node.kind === 'propGet' && node.target.kind === 'thisRef' && node.isMethodRef) {
                    this.escaped.add(node.prop);
                } else if (node.kind === 'methodCall' && node.receiver.kind === 'thisRef') {
                    // Implicit endpoints forward the first argument as the fourth
                    // parameter of sign, even when its TS annotation says Dict.
                    const payload = node.isImplicitApi ? node.args[0]
                        : ['sign', 'request', 'fetch2'].includes(node.method) ? node.args[3] : undefined;
                    if (arrayArg(payload, scope)) this.arrayPayload = true;
                    if (node.method === 'requestPrivate' && arrayArg(node.args[1], scope)) this.arrayRequest = true;
                    const first = node.args[0];
                    if (node.method === 'unSubscribe' && first && (isNullableType(first.type) || stringChannel(first)
                        || (first.kind === 'varRef' && scope.get(first.name) === 'pointer'))) this.nullableUrl = true;
                    if (!node.isImplicitApi && candidates.has(node.method)) {
                        const sites = this.calls.get(node.method) ?? [];
                        sites.push(node);
                        this.calls.set(node.method, sites);
                        for (const arg of node.args) {
                            if (arg.kind === 'varRef' && scope.get(arg.name) === 'requiredString') this.forwardedStrings.add(arg);
                        }
                    }
                } else if (method.name === 'sign' && ((node.kind === 'typeCheck' && node.check === 'isArray')
                    || node.kind === 'arrGet' || node.kind === 'arrSlice' || node.kind === 'arrLen' || node.kind === 'arrPush')
                    && node.target.kind === 'varRef' && scope.get(node.target.name) === 'payload') {
                    this.arrayPayload = true;
                }
                // Visit statement blocks, expression children and literal entries,
                // not checker signatures, comments, spans or recursive IR types.
                for (const [key, child] of Object.entries(value)) {
                    if (key !== 'type' && key !== 'span' && key !== 'calleeSig' && key !== 'comments' && !key.endsWith('Type')) visit(child, scope);
                }
            };
            visit(method.body, bindings);
        }
    }

    payloadType(name: string, index: number, type: IRType): string | undefined {
        if (name === 'sign' && index === 3 && this.arrayPayload) return 'any';
        if (name === 'requestPrivate' && index === 1 && this.arrayRequest) return 'any';
        if (name === 'unSubscribe' && index === 0 && type.kind === 'string' && this.nullableUrl) return '*string';
        return undefined;
    }

    // These are internal calls, not options-based public wrappers. Leave
    // polymorphic key types and methods used as callbacks on the variadic ABI.
    concreteHelper(name: string, params: IRParam[]): boolean {
        if (this.escaped.has(name)) return false;
        if (name === 'customParseOrderBook') {
            // Pro may call the inherited REST implementation; use only the
            // declaration shape, also available on the resolved callee.
            return params.length === 8 && params[5].type.kind === 'float' && params[6].type.kind === 'float'
                && params[7].name === 'market';
        }
        if (name !== 'subscribe' && name !== 'unSubscribe' && name !== 'negotiate') return false;
        const sites = this.calls.get(name);
        return !!sites?.length && sites.every(c => c.args.length <= params.length)
            && params.some(p => p.type.kind === 'bool' && p.defaultValue?.kind === 'boolLit')
            && params.every(p => !p.isRest && (!p.isOptional || p.defaultValue?.kind === 'boolLit'
                || p.defaultValue?.kind === 'dictLit' || p.defaultValue?.kind === 'nullLit'));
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
            if (core === 'float64' && args.every(a => a.kind === 'intLit')) return 'int64';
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
