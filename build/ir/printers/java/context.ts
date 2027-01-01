// Shared printing context for the pure exhaustive-switch Java Typed IR printer.
// Tracks lexical scopes, variable Java types, required imports, and emitted private helpers.

import { indentOf, splitCommentLines } from '../../printer.js';
import { forEachIRChild, someIRNode, walkIR, type IRNode } from '../../walk.js';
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
    ASYNC_TYPED_MAP_RETURNS,
    BASE_ASYNC_PARAM_OVERRIDES,
    BASE_METHOD_RETURNS,
    BASE_OVERRIDE_SIGS,
    UNIFIED_TYPED_MAP_RETURNS,
    capitalizeJava,
    isJavaBaseClass,
    javaIdent,
    javaReturnTypeOf,
    javaTypeOf,
    parsePairTypeArgs,
} from './types.js';

/** TypedSurface return types that *Core can return directly without an extra .thenApply stage. */
const DIRECT_TYPED_CORE_RETURNS = new Set([
    'Long',
    'Double',
    'String',
    'Boolean',
    'Map<String, Object>',
    'List<Object>',
    'List<String>',
]);

export interface JavaVarBinding {
    javaName: string;
    javaType: string;
    irType: IRType;
    nonNull?: boolean;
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
    coreReturnType: string;
    /** TypedSurface MethodInfo when this async method is a typed surface method. */
    typedInfo?: MethodInfo;
    projectResult?: (raw: string) => string;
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
    readonly promiseAllVars = new Set<string>();
    readonly varPushes = new Map<string, IRExpr[]>();
    readonly varMutatedAsArray = new Set<string>();
    readonly varPassedToCall = new Set<string>();
    readonly varDeclCounts = new Map<string, number>();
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
    inLambda = false;
    inferredCoreType?: string;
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
        if (!this.baseReturn) {
            for (const m of cls.methods) {
                const spec = this.ownMethods.get(m.name)!;
                if (!spec.projectResult) continue;
                if (spec.coreReturnType.startsWith('List<')
                    && bodyReturnsAlreadyWrappedList(this, m.body, spec.coreReturnType.slice(5, -1))) {
                    spec.projectResult = undefined;
                    continue;
                }
                // Keep projection outside venue catch/finally blocks so failures still escape to the caller.
                if (someIRNode(m.body, n => n.kind === 'tryStmt' && someIRNode(n, child => child.kind === 'returnStmt'))) {
                    spec.asyncConverter = `.thenApply(res -> ${spec.projectResult('res')})`;
                    spec.projectResult = undefined;
                    spec.coreReturnType = 'Object';
                }
            }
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
        let projectResult: JavaMethodSpec['projectResult'];

        if (effectiveAsync) {
            this.addImport('java.util.concurrent.CompletableFuture');
            if (typedInfo) {
                coreReturnType = typedInfo.javaReturnType;
                publicReturnType = `CompletableFuture<${coreReturnType}>`;
                this.registerTypeImports(coreReturnType);
                if (typedInfo.isArray && typedInfo.elementType) {
                    projectResult = listProjection(typedInfo.elementType);
                } else if (!DIRECT_TYPED_CORE_RETURNS.has(coreReturnType)) {
                    projectResult = raw => `new ${coreReturnType}(${raw})`;
                }
            } else if (this.isWs && m.name === 'fetchOrderBookSnapshot') {
                publicReturnType = 'CompletableFuture<Void>';
                coreReturnType = 'Void';
            } else if (m.isOverride && isJavaBaseClass(m.baseDeclaringClass)) {
                // Unwrapped base async override (e.g. unWatchTrades, unWatchOrderBook, unWatchOHLCV, fetchOutcome)
                publicReturnType = 'CompletableFuture<Object>';
                coreReturnType = 'Object';
            } else {
                const inner = m.returnType.kind === 'promise' ? m.returnType.inner : m.returnType;
                const raw = m.rawReturnTypeName?.match(/^Promise<(.+)>$/)?.[1];
                const dto = !m.isOverride && raw ? ASYNC_TYPED_MAP_RETURNS[raw.replace(/\[\]$/, '')] : undefined;
                const isArray = raw?.endsWith('[]');
                const inferred = javaReturnTypeOf(inner, raw);
                const innerJava = dto ? (isArray ? `List<${dto}>` : dto) : inferred === 'void' ? 'Object' : inferred;
                this.registerTypeImports(innerJava);
                publicReturnType = `CompletableFuture<${innerJava}>`;
                coreReturnType = innerJava;
                if (dto && isArray) {
                    projectResult = listProjection(dto);
                } else if (dto && bodyCanReturnNull(m.body)) {
                    projectResult = raw => {
                        if (raw === 'null') return raw;
                        return `java.util.Optional.ofNullable(${raw}).map(${dto}::new).orElse(null)`;
                    };
                } else if (dto) {
                    projectResult = raw => `new ${dto}(${raw})`;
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
            projectResult,
        };
    }

    private resolveParamType(m: IRMethod, p: IRParam, index: number, effectiveAsync = m.isAsync): string {
        // If overriding a BaseExchange/Exchange method, always preserve the base parameter type
        // (including Object) so Java overrides instead of creating an unreachable overload.
        if (m.isOverride && m.baseParams && index < m.baseParams.length) {
            const bp = m.baseParams[index];
            const bt = javaTypeOf(bp.type, bp.rawTypeName);
            return bt === 'void' ? 'Object' : bt;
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
        const t = javaReturnTypeOf(m.returnType, raw);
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

    beginMethod(spec: JavaMethodSpec, params: IRParam[], body?: readonly IRStmt[] | IRNode): void {
        this.currentMethod = spec;
        this.inferredCoreType = undefined;
        this.scopes = [new Map()];
        this.methodUsedNames = new Set();
        this.typeCheckedVars.clear();
        this.varAssignments.clear();
        this.promiseAllVars.clear();
        this.varPushes.clear();
        this.varMutatedAsArray.clear();
        this.varPassedToCall.clear();
        this.varDeclCounts.clear();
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
        this.promiseAllVars.clear();
        this.varPushes.clear();
        this.varMutatedAsArray.clear();
        this.varPassedToCall.clear();
        this.varDeclCounts.clear();
        this.localUsage.clear();
    }

    pushScope(guard?: IRExpr): void {
        const scope = new Map<string, JavaVarBinding>();
        const test = guard && unwrapParenExpr(guard);
        if (test?.kind === 'compare' && test.op === 'neq' && test.left.kind === 'varRef' && test.right.kind === 'nullLit') {
            const name = test.left.name;
            const binding = this.lookupVar(name);
            if (binding && !this.varAssignments.has(name)) scope.set(name, { ...binding, nonNull: true });
        }
        this.scopes.push(scope);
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
        if (comment.kind === 'jsdoc') {
            const content = lines.map((line, i) => {
                if (i === 0) line = line.replace(/^\/\*\*/, '');
                if (i === lines.length - 1) line = line.replace(/\*\/$/, '');
                return line.replace(/^\s*\*\s?/, '').trim();
            }).filter(line => line && !isDocBoilerplate(line));
            if (!content.length) return [];
            if (content.length === 1) return [`${indent}/** ${content[0]} */`];
            return [`${indent}/**`, ...content.map(line => `${indent} * ${line}`), `${indent} */`];
        }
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

// Match complete standard lines only; suffixes often carry venue-specific constraints.
function isDocBoilerplate(line: string): boolean {
    if (/^@(?:method|ignore|deprecated)$|^@name\s+\S+$/.test(line)) return true;
    if (/^@returns?\s/.test(line)) {
        const text = line.replace(/^@returns?\s+(?:\{[^}]+\}\s+)?/, '');
        return /^(?:(?:the )?response from the exchange|(?:the )?exchange response|an array of objects representing market data)\.?$/i.test(text)
            || /^an? (?:(?:list|dictionary|array) of )?\[[a-z -]+ structures?\](?:\{@link https:\/\/docs\.ccxt\.com\/[^\s}]+\}|\(https:\/\/docs\.ccxt\.com\/[^\s)]+\))\.?$/i.test(text);
    }
    const param = /^@param\s+\{[^}]+\}\s+\[?(\w+)\]?\s+(.+?)\.?$/.exec(line);
    if (!param) return false;
    const text = param[2].toLowerCase();
    switch (param[1]) {
    case 'params': return /^(?:extra|additional|optional) (?:parameters|params) specific to (?:the )?exchange (?:api )?endpoint$/.test(text);
    case 'symbol': return /^unified (?:market )?symbol(?: of the market(?: (?:the order was made in|orders were made in|to create an order in|to fetch (?:the ticker|the order book|trades|ohlcv data) for))?)?$/.test(text);
    case 'symbols': return /^(?:a )?list of unified market symbols$/.test(text);
    case 'code': return text === 'unified currency code';
    case 'id': return text === 'order id';
    case 'timeframe': return /^(?:the )?length of time each candle represents$/.test(text);
    case 'since': return /^timestamp in (?:ms|milliseconds)(?: of the earliest (?:trade|candle|order) to fetch)?$/.test(text)
        || /^the earliest time in ms to fetch (?:(?:open |closed |canceled )?orders|trades|deposits|withdrawals|transactions|transfers|candles) for$/.test(text);
    case 'limit': return /^(?:the )?maximum (?:number|amount) of (?:order book entries|orders?|trades?|candles|deposits|withdrawals|transactions|transfers|positions|results)(?: structures)? to (?:retrieve|return|fetch)$/.test(text);
    default: return false;
    }
}

function collectClassUsage(root: IRNode | readonly IRStmt[], ctx: JavaPrintContext): void {
    const { ownMethods, wsDynamicHandlers: out } = ctx;
    const visit = (node: IRNode): void => {
        if (node.kind === 'methodCall') {
            if (node.isImplicitApi) {
                // A batch endpoint can pass an entire list through request() to sign(),
                // even when TypeScript casts the request to Dict at the call site.
                let body = node.args[0];
                while (body && (body.kind === 'cast' || body.kind === 'paren')) body = body.expr;
                if (body && unwrapNullable(body.type).kind !== 'dict') ctx.hasListRequestBody = true;
            }
            if (node.receiver.kind === 'thisRef' && (node.method === 'spawn' || node.method === 'delay')) {
                const cbIdx = node.method === 'spawn' ? 0 : 1;
                for (let i = 0; i < node.args.length; i++) {
                    if (i !== cbIdx) visit(node.args[i]);
                }
                return;
            }
        } else if (node.kind === 'propGet') {
            if (node.target.kind === 'thisRef' && node.isMethodRef && ownMethods.has(node.prop)) {
                out.add(node.prop);
            }
        } else if (node.kind === 'strLit' && ownMethods.has(node.value) && /^handle[A-Z]/.test(node.value)) {
            out.add(node.value);
        }
        forEachIRChild(node, visit);
    };
    if (Array.isArray(root)) {
        for (let i = 0; i < root.length; i++) visit(root[i]);
    } else {
        visit(root as IRNode);
    }
}

function bodyReturnsBigIntCall(root: IRNode | readonly IRStmt[]): boolean {
    return someIRNode(root, (node) =>
        node.kind === 'returnStmt'
        && node.value?.kind === 'methodCall'
        && node.value.receiver.kind === 'thisRef'
        && (node.value.method === 'convertToBigInt' || node.value.method === 'modPow'));
}

function record(types: Map<string, Set<string>>, name: string, value: string): void {
    let set = types.get(name);
    if (!set) types.set(name, set = new Set());
    set.add(value);
}

function collectTypeCheckedVars(root: IRNode | readonly IRStmt[], out: Map<string, Set<string>>): void {
    walkIR(root, (node) => {
        if (node.kind === 'typeCheck' && node.check !== 'isNull') {
            let tgt = node.target;
            while (tgt.kind === 'paren') tgt = tgt.expr;
            if (tgt.kind === 'varRef') {
                record(out, tgt.name, node.check);
            }
        }
    });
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

function unwrapParenExpr(e: IRExpr): IRExpr {
    let cur = e;
    while (cur.kind === 'paren') cur = cur.expr;
    return cur;
}

function listProjection(element: string): (raw: string) => string {
    return raw => {
        if (raw === 'null') return raw;
        return `BaseExchange.toArray(${raw}, ${element}.class, ${element}::new)`;
    };
}

function bodyCanReturnNull(body: readonly IRStmt[]): boolean {
    let found = false;
    const visit = (node: IRNode): void => {
        if (found || node.kind === 'lambda') return;
        if (node.kind === 'returnStmt') {
            if (!node.value) {
                found = true;
                return;
            }
            const v = unwrapParenExpr(node.value);
            if (v.kind === 'nullLit') {
                found = true;
                return;
            }
        }
        forEachIRChild(node, visit);
    };
    for (let i = 0; i < body.length; i++) visit(body[i]);
    return found;
}

function bodyReturnsAlreadyWrappedList(ctx: JavaPrintContext, body: readonly IRStmt[], elemDto: string): boolean {
    const returns: Array<Extract<IRStmt, { kind: 'returnStmt' }>> = [];
    const decls = new Map<string, { init?: IRExpr; count: number }>();
    const reassigned = new Set<string>();
    const mutatedNonPush = new Set<string>();
    const pushes = new Map<string, IRExpr[]>();

    const visit = (node: IRNode): void => {
        if (node.kind === 'lambda') return;
        if (node.kind === 'returnStmt') {
            returns.push(node);
        } else if (node.kind === 'varDecl') {
            const prev = decls.get(node.name);
            decls.set(node.name, { init: node.init, count: (prev?.count ?? 0) + 1 });
        } else if (node.kind === 'assign' || node.kind === 'compoundAssign') {
            const tgt = unwrapParenExpr(node.target);
            if (tgt.kind === 'varRef') reassigned.add(tgt.name);
        } else if (node.kind === 'arrayDestructure' || node.kind === 'objectDestructure') {
            for (const t of node.targets) {
                if (t) reassigned.add(t.name);
            }
        } else if (node.kind === 'arrPush') {
            const tgt = unwrapParenExpr(node.target);
            if (tgt.kind === 'varRef') {
                let arr = pushes.get(tgt.name);
                if (!arr) pushes.set(tgt.name, arr = []);
                arr.push(node.item);
            }
        } else if (node.kind === 'arrSet' || node.kind === 'arrPop' || node.kind === 'arrShift') {
            const tgt = unwrapParenExpr(node.target);
            if (tgt.kind === 'varRef') mutatedNonPush.add(tgt.name);
        }
        forEachIRChild(node, visit);
    };
    for (let i = 0; i < body.length; i++) visit(body[i]);
    if (returns.length === 0) return false;

    const isDirectDtoExpr = (e: IRExpr, dtoVars: Set<string>): boolean => {
        const u = unwrapParenExpr(e);
        if (u.kind === 'varRef') return dtoVars.has(u.name);
        if (u.kind === 'methodCall' && u.receiver.kind === 'thisRef') {
            const own = ctx.ownMethods.get(u.method);
            if (own) return own.publicReturnType === elemDto;
            return BASE_METHOD_RETURNS[u.method] === elemDto;
        }
        return false;
    };

    const constDtoVars = new Set<string>();
    for (const [name, info] of decls) {
        if (info.count === 1 && !reassigned.has(name) && info.init && isDirectDtoExpr(info.init, constDtoVars)) {
            constDtoVars.add(name);
        }
    }

    const wrappedListVars = new Set<string>();
    for (const [name, info] of decls) {
        if (info.count !== 1 || reassigned.has(name) || mutatedNonPush.has(name) || !info.init) continue;
        const initU = unwrapParenExpr(info.init);
        if (initU.kind !== 'arrayLit' || initU.elements.some((el) => el.spread)) continue;
        if (!initU.elements.every((el) => isDirectDtoExpr(el.expr, constDtoVars))) continue;
        const varPushes = pushes.get(name) ?? [];
        if (!varPushes.every((item) => isDirectDtoExpr(item, constDtoVars))) continue;
        wrappedListVars.add(name);
    }

    const isWrappedListExpr = (e: IRExpr): boolean => {
        const u = unwrapParenExpr(e);
        if (u.kind === 'nullLit') return true;
        if (u.kind === 'arrayLit' && !u.elements.some((el) => el.spread)) {
            return u.elements.every((el) => isDirectDtoExpr(el.expr, constDtoVars));
        }
        if (u.kind === 'varRef') return wrappedListVars.has(u.name);
        if (u.kind === 'ternary') {
            return isWrappedListExpr(u.thenExpr) && isWrappedListExpr(u.elseExpr);
        }
        const call = u.kind === 'awaitExpr' ? unwrapParenExpr(u.expr) : u;
        if (call.kind === 'methodCall' && call.receiver.kind === 'thisRef') {
            if (elemDto === 'MarketInterface' && call.method === 'parseMarkets') return true;
            const own = ctx.ownMethods.get(call.method);
            if (own) {
                return own.publicReturnType === `CompletableFuture<List<${elemDto}>>`
                    || own.publicReturnType === `List<${elemDto}>`;
            }
            const typed = ctx.typedTable.get(call.method);
            if (typed?.isArray && typed.elementType === elemDto) return true;
        }
        return false;
    };

    return returns.every((ret) => !ret.value || isWrappedListExpr(ret.value));
}

function collectVarAssignments(ctx: JavaPrintContext, root: IRNode | readonly IRStmt[]): void {
    walkIR(root, (stmt) => {
        if (stmt.kind === 'varDecl') {
            ctx.varDeclCounts.set(stmt.name, (ctx.varDeclCounts.get(stmt.name) ?? 0) + 1);
        } else if (stmt.kind === 'assign' || stmt.kind === 'compoundAssign') {
            const target = unwrapParenExpr(stmt.target);
            if (target.kind === 'varRef') ctx.recordAssignment(target.name, stmt);
        } else if (stmt.kind === 'arrayDestructure' && !stmt.isConst) {
            const pair = parsePairTypeArgs(exprJavaType(ctx, stmt.init));
            for (let i = 0; i < stmt.targets.length; i++) {
                const target = stmt.targets[i];
                if (target) ctx.recordAssignment(target.name, pair?.[i] ?? javaTypeOf(target.type));
            }
        } else if (stmt.kind === 'promiseAll') {
            const arg = unwrapParenExpr(stmt.arg);
            if (arg.kind === 'varRef') ctx.promiseAllVars.add(arg.name);
        } else if (stmt.kind === 'arrPush') {
            const target = unwrapParenExpr(stmt.target);
            if (target.kind === 'varRef') {
                let arr = ctx.varPushes.get(target.name);
                if (!arr) ctx.varPushes.set(target.name, arr = []);
                arr.push(stmt.item);
            }
        } else if (stmt.kind === 'arrSet' || stmt.kind === 'arrPop' || stmt.kind === 'arrShift' || stmt.kind === 'arrReverse') {
            const target = unwrapParenExpr(stmt.target);
            if (target.kind === 'varRef') ctx.varMutatedAsArray.add(target.name);
        } else if (stmt.kind === 'arrConcat') {
            const t1 = unwrapParenExpr(stmt.target);
            const t2 = unwrapParenExpr(stmt.other);
            if (t1.kind === 'varRef') ctx.varPassedToCall.add(t1.name);
            if (t2.kind === 'varRef') ctx.varPassedToCall.add(t2.name);
        } else if (stmt.kind === 'methodCall' || stmt.kind === 'superCall' || stmt.kind === 'funcCall' || stmt.kind === 'staticCall' || stmt.kind === 'newExpr') {
            for (const a of stmt.args) {
                const au = unwrapParenExpr(a);
                if (au.kind === 'varRef') ctx.varPassedToCall.add(au.name);
            }
        }
    });
}
