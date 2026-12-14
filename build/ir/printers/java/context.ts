// Shared printing context for the pure exhaustive-switch Java Typed IR printer.
// Tracks lexical scopes, variable Java types, required imports, and emitted private helpers.

import { indentOf, splitCommentLines } from '../../printer.js';
import {
    type IRClass,
    type IRComment,
    type IRComments,
    type IRExpr,
    type IRMethod,
    type IRModule,
    type IRParam,
    type IRStmt,
    type IRType,
    unwrapNullable,
} from '../../types.js';
import type { MethodInfo } from '../../../generateJavaWrappers.js';
import { collectLocalUsage } from './usage.js';
import { boxedJavaType, exprJavaType } from './expr.js';
import { typedReturnTable } from '../../../javaTypedCore.js';
import { CCXT_TYPE_IMPORTS, JAVA_BARE_SIMPLE_IMPORTS, JAVA_UTIL_IMPORTS } from '../../../javaUtilImports.js';
import {
    BASE_ASYNC_PARAM_OVERRIDES,
    BASE_OVERRIDE_SIGS,
    UNIFIED_TYPED_MAP_RETURNS,
    capitalizeJava,
    javaIdent,
    javaTypeOf,
    parsePairTypeArgs,
} from './types.js';

export interface JavaVarBinding {
    javaName: string;
    javaType: string;
    irType: IRType;
    /** Set when this local is a direct alias of a final WsClient ConcurrentHashMap field (e.g. client.subscriptions). */
    clientMapAlias?: { recvVar: string; field: string };
}

export interface JavaMethodSpec {
    name: string;
    isAsync: boolean;
    isStatic: boolean;
    isOverride: boolean;
    paramNames: string[];
    paramTypes: string[];
    paramDefaults: Array<IRExpr | undefined>;
    paramOptional: boolean[];
    /** Public return type (e.g. CompletableFuture<Order> for async, Order / Map<String, Object> / void for sync). */
    publicReturnType: string;
    /** Core return type (for async methods: Object or void; for sync: same as publicReturnType). */
    coreReturnType: string;
    /** TypedSurface MethodInfo when this async method is a typed surface method. */
    typedInfo?: MethodInfo;
    /** Optional .thenApply(...) suffix for async wrapper. */
    asyncConverter?: string;
}

export class JavaPrintContext {
    readonly mod: IRModule;
    readonly unit: string;
    readonly isWs: boolean;
    readonly isPrediction: boolean;
    readonly className: string;
    readonly typedTable: Map<string, MethodInfo>;
    readonly ownMethods = new Map<string, JavaMethodSpec>();
    readonly wsDynamicHandlers = new Set<string>();
    hasListRequestBody = false;
    readonly typeCheckedVars = new Map<string, Set<string>>();
    readonly varAssignments = new Map<string, (Extract<IRStmt, { kind: 'assign' | 'compoundAssign' }> | string)[]>();
    localUsage = new Map<string, Set<string>>();
    readonly neededImports = new Set<string>();

    private scopes: Array<Map<string, JavaVarBinding>> = [];
    private methodUsedNames = new Set<string>();
    private tempCounter = 0;
    private preludeStack: string[][] = [];
    private conditionalDepth = 0;
    private anonClassDepth = 0;
    currentMethod: JavaMethodSpec | null = null;
    inAsyncCore = false;
    baseExpr?: (expr: IRExpr) => string | undefined;
    baseType?: (expr: IRExpr) => string | undefined;
    baseReturn?: (expr: IRExpr) => string;
    baseLocal?: (name: string, init?: IRExpr, slot?: number) => string | undefined;

    constructor(mod: IRModule, unit = '    ') {
        this.mod = mod;
        this.unit = unit;
        this.isWs = mod.isWs;
        this.isPrediction = mod.isPrediction;
        this.className = capitalizeJava(mod.metadata.className ?? mod.classes[0]?.name ?? 'Exchange');
        this.typedTable = typedReturnTable(this.isPrediction ? 'prediction' : this.isWs ? 'ws' : 'rest');
    }

    ind(level: number): string {
        return indentOf(level, this.unit);
    }

    pushPreludeFrame(): void {
        this.preludeStack.push([]);
    }

    popPreludeFrame(): string[] {
        return this.preludeStack.pop() ?? [];
    }

    emitPrelude(line: string): void {
        if (this.preludeStack.length === 0) {
            throw new Error('JavaPrintContext: emitPrelude called outside a statement prelude frame');
        }
        this.preludeStack[this.preludeStack.length - 1].push(line);
    }

    get inConditionalExpr(): boolean {
        return this.conditionalDepth > 0 || this.anonClassDepth > 0 || this.preludeStack.length === 0;
    }

    enterConditional(): void { this.conditionalDepth++; }
    exitConditional(): void { this.conditionalDepth--; }

    enterAnonClass(): void { this.anonClassDepth++; }
    exitAnonClass(): void { this.anonClassDepth--; }

    thisRefExpr(): string {
        return this.anonClassDepth > 0 ? `${this.className}.this` : 'this';
    }

    addImport(fqn: string): void {
        this.neededImports.add(fqn);
    }

    /** Record any allow-listed simple Java/CCXT type names appearing in a type string. */
    registerTypeImports(javaType: string): void {
        const tokens = javaType.match(/\b[A-Z][A-Za-z0-9_]*\b/g);
        if (!tokens) return;
        for (const tok of tokens) {
            if (JAVA_UTIL_IMPORTS[tok]) {
                this.neededImports.add(JAVA_UTIL_IMPORTS[tok]);
            } else if (JAVA_BARE_SIMPLE_IMPORTS[tok]) {
                this.neededImports.add(JAVA_BARE_SIMPLE_IMPORTS[tok]);
            } else if (CCXT_TYPE_IMPORTS[tok]) {
                this.neededImports.add(CCXT_TYPE_IMPORTS[tok]);
            } else if (tok === 'AllGreeks') {
                this.neededImports.add('io.github.ccxt.types.AllGreeks');
            }
        }
    }

    /** Pre-compute exact Java method specs for all methods on the class. */
    analyzeClass(cls: IRClass): void {
        this.ownMethods.clear();
        this.wsDynamicHandlers.clear();
        this.hasListRequestBody = false;
        for (const m of cls.methods) {
            const spec = this.resolveMethodSpec(m);
            this.ownMethods.set(m.name, spec);
        }
        for (const m of cls.methods) {
            if (m.name === 'describe' || m.name === 'describeData') continue;
            collectClassUsage(m.body, this);
        }
    }

    resolveMethodSpec(m: IRMethod): JavaMethodSpec {
        const effectiveAsync = m.isAsync || m.returnType.kind === 'promise';
        const baseSig = !effectiveAsync ? BASE_OVERRIDE_SIGS[m.name] : undefined;
        const asyncParamOverride = effectiveAsync ? BASE_ASYNC_PARAM_OVERRIDES[m.name] : undefined;
        const typedInfo = effectiveAsync ? this.typedTable.get(m.name) : undefined;

        const paramNames: string[] = [];
        const paramTypes: string[] = [];
        const paramDefaults: Array<IRExpr | undefined> = [];
        const paramOptional: boolean[] = [];

        if (effectiveAsync && m.name === 'safeDeterministicCall' && m.params.length === 6) {
            paramNames.push(javaIdent(m.params[0].name), 'methodEndpoint', 'methodTimeframeEndpoint');
            paramTypes.push('Object', 'PagedEndpoint', 'TimeframeEndpoint');
            paramDefaults.push(m.params[0].defaultValue, undefined, undefined);
            paramOptional.push(Boolean(m.params[0].isOptional || m.params[0].defaultValue !== undefined), false, false);
            for (let i = 1; i < m.params.length; i++) {
                const p = m.params[i];
                paramNames.push(javaIdent(p.name));
                paramDefaults.push(p.defaultValue);
                paramOptional.push(Boolean(p.isOptional || p.defaultValue !== undefined));
                const pType = this.resolveParamType(m, p, i, effectiveAsync);
                this.registerTypeImports(pType);
                paramTypes.push(pType);
            }
        } else {
            for (let i = 0; i < m.params.length; i++) {
                const p = m.params[i];
                paramNames.push(javaIdent(p.name));
                paramDefaults.push(p.defaultValue);
                paramOptional.push(Boolean(p.isOptional || p.defaultValue !== undefined));
                let pType: string;
                if (baseSig && i < baseSig.params.length) {
                    pType = baseSig.params[i];
                } else if (asyncParamOverride && i < asyncParamOverride.length) {
                    pType = asyncParamOverride[i];
                } else {
                    pType = this.resolveParamType(m, p, i, effectiveAsync);
                }
                this.registerTypeImports(pType);
                paramTypes.push(pType);
            }
        }

        let publicReturnType: string;
        let coreReturnType: string;
        let asyncConverter: string | undefined;

        if (effectiveAsync) {
            this.addImport('java.util.concurrent.CompletableFuture');
            if (typedInfo) {
                publicReturnType = `CompletableFuture<${typedInfo.javaReturnType}>`;
                this.registerTypeImports(typedInfo.javaReturnType);
                coreReturnType = 'Object';
                if (typedInfo.isArray && typedInfo.elementType) {
                    this.addImport('java.util.stream.Collectors');
                    this.registerTypeImports(typedInfo.elementType);
                    asyncConverter = `.thenApply(res -> res == null ? null : ((List<?>) res).stream().map(${typedInfo.elementType}::new).collect(Collectors.toList()))`;
                } else if (typedInfo.javaReturnType === 'Long') {
                    asyncConverter = '.thenApply(res -> (res instanceof Number n) ? n.longValue() : null)';
                } else if (typedInfo.javaReturnType === 'Double') {
                    asyncConverter = '.thenApply(res -> (res instanceof Number n) ? n.doubleValue() : null)';
                } else if (typedInfo.javaReturnType === 'String') {
                    asyncConverter = '.thenApply(res -> (String) res)';
                } else if (typedInfo.javaReturnType === 'Boolean') {
                    asyncConverter = '.thenApply(res -> (Boolean) res)';
                } else if (typedInfo.javaReturnType === 'Map<String, Object>') {
                    asyncConverter = '.thenApply(res -> (Map<String, Object>) res)';
                } else if (typedInfo.javaReturnType === 'List<Object>') {
                    asyncConverter = '.thenApply(res -> (List<Object>) res)';
                } else {
                    asyncConverter = `.thenApply(${typedInfo.javaReturnType}::new)`;
                }
            } else if (this.isWs && m.name === 'fetchOrderBookSnapshot') {
                publicReturnType = 'CompletableFuture<Void>';
                coreReturnType = 'Void';
            } else if (m.isOverride && (m.baseDeclaringClass === 'BaseExchange' || m.baseDeclaringClass === 'Exchange' || m.baseDeclaringClass === 'PredictionExchange')) {
                // Unwrapped base async override (e.g. unWatchTrades, unWatchOrderBook, unWatchOHLCV, fetchOutcome)
                publicReturnType = 'CompletableFuture<Object>';
                coreReturnType = 'Object';
            } else {
                const inner = m.returnType.kind === 'promise' ? m.returnType.inner : m.returnType;
                const raw = m.rawReturnTypeName?.match(/^Promise<(.+)>$/)?.[1];
                const dto = !m.isOverride && raw ? UNIFIED_TYPED_MAP_RETURNS[raw.replace(/\[\]$/, '')] : undefined;
                const isArray = raw?.endsWith('[]');
                const inferred = javaTypeOf(inner, raw);
                const innerJava = dto ? (isArray ? `List<${dto}>` : dto) : inferred === 'void' ? 'Object' : inferred;
                this.registerTypeImports(innerJava);
                publicReturnType = `CompletableFuture<${innerJava}>`;
                coreReturnType = 'Object';
                if (dto && isArray) {
                    this.addImport('java.util.stream.Collectors');
                    asyncConverter = `.thenApply(res -> res == null ? null : ((List<?>) res).stream().map(${dto}::new).collect(Collectors.toList()))`;
                } else if (dto) {
                    asyncConverter = `.thenApply(res -> res == null ? null : new ${dto}(res))`;
                } else if (innerJava === 'Long' || innerJava === 'Double') {
                    asyncConverter = `.thenApply(res -> (res instanceof Number n) ? n.${innerJava.toLowerCase()}Value() : null)`;
                } else if (innerJava !== 'Object') {
                    asyncConverter = `.thenApply(res -> (${innerJava}) res)`;
                }
            }
        } else {
            if (baseSig) {
                publicReturnType = baseSig.returnType;
            } else {
                publicReturnType = this.resolveSyncReturnType(m);
            }
            this.registerTypeImports(publicReturnType);
            coreReturnType = publicReturnType;
        }

        return {
            name: m.name,
            isAsync: effectiveAsync,
            isStatic: m.isStatic,
            isOverride: m.isOverride,
            paramNames,
            paramTypes,
            paramDefaults,
            paramOptional,
            publicReturnType,
            coreReturnType,
            typedInfo,
            asyncConverter,
        };
    }

    private resolveParamType(m: IRMethod, p: IRParam, index: number, effectiveAsync = m.isAsync): string {
        // If overriding a BaseExchange/Exchange method, prefer baseParamTypes when available
        if (m.isOverride && m.baseParams && index < m.baseParams.length) {
            const bp = m.baseParams[index];
            const bt = javaTypeOf(bp.type, bp.rawTypeName);
            if (bt !== 'Object' || p.type.kind === 'any') {
                return bt;
            }
        }
        // Handle special WS/REST params where TS says `any` or `number` (e.g. fromEn scale, priceKey, amountKey)
        const t = javaTypeOf(p.type, p.rawTypeName);
        if (t === 'void') return 'Object';
        // Non-override sync helper methods: TS `number`/`Num` can hold ints or floats (e.g. priceKey=0, clientOrderId),
        // so keep as Object to avoid turning integer indices/IDs into Double (0.0).
        if (!effectiveAsync && !m.isOverride && t === 'Double') return 'Object';
        return t;
    }

    private resolveSyncReturnType(m: IRMethod): string {
        const raw = m.rawReturnTypeName;
        if (raw === 'void') return 'void';
        if (this.isWs && m.name === 'handleOrderBookMessage' && !m.isOverride && m.returnType.kind !== 'void') {
            return 'Object';
        }
        if (raw && UNIFIED_TYPED_MAP_RETURNS[raw]) {
            return UNIFIED_TYPED_MAP_RETURNS[raw];
        }
        const t = javaTypeOf(m.returnType, raw);
        // Non-override sync helper methods returning TS `number`/`Num` (e.g. toEn -> parseToNumeric)
        // may return Long or Double at runtime; keep as Object to preserve integer formatting.
        if (!m.isOverride && t === 'Double') return 'Object';
        // Unannotated TS methods inferred as `bigint` (lowered to `int`) that return `convertToBigInt`/`modPow`
        // actually return String/Object/BigInteger in Java, not Long.
        if (!m.isOverride && !raw && t === 'Long' && bodyReturnsBigIntCall(m.body)) return 'Object';
        return t;
    }

    // -----------------------------------------------------------------------
    // Scope & temp variable management
    // -----------------------------------------------------------------------

    beginMethod(spec: JavaMethodSpec, params: IRParam[], body?: unknown): void {
        this.currentMethod = spec;
        this.scopes = [new Map()];
        this.methodUsedNames = new Set();
        this.typeCheckedVars.clear();
        this.varAssignments.clear();
        this.tempCounter = 0;
        const tsByJavaName = new Map<string, IRParam>();
        for (const p of params) {
            tsByJavaName.set(javaIdent(p.name), p);
        }
        for (let i = 0; i < spec.paramNames.length; i++) {
            const jName = spec.paramNames[i];
            this.methodUsedNames.add(jName);
            const irParam = tsByJavaName.get(jName);
            if (irParam) {
                this.scopes[0].set(irParam.name, {
                    javaName: jName,
                    javaType: spec.paramTypes[i],
                    irType: irParam.type,
                });
            }
        }
        if (body) {
            collectTypeCheckedVars(body, this.typeCheckedVars);
            collectVarAssignments(this, body);
            this.localUsage = collectLocalUsage(this, body);
        }
    }

    recordAssignment(name: string, write: Extract<IRStmt, { kind: 'assign' | 'compoundAssign' }> | string): void {
        let writes = this.varAssignments.get(name);
        if (!writes) this.varAssignments.set(name, writes = []);
        writes.push(write);
    }

    // Resolve RHS expressions at the declaration, when earlier locals have their Java types.
    assignedTypes(name: string): { types: Set<string>; kinds: Set<string> } | undefined {
        const writes = this.varAssignments.get(name);
        if (!writes) return;
        const types = new Set<string>();
        const kinds = new Set<string>();
        for (const stmt of writes) {
            if (typeof stmt === 'string') {
                types.add(stmt);
                continue;
            }
            const rhs = stmt.value;
            let type = boxedJavaType(exprJavaType(this, rhs));
            if (stmt.kind === 'compoundAssign') {
                if (stmt.op === 'div') type = 'Double';
                else if (stmt.op === 'strConcat') type = 'String';
            }
            if (type === 'Object' && rhs.kind === 'varRef' && !this.lookupVar(rhs.name)) type = javaTypeOf(rhs.type);
            if (type !== 'null') types.add(type);
            if (type === 'Long' || type === 'Integer') kinds.add('int');
            else if (type === 'Double' || type === 'Number') kinds.add('float');
            else addAssignedExprKinds(rhs, kinds);
        }
        return { types, kinds };
    }

    endMethod(): void {
        this.currentMethod = null;
        this.scopes = [];
        this.methodUsedNames.clear();
        this.typeCheckedVars.clear();
        this.varAssignments.clear();
        this.localUsage.clear();
    }

    pushScope(): void {
        this.scopes.push(new Map());
    }

    popScope(): void {
        if (this.scopes.length > 1) {
            this.scopes.pop();
        }
    }

    declareVar(tsName: string, javaType: string, irType: IRType): JavaVarBinding {
        let jName = javaIdent(tsName);
        if (this.methodUsedNames.has(jName)) {
            let idx = 2;
            while (this.methodUsedNames.has(`${jName}${idx}`)) idx++;
            jName = `${jName}${idx}`;
        }
        this.methodUsedNames.add(jName);
        this.registerTypeImports(javaType);
        const binding: JavaVarBinding = { javaName: jName, javaType, irType };
        this.scopes[this.scopes.length - 1].set(tsName, binding);
        return binding;
    }

    lookupVar(tsName: string): JavaVarBinding | undefined {
        for (let i = this.scopes.length - 1; i >= 0; i--) {
            const b = this.scopes[i].get(tsName);
            if (b) return b;
        }
        return undefined;
    }

    freshTemp(prefix = '_t'): string {
        let name = `${prefix}${this.tempCounter++}`;
        while (this.methodUsedNames.has(name)) {
            name = `${prefix}${this.tempCounter++}`;
        }
        this.methodUsedNames.add(name);
        return name;
    }

    /** Determine the Java type for a local variable declaration. */
    localVarJavaType(varType: IRType, rawTypeName: string | undefined, init?: IRExpr): string {
        if (init && init.kind === 'propGet' && init.target.kind === 'thisRef' && init.isMethodRef) {
            return 'Object';
        }
        if (varType.kind === 'promise' && init && init.kind === 'methodCall' && init.receiver.kind === 'thisRef' && init.method === 'safeValue') {
            return 'Object';
        }
        if (rawTypeName) {
            const t = javaTypeOf(varType, rawTypeName);
            if (t !== 'void') return t;
        }
        if (varType.kind === 'promise') {
            this.addImport('java.util.concurrent.CompletableFuture');
            return 'CompletableFuture<?>';
        }
        const u = unwrapNullable(varType);
        if (u.kind === 'null' || u.kind === 'any') {
            return 'Object';
        }
        if (init && init.kind === 'newExpr' && init.className === 'Precise') {
            return 'Precise';
        }
        const t = javaTypeOf(varType);
        return t === 'void' ? 'Object' : t;
    }

    // -----------------------------------------------------------------------
    // Comments
    // -----------------------------------------------------------------------

    formatComment(comment: IRComment, indent: string): string[] {
        const lines = splitCommentLines(comment);
        return lines.map((line) => {
            if (line.startsWith('*')) {
                return `${indent} ${line}`;
            }
            return `${indent}${line}`;
        });
    }

    emitLeadingComments(comments: IRComments | undefined, indent: string, out: string[]): void {
        if (!comments?.leading) return;
        for (const c of comments.leading) {
            out.push(...this.formatComment(c, indent));
        }
    }
}

function collectClassUsage(node: unknown, ctx: JavaPrintContext): void {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
        for (const item of node) collectClassUsage(item, ctx);
        return;
    }
    const rec = node as Record<string, unknown>;
    const { ownMethods, wsDynamicHandlers: out } = ctx;
    if (rec.kind === 'methodCall') {
        const recv = rec.receiver as Record<string, unknown> | undefined;
        const method = rec.method as string | undefined;
        if (rec.isImplicitApi) {
            // A batch endpoint can pass an entire list through request() to sign(),
            // even when TypeScript casts the request to Dict at the call site.
            let body = (rec.args as IRExpr[])[0];
            while (body && (body.kind === 'cast' || body.kind === 'paren')) body = body.expr;
            if (body && unwrapNullable(body.type).kind !== 'dict') ctx.hasListRequestBody = true;
        }
        if (recv?.kind === 'thisRef' && (method === 'spawn' || method === 'delay')) {
            const cbIdx = method === 'spawn' ? 0 : 1;
            const args = rec.args as unknown[] | undefined;
            if (args) {
                for (let i = 0; i < args.length; i++) {
                    if (i !== cbIdx) collectClassUsage(args[i], ctx);
                }
            }
            return;
        }
    }
    if (rec.kind === 'propGet') {
        const target = rec.target as Record<string, unknown> | undefined;
        if (target?.kind === 'thisRef' && rec.isMethodRef && typeof rec.prop === 'string' && ownMethods.has(rec.prop)) {
            out.add(rec.prop);
        }
    }
    if (rec.kind === 'strLit' && typeof rec.value === 'string' && ownMethods.has(rec.value) && /^handle[A-Z]/.test(rec.value)) {
        out.add(rec.value);
    }
    for (const [k, v] of Object.entries(rec)) {
        if (k === 'span' || k === 'comments' || k === 'type' || k === 'calleeSig') continue;
        collectClassUsage(v, ctx);
    }
}

function bodyReturnsBigIntCall(node: unknown): boolean {
    if (!node || typeof node !== 'object') return false;
    if (Array.isArray(node)) return node.some((item) => bodyReturnsBigIntCall(item));
    const rec = node as Record<string, unknown>;
    if (rec.kind === 'returnStmt' && rec.value && typeof rec.value === 'object') {
        const val = rec.value as Record<string, unknown>;
        if (val.kind === 'methodCall' && (val.receiver as Record<string, unknown> | undefined)?.kind === 'thisRef') {
            if (val.method === 'convertToBigInt' || val.method === 'modPow') return true;
        }
    }
    for (const [k, v] of Object.entries(rec)) {
        if (k === 'span' || k === 'comments' || k === 'type' || k === 'calleeSig') continue;
        if (bodyReturnsBigIntCall(v)) return true;
    }
    return false;
}

function record(types: Map<string, Set<string>>, name: string, value: string): void {
    let set = types.get(name);
    if (!set) types.set(name, set = new Set());
    set.add(value);
}

function collectTypeCheckedVars(node: unknown, out: Map<string, Set<string>>): void {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
        for (const item of node) collectTypeCheckedVars(item, out);
        return;
    }
    const rec = node as Record<string, unknown>;
    if (rec.kind === 'typeCheck' && rec.check !== 'isNull') {
        let tgt = rec.target as Record<string, unknown> | undefined;
        while (tgt && tgt.kind === 'paren') tgt = tgt.expr as Record<string, unknown> | undefined;
        if (tgt && tgt.kind === 'varRef' && typeof tgt.name === 'string') {
            record(out, tgt.name, String(rec.check));
        }
    }
    for (const [k, v] of Object.entries(rec)) {
        if (k === 'span' || k === 'comments' || k === 'type' || k === 'calleeSig') continue;
        collectTypeCheckedVars(v, out);
    }
}

function recordTypeKinds(t: unknown, kinds: Set<string>): void {
    if (!t || typeof t !== 'object') return;
    const rec = t as Record<string, unknown>;
    const k = rec.kind as string | undefined;
    if (k === 'nullable') {
        recordTypeKinds(rec.inner, kinds);
        return;
    }
    if (k === 'union' && Array.isArray(rec.members)) {
        for (const m of rec.members) recordTypeKinds(m, kinds);
        return;
    }
    if (k === 'array' || k === 'tuple') kinds.add('array');
    else if (k === 'dict') kinds.add('dict');
    else if (k === 'float') kinds.add('float');
    else if (k === 'int') kinds.add('int');
    else if (k === 'string') kinds.add('string');
    else if (k === 'bool') kinds.add('bool');
}

function addAssignedExprKinds(val: unknown, kinds: Set<string>): void {
    if (!val || typeof val !== 'object') return;
    let cur = val as Record<string, unknown>;
    while (cur.kind === 'paren' && cur.expr && typeof cur.expr === 'object') {
        cur = cur.expr as Record<string, unknown>;
    }
    const k = cur.kind as string | undefined;
    if (k === 'arrayLit') {
        kinds.add('array');
    } else if (k === 'dictLit') {
        kinds.add('dict');
    } else if (k === 'floatLit') {
        kinds.add('float');
    } else if (k === 'strLit') {
        kinds.add('string');
    } else if (k === 'boolLit') {
        kinds.add('bool');
    } else if (k === 'parseInt') {
        kinds.add('int');
        return;
    } else if (k === 'mathUnary' && (cur.op === 'floor' || cur.op === 'ceil' || cur.op === 'round' || cur.op === 'trunc')) {
        kinds.add('int');
        return;
    } else if (k === 'arith' && (cur.op === 'div' || cur.op === 'pow')) {
        kinds.add('float');
    } else if (k === 'methodCall') {
        const recv = cur.receiver as Record<string, unknown> | undefined;
        const method = cur.method as string | undefined;
        if (recv?.kind === 'thisRef' && method) {
            if (method === 'arraySlice' || method === 'arrayConcat' || method === 'toArray') {
                kinds.add('array');
                return;
            } else if (
                method === 'parseToInt'
                || method === 'safeInteger' || method === 'safeInteger2' || method === 'safeIntegerN'
                || method === 'safeIntegerProduct' || method === 'safeIntegerProduct2' || method === 'safeIntegerProductN'
                || method === 'safeIntegerOmitZero'
                || method === 'safeTimestamp' || method === 'safeTimestamp2' || method === 'safeTimestampN'
                || method === 'milliseconds' || method === 'seconds' || method === 'microseconds'
                || method === 'nonce' || method === 'incrementingNonce'
                || method === 'parse8601' || method === 'parseTimeframe'
                || method === 'nextCounter' || method === 'nextCounterAbove' || method === 'randNumber'
            ) {
                kinds.add('int');
                return;
            } else if (
                method === 'parseNumber'
                || method === 'safeNumber' || method === 'safeNumber2' || method === 'safeNumberN'
                || method === 'safeFloat' || method === 'safeFloat2' || method === 'safeFloatN'
            ) {
                kinds.add('float');
                return;
            } else if (method === 'sum') {
                const args = (cur.args as unknown[]) ?? [];
                const allInt = args.length > 0 && args.every((a) => {
                    if (!a || typeof a !== 'object') return false;
                    const ar = a as Record<string, unknown>;
                    if (ar.kind === 'intLit') return true;
                    const at = ar.type as Record<string, unknown> | undefined;
                    if (!at) return false;
                    const inner = at.kind === 'nullable' ? (at.inner as Record<string, unknown> | undefined) : at;
                    return inner?.kind === 'int';
                });
                kinds.add(allInt ? 'int' : 'float');
                return;
            }
        }
    }
    recordTypeKinds(cur.type, kinds);
}

function collectVarAssignments(ctx: JavaPrintContext, node: unknown): void {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
        for (const item of node) collectVarAssignments(ctx, item);
        return;
    }
    const stmt = node as IRStmt;
    if (stmt.kind === 'assign' || stmt.kind === 'compoundAssign') {
        let target = stmt.target;
        while (target.kind === 'paren') target = target.expr;
        if (target.kind === 'varRef') ctx.recordAssignment(target.name, stmt);
    } else if (stmt.kind === 'arrayDestructure' && !stmt.isConst) {
        const pair = parsePairTypeArgs(exprJavaType(ctx, stmt.init));
        stmt.targets.forEach((target, i) => {
            if (target) ctx.recordAssignment(target.name, pair?.[i] ?? javaTypeOf(target.type));
        });
    }
    for (const [k, v] of Object.entries(node)) {
        if (k === 'span' || k === 'comments' || k === 'type' || k === 'calleeSig') continue;
        collectVarAssignments(ctx, v);
    }
}
