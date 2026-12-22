// Single-pass TypeChecker-powered lowering from TypeScript AST -> Typed IR.
// Uses in-process TypeScript 6 TypeChecker + flow-sensitive narrowing to resolve
// every semantic ambiguity up front so all 6 language printers stay thin and pure.

import ts from 'typescript6';
import { irUnCamelCase } from './printer.js';
import {
    IR_BOOL,
    IR_BYTES,
    IR_FLOAT,
    IR_INT,
    IR_NEVER,
    IR_NULL,
    IR_STRING,
    IR_VOID,
    formatIRType,
    irAny,
    irArray,
    irClass,
    irDict,
    irNullable,
    irPromise,
    irStruct,
    irTuple,
    irTypeEquals,
    irUnion,
    isBytesIRType,
    isDictIRType,
    isNullableType,
    isNumericType,
    isStringIRType,
    unwrapNullable,
    type IRArrayElem,
    type IRArithOp,
    type IRCalleeParamInfo,
    type IRClass,
    type IRComment,
    type IRComments,
    type IRCompareOp,
    type IRDictEntry,
    type IRExchangeTier,
    type IRExpr,
    type IRImport,
    type IRLowerStats,
    type IRMathBinaryOp,
    type IRMathUnaryOp,
    type IRMethod,
    type IRModule,
    type IRModuleMetadata,
    type IRParam,
    type IRProperty,
    type IRResolvedSig,
    type IRSourceSpan,
    type IRStmt,
    type IRType,
} from './types.js';

const { SyntaxKind, NodeFlags, TypeFlags, IndexKind, getLeadingCommentRanges, getTrailingCommentRanges } = ts;
type Node = ts.Node;
type SourceFile = ts.SourceFile;
type Checker = ts.TypeChecker;
type Type = ts.Type;

function getModifiers(node: Node): readonly ts.ModifierLike[] | undefined {
    return ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
}

function symbolDeclarations(sym: ts.Symbol | undefined): readonly ts.Declaration[] {
    if (!sym) return [];
    return sym.getDeclarations?.() ?? sym.declarations ?? [];
}

function typeParts(t: Type): readonly Type[] | undefined {
    if (t.isUnionOrIntersection()) {
        return t.types;
    }
    return undefined;
}

// ---------------------------------------------------------------------------
// Rich Strict-Mode Error
// ---------------------------------------------------------------------------

export class IRTranspilationError extends Error {
    readonly lang = 'ir';
    readonly file: string;
    readonly line: number;
    readonly col: number;
    readonly start: number;
    readonly end: number;
    readonly snippet: string;
    readonly inferredTypes?: string;

    constructor(
        message: string,
        span: IRSourceSpan,
        snippet: string,
        inferredTypes?: string,
    ) {
        const typeInfo = inferredTypes ? ` [types: ${inferredTypes}]` : '';
        const fullMsg = `Lang: ir Error: ${message} at ${span.file}:${span.line}:${span.col}${typeInfo} at ${span.start}:${span.end} node: ${JSON.stringify(snippet)}`;
        super(fullMsg);
        this.name = 'IRTranspilationError';
        this.file = span.file;
        this.line = span.line;
        this.col = span.col;
        this.start = span.start;
        this.end = span.end;
        this.snippet = snippet;
        this.inferredTypes = inferredTypes;
    }
}

export interface IRLowerOptions {
    /** Throw IRTranspilationError on unsupported syntax or untyped/ambiguous operands. */
    strict?: boolean;
    /** Override automatic WS detection (default: detected from file path `/pro/`). */
    isWs?: boolean;
    /** Override automatic prediction detection (default: detected from file path `/prediction/`). */
    isPrediction?: boolean;
    /** Skip class members and top-level statements starting before this byte offset (e.g. base Exchange delimiter). */
    minStartPos?: number;
}

// ---------------------------------------------------------------------------
// Known CCXT / Standard Libraries Classification Tables
// ---------------------------------------------------------------------------

const CRYPTO_HELPER_FUNCTIONS = new Set([
    'ecdsa', 'eddsa', 'rsa', 'jwt', 'totp', 'inflate',
]);

const CRYPTO_ALGO_ALIASES: Record<string, string> = {
    'sha1': 'sha1',
    'sha256': 'sha256',
    'sha384': 'sha384',
    'sha512': 'sha512',
    'md5': 'md5',
    'keccak': 'keccak',
    'keccak_256': 'keccak',
    'secp256k1': 'secp256k1',
    'ed25519': 'ed25519',
};

const HASHLIB_ALGOS = new Set(['sha1', 'sha256', 'sha384', 'sha512', 'md5']);

const PRECISION_CONSTANTS = new Set([
    'ROUND_UP', 'ROUND_DOWN', 'ROUND', 'TRUNCATE',
    'DECIMAL_PLACES', 'SIGNIFICANT_DIGITS', 'TICK_SIZE',
    'NO_PADDING', 'PAD_WITH_ZERO',
]);

const WS_INFRA_CLASSES = new Set([
    'ArrayCache', 'ArrayCacheBySymbolById', 'ArrayCacheByOutcomeById',
    'ArrayCacheBySymbolBySide', 'ArrayCacheByTimestamp',
    'OrderBook', 'IndexedOrderBook', 'CountedOrderBook',
    'Asks', 'Bids', 'CountedAsks', 'CountedBids', 'IndexedAsks', 'IndexedBids',
]);

// WS cache / orderbook side classes inherit from JS Array (have numeric .length and [i] access)
const ARRAY_LIKE_WS_CLASSES = new Set([
    'BaseCache', 'ArrayCache', 'ArrayCacheBySymbolById', 'ArrayCacheByOutcomeById',
    'ArrayCacheBySymbolBySide', 'ArrayCacheByTimestamp',
    'OrderBookSide', 'CountedOrderBookSide', 'IndexedOrderBookSide',
    'Asks', 'Bids', 'CountedAsks', 'CountedBids', 'IndexedAsks', 'IndexedBids',
]);

const ARRAY_PRODUCING_BASE_METHODS = new Set([
    'arraySlice', 'toArray', 'safeList', 'safeList2', 'safeListN', 'arrayConcat',
]);

const DICT_PRODUCING_BASE_METHODS = new Set([
    'extend', 'deepExtend', 'omit', 'safeDict', 'safeDict2', 'safeDictN', 'account',
]);

const MUTATING_BASE_METHODS = new Set([
    'loadMarkets', 'fetch', 'fetch2', 'request', 'setSandboxMode', 'extendExchangeOptions',
    'initializeProperties', 'afterConstruct', 'setMarkets', 'setMarketsFromExchange',
    'setProperty', 'watch', 'watchMultiple', 'spawn', 'delay', 'client', 'authenticate',
    'loadFees', 'loadAccounts', 'loadTimeDifference', 'signIn', 'throttle', 'close',
]);

// Exchange-specific base subclasses under base/exchanges/ across all ports;
// normalize to Exchange so IR printers treat inherited helpers as base methods.
const EXCHANGE_BASE_SUBCLASSES = new Set([
    'DydxExchange', 'MexcExchange', 'StarknetExchange', 'ZklinkExchange',
]);

function normalizeDeclaringClass(declNode: any): string | undefined {
    const cls = declNode?.parent;
    if (cls?.kind !== SyntaxKind.ClassDeclaration) return undefined;
    const name: string | undefined = cls.name?.text;
    return name && EXCHANGE_BASE_SUBCLASSES.has(name) ? 'Exchange' : name;
}

function isArrayLikeIRType(t: IRType): boolean {
    const u = unwrapNullable(t);
    return u.kind === 'array' || u.kind === 'tuple' || (u.kind === 'class' && ARRAY_LIKE_WS_CLASSES.has(u.name));
}

const MATH_UNARY_OPS: Record<string, IRMathUnaryOp> = {
    'floor': 'floor',
    'ceil': 'ceil',
    'round': 'round',
    'abs': 'abs',
    'log': 'log',
    'sqrt': 'sqrt',
    'trunc': 'trunc',
};

const MATH_BINARY_OPS: Record<string, IRMathBinaryOp> = {
    'min': 'min',
    'max': 'max',
    'pow': 'pow',
};

const INT_TYPE_ALIASES = new Set(['Int', 'int']);

// Flow environment: maps local variable name -> current flow-narrowed IRType
type FlowEnv = Map<string, IRType>;

interface BlockLowerResult {
    stmts: IRStmt[];
    env: FlowEnv;
    terminates: boolean;
}

interface BranchEnvs {
    thenEnv: FlowEnv;
    elseEnv: FlowEnv;
}

interface CachedSigEntry {
    resolved: IRResolvedSig;
    rawReturnType: IRType;
}

type CachedThisMethod =
    | { kind: 'single'; entry: CachedSigEntry; isImplicitApi: boolean }
    | { kind: 'pair'; e0: CachedSigEntry; min0: number; e1: CachedSigEntry; min1: number; isImplicitApi: boolean }
    | 'dynamic';

interface CachedBaseOverrideSig {
    declaringClass?: string;
    params: IRCalleeParamInfo[];
    paramTypes: Array<IRType | undefined>;
    returnType: IRType;
    rawReturnTypeName?: string;
}

interface CheckerCaches {
    typeCache: WeakMap<Type, IRType>;
    sigCache: WeakMap<ts.Signature, CachedSigEntry>;
    extTypeNodeCache: WeakMap<ts.TypeNode, { rawText: string; baseIr: IRType }>;
    implicitApiSymCache: WeakMap<ts.Symbol, boolean>;
    methodDeclSymCache: WeakMap<ts.Symbol, boolean>;
    localSymCache: WeakMap<ts.Symbol, boolean>;
    symMethodCache: WeakMap<ts.Symbol, CachedThisMethod>;
    symPropCache: WeakMap<ts.Symbol, { type: IRType; isMethodRef: boolean }>;
    baseOverrideSigCache: WeakMap<ts.Symbol, CachedBaseOverrideSig | null>;
}

const CHECKER_CACHES = new WeakMap<Checker, CheckerCaches>();

function getCheckerCaches(checker: Checker): CheckerCaches {
    let c = CHECKER_CACHES.get(checker);
    if (!c) {
        c = {
            typeCache: new WeakMap(),
            sigCache: new WeakMap(),
            extTypeNodeCache: new WeakMap(),
            implicitApiSymCache: new WeakMap(),
            methodDeclSymCache: new WeakMap(),
            localSymCache: new WeakMap(),
            symMethodCache: new WeakMap(),
            symPropCache: new WeakMap(),
            baseOverrideSigCache: new WeakMap(),
        };
        CHECKER_CACHES.set(checker, c);
    }
    return c;
}

class LazySourceSpan implements IRSourceSpan {
    #sf: SourceFile;
    #lc: ts.LineAndCharacter | undefined;
    constructor(
        sf: SourceFile,
        public readonly start: number,
        public readonly end: number,
    ) {
        this.#sf = sf;
    }
    get file(): string { return this.#sf.fileName; }
    get line(): number {
        if (this.#lc === undefined) this.#lc = this.#sf.getLineAndCharacterOfPosition(this.start);
        return this.#lc.line + 1;
    }
    get col(): number {
        if (this.#lc === undefined) this.#lc = this.#sf.getLineAndCharacterOfPosition(this.start);
        return this.#lc.character + 1;
    }
}

// ---------------------------------------------------------------------------
// Main Lowerer Class
// ---------------------------------------------------------------------------

class SourceLowerer {
    private readonly sf: SourceFile;
    private readonly checker: Checker;
    private readonly caches: CheckerCaches;
    private readonly strict: boolean;
    private readonly isWs: boolean;
    private readonly isPrediction: boolean;
    private readonly minStartPos: number;
    private readonly text: string;
    private readonly consumedCommentPos = new Set<number>();

    // Import symbol tables (populated once from top-level ImportDeclarations)
    private readonly errorImports = new Set<string>();
    private readonly typeImports = new Set<string>();
    private readonly wsInfraImports = new Set<string>();
    private readonly precisionImports = new Set<string>();
    private readonly cryptoFnImports = new Set<string>();
    private readonly cryptoAlgoImports = new Map<string, string>();
    private readonly importSources = new Map<string, string>();
    private readonly restExchangeImportMap = new Map<string, string>();

    // Metadata accumulators
    private readonly ownMethods = new Set<string>();
    private readonly implicitApiMethods = new Set<string>();
    private readonly referencedErrors = new Set<string>();
    private readonly instantiatedErrors = new Set<string>();
    private readonly referencedTypes = new Set<string>();
    private readonly signatureTypes = new Set<string>();
    private readonly referencedWsInfra = new Set<string>();
    private readonly referencedPrecisionConstants = new Set<string>();
    private usesPrecise = false;
    private usesMath = false;
    private usesJson = false;
    private usesHashlib = false;
    private usesPromiseAll = false;
    private usesAsync = false;
    private usesNumbers = false;
    private usesTime = false;
    private usesClientType = false;
    private currentMethodHasAwait = false;
    private declaredTypes = new Map<string, IRType>();
    private booleanGuards = new Map<string, { varName: string; thenType: IRType }>();
    private currentBaseTypes: ts.BaseType[] = [];
    private currentClassType: ts.InterfaceType | undefined;
    private currentClassNode: Node | undefined;
    private thisMethodCache = new Map<string, CachedThisMethod>();
    private thisPropCache = new Map<string, { type: IRType; isMethodRef: boolean } | null>();
    private lastRawExpr: IRExpr | undefined;
    private lastRawType: IRType | undefined;
    private methodThisCallees = new Map<string, Set<string>>();
    private classDepth = 0;

    private readonly stats: IRLowerStats = {
        stmtCount: 0,
        exprCount: 0,
        methodCount: 0,
        narrowedVarReads: 0,
        resolvedPlusOps: 0,
        resolvedLenOps: 0,
        resolvedSliceOps: 0,
        resolvedIndexOps: 0,
        anyTypedExprs: 0,
        fallbackResolutions: 0,
    };

    constructor(sf: SourceFile, checker: Checker, options: IRLowerOptions = {}) {
        this.sf = sf;
        this.checker = checker;
        this.caches = getCheckerCaches(checker);
        this.strict = options.strict ?? false;
        this.text = sf.text;
        const normalized = sf.fileName.replace(/\\/g, '/');
        this.isWs = options.isWs ?? normalized.includes('/pro/');
        this.isPrediction = options.isPrediction ?? normalized.includes('/prediction/');
        this.minStartPos = options.minStartPos ?? -1;
    }

    lower(): IRModule {
        const imports: IRImport[] = [];
        const classes: IRClass[] = [];
        const functions: IRMethod[] = [];
        const topLevelStmts: IRStmt[] = [];

        // Pass 0: collect imports first so symbol classification is ready
        for (const stmt of this.sf.statements) {
            if (stmt.kind === SyntaxKind.ImportDeclaration) {
                imports.push(this.lowerImport(stmt as any));
            }
        }

        // Pass 1: lower declarations & statements
        const rootEnv: FlowEnv = new Map();
        for (const stmt of this.sf.statements) {
            if (stmt.kind === SyntaxKind.ImportDeclaration || stmt.kind === SyntaxKind.EmptyStatement) {
                continue;
            }
            if (stmt.kind === SyntaxKind.ExportDeclaration || stmt.kind === SyntaxKind.ExportAssignment) {
                continue;
            }
            if (stmt.kind === SyntaxKind.InterfaceDeclaration || stmt.kind === SyntaxKind.TypeAliasDeclaration) {
                continue;
            }
            if (stmt.kind === SyntaxKind.ClassDeclaration) {
                if (this.minStartPos >= 0 && stmt.end <= this.minStartPos) {
                    continue;
                }
                classes.push(this.lowerClass(stmt as any));
            } else if (this.minStartPos >= 0 && stmt.getStart(this.sf) < this.minStartPos) {
                continue;
            } else if (stmt.kind === SyntaxKind.FunctionDeclaration) {
                functions.push(this.lowerFunctionDecl(stmt as any));
            } else {
                const lowered = this.lowerStmt(stmt, rootEnv);
                topLevelStmts.push(...lowered.stmts);
            }
        }

        const primaryClass = classes[0];
        const superClass = primaryClass?.superClass;
        const superClassModule = superClass ? this.importSources.get(superClass) : undefined;
        const isAbstractExchange = Boolean(
            superClassModule && superClassModule.replace(/\\/g, '/').includes('/abstract/')
        );
        const tier: IRExchangeTier = this.isWs ? 'pro' : (this.isPrediction ? 'prediction' : 'rest');
        const superClassIsExchangeBase = superClass === 'Exchange' || superClass === 'PredictionExchange';
        const restExchangeImports = [...this.restExchangeImportMap.entries()]
            .filter(([localName]) => localName !== superClass)
            .map(([localName, exchangeId]) => ({ localName, exchangeId }));

        const metadata: IRModuleMetadata = {
            className: primaryClass?.name,
            superClass,
            superClassModule,
            isAbstractExchange,
            tier,
            isPrediction: this.isPrediction,
            superClassIsExchangeBase,
            restExchangeImports,
            ownMethods: [...this.ownMethods],
            implicitApiMethods: [...this.implicitApiMethods].sort(),
            referencedErrors: [...this.referencedErrors],
            instantiatedErrors: [...this.instantiatedErrors],
            referencedTypes: [...this.referencedTypes].sort(),
            signatureTypes: [...this.signatureTypes].sort(),
            referencedWsInfra: [...this.referencedWsInfra].sort(),
            referencedPrecisionConstants: [...this.referencedPrecisionConstants].sort(),
            usesPrecise: this.usesPrecise,
            usesMath: this.usesMath,
            usesJson: this.usesJson,
            usesHashlib: this.usesHashlib,
            usesPromiseAll: this.usesPromiseAll,
            usesAsync: this.usesAsync,
            usesNumbers: this.usesNumbers,
            usesTime: this.usesTime,
            usesClientType: this.usesClientType,
            stats: { ...this.stats },
        };

        return {
            fileName: this.sf.fileName,
            isWs: this.isWs,
            isPrediction: this.isPrediction,
            imports,
            classes,
            functions,
            topLevelStmts,
            metadata,
        };
    }

    // -----------------------------------------------------------------------
    // Spans, Errors & Comments
    // -----------------------------------------------------------------------

    private spanOf(node: Node): IRSourceSpan {
        return new LazySourceSpan(this.sf, this.tokenStart(node), node.end);
    }

    private tokenStart(node: Node): number {
        const text = this.text;
        let i = node.pos;
        const end = node.end;
        while (i < end) {
            const ch = text.charCodeAt(i);
            if (ch === 32 || ch === 9 || ch === 10 || ch === 13 || ch === 11 || ch === 12) {
                i++;
            } else if (ch > 127 && /\s/.test(text[i])) {
                i++;
            } else {
                break;
            }
        }
        return i;
    }

    private snippetOf(node: Node): string {
        const raw = this.text.slice(this.tokenStart(node), node.end).trim().replace(/\s+/g, ' ');
        return raw.length > 100 ? raw.slice(0, 97) + '...' : raw;
    }

    private fail(node: Node, message: string, inferredTypes?: string): never {
        throw new IRTranspilationError(message, this.spanOf(node), this.snippetOf(node), inferredTypes);
    }

    private collectComments(node: Node): IRComments | undefined {
        const text = this.text;
        const leadPos = this.tokenStart(node);
        const leadingRanges = (leadPos < node.end && text.charCodeAt(leadPos) === 47)
            ? getLeadingCommentRanges(text, node.pos)
            : undefined;
        let trailPos = node.end;
        const textLen = text.length;
        while (trailPos < textLen) {
            const ch = text.charCodeAt(trailPos);
            if (ch === 32 || ch === 9) trailPos++;
            else break;
        }
        const trailingRanges = (trailPos < textLen && text.charCodeAt(trailPos) === 47)
            ? getTrailingCommentRanges(text, node.end)
            : undefined;
        if ((!leadingRanges || leadingRanges.length === 0) && (!trailingRanges || trailingRanges.length === 0)) {
            return undefined;
        }
        const leading: IRComment[] = [];
        const trailing: IRComment[] = [];

        if (leadingRanges) {
            for (const r of leadingRanges) {
                if (this.consumedCommentPos.has(r.pos)) {
                    continue;
                }
                if (this.minStartPos >= 0 && r.pos <= this.minStartPos) {
                    continue;
                }
                this.consumedCommentPos.add(r.pos);
                const raw = text.slice(r.pos, r.end);
                if (this.minStartPos >= 0 && raw.includes('METHODS BELOW THIS LINE ARE TRANSPILED FROM TYPESCRIPT')) {
                    continue;
                }
                const kind: IRComment['kind'] = raw.startsWith('/**')
                    ? 'jsdoc'
                    : (r.kind === SyntaxKind.MultiLineCommentTrivia ? 'block' : 'line');
                leading.push({ kind, text: raw });
            }
        }

        if (trailingRanges) {
            for (const r of trailingRanges) {
                if (this.consumedCommentPos.has(r.pos)) {
                    continue;
                }
                this.consumedCommentPos.add(r.pos);
                const raw = text.slice(r.pos, r.end);
                const kind: IRComment['kind'] = r.kind === SyntaxKind.MultiLineCommentTrivia ? 'block' : 'line';
                trailing.push({ kind, text: raw });
            }
        }

        if (leading.length === 0 && trailing.length === 0) {
            return undefined;
        }
        return {
            ...(leading.length > 0 ? { leading } : {}),
            ...(trailing.length > 0 ? { trailing } : {}),
        };
    }

    // -----------------------------------------------------------------------
    // TypeScript Type -> Closed Algebraic IRType
    // -----------------------------------------------------------------------

    private typeFromNode(node: Node): IRType {
        try {
            const tsType = this.checker.getTypeAtLocation(node);
            return this.convertTsTypeRoot(tsType);
        } catch {
            return irAny('checker-error');
        }
    }

    private applyCcxtAliasOverride(rawText: string, ir: IRType): IRType {
        if (rawText === 'Int') {
            return irNullable(IR_INT);
        }
        if (rawText === 'int') {
            return IR_INT;
        }
        if (rawText === 'Num') {
            return irNullable(IR_FLOAT);
        }
        if (rawText === 'Str') {
            return irNullable(IR_STRING);
        }
        if (rawText === 'Bool') {
            return irNullable(IR_BOOL);
        }
        if (rawText === 'Strings') {
            return irNullable(irArray(IR_STRING));
        }
        if (rawText === 'Dict') {
            return irDict(irAny());
        }
        if (rawText === 'NullableDict') {
            return irNullable(irDict(irAny()));
        }
        if (rawText === 'List') {
            return irArray(irAny());
        }
        if (rawText === 'NullableList') {
            return irNullable(irArray(irAny()));
        }
        if (rawText.startsWith('Promise<') && rawText.endsWith('>')) {
            const innerRaw = rawText.slice('Promise<'.length, -1).trim();
            const innerIr = ir.kind === 'promise' ? ir.inner : ir;
            return irPromise(this.applyCcxtAliasOverride(innerRaw, innerIr));
        }
        if (rawText === 'Client' || rawText === 'Precise' || rawText === 'WsOrderBook' || WS_INFRA_CLASSES.has(rawText) || this.errorImports.has(rawText)) {
            return irClass(rawText);
        }
        return ir;
    }

    private typeFromTypeAnnotation(typeNode: Node | undefined, inSignature = false): { type: IRType; rawName?: string } {
        if (typeNode === undefined) {
            return { type: irAny('unannotated') };
        }
        const rawText = this.text.slice(this.tokenStart(typeNode), typeNode.end).trim();
        this.recordTypeAnnotationReferences(typeNode, inSignature);
        try {
            const tsType = this.checker.getTypeFromTypeNode(typeNode as ts.TypeNode);
            const ir = this.applyCcxtAliasOverride(rawText, this.convertTsTypeRoot(tsType));
            return { type: ir, rawName: rawText };
        } catch {
            return { type: irAny('type-node-error'), rawName: rawText };
        }
    }

    private typeFromExternalTypeNode(typeNode: ts.TypeNode): { type: IRType; rawName?: string } {
        let cached = this.caches.extTypeNodeCache.get(typeNode);
        if (cached === undefined) {
            let rawText = '';
            try {
                const sf = typeNode.getSourceFile();
                rawText = sf ? typeNode.getText(sf).trim() : '';
            } catch {
                rawText = '';
            }
            let baseIr: IRType;
            try {
                const tsType = this.checker.getTypeFromTypeNode(typeNode);
                baseIr = this.convertTsTypeRoot(tsType);
            } catch {
                baseIr = irAny('ext-type-node-error');
            }
            cached = { rawText, baseIr };
            this.caches.extTypeNodeCache.set(typeNode, cached);
        }
        const ir = this.applyCcxtAliasOverride(cached.rawText, cached.baseIr);
        return { type: ir, ...(cached.rawText ? { rawName: cached.rawText } : {}) };
    }

    private recordTypeAnnotationReferences(typeNode: Node, inSignature = false): void {
        const visit = (n: Node) => {
            if (n.kind === SyntaxKind.TypeReference) {
                const nameNode = (n as any).typeName;
                const name = nameNode?.text;
                if (typeof name === 'string') {
                    if (name === 'Client') {
                        this.usesClientType = true;
                    } else if (this.typeImports.has(name) && !['Dict', 'NullableDict', 'List', 'NullableList', 'int', 'Endpoint', 'OHLCV'].includes(name)) {
                        this.referencedTypes.add(name);
                        if (inSignature) {
                            this.signatureTypes.add(name);
                        }
                    }
                }
            }
            n.forEachChild(visit);
        };
        visit(typeNode);
    }

    private readonly _typeSeen = new Set<object>();
    private _typeHitCycle = false;

    private convertTsTypeRoot(tsType: Type | undefined): IRType {
        if (tsType === undefined) {
            return irAny('missing');
        }
        const cached = this.caches.typeCache.get(tsType);
        if (cached !== undefined) {
            return cached;
        }
        this._typeSeen.clear();
        this._typeHitCycle = false;
        const ir = this.convertTsType(tsType, this._typeSeen);
        if (!this._typeHitCycle) {
            this.caches.typeCache.set(tsType, ir);
        }
        return ir;
    }

    private convertTsType(tsType: Type | undefined, seen: Set<object>): IRType {
        if (tsType === undefined) {
            return irAny('missing');
        }
        const cached = this.caches.typeCache.get(tsType);
        if (cached !== undefined) {
            return cached;
        }
        if (seen.has(tsType)) {
            this._typeHitCycle = true;
            return irAny('recursive');
        }
        const flags = tsType.flags;

        // Check type alias name first for CCXT semantic types
        const aliasSym = tsType.aliasSymbol ?? (tsType as any).getAliasSymbol?.();
        const aliasName: string | undefined = aliasSym?.name;
        if (aliasName) {
            if (aliasName === 'Int') {
                return irNullable(IR_INT);
            }
            if (aliasName === 'int') {
                return IR_INT;
            }
            if (aliasName === 'Num') {
                return irNullable(IR_FLOAT);
            }
            if (aliasName === 'Str') {
                return irNullable(IR_STRING);
            }
            if (aliasName === 'Bool') {
                return irNullable(IR_BOOL);
            }
            if (aliasName === 'Strings') {
                return irNullable(irArray(IR_STRING));
            }
            if (aliasName === 'Dict') {
                return irDict(irAny());
            }
            if (aliasName === 'NullableDict') {
                return irNullable(irDict(irAny()));
            }
            if (aliasName === 'List') {
                return irArray(irAny());
            }
            if (aliasName === 'NullableList') {
                return irNullable(irArray(irAny()));
            }
        }

        // Primitives & literals
        if (flags & TypeFlags.Any) {
            return irAny('ts-any');
        }
        if (flags & TypeFlags.Unknown) {
            return irAny('ts-unknown');
        }
        if (flags & TypeFlags.Never) {
            return IR_NEVER;
        }
        if (flags & TypeFlags.Void) {
            return IR_VOID;
        }
        if (flags & (TypeFlags.Undefined | TypeFlags.Null)) {
            return IR_NULL;
        }
        if (flags & (TypeFlags.String | TypeFlags.StringLiteral | TypeFlags.TemplateLiteral)) {
            return IR_STRING;
        }
        if (flags & TypeFlags.NumberLiteral) {
            const val = (tsType as any).value;
            return typeof val === 'number' && Number.isInteger(val) ? IR_INT : IR_FLOAT;
        }
        if (flags & TypeFlags.Number) {
            return IR_FLOAT;
        }
        if (flags & (TypeFlags.Boolean | TypeFlags.BooleanLiteral)) {
            return IR_BOOL;
        }
        if (flags & (TypeFlags.BigInt | TypeFlags.BigIntLiteral)) {
            return IR_INT;
        }

        // Union types
        if (flags & TypeFlags.Union) {
            const parts = typeParts(tsType) ?? [];
            let hasNull = false;
            const nonNullParts: Type[] = [];
            for (const p of parts) {
                if (p.flags & (TypeFlags.Undefined | TypeFlags.Null)) {
                    hasNull = true;
                } else {
                    nonNullParts.push(p);
                }
            }
            if (nonNullParts.length === 0) {
                return IR_NULL;
            }
            // Collapse literal unions cleanly (e.g. 'BUY' | 'SELL' -> string, true | false -> bool)
            if (nonNullParts.every((p) => (p.flags & (TypeFlags.String | TypeFlags.StringLiteral | TypeFlags.TemplateLiteral)) !== 0)) {
                return hasNull ? irNullable(IR_STRING) : IR_STRING;
            }
            if (nonNullParts.every((p) => (p.flags & (TypeFlags.Boolean | TypeFlags.BooleanLiteral)) !== 0)) {
                return hasNull ? irNullable(IR_BOOL) : IR_BOOL;
            }
            if (nonNullParts.every((p) => (p.flags & (TypeFlags.Number | TypeFlags.NumberLiteral)) !== 0)) {
                const allInt = nonNullParts.every((p) => (p.flags & TypeFlags.NumberLiteral) !== 0 && Number.isInteger((p as any).value));
                const numT = allInt ? IR_INT : IR_FLOAT;
                return hasNull ? irNullable(numT) : numT;
            }
            seen.add(tsType);
            const converted: IRType[] = [];
            for (const p of nonNullParts) {
                const c = this.convertTsType(p, seen);
                let dup = false;
                for (let j = 0; j < converted.length; j++) {
                    if (irTypeEquals(converted[j], c)) { dup = true; break; }
                }
                if (!dup) {
                    converted.push(c);
                }
            }
            seen.delete(tsType);
            const base = converted.length === 1 ? converted[0] : irUnion(converted);
            return hasNull ? irNullable(base) : base;
        }

        // Object / Reference types
        seen.add(tsType);
        try {
            if ((this.checker as any).isTupleType?.(tsType)) {
                const args = this.getTypeArgsSafe(tsType);
                return irTuple(args.map((a) => this.convertTsType(a, seen)));
            }
            if ((this.checker as any).isArrayType?.(tsType)) {
                const args = this.getTypeArgsSafe(tsType);
                const elem = args.length > 0 ? this.convertTsType(args[0], seen) : irAny();
                return irArray(elem);
            }

            const sym = tsType.symbol ?? (tsType as any).getSymbol?.();
            const symName: string | undefined = sym?.name;

            if (symName === 'Uint8Array' || symName === 'Buffer') {
                return IR_BYTES;
            }
            if (symName === 'Promise') {
                const args = this.getTypeArgsSafe(tsType);
                const inner = args.length > 0 ? this.convertTsType(args[0], seen) : irAny();
                return irPromise(inner);
            }
            if (symName === 'Dictionary' || symName === 'NestedDictionary' || symName === 'ExchangeOptions') {
                const args = this.getTypeArgsSafe(tsType);
                const val = args.length > 0 ? this.convertTsType(args[0], seen) : irAny();
                return irDict(val);
            }
            if (symName && EXCHANGE_BASE_SUBCLASSES.has(symName)) {
                return irClass('Exchange');
            }
            if (symName && (WS_INFRA_CLASSES.has(symName) || ARRAY_LIKE_WS_CLASSES.has(symName) || symName === 'Client' || symName === 'Precise' || symName === 'WsOrderBook' || symName.endsWith('Error') || symName === 'Exchange' || symName === 'PredictionExchange')) {
                return irClass(symName);
            }

            // String index signature -> dict
            try {
                const strIdx = this.checker.getIndexInfoOfType(tsType, IndexKind.String);
                if (strIdx !== undefined) {
                    const valTsType = strIdx.type ?? (strIdx as any).valueType;
                    return irDict(this.convertTsType(valTsType, seen));
                }
            } catch {
                // ignore index lookup errors on non-object types
            }
        } finally {
            seen.delete(tsType);
        }
        // Function / method types (e.g. `typeof this.handleOrderBookSubscription` or
        // `(...args) => Promise<unknown>`) are callable references, not structs or dicts.
        if ((flags & TypeFlags.Object) !== 0 && tsType.getCallSignatures().length > 0 && tsType.getConstructSignatures().length === 0) {
            return irAny('function');
        }
        const sym = tsType.symbol ?? (tsType as any).getSymbol?.();
        const symName: string | undefined = sym?.name;

        if (symName && symName !== '__type' && symName !== '__object' && symName !== 'Object') {
            return irStruct(symName);
        }

        if (flags & TypeFlags.Object || flags & TypeFlags.NonPrimitive) {
            return irDict(irAny());
        }

        const tsStr = this.checker.typeToString(tsType);
        if (tsStr === 'object') {
            return irDict(irAny());
        }
        return irAny(tsStr);
    }

    private getTypeArgsSafe(tsType: Type): readonly Type[] {
        try {
            const args = (this.checker as any).getTypeArguments?.(tsType) ?? (tsType as any).typeArguments;
            if (Array.isArray(args)) {
                return args;
            }
        } catch {
            // fallback
        }
        return [];
    }

    private buildSigEntry(sig: ts.Signature, locNode: Node): CachedSigEntry {
        const cached = this.caches.sigCache.get(sig);
        if (cached !== undefined) {
            return cached;
        }
        const params: IRCalleeParamInfo[] = sig.getParameters().map((pSym) => {
            const pDecl = pSym.valueDeclaration as ts.ParameterDeclaration | undefined;
            let pType: IRType;
            let rawTypeName: string | undefined;
            if (pDecl?.type) {
                const parsed = this.typeFromExternalTypeNode(pDecl.type);
                pType = parsed.type;
                rawTypeName = parsed.rawName;
            } else {
                pType = this.convertTsTypeRoot(this.checker.getTypeOfSymbolAtLocation(pSym, locNode));
            }
            return {
                name: pSym.name,
                type: pType,
                ...(rawTypeName ? { rawTypeName } : {}),
                isOptional: Boolean(pDecl?.questionToken || pDecl?.initializer || (pSym.flags & ts.SymbolFlags.Optional)),
                isRest: Boolean(pDecl?.dotDotDotToken),
                hasDefault: Boolean(pDecl?.initializer),
            };
        });
        const decl = sig.getDeclaration() as any;
        const retTs = this.checker.getReturnTypeOfSignature(sig);
        const rawReturnType = this.convertTsTypeRoot(retTs);
        let returnType: IRType;
        let rawReturnTypeName: string | undefined;
        if (decl?.type) {
            const parsedRet = this.typeFromExternalTypeNode(decl.type);
            returnType = parsedRet.type;
            rawReturnTypeName = parsedRet.rawName;
        } else {
            returnType = rawReturnType;
        }
        const isAsync = returnType.kind === 'promise' || Boolean((decl ? getModifiers(decl) : undefined)?.some((m) => m.kind === SyntaxKind.AsyncKeyword));
        const parentClass = normalizeDeclaringClass(decl);
        const resolved: IRResolvedSig = {
            params,
            returnType,
            ...(rawReturnTypeName ? { rawReturnTypeName } : {}),
            isAsync,
            ...(parentClass ? { declaringClass: parentClass } : {}),
        };
        const entry: CachedSigEntry = { resolved, rawReturnType };
        this.caches.sigCache.set(sig, entry);
        return entry;
    }

    private resolveCalleeEntry(callNode: any): CachedSigEntry | undefined {
        try {
            const sig = this.checker.getResolvedSignature(callNode);
            if (sig === undefined) {
                return undefined;
            }
            return this.buildSigEntry(sig, callNode);
        } catch {
            return undefined;
        }
    }

    private resolveThisMethod(methodName: string, args: readonly IRExpr[]): { entry: CachedSigEntry; isImplicitApi: boolean } | undefined {
        if (!this.currentClassType || !this.currentClassNode) return undefined;
        let cached = this.thisMethodCache.get(methodName);
        if (cached === undefined) {
            cached = 'dynamic';
            try {
                const propSym = this.currentClassType.getProperty(methodName);
                if (propSym) {
                    const isOwn = this.ownMethods.has(methodName);
                    const symCached = !isOwn ? this.caches.symMethodCache.get(propSym) : undefined;
                    if (symCached !== undefined) {
                        cached = symCached;
                    } else {
                        const propType = this.checker.getTypeOfSymbolAtLocation(propSym, this.currentClassNode);
                        const sigs = this.checker.getSignaturesOfType(propType, ts.SignatureKind.Call);
                        const computeImplicit = (): boolean => {
                            if (isOwn) return false;
                            let symImpl = this.caches.implicitApiSymCache.get(propSym);
                            if (symImpl === undefined) {
                                const decls = symbolDeclarations(propSym);
                                symImpl = false;
                                for (const d of decls) {
                                    const fn = d.getSourceFile?.()?.fileName;
                                    if (fn && (fn.includes('/abstract/') || fn.includes('\\abstract\\'))) {
                                        symImpl = true;
                                        break;
                                    }
                                }
                                this.caches.implicitApiSymCache.set(propSym, symImpl);
                            }
                            return symImpl;
                        };
                        if (sigs.length === 1 && !(sigs[0].typeParameters && sigs[0].typeParameters.length > 0)) {
                            const entry = this.buildSigEntry(sigs[0], this.currentClassNode);
                            cached = { kind: 'single', entry, isImplicitApi: computeImplicit() };
                        } else if (
                            sigs.length === 2
                            && !(sigs[0].typeParameters && sigs[0].typeParameters.length > 0)
                            && !(sigs[1].typeParameters && sigs[1].typeParameters.length > 0)
                        ) {
                            const e0 = this.buildSigEntry(sigs[0], this.currentClassNode);
                            const e1 = this.buildSigEntry(sigs[1], this.currentClassNode);
                            const p0 = e0.resolved.params;
                            const p1 = e1.resolved.params;
                            const hasRest = p0.some((p) => p.isRest) || p1.some((p) => p.isRest);
                            if (!hasRest) {
                                let min0 = 0;
                                while (min0 < p0.length && !p0[min0].isOptional) min0++;
                                let min1 = 0;
                                while (min1 < p1.length && !p1[min1].isOptional) min1++;
                                let prefixMatch = min0 === min1 + 1 && min0 === p0.length;
                                for (let i = 0; prefixMatch && i < min1; i++) {
                                    if (!irTypeEquals(p0[i].type, p1[i].type)) prefixMatch = false;
                                }
                                if (prefixMatch) {
                                    cached = { kind: 'pair', e0, min0, e1, min1, isImplicitApi: computeImplicit() };
                                }
                            }
                        }
                        if (!isOwn) this.caches.symMethodCache.set(propSym, cached);
                    }
                }
            } catch {
                cached = 'dynamic';
            }
            this.thisMethodCache.set(methodName, cached);
        }
        if (cached === 'dynamic') return undefined;
        if (cached.kind === 'single') return { entry: cached.entry, isImplicitApi: cached.isImplicitApi };
        // 2-overload fast path (e.g. safeString/safeBool/safeInteger/safeDict/safeList)
        if (args.length === cached.min1) {
            return { entry: cached.e1, isImplicitApi: cached.isImplicitApi };
        }
        if (args.length === cached.min0) {
            const lastArg = args[cached.min1];
            const expected = cached.e0.resolved.params[cached.min1].type;
            if (lastArg.kind === 'nullLit' && expected.kind !== 'any' && expected.kind !== 'nullable') {
                return { entry: cached.e1, isImplicitApi: cached.isImplicitApi };
            }
            const at = lastArg.type;
            if (
                (expected.kind === 'string' && at.kind === 'string')
                || (expected.kind === 'bool' && at.kind === 'bool')
                || ((expected.kind === 'float' || expected.kind === 'int') && (at.kind === 'int' || at.kind === 'float'))
                || (expected.kind === 'dict' && at.kind === 'dict')
                || (expected.kind === 'array' && at.kind === 'array')
            ) {
                return { entry: cached.e0, isImplicitApi: cached.isImplicitApi };
            }
        }
        return undefined;
    }

    private resolveCalleeSignature(callNode: any): IRResolvedSig | undefined {
        return this.resolveCalleeEntry(callNode)?.resolved;
    }

    private callReturnTypeFromEntry(callNode: any, entry: CachedSigEntry | undefined): IRType {
        if (entry !== undefined && entry.rawReturnType.kind !== 'any') {
            return entry.rawReturnType;
        }
        return this.typeFromNode(callNode);
    }

    // -----------------------------------------------------------------------
    // Imports, Classes, Properties, Methods
    // -----------------------------------------------------------------------

    private lowerImport(node: any): IRImport {
        const moduleSpecifier: string = node.moduleSpecifier.text;
        const clause = node.importClause;
        const isTypeOnly = Boolean(clause?.isTypeOnly);
        const defaultImport: string | undefined = clause?.name?.text;
        let namespaceImport: string | undefined;
        const namedImports: Array<{ name: string; alias?: string }> = [];

        if (defaultImport) {
            this.importSources.set(defaultImport, moduleSpecifier);
            this.classifyImport(defaultImport, defaultImport, moduleSpecifier);
            if (this.isWs) {
                const norm = moduleSpecifier.replace(/\\/g, '/');
                const m = norm.match(/^\.\.\/([a-z0-9_]+)(?:\.js)?$/);
                if (m) {
                    this.restExchangeImportMap.set(defaultImport, m[1]);
                }
            }
        }

        const bindings = clause?.namedBindings;
        if (bindings) {
            if (bindings.kind === SyntaxKind.NamespaceImport) {
                const nsName: string = bindings.name.text;
                namespaceImport = nsName;
                this.importSources.set(nsName, moduleSpecifier);
            } else if (bindings.kind === SyntaxKind.NamedImports) {
                for (const elem of bindings.elements) {
                    const importedName: string = elem.propertyName ? elem.propertyName.text : elem.name.text;
                    const localName: string = elem.name.text;
                    namedImports.push({
                        name: importedName,
                        ...(elem.propertyName ? { alias: localName } : {}),
                    });
                    this.importSources.set(localName, moduleSpecifier);
                    this.classifyImport(localName, importedName, moduleSpecifier);
                }
            }
        }

        return {
            moduleSpecifier,
            isTypeOnly,
            ...(defaultImport ? { defaultImport } : {}),
            ...(namespaceImport ? { namespaceImport } : {}),
            namedImports,
            span: this.spanOf(node),
        };
    }

    private classifyImport(localName: string, importedName: string, mod: string): void {
        const norm = mod.replace(/\\/g, '/');
        if (norm.includes('/base/errors') || norm === './errors.js' || norm === './errors') {
            this.errorImports.add(localName);
        } else if (norm.includes('/base/types') || norm === './types.js' || norm === './types') {
            this.typeImports.add(localName);
        } else if (norm.includes('/ws/Cache') || norm.includes('/ws/OrderBook')) {
            this.wsInfraImports.add(localName);
        } else if (norm.includes('/functions/number')) {
            if (PRECISION_CONSTANTS.has(localName)) {
                this.precisionImports.add(localName);
            }
        } else if (norm.includes('/functions/crypto')) {
            if (CRYPTO_HELPER_FUNCTIONS.has(localName)) {
                this.cryptoFnImports.add(localName);
            }
        } else if (norm.startsWith('@noble/hashes/') || norm.startsWith('@noble/curves/')) {
            const algo = CRYPTO_ALGO_ALIASES[localName] ?? CRYPTO_ALGO_ALIASES[importedName];
            if (algo) {
                this.cryptoAlgoImports.set(localName, algo);
            }
        }
    }

    private lowerClass(node: any): IRClass {
        const comments = this.collectComments(node);
        const name: string = node.name?.text ?? 'AnonymousClass';
        const mods = getModifiers(node) ?? [];
        const isDefaultExport = mods.some((m) => m.kind === SyntaxKind.DefaultKeyword);

        let superClass: string | undefined;
        if (node.heritageClauses) {
            for (const hc of node.heritageClauses) {
                if (hc.token === SyntaxKind.ExtendsKeyword && hc.types.length > 0) {
                    const expr = hc.types[0].expression;
                    superClass = expr.text ?? this.text.slice(this.tokenStart(expr), expr.end).trim();
                }
            }
        }

        // Pre-collect all method names declared on this class
        for (const member of node.members) {
            if (member.kind === SyntaxKind.MethodDeclaration && member.body !== undefined) {
                const mName = this.propertyNameText(member.name);
                this.ownMethods.add(mName);
            }
        }

        // Collect full base type chain from TS6 TypeChecker for override signature lookup
        const prevBaseTypes = this.currentBaseTypes;
        const prevClassType = this.currentClassType;
        const prevClassNode = this.currentClassNode;
        const prevMethodCache = this.thisMethodCache;
        const prevPropCache = this.thisPropCache;
        const prevMethodCallees = this.methodThisCallees;
        this.currentBaseTypes = [];
        this.currentClassType = undefined;
        this.currentClassNode = node;
        this.thisMethodCache = new Map();
        this.thisPropCache = new Map();
        this.methodThisCallees = new Map();
        try {
            const clsType = this.checker.getTypeAtLocation(node) as ts.InterfaceType;
            this.currentClassType = clsType;
            const seenBases = new Set<ts.BaseType>();
            const walkBases = (bt: ts.BaseType) => {
                if (seenBases.has(bt)) return;
                seenBases.add(bt);
                this.currentBaseTypes.push(bt);
                for (const parent of bt.getBaseTypes?.() ?? []) {
                    walkBases(parent);
                }
            };
            for (const bt of clsType.getBaseTypes?.() ?? []) {
                walkBases(bt);
            }
        } catch {
            // ignore base chain lookup errors
        }

        const properties: IRProperty[] = [];
        let constructorDecl: IRMethod | undefined;
        const methods: IRMethod[] = [];

        this.classDepth++;
        for (const member of node.members) {
            if (this.minStartPos >= 0 && member.getStart(this.sf) < this.minStartPos) {
                continue;
            }
            if (member.kind === SyntaxKind.PropertyDeclaration) {
                properties.push(this.lowerProperty(member));
            } else if (member.kind === SyntaxKind.Constructor) {
                if (member.body !== undefined) {
                    constructorDecl = this.lowerMethodLike(member, 'constructor', node);
                }
            } else if (member.kind === SyntaxKind.MethodDeclaration) {
                // Skip TS overload signatures without bodies
                if (member.body === undefined) {
                    continue;
                }
                const mName = this.propertyNameText(member.name);
                methods.push(this.lowerMethodLike(member, mName, node));
            }
        }
        this.classDepth--;

        this.propagateTransitiveMutatesThis(methods);
        this.currentBaseTypes = prevBaseTypes;
        this.currentClassType = prevClassType;
        this.currentClassNode = prevClassNode;
        this.thisMethodCache = prevMethodCache;
        this.thisPropCache = prevPropCache;
        this.methodThisCallees = prevMethodCallees;

        return {
            name,
            ...(superClass ? { superClass } : {}),
            isDefaultExport,
            properties,
            ...(constructorDecl ? { constructorDecl } : {}),
            methods,
            ...(comments ? { comments } : {}),
            span: this.spanOf(node),
        };
    }

    private lowerProperty(node: any): IRProperty {
        const comments = this.collectComments(node);
        const name = this.propertyNameText(node.name);
        const mods = getModifiers(node) ?? [];
        const isStatic = mods.some((m) => m.kind === SyntaxKind.StaticKeyword);
        const isReadonly = mods.some((m) => m.kind === SyntaxKind.ReadonlyKeyword);
        const visibility = this.extractVisibility(mods);
        const { type, rawName } = node.type
            ? this.typeFromTypeAnnotation(node.type)
            : { type: this.typeFromNode(node), rawName: undefined };
        const initializer = node.initializer ? this.lowerExpr(node.initializer, new Map()) : undefined;
        return {
            name,
            type,
            ...(rawName ? { rawTypeName: rawName } : {}),
            ...(initializer ? { initializer } : {}),
            isStatic,
            isReadonly,
            visibility,
            ...(comments ? { comments } : {}),
            span: this.spanOf(node),
        };
    }

    private lowerFunctionDecl(node: any): IRMethod {
        const name: string = node.name?.text ?? 'anonymous';
        return this.lowerMethodLike(node, name);
    }

    private lowerMethodLike(node: any, name: string, classNode?: Node): IRMethod {
        this.stats.methodCount++;
        const comments = this.collectComments(node);
        const mods = getModifiers(node) ?? [];
        const isAsync = mods.some((m) => m.kind === SyntaxKind.AsyncKeyword);
        const isStatic = mods.some((m) => m.kind === SyntaxKind.StaticKeyword);
        const isOverride = mods.some((m) => m.kind === SyntaxKind.OverrideKeyword);
        const visibility = this.extractVisibility(mods);

        if (isAsync) {
            this.usesAsync = true;
        }

        const env: FlowEnv = new Map();
        const savedDeclared = this.declaredTypes;
        const savedGuards = this.booleanGuards;
        this.declaredTypes = new Map();
        this.booleanGuards = new Map();

        const params: IRParam[] = [];
        for (const p of node.parameters ?? []) {
            const param = this.lowerParam(p, env, true);
            params.push(param);
            env.set(param.name, param.type);
            this.declaredTypes.set(param.name, param.type);
        }

        let returnType: IRType = IR_VOID;
        let rawReturnTypeName: string | undefined;
        if (node.type) {
            const parsed = this.typeFromTypeAnnotation(node.type, true);
            returnType = parsed.type;
            rawReturnTypeName = parsed.rawName;
        } else {
            try {
                const sig = this.checker.getSignatureFromDeclaration(node);
                if (sig !== undefined) {
                    returnType = this.convertTsType(this.checker.getReturnTypeOfSignature(sig), new Set());
                }
            } catch {
                returnType = irAny('unannotated-return');
            }
        }

        // Resolve overridden base-class signature for PHP contravariance & Go/Java/C#/Rust override compatibility
        let baseDeclaringClass: string | undefined;
        let baseParams: IRCalleeParamInfo[] | undefined;
        let baseParamTypes: Array<IRType | undefined> | undefined;
        let baseReturnType: IRType | undefined;
        let baseRawReturnTypeName: string | undefined;
        if (classNode !== undefined && name !== 'constructor' && this.currentBaseTypes.length > 0) {
            const baseSig = this.resolveBaseMethodSignature(name, classNode);
            if (baseSig !== undefined) {
                baseDeclaringClass = baseSig.declaringClass;
                baseParams = baseSig.params;
                baseParamTypes = baseSig.paramTypes;
                baseReturnType = baseSig.returnType;
                baseRawReturnTypeName = baseSig.rawReturnTypeName;
            }
        }

        const prevHasAwait = this.currentMethodHasAwait;
        this.currentMethodHasAwait = false;
        const bodyResult = node.body ? this.lowerBlock(node.body, env) : { stmts: [], env, terminates: false };
        const hasAwait = this.currentMethodHasAwait;
        this.currentMethodHasAwait = prevHasAwait;
        this.declaredTypes = savedDeclared;
        this.booleanGuards = savedGuards;

        const mut = this.analyzeMethodMutability(params, bodyResult.stmts);
        if (classNode !== undefined && mut.thisCallees.size > 0) {
            this.methodThisCallees.set(name, mut.thisCallees);
        }

        return {
            name,
            snakeName: name === 'constructor' ? 'constructor' : irUnCamelCase(name),
            params,
            returnType,
            ...(rawReturnTypeName ? { rawReturnTypeName } : {}),
            ...(node.type ? { hasExplicitReturnType: true } : {}),
            ...(baseDeclaringClass ? { baseDeclaringClass } : {}),
            ...(baseParams ? { baseParams } : {}),
            ...(baseParamTypes ? { baseParamTypes } : {}),
            ...(baseReturnType ? { baseReturnType } : {}),
            ...(baseRawReturnTypeName ? { baseRawReturnTypeName } : {}),
            isAsync,
            isStatic,
            isOverride,
            hasAwait,
            ...(mut.mutatesThis ? { mutatesThis: true } : {}),
            ...(mut.mutatedParams.length > 0 ? { mutatedParams: mut.mutatedParams } : {}),
            visibility,
            body: bodyResult.stmts,
            ...(comments ? { comments } : {}),
            span: this.spanOf(node),
        };
    }

    private lowerParam(node: any, env: FlowEnv, inSignature = false): IRParam {
        const name: string = node.name.text;
        const isRest = Boolean(node.dotDotDotToken);
        const isOptional = Boolean(node.questionToken || node.initializer);
        const parsed = node.type
            ? this.typeFromTypeAnnotation(node.type, inSignature)
            : { type: this.typeFromNode(node), rawName: undefined };
        const defaultValue = node.initializer ? this.lowerExpr(node.initializer, env) : undefined;
        let paramType = parsed.type;
        if (paramType.kind === 'any' && defaultValue && defaultValue.type.kind !== 'any' && defaultValue.type.kind !== 'null') {
            paramType = defaultValue.type;
        }
        return {
            name,
            type: paramType,
            ...(parsed.rawName ? { rawTypeName: parsed.rawName } : {}),
            ...(node.type ? { hasExplicitType: true } : {}),
            ...(defaultValue ? { defaultValue } : {}),
            isRest,
            isOptional,
            span: this.spanOf(node),
        };
    }

    private resolveBaseMethodSignature(
        methodName: string,
        locationNode: Node,
    ): CachedBaseOverrideSig | undefined {
        for (const bt of this.currentBaseTypes) {
            try {
                const prop = bt.getProperty(methodName);
                if (!prop) continue;
                const cached = this.caches.baseOverrideSigCache.get(prop);
                if (cached !== undefined) {
                    if (cached !== null) return cached;
                    continue;
                }
                const propType = this.checker.getTypeOfSymbolAtLocation(prop, locationNode);
                const sigs = propType.getCallSignatures();
                if (sigs.length === 0) {
                    this.caches.baseOverrideSigCache.set(prop, null);
                    continue;
                }
                const sig = sigs[0];
                const propDecl = (prop.valueDeclaration ?? prop.declarations?.[0]) as any;
                const sigDecl = sig.getDeclaration() as any;
                const declNode = sigDecl ?? propDecl;
                const declaringClass = normalizeDeclaringClass(declNode);
                const params: IRCalleeParamInfo[] = sig.getParameters().map((pSym) => {
                    const pDecl = pSym.valueDeclaration as ts.ParameterDeclaration | undefined;
                    let pType: IRType;
                    let rawTypeName: string | undefined;
                    if (pDecl?.type) {
                        const parsed = this.typeFromExternalTypeNode(pDecl.type);
                        pType = parsed.type;
                        rawTypeName = parsed.rawName;
                    } else {
                        pType = this.convertTsType(this.checker.getTypeOfSymbolAtLocation(pSym, locationNode), new Set());
                    }
                    return {
                        name: pSym.name,
                        type: pType,
                        ...(rawTypeName ? { rawTypeName } : {}),
                        isOptional: Boolean(pDecl?.questionToken || pDecl?.initializer || (pSym.flags & ts.SymbolFlags.Optional)),
                        isRest: Boolean(pDecl?.dotDotDotToken),
                        hasDefault: Boolean(pDecl?.initializer),
                    };
                });
                const paramTypes = params.map((p) => p.type);
                let returnType: IRType;
                let rawReturnTypeName: string | undefined;
                if (declNode?.type) {
                    const parsedRet = this.typeFromExternalTypeNode(declNode.type);
                    returnType = parsedRet.type;
                    rawReturnTypeName = parsedRet.rawName;
                } else {
                    returnType = this.convertTsTypeRoot(this.checker.getReturnTypeOfSignature(sig));
                }
                const res: CachedBaseOverrideSig = { declaringClass, params, paramTypes, returnType, ...(rawReturnTypeName ? { rawReturnTypeName } : {}) };
                this.caches.baseOverrideSigCache.set(prop, res);
                return res;
            } catch {
                // try next base class
            }
        }
        return undefined;
    }

    private analyzeMethodMutability(
        params: readonly IRParam[],
        stmts: IRStmt[],
    ): { mutatesThis: boolean; mutatedParams: string[]; thisCallees: Set<string> } {
        const paramNames = new Set(params.map((p) => p.name));
        const mutatedVars = new Set<string>();
        const thisCallees = new Set<string>();
        let mutatesThis = false;

        const markTargetMutated = (expr: IRExpr): void => {
            if (expr.kind === 'varRef') {
                mutatedVars.add(expr.name);
            } else if (expr.kind === 'thisRef') {
                mutatesThis = true;
            } else if (expr.kind === 'propGet' || expr.kind === 'dictGet' || expr.kind === 'arrGet') {
                markTargetMutated(expr.target);
            }
        };

        const visitExpr = (e: IRExpr | undefined): void => {
            if (!e) return;
            switch (e.kind) {
            case 'propSet':
                markTargetMutated(e.target);
                visitExpr(e.target);
                visitExpr(e.value);
                break;
            case 'dictSet':
                markTargetMutated(e.target);
                visitExpr(e.target);
                visitExpr(e.key);
                visitExpr(e.value);
                break;
            case 'arrSet':
                markTargetMutated(e.target);
                visitExpr(e.target);
                visitExpr(e.index);
                visitExpr(e.value);
                break;
            case 'arrPush':
                markTargetMutated(e.target);
                visitExpr(e.target);
                visitExpr(e.item);
                break;
            case 'arrPop':
            case 'arrShift':
            case 'arrReverse':
                markTargetMutated(e.target);
                visitExpr(e.target);
                break;
            case 'dictDelete':
                markTargetMutated(e.target);
                visitExpr(e.target);
                visitExpr(e.key);
                break;
            case 'update':
                markTargetMutated(e.operand);
                visitExpr(e.operand);
                break;
            case 'arrayLit': e.elements.forEach((el) => visitExpr(el.expr)); break;
            case 'dictLit': e.entries.forEach((en) => { visitExpr(en.key); visitExpr(en.value); }); break;
            case 'propGet': visitExpr(e.target); break;
            case 'strConcat':
            case 'numAdd':
            case 'compare':
            case 'nullishCoalesce': visitExpr(e.left); visitExpr(e.right); break;
            case 'strLen':
            case 'arrLen':
            case 'dictLen':
            case 'bytesLen':
            case 'strTrim':
            case 'strToLower':
            case 'strToUpper':
            case 'dictKeys':
            case 'dictValues': visitExpr(e.target); break;
            case 'strSlice':
            case 'arrSlice':
            case 'bytesSlice': visitExpr(e.target); visitExpr(e.start); visitExpr(e.end); break;
            case 'dictGet':
            case 'dictHasKey': visitExpr(e.target); visitExpr(e.key); break;
            case 'arrGet':
            case 'strGet': visitExpr(e.target); visitExpr(e.index); break;
            case 'strIncludes':
            case 'strIndexOf': visitExpr(e.target); visitExpr(e.search); break;
            case 'arrIncludes':
            case 'arrIndexOf': visitExpr(e.target); visitExpr(e.item); break;
            case 'strSplit':
            case 'arrJoin': visitExpr(e.target); visitExpr(e.sep); break;
            case 'strReplace':
            case 'strReplaceAll': visitExpr(e.target); visitExpr(e.search); visitExpr(e.replacement); break;
            case 'strStartsWith': visitExpr(e.target); visitExpr(e.prefix); break;
            case 'strEndsWith': visitExpr(e.target); visitExpr(e.suffix); break;
            case 'strPadStart':
            case 'strPadEnd': visitExpr(e.target); visitExpr(e.length); visitExpr(e.padChar); break;
            case 'toString': visitExpr(e.target); visitExpr(e.radix); break;
            case 'arrConcat': visitExpr(e.target); visitExpr(e.other); break;
            case 'jsonParse':
            case 'jsonStringify':
            case 'promiseAll':
            case 'mathUnary':
            case 'parseFloat':
            case 'numberIsInteger': visitExpr(e.arg); break;
            case 'parseInt': visitExpr(e.arg); visitExpr(e.radix); break;
            case 'mathBinary': visitExpr(e.left); visitExpr(e.right); break;
            case 'typeCheck': visitExpr(e.target); break;
            case 'arith':
            case 'logical': visitExpr(e.left); visitExpr(e.right); break;
            case 'truthy':
            case 'awaitExpr':
            case 'cast':
            case 'paren': visitExpr(e.expr); break;
            case 'methodCall':
                if (e.receiver.kind === 'thisRef') {
                    thisCallees.add(e.method);
                    if (e.isImplicitApi || e.calleeSig?.isAsync || MUTATING_BASE_METHODS.has(e.method)) {
                        mutatesThis = true;
                    }
                } else if (e.receiver.kind === 'varRef' && ['append', 'push', 'store', 'storeArray', 'limit', 'update', 'reset', 'clear', 'resolve', 'reject'].includes(e.method)) {
                    mutatedVars.add(e.receiver.name);
                }
                visitExpr(e.receiver);
                e.args.forEach(visitExpr);
                break;
            case 'superCall':
                if (e.calleeSig?.isAsync || MUTATING_BASE_METHODS.has(e.method)) {
                    mutatesThis = true;
                }
                e.args.forEach(visitExpr);
                break;
            case 'staticCall':
            case 'funcCall': e.args.forEach(visitExpr); break;
            case 'newExpr': visitExpr(e.targetExpr); e.args.forEach(visitExpr); break;
            case 'dynamicCall':
                mutatesThis = true;
                visitExpr(e.callee);
                e.args.forEach(visitExpr);
                break;
            case 'ternary': visitExpr(e.cond); visitExpr(e.thenExpr); visitExpr(e.elseExpr); break;
            case 'lambda':
                if (Array.isArray(e.body)) e.body.forEach(visitStmt);
                else visitExpr(e.body);
                break;
            case 'strLit':
            case 'intLit':
            case 'floatLit':
            case 'boolLit':
            case 'nullLit':
            case 'varRef':
            case 'thisRef':
            case 'dateNow':
                break;
            }
        };

        const varDecls: Array<Extract<IRStmt, { kind: 'varDecl' }>> = [];
        const visitStmt = (s: IRStmt): void => {
            switch (s.kind) {
            case 'varDecl':
                varDecls.push(s);
                visitExpr(s.init);
                break;
            case 'arrayDestructure':
                if (!s.isConst) {
                    for (const t of s.targets) {
                        if (t) mutatedVars.add(t.name);
                    }
                }
                visitExpr(s.init);
                break;
            case 'objectDestructure':
                visitExpr(s.init);
                break;
            case 'assign':
            case 'compoundAssign':
                markTargetMutated(s.target);
                visitExpr(s.target);
                visitExpr(s.value);
                break;
            case 'exprStmt': visitExpr(s.expr); break;
            case 'returnStmt': visitExpr(s.value); break;
            case 'throwStmt': visitExpr(s.expr); break;
            case 'ifStmt':
                visitExpr(s.cond);
                s.thenBody.forEach(visitStmt);
                s.elseBody?.forEach(visitStmt);
                break;
            case 'forRange':
                visitExpr(s.start);
                visitExpr(s.end);
                visitExpr(s.step);
                s.body.forEach(visitStmt);
                break;
            case 'forLoop':
                if (s.init) visitStmt(s.init);
                visitExpr(s.cond);
                visitExpr(s.update);
                s.body.forEach(visitStmt);
                break;
            case 'forOf':
                visitExpr(s.iterable);
                s.body.forEach(visitStmt);
                break;
            case 'forIn':
                visitExpr(s.object);
                s.body.forEach(visitStmt);
                break;
            case 'whileStmt':
                visitExpr(s.cond);
                s.body.forEach(visitStmt);
                break;
            case 'switchStmt':
                visitExpr(s.discr);
                s.cases.forEach((c) => { visitExpr(c.test); c.body.forEach(visitStmt); });
                break;
            case 'tryStmt':
                s.tryBody.forEach(visitStmt);
                s.catchBody?.forEach(visitStmt);
                s.finallyBody?.forEach(visitStmt);
                break;
            case 'blockStmt':
                s.body.forEach(visitStmt);
                break;
            case 'breakStmt':
            case 'continueStmt':
            case 'commentStmt':
                break;
            }
        };

        stmts.forEach(visitStmt);
        for (const decl of varDecls) {
            if (mutatedVars.has(decl.name)) {
                decl.isMutated = true;
            }
        }
        const mutatedParams = [...mutatedVars].filter((v) => paramNames.has(v));
        return { mutatesThis, mutatedParams, thisCallees };
    }

    /** Fixed-point propagation of mutatesThis across intra-class `this.m(...)` calls. */
    private propagateTransitiveMutatesThis(methods: IRMethod[]): void {
        const byName = new Map<string, IRMethod>();
        const edges = this.methodThisCallees;
        for (const m of methods) {
            byName.set(m.name, m);
        }
        let changed = true;
        while (changed) {
            changed = false;
            for (const m of methods) {
                if (m.mutatesThis) continue;
                const callees = edges.get(m.name);
                if (!callees) continue;
                for (const callee of callees) {
                    if (byName.get(callee)?.mutatesThis) {
                        m.mutatesThis = true;
                        changed = true;
                        break;
                    }
                }
            }
        }
    }

    private extractVisibility(mods: readonly Node[]): 'public' | 'protected' | 'private' {
        if (mods.some((m) => m.kind === SyntaxKind.PrivateKeyword)) {
            return 'private';
        }
        if (mods.some((m) => m.kind === SyntaxKind.ProtectedKeyword)) {
            return 'protected';
        }
        return 'public';
    }

    // -----------------------------------------------------------------------
    // Statements & Flow-Sensitive Narrowing
    // -----------------------------------------------------------------------

    private lowerBlock(blockNode: any, env: FlowEnv): BlockLowerResult {
        let curEnv: FlowEnv = new Map(env);
        const stmts: IRStmt[] = [];
        let terminates = false;
        for (const s of blockNode.statements ?? []) {
            const res = this.lowerStmt(s, curEnv);
            stmts.push(...res.stmts);
            curEnv = res.env;
            if (res.terminates) {
                terminates = true;
            }
        }
        return { stmts, env: curEnv, terminates };
    }

    private lowerStmtList(node: Node, env: FlowEnv): BlockLowerResult {
        if (node.kind === SyntaxKind.Block) {
            return this.lowerBlock(node, env);
        }
        return this.lowerStmt(node, env);
    }

    private lowerStmt(node: any, env: FlowEnv): BlockLowerResult {
        if (node.kind === SyntaxKind.EmptyStatement) {
            return { stmts: [], env, terminates: false };
        }
        this.stats.stmtCount++;
        const comments = this.collectComments(node);
        const span = this.spanOf(node);
        const base = { ...(comments ? { comments } : {}), span };

        switch (node.kind) {
        case SyntaxKind.VariableStatement:
            return this.lowerVariableStatement(node, env, base);

        case SyntaxKind.ExpressionStatement:
            return this.lowerExpressionStatement(node, env, base);

        case SyntaxKind.ReturnStatement: {
            const value = node.expression ? this.lowerExpr(node.expression, env) : undefined;
            return {
                stmts: [{ ...base, kind: 'returnStmt', ...(value ? { value } : {}) }],
                env,
                terminates: true,
            };
        }

        case SyntaxKind.ThrowStatement: {
            const expr = this.lowerExpr(node.expression, env);
            return {
                stmts: [{ ...base, kind: 'throwStmt', expr }],
                env,
                terminates: true,
            };
        }

        case SyntaxKind.IfStatement:
            return this.lowerIfStatement(node, env, base);

        case SyntaxKind.ForStatement:
            return this.lowerForStatement(node, env, base);

        case SyntaxKind.ForOfStatement: {
            const loopEnv = this.widenMutatedVars(node.statement, env);
            const iterable = this.lowerExpr(node.expression, loopEnv);
            const varName = this.extractLoopVarName(node.initializer);
            const elemType = unwrapNullable(iterable.type).kind === 'array'
                ? (unwrapNullable(iterable.type) as { kind: 'array'; elem: IRType }).elem
                : irAny();
            const bodyEnv = new Map(loopEnv);
            bodyEnv.set(varName, elemType);
            this.declaredTypes.set(varName, elemType);
            const bodyRes = this.lowerStmtList(node.statement, bodyEnv);
            return {
                stmts: [{ ...base, kind: 'forOf', varName, varType: elemType, iterable, body: bodyRes.stmts }],
                env: loopEnv,
                terminates: false,
            };
        }

        case SyntaxKind.ForInStatement: {
            const loopEnv = this.widenMutatedVars(node.statement, env);
            const object = this.lowerExpr(node.expression, loopEnv);
            const varName = this.extractLoopVarName(node.initializer);
            const bodyEnv = new Map(loopEnv);
            bodyEnv.set(varName, IR_STRING);
            this.declaredTypes.set(varName, IR_STRING);
            const bodyRes = this.lowerStmtList(node.statement, bodyEnv);
            return {
                stmts: [{ ...base, kind: 'forIn', varName, object, body: bodyRes.stmts }],
                env: loopEnv,
                terminates: false,
            };
        }

        case SyntaxKind.WhileStatement: {
            const loopEnv = this.widenMutatedVars(node.statement, env);
            const { thenEnv } = this.computeBranchEnvs(node.expression, loopEnv);
            const cond = this.lowerExpr(node.expression, loopEnv);
            const bodyRes = this.lowerStmtList(node.statement, thenEnv);
            return {
                stmts: [{ ...base, kind: 'whileStmt', cond, body: bodyRes.stmts }],
                env: loopEnv,
                terminates: false,
            };
        }

        case SyntaxKind.DoStatement: {
            const loopEnv = this.widenMutatedVars(node.statement, env);
            const bodyRes = this.lowerStmtList(node.statement, loopEnv);
            const cond = this.lowerExpr(node.expression, loopEnv);
            return {
                stmts: [{ ...base, kind: 'whileStmt', cond, body: bodyRes.stmts }],
                env: loopEnv,
                terminates: false,
            };
        }

        case SyntaxKind.SwitchStatement: {
            const discr = this.lowerExpr(node.expression, env);
            const cases: Array<{ test?: IRExpr; body: IRStmt[]; comments?: IRComments }> = [];
            for (const cl of node.caseBlock.clauses ?? []) {
                const clComments = this.collectComments(cl);
                const test = cl.expression ? this.lowerExpr(cl.expression, env) : undefined;
                let clEnv: FlowEnv = new Map(env);
                const clStmts: IRStmt[] = [];
                for (const s of cl.statements ?? []) {
                    const r = this.lowerStmt(s, clEnv);
                    clStmts.push(...r.stmts);
                    clEnv = r.env;
                }
                cases.push({ ...(test ? { test } : {}), body: clStmts, ...(clComments ? { comments: clComments } : {}) });
            }
            return {
                stmts: [{ ...base, kind: 'switchStmt', discr, cases }],
                env: this.widenMutatedVars(node.caseBlock, env),
                terminates: false,
            };
        }

        case SyntaxKind.TryStatement: {
            const tryRes = this.lowerBlock(node.tryBlock, env);
            let catchVar: string | undefined;
            let catchBody: IRStmt[] | undefined;
            if (node.catchClause) {
                const cv: string = node.catchClause.variableDeclaration?.name?.text ?? 'e';
                catchVar = cv;
                const catchEnv = new Map(env);
                catchEnv.set(cv, irClass('Exception'));
                this.declaredTypes.set(cv, irClass('Exception'));
                catchBody = this.lowerBlock(node.catchClause.block, catchEnv).stmts;
            }
            const finallyBody = node.finallyBlock ? this.lowerBlock(node.finallyBlock, env).stmts : undefined;
            return {
                stmts: [{
                    ...base,
                    kind: 'tryStmt',
                    tryBody: tryRes.stmts,
                    ...(catchVar ? { catchVar } : {}),
                    ...(catchBody ? { catchBody } : {}),
                    ...(finallyBody ? { finallyBody } : {}),
                }],
                env: this.widenMutatedVars(node, env),
                terminates: false,
            };
        }

        case SyntaxKind.BreakStatement:
            return { stmts: [{ ...base, kind: 'breakStmt' }], env, terminates: true };

        case SyntaxKind.ContinueStatement:
            return { stmts: [{ ...base, kind: 'continueStmt' }], env, terminates: true };

        case SyntaxKind.Block: {
            const blockRes = this.lowerBlock(node, env);
            return {
                stmts: [{ ...base, kind: 'blockStmt', body: blockRes.stmts }],
                env: blockRes.env,
                terminates: blockRes.terminates,
            };
        }

        default:
            return this.fail(node, `Unsupported statement kind: ${SyntaxKind[node.kind]}`);
        }
    }

    private lowerVariableStatement(
        node: any,
        env: FlowEnv,
        base: { comments?: IRComments; span: IRSourceSpan },
    ): BlockLowerResult {
        const declList = node.declarationList;
        const isConst = (declList.flags & NodeFlags.Const) !== 0;
        const nextEnv = node.parent?.kind === SyntaxKind.Block ? env : new Map(env);
        const stmts: IRStmt[] = [];

        for (let i = 0; i < declList.declarations.length; i++) {
            const decl = declList.declarations[i];
            const declBase = i === 0 ? base : { span: this.spanOf(decl) };
            const init = decl.initializer ? this.lowerExpr(decl.initializer, nextEnv) : undefined;

            if (decl.name.kind === SyntaxKind.Identifier) {
                const name: string = decl.name.text;
                const ann = decl.type ? this.typeFromTypeAnnotation(decl.type) : undefined;
                let varType: IRType;
                if (ann) {
                    varType = ann.type;
                } else if (isConst && init !== undefined && init === this.lastRawExpr && this.lastRawType !== undefined) {
                    varType = this.lastRawType;
                } else if (
                    isConst
                    && init !== undefined
                    && (
                        init.kind === 'strLit'
                        || init.kind === 'intLit'
                        || init.kind === 'floatLit'
                        || init.kind === 'boolLit'
                        || init.kind === 'parseInt'
                        || init.kind === 'parseFloat'
                        || init.kind === 'jsonStringify'
                        || init.kind === 'dictKeys'
                        || init.kind === 'typeCheck'
                        || init.kind === 'compare'
                        || (init.kind === 'logical' && init.op === 'not')
                        || init.kind === 'strConcat'
                        || init.kind === 'strLen'
                        || init.kind === 'arrLen'
                        || init.kind === 'strIndexOf'
                        || init.kind === 'strIncludes'
                        || init.kind === 'strStartsWith'
                        || init.kind === 'strEndsWith'
                        || init.kind === 'strToUpper'
                        || init.kind === 'strToLower'
                        || init.kind === 'strTrim'
                        || init.kind === 'strReplace'
                        || init.kind === 'strSplit'
                        || init.kind === 'strSlice'
                    )
                ) {
                    varType = init.type;
                } else {
                    varType = this.typeFromNode(decl.name);
                }
                // Preserve integer precision when initialized from an int expression
                if (init && init.type.kind === 'int' && varType.kind === 'float') {
                    varType = IR_INT;
                } else if (varType.kind === 'any' && init && init.type.kind !== 'any' && init.type.kind !== 'null') {
                    varType = init.type;
                }
                this.declaredTypes.set(name, varType);
                // Track aliased boolean type guards (e.g. `const isList = Array.isArray(x)`)
                if (init?.kind === 'typeCheck' && !init.negated && init.target.kind === 'varRef') {
                    const guardType = init.check === 'isArray' ? irArray(irAny())
                        : (init.check === 'isString' ? IR_STRING
                            : (init.check === 'isNumber' ? IR_FLOAT
                                : (init.check === 'isBool' ? IR_BOOL
                                    : (init.check === 'isDict' ? irDict(irAny()) : undefined))));
                    if (guardType !== undefined) {
                        this.booleanGuards.set(name, { varName: init.target.name, thenType: guardType });
                    }
                }
                // Flow type starts narrowed if initialized with a concrete non-null value
                const flowType = (init && init.type.kind !== 'null' && init.type.kind !== 'any' && init.type.kind !== 'nullable')
                    ? (varType.kind === 'nullable' ? unwrapNullable(varType) : varType)
                    : varType;
                nextEnv.set(name, flowType);
                stmts.push({
                    ...declBase,
                    kind: 'varDecl',
                    name,
                    varType,
                    ...(ann?.rawName ? { rawTypeName: ann.rawName } : {}),
                    ...(init ? { init } : {}),
                    isConst,
                });
            } else if (decl.name.kind === SyntaxKind.ArrayBindingPattern) {
                if (!init) {
                    this.fail(decl, 'Array destructuring requires an initializer');
                }
                const tupleElems = unwrapNullable(init.type).kind === 'tuple'
                    ? (unwrapNullable(init.type) as { kind: 'tuple'; elems: readonly IRType[] }).elems
                    : undefined;
                const targets: Array<{ name: string; type: IRType } | null> = [];
                for (let idx = 0; idx < decl.name.elements.length; idx++) {
                    const elem = decl.name.elements[idx];
                    if (!elem || elem.kind === SyntaxKind.OmittedExpression || !elem.name) {
                        targets.push(null);
                        continue;
                    }
                    const bName: string = elem.name.text;
                    let bType = this.typeFromNode(elem.name);
                    if (bType.kind === 'any' && tupleElems && idx < tupleElems.length) {
                        bType = tupleElems[idx];
                    }
                    // Refine Int tuple slots (e.g. handleOptionIntegerAndParams -> [number, Dict])
                    if (bType.kind === 'float' && tupleElems && idx < tupleElems.length && tupleElems[idx].kind === 'int') {
                        bType = IR_INT;
                    }
                    this.declaredTypes.set(bName, bType);
                    nextEnv.set(bName, bType);
                    targets.push({ name: bName, type: bType });
                }
                stmts.push({
                    ...declBase,
                    kind: 'arrayDestructure',
                    targets,
                    init,
                    isConst,
                });
            } else if (decl.name.kind === SyntaxKind.ObjectBindingPattern) {
                if (!init) {
                    this.fail(decl, 'Object destructuring requires an initializer');
                }
                const targets: Array<{ key: string; name: string; type: IRType }> = [];
                for (const elem of decl.name.elements) {
                    const bName: string = elem.name.text;
                    const key: string = elem.propertyName ? this.propertyNameText(elem.propertyName) : bName;
                    const bType = this.typeFromNode(elem.name);
                    this.declaredTypes.set(bName, bType);
                    nextEnv.set(bName, bType);
                    targets.push({ key, name: bName, type: bType });
                }
                stmts.push({
                    ...declBase,
                    kind: 'objectDestructure',
                    targets,
                    init,
                    isConst,
                });
            } else {
                this.fail(decl.name, `Unsupported binding pattern: ${SyntaxKind[decl.name.kind]}`);
            }
        }

        return { stmts, env: nextEnv, terminates: false };
    }

    private lowerExpressionStatement(
        node: any,
        env: FlowEnv,
        base: { comments?: IRComments; span: IRSourceSpan },
    ): BlockLowerResult {
        const exprNode = node.expression;
        if (exprNode.kind === SyntaxKind.BinaryExpression) {
            const opKind = exprNode.operatorToken.kind;
            if (opKind === SyntaxKind.EqualsToken) {
                // Array destructuring assignment: [a, b] = expr
                if (exprNode.left.kind === SyntaxKind.ArrayLiteralExpression) {
                    const init = this.lowerExpr(exprNode.right, env);
                    const nextEnv = new Map(env);
                    const targets: Array<{ name: string; type: IRType } | null> = [];
                    for (const elem of exprNode.left.elements) {
                        if (elem.kind === SyntaxKind.OmittedExpression) {
                            targets.push(null);
                        } else if (elem.kind === SyntaxKind.Identifier) {
                            const t = this.typeFromNode(elem);
                            nextEnv.set(elem.text, t);
                            targets.push({ name: elem.text, type: t });
                        } else {
                            this.fail(elem, 'Unsupported destructuring assignment target');
                        }
                    }
                    return {
                        stmts: [{ ...base, kind: 'arrayDestructure', targets, init, isConst: false }],
                        env: nextEnv,
                        terminates: false,
                    };
                }

                const value = this.lowerExpr(exprNode.right, env);
                const target = this.lowerAssignTarget(exprNode.left, value, env);
                const nextEnv = new Map(env);
                if (exprNode.left.kind === SyntaxKind.Identifier) {
                    const vName: string = exprNode.left.text;
                    if (value.type.kind === 'null') {
                        const declT = this.declaredTypes.get(vName);
                        nextEnv.set(vName, declT ? irNullable(declT) : IR_NULL);
                    } else if (value.type.kind !== 'any') {
                        nextEnv.set(vName, value.type);
                    } else {
                        const declT = this.declaredTypes.get(vName);
                        if (declT) {
                            nextEnv.set(vName, declT);
                        }
                    }
                }
                // If target became dictSet/arrSet/propSet, emit as exprStmt; else assign stmt
                if (target.kind === 'dictSet' || target.kind === 'arrSet' || target.kind === 'propSet') {
                    return {
                        stmts: [{ ...base, kind: 'exprStmt', expr: target }],
                        env: nextEnv,
                        terminates: false,
                    };
                }
                return {
                    stmts: [{ ...base, kind: 'assign', target, value }],
                    env: nextEnv,
                    terminates: false,
                };
            }

            const compoundOp = this.mapCompoundAssignOp(opKind, exprNode, env);
            if (compoundOp !== undefined) {
                const target = this.lowerExpr(exprNode.left, env);
                const value = this.lowerExpr(exprNode.right, env);
                return {
                    stmts: [{ ...base, kind: 'compoundAssign', op: compoundOp, target, value }],
                    env,
                    terminates: false,
                };
            }
        }

        const expr = this.lowerExpr(exprNode, env);
        return { stmts: [{ ...base, kind: 'exprStmt', expr }], env, terminates: false };
    }

    private lowerAssignTarget(leftNode: any, value: IRExpr, env: FlowEnv): IRExpr {
        if (leftNode.kind === SyntaxKind.ElementAccessExpression) {
            const target = this.lowerExpr(leftNode.expression, env);
            const key = this.lowerExpr(leftNode.argumentExpression, env);
            this.stats.resolvedIndexOps++;
            const span = this.spanOf(leftNode);
            if (isArrayLikeIRType(target.type)) {
                return { kind: 'arrSet', target, index: key, value, type: value.type, span };
            }
            if (isDictIRType(target.type)) {
                return { kind: 'dictSet', target, key, value, type: value.type, span };
            }
            if (isNumericType(key.type)) {
                return { kind: 'arrSet', target, index: key, value, type: value.type, span };
            }
            return { kind: 'dictSet', target, key, value, type: value.type, span };
        }
        if (leftNode.kind === SyntaxKind.PropertyAccessExpression) {
            const target = this.lowerExpr(leftNode.expression, env);
            const prop: string = leftNode.name.text;
            return { kind: 'propSet', target, prop, value, type: value.type, span: this.spanOf(leftNode) };
        }
        return this.lowerExpr(leftNode, env);
    }

    private mapCompoundAssignOp(
        opKind: ts.SyntaxKind,
        binNode: any,
        env: FlowEnv,
    ): 'numAdd' | 'strConcat' | 'sub' | 'mul' | 'div' | 'mod' | undefined {
        switch (opKind) {
        case SyntaxKind.PlusEqualsToken: {
            const lt = this.lowerExpr(binNode.left, env).type;
            const rt = this.lowerExpr(binNode.right, env).type;
            this.stats.resolvedPlusOps++;
            return this.disambiguatePlus(binNode, lt, rt);
        }
        case SyntaxKind.MinusEqualsToken:
            return 'sub';
        case SyntaxKind.AsteriskEqualsToken:
            return 'mul';
        case SyntaxKind.SlashEqualsToken:
            return 'div';
        case SyntaxKind.PercentEqualsToken:
            return 'mod';
        default:
            return undefined;
        }
    }

    private lowerIfStatement(
        node: any,
        env: FlowEnv,
        base: { comments?: IRComments; span: IRSourceSpan },
    ): BlockLowerResult {
        const cond = this.lowerExpr(node.expression, env);
        const { thenEnv, elseEnv } = this.computeBranchEnvs(node.expression, env);
        const thenRes = this.lowerStmtList(node.thenStatement, thenEnv);
        const elseRes = node.elseStatement ? this.lowerStmtList(node.elseStatement, elseEnv) : undefined;

        const thenTerminates = thenRes.terminates;
        const elseTerminates = elseRes ? elseRes.terminates : false;

        let postEnv: FlowEnv;
        if (thenTerminates && !elseTerminates) {
            // Early return/throw in then-branch: post-if inherits elseEnv (or after-else env)
            postEnv = elseRes ? elseRes.env : elseEnv;
        } else if (!thenTerminates && elseTerminates) {
            postEnv = thenRes.env;
        } else if (thenTerminates && elseTerminates) {
            postEnv = env;
        } else {
            postEnv = this.joinEnvs(thenRes.env, elseRes ? elseRes.env : elseEnv);
        }

        return {
            stmts: [{
                ...base,
                kind: 'ifStmt',
                cond,
                thenBody: thenRes.stmts,
                ...(elseRes ? { elseBody: elseRes.stmts } : {}),
            }],
            env: postEnv,
            terminates: thenTerminates && elseTerminates,
        };
    }

    private lowerForStatement(
        node: any,
        env: FlowEnv,
        base: { comments?: IRComments; span: IRSourceSpan },
    ): BlockLowerResult {
        const loopEnv = this.widenMutatedVars(node.statement, env);

        // Detect canonical counting loop: for (let i = start; i < end; i++) or <= / -- / +=
        const init = node.initializer;
        const cond = node.condition;
        const incr = node.incrementor;
        if (
            init && init.kind === SyntaxKind.VariableDeclarationList
            && init.declarations.length === 1
            && init.declarations[0].name.kind === SyntaxKind.Identifier
            && init.declarations[0].initializer
            && cond && cond.kind === SyntaxKind.BinaryExpression
            && cond.left.kind === SyntaxKind.Identifier
            && cond.left.text === init.declarations[0].name.text
            && incr
        ) {
            const varName: string = init.declarations[0].name.text;
            const op = cond.operatorToken.kind;
            const isUp = op === SyntaxKind.LessThanToken || op === SyntaxKind.LessThanEqualsToken;
            const isDown = op === SyntaxKind.GreaterThanToken || op === SyntaxKind.GreaterThanEqualsToken;
            const stepInfo = this.extractRangeStep(incr, varName, loopEnv);
            if ((isUp && stepInfo?.direction === 'up') || (isDown && stepInfo?.direction === 'down')) {
                const startExpr = this.lowerExpr(init.declarations[0].initializer, loopEnv);
                const endExpr = this.lowerExpr(cond.right, loopEnv);
                const bodyEnv = new Map(loopEnv);
                bodyEnv.set(varName, IR_INT);
                this.declaredTypes.set(varName, IR_INT);
                const bodyRes = this.lowerStmtList(node.statement, bodyEnv);
                return {
                    stmts: [{
                        ...base,
                        kind: 'forRange',
                        varName,
                        start: startExpr,
                        end: endExpr,
                        inclusive: op === SyntaxKind.LessThanEqualsToken || op === SyntaxKind.GreaterThanEqualsToken,
                        step: stepInfo.step,
                        direction: stepInfo.direction,
                        body: bodyRes.stmts,
                    }],
                    env: loopEnv,
                    terminates: false,
                };
            }
        }

        // General C-style for loop fallback
        let initStmt: IRStmt | undefined;
        let bodyEnv = new Map(loopEnv);
        if (init) {
            if (init.kind === SyntaxKind.VariableDeclarationList) {
                const res = this.lowerVariableStatement({ declarationList: init }, bodyEnv, { span: this.spanOf(init) });
                initStmt = res.stmts[0];
                bodyEnv = res.env;
            } else {
                initStmt = { kind: 'exprStmt', expr: this.lowerExpr(init, bodyEnv), span: this.spanOf(init) };
            }
        }
        const condExpr = cond ? this.lowerExpr(cond, bodyEnv) : undefined;
        const updateExpr = incr ? this.lowerExpr(incr, bodyEnv) : undefined;
        const bodyRes = this.lowerStmtList(node.statement, bodyEnv);
        return {
            stmts: [{
                ...base,
                kind: 'forLoop',
                ...(initStmt ? { init: initStmt } : {}),
                ...(condExpr ? { cond: condExpr } : {}),
                ...(updateExpr ? { update: updateExpr } : {}),
                body: bodyRes.stmts,
            }],
            env: loopEnv,
            terminates: false,
        };
    }

    private extractRangeStep(incr: any, varName: string, env: FlowEnv): { direction: 'up' | 'down'; step: IRExpr } | undefined {
        if (incr.kind === SyntaxKind.PostfixUnaryExpression || incr.kind === SyntaxKind.PrefixUnaryExpression) {
            if (incr.operand.kind === SyntaxKind.Identifier && incr.operand.text === varName) {
                if (incr.operator === SyntaxKind.PlusPlusToken) {
                    return { direction: 'up', step: { kind: 'intLit', value: 1, type: IR_INT } };
                }
                if (incr.operator === SyntaxKind.MinusMinusToken) {
                    return { direction: 'down', step: { kind: 'intLit', value: 1, type: IR_INT } };
                }
            }
        }
        if (incr.kind === SyntaxKind.BinaryExpression && incr.left.kind === SyntaxKind.Identifier && incr.left.text === varName) {
            if (incr.operatorToken.kind === SyntaxKind.PlusEqualsToken) {
                return { direction: 'up', step: this.lowerExpr(incr.right, env) };
            }
            if (incr.operatorToken.kind === SyntaxKind.MinusEqualsToken) {
                return { direction: 'down', step: this.lowerExpr(incr.right, env) };
            }
        }
        return undefined;
    }

    private extractLoopVarName(init: any): string {
        if (init.kind === SyntaxKind.VariableDeclarationList && init.declarations.length > 0) {
            return init.declarations[0].name.text;
        }
        if (init.kind === SyntaxKind.Identifier) {
            return init.text;
        }
        return 'item';
    }

    // -----------------------------------------------------------------------
    // Flow-Sensitive Narrowing Helpers
    // -----------------------------------------------------------------------

    private withEnvSet(env: FlowEnv, key: string, val: IRType): FlowEnv {
        const next = new Map(env);
        next.set(key, val);
        return next;
    }

    private computeBranchEnvs(condNode: any, env: FlowEnv): BranchEnvs {
        let node = condNode;
        while (node.kind === SyntaxKind.ParenthesizedExpression) {
            node = node.expression;
        }

        if (node.kind === SyntaxKind.PrefixUnaryExpression && node.operator === SyntaxKind.ExclamationToken) {
            const inner = this.computeBranchEnvs(node.operand, env);
            return { thenEnv: inner.elseEnv, elseEnv: inner.thenEnv };
        }

        if (node.kind === SyntaxKind.BinaryExpression) {
            const op = node.operatorToken.kind;
            if (op === SyntaxKind.AmpersandAmpersandToken) {
                const left = this.computeBranchEnvs(node.left, env);
                const right = this.computeBranchEnvs(node.right, left.thenEnv);
                return { thenEnv: right.thenEnv, elseEnv: env };
            }
            if (op === SyntaxKind.BarBarToken) {
                const left = this.computeBranchEnvs(node.left, env);
                const right = this.computeBranchEnvs(node.right, left.elseEnv);
                return { thenEnv: env, elseEnv: right.elseEnv };
            }

            const isEq = op === SyntaxKind.EqualsEqualsEqualsToken || op === SyntaxKind.EqualsEqualsToken;
            const isNeq = op === SyntaxKind.ExclamationEqualsEqualsToken || op === SyntaxKind.ExclamationEqualsToken;
            if (isEq || isNeq) {
                // x === undefined / x !== undefined / x === null / x !== null
                const ident = this.extractNullCheckVar(node.left, node.right);
                if (ident !== undefined) {
                    const cur = env.get(ident) ?? this.declaredTypes.get(ident) ?? irAny();
                    const narrowed = unwrapNullable(cur);
                    if (isNeq) {
                        return { thenEnv: this.withEnvSet(env, ident, narrowed), elseEnv: this.withEnvSet(env, ident, IR_NULL) };
                    }
                    return { thenEnv: this.withEnvSet(env, ident, IR_NULL), elseEnv: this.withEnvSet(env, ident, narrowed) };
                }
                // typeof x === 'string' | 'number' | 'boolean' | 'object' | 'undefined'
                if (node.left.kind === SyntaxKind.TypeOfExpression && node.right.kind === SyntaxKind.StringLiteral) {
                    const target = node.left.expression;
                    if (target.kind === SyntaxKind.Identifier) {
                        const vName: string = target.text;
                        const tag: string = node.right.text;
                        const narrowed = this.typeFromTypeofTag(tag, env.get(vName));
                        if (narrowed !== undefined) {
                            if (tag === 'undefined') {
                                const unwrapped = unwrapNullable(env.get(vName) ?? irAny());
                                return isNeq
                                    ? { thenEnv: this.withEnvSet(env, vName, unwrapped), elseEnv: env }
                                    : { thenEnv: env, elseEnv: this.withEnvSet(env, vName, unwrapped) };
                            }
                            if (isEq) {
                                return { thenEnv: this.withEnvSet(env, vName, narrowed), elseEnv: env };
                            }
                        }
                        return { thenEnv: env, elseEnv: env };
                    }
                }
            }

            if (op === SyntaxKind.InstanceOfKeyword && node.left.kind === SyntaxKind.Identifier && node.right.kind === SyntaxKind.Identifier) {
                return { thenEnv: this.withEnvSet(env, node.left.text, irClass(node.right.text)), elseEnv: env };
            }
        }

        // Aliased boolean type guard (e.g. `const tradeIsList = Array.isArray(trade); if (tradeIsList) ...`)
        if (node.kind === SyntaxKind.Identifier) {
            const guard = this.booleanGuards.get(node.text);
            if (guard !== undefined) {
                return { thenEnv: this.withEnvSet(env, guard.varName, guard.thenType), elseEnv: env };
            }
        }

        // Array.isArray(x)
        if (node.kind === SyntaxKind.CallExpression && node.expression.kind === SyntaxKind.PropertyAccessExpression) {
            const pa = node.expression;
            if (pa.expression.kind === SyntaxKind.Identifier && pa.expression.text === 'Array' && pa.name.text === 'isArray') {
                const arg = node.arguments[0];
                if (arg && arg.kind === SyntaxKind.Identifier) {
                    const cur = env.get(arg.text);
                    if (!cur || !isArrayLikeIRType(cur)) {
                        return { thenEnv: this.withEnvSet(env, arg.text, irArray(irAny())), elseEnv: env };
                    }
                }
            }
        }

        return { thenEnv: env, elseEnv: env };
    }

    private extractNullCheckVar(left: any, right: any): string | undefined {
        if (left.kind === SyntaxKind.Identifier && this.isUndefinedOrNullNode(right)) {
            return left.text;
        }
        if (right.kind === SyntaxKind.Identifier && this.isUndefinedOrNullNode(left)) {
            return right.text;
        }
        return undefined;
    }

    private isUndefinedOrNullNode(node: any): boolean {
        return node.kind === SyntaxKind.NullKeyword
            || node.kind === SyntaxKind.UndefinedKeyword
            || (node.kind === SyntaxKind.Identifier && node.text === 'undefined');
    }

    private typeFromTypeofTag(tag: string, cur?: IRType): IRType | undefined {
        switch (tag) {
        case 'string': return IR_STRING;
        case 'number': return IR_FLOAT;
        case 'boolean': return IR_BOOL;
        case 'object': return irDict(irAny());
        case 'undefined': return cur ?? IR_NULL;
        default: return undefined;
        }
    }

    private joinEnvs(a: FlowEnv, b: FlowEnv): FlowEnv {
        if (a === b) {
            return a;
        }
        const out: FlowEnv = new Map();
        for (const [k, ta] of a) {
            const tb = b.get(k);
            if (tb !== undefined && irTypeEquals(ta, tb)) {
                out.set(k, ta);
            } else {
                const decl = this.declaredTypes.get(k);
                if (decl) {
                    out.set(k, decl);
                } else if (tb !== undefined) {
                    out.set(k, ta.kind === 'null' ? irNullable(tb) : (tb.kind === 'null' ? irNullable(ta) : irUnion([ta, tb])));
                } else {
                    out.set(k, ta);
                }
            }
        }
        for (const [k, tb] of b) {
            if (a.has(k)) continue;
            const decl = this.declaredTypes.get(k);
            out.set(k, decl ?? tb);
        }
        return out;
    }

    private widenMutatedVars(subtree: Node, env: FlowEnv): FlowEnv {
        const mutated = new Set<string>();
        const walk = (n: Node) => {
            if (n.kind === SyntaxKind.BinaryExpression) {
                const b = n as any;
                if (b.operatorToken.kind === SyntaxKind.EqualsToken && b.left.kind === SyntaxKind.Identifier) {
                    mutated.add(b.left.text);
                }
            }
            n.forEachChild(walk);
        };
        walk(subtree);
        if (mutated.size === 0) {
            return env;
        }
        const out = new Map(env);
        for (const v of mutated) {
            const decl = this.declaredTypes.get(v);
            if (decl) {
                out.set(v, decl);
            }
        }
        return out;
    }

    // -----------------------------------------------------------------------
    // Expressions (All Semantic Ambiguities Resolved Here)
    // -----------------------------------------------------------------------

    private lowerExpr(node: any, env: FlowEnv): IRExpr {
        this.stats.exprCount++;
        const span = this.spanOf(node);
        const expr = this.lowerExprInner(node, env, span);
        if (expr.type.kind === 'any') {
            this.stats.anyTypedExprs++;
        }
        return expr;
    }

    private lowerExprInner(node: any, env: FlowEnv, span: IRSourceSpan): IRExpr {
        switch (node.kind) {
        case SyntaxKind.StringLiteral:
        case SyntaxKind.NoSubstitutionTemplateLiteral:
            return { kind: 'strLit', value: node.text, type: IR_STRING, span };

        case SyntaxKind.TemplateExpression: {
            let acc: IRExpr = { kind: 'strLit', value: node.head.text, type: IR_STRING, span };
            for (const sp of node.templateSpans) {
                const inner = this.lowerExpr(sp.expression, env);
                const innerStr: IRExpr = isStringIRType(inner.type)
                    ? inner
                    : { kind: 'toString', target: inner, type: IR_STRING, span };
                acc = { kind: 'strConcat', left: acc, right: innerStr, type: IR_STRING, span };
                if (sp.literal.text.length > 0) {
                    acc = {
                        kind: 'strConcat',
                        left: acc,
                        right: { kind: 'strLit', value: sp.literal.text, type: IR_STRING, span },
                        type: IR_STRING,
                        span,
                    };
                }
            }
            return acc;
        }

        case SyntaxKind.NumericLiteral: {
            const raw: string = node.text;
            const val = Number(raw);
            const isFloat = raw.includes('.') || raw.includes('e') || raw.includes('E') || !Number.isInteger(val);
            return isFloat
                ? { kind: 'floatLit', value: val, raw, type: IR_FLOAT, span }
                : { kind: 'intLit', value: val, raw, type: IR_INT, span };
        }

        case SyntaxKind.TrueKeyword:
            return { kind: 'boolLit', value: true, type: IR_BOOL, span };

        case SyntaxKind.FalseKeyword:
            return { kind: 'boolLit', value: false, type: IR_BOOL, span };

        case SyntaxKind.NullKeyword:
        case SyntaxKind.UndefinedKeyword:
            return { kind: 'nullLit', type: IR_NULL, span };

        case SyntaxKind.ThisKeyword:
            return { kind: 'thisRef', type: irClass('Exchange'), span };

        case SyntaxKind.Identifier:
            return this.lowerIdentifier(node, env, span);

        case SyntaxKind.ArrayLiteralExpression: {
            const elements: IRArrayElem[] = [];
            for (const elem of node.elements) {
                const comments = this.collectComments(elem);
                if (elem.kind === SyntaxKind.SpreadElement) {
                    elements.push({ expr: this.lowerExpr(elem.expression, env), spread: true, ...(comments ? { comments } : {}) });
                } else {
                    elements.push({ expr: this.lowerExpr(elem, env), ...(comments ? { comments } : {}) });
                }
            }
            const elemType = elements.length > 0 ? elements[0].expr.type : irAny();
            return { kind: 'arrayLit', elements, type: irArray(elemType), span };
        }

        case SyntaxKind.ObjectLiteralExpression: {
            const entries: IRDictEntry[] = [];
            for (const prop of node.properties) {
                const comments = this.collectComments(prop);
                if (prop.kind === SyntaxKind.PropertyAssignment) {
                    const isComputed = prop.name.kind === SyntaxKind.ComputedPropertyName;
                    const key: IRExpr = isComputed
                        ? this.lowerExpr(prop.name.expression, env)
                        : { kind: 'strLit', value: this.propertyNameText(prop.name), type: IR_STRING, span: this.spanOf(prop.name) };
                    const value = this.lowerExpr(prop.initializer, env);
                    entries.push({ key, value, ...(isComputed ? { computed: true } : {}), ...(comments ? { comments } : {}) });
                } else if (prop.kind === SyntaxKind.ShorthandPropertyAssignment) {
                    const pName: string = prop.name.text;
                    const key: IRExpr = { kind: 'strLit', value: pName, type: IR_STRING, span: this.spanOf(prop.name) };
                    const value = this.lowerIdentifier(prop.name, env, this.spanOf(prop.name));
                    entries.push({ key, value, ...(comments ? { comments } : {}) });
                } else if (prop.kind === SyntaxKind.SpreadAssignment) {
                    const value = this.lowerExpr(prop.expression, env);
                    entries.push({ key: { kind: 'strLit', value: '...', type: IR_STRING }, value, spread: true, ...(comments ? { comments } : {}) });
                } else {
                    this.fail(prop, `Unsupported object literal property kind: ${SyntaxKind[prop.kind]}`);
                }
            }
            return { kind: 'dictLit', entries, type: irDict(irAny()), span };
        }

        case SyntaxKind.ParenthesizedExpression: {
            const inner = this.lowerExpr(node.expression, env);
            return { kind: 'paren', expr: inner, type: inner.type, span };
        }

        case SyntaxKind.AsExpression:
        case SyntaxKind.TypeAssertionExpression: {
            const inner = this.lowerExpr(node.expression, env);
            const { type: targetType } = this.typeFromTypeAnnotation(node.type);
            // Record Precise / type references if any, unwrap phantom Endpoint<...> casts
            const raw = this.text.slice(this.tokenStart(node.type), node.type.end).trim();
            if (raw.startsWith('Endpoint<')) {
                return inner;
            }
            return { kind: 'cast', expr: inner, targetType, type: targetType, span };
        }

        case SyntaxKind.NonNullExpression: {
            const inner = this.lowerExpr(node.expression, env);
            return { ...inner, type: unwrapNullable(inner.type) };
        }

        case SyntaxKind.PropertyAccessExpression:
            this.rejectOptionalChain(node);
            return this.lowerPropertyAccess(node, env, span);

        case SyntaxKind.ElementAccessExpression:
            this.rejectOptionalChain(node);
            return this.lowerElementAccess(node, env, span);

        case SyntaxKind.CallExpression:
            this.rejectOptionalChain(node);
            return this.lowerCallExpression(node, env, span);

        case SyntaxKind.NewExpression:
            return this.lowerNewExpression(node, env, span);

        case SyntaxKind.AwaitExpression: {
            this.currentMethodHasAwait = true;
            const inner = this.lowerExpr(node.expression, env);
            const rawInner = inner === this.lastRawExpr ? this.lastRawType : undefined;
            const awaitedType = inner.type.kind === 'promise' ? inner.type.inner : this.typeFromNode(node);
            const res: IRExpr = { kind: 'awaitExpr', expr: inner, type: awaitedType, span };
            if (rawInner !== undefined && rawInner.kind === 'promise') {
                this.lastRawExpr = res;
                this.lastRawType = rawInner.inner;
            }
            return res;
        }

        case SyntaxKind.DeleteExpression: {
            const target = node.expression;
            this.rejectOptionalChain(target);
            if (target.kind === SyntaxKind.ElementAccessExpression) {
                const obj = this.lowerExpr(target.expression, env);
                const key = this.lowerExpr(target.argumentExpression, env);
                return { kind: 'dictDelete', target: obj, key, type: IR_VOID, span };
            }
            if (target.kind === SyntaxKind.PropertyAccessExpression) {
                const obj = this.lowerExpr(target.expression, env);
                const key: IRExpr = { kind: 'strLit', value: target.name.text, type: IR_STRING, span: this.spanOf(target.name) };
                return { kind: 'dictDelete', target: obj, key, type: IR_VOID, span };
            }
            return this.fail(node, 'delete target must be an element or property access');
        }

        case SyntaxKind.PrefixUnaryExpression:
            return this.lowerPrefixUnary(node, env, span);

        case SyntaxKind.PostfixUnaryExpression: {
            const operand = this.lowerExpr(node.operand, env);
            const op = node.operator === SyntaxKind.PlusPlusToken ? 'inc' : 'dec';
            return { kind: 'update', op, prefix: false, operand, type: operand.type, span };
        }

        case SyntaxKind.BinaryExpression:
            return this.lowerBinaryExpression(node, env, span);

        case SyntaxKind.ConditionalExpression: {
            const list = this.lowerNativeList(node, env, span);
            if (list !== undefined) return list;
            const cond = this.lowerExpr(node.condition, env);
            const { thenEnv, elseEnv } = this.computeBranchEnvs(node.condition, env);
            const thenExpr = this.lowerExpr(node.whenTrue, thenEnv);
            const elseExpr = this.lowerExpr(node.whenFalse, elseEnv);
            const resType = this.mergeTernaryTypes(thenExpr.type, elseExpr.type);
            return { kind: 'ternary', cond, thenExpr, elseExpr, type: resType, span };
        }

        case SyntaxKind.TypeOfExpression: {
            const inner = this.lowerExpr(node.expression, env);
            return { kind: 'typeCheck', check: 'isString', target: inner, type: IR_STRING, span };
        }

        case SyntaxKind.ArrowFunction:
        case SyntaxKind.FunctionExpression: {
            const fnEnv = new Map(env);
            const params: IRParam[] = (node.parameters ?? []).map((p: any) => {
                const param = this.lowerParam(p, fnEnv);
                fnEnv.set(param.name, param.type);
                return param;
            });
            const isAsync = (getModifiers(node) ?? []).some((m) => m.kind === SyntaxKind.AsyncKeyword);
            const body = node.body.kind === SyntaxKind.Block
                ? this.lowerBlock(node.body, fnEnv).stmts
                : this.lowerExpr(node.body, fnEnv);
            return { kind: 'lambda', params, body, isAsync, type: irAny('lambda'), span };
        }

        default:
            return this.fail(node, `Unsupported expression kind: ${SyntaxKind[node.kind]}`);
        }
    }

    private lowerIdentifier(node: any, env: FlowEnv, span: IRSourceSpan): IRExpr {
        const name: string = node.text;
        if (name === 'undefined') {
            return { kind: 'nullLit', type: IR_NULL, span };
        }
        // Track referenced imports (errors, precision constants, ws infra, Precise, crypto algos)
        if (this.errorImports.has(name)) {
            this.referencedErrors.add(name);
            return { kind: 'varRef', name, isClassOrConst: true, isErrorClass: true, type: irClass(name), span };
        }
        if (this.precisionImports.has(name)) {
            this.referencedPrecisionConstants.add(name);
            return { kind: 'varRef', name, isClassOrConst: true, type: IR_INT, span };
        }
        if (this.wsInfraImports.has(name)) {
            this.referencedWsInfra.add(name);
            return { kind: 'varRef', name, isClassOrConst: true, type: irClass(name), span };
        }
        if (name === 'Precise') {
            this.usesPrecise = true;
            return { kind: 'varRef', name, isClassOrConst: true, type: irClass('Precise'), span };
        }
        const cryptoAlgo = this.cryptoAlgoImports.get(name);
        if (cryptoAlgo !== undefined) {
            if (HASHLIB_ALGOS.has(cryptoAlgo)) {
                this.usesHashlib = true;
            }
            return { kind: 'varRef', name, isClassOrConst: true, cryptoAlgo, type: IR_STRING, span };
        }

        const flowType = env.get(name);
        let resolvedType: IRType;
        if (flowType !== undefined && flowType.kind !== 'any') {
            if (flowType.kind !== 'nullable' && this.declaredTypes.get(name)?.kind === 'nullable') {
                this.stats.narrowedVarReads++;
            }
            resolvedType = flowType;
        } else {
            resolvedType = this.typeFromNode(node);
        }

        const isLocal = flowType !== undefined || this.declaredTypes.has(name) || this.isLocalSymbol(node);
        if (!isLocal && PRECISION_CONSTANTS.has(name)) {
            this.referencedPrecisionConstants.add(name);
            return { kind: 'varRef', name, isClassOrConst: true, type: IR_INT, span };
        }
        const isUpperConst = !isLocal && /^[A-Z][A-Z0-9_]+$/.test(name);
        return {
            kind: 'varRef',
            name,
            ...(isUpperConst ? { isClassOrConst: true } : {}),
            type: resolvedType,
            span,
        };
    }

    private isLocalSymbol(node: any): boolean {
        try {
            const sym = this.checker.getSymbolAtLocation(node);
            if (!sym) return false;
            const cached = this.caches.localSymCache.get(sym);
            if (cached !== undefined) return cached;
            const decls = sym.getDeclarations?.() ?? sym.declarations;
            let result = false;
            if (decls && decls.length > 0) {
                outer: for (const d of decls) {
                    if (d.kind === SyntaxKind.Parameter) {
                        result = true;
                        break;
                    }
                    if (d.kind === SyntaxKind.VariableDeclaration || d.kind === SyntaxKind.BindingElement) {
                        let p = d.parent;
                        while (p) {
                            if (
                                p.kind === SyntaxKind.MethodDeclaration
                                || p.kind === SyntaxKind.FunctionDeclaration
                                || p.kind === SyntaxKind.Constructor
                                || p.kind === SyntaxKind.ArrowFunction
                                || p.kind === SyntaxKind.FunctionExpression
                            ) {
                                result = true;
                                break outer;
                            }
                            p = p.parent;
                        }
                    }
                }
            }
            this.caches.localSymCache.set(sym, result);
            return result;
        } catch {
            // ignore
        }
        return false;
    }

    private lowerPropertyAccess(node: any, env: FlowEnv, span: IRSourceSpan): IRExpr {
        const prop: string = node.name.text;

        // Number.MAX_SAFE_INTEGER
        if (node.expression.kind === SyntaxKind.Identifier && node.expression.text === 'Number' && prop === 'MAX_SAFE_INTEGER') {
            return { kind: 'varRef', name: 'MAX_SAFE_INTEGER', isClassOrConst: true, type: IR_INT, span };
        }

        const target = this.lowerExpr(node.expression, env);

        // Resolved .length -> strLen | arrLen | dictLen | bytesLen
        if (prop === 'length') {
            this.stats.resolvedLenOps++;
            const t = unwrapNullable(target.type);
            if (t.kind === 'string') {
                return { kind: 'strLen', target, type: IR_INT, span };
            }
            if (isArrayLikeIRType(t)) {
                return { kind: 'arrLen', target, type: IR_INT, span };
            }
            if (t.kind === 'bytes') {
                return { kind: 'bytesLen', target, type: IR_INT, span };
            }
            if (t.kind === 'dict' || t.kind === 'struct') {
                return { kind: 'dictLen', target, type: IR_INT, span };
            }
            if (t.kind === 'any' && this.isProvablyArrayLengthTarget(node, target)) {
                return { kind: 'arrLen', target, type: IR_INT, span };
            }
            if (this.strict) {
                this.fail(node, `Cannot resolve .length on untyped/ambiguous expression`, formatIRType(target.type));
            }
            this.stats.fallbackResolutions++;
            return { kind: 'arrLen', target, type: IR_INT, span };
        }

        // Check if accessing a method reference on `this` (e.g. 'v4_trades': this.handleTrades)
        let isMethodRef = false;
        let type: IRType | undefined;
        if (target.kind === 'thisRef') {
            if (this.ownMethods.has(prop)) {
                isMethodRef = true;
            } else if (this.currentClassType && this.currentClassNode) {
                let cached = this.thisPropCache.get(prop);
                if (cached === undefined) {
                    cached = null;
                    try {
                        const propSym = this.currentClassType.getProperty(prop);
                        if (propSym) {
                            let symCached = this.caches.symPropCache.get(propSym);
                            if (symCached === undefined) {
                                const decls = symbolDeclarations(propSym);
                                const mref = decls.some((d) => d.kind === SyntaxKind.MethodDeclaration || d.kind === SyntaxKind.MethodSignature);
                                const pType = this.convertTsTypeRoot(this.checker.getTypeOfSymbolAtLocation(propSym, this.currentClassNode));
                                symCached = { type: pType, isMethodRef: mref };
                                this.caches.symPropCache.set(propSym, symCached);
                            }
                            cached = symCached;
                        }
                    } catch {
                        cached = null;
                    }
                    this.thisPropCache.set(prop, cached);
                }
                if (cached !== null) {
                    isMethodRef = cached.isMethodRef;
                    const k = cached.type.kind;
                    if (k !== 'nullable' && k !== 'union' && k !== 'any') {
                        type = cached.type;
                    }
                }
            } else {
                try {
                    const sym = this.checker.getSymbolAtLocation(node.name);
                    if (sym) {
                        let cached = this.caches.methodDeclSymCache.get(sym);
                        if (cached === undefined) {
                            const decls = symbolDeclarations(sym);
                            cached = decls.some((d) => d.kind === SyntaxKind.MethodDeclaration || d.kind === SyntaxKind.MethodSignature);
                            this.caches.methodDeclSymCache.set(sym, cached);
                        }
                        isMethodRef = cached;
                    }
                } catch {
                    // ignore
                }
            }
        }

        if (type === undefined) {
            type = this.typeFromNode(node);
        }
        if (prop === 'cache' && type.kind === 'any') {
            type = irArray(irAny());
        }
        return {
            kind: 'propGet',
            target,
            prop,
            ...(isMethodRef ? { isMethodRef: true, snakeProp: irUnCamelCase(prop) } : {}),
            type,
            span,
        };
    }

    private isProvablyArrayLengthTarget(lengthAccessNode: any, target: IRExpr): boolean {
        // OrderBook.cache is always an array of buffered WS messages
        if (target.kind === 'propGet' && target.prop === 'cache') {
            return true;
        }
        // `for (let i = 0; i < X.length; i++)` where the body indexes X by the loop variable `i`
        if (target.kind === 'varRef') {
            const targetName = target.name;
            let cur: any = lengthAccessNode.parent;
            while (cur) {
                if (cur.kind === SyntaxKind.ForStatement && cur.statement) {
                    const initDecl = cur.initializer?.kind === SyntaxKind.VariableDeclarationList ? cur.initializer.declarations?.[0] : undefined;
                    const loopVar = initDecl?.name?.kind === SyntaxKind.Identifier ? initDecl.name.text : undefined;
                    if (loopVar && this.subtreeIndexesTargetByLoopVar(cur.statement, targetName, loopVar)) {
                        return true;
                    }
                    break;
                }
                if (cur.kind === SyntaxKind.MethodDeclaration || cur.kind === SyntaxKind.FunctionDeclaration) {
                    break;
                }
                cur = cur.parent;
            }
            // Local assigned an ArrayCache / orderbook.cache in enclosing method (e.g. lazy WS cache init)
            const fnBody = this.enclosingBodyOf(lengthAccessNode);
            if (fnBody && this.localAssignedArrayProducer(fnBody, targetName)) {
                return true;
            }
        }
        return false;
    }

    private enclosingBodyOf(node: any): Node | undefined {
        let cur: any = node?.parent;
        while (cur) {
            if (cur.kind === SyntaxKind.MethodDeclaration || cur.kind === SyntaxKind.FunctionDeclaration || cur.kind === SyntaxKind.ArrowFunction) {
                return cur.body;
            }
            cur = cur.parent;
        }
        return undefined;
    }

    private subtreeIndexesTargetByLoopVar(root: Node, targetName: string, loopVar: string): boolean {
        let found = false;
        const walk = (n: any) => {
            if (found) return;
            if (n.kind === SyntaxKind.ElementAccessExpression && n.expression?.kind === SyntaxKind.Identifier && n.expression.text === targetName && n.argumentExpression?.kind === SyntaxKind.Identifier && n.argumentExpression.text === loopVar) {
                found = true;
                return;
            }
            if (n.kind === SyntaxKind.CallExpression && n.arguments?.length >= 2) {
                const a0 = n.arguments[0];
                const a1 = n.arguments[1];
                if (a0?.kind === SyntaxKind.Identifier && a0.text === targetName && a1?.kind === SyntaxKind.Identifier && a1.text === loopVar) {
                    found = true;
                    return;
                }
            }
            n.forEachChild(walk);
        };
        walk(root);
        return found;
    }

    private localAssignedArrayProducer(body: Node, varName: string): boolean {
        let found = false;
        const isArrayExpr = (e: any): boolean => {
            if (!e) return false;
            if (e.kind === SyntaxKind.ArrayLiteralExpression) return true;
            if (e.kind === SyntaxKind.NewExpression && e.expression?.kind === SyntaxKind.Identifier && ARRAY_LIKE_WS_CLASSES.has(e.expression.text)) return true;
            if (e.kind === SyntaxKind.PropertyAccessExpression && e.name?.text === 'cache') return true;
            if (e.kind === SyntaxKind.CallExpression && e.expression?.kind === SyntaxKind.PropertyAccessExpression && ARRAY_PRODUCING_BASE_METHODS.has(e.expression.name?.text)) return true;
            return false;
        };
        const walk = (n: any) => {
            if (found) return;
            if (n.kind === SyntaxKind.VariableDeclaration && n.name?.kind === SyntaxKind.Identifier && n.name.text === varName && isArrayExpr(n.initializer)) {
                found = true;
                return;
            }
            if (n.kind === SyntaxKind.BinaryExpression && n.operatorToken?.kind === SyntaxKind.EqualsToken && n.left?.kind === SyntaxKind.Identifier && n.left.text === varName && isArrayExpr(n.right)) {
                found = true;
                return;
            }
            n.forEachChild(walk);
        };
        walk(body);
        return found;
    }

    private lowerElementAccess(node: any, env: FlowEnv, span: IRSourceSpan): IRExpr {
        const target = this.lowerExpr(node.expression, env);
        const indexExpr = this.lowerExpr(node.argumentExpression, env);
        this.stats.resolvedIndexOps++;
        const t = unwrapNullable(target.type);

        if (t.kind === 'string') {
            return { kind: 'strGet', target, index: indexExpr, type: IR_STRING, span };
        }
        if (t.kind === 'array' && t.elem.kind !== 'any') {
            return { kind: 'arrGet', target, index: indexExpr, type: t.elem, span };
        }
        if (t.kind === 'dict' && (t.value.kind !== 'any' || indexExpr.kind !== 'strLit')) {
            return { kind: 'dictGet', target, key: indexExpr, type: t.value, span };
        }
        const elemType = this.typeFromNode(node);
        if (isArrayLikeIRType(t)) {
            return { kind: 'arrGet', target, index: indexExpr, type: elemType.kind !== 'any' ? elemType : (t.kind === 'array' ? t.elem : irAny()), span };
        }
        if (t.kind === 'dict' || t.kind === 'struct' || t.kind === 'class') {
            return { kind: 'dictGet', target, key: indexExpr, type: elemType, span };
        }
        if (isNumericType(indexExpr.type)) {
            return { kind: 'arrGet', target, index: indexExpr, type: elemType, span };
        }
        if (isStringIRType(indexExpr.type)) {
            return { kind: 'dictGet', target, key: indexExpr, type: elemType, span };
        }
        if (this.strict) {
            this.fail(node, 'Cannot disambiguate element indexing on untyped receiver and key', `${formatIRType(target.type)}[${formatIRType(indexExpr.type)}]`);
        }
        this.stats.fallbackResolutions++;
        return { kind: 'dictGet', target, key: indexExpr, type: elemType, span };
    }

    private lowerCallExpression(node: any, env: FlowEnv, span: IRSourceSpan): IRExpr {
        const callee = node.expression;
        const rawArgs = node.arguments;
        const args: IRExpr[] = rawArgs && rawArgs.length > 0 ? rawArgs.map((a: any) => this.lowerExpr(a, env)) : [];

        // Global function calls: parseInt, parseFloat, ecdsa/eddsa/rsa/jwt/totp/inflate, free function call, dynamic call
        if (callee.kind === SyntaxKind.Identifier) {
            const fnName: string = callee.text;
            if (fnName === 'parseInt') {
                return { kind: 'parseInt', arg: args[0], ...(args[1] ? { radix: args[1] } : {}), type: IR_INT, span };
            }
            if (fnName === 'parseFloat') {
                return { kind: 'parseFloat', arg: args[0], type: IR_FLOAT, span };
            }
            const entry = this.resolveCalleeEntry(node);
            const calleeSig = entry?.resolved;
            const retType = this.callReturnTypeFromEntry(node, entry);
            if (this.classDepth > 0 && (this.cryptoFnImports.has(fnName) || CRYPTO_HELPER_FUNCTIONS.has(fnName))) {
                return {
                    kind: 'methodCall',
                    receiver: { kind: 'thisRef', type: irClass('Exchange'), span },
                    method: fnName,
                    snakeMethod: irUnCamelCase(fnName),
                    isImplicitApi: false,
                    args,
                    ...(calleeSig ? { calleeSig } : {}),
                    type: retType,
                    span,
                };
            }
            const isLocalFn = env.has(fnName) || this.declaredTypes.has(fnName) || this.isLocalSymbol(callee);
            if (!isLocalFn) {
                return {
                    kind: 'funcCall',
                    name: fnName,
                    snakeName: irUnCamelCase(fnName),
                    args,
                    ...(calleeSig ? { calleeSig } : {}),
                    type: retType,
                    span,
                };
            }
            const loweredCallee = this.lowerIdentifier(callee, env, this.spanOf(callee));
            return { kind: 'dynamicCall', callee: loweredCallee, args, type: retType, span };
        }

        // super.method(...)
        if (callee.kind === SyntaxKind.PropertyAccessExpression && callee.expression.kind === SyntaxKind.SuperKeyword) {
            const method: string = callee.name.text;
            const entry = this.resolveCalleeEntry(node);
            const calleeSig = entry?.resolved;
            const retType = this.callReturnTypeFromEntry(node, entry);
            return {
                kind: 'superCall',
                method,
                snakeMethod: irUnCamelCase(method),
                args,
                ...(calleeSig ? { calleeSig } : {}),
                type: retType,
                span,
            };
        }

        // super(...)
        if (callee.kind === SyntaxKind.SuperKeyword) {
            return {
                kind: 'superCall',
                method: 'constructor',
                snakeMethod: 'constructor',
                args,
                type: IR_VOID,
                span,
            };
        }

        // Member call: receiver.method(...)
        if (callee.kind === SyntaxKind.PropertyAccessExpression) {
            const method: string = callee.name.text;
            const objNode = callee.expression;

            // Static builtins: Object.*, Array.*, JSON.*, Promise.*, Math.*, Date.*, Number.*, Precise.*
            if (objNode.kind === SyntaxKind.Identifier) {
                const objName: string = objNode.text;
                const builtin = this.lowerStaticBuiltinCall(node, objName, method, args, span);
                if (builtin !== undefined) {
                    return builtin;
                }
                if (objName === 'Precise') {
                    this.usesPrecise = true;
                    const entry = this.resolveCalleeEntry(node);
                    const calleeSig = entry?.resolved;
                    const retType = this.callReturnTypeFromEntry(node, entry);
                    return {
                        kind: 'staticCall',
                        className: 'Precise',
                        method,
                        snakeMethod: irUnCamelCase(method),
                        args,
                        ...(calleeSig ? { calleeSig } : {}),
                        type: retType,
                        span,
                    };
                }
                if (/^[A-Z]/.test(objName) && !env.has(objName)) {
                    const entry = this.resolveCalleeEntry(node);
                    const calleeSig = entry?.resolved;
                    const retType = this.callReturnTypeFromEntry(node, entry);
                    return {
                        kind: 'staticCall',
                        className: objName,
                        method,
                        snakeMethod: irUnCamelCase(method),
                        args,
                        ...(calleeSig ? { calleeSig } : {}),
                        type: retType,
                        span,
                    };
                }
            }

            // method.call(this, ...args) -> dynamicCall(method, args)
            if (method === 'call' && args.length >= 1 && args[0].kind === 'thisRef') {
                const fnTarget = this.lowerExpr(objNode, env);
                const retType = this.callReturnTypeFromEntry(node, this.resolveCalleeEntry(node));
                return { kind: 'dynamicCall', callee: fnTarget, args: args.slice(1), type: retType, span };
            }

            const receiver = this.lowerExpr(objNode, env);

            // Builtin prototype methods (disambiguated by receiver IRType)
            if (receiver.kind !== 'thisRef') {
                const proto = this.lowerPrototypeBuiltinCall(node, receiver, method, args, span);
                if (proto !== undefined) {
                    return proto;
                }
            }

            // Regular method call (on `this` or an object instance like `client`, `stored`, `precise`)
            let isImplicitApi = false;
            let entry: CachedSigEntry | undefined;
            if (receiver.kind === 'thisRef') {
                const fast = this.resolveThisMethod(method, args);
                if (fast !== undefined) {
                    isImplicitApi = fast.isImplicitApi;
                    entry = fast.entry;
                } else {
                    isImplicitApi = this.isImplicitApiMethod(callee.name, method);
                    entry = this.resolveCalleeEntry(node);
                }
            } else {
                entry = this.resolveCalleeEntry(node);
            }
            if (isImplicitApi) {
                this.implicitApiMethods.add(method);
            }
            return this.finishMethodCall(node, receiver, method, args, entry, isImplicitApi, span);
        }

        // Arbitrary dynamic callee expression
        const loweredCallee = this.lowerExpr(callee, env);
        const retType = this.callReturnTypeFromEntry(node, this.resolveCalleeEntry(node));
        return { kind: 'dynamicCall', callee: loweredCallee, args, type: retType, span };
    }

    private finishMethodCall(
        node: any,
        receiver: IRExpr,
        method: string,
        args: IRExpr[],
        entry: CachedSigEntry | undefined,
        isImplicitApi: boolean,
        span: IRSourceSpan,
    ): IRExpr {
        const calleeSig = entry?.resolved;
        let finalRetType = this.callReturnTypeFromEntry(node, entry);
        if (calleeSig?.rawReturnTypeName) {
            finalRetType = this.applyCcxtAliasOverride(calleeSig.rawReturnTypeName, finalRetType);
        }
        if (finalRetType.kind === 'any' && calleeSig && calleeSig.returnType.kind !== 'any') {
            finalRetType = calleeSig.returnType;
        }
        if (receiver.kind === 'thisRef' && finalRetType.kind === 'any') {
            if (ARRAY_PRODUCING_BASE_METHODS.has(method)) {
                finalRetType = irArray(irAny());
            } else if (DICT_PRODUCING_BASE_METHODS.has(method)) {
                finalRetType = irDict(irAny());
            }
        }
        const res: IRExpr = {
            kind: 'methodCall',
            receiver,
            method,
            snakeMethod: isImplicitApi ? method : irUnCamelCase(method),
            isImplicitApi,
            args,
            ...(calleeSig ? { calleeSig } : {}),
            type: finalRetType,
            span,
        };
        if (entry !== undefined && entry.rawReturnType.kind !== 'any') {
            this.lastRawExpr = res;
            this.lastRawType = entry.rawReturnType;
        }
        return res;
    }

    /** `o?.['k']` on a plain variable with a literal key: the only optional access the ports can print. */
    private optionalRead(node: any): { obj: any; key: any } | undefined {
        if (node.kind !== SyntaxKind.ElementAccessExpression || node.questionDotToken === undefined) return undefined;
        const obj = node.expression;
        const key = node.argumentExpression;
        if (obj.kind !== SyntaxKind.Identifier || !ts.isStringLiteral(key)) return undefined;
        return { obj, key };
    }

    private nativeReaderCall(node: any, method: 'safeBool' | 'safeList', args: IRExpr[], span: IRSourceSpan): IRExpr {
        const resolved = this.resolveThisMethod(method, args);
        if (resolved === undefined) {
            return this.fail(node, `Cannot resolve this.${method} for a native shape read`);
        }
        const receiver: IRExpr = { kind: 'thisRef', type: irClass('Exchange'), span };
        return this.finishMethodCall(node, receiver, method, args, resolved.entry, resolved.isImplicitApi, span);
    }

    /** `o?.['k'] === true` is safeBool (o, 'k', false) and `!== false` is safeBool (o, 'k', true); the other two negate them. */
    private lowerNativeBool(node: any, isEq: boolean, env: FlowEnv, span: IRSourceSpan): IRExpr | undefined {
        const literal = node.right.kind;
        if (literal !== SyntaxKind.TrueKeyword && literal !== SyntaxKind.FalseKeyword) return undefined;
        const read = this.optionalRead(node.left);
        if (read === undefined) return undefined;
        const fallback = literal === SyntaxKind.FalseKeyword;
        const call = this.nativeReaderCall(node, 'safeBool', [
            this.lowerExpr(read.obj, env),
            this.lowerExpr(read.key, env),
            { kind: 'boolLit', value: fallback, type: IR_BOOL, span: this.spanOf(node.right) },
        ], span);
        return isEq !== fallback ? call : { kind: 'logical', op: 'not', left: call, type: IR_BOOL, span };
    }

    /** `Array.isArray (o?.['k']) ? o['k'] : []` is safeList (o, 'k', []); an `undefined` arm drops the default. */
    private lowerNativeList(node: any, env: FlowEnv, span: IRSourceSpan): IRExpr | undefined {
        const { condition, whenTrue, whenFalse } = node;
        if (!ts.isCallExpression(condition) || condition.arguments.length !== 1 || !ts.isPropertyAccessExpression(condition.expression)) return undefined;
        const { expression: owner, name } = condition.expression;
        if (!ts.isIdentifier(owner) || owner.text !== 'Array' || name.text !== 'isArray') return undefined;
        const read = this.optionalRead(condition.arguments[0]);
        if (read === undefined || whenTrue.kind !== SyntaxKind.ElementAccessExpression || whenTrue.questionDotToken !== undefined
            || whenTrue.expression.kind !== SyntaxKind.Identifier || whenTrue.expression.text !== read.obj.text
            || !ts.isStringLiteral(whenTrue.argumentExpression) || whenTrue.argumentExpression.text !== read.key.text) return undefined;
        const args = [this.lowerExpr(read.obj, env), this.lowerExpr(read.key, env)];
        if (ts.isArrayLiteralExpression(whenFalse) && whenFalse.elements.length === 0) {
            args.push(this.lowerExpr(whenFalse, env));
        } else if (whenFalse.kind !== SyntaxKind.Identifier || whenFalse.text !== 'undefined') {
            return undefined;
        }
        return this.nativeReaderCall(node, 'safeList', args, span);
    }

    private rejectOptionalChain(node: any): void {
        if (node.questionDotToken !== undefined) {
            this.fail(node, "Unsupported `?.`: write `o?.['k'] === true`, `!== false`, `Array.isArray (o?.['k']) ? o['k'] : []`, or a this.safe* reader");
        }
    }

    private lowerStaticBuiltinCall(
        callNode: any,
        objName: string,
        method: string,
        args: IRExpr[],
        span: IRSourceSpan,
    ): IRExpr | undefined {
        if (objName === 'Object') {
            if (method === 'keys') {
                return { kind: 'dictKeys', target: args[0], type: irArray(IR_STRING), span };
            }
            if (method === 'values') {
                return { kind: 'dictValues', target: args[0], type: irArray(irAny()), span };
            }
        }
        if (objName === 'Array' && method === 'isArray') {
            return { kind: 'typeCheck', check: 'isArray', target: args[0], type: IR_BOOL, span };
        }
        if (objName === 'JSON') {
            if (method === 'parse') {
                this.usesJson = true;
                return { kind: 'jsonParse', arg: args[0], type: this.callReturnTypeFromEntry(callNode, this.resolveCalleeEntry(callNode)), span };
            }
            if (method === 'stringify') {
                this.usesJson = true;
                return { kind: 'jsonStringify', arg: args[0], type: IR_STRING, span };
            }
        }
        if (objName === 'Promise' && method === 'all') {
            this.usesPromiseAll = true;
            return { kind: 'promiseAll', arg: args[0], type: this.callReturnTypeFromEntry(callNode, this.resolveCalleeEntry(callNode)), span };
        }
        if (objName === 'Math') {
            const unaryOp = MATH_UNARY_OPS[method];
            if (unaryOp !== undefined) {
                if (unaryOp === 'floor' || unaryOp === 'ceil' || unaryOp === 'log' || unaryOp === 'sqrt' || unaryOp === 'trunc') {
                    this.usesMath = true;
                }
                const t = (unaryOp === 'floor' || unaryOp === 'ceil' || unaryOp === 'round' || unaryOp === 'trunc') ? IR_INT : IR_FLOAT;
                return { kind: 'mathUnary', op: unaryOp, arg: args[0], type: t, span };
            }
            const binaryOp = MATH_BINARY_OPS[method];
            if (binaryOp !== undefined) {
                if (binaryOp === 'pow') {
                    this.usesMath = true;
                }
                const integerArgs = binaryOp !== 'pow' && args.length === 2 && args.every((arg) => unwrapNullable(arg.type).kind === 'int');
                const t = integerArgs ? IR_INT : IR_FLOAT;
                return { kind: 'mathBinary', op: binaryOp, left: args[0], right: args[1], type: t, span };
            }
        }
        if (objName === 'Date' && method === 'now') {
            this.usesTime = true;
            return { kind: 'dateNow', type: IR_INT, span };
        }
        if (objName === 'Number' && method === 'isInteger') {
            return { kind: 'numberIsInteger', arg: args[0], type: IR_BOOL, span };
        }
        return undefined;
    }

    private lowerPrototypeBuiltinCall(
        callNode: any,
        receiver: IRExpr,
        method: string,
        args: IRExpr[],
        span: IRSourceSpan,
    ): IRExpr | undefined {
        const t = unwrapNullable(receiver.type);

        switch (method) {
        case 'slice': {
            this.stats.resolvedSliceOps++;
            const start = args[0] ?? { kind: 'intLit', value: 0, type: IR_INT, span };
            const end = args[1];
            if (t.kind === 'string') {
                return { kind: 'strSlice', target: receiver, start, ...(end ? { end } : {}), type: IR_STRING, span };
            }
            if (isArrayLikeIRType(t)) {
                return { kind: 'arrSlice', target: receiver, start, ...(end ? { end } : {}), type: receiver.type, span };
            }
            if (t.kind === 'bytes') {
                return { kind: 'bytesSlice', target: receiver, start, ...(end ? { end } : {}), type: IR_BYTES, span };
            }
            if (this.strict) {
                this.fail(callNode, 'Cannot resolve .slice() on untyped/ambiguous receiver', formatIRType(receiver.type));
            }
            this.stats.fallbackResolutions++;
            return { kind: 'arrSlice', target: receiver, start, ...(end ? { end } : {}), type: this.callReturnTypeFromEntry(callNode, this.resolveCalleeEntry(callNode)), span };
        }
        case 'includes': {
            if (t.kind === 'string') {
                return { kind: 'strIncludes', target: receiver, search: args[0], type: IR_BOOL, span };
            }
            if (isArrayLikeIRType(t)) {
                return { kind: 'arrIncludes', target: receiver, item: args[0], type: IR_BOOL, span };
            }
            if (this.strict) {
                this.fail(callNode, 'Cannot resolve .includes() on untyped/ambiguous receiver', formatIRType(receiver.type));
            }
            this.stats.fallbackResolutions++;
            return { kind: 'arrIncludes', target: receiver, item: args[0], type: IR_BOOL, span };
        }
        case 'indexOf': {
            if (t.kind === 'string') {
                return { kind: 'strIndexOf', target: receiver, search: args[0], type: IR_INT, span };
            }
            if (isArrayLikeIRType(t)) {
                return { kind: 'arrIndexOf', target: receiver, item: args[0], type: IR_INT, span };
            }
            if (this.strict) {
                this.fail(callNode, 'Cannot resolve .indexOf() on untyped/ambiguous receiver', formatIRType(receiver.type));
            }
            this.stats.fallbackResolutions++;
            return { kind: 'strIndexOf', target: receiver, search: args[0], type: IR_INT, span };
        }
        case 'split':
            return { kind: 'strSplit', target: receiver, sep: args[0], type: irArray(IR_STRING), span };
        case 'join':
            return { kind: 'arrJoin', target: receiver, sep: args[0] ?? { kind: 'strLit', value: ',', type: IR_STRING }, type: IR_STRING, span };
        case 'replace':
            return { kind: 'strReplace', target: receiver, search: args[0], replacement: args[1], type: IR_STRING, span };
        case 'replaceAll':
            return { kind: 'strReplaceAll', target: receiver, search: args[0], replacement: args[1], type: IR_STRING, span };
        case 'trim':
            return { kind: 'strTrim', target: receiver, type: IR_STRING, span };
        case 'toLowerCase':
            return { kind: 'strToLower', target: receiver, type: IR_STRING, span };
        case 'toUpperCase':
            return { kind: 'strToUpper', target: receiver, type: IR_STRING, span };
        case 'startsWith':
            return { kind: 'strStartsWith', target: receiver, prefix: args[0], type: IR_BOOL, span };
        case 'endsWith':
            return { kind: 'strEndsWith', target: receiver, suffix: args[0], type: IR_BOOL, span };
        case 'padStart':
            return {
                kind: 'strPadStart',
                target: receiver,
                length: args[0],
                padChar: args[1] ?? { kind: 'strLit', value: ' ', type: IR_STRING },
                type: IR_STRING,
                span,
            };
        case 'padEnd':
            return {
                kind: 'strPadEnd',
                target: receiver,
                length: args[0],
                padChar: args[1] ?? { kind: 'strLit', value: ' ', type: IR_STRING },
                type: IR_STRING,
                span,
            };
        case 'toString':
            return { kind: 'toString', target: receiver, ...(args[0] ? { radix: args[0] } : {}), type: IR_STRING, span };
        case 'push':
            return { kind: 'arrPush', target: receiver, item: args[0], type: IR_VOID, span };
        case 'pop':
            return { kind: 'arrPop', target: receiver, type: this.callReturnTypeFromEntry(callNode, this.resolveCalleeEntry(callNode)), span };
        case 'shift':
            return { kind: 'arrShift', target: receiver, type: this.callReturnTypeFromEntry(callNode, this.resolveCalleeEntry(callNode)), span };
        case 'reverse':
            return { kind: 'arrReverse', target: receiver, type: receiver.type, span };
        case 'concat':
            return { kind: 'arrConcat', target: receiver, other: args[0], type: receiver.type, span };
        default:
            return undefined;
        }
    }

    private isImplicitApiMethod(nameNode: Node, methodName: string): boolean {
        if (this.ownMethods.has(methodName)) {
            return false;
        }
        try {
            const sym = this.checker.getSymbolAtLocation(nameNode);
            if (!sym) return false;
            const cached = this.caches.implicitApiSymCache.get(sym);
            if (cached !== undefined) return cached;
            const decls = symbolDeclarations(sym);
            let result = false;
            for (const d of decls) {
                const sf = d.getSourceFile?.();
                const fn = sf?.fileName;
                if (fn && (fn.includes('/abstract/') || fn.includes('\\abstract\\'))) {
                    result = true;
                    break;
                }
            }
            this.caches.implicitApiSymCache.set(sym, result);
            return result;
        } catch {
            // ignore
        }
        return false;
    }

    private lowerNewExpression(node: any, env: FlowEnv, span: IRSourceSpan): IRExpr {
        const isSimpleIdent = node.expression.kind === SyntaxKind.Identifier;
        const className: string = isSimpleIdent
            ? node.expression.text
            : this.text.slice(this.tokenStart(node.expression), node.expression.end).trim();
        const isLocalCtor = isSimpleIdent
            && (env.has(className) || this.declaredTypes.has(className) || this.isLocalSymbol(node.expression));
        const isDynamicTarget = !isSimpleIdent || isLocalCtor;
        const targetExpr: IRExpr | undefined = isDynamicTarget
            ? this.lowerExpr(node.expression, env)
            : undefined;
        const args: IRExpr[] = (node.arguments ?? []).map((a: any) => this.lowerExpr(a, env));

        if (!isDynamicTarget) {
            if (this.errorImports.has(className)) {
                this.referencedErrors.add(className);
                this.instantiatedErrors.add(className);
            }
            if (this.wsInfraImports.has(className) || WS_INFRA_CLASSES.has(className)) {
                this.referencedWsInfra.add(className);
            }
            if (className === 'Precise') {
                this.usesPrecise = true;
            }
        }
        const restExchangeId = !isDynamicTarget ? this.restExchangeImportMap.get(className) : undefined;

        return {
            kind: 'newExpr',
            className,
            ...(targetExpr !== undefined ? { targetExpr } : {}),
            args,
            ...(restExchangeId ? { restExchangeId } : {}),
            type: !isDynamicTarget ? irClass(className) : this.typeFromNode(node),
            span,
        };
    }

    private lowerPrefixUnary(node: any, env: FlowEnv, span: IRSourceSpan): IRExpr {
        const operand = this.lowerExpr(node.operand, env);
        switch (node.operator) {
        case SyntaxKind.ExclamationToken:
            return { kind: 'logical', op: 'not', left: operand, type: IR_BOOL, span };
        case SyntaxKind.MinusToken:
            return { kind: 'arith', op: 'neg', left: operand, type: operand.type, span };
        case SyntaxKind.PlusToken:
            return { kind: 'arith', op: 'pos', left: operand, type: operand.type, span };
        case SyntaxKind.TildeToken:
            return { kind: 'arith', op: 'bitNot', left: operand, type: IR_INT, span };
        case SyntaxKind.PlusPlusToken:
            return { kind: 'update', op: 'inc', prefix: true, operand, type: operand.type, span };
        case SyntaxKind.MinusMinusToken:
            return { kind: 'update', op: 'dec', prefix: true, operand, type: operand.type, span };
        default:
            return this.fail(node, `Unsupported prefix unary operator: ${SyntaxKind[node.operator]}`);
        }
    }

    private lowerBinaryExpression(node: any, env: FlowEnv, span: IRSourceSpan): IRExpr {
        const op = node.operatorToken.kind;

        // Short-circuit logical ops with flow-sensitive narrowing on RHS
        if (op === SyntaxKind.AmpersandAmpersandToken) {
            const left = this.lowerExpr(node.left, env);
            const { thenEnv } = this.computeBranchEnvs(node.left, env);
            const right = this.lowerExpr(node.right, thenEnv);
            return { kind: 'logical', op: 'and', left, right, type: IR_BOOL, span };
        }
        if (op === SyntaxKind.BarBarToken) {
            const left = this.lowerExpr(node.left, env);
            const { elseEnv } = this.computeBranchEnvs(node.left, env);
            const right = this.lowerExpr(node.right, elseEnv);
            return { kind: 'logical', op: 'or', left, right, type: IR_BOOL, span };
        }
        if (op === SyntaxKind.QuestionQuestionToken) {
            const left = this.lowerExpr(node.left, env);
            const right = this.lowerExpr(node.right, env);
            let resType = left.type;
            if (left.type.kind === 'null') {
                resType = right.type;
            } else if (left.type.kind === 'any' || isNullableType(left.type)) {
                resType = this.mergeTernaryTypes(unwrapNullable(left.type), right.type);
            }
            return { kind: 'nullishCoalesce', left, right, type: resType, span };
        }

        // `key in obj` -> dictHasKey
        if (op === SyntaxKind.InKeyword) {
            const key = this.lowerExpr(node.left, env);
            const target = this.lowerExpr(node.right, env);
            return { kind: 'dictHasKey', target, key, type: IR_BOOL, span };
        }

        // `x instanceof Class` -> typeCheck(instanceOf)
        if (op === SyntaxKind.InstanceOfKeyword) {
            const target = this.lowerExpr(node.left, env);
            const className: string = node.right.kind === SyntaxKind.Identifier
                ? node.right.text
                : this.text.slice(this.tokenStart(node.right), node.right.end).trim();
            if (this.errorImports.has(className)) {
                this.referencedErrors.add(className);
                this.instantiatedErrors.add(className);
            }
            if (this.wsInfraImports.has(className) || WS_INFRA_CLASSES.has(className)) {
                this.referencedWsInfra.add(className);
            }
            return { kind: 'typeCheck', check: 'instanceOf', target, className, type: IR_BOOL, span };
        }

        // `typeof x === 'string' | 'number' | 'boolean' | 'object' | 'undefined'`
        const isEq = op === SyntaxKind.EqualsEqualsEqualsToken || op === SyntaxKind.EqualsEqualsToken;
        const isNeq = op === SyntaxKind.ExclamationEqualsEqualsToken || op === SyntaxKind.ExclamationEqualsToken;
        if ((isEq || isNeq) && node.left.kind === SyntaxKind.TypeOfExpression && node.right.kind === SyntaxKind.StringLiteral) {
            const target = this.lowerExpr(node.left.expression, env);
            const tag: string = node.right.text;
            const checkMap: Record<string, 'isString' | 'isNumber' | 'isBool' | 'isDict' | 'isNull'> = {
                'string': 'isString',
                'number': 'isNumber',
                'boolean': 'isBool',
                'object': 'isDict',
                'undefined': 'isNull',
            };
            const check = checkMap[tag];
            if (check !== undefined) {
                if (check === 'isNumber') {
                    this.usesNumbers = true;
                }
                return { kind: 'typeCheck', check, target, ...(isNeq ? { negated: true } : {}), type: IR_BOOL, span };
            }
        }

        const nativeBool = (isEq || isNeq) ? this.lowerNativeBool(node, isEq, env, span) : undefined;
        if (nativeBool !== undefined) return nativeBool;

        const left = this.lowerExpr(node.left, env);
        const right = this.lowerExpr(node.right, env);

        // Disambiguated `+` -> strConcat | numAdd
        if (op === SyntaxKind.PlusToken) {
            this.stats.resolvedPlusOps++;
            const resolved = this.disambiguatePlus(node, left.type, right.type);
            if (resolved === 'strConcat') {
                return { kind: 'strConcat', left, right, type: IR_STRING, span };
            }
            const resType = (unwrapNullable(left.type).kind === 'int' && unwrapNullable(right.type).kind === 'int') ? IR_INT : IR_FLOAT;
            return { kind: 'numAdd', left, right, type: resType, span };
        }

        // Comparisons
        const cmpOp = this.mapCompareOp(op);
        if (cmpOp !== undefined) {
            return {
                kind: 'compare',
                op: cmpOp,
                left,
                right,
                leftType: left.type,
                rightType: right.type,
                type: IR_BOOL,
                span,
            };
        }

        // Arithmetic & bitwise
        const arithOp = this.mapArithOp(op);
        if (arithOp !== undefined) {
            const resType = (arithOp === 'div')
                ? IR_FLOAT
                : ((unwrapNullable(left.type).kind === 'int' && unwrapNullable(right.type).kind === 'int') ? IR_INT : IR_FLOAT);
            return { kind: 'arith', op: arithOp, left, right, type: resType, span };
        }

        // Assignment expression inside another expression
        if (op === SyntaxKind.EqualsToken) {
            return this.lowerAssignTarget(node.left, right, env);
        }

        return this.fail(node, `Unsupported binary operator: ${SyntaxKind[op]}`);
    }

    private disambiguatePlus(node: Node, leftType: IRType, rightType: IRType): 'strConcat' | 'numAdd' {
        const l = unwrapNullable(leftType);
        const r = unwrapNullable(rightType);
        if (l.kind === 'string' || r.kind === 'string') {
            return 'strConcat';
        }
        if (isNumericType(l) && isNumericType(r)) {
            return 'numAdd';
        }
        if (this.strict) {
            this.fail(
                node,
                'Ambiguous `+` operator: cannot statically distinguish string concatenation from numeric addition',
                `${formatIRType(leftType)} + ${formatIRType(rightType)}`,
            );
        }
        if (isNumericType(l) || isNumericType(r)) {
            this.stats.fallbackResolutions++;
            return 'numAdd';
        }
        this.stats.fallbackResolutions++;
        return 'numAdd';
    }

    private mapCompareOp(op: ts.SyntaxKind): IRCompareOp | undefined {
        switch (op) {
        case SyntaxKind.EqualsEqualsEqualsToken:
        case SyntaxKind.EqualsEqualsToken:
            return 'eq';
        case SyntaxKind.ExclamationEqualsEqualsToken:
        case SyntaxKind.ExclamationEqualsToken:
            return 'neq';
        case SyntaxKind.LessThanToken:
            return 'lt';
        case SyntaxKind.LessThanEqualsToken:
            return 'lte';
        case SyntaxKind.GreaterThanToken:
            return 'gt';
        case SyntaxKind.GreaterThanEqualsToken:
            return 'gte';
        default:
            return undefined;
        }
    }

    private mapArithOp(op: ts.SyntaxKind): IRArithOp | undefined {
        switch (op) {
        case SyntaxKind.MinusToken: return 'sub';
        case SyntaxKind.AsteriskToken: return 'mul';
        case SyntaxKind.SlashToken: return 'div';
        case SyntaxKind.PercentToken: return 'mod';
        case SyntaxKind.AsteriskAsteriskToken: return 'pow';
        case SyntaxKind.AmpersandToken: return 'bitAnd';
        case SyntaxKind.BarToken: return 'bitOr';
        case SyntaxKind.CaretToken: return 'bitXor';
        case SyntaxKind.LessThanLessThanToken: return 'shl';
        case SyntaxKind.GreaterThanGreaterThanToken: return 'shr';
        case SyntaxKind.GreaterThanGreaterThanGreaterThanToken: return 'ushr';
        default: return undefined;
        }
    }

    private mergeTernaryTypes(a: IRType, b: IRType): IRType {
        if (a.kind === 'null') {
            return irNullable(b);
        }
        if (b.kind === 'null') {
            return irNullable(a);
        }
        if (irTypeEquals(a, b)) {
            return a;
        }
        if (a.kind === 'any' || b.kind === 'any') {
            return irAny();
        }
        if (isNumericType(a) && isNumericType(b)) {
            const numeric = unwrapNullable(a).kind === 'int' && unwrapNullable(b).kind === 'int' ? IR_INT : IR_FLOAT;
            return a.kind === 'nullable' || b.kind === 'nullable' ? irNullable(numeric) : numeric;
        }
        return irUnion([a, b]);
    }

    private propertyNameText(nameNode: any): string {
        if (nameNode.kind === SyntaxKind.Identifier || nameNode.kind === SyntaxKind.StringLiteral || nameNode.kind === SyntaxKind.NumericLiteral) {
            return nameNode.text;
        }
        return this.text.slice(this.tokenStart(nameNode), nameNode.end).trim();
    }
}

// Suppress unused helper lint while keeping INT_TYPE_ALIASES / isBytesIRType available
export { INT_TYPE_ALIASES, isBytesIRType };

/**
 * Lower a TypeScript SourceFile + TypeChecker into a self-contained Typed IRModule.
 */
export function lowerSourceFile(
    sourceFile: SourceFile,
    checker: Checker,
    options: IRLowerOptions = {},
): IRModule {
    const lowerer = new SourceLowerer(sourceFile, checker, options);
    return lowerer.lower();
}
