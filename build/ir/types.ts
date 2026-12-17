// Typed Intermediate Representation (IR) for CCXT multi-language transpilation.
// Closed algebraic discriminated unions with exhaustive switching — every semantic
// ambiguity is resolved during TypeChecker lowering and never deferred to printers.

export function assertNever(x: never, context?: string): never {
    const detail = context ? ` (${context})` : '';
    throw new Error(`Unhandled IR variant${detail}: ${JSON.stringify(x)}`);
}

export interface IRSourceSpan {
    file: string;
    line: number;
    col: number;
    start: number;
    end: number;
}

export interface IRComment {
    kind: 'line' | 'block' | 'jsdoc';
    text: string;
}

export interface IRComments {
    leading?: IRComment[];
    trailing?: IRComment[];
}

// ---------------------------------------------------------------------------
// Closed Algebraic IRType
// ---------------------------------------------------------------------------

export type IRType =
    | { readonly kind: 'string' }
    | { readonly kind: 'int' }
    | { readonly kind: 'float' }
    | { readonly kind: 'bool' }
    | { readonly kind: 'bytes' }
    | { readonly kind: 'void' }
    | { readonly kind: 'never' }
    | { readonly kind: 'null' }
    | { readonly kind: 'nullable'; readonly inner: IRType }
    | { readonly kind: 'array'; readonly elem: IRType }
    | { readonly kind: 'tuple'; readonly elems: readonly IRType[] }
    | { readonly kind: 'dict'; readonly value: IRType }
    | { readonly kind: 'struct'; readonly name: string }
    | { readonly kind: 'class'; readonly name: string }
    | { readonly kind: 'promise'; readonly inner: IRType }
    | { readonly kind: 'union'; readonly members: readonly IRType[] }
    | { readonly kind: 'any'; readonly reason?: string };

export const IR_STRING: IRType = { kind: 'string' };
export const IR_INT: IRType = { kind: 'int' };
export const IR_FLOAT: IRType = { kind: 'float' };
export const IR_BOOL: IRType = { kind: 'bool' };
export const IR_BYTES: IRType = { kind: 'bytes' };
export const IR_VOID: IRType = { kind: 'void' };
export const IR_NEVER: IRType = { kind: 'never' };
export const IR_NULL: IRType = { kind: 'null' };

const IR_ANY_PLAIN: IRType = { kind: 'any' };
const IR_NULLABLE_STRING: IRType = { kind: 'nullable', inner: IR_STRING };
const IR_NULLABLE_INT: IRType = { kind: 'nullable', inner: IR_INT };
const IR_NULLABLE_FLOAT: IRType = { kind: 'nullable', inner: IR_FLOAT };
const IR_NULLABLE_BOOL: IRType = { kind: 'nullable', inner: IR_BOOL };
const IR_ARRAY_ANY: IRType = { kind: 'array', elem: IR_ANY_PLAIN };
const IR_ARRAY_STRING: IRType = { kind: 'array', elem: IR_STRING };
const IR_DICT_ANY: IRType = { kind: 'dict', value: IR_ANY_PLAIN };
const IR_NULLABLE_ARRAY_ANY: IRType = { kind: 'nullable', inner: IR_ARRAY_ANY };
const IR_NULLABLE_ARRAY_STRING: IRType = { kind: 'nullable', inner: IR_ARRAY_STRING };
const IR_NULLABLE_DICT_ANY: IRType = { kind: 'nullable', inner: IR_DICT_ANY };
const STRUCT_CACHE = new Map<string, IRType>();
const CLASS_CACHE = new Map<string, IRType>();

export function irAny(reason?: string): IRType {
    return reason !== undefined ? { kind: 'any', reason } : IR_ANY_PLAIN;
}

export function irNullable(inner: IRType): IRType {
    if (inner.kind === 'nullable' || inner.kind === 'null' || inner.kind === 'any') {
        return inner;
    }
    if (inner === IR_STRING) return IR_NULLABLE_STRING;
    if (inner === IR_INT) return IR_NULLABLE_INT;
    if (inner === IR_FLOAT) return IR_NULLABLE_FLOAT;
    if (inner === IR_BOOL) return IR_NULLABLE_BOOL;
    if (inner === IR_DICT_ANY) return IR_NULLABLE_DICT_ANY;
    if (inner === IR_ARRAY_ANY) return IR_NULLABLE_ARRAY_ANY;
    if (inner === IR_ARRAY_STRING) return IR_NULLABLE_ARRAY_STRING;
    return { kind: 'nullable', inner };
}

export function irArray(elem: IRType): IRType {
    if (elem === IR_ANY_PLAIN) return IR_ARRAY_ANY;
    if (elem === IR_STRING) return IR_ARRAY_STRING;
    return { kind: 'array', elem };
}

export function irTuple(elems: readonly IRType[]): IRType {
    return { kind: 'tuple', elems };
}

export function irDict(value: IRType): IRType {
    if (value === IR_ANY_PLAIN) return IR_DICT_ANY;
    return { kind: 'dict', value };
}

export function irStruct(name: string): IRType {
    let t = STRUCT_CACHE.get(name);
    if (t === undefined) {
        t = { kind: 'struct', name };
        STRUCT_CACHE.set(name, t);
    }
    return t;
}

export function irClass(name: string): IRType {
    let t = CLASS_CACHE.get(name);
    if (t === undefined) {
        t = { kind: 'class', name };
        CLASS_CACHE.set(name, t);
    }
    return t;
}

export function irPromise(inner: IRType): IRType {
    return { kind: 'promise', inner };
}

export function irUnion(members: readonly IRType[]): IRType {
    return { kind: 'union', members };
}

export function unwrapNullable(t: IRType): IRType {
    if (t.kind === 'nullable') {
        return t.inner;
    }
    if (t.kind === 'union') {
        const nonNull = t.members.filter((m) => m.kind !== 'null');
        if (nonNull.length === 1) {
            return nonNull[0];
        }
        if (nonNull.length > 1) {
            return { kind: 'union', members: nonNull };
        }
    }
    return t;
}

export function isNullableType(t: IRType): boolean {
    if (t.kind === 'nullable' || t.kind === 'null') {
        return true;
    }
    if (t.kind === 'union') {
        return t.members.some((m) => m.kind === 'null' || m.kind === 'nullable');
    }
    return false;
}

export function isNumericType(t: IRType): boolean {
    const u = unwrapNullable(t);
    return u.kind === 'int' || u.kind === 'float';
}

export function isStringIRType(t: IRType): boolean {
    return unwrapNullable(t).kind === 'string';
}

export function isArrayIRType(t: IRType): boolean {
    const u = unwrapNullable(t);
    return u.kind === 'array' || u.kind === 'tuple';
}

export function isDictIRType(t: IRType): boolean {
    const u = unwrapNullable(t);
    return u.kind === 'dict' || u.kind === 'struct';
}

export function isBytesIRType(t: IRType): boolean {
    return unwrapNullable(t).kind === 'bytes';
}

export function irTypeEquals(a: IRType, b: IRType): boolean {
    if (a === b) return true;
    if (a.kind !== b.kind) return false;
    switch (a.kind) {
    case 'string': case 'int': case 'float': case 'bool': case 'bytes':
    case 'void': case 'never': case 'null': case 'any':
        return true;
    case 'nullable':
        return irTypeEquals(a.inner, (b as typeof a).inner);
    case 'array':
        return irTypeEquals(a.elem, (b as typeof a).elem);
    case 'dict':
        return irTypeEquals(a.value, (b as typeof a).value);
    case 'promise':
        return irTypeEquals(a.inner, (b as typeof a).inner);
    case 'struct':
    case 'class':
        return a.name === (b as typeof a).name;
    case 'tuple': {
        const be = (b as typeof a).elems;
        if (a.elems.length !== be.length) return false;
        for (let i = 0; i < a.elems.length; i++) {
            if (!irTypeEquals(a.elems[i], be[i])) return false;
        }
        return true;
    }
    case 'union': {
        const bm = (b as typeof a).members;
        if (a.members.length !== bm.length) return false;
        for (let i = 0; i < a.members.length; i++) {
            if (!irTypeEquals(a.members[i], bm[i])) return false;
        }
        return true;
    }
    }
}

export function formatIRType(t: IRType): string {
    switch (t.kind) {
    case 'string':
    case 'int':
    case 'float':
    case 'bool':
    case 'bytes':
    case 'void':
    case 'never':
    case 'null':
        return t.kind;
    case 'nullable':
        return `${formatIRType(t.inner)}?`;
    case 'array':
        return `${formatIRType(t.elem)}[]`;
    case 'tuple':
        return `[${t.elems.map(formatIRType).join(', ')}]`;
    case 'dict':
        return `Dict<${formatIRType(t.value)}>`;
    case 'struct':
        return `struct:${t.name}`;
    case 'class':
        return `class:${t.name}`;
    case 'promise':
        return `Promise<${formatIRType(t.inner)}>`;
    case 'union':
        return t.members.map(formatIRType).join(' | ');
    case 'any':
        return t.reason ? `any(${t.reason})` : 'any';
    default:
        return assertNever(t, 'formatIRType');
    }
}

// ---------------------------------------------------------------------------
// Module, Class, Property, Method, Param
// ---------------------------------------------------------------------------

export interface IRImport {
    moduleSpecifier: string;
    isTypeOnly: boolean;
    defaultImport?: string;
    namespaceImport?: string;
    namedImports: Array<{ name: string; alias?: string }>;
    span?: IRSourceSpan;
}

export interface IRParam {
    name: string;
    type: IRType;
    rawTypeName?: string;
    hasExplicitType?: boolean;
    defaultValue?: IRExpr;
    isRest: boolean;
    isOptional: boolean;
    span?: IRSourceSpan;
}

export interface IRProperty {
    name: string;
    type: IRType;
    rawTypeName?: string;
    initializer?: IRExpr;
    isStatic: boolean;
    isReadonly: boolean;
    visibility: 'public' | 'protected' | 'private';
    comments?: IRComments;
    span?: IRSourceSpan;
}

export interface IRCalleeParamInfo {
    name: string;
    type: IRType;
    rawTypeName?: string;
    isOptional: boolean;
    isRest: boolean;
    hasDefault: boolean;
}

export interface IRResolvedSig {
    params: IRCalleeParamInfo[];
    returnType: IRType;
    rawReturnTypeName?: string;
    isAsync: boolean;
    declaringClass?: string;
}

export interface IRMethod {
    name: string;
    snakeName: string;
    params: IRParam[];
    returnType: IRType;
    rawReturnTypeName?: string;
    hasExplicitReturnType?: boolean;
    baseDeclaringClass?: string;
    baseParams?: IRCalleeParamInfo[];
    baseParamTypes?: Array<IRType | undefined>;
    baseReturnType?: IRType;
    baseRawReturnTypeName?: string;
    isAsync: boolean;
    isStatic: boolean;
    isOverride: boolean;
    hasAwait: boolean;
    mutatesThis?: boolean;
    mutatedParams?: string[];
    visibility: 'public' | 'protected' | 'private';
    body: IRStmt[];
    comments?: IRComments;
    span?: IRSourceSpan;
}

export interface IRClass {
    name: string;
    superClass?: string;
    isDefaultExport: boolean;
    properties: IRProperty[];
    constructorDecl?: IRMethod;
    methods: IRMethod[];
    comments?: IRComments;
    span?: IRSourceSpan;
}

export interface IRLowerStats {
    stmtCount: number;
    exprCount: number;
    methodCount: number;
    narrowedVarReads: number;
    resolvedPlusOps: number;
    resolvedLenOps: number;
    resolvedSliceOps: number;
    resolvedIndexOps: number;
    anyTypedExprs: number;
    fallbackResolutions: number;
}

export type IRExchangeTier = 'rest' | 'pro' | 'prediction';

export interface IRModuleMetadata {
    className?: string;
    superClass?: string;
    superClassModule?: string;
    isAbstractExchange: boolean;
    tier: IRExchangeTier;
    isPrediction: boolean;
    superClassIsExchangeBase: boolean;
    restExchangeImports: Array<{ localName: string; exchangeId: string }>;
    ownMethods: string[];
    implicitApiMethods: string[];
    referencedErrors: string[];
    instantiatedErrors: string[];
    referencedTypes: string[];
    signatureTypes: string[];
    referencedWsInfra: string[];
    referencedPrecisionConstants: string[];
    usesPrecise: boolean;
    usesMath: boolean;
    usesJson: boolean;
    usesHashlib: boolean;
    usesPromiseAll: boolean;
    usesAsync: boolean;
    usesNumbers: boolean;
    usesTime: boolean;
    usesClientType: boolean;
    stats: IRLowerStats;
}

export interface IRModule {
    fileName: string;
    isWs: boolean;
    isPrediction: boolean;
    imports: IRImport[];
    classes: IRClass[];
    functions: IRMethod[];
    topLevelStmts: IRStmt[];
    metadata: IRModuleMetadata;
    comments?: IRComments;
}

// ---------------------------------------------------------------------------
// Statements (Closed Discriminated Union)
// ---------------------------------------------------------------------------

export interface IRStmtBase {
    comments?: IRComments;
    span?: IRSourceSpan;
}

export type IRStmt =
    | (IRStmtBase & {
        kind: 'varDecl';
        name: string;
        varType: IRType;
        rawTypeName?: string;
        init?: IRExpr;
        isConst: boolean;
        isMutated?: boolean;
    })
    | (IRStmtBase & {
        kind: 'arrayDestructure';
        targets: Array<{ name: string; type: IRType } | null>;
        init: IRExpr;
        isConst: boolean;
    })
    | (IRStmtBase & {
        kind: 'objectDestructure';
        targets: Array<{ key: string; name: string; type: IRType }>;
        init: IRExpr;
        isConst: boolean;
    })
    | (IRStmtBase & {
        kind: 'assign';
        target: IRExpr;
        value: IRExpr;
    })
    | (IRStmtBase & {
        kind: 'compoundAssign';
        op: 'numAdd' | 'strConcat' | 'sub' | 'mul' | 'div' | 'mod';
        target: IRExpr;
        value: IRExpr;
    })
    | (IRStmtBase & {
        kind: 'exprStmt';
        expr: IRExpr;
    })
    | (IRStmtBase & {
        kind: 'returnStmt';
        value?: IRExpr;
    })
    | (IRStmtBase & {
        kind: 'throwStmt';
        expr: IRExpr;
    })
    | (IRStmtBase & {
        kind: 'ifStmt';
        cond: IRExpr;
        thenBody: IRStmt[];
        elseBody?: IRStmt[];
    })
    | (IRStmtBase & {
        kind: 'forRange';
        varName: string;
        start: IRExpr;
        end: IRExpr;
        inclusive: boolean;
        step: IRExpr;
        direction: 'up' | 'down';
        body: IRStmt[];
    })
    | (IRStmtBase & {
        kind: 'forLoop';
        init?: IRStmt;
        cond?: IRExpr;
        update?: IRExpr;
        body: IRStmt[];
    })
    | (IRStmtBase & {
        kind: 'forOf';
        varName: string;
        varType: IRType;
        iterable: IRExpr;
        body: IRStmt[];
    })
    | (IRStmtBase & {
        kind: 'forIn';
        varName: string;
        object: IRExpr;
        body: IRStmt[];
    })
    | (IRStmtBase & {
        kind: 'whileStmt';
        cond: IRExpr;
        body: IRStmt[];
    })
    | (IRStmtBase & {
        kind: 'switchStmt';
        discr: IRExpr;
        cases: Array<{ test?: IRExpr; body: IRStmt[]; comments?: IRComments }>;
    })
    | (IRStmtBase & {
        kind: 'tryStmt';
        tryBody: IRStmt[];
        catchVar?: string;
        catchBody?: IRStmt[];
        finallyBody?: IRStmt[];
    })
    | (IRStmtBase & { kind: 'breakStmt' })
    | (IRStmtBase & { kind: 'continueStmt' })
    | (IRStmtBase & { kind: 'blockStmt'; body: IRStmt[] })
    | (IRStmtBase & { kind: 'commentStmt' });

// ---------------------------------------------------------------------------
// Expressions (Closed Discriminated Union — All Semantics Resolved)
// ---------------------------------------------------------------------------

export interface IRExprBase {
    type: IRType;
    span?: IRSourceSpan;
}

export type IRArithOp =
    | 'sub'
    | 'mul'
    | 'div'
    | 'mod'
    | 'neg'
    | 'pos'
    | 'bitAnd'
    | 'bitOr'
    | 'bitXor'
    | 'bitNot'
    | 'shl'
    | 'shr'
    | 'ushr'
    | 'pow';

export type IRCompareOp = 'eq' | 'neq' | 'lt' | 'lte' | 'gt' | 'gte';
export type IRLogicalOp = 'and' | 'or' | 'not';
export type IRMathUnaryOp = 'floor' | 'ceil' | 'round' | 'abs' | 'log' | 'sqrt' | 'trunc';
export type IRMathBinaryOp = 'min' | 'max' | 'pow';
export type IRTypeCheckKind = 'isArray' | 'isString' | 'isNumber' | 'isBool' | 'isDict' | 'isNull' | 'instanceOf';

export interface IRArrayElem {
    expr: IRExpr;
    spread?: boolean;
    comments?: IRComments;
}

export interface IRDictEntry {
    key: IRExpr;
    value: IRExpr;
    computed?: boolean;
    spread?: boolean;
    comments?: IRComments;
}

export type IRExpr =
    // Literals & references
    | (IRExprBase & { kind: 'strLit'; value: string })
    | (IRExprBase & { kind: 'intLit'; value: number; raw?: string })
    | (IRExprBase & { kind: 'floatLit'; value: number; raw?: string })
    | (IRExprBase & { kind: 'boolLit'; value: boolean })
    | (IRExprBase & { kind: 'nullLit' })
    | (IRExprBase & { kind: 'arrayLit'; elements: IRArrayElem[] })
    | (IRExprBase & { kind: 'dictLit'; entries: IRDictEntry[] })
    | (IRExprBase & { kind: 'varRef'; name: string; isClassOrConst?: boolean; isErrorClass?: boolean; cryptoAlgo?: string })
    | (IRExprBase & { kind: 'thisRef' })
    | (IRExprBase & { kind: 'propGet'; target: IRExpr; prop: string; isMethodRef?: boolean; snakeProp?: string })
    | (IRExprBase & { kind: 'propSet'; target: IRExpr; prop: string; value: IRExpr })
    // Resolved addition / concatenation
    | (IRExprBase & { kind: 'strConcat'; left: IRExpr; right: IRExpr })
    | (IRExprBase & { kind: 'numAdd'; left: IRExpr; right: IRExpr })
    // Resolved lengths
    | (IRExprBase & { kind: 'strLen'; target: IRExpr })
    | (IRExprBase & { kind: 'arrLen'; target: IRExpr })
    | (IRExprBase & { kind: 'dictLen'; target: IRExpr })
    | (IRExprBase & { kind: 'bytesLen'; target: IRExpr })
    // Resolved slices
    | (IRExprBase & { kind: 'strSlice'; target: IRExpr; start: IRExpr; end?: IRExpr })
    | (IRExprBase & { kind: 'arrSlice'; target: IRExpr; start: IRExpr; end?: IRExpr })
    | (IRExprBase & { kind: 'bytesSlice'; target: IRExpr; start: IRExpr; end?: IRExpr })
    // Resolved element indexing & writes
    | (IRExprBase & { kind: 'dictGet'; target: IRExpr; key: IRExpr })
    | (IRExprBase & { kind: 'arrGet'; target: IRExpr; index: IRExpr })
    | (IRExprBase & { kind: 'strGet'; target: IRExpr; index: IRExpr })
    | (IRExprBase & { kind: 'dictSet'; target: IRExpr; key: IRExpr; value: IRExpr })
    | (IRExprBase & { kind: 'arrSet'; target: IRExpr; index: IRExpr; value: IRExpr })
    // Resolved containment & search
    | (IRExprBase & { kind: 'strIncludes'; target: IRExpr; search: IRExpr })
    | (IRExprBase & { kind: 'arrIncludes'; target: IRExpr; item: IRExpr })
    | (IRExprBase & { kind: 'dictHasKey'; target: IRExpr; key: IRExpr })
    | (IRExprBase & { kind: 'strIndexOf'; target: IRExpr; search: IRExpr })
    | (IRExprBase & { kind: 'arrIndexOf'; target: IRExpr; item: IRExpr })
    // Resolved string operations
    | (IRExprBase & { kind: 'strSplit'; target: IRExpr; sep: IRExpr })
    | (IRExprBase & { kind: 'arrJoin'; target: IRExpr; sep: IRExpr })
    | (IRExprBase & { kind: 'strReplace'; target: IRExpr; search: IRExpr; replacement: IRExpr })
    | (IRExprBase & { kind: 'strReplaceAll'; target: IRExpr; search: IRExpr; replacement: IRExpr })
    | (IRExprBase & { kind: 'strTrim'; target: IRExpr })
    | (IRExprBase & { kind: 'strToLower'; target: IRExpr })
    | (IRExprBase & { kind: 'strToUpper'; target: IRExpr })
    | (IRExprBase & { kind: 'strStartsWith'; target: IRExpr; prefix: IRExpr })
    | (IRExprBase & { kind: 'strEndsWith'; target: IRExpr; suffix: IRExpr })
    | (IRExprBase & { kind: 'strPadStart'; target: IRExpr; length: IRExpr; padChar: IRExpr })
    | (IRExprBase & { kind: 'strPadEnd'; target: IRExpr; length: IRExpr; padChar: IRExpr })
    | (IRExprBase & { kind: 'toString'; target: IRExpr; radix?: IRExpr })
    // Resolved array mutations & combinators
    | (IRExprBase & { kind: 'arrPush'; target: IRExpr; item: IRExpr })
    | (IRExprBase & { kind: 'arrPop'; target: IRExpr })
    | (IRExprBase & { kind: 'arrShift'; target: IRExpr })
    | (IRExprBase & { kind: 'arrReverse'; target: IRExpr })
    | (IRExprBase & { kind: 'arrConcat'; target: IRExpr; other: IRExpr })
    // Resolved dict operations
    | (IRExprBase & { kind: 'dictKeys'; target: IRExpr })
    | (IRExprBase & { kind: 'dictValues'; target: IRExpr })
    | (IRExprBase & { kind: 'dictDelete'; target: IRExpr; key: IRExpr })
    // Standard builtins
    | (IRExprBase & { kind: 'jsonParse'; arg: IRExpr })
    | (IRExprBase & { kind: 'jsonStringify'; arg: IRExpr })
    | (IRExprBase & { kind: 'promiseAll'; arg: IRExpr })
    | (IRExprBase & { kind: 'mathUnary'; op: IRMathUnaryOp; arg: IRExpr })
    | (IRExprBase & { kind: 'mathBinary'; op: IRMathBinaryOp; left: IRExpr; right: IRExpr })
    | (IRExprBase & { kind: 'parseInt'; arg: IRExpr; radix?: IRExpr })
    | (IRExprBase & { kind: 'parseFloat'; arg: IRExpr })
    | (IRExprBase & { kind: 'dateNow' })
    | (IRExprBase & { kind: 'numberIsInteger'; arg: IRExpr })
    // Type checks, comparisons, arithmetic, logic
    | (IRExprBase & { kind: 'typeCheck'; check: IRTypeCheckKind; target: IRExpr; className?: string; negated?: boolean })
    | (IRExprBase & { kind: 'compare'; op: IRCompareOp; left: IRExpr; right: IRExpr; leftType: IRType; rightType: IRType })
    | (IRExprBase & { kind: 'arith'; op: IRArithOp; left: IRExpr; right?: IRExpr })
    | (IRExprBase & { kind: 'update'; op: 'inc' | 'dec'; prefix: boolean; operand: IRExpr })
    | (IRExprBase & { kind: 'logical'; op: IRLogicalOp; left: IRExpr; right?: IRExpr })
    | (IRExprBase & { kind: 'truthy'; expr: IRExpr })
    | (IRExprBase & { kind: 'nullishCoalesce'; left: IRExpr; right: IRExpr })
    // Calls, construction, async, control, casts
    | (IRExprBase & { kind: 'methodCall'; receiver: IRExpr; method: string; snakeMethod: string; isImplicitApi: boolean; args: IRExpr[]; calleeSig?: IRResolvedSig })
    | (IRExprBase & { kind: 'superCall'; method: string; snakeMethod: string; args: IRExpr[]; calleeSig?: IRResolvedSig })
    | (IRExprBase & { kind: 'staticCall'; className: string; method: string; snakeMethod: string; args: IRExpr[]; calleeSig?: IRResolvedSig })
    | (IRExprBase & { kind: 'funcCall'; name: string; snakeName: string; args: IRExpr[]; calleeSig?: IRResolvedSig })
    | (IRExprBase & { kind: 'dynamicCall'; callee: IRExpr; args: IRExpr[] })
    | (IRExprBase & { kind: 'newExpr'; className: string; targetExpr?: IRExpr; args: IRExpr[]; restExchangeId?: string })
    | (IRExprBase & { kind: 'awaitExpr'; expr: IRExpr })
    | (IRExprBase & { kind: 'ternary'; cond: IRExpr; thenExpr: IRExpr; elseExpr: IRExpr })
    | (IRExprBase & { kind: 'cast'; expr: IRExpr; targetType: IRType })
    | (IRExprBase & { kind: 'paren'; expr: IRExpr })
    | (IRExprBase & { kind: 'lambda'; params: IRParam[]; body: IRStmt[] | IRExpr; isAsync: boolean });
