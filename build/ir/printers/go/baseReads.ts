// BaseExchange declares SafeDict itself, so the venue printer's inherited
// reader rules cannot fire here. Keep the public any result for boxed reads;
// only project a dictionary at a consumer that actually wants one.
import type { IRExpr, IRStmt } from '../../types.js';
import { emitExpr, safeGoName, type GoEmitCtx, type GoExprResult } from '../go.js';
import { collectionReadUse } from './reads.js';
import { structUse } from './structs.js';

type Call = Extract<IRExpr, { kind: 'methodCall' }>;
type Decl = Extract<IRStmt, { kind: 'varDecl' }>;
const dict = 'map[string]any';

function callTo<N extends string>(expr: IRExpr | undefined, name: N): expr is Call & { method: N } {
    return expr?.kind === 'methodCall' && expr.receiver.kind === 'thisRef' && !expr.isImplicitApi && expr.method === name;
}

function field(expr: IRExpr, name: string): boolean {
    return expr.kind === 'propGet' && expr.target.kind === 'thisRef' && expr.prop === name;
}

function ref(expr: IRExpr | undefined, name: string): boolean {
    return expr?.kind === 'varRef' && expr.name === name;
}

function mentions(node: unknown, name: string): boolean {
    if (!node || typeof node !== 'object') return false;
    if (Array.isArray(node)) return node.some(child => mentions(child, name));
    if (ref(node as IRExpr, name)) return true;
    return Object.entries(node).some(([key, child]) => key !== 'type' && key !== 'varType' && key !== 'calleeSig'
        && key !== 'comments' && key !== 'span' && mentions(child, name));
}

function stringKey(ctx: GoEmitCtx, key: IRExpr): GoExprResult | undefined {
    if (key.kind === 'strLit') return emitExpr(ctx, key);
    if (key.kind !== 'varRef') return;
    const goType = ctx.lookupVarType(key.name);
    if (goType === 'string' || goType === '*string') return { code: safeGoName(key.name), goType };
}

// Reuse a checked slice or presence bit only at the exact dominated node.
const bindings = new WeakMap<GoEmitCtx, WeakMap<IRExpr, string>>();
function bind(ctx: GoEmitCtx, expr: IRExpr, name: string): void {
    const entries = bindings.get(ctx) ?? new WeakMap<IRExpr, string>();
    entries.set(expr, name);
    bindings.set(ctx, entries);
}

// Keep a zero-valued struct distinct from a missing row. Only a terminal
// throw/return pair can consume a row without a map projection.
function rowGuard(ctx: GoEmitCtx, decl: Decl): IRExpr | undefined {
    function find(body: IRStmt[]): IRExpr | undefined {
        const i = body.indexOf(decl);
        if (i < 0) {
            for (const stmt of body) {
                if (stmt.kind !== 'ifStmt') continue;
                const guard = find(stmt.thenBody) ?? (stmt.elseBody && find(stmt.elseBody));
                if (guard) return guard;
            }
            return;
        }
        const test = body[i + 1];
        if (test?.kind !== 'ifStmt' || test.thenBody.length !== 1 || test.thenBody[0].kind !== 'throwStmt'
            || test.cond.kind !== 'compare' || test.cond.op !== 'eq' || !ref(test.cond.left, decl.name) || test.cond.right.kind !== 'nullLit') return;
        const tail = test.elseBody ?? body.slice(i + 2);
        if ((test.elseBody && i + 2 !== body.length) || tail.length !== 1 || tail[0].kind !== 'returnStmt'
            || mentions(test.thenBody[0].expr, decl.name)) return;
        const value = tail[0].value;
        if (ref(value?.kind === 'cast' ? value.expr : value, decl.name)) return test.cond;
    }
    for (const method of ctx.ownMethods.values()) {
        const guard = find(method.body);
        if (guard) return guard;
    }
}

function guardedRow(ctx: GoEmitCtx, decl: Decl, call: Call, indent: string): string[] | undefined {
    const [obj, key] = call.args;
    if (!ctx.inAsyncBody || !decl.isConst || decl.isMutated || call.args.length !== 2 || obj.kind !== 'varRef') return;
    const type = ctx.currentRetGoType;
    const source = ctx.lookupVarType(obj.name);
    const table = source === `map[string]${type}` && obj.type.kind === 'dict' && obj.type.value.kind === 'struct';
    const slice = source === `[]${type}` && obj.type.kind === 'array' && obj.type.elem.kind === 'struct';
    if (!table && !slice) return;
    const k = slice && key.kind === 'intLit' && key.value >= 0 ? emitExpr(ctx, key) : table ? stringKey(ctx, key) : undefined;
    if (!k || ctx.lookupVarType(decl.name) !== undefined) return;
    const guard = rowGuard(ctx, decl);
    if (!guard) return;
    const ok = ctx.nextTmp('found');
    bind(ctx, guard, ok);
    const row = ctx.declareVar(decl.name, type);
    const container = safeGoName(obj.name);
    if (slice) return [
        `${indent}var ${row} ${type}`,
        `${indent}${ok} := ${k.code} < len(${container})`,
        `${indent}if ${ok} {`, `${indent}\t${row} = ${container}[${k.code}]`, `${indent}}`,
    ];
    if (k.goType === 'string') return [`${indent}${row}, ${ok} := ${container}[${k.code}]`];
    return [
        `${indent}var ${row} ${type}`, `${indent}var ${ok} bool`,
        `${indent}if ${k.code} != nil {`, `${indent}\t${row}, ${ok} = ${container}[*${k.code}]`, `${indent}}`,
    ];
}

function dictionaryRead(ctx: GoEmitCtx, call: Call, decl?: Decl): GoExprResult | undefined {
    const [obj, key, fallback] = call.args;
    if (!key || call.args.length > 3 || fallback && (fallback.kind !== 'dictLit' || fallback.entries.length)) return;
    const use = collectionReadUse(ctx.ownMethods, call);
    const target = decl ?? use?.decl;
    const view = obj.kind === 'varRef' && bindings.get(ctx)?.get(obj);
    const source = view ? '[]any' : obj.kind === 'varRef' ? ctx.lookupVarType(obj.name) : undefined;
    const k = stringKey(ctx, key);
    // A cast on a returned row is a TS assertion, not a map conversion.
    if (ctx.inAsyncBody && obj.kind === 'varRef' && obj.type.kind === 'dict' && obj.type.value.kind === 'struct'
        && source === `map[string]${ctx.currentRetGoType}` && k && !fallback && structUse(ctx.ownMethods, call)?.forwarded) {
        const table = safeGoName(obj.name);
        const goType = ctx.currentRetGoType;
        if (k.goType === 'string') return { code: `${table}[${k.code}]`, goType };
        const row = ctx.nextTmp('row');
        ctx.hoist(`var ${row} ${goType}`);
        ctx.hoist(`if ${k.code} != nil {`);
        ctx.hoist(`\t${row} = ${table}[*${k.code}]`);
        ctx.hoist('}');
        return { code: row, goType };
    }
    if (!fallback && !target && !use?.assignedTo && !structUse(ctx.ownMethods, call)?.forwarded) return;
    if (!fallback && (use?.boxed || use?.returned && ctx.currentRetGoType === 'any')) return;
    const direct = target && ctx.lookupVarType(target.name) === undefined && (decl !== undefined || ctx.locals?.isInitializer(call));
    let name: string;
    if (k) {
        const sync = field(obj, 'options') || field(obj, 'currencies');
        // Leave arbitrary defaults and boxed nested options to SafeDict.
        if (sync && !target && !(key.kind === 'strLit' && key.value === 'networks')) return;
        if (!sync && source !== dict && !field(obj, 'features') && !field(obj, 'outcomes') && !field(obj, 'outcomes_by_id')
            && !(obj.kind === 'arrGet' && obj.target.kind === 'varRef' && ctx.lookupVarType(obj.target.name) === '[]any')) return;
        name = direct ? safeGoName(target.name) : ctx.nextTmp('dict');
        const base = emitExpr(ctx, obj);
        let table = base.code;
        if (base.goType === 'any') {
            table = ctx.nextTmp('object');
            ctx.hoist(`${table}, _ := ${base.code}.(${dict})`);
        }
        const nullable = k.goType === '*string';
        const index = nullable ? `*${k.code}` : k.code;
        const read = sync ? `SafeMapGet(${table}, ${index})` : `${table}[${index}]`;
        if (nullable) {
            ctx.hoist(`var ${name} ${dict}`);
            ctx.hoist(`if ${k.code} != nil {`);
            ctx.hoist(`\t${name}, _ = ${read}.(${dict})`);
            ctx.hoist('}');
        } else ctx.hoist(`${name}, _ := ${read}.(${dict})`);
    } else {
        let list: string;
        if (obj.kind === 'varRef' && (source === '[]any' || source === `[]${dict}`)) {
            list = view || safeGoName(obj.name);
        } else if (callTo(obj, 'safeValue') && obj.args.length === 2 && obj.args[0].kind === 'varRef'
            && ctx.lookupVarType(obj.args[0].name) === dict && obj.args[1].kind === 'strLit' && obj.args[1].value === 'trades'
            && key.kind === 'intLit' && key.value === 0) {
            list = ctx.nextTmp('trades');
            ctx.hoist(`${list}, _ := ${safeGoName(obj.args[0].name)}["trades"].([]any)`);
        } else return;
        if (key.kind === 'intLit' ? key.value < 0 : key.kind === 'varRef' ? !['int', 'int64'].includes(ctx.lookupVarType(key.name) ?? '')
            : key.kind !== 'arith' || key.type.kind !== 'int') return;
        name = direct ? safeGoName(target.name) : ctx.nextTmp('dict');
        const idx = ctx.withExprDepth(1, () => emitExpr(ctx, key));
        let i = idx.code;
        if (key.kind === 'arith') {
            i = ctx.nextTmp('index');
            ctx.hoist(`${i} := ${idx.code}`);
        }
        const bounded = ctx.views.boundedReads.has(call);
        if (!bounded) {
            const length = idx.goType === 'int' || key.kind === 'intLit' ? `len(${list})` : `int64(len(${list}))`;
            ctx.hoist(`var ${name} ${dict}`);
            ctx.hoist(`if ${key.kind === 'intLit' ? '' : `${i} >= 0 && `}${i} < ${length} {`);
        }
        const typed = source === `[]${dict}`;
        ctx.hoist(`${bounded ? '' : '\t'}${name}${typed ? '' : ', _'} ${bounded ? ':=' : '='} ${list}[${i}]${typed ? '' : `.(${dict})`}`);
        if (!bounded) ctx.hoist('}');
    }
    if (fallback && !use?.emptyAsNil) {
        ctx.hoist(`if ${name} == nil {`);
        ctx.hoist(`\t${name} = ${dict}{}`);
        ctx.hoist('}');
    }
    return { code: name, goType: dict, boundRead: !!direct };
}

export function emitBaseRead(ctx: GoEmitCtx, expr: IRExpr, expected?: string): GoExprResult | undefined {
    if (expr.kind === 'compare') {
        const ok = bindings.get(ctx)?.get(expr);
        if (ok) return { code: `!${ok}`, goType: 'bool' };
        // Has slots are bool | string | nil: "emulated" is neither false nor
        // absent. A SafeBool default must not erase the distinction.
        if ((expr.op === 'eq' || expr.op === 'neq') && expr.left.kind === 'dictGet' && field(expr.left.target, 'has')
            && expr.left.key.kind === 'strLit' && expr.right.kind === 'boolLit') {
            return { code: `${emitExpr(ctx, expr.left).code} ${expr.op === 'eq' ? '==' : '!='} ${expr.right.value}`, goType: 'bool' };
        }
    }
    if (expr.kind === 'dictGet' && expr.target.kind === 'varRef' && expr.target.type.kind === 'struct'
        && expr.target.type.name === 'MarketInterface' && ctx.lookupVarType(expr.target.name) === dict
        && expr.key.kind === 'strLit' && expr.key.value === 'symbol') {
        const market = safeGoName(expr.target.name);
        if (expected === '*string') {
            const result = ctx.nextTmp('symbol');
            ctx.hoist(`var ${result} *string`);
            ctx.hoist(`if s, ok := ${market}["symbol"].(string); ok {`);
            ctx.hoist(`\t${result} = &s`);
            ctx.hoist('}');
            return { code: result, goType: '*string' };
        }
        if (ctx.locals?.isInitializer(expr) && expr.type.kind === 'string') {
            return { code: `MarketInterfaceFromMap(${market}).Symbol`, goType: 'string' };
        }
    }
    if (expr.kind !== 'methodCall' || expr.receiver.kind !== 'thisRef' || expr.isImplicitApi) return;
    const [obj, key, fallback] = expr.args;
    if (expr.method === 'safeDict' && ctx.ownSigs.has('safeDict')) return dictionaryRead(ctx, expr);
    if (expr.method === 'safeValue' && expected === dict && expr.args.length === 2
        && (field(obj, 'outcomes') || field(obj, 'outcomes_by_id'))) return dictionaryRead(ctx, expr);
    // Contract is a required flag in the market snapshot. Its constructor
    // tests the raw field against true. Preserve pointer-bearing locals.
    if (expr.method === 'safeBool' && expr.args.length === 3 && expr.type.kind === 'bool' && !ctx.locals?.isInitializer(expr)
        && obj.kind === 'varRef' && obj.type.kind === 'struct' && obj.type.name === 'MarketInterface' && ctx.lookupVarType(obj.name) === dict
        && key.kind === 'strLit' && key.value === 'contract' && fallback.kind === 'boolLit' && !fallback.value) {
        return { code: `${safeGoName(obj.name)}["contract"] == true`, goType: 'bool' };
    }
    if (expr.method === 'safeString' && expr.args.length === 3 && fallback.kind === 'strLit' && fallback.value === ''
        && obj.kind === 'varRef' && ctx.lookupVarType(obj.name) === '[]string' && key.kind === 'varRef') {
        const type = ctx.lookupVarType(key.name);
        if (type !== 'int64' && type !== 'int') return;
        const list = safeGoName(obj.name);
        const index = safeGoName(key.name);
        const cell = ctx.nextTmp('cell');
        const length = type === 'int' ? `len(${list})` : `int64(len(${list}))`;
        ctx.hoist(`var ${cell} string`);
        ctx.hoist(`if ${index} >= 0 && ${index} < ${length} {`);
        ctx.hoist(`\t${cell} = ${list}[${index}]`);
        ctx.hoist('}');
        return { code: cell, goType: 'string' };
    }
}

export function emitReadStmt(ctx: GoEmitCtx, stmt: IRStmt, indent: string): string[] | undefined {
    // Candle rows are mutated in place. Keep both slice dimensions visible
    // on the builder and project rows without asserting a concrete []any.
    if (stmt.kind === 'varDecl' && stmt.rawTypeName === 'OHLCVC[]' && ctx.currentRetGoType === '[][]any'
        && stmt.init?.kind === 'arrayLit' && !stmt.init.elements.length) {
        return [`${indent}${ctx.declareVar(stmt.name, '[][]any')} := [][]any{}`];
    }
    if (stmt.kind === 'varDecl' && callTo(stmt.init, 'safeList') && stmt.init.args.length === 2) {
        const [rows, index] = stmt.init.args;
        if (rows.kind === 'varRef' && ctx.lookupVarType(rows.name) === '[][]any'
            && index.kind === 'varRef' && ctx.lookupVarType(index.name) === 'int64') {
            const list = safeGoName(rows.name);
            const i = safeGoName(index.name);
            const row = ctx.declareVar(stmt.name, '[]any');
            return [`${indent}var ${row} []any`, `${indent}if ${i} >= 0 && ${i} < int64(len(${list})) {`,
                `${indent}\t${row} = ${list}[${i}]`, `${indent}}`];
        }
    }
    // ParseOrders accepts either a list or a dictionary. Within Array.isArray,
    // reuse the checked length operand for the first read in the loop, before
    // any writes or shadowing. Keep the ordinary index bounds check.
    if (stmt.kind === 'forRange' && stmt.end.kind === 'arrLen' && stmt.end.target.kind === 'varRef') {
        const source = stmt.end.target;
        const first = stmt.body[0];
        if (source.name === stmt.varName || first?.kind !== 'varDecl' || !callTo(first.init, 'parseOrder')) return;
        const read = first.init.args[0];
        if (!callTo(read, 'safeDict') || !ref(read.args[0], source.name) || !ref(read.args[1], stmt.varName)) return;
        const list = ctx.locals?.sliceView(source);
        if (list) bind(ctx, read.args[0], list);
        return;
    }
    if (stmt.kind !== 'varDecl' || !stmt.isConst || !stmt.init) return;
    if (callTo(stmt.init, 'safeDict')) return guardedRow(ctx, stmt, stmt.init, indent);
    // A scalar must not satisfy the event-scope check. SafeStringList also
    // accepts a single string or number, unlike these array-only reads.
    if (callTo(stmt.init, 'safeList') && stmt.init.args.length === 3 && !stmt.isMutated
        && ctx.ownMethods.get('requireEventQuery')?.body.includes(stmt)) {
        const [obj, key, fallback] = stmt.init.args;
        if (key.kind !== 'strLit' || fallback.kind !== 'arrayLit' || fallback.elements.length) return;
        const options = field(obj, 'options') && key.value === 'eventScopeParams';
        if (!options && !(obj.kind === 'varRef' && ctx.lookupVarType(obj.name) === dict && (key.value === 'queries' || key.value === 'tags'))) return;
        const source = emitExpr(ctx, obj).code;
        const index = emitExpr(ctx, key).code;
        const read = options ? `SafeMapGet(${source}, ${index})` : `${source}[${index}]`;
        const name = ctx.declareVar(stmt.name, '[]any');
        return [...ctx.drainPending(indent), `${indent}${name}, _ := ${read}.([]any)`];
    }
    if (callTo(stmt.init, 'safeValue')) {
        const [obj, key, fallback] = stmt.init.args;
        // SafeOrder's top-level fee is passed to ParseFeeNumeric after a
        // presence check. Other fee payloads may deliberately stay boxed.
        const orderFee = key?.kind === 'strLit' && key.value === 'fee' && !fallback && obj.kind === 'varRef'
            && ctx.ownMethods.get('safeOrder')?.body.includes(stmt);
        if (!orderFee && ctx.locals?.infer(stmt, stmt.init) !== dict) return;
        if (ctx.lookupVarType(stmt.name) !== undefined) return;
        const result = dictionaryRead(ctx, stmt.init, stmt);
        if (!result) return;
        ctx.declareVar(stmt.name, dict);
        return ctx.drainPending(indent);
    }
    // An object-values column is heterogeneous even though the TS local
    // is annotated string[]. Project the original fields, not string copies.
    if (stmt.init.kind === 'arrayLit' && !stmt.init.elements.length && ctx.currentRetGoType === '[]any' && stmt.isMutated) {
        const body = ctx.ownMethods.get('getListFromObjectValues')?.body;
        const ret = body?.at(-1);
        if (body?.includes(stmt) && ret?.kind === 'returnStmt' && ref(ret.value, stmt.name)) {
            return [`${indent}${ctx.declareVar(stmt.name, '[]any')} := []any{}`];
        }
    }
}
