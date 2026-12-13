import type { IRExpr, IRMethod, IRStmt } from '../../types.js';

type Call = Extract<IRExpr, { kind: 'methodCall' }>;
type Decl = Extract<IRStmt, { kind: 'varDecl' }>;

// Match the representation in MarketInterface, not the inferred type of
// safeString/safeBool. In particular a missing symbol has become "" whereas
// a missing id is still nil, and linear and inverse are optional flags.
const requiredStrings = new Map([['symbol', 'Symbol'], ['base', 'BaseCurrency'], ['quote', 'QuoteCurrency']]);
const optionalStrings = new Set(['id', 'type', 'baseId', 'quoteId', 'settle', 'settleId', 'id2', 'uppercaseId', 'lowercaseId', 'baseName']);
const requiredFlags = new Set(['spot', 'swap', 'future', 'option', 'contract']);
const optionalFlags = new Set(['active', 'linear', 'inverse', 'margin', 'stock', 'index']);

export function marketRead(call: Call) {
    const [, key, fallback] = call.args;
    if (call.receiver.kind !== 'thisRef' || key?.kind !== 'strLit' || call.args.length > 3) return;
    const field = key.value[0]?.toUpperCase() + key.value.slice(1);
    if (call.method === 'safeBool' && fallback?.kind === 'boolLit' && !fallback.value) {
        if (requiredFlags.has(key.value)) return { field, type: 'bool' };
        if (optionalFlags.has(key.value)) return { field, type: '*bool' };
    }
    if (call.method === 'safeString' && (!fallback || (fallback.kind === 'strLit' && fallback.value === ''))) {
        const required = requiredStrings.get(key.value);
        if (required && fallback) return { field: required, type: 'string' };
        if (optionalStrings.has(key.value)) return { field, type: '*string' };
    }
}

// Reject ambiguous bindings rather than ascribing a sibling's producer to
// a same-named local. Only scan methods with a candidate read.
function checkBinding(method: IRMethod, name: string, declaration: (decl: Decl) => boolean,
    use: (ref: Extract<IRExpr, { kind: 'varRef' }>, parent: IRExpr | IRStmt) => boolean): boolean {
    function check(node: unknown, parent?: IRExpr | IRStmt): boolean {
        if (!node || typeof node !== 'object') return true;
        if (Array.isArray(node)) return node.every(child => check(child, parent));
        const n = node as IRExpr | IRStmt;
        if (n.kind === 'varRef' && n.name === name) return !!parent && use(n, parent);
        if ((n.kind === 'varDecl' && n.name === name && !declaration(n)) || ('varName' in n && n.varName === name)
            || ('targets' in n && n.targets.some(t => t?.name === name)) || (n.kind === 'tryStmt' && n.catchVar === name)
            || (n.kind === 'lambda' && n.params.some(p => p.name === name))) return false;
        return Object.entries(node).every(([key, child]) => key === 'type' || key === 'varType' || key === 'comments'
            || key === 'span' || key === 'calleeSig' || check(child, n));
    }
    return check(method.body);
}

// A struct snapshot is safe only when every use is one of the reads above.
export function readOnlyMarket(method: IRMethod, decl: Decl): boolean {
    if (!decl.isConst || decl.isMutated || decl.init?.kind !== 'methodCall' || decl.init.receiver.kind !== 'thisRef'
        || decl.init.method !== 'market' || decl.init.type.kind !== 'struct' || decl.init.type.name !== 'MarketInterface'
        || method.params.some(p => p.name === decl.name)) return false;
    // Keep an isolated string lookup cheap, especially in symbol loops.
    let reads = 0;
    let flag = false;
    return checkBinding(method, decl.name, d => d === decl, (ref, parent) => {
        if (parent.kind !== 'methodCall' || parent.args[0] !== ref || !marketRead(parent)) return false;
        reads++;
        flag ||= parent.method === 'safeBool';
        return true;
    }) && (flag || reads > 1);
}

// Decoded payloads have plain values (including untyped nil), unlike caller
// options, which can contain boxed pointers and typed-nil containers.
export function decodedPayload(method: IRMethod, name: string, ws: boolean): boolean {
    const [client, message] = method.params;
    const frame = ws && method.name === 'handleMessage' && client?.type.kind === 'class' && client.type.name === 'Client'
        && message?.type.kind === 'dict';
    const parameter = method.params.some(p => p.name === name);
    if (parameter && !(frame && name === message.name)) return false;
    let declared = parameter;
    let decoded = parameter;
    function producer(value?: IRExpr): boolean {
        if (!value || value.kind === 'nullLit') return true;
        if (value.kind !== 'awaitExpr' || value.expr.kind !== 'methodCall' || value.expr.receiver.kind !== 'thisRef'
            || !(value.expr.isImplicitApi || value.expr.method === 'fetch')) return false;
        decoded = true;
        return true;
    }
    return checkBinding(method, name, decl => {
        // Sibling blocks can each declare their own response: require every
        // declaration and every later assignment to have a decoded producer.
        if (parameter) return false;
        declared = true;
        return producer(decl.init);
    }, (ref, parent) => {
        if (parent.kind === 'assign' && parent.target === ref) return producer(parent.value);
        return !((parent.kind === 'dictSet' || parent.kind === 'propSet' || parent.kind === 'compoundAssign') && parent.target === ref);
    }) && declared && decoded;
}