import { createRequire } from 'node:module';
import { Transpiler, installCcxtGoLocalTypes, installCcxtGoIndexableTypes, installCcxtGoParamTypes, installCcxtGoDictParams, installCcxtGoGb05ParamTypes, installCcxtGoGb11HandleErrorsCode, installCcxtGoSignTyping, installNumParams, installRfGo5OwnedTables, installFmGo5G01, installFmGo5G04, installCcxtGoTupleSlotReads, installCcxtGoFeeTierLiterals, installFmGo5GP08, installFmGo5OG02 } from 'ast-transpiler';
import { createRequire } from 'node:module';
import { getProgramBatch } from './worker-program-batch.js';
import log from 'ololog'

const generatorRequire = createRequire (createRequire (import.meta.url).resolve ('ast-transpiler'));
const { SyntaxKind, TypeFlags, NodeFlags } = generatorRequire ('typescript/ast');

// task payload posted by goTranspiler.ts#webworkerTranspile (structured clone)
interface GoWorkerTask {
    transpilerConfig: any;
    configKey?: string;
    file?: string;
    files?: string[];
    roots?: string[];
}

// exchange -> method -> raw leading comment, collected while printing
type GoComments = { [exchange: string]: { [method: string]: string } };

let cachedTranspiler: Transpiler | null = null;
let cachedConfigKey: string | null = null;
let goComments: GoComments = {};
let programCache: ReturnType<typeof Transpiler.createProgramCache> | null = null;

function transformLeadingComment (comment: string): string {
    const commentNameRegex = /@name\s(\w+)#(\w+)/;
    const nameMatches = comment.match (commentNameRegex);
    const exchangeName = nameMatches ? nameMatches[1] : undefined;
    if (!exchangeName) {
        return comment;
    }
    const methodName = (nameMatches as RegExpMatchArray)[2];
    let exchangeMethods = goComments[exchangeName];
    if (!exchangeMethods) {
        exchangeMethods = goComments[exchangeName] = {};
    }
    exchangeMethods[methodName] = comment;
    return comment;
}

// A cache read accepts the same cache interface and optional symbol as getLimit.
export function installGoCacheReadTypes (printer: any) {
    const isCacheRead = (call: any): boolean => (
        call?.kind === SyntaxKind.CallExpression &&
        call.expression?.kind === SyntaxKind.PropertyAccessExpression &&
        call.expression.expression.kind === SyntaxKind.ThisKeyword &&
        call.expression.name.text === 'getCacheRead' &&
        call.arguments.length === 3
    );
    const symbolSlot = printer.goTernaryJoinStrPtrArgSlot.bind (printer);
    printer.goTernaryJoinStrPtrArgSlot = (call: any, index: number) =>
        (index === 1 && isCacheRead (call)) || symbolSlot (call, index);
    const localType = printer.goDeclaredLocalTypeIfSafe.bind (printer);
    printer.goDeclaredLocalTypeIfSafe = (decl: any, type: string, read: any, skip: any) => {
        if (type !== 'ArrayCacheInterface') {
            return localType (decl, type, read, skip);
        }
        return localType (decl, type, (node: any) =>
            (isCacheRead (node.parent) && node.parent.arguments[0] === node) || read (node), skip);
    };
}

// `if (market['spot'])` on a local written only by `this.market (...)` / `this.safeMarket (...)`: both
// return MarketTyped rows (plain values) and the flag is a MarketInterface boolean, so `== true` is EvalTruthy
const GO_MARKET_BOOL_FLAGS = [ 'spot', 'swap', 'future', 'option', 'contract' ];
function goIsMarketRowWrite (n: any): boolean {
    if ((n === undefined) || (n.getText () === 'undefined')) {
        return true;
    }
    return /^this\.(?:market|safeMarket) \(/.test (n.getText ());
}
export function installCcxtGoMarketBoolReads (printer: any) {
    const original = printer.goNativeCondition.bind (printer);
    printer.goNativeCondition = function (node: any) {
        const native = original (node);
        if (native !== undefined) {
            return native;
        }
        while ((node?.expression !== undefined) && (node.argumentExpression === undefined) && (node.name === undefined) && (node.arguments === undefined) && /^\(.*\)$/s.test (node.getText ())) {
            node = node.expression;
        }
        if ((node?.argumentExpression === undefined) || (typeof node.expression?.text !== 'string')) {
            return native;
        }
        const key = /^'(\w+)'$/.exec (node.argumentExpression.getText ())?.[1];
        if ((key === undefined) || !GO_MARKET_BOOL_FLAGS.includes (key)) {
            return native;
        }
        const receiver = node.expression;
        const declaration = this.goDeclarationOfIdentifier (receiver);
        if ((declaration?.parent?.declarations === undefined) || !goIsMarketRowWrite (declaration.initializer)) {
            return native;
        }
        const scope = this.goEnclosingFunction (declaration);
        // the read must already print as a native map index (the local is a Go map, not an any box)
        const read = `${this.printNode (receiver, 0)}["${key}"]`;
        if ((scope === undefined) || (this.printNode (node, 0) !== read)) {
            return native;
        }
        // every later write of the local, whole or by key, must be another market row
        const name = receiver.text;
        let ok = true;
        const visit = (n: any) => {
            if (!ok) {
                return;
            }
            const isAssign = (n.operatorToken !== undefined) && (n.operatorToken.getText () === '=');
            if (isAssign && (n.left.getText () === name) && this.goIdentifierRefersToDeclaration (n.left, declaration)) {
                ok = goIsMarketRowWrite (n.right);
            } else if (isAssign && (n.left.expression?.getText () === name)) {
                ok = false;
            } else if ((n.elements !== undefined) && (n.parent?.left === n) && n.elements.some ((e: any) => e.getText () === name)) {
                ok = false;
            }
            n.forEachChild (visit);
        };
        scope.forEachChild (visit);
        return ok ? `(${read} == true)` : native;
    };
}

const verbose = !!process.env['CCXT_TRANSPILE_VERBOSE'];

export default async ({ transpilerConfig, configKey, file, files, roots }: GoWorkerTask) => {
    const key = configKey || JSON.stringify (transpilerConfig);
    if (!cachedTranspiler || cachedConfigKey !== key) {
        if (!programCache) {
            programCache = Transpiler.createProgramCache ();
        }
        cachedTranspiler = new Transpiler (transpilerConfig, programCache);
        cachedTranspiler.setVerboseMode (false);
        cachedTranspiler.goTranspiler.transformLeadingComment = transformLeadingComment;
        installCcxtGoLocalTypes(cachedTranspiler.goTranspiler, transpilerConfig?.go?.unifiedInt64Params, transpilerConfig?.go?.unifiedFloat64Params);
        installCcxtGoIndexableTypes(cachedTranspiler.goTranspiler);
        installCcxtGoParamTypes(cachedTranspiler.goTranspiler);
        installCcxtGoDictParams(cachedTranspiler.goTranspiler);
        installCcxtGoGb05ParamTypes(cachedTranspiler.goTranspiler);
        installCcxtGoGb11HandleErrorsCode(cachedTranspiler.goTranspiler);
        installCcxtGoSignTyping(cachedTranspiler.goTranspiler);
        installNumParams(cachedTranspiler.goTranspiler);
        installRfGo5OwnedTables(cachedTranspiler.goTranspiler);  // RF-go-5
        installFmGo5G01(cachedTranspiler.goTranspiler);  // FM-GO5
        installFmGo5G04(cachedTranspiler.goTranspiler);  // FM-GO5
        installCcxtGoTupleSlotReads(cachedTranspiler.goTranspiler);
        installCcxtGoFeeTierLiterals(cachedTranspiler.goTranspiler);
        installFmGo5GP08(cachedTranspiler.goTranspiler);  // FM-GO5
        installFmGo5OG02(cachedTranspiler.goTranspiler);  // FM-GO5
        installCcxtGoMarketBoolReads(cachedTranspiler.goTranspiler);
        installGoCacheReadTypes(cachedTranspiler.goTranspiler);
        installH144G02(cachedTranspiler.goTranspiler);
        installH144G05(cachedTranspiler.goTranspiler);
        installH144G06(cachedTranspiler.goTranspiler);
        installH145G04(cachedTranspiler.goTranspiler);
        installH145G05(cachedTranspiler.goTranspiler);
        installH145G06(cachedTranspiler.goTranspiler);
        cachedConfigKey = key;
    }
    const transpiler = cachedTranspiler;
    // accept either the legacy single-file payload or a multi-file chunk
    const filePaths: string[] = files ?? [ file as string ];

    // ts.Program roots — the FULL file list of the current stage, sent identically on
    // every task, so this thread builds the shared program once and every later
    // one-file task prints straight off its checker (see worker-program-batch.ts).
    // Every transpileGoByPath otherwise builds a program over [file, globalsShim]:
    // the SourceFile cache already makes the ~340-file import closure parse-free, but
    // the bind/check work behind getPreEmitDiagnostics is redone per root set.
    // Files that import each other (a derived exchange and its parent) are just
    // separate root files of the same program, and the emit is byte-identical to the
    // per-file path.
    const programRoots = (roots && roots.length) ? roots : filePaths;
    const batch = getProgramBatch (transpiler, programRoots, key);

    const result: any[] = [];
    for (const filePath of filePaths) {
        if (verbose) {
            log.blue ('[worker][go] Transpiling', filePath);
        }
        result.push (batch ? batch.transpileGoByPath (filePath) : transpiler.transpileGoByPath (filePath));
    }
    // the comments collected by transformLeadingComment during this task, keyed
    // exchange -> method, so one merge per task is equivalent to one per file
    const comments = goComments;
    goComments = {};
    return { files: result, file: result[0], goComments: comments };
}

// ---- H144-G02: Go func() any blob elimination via static typing & native lowering ----
let h144g02TsAstCache: any = undefined;
function h144g02GetTsAst (): any {
    if (h144g02TsAstCache === undefined) {
        const genReq = createRequire (createRequire (import.meta.url).resolve ('ast-transpiler'));
        h144g02TsAstCache = genReq ('typescript/ast');
    }
    return h144g02TsAstCache;
}

function h144g02Wrap (target: any, method: string, fn: (this: any, prev: any, ...args: any[]) => any): void {
    const prev = target[method];
    target[method] = function (this: any, ...args: any[]) {
        return fn.call (this, prev, ...args);
    };
}

export function installH144G02 (goTranspiler: any): void {
    if ((goTranspiler === undefined) || (goTranspiler.__h144g02Installed === true)) { return; }
    goTranspiler.__h144g02Installed = true;
    const { SyntaxKind, NodeFlags } = h144g02GetTsAst ();
    const FUNCTION_LIKE_KINDS = new Set<number> ([
        SyntaxKind.FunctionDeclaration, SyntaxKind.MethodDeclaration, SyntaxKind.Constructor, SyntaxKind.GetAccessor,
        SyntaxKind.SetAccessor, SyntaxKind.FunctionExpression, SyntaxKind.ArrowFunction, SyntaxKind.MethodSignature,
        SyntaxKind.CallSignature, SyntaxKind.JSDocSignature, SyntaxKind.ConstructSignature, SyntaxKind.IndexSignature,
        SyntaxKind.FunctionType, SyntaxKind.ConstructorType,
    ]);
    const PURE_READERS = new Set ([
        'safeString', 'safeStringLower', 'safeStringUpper', 'safeString2', 'safeBool', 'safeInteger', 'safeInteger2',
        'safeNumber', 'safeNumber2', 'safeValue', 'safeDict', 'safeList', 'safeTimestamp', 'parseNumber', 'numberToString', 'parse8601', 'iso8601', 'shortenSlug',
    ]);
    const SAFE_STR_PTR_CALLEES = new Set ([
        'safeString', 'safeString2', 'safeStringN', 'safeStringLower', 'safeStringLower2', 'safeStringUpper', 'safeStringUpper2',
        'safeSymbol', 'safeCurrencyCode', 'safeMarket', 'networkIdToCode', 'encode', 'hmac', 'parse8601', 'parseNumber',
        'safeBool', 'safeInteger', 'safeNumber', 'safeValue', 'safeDict', 'safeList',
    ]);
    const GUARD_NAMES = [ 'string', 'int', 'int64', 'float64', 'bool', 'any', 'byte' ];

    const unwrapParens = (n: any): any => {
        while (n?.kind === SyntaxKind.ParenthesizedExpression) { n = n.expression; }
        return n;
    };
    const unwrapTypeExpr = (n: any): any => {
        while ((n?.kind === SyntaxKind.ParenthesizedExpression) || (n?.kind === SyntaxKind.AsExpression)) { n = n.expression; }
        return n;
    };
    const isNilLit = (n: any): boolean => (n !== undefined) && ((n.kind === SyntaxKind.NullKeyword) || ((n.kind === SyntaxKind.Identifier) && (n.text === 'undefined')));
    const isTestSource = (n: any): boolean => /(^|\/)ts\/src\/test\//.test (String (n?.getSourceFile?. ()?.fileName ?? '').replace (/\\/g, '/'));
    const subtreeSome = (root: any, pred: (n: any) => boolean): boolean => {
        let hit = false;
        const visit = (n: any) => { hit = hit || pred (n); if (!hit) { n.forEachChild (visit); } };
        root?.forEachChild (visit);
        return hit;
    };
    const pureRead = (n: any): boolean => {
        switch (n?.kind) {
        case SyntaxKind.ParenthesizedExpression: return pureRead (n.expression);
        case SyntaxKind.Identifier:
        case SyntaxKind.StringLiteral:
        case SyntaxKind.NumericLiteral:
        case SyntaxKind.NoSubstitutionTemplateLiteral:
        case SyntaxKind.TrueKeyword:
        case SyntaxKind.FalseKeyword:
        case SyntaxKind.NullKeyword: return true;
        case SyntaxKind.ArrayLiteralExpression: return n.elements.length === 0;
        case SyntaxKind.PrefixUnaryExpression: return ((n.operator === SyntaxKind.ExclamationToken) || (n.operator === SyntaxKind.MinusToken)) && pureRead (n.operand);
        case SyntaxKind.PropertyAccessExpression: return (n.expression?.kind === SyntaxKind.Identifier) && (n.name?.kind === SyntaxKind.Identifier);
        case SyntaxKind.ElementAccessExpression:
            return ((n.expression?.kind === SyntaxKind.Identifier) || (n.expression?.kind === SyntaxKind.ElementAccessExpression)) && pureRead (n.expression) && pureRead (n.argumentExpression);
        case SyntaxKind.BinaryExpression: {
            const ok = [ SyntaxKind.EqualsEqualsEqualsToken, SyntaxKind.ExclamationEqualsEqualsToken, SyntaxKind.EqualsEqualsToken, SyntaxKind.ExclamationEqualsToken,
                SyntaxKind.AmpersandAmpersandToken, SyntaxKind.BarBarToken, SyntaxKind.PlusToken, SyntaxKind.MinusToken,
                SyntaxKind.LessThanToken, SyntaxKind.LessThanEqualsToken, SyntaxKind.GreaterThanToken, SyntaxKind.GreaterThanEqualsToken ].includes (n.operatorToken?.kind);
            return ok && pureRead (n.left) && pureRead (n.right);
        }
        case SyntaxKind.CallExpression: {
            const callee: any = n.expression;
            const pure = (callee?.kind === SyntaxKind.PropertyAccessExpression)
                && (((callee.expression?.kind === SyntaxKind.ThisKeyword) && PURE_READERS.has (callee.name?.text))
                    || ((callee.expression?.kind === SyntaxKind.Identifier) && (callee.expression.text === 'Precise') && /^string\w+$/.test (callee.name?.text ?? '')));
            return pure && n.arguments.every ((a: any) => pureRead (a));
        }
        default: return false;
        }
    };
    const ternEntriesOf = (literal: any): any[] => literal.properties.filter ((p: any) => (p.kind === SyntaxKind.PropertyAssignment)
        && ((p.name?.kind === SyntaxKind.StringLiteral) || (p.name?.kind === SyntaxKind.Identifier)) && /^[\w.-]+$/.test (p.name.text)
        && (unwrapTypeExpr (p.initializer)?.kind === SyntaxKind.ConditionalExpression)
        && [ 'condition', 'whenTrue', 'whenFalse' ].every ((k) => pureRead (unwrapTypeExpr (p.initializer)[k])));
    const ternStoresOf = (go: any, name: string, entries: any[], identation: number): string[] | undefined => {
        const stores: string[] = [];
        for (const p of entries) {
            const store = go.goTernaryStatementIfElse (`${name}[${JSON.stringify (p.name.text)}]`, unwrapTypeExpr (p.initializer), identation);
            if ((store === undefined) || store.includes ('func()')) { return undefined; }
            stores.push (store);
        }
        return stores;
    };
    const blobCount = (s: string) => s.split ('func() any {').length - 1;
    const isBusy = (go: any): boolean => (go.h28g23Skip.size !== 0) || (go.h29g19Name.size !== 0);
    const stmtLiteral = (node: any): any => {
        let e: any = unwrapTypeExpr (node?.expression);
        if (e?.kind === SyntaxKind.CallExpression) { e = e.arguments.map ((a: any) => unwrapTypeExpr (a)).find ((a: any) => a?.kind === SyntaxKind.ObjectLiteralExpression); }
        return (e?.kind === SyntaxKind.ObjectLiteralExpression) ? e : undefined;
    };
    const paramDeclOf = (go: any, n: any): any => { try { return go.getChecker ().getSymbolAtLocation (n)?.valueDeclaration?.resolve (); } catch (_e) { return undefined; } };
    const hasBareAddCall = (text: string): boolean => {
        let depth = 0;
        for (let i = 0; i < text.length; i++) {
            const ch = text[i];
            if (ch === '"') {
                i += 1;
                while ((i < text.length) && (text[i] !== '"')) { i += (text[i] === '\\') ? 2 : 1; }
                continue;
            }
            if ((ch === '(') || (ch === '[') || (ch === '{')) { depth += 1; }
            else if ((ch === ')') || (ch === ']') || (ch === '}')) { depth -= 1; }
            else if ((depth === 0) && text.startsWith ('Add(', i)) { return true; }
        }
        return false;
    };
    const occKind = (node: any): string => {
        const parent = node.parent;
        if (parent === undefined) { return 'reject'; }
        switch (parent.kind) {
        case SyntaxKind.PropertyAccessExpression:
        case SyntaxKind.QualifiedName: return (parent.name === node) ? 'skip' : 'read';
        case SyntaxKind.PropertyAssignment:
        case SyntaxKind.BindingElement: return (parent.name === node) ? 'skip' : 'read';
        case SyntaxKind.ShorthandPropertyAssignment: return 'read';
        case SyntaxKind.MethodDeclaration:
        case SyntaxKind.PropertyDeclaration:
        case SyntaxKind.Parameter: return (parent.name === node) ? 'skip' : 'read';
        case SyntaxKind.VariableDeclaration: return (parent.name === node) ? 'declaration' : 'read';
        case SyntaxKind.BinaryExpression: {
            if (parent.left !== node) { return 'read'; }
            const op = parent.operatorToken.kind;
            if (op === SyntaxKind.EqualsToken) { return 'write'; }
            return ((op >= SyntaxKind.FirstAssignment) && (op <= SyntaxKind.LastAssignment)) ? 'reject' : 'read';
        }
        case SyntaxKind.PostfixUnaryExpression:
        case SyntaxKind.PrefixUnaryExpression: {
            const op = parent.operator;
            if ((node === parent.operand) && ((op === SyntaxKind.PlusPlusToken) || (op === SyntaxKind.MinusMinusToken))) { return 'reject'; }
            return 'read';
        }
        case SyntaxKind.SpreadElement:
        case SyntaxKind.SpreadAssignment: return 'reject';
        case SyntaxKind.ArrayLiteralExpression:
            if ((parent.parent?.kind === SyntaxKind.BinaryExpression) && (parent.parent.left === parent)) { return 'reject'; }
            return 'read';
        }
        return 'read';
    };
    const collectOccurrences = (go: any, scope: any, declaration: any): { writes: any[], reads: any[] } | undefined => {
        const varName = declaration?.name?.text;
        if ((scope === undefined) || (typeof varName !== 'string')) { return undefined; }
        const writes: any[] = [];
        const reads: any[] = [];
        for (const n of go.goDescendantsOf (scope)) {
            if ((n.kind !== SyntaxKind.Identifier) || (n.text !== varName) || (n === declaration.name)) { continue; }
            const kind = occKind (n);
            if (kind === 'skip') { continue; }
            if ((kind === 'declaration') || (kind === 'reject')) { return undefined; }
            if (go.goEnclosingFunction?. (n) !== scope) { return undefined; }
            if (kind === 'write') { writes.push (n.parent); } else { reads.push (n); }
        }
        return { writes, reads };
    };
    const isMapOrSliceValueRead = (ident: any): boolean => {
        const p = ident.parent;
        if (p === undefined) { return false; }
        if ((p.kind === SyntaxKind.PropertyAssignment) && (p.initializer === ident)) { return true; }
        if (p.kind === SyntaxKind.ShorthandPropertyAssignment) { return true; }
        if ((p.kind === SyntaxKind.ArrayLiteralExpression) && !((p.parent?.kind === SyntaxKind.BinaryExpression) && (p.parent.left === p))) { return true; }
        if ((p.kind === SyntaxKind.BinaryExpression) && (p.operatorToken?.kind === SyntaxKind.EqualsToken) && (p.right === ident) && (p.left?.kind === SyntaxKind.ElementAccessExpression)) { return true; }
        return false;
    };
    const isNilCompareRead = (ident: any): boolean => {
        const p = ident.parent;
        if (p?.kind !== SyntaxKind.BinaryExpression) { return false; }
        const op = p.operatorToken?.kind;
        if (![ SyntaxKind.EqualsEqualsToken, SyntaxKind.EqualsEqualsEqualsToken, SyntaxKind.ExclamationEqualsToken, SyntaxKind.ExclamationEqualsEqualsToken ].includes (op)) { return false; }
        return isNilLit ((p.left === ident) ? p.right : p.left);
    };
    const isThisCallArg = (ident: any, allowed: Set<string>): boolean => {
        const p = ident.parent;
        if ((p?.kind !== SyntaxKind.CallExpression) || !p.arguments?.includes (ident)) { return false; }
        const callee = p.expression;
        return (callee?.kind === SyntaxKind.PropertyAccessExpression) && (callee.expression?.kind === SyntaxKind.ThisKeyword) && allowed.has (callee.name?.text);
    };
    const isSafeAnyCopyVarRead = (go: any, ident: any): boolean => {
        const p = ident.parent;
        if ((p?.kind !== SyntaxKind.VariableDeclaration) || (p.initializer !== ident) || (p.name?.kind !== SyntaxKind.Identifier)) { return false; }
        const occ = collectOccurrences (go, go.goEnclosingFunction?. (p), p);
        return (occ !== undefined) && (occ.writes.length === 0) && occ.reads.every ((r: any) => isMapOrSliceValueRead (r));
    };
    const stringWriteKind = (go: any, rhs: any): string | undefined => {
        const inner = unwrapParens (rhs);
        if (inner === undefined) { return undefined; }
        if (isNilLit (inner)) { return 'nil'; }
        if ((inner.kind === SyntaxKind.StringLiteral) || (inner.kind === SyntaxKind.NoSubstitutionTemplateLiteral)) { return 'string'; }
        if (inner.kind === SyntaxKind.ConditionalExpression) {
            const t1 = stringWriteKind (go, inner.whenTrue);
            const t2 = stringWriteKind (go, inner.whenFalse);
            if ((t1 === undefined) || (t2 === undefined)) { return undefined; }
            if (t1 === 'nil') { return t2; }
            if (t2 === 'nil') { return t1; }
            return (t1 === t2) ? t1 : undefined;
        }
        if (inner.kind === SyntaxKind.Identifier) {
            const t = go.goDeclaredTypeOfIdentifier?. (inner);
            return ((t === 'string') || (t === '*string')) ? t : undefined;
        }
        const printed = go.printNode (inner, 0) ?? '';
        if (printed.includes ('\n') || hasBareAddCall (printed)) { return undefined; }
        const t = go.goTypeOfInitializer (inner, printed);
        return ((t === 'string') || (t === '*string')) ? t : undefined;
    };
    const strLitReadIsSafe = (go: any, ident: any): boolean => {
        if (isNilCompareRead (ident) || isMapOrSliceValueRead (ident) || isThisCallArg (ident, SAFE_STR_PTR_CALLEES) || isSafeAnyCopyVarRead (go, ident)) { return true; }
        let cur = ident;
        while (cur.parent?.kind === SyntaxKind.ParenthesizedExpression) { cur = cur.parent; }
        const p = cur.parent;
        if ((p?.kind === SyntaxKind.ConditionalExpression) && ((p.whenTrue === cur) || (p.whenFalse === cur))) {
            const other = (p.whenTrue === cur) ? p.whenFalse : p.whenTrue;
            const prop = p.parent;
            if ((prop?.kind === SyntaxKind.PropertyAssignment) && (prop.initializer === p) && (stringWriteKind (go, other) === '*string')) { return true; }
        }
        return false;
    };
    const hasTmpClash = (go: any, scope: any, base: string): boolean => {
        const spelled = new RegExp ('^' + base + '\\d*$');
        return Boolean (go.hasNodeWhere?. (scope, (n: any) => (n.kind === SyntaxKind.Identifier) && spelled.test (n.text)));
    };
    const coBuiltEqualLength = (go: any, scope: any, listDecl: any, peerDecl: any, loop: any): boolean => {
        if ((listDecl?.kind !== SyntaxKind.VariableDeclaration) || (peerDecl?.kind !== SyntaxKind.VariableDeclaration)) { return false; }
        if ((go.goEnclosingFunction (listDecl) !== scope) || (go.goEnclosingFunction (peerDecl) !== scope)) { return false; }
        const isEmptyArr = (d: any) => {
            const init = unwrapParens (d.initializer);
            return (init?.kind === SyntaxKind.ArrayLiteralExpression) && (init.elements.length === 0);
        };
        if (!isEmptyArr (listDecl) || !isEmptyArr (peerDecl)) { return false; }
        const listStmt = listDecl.parent?.parent;
        const peerStmt = peerDecl.parent?.parent;
        const block = listStmt?.parent;
        if ((block?.kind !== SyntaxKind.Block) || (peerStmt?.parent !== block) || (loop.parent !== block)) { return false; }
        const listName = listDecl.name?.text;
        const peerName = peerDecl.name?.text;
        if ((typeof listName !== 'string') || (typeof peerName !== 'string') || (listName === peerName)) { return false; }
        const stmts = block.statements;
        const loopIdx = stmts.indexOf (loop);
        if (loopIdx < 0) { return false; }
        const listWrites = go.goNameWriteSites (scope, listName, listDecl);
        const peerWrites = go.goNameWriteSites (scope, peerName, peerDecl);
        if ((listWrites.length !== 1) || (peerWrites.length !== 1)) { return false; }
        const isPushInBlock = (w: any, bodyBlock: any) => {
            const prop = w.parent;
            const call = prop?.parent;
            const stmt = call?.parent;
            return (prop?.kind === SyntaxKind.PropertyAccessExpression) && (prop.expression === w) && (prop.name?.text === 'push')
                && (call?.kind === SyntaxKind.CallExpression) && (call.expression === prop) && (call.arguments?.length === 1)
                && (stmt?.kind === SyntaxKind.ExpressionStatement) && (stmt.parent === bodyBlock);
        };
        for (let s = 0; s < loopIdx; s++) {
            const st = stmts[s];
            if ((st.kind !== SyntaxKind.ForStatement) || (st.statement?.kind !== SyntaxKind.Block)) { continue; }
            const body = st.statement;
            if (!isPushInBlock (listWrites[0], body) || !isPushInBlock (peerWrites[0], body)) { continue; }
            const bodyStmts = body.statements;
            const i1 = bodyStmts.indexOf (listWrites[0].parent.parent.parent);
            const i2 = bodyStmts.indexOf (peerWrites[0].parent.parent.parent);
            const lo = Math.min (i1, i2);
            const hi = Math.max (i1, i2);
            let clean = (lo >= 0);
            for (let k = lo; clean && (k < hi); k++) {
                if (subtreeSome (bodyStmts[k], (n: any) => (n.kind === SyntaxKind.ContinueStatement)
                    || (n.kind === SyntaxKind.BreakStatement) || (n.kind === SyntaxKind.ReturnStatement)
                    || (n.kind === SyntaxKind.ThrowStatement))) {
                    clean = false;
                }
            }
            if (clean) { return true; }
        }
        return false;
    };
    const isConstIntLitLocal = (go: any, node: any): boolean => {
        const inner = unwrapParens (node);
        if (inner?.kind !== SyntaxKind.Identifier) { return false; }
        const decl = go.goSymbolValueDecl?. (inner);
        if ((decl?.kind !== SyntaxKind.VariableDeclaration) || (((decl.parent?.flags ?? 0) & NodeFlags.Const) === 0)) { return false; }
        let init = unwrapParens (decl.initializer);
        if ((init?.kind === SyntaxKind.PrefixUnaryExpression) && (init.operator === SyntaxKind.MinusToken)) { init = init.operand; }
        return (init?.kind === SyntaxKind.NumericLiteral) && /^\d+$/.test (String (init.text ?? ''));
    };
    const isMapArm = (go: any, node: any): boolean => {
        const inner = unwrapTypeExpr (node);
        if (inner === undefined) { return false; }
        if (inner.kind === SyntaxKind.ObjectLiteralExpression) { return true; }
        if (inner.kind === SyntaxKind.Identifier) {
            return (go.goDeclaredTypeOfIdentifier?. (inner) === 'map[string]any')
                || (go.goSafeDictMapLocal?. (go.goDeclarationOfIdentifier?. (inner)) === 'map[string]any')
                || (go.goIndexableTypeOf?. (inner, inner.text) === 'map[string]any');
        }
        if (inner.kind === SyntaxKind.CallExpression) {
            const callee = inner.expression;
            return (callee?.kind === SyntaxKind.PropertyAccessExpression) && (callee.expression?.kind === SyntaxKind.ThisKeyword)
                && ((callee.name?.text === 'extend') || (callee.name?.text === 'deepExtend'));
        }
        return false;
    };

    const strLitPtrDecls = new WeakMap<any, string> ();
    const condNodeOverride = new Map<any, any> ();
    const condTextOverride = new Map<any, string> ();

    h144g02Wrap (goTranspiler, 'printConditionalExpression', function (this: any, prev, node, identation) {
        if (condTextOverride.has (node)) { return this.getIden (identation) + condTextOverride.get (node); }
        if (condNodeOverride.has (node)) { return this.printNode (condNodeOverride.get (node), identation); }
        return prev.call (this, node, identation);
    });

    // R1: `k in m` proves `*string` key `k` is non-nil in the `then` branch
    h144g02Wrap (goTranspiler, 'goConditionProvesNonNil', function (this: any, prev, condition, ident) {
        if (prev.call (this, condition, ident)) { return true; }
        const inner = this.goUnwrapParenthesizedNode (condition);
        return (inner?.kind === SyntaxKind.BinaryExpression) && (inner.operatorToken?.kind === SyntaxKind.InKeyword)
            && this.goIsSameSymbol (inner.left, ident);
    });

    // R2: Co-built equal-length `[]` locals prove `list[i]` in-bounds inside `for (i = 0; i < peer.length; i++)`
    h144g02Wrap (goTranspiler, 'goBoundedLoopListRead', function (this: any, prev, node) {
        if (prev.call (this, node)) { return true; }
        const list: any = node?.expression;
        const key: any = node?.argumentExpression;
        if ((list?.kind !== SyntaxKind.Identifier) || (key?.kind !== SyntaxKind.Identifier) || (list.text === key.text)) { return false; }
        if (isTestSource (node)) { return false; }
        const checker: any = this.checkerOrUndefined?. ();
        if (checker === undefined) { return false; }
        const keyDecl: any = this.goSymbolValueDecl?. (key);
        const keyList: any = keyDecl?.parent;
        const loop: any = keyList?.parent;
        if ((keyDecl?.kind !== SyntaxKind.VariableDeclaration) || (keyList?.kind !== SyntaxKind.VariableDeclarationList)
            || (keyList.declarations?.length !== 1) || (loop?.kind !== SyntaxKind.ForStatement) || (loop.initializer !== keyList)
            || (keyDecl.initializer?.kind !== SyntaxKind.NumericLiteral) || (`${keyDecl.initializer.text}` !== '0')) { return false; }
        const step: any = loop.incrementor;
        if (!(((step?.kind === SyntaxKind.PostfixUnaryExpression) || (step?.kind === SyntaxKind.PrefixUnaryExpression))
            && (step.operator === SyntaxKind.PlusPlusToken) && (step.operand?.kind === SyntaxKind.Identifier) && (step.operand.text === key.text))) { return false; }
        let inBody = false;
        for (let up: any = node.parent; up !== undefined; up = up.parent) {
            if (up === loop.statement) { inBody = true; break; }
            if (FUNCTION_LIKE_KINDS.has (up.kind) || (up === loop)) { break; }
        }
        if (!inBody) { return false; }
        const cond: any = loop.condition;
        if ((cond?.kind !== SyntaxKind.BinaryExpression) || (cond.operatorToken.kind !== SyntaxKind.LessThanToken)
            || (cond.left?.kind !== SyntaxKind.Identifier) || (cond.left.text !== key.text)) { return false; }
        const bound: any = cond.right;
        if ((bound?.kind !== SyntaxKind.PropertyAccessExpression) || (bound.name?.text !== 'length')
            || (bound.expression?.kind !== SyntaxKind.Identifier) || (bound.expression.text === list.text)) { return false; }
        const scope: any = this.goEnclosingFunction?. (node);
        if ((scope === undefined) || (this.goNameWriteSites (loop.statement, key.text).length > 0)) { return false; }
        const listDecl = this.goSymbolValueDecl?. (list);
        const peerDecl = this.goSymbolValueDecl?. (bound.expression);
        return coBuiltEqualLength (this, scope, listDecl, peerDecl, loop);
    });

    // R10: Tuple pointer slot reads in object literal properties when nil-guarded or non-nil const-int-defaulted
    h144g02Wrap (goTranspiler, 'goTuplePointerSlotReadAdmissible', function (this: any, prev, ident, allowStore: boolean, goType?: string) {
        if (prev.call (this, ident, allowStore, goType)) { return true; }
        let current: any = ident;
        let parent: any = ident?.parent;
        while (parent?.kind === SyntaxKind.ParenthesizedExpression) { current = parent; parent = parent.parent; }
        if ((parent?.kind === SyntaxKind.PropertyAssignment) && (parent.initializer === current)) {
            if (this.goTuplePointerSlotNilProven (ident) || this.goHasExitingNilGuard (ident)) { return true; }
            if (goType === '*int64') {
                const decl = this.goSymbolValueDecl?. (ident);
                const call = decl?.parent?.parent?.initializer;
                if ((decl?.kind === SyntaxKind.BindingElement) && (call?.kind === SyntaxKind.CallExpression)
                    && (call.expression?.name?.text === 'handleOptionIntegerAndParams') && isConstIntLitLocal (this, call.arguments?.[3])) {
                    return true;
                }
            }
        }
        return false;
    });

    h144g02Wrap (goTranspiler, 'goTuplePointerSlotLocalStoreRead', function (this: any, prev, node) {
        if (prev.call (this, node)) { return true; }
        if ((node?.kind === SyntaxKind.Identifier) && (node.parent?.kind === SyntaxKind.PropertyAssignment) && (node.parent.initializer === node)) {
            const decl = this.goSymbolValueDecl?. (node);
            if ((decl?.kind === SyntaxKind.BindingElement) && (this.goTuplePointerSlotOfBinding (decl) !== undefined)
                && (this.goTuplePointerSlotNilProven (node) || this.goHasExitingNilGuard (node))) {
                return true;
            }
        }
        return false;
    });

    // R9: String-literal-initialized Str locals written with *string values type as *string
    h144g02Wrap (goTranspiler, 'goDeclaredTypeOfIdentifier', function (this: any, prev, node) {
        const known = prev.call (this, node);
        if ((known !== undefined) || (node?.kind !== SyntaxKind.Identifier)) { return known; }
        const decl = paramDeclOf (this, node);
        if ((decl !== undefined) && strLitPtrDecls.has (decl)) { return '*string'; }
        return undefined;
    });

    h144g02Wrap (goTranspiler, 'printVariableDeclarationList', function (this: any, prev, node, identation) {
        const printed = prev.call (this, node, identation);
        if ((typeof printed !== 'string') || (node?.declarations?.length !== 1) || (node.parent?.kind !== SyntaxKind.VariableStatement)) { return printed; }
        const decl = node.declarations[0];
        if ((decl?.name?.kind !== SyntaxKind.Identifier) || (GUARD_NAMES.indexOf (decl.name.text) >= 0) || isTestSource (decl)) { return printed; }
        const init = unwrapParens (decl.initializer);
        if ((init?.kind !== SyntaxKind.StringLiteral) && (init?.kind !== SyntaxKind.NoSubstitutionTemplateLiteral)) { return printed; }
        const name = this.printNode (decl.name, 0);
        const m = new RegExp ('^([ \\t]*)var ' + name + ' any = ("(?:[^"\\\\]|\\\\.)*")$').exec (printed);
        if (m === null) { return printed; }
        const scope = this.goEnclosingFunction?. (decl);
        if ((scope === undefined) || this.goTypeNameIsShadowed?. (scope, '*string')) { return printed; }
        const occ = collectOccurrences (this, scope, decl);
        if ((occ === undefined) || (occ.writes.length === 0) || !occ.writes.every ((w: any) => w.parent?.kind === SyntaxKind.ExpressionStatement)) { return printed; }
        const kinds = occ.writes.map ((w: any) => stringWriteKind (this, w.right));
        if (!kinds.every ((k: any) => (k === '*string') || (k === 'nil')) || !kinds.some ((k: any) => k === '*string')) { return printed; }
        if (!occ.reads.every ((r: any) => strLitReadIsSafe (this, r))) { return printed; }
        const outerScope = this.goOutermostFunction?. (decl) ?? scope;
        if (hasTmpClash (this, outerScope, name + 'Str')) { return printed; }
        const tmp = this.goNumberedLocalName (init, name + 'Str');
        if (tmp === undefined) { return printed; }
        strLitPtrDecls.set (decl, name);
        return m[1] + tmp + ' := ' + m[2] + '\n' + m[1] + 'var ' + name + ' *string = &' + tmp;
    });

    // R3: `xs.push([ row[K1], row[K2] ])` with guarded slice reads -> typed `[]any` row + `if len(row) > K`
    h144g02Wrap (goTranspiler, 'printExpressionStatement', function (this: any, prev, node, identation) {
        const printed = prev.call (this, node, identation);
        if ((typeof printed !== 'string') || !printed.includes ('func() any {\n')) { return printed; }
        const expr = node?.expression;
        if ((expr?.kind !== SyntaxKind.CallExpression) || (expr.arguments?.length !== 1)) { return printed; }
        const callee = expr.expression;
        if ((callee?.kind !== SyntaxKind.PropertyAccessExpression) || (callee.name?.text !== 'push') || (callee.expression?.kind !== SyntaxKind.Identifier)) { return printed; }
        const arrLit = unwrapParens (expr.arguments[0]);
        if ((arrLit?.kind !== SyntaxKind.ArrayLiteralExpression) || (arrLit.elements.length === 0)) { return printed; }
        const xsName = this.printNode (callee.expression, 0).trim ();
        const iden = this.getIden (identation);
        const prefix = iden + xsName + ' = append(' + xsName + ', []any{';
        if (!printed.startsWith (prefix) || !printed.trimEnd ().endsWith ('})')) { return printed; }
        const initSlots: string[] = [];
        const guards: { idx: number, row: string, k: number }[] = [];
        let firstRow = 'entry';
        for (let i = 0; i < arrLit.elements.length; i++) {
            const el = unwrapParens (arrLit.elements[i]);
            const elText = this.printNode (el, 0).trim ();
            if ((el?.kind === SyntaxKind.ElementAccessExpression) && (el.expression?.kind === SyntaxKind.Identifier)
                && (el.argumentExpression?.kind === SyntaxKind.NumericLiteral) && /^\d+$/.test (String (el.argumentExpression.text ?? ''))
                && elText.startsWith ('func() any {\n')) {
                const rowName = this.printNode (el.expression, 0).trim ();
                const k = Number (el.argumentExpression.text);
                const guardRe = new RegExp ('^func\\(\\) any \\{\\n\\s*if ' + k + ' >= 0 && ' + k + ' < len\\(' + rowName + '\\) \\{\\n\\s*return ' + rowName + '\\[' + k + '\\]\\n\\s*\\}\\n\\s*return nil\\n\\s*\\}\\(\\)$');
                if (!guardRe.test (elText)) { return printed; }
                if (guards.length === 0) { firstRow = rowName; }
                guards.push ({ idx: i, row: rowName, k });
                initSlots.push ('nil');
            } else if (!elText.includes ('func()') && !elText.includes ('\n')) {
                initSlots.push (elText);
            } else {
                return printed;
            }
        }
        if (guards.length === 0) { return printed; }
        const rowVar = this.goNumberedLocalName (node, firstRow + 'Row');
        if (rowVar === undefined) { return printed; }
        const out: string[] = [ iden + 'var ' + rowVar + ' []any = []any{' + initSlots.join (', ') + '}' ];
        for (const g of guards) {
            out.push (iden + 'if len(' + g.row + ') > ' + g.k + ' {');
            out.push (iden + '\t' + rowVar + '[' + g.idx + '] = ' + g.row + '[' + g.k + ']');
            out.push (iden + '}');
        }
        out.push (iden + xsName + ' = append(' + xsName + ', ' + rowVar + ')');
        return out.join ('\n');
    });

    // R5, R7, R8: Nested object-literal ternary hoist + typed map[string]any / *string ternary call arg hoist
    h144g02Wrap (goTranspiler, 'printVariableStatement', function (this: any, prev, node, identation) {
        const base = prev.call (this, node, identation);
        const parentKind = node?.parent?.kind;
        const decls = node?.declarationList?.declarations ?? [];
        if ((typeof base !== 'string') || !base.includes ('func() any {') || (decls.length !== 1)
            || (decls[0].name?.kind !== SyntaxKind.Identifier)
            || ((parentKind !== SyntaxKind.Block) && (parentKind !== SyntaxKind.CaseClause) && (parentKind !== SyntaxKind.DefaultClause))) {
            return base;
        }
        const init = unwrapTypeExpr (decls[0].initializer);
        const iden = this.getIden (identation);

        if ((init?.kind === SyntaxKind.ObjectLiteralExpression) && !isBusy (this)) {
            for (let pi = 0; pi < init.properties.length; pi++) {
                const p: any = init.properties[pi];
                if (p.kind !== SyntaxKind.PropertyAssignment) { break; }
                const val = unwrapTypeExpr (p.initializer);
                if (val?.kind === SyntaxKind.ObjectLiteralExpression) {
                    const entries = ternEntriesOf (val);
                    if (entries.length > 0) {
                        const subName = 'literal' + this.getLineBasedSuffix (val);
                        const prevLevel = this.goStatementLevel;
                        let reduced = '';
                        let stmt = '';
                        try {
                            this.h28g23Skip.set (val, new Set (entries));
                            this.goStatementLevel = identation;
                            reduced = this.printNode (val, 0).trim ();
                            this.goStatementLevel = prevLevel;
                            this.h28g23Skip.clear ();
                            this.h29g19Name.set (val, subName);
                            stmt = prev.call (this, node, identation);
                        } finally {
                            this.h28g23Skip.clear ();
                            this.h29g19Name.clear ();
                            this.goStatementLevel = prevLevel;
                        }
                        const stores = ternStoresOf (this, subName, entries, identation);
                        if ((stores !== undefined) && reduced.startsWith ('map[string]any{')
                            && (blobCount (stmt) === blobCount (base) - entries.length) && !base.includes (subName)) {
                            const lead = stmt.match (/^\s*/)[0];
                            const comments = lead.endsWith (iden) ? lead.substring (0, lead.length - iden.length) : '';
                            const body = lead.endsWith (iden) ? iden + stmt.substring (lead.length) : stmt;
                            return comments + iden + 'var ' + subName + ' map[string]any = ' + reduced + '\n' + stores.join ('\n') + '\n' + body;
                        }
                    }
                }
                if (!pureRead (val)) { break; }
            }
        }

        if ((init?.kind === SyntaxKind.CallExpression) && (init.expression?.kind === SyntaxKind.PropertyAccessExpression)
            && (init.expression.expression?.kind === SyntaxKind.ThisKeyword)) {
            const calleeName = init.expression.name?.text;
            for (let ai = 0; ai < init.arguments.length; ai++) {
                const arg = unwrapTypeExpr (init.arguments[ai]);
                if (arg?.kind === SyntaxKind.ConditionalExpression) {
                    const condStr = this.goStripControlClauseParens (this.goWithExprDepth (1, () => this.printCondition (arg.condition, 0)));
                    if (condStr.includes ('\n')) { break; }
                    let goType: string | undefined = undefined;
                    let trueArm: string | undefined = undefined;
                    let falseArm: string | undefined = undefined;
                    if (isMapArm (this, arg.whenTrue) && isMapArm (this, arg.whenFalse)) {
                        goType = 'map[string]any';
                        const prevLevel = this.goStatementLevel;
                        this.goStatementLevel = identation + 1;
                        try {
                            trueArm = this.printNode (unwrapTypeExpr (arg.whenTrue), 0).trim ();
                            falseArm = this.printNode (unwrapTypeExpr (arg.whenFalse), 0).trim ();
                        } finally {
                            this.goStatementLevel = prevLevel;
                        }
                    } else if ((calleeName === 'safeMarket') && (ai === 0)) {
                        const wt = unwrapTypeExpr (arg.whenTrue);
                        const wf = unwrapTypeExpr (arg.whenFalse);
                        if ((wt?.kind === SyntaxKind.Identifier) && (this.goDeclaredTypeOfIdentifier?. (wt) === '*string') && isNilLit (wf)) {
                            goType = '*string';
                            trueArm = this.printNode (wt, 0).trim ();
                            falseArm = 'nil';
                        } else if ((wf?.kind === SyntaxKind.Identifier) && (this.goDeclaredTypeOfIdentifier?. (wf) === '*string') && isNilLit (wt)) {
                            goType = '*string';
                            trueArm = 'nil';
                            falseArm = this.printNode (wf, 0).trim ();
                        }
                    }
                    if ((goType !== undefined) && (trueArm !== undefined) && (falseArm !== undefined)
                        && !trueArm.includes ('func()') && !falseArm.includes ('func()')) {
                        const tmp = this.goNumberedLocalName (arg, 'branchValue');
                        if (tmp !== undefined) {
                            let stmt = '';
                            condTextOverride.set (arg, tmp);
                            try {
                                stmt = prev.call (this, node, identation);
                            } finally {
                                condTextOverride.delete (arg);
                            }
                            if (blobCount (stmt) === blobCount (base) - 1) {
                                const hoistLines = [ iden + 'var ' + tmp + ' ' + goType ];
                                if (falseArm === 'nil') {
                                    hoistLines.push (iden + 'if ' + condStr + ' {', iden + '\t' + tmp + ' = ' + trueArm, iden + '}');
                                } else if (trueArm === 'nil') {
                                    hoistLines.push (iden + 'if !(' + condStr + ') {', iden + '\t' + tmp + ' = ' + falseArm, iden + '}');
                                } else {
                                    hoistLines.push (iden + 'if ' + condStr + ' {', iden + '\t' + tmp + ' = ' + trueArm, iden + '} else {', iden + '\t' + tmp + ' = ' + falseArm, iden + '}');
                                }
                                const lead = stmt.match (/^\s*/)[0];
                                const comments = lead.endsWith (iden) ? lead.substring (0, lead.length - iden.length) : '';
                                const body = lead.endsWith (iden) ? iden + stmt.substring (lead.length) : stmt;
                                return comments + hoistLines.join ('\n') + '\n' + body;
                            }
                        }
                    }
                }
                if (!pureRead (arg)) { break; }
            }
        }

        return base;
    });

    // R4 & R6: `h30g02`-hoisted return literal ternary extraction + pure-ternary return call split
    h144g02Wrap (goTranspiler, 'printReturnStatement', function (this: any, prev, node, identation) {
        const base = prev.call (this, node, identation);
        if ((typeof base !== 'string') || !base.includes ('func() any {')) { return base; }
        const iden = this.getIden (identation);

        if (!isBusy (this)) {
            const literal = stmtLiteral (node);
            const ternEntries = (literal === undefined) ? [] : ternEntriesOf (literal);
            if (ternEntries.length > 0) {
                const name = 'literal' + this.getLineBasedSuffix (literal);
                if (base.includes ('var ' + name + ' map[string]any = map[string]any{')) {
                    let printed = '';
                    this.h28g23Skip.set (literal, new Set (ternEntries));
                    try {
                        printed = prev.call (this, node, identation);
                    } finally {
                        this.h28g23Skip.clear ();
                    }
                    const stores = ternStoresOf (this, name, ternEntries, identation);
                    const retMarker = '\n' + iden + 'return ';
                    const retAt = printed.lastIndexOf (retMarker);
                    if ((stores !== undefined) && (retAt >= 0) && (blobCount (printed) === blobCount (base) - ternEntries.length)) {
                        return printed.substring (0, retAt) + '\n' + stores.join ('\n') + printed.substring (retAt);
                    }
                }
            }
        }

        const expr = unwrapTypeExpr (node?.expression);
        if ((expr?.kind === SyntaxKind.CallExpression) && (condNodeOverride.size === 0)) {
            const condArgs = expr.arguments.map ((a: any) => unwrapTypeExpr (a)).filter ((a: any) => a?.kind === SyntaxKind.ConditionalExpression);
            if (condArgs.length === 1) {
                const c = condArgs[0];
                if ([ c.condition, c.whenTrue, c.whenFalse ].every ((k: any) => pureRead (k))) {
                    const condStr = this.goStripControlClauseParens (this.goWithExprDepth (1, () => this.printCondition (c.condition, 0)));
                    if (!condStr.includes ('\n')) {
                        let trueBranch = '';
                        let falseBranch = '';
                        try {
                            condNodeOverride.set (c, c.whenTrue);
                            trueBranch = prev.call (this, node, identation + 1).replace (/^\n+/, '').trimEnd ();
                            condNodeOverride.set (c, c.whenFalse);
                            falseBranch = prev.call (this, node, identation + 1).replace (/^\n+/, '').trimEnd ();
                        } finally {
                            condNodeOverride.delete (c);
                        }
                        if (!trueBranch.includes ('func() any {') && !falseBranch.includes ('func() any {')) {
                            return '\n' + iden + 'if ' + condStr + ' {\n' + trueBranch + '\n' + iden + '} else {\n' + falseBranch + '\n' + iden + '}';
                        }
                    }
                }
            }
        }

        return base;
    });

    // R11: Eliminate single-use `x := func() any { if xPtr != nil { return *xPtr }; return nil }()` before `return []any{x, p}` or `var y any = x`
    const foldBlockPairs = (go: any, scope: any, block: any, text: string): string => {
        if (!Array.isArray (block?.statements) || !text.includes (' := func() any {\n')) { return text; }
        const stmts = block.statements;
        let out = text;
        const esc = (s: string) => s.replace (/[.*+?^${}()|[\]\\]/g, '\\$&');
        for (let i = 0; i + 1 < stmts.length; i++) {
            const st = stmts[i];
            const next = stmts[i + 1];
            if ((st.kind !== SyntaxKind.VariableStatement) || (st.declarationList?.declarations?.length !== 1)) { continue; }
            const decl = st.declarationList.declarations[0];
            if ((decl.name?.kind !== SyntaxKind.ArrayBindingPattern) || (decl.name.elements.length !== 2)) { continue; }
            const el0 = decl.name.elements[0];
            const el1 = decl.name.elements[1];
            if ((el0?.name?.kind !== SyntaxKind.Identifier) || (el1?.name?.kind !== SyntaxKind.Identifier)) { continue; }
            const xName = go.printNode (el0.name, 0).trim ();
            const pName = go.printNode (el1.name, 0).trim ();
            const uses = go.goScopeIdents (scope, el0.name.text);
            if (uses.length !== 2) { continue; }
            const readIdent = (uses[0] === el0.name) ? uses[1] : uses[0];
            if ((readIdent.pos < next.pos) || (readIdent.end > next.end)) { continue; }
            if ((next.kind === SyntaxKind.ReturnStatement) && (next.expression?.kind === SyntaxKind.ArrayLiteralExpression)
                && (next.expression.elements.length === 2) && (next.expression.elements[0] === readIdent)
                && (next.expression.elements[1]?.kind === SyntaxKind.Identifier) && (next.expression.elements[1].text === el1.name.text)) {
                const rx = new RegExp ('(^|\\n)([ \\t]*)var (\\w+) \\*bool = nil\\n\\2\\3, ' + esc (pName) + ' := ([^\\n]+)\\n\\2' + esc (xName) + ' := func\\(\\) any \\{\\n\\2\\tif \\3 != nil \\{\\n\\2\\t\\treturn \\*\\3\\n\\2\\t\\}\\n\\2\\treturn nil\\n\\2\\}\\(\\)\\n\\2return \\[\\]any\\{' + esc (xName) + ', ' + esc (pName) + '\\}');
                out = out.replace (rx, '$1$2$3, ' + pName + ' := $4\n$2if $3 != nil {\n$2\treturn []any{*$3, ' + pName + '}\n$2}\n$2return []any{nil, ' + pName + '}');
            }
            if ((next.kind === SyntaxKind.VariableStatement) && (next.declarationList?.declarations?.length === 1)) {
                const nd = next.declarationList.declarations[0];
                if ((nd.name?.kind === SyntaxKind.Identifier) && (nd.initializer === readIdent)) {
                    const yName = go.printNode (nd.name, 0).trim ();
                    const rx = new RegExp ('(^|\\n)([ \\t]*)var (\\w+) \\*bool = nil\\n\\2\\3, ' + esc (pName) + ' := ([^\\n]+)\\n\\2' + esc (xName) + ' := func\\(\\) any \\{\\n\\2\\tif \\3 != nil \\{\\n\\2\\t\\treturn \\*\\3\\n\\2\\t\\}\\n\\2\\treturn nil\\n\\2\\}\\(\\)\\n\\2var ' + esc (yName) + ' any = ' + esc (xName));
                    out = out.replace (rx, '$1$2$3, ' + pName + ' := $4\n$2var ' + yName + ' any = nil\n$2if $3 != nil {\n$2\t' + yName + ' = *$3\n$2}');
                }
            }
        }
        return out;
    };
    h144g02Wrap (goTranspiler, 'printFunctionBody', function (this: any, prev, node, identation, isAsync) {
        const base = prev.call (this, node, identation, isAsync);
        if ((typeof base !== 'string') || !base.includes (' := func() any {\n') || (node?.body === undefined)) { return base; }
        return foldBlockPairs (this, node, node.body, base);
    });
    h144g02Wrap (goTranspiler, 'printBlock', function (this: any, prev, node, identation, chainBlock = false) {
        const base = prev.call (this, node, identation, chainBlock);
        if ((typeof base !== 'string') || !base.includes (' := func() any {\n')) { return base; }
        const scope = this.goEnclosingFunction?. (node);
        return (scope === undefined) ? base : foldBlockPairs (this, scope, node, base);
    });
}

// ---- H144-G05: Go untyped Sum, SubscriptionSafe, SafeValue, SafeDict & SafeList locals ----

const H144G05_MAP_TYPE = 'map[string]any';
const H144G05_LIST_TYPE = '[]any';
const H144G05_BASE_MAP_FIELDS = new Set([
    'Options', 'Balance', 'Markets', 'Markets_by_id', 'Currencies', 'Currencies_by_id',
    'Outcomes', 'Outcomes_by_id', 'Exceptions', 'Urls', 'UrlsApi', 'Fees', 'Has', 'Api',
    'Timeframes', 'Features', 'Limits', 'Precision', 'Status', 'HttpExceptions', 'UserAgents', 'RequiredCredentials',
]);
const H144G05_INT_CALLEES = new Set([
    'milliseconds', 'seconds', 'parseToInt', 'parseTimeframe',
    'safeInteger', 'safeInteger2', 'safeIntegerN', 'safeIntegerProduct', 'safeIntegerProduct2', 'safeIntegerProductN',
    'safeTimestamp', 'safeTimestamp2', 'safeTimestampN', 'randNumber',
]);

function h144g05InstallOnce (target: any, flag: string): boolean {
    if (target[flag]) { return false; }
    target[flag] = true;
    return true;
}

function h144g05InstAround (target: any, method: string, wrapper: (this: any, prev: any, ...args: any[]) => any): void {
    const prev = target[method];
    target[method] = function (this: any, ...args: any[]) {
        return wrapper.call(this, prev, ...args);
    };
}

function h144g05Unwrap (node: any): any {
    let cur = node;
    while (cur !== undefined) {
        if ((cur.kind === SyntaxKind.ParenthesizedExpression) || (cur.kind === SyntaxKind.AsExpression)
            || (cur.kind === SyntaxKind.NonNullExpression) || (cur.kind === SyntaxKind.TypeAssertionExpression)) {
            cur = cur.expression;
            continue;
        }
        break;
    }
    return cur;
}

function h144g05IsIdent (node: any): boolean {
    return (node?.kind === SyntaxKind.Identifier) && (typeof node.text === 'string');
}

function h144g05IsNil (node: any): boolean {
    const u = h144g05Unwrap(node);
    return (u?.kind === SyntaxKind.NullKeyword) || ((u?.kind === SyntaxKind.Identifier) && (u.text === 'undefined'));
}

function h144g05IsThisCall (node: any): boolean {
    return (node?.kind === SyntaxKind.CallExpression) && (node.expression?.kind === SyntaxKind.PropertyAccessExpression)
        && (node.expression.expression?.kind === SyntaxKind.ThisKeyword);
}

function h144g05IsEmptyObjLit (node: any): boolean {
    const u = h144g05Unwrap(node);
    return (u?.kind === SyntaxKind.ObjectLiteralExpression) && ((u.properties?.length ?? 0) === 0);
}

function h144g05IsEmptyArrLit (node: any): boolean {
    const u = h144g05Unwrap(node);
    return (u?.kind === SyntaxKind.ArrayLiteralExpression) && ((u.elements?.length ?? 0) === 0);
}

function h144g05IsFuncLike (node: any): boolean {
    const k = node?.kind;
    return (k === SyntaxKind.FunctionDeclaration) || (k === SyntaxKind.MethodDeclaration)
        || (k === SyntaxKind.FunctionExpression) || (k === SyntaxKind.ArrowFunction);
}

function h144g05IsAssignOp (op: number): boolean {
    return (op === SyntaxKind.EqualsToken) || (op === SyntaxKind.PlusEqualsToken) || (op === SyntaxKind.MinusEqualsToken)
        || (op === SyntaxKind.AsteriskEqualsToken) || (op === SyntaxKind.SlashEqualsToken) || (op === SyntaxKind.PercentEqualsToken);
}

function h144g05UseRebinds (n: any): boolean {
    const p = n?.parent;
    if ((p?.kind === SyntaxKind.BinaryExpression) && (p.left === n) && h144g05IsAssignOp(p.operatorToken?.kind)) { return true; }
    return (p?.kind === SyntaxKind.PostfixUnaryExpression) || (p?.kind === SyntaxKind.PrefixUnaryExpression) || (p?.kind === SyntaxKind.DeleteExpression);
}

function h144g05IsDestructuringTarget (id: any): boolean {
    let cur = id;
    while (cur?.parent !== undefined) {
        const p = cur.parent;
        if ((p.kind === SyntaxKind.ArrayLiteralExpression) || (p.kind === SyntaxKind.ObjectLiteralExpression) || (p.kind === SyntaxKind.ShorthandPropertyAssignment)) {
            cur = p;
            continue;
        }
        if ((p.kind === SyntaxKind.BinaryExpression) && (p.left === cur) && (p.operatorToken?.kind === SyntaxKind.EqualsToken)) {
            return cur !== id;
        }
        break;
    }
    return false;
}

function h144g05IsTestSource (node: any): boolean {
    let cur = node;
    while ((cur !== undefined) && (cur.parent !== undefined)) { cur = cur.parent; }
    const fn = String(cur?.fileName ?? '').replace(/\\/g, '/');
    return /(?:^|\/)ts\/src\/test\//.test(fn);
}

function h144g05ClientIsInterfaceFrame (node: any): boolean {
    let cur = node;
    while ((cur !== undefined) && (cur.parent !== undefined)) { cur = cur.parent; }
    const fn = String(cur?.fileName ?? '').replace(/\\/g, '/');
    return /(?:^|\/)ts\/src\/(?:pro|prediction)\//.test(fn);
}

function h144g05ClientSubscriptions (go: any, node: any): any {
    const u = h144g05Unwrap(node);
    if ((u?.kind !== SyntaxKind.PropertyAccessExpression) || (u.name?.text !== 'subscriptions')) { return undefined; }
    const checker = go.checkerOrUndefined?.();
    const symbol = checker?.getSymbolAtLocation?.(u.name);
    if (symbol === undefined) {
        const flags = checker?.getTypeAtLocation?.(u.expression)?.flags ?? 0;
        return ((flags & TypeFlags.Any) !== 0) ? u : undefined;
    }
    const decl = symbol.valueDeclaration?.resolve?.() ?? symbol.valueDeclaration;
    if ((decl?.kind !== SyntaxKind.PropertyDeclaration) && (decl?.kind !== SyntaxKind.PropertySignature)) { return undefined; }
    return (decl.parent?.name?.text === 'Client') ? u : undefined;
}

function h144g05FreshName (base: string, avoidText: string, varName: string): string {
    const used = (name: string) => (name === varName) || new RegExp('\\b' + name + '\\b').test(avoidText);
    if (!used(base)) { return base; }
    for (let i = 1; i < 20; i++) {
        const cand = base + String(i);
        if (!used(cand)) { return cand; }
    }
    return base + 'Tmp';
}

function h144g05BaseMapField (go: any, node: any): string | undefined {
    const u = h144g05Unwrap(node);
    if ((u?.kind !== SyntaxKind.PropertyAccessExpression) || (u.expression?.kind !== SyntaxKind.ThisKeyword)) { return undefined; }
    const field = go.transformPropertyAccessExpressionName(u.name?.text ?? '', u.name);
    return H144G05_BASE_MAP_FIELDS.has(field) ? `this.${field}` : undefined;
}

const h144g05LocalTypeGuard = new WeakSet<any>();

function h144g05IdentType (go: any, node: any, planCache: WeakMap<any, any>): string | undefined {
    const u = h144g05Unwrap(node);
    if (!h144g05IsIdent(u)) { return undefined; }
    const symDecl = go.goSymbolValueDecl(u);
    if (symDecl !== undefined) {
        const planType = planCache.get(symDecl)?.goType;
        if (typeof planType === 'string' && (planType !== '') && (planType !== 'any')) { return planType; }
    }
    const direct = go.goDeclaredTypeOfIdentifier?.(u) ?? go.goResolvedLocalGoType?.(u) ?? go.goPrintedArgType?.(u);
    if ((typeof direct === 'string') && (direct !== '') && (direct !== 'any')) { return direct; }
    const paramDecl = go.goGetArgCalleeDeclaration?.(u);
    if (paramDecl?.kind === SyntaxKind.Parameter) {
        const pt = go.goGetArgParameterType?.(paramDecl);
        if ((typeof pt === 'string') && (pt !== '') && (pt !== 'any')) { return pt; }
    }
    if (symDecl?.kind === SyntaxKind.Parameter) {
        const pt = go.goNativeParameterType?.(symDecl) ?? go.goGetArgParameterType?.(symDecl);
        if ((typeof pt === 'string') && (pt !== '') && (pt !== 'any')) { return pt; }
    }
    if ((symDecl?.kind === SyntaxKind.VariableDeclaration) && !h144g05LocalTypeGuard.has(symDecl)) {
        h144g05LocalTypeGuard.add(symDecl);
        try {
            const lt = go.getGoLocalType?.(symDecl, '');
            if ((typeof lt === 'string') && (lt !== '') && (lt !== 'any')) { return lt; }
        } finally {
            h144g05LocalTypeGuard.delete(symDecl);
        }
    }
    return undefined;
}

function h144g05IsGuaranteedAnyIdent (go: any, node: any, planCache: WeakMap<any, any>): boolean {
    const u = h144g05Unwrap(node);
    if (!h144g05IsIdent(u)) { return false; }
    if (h144g05IdentType(go, u, planCache) !== undefined) { return false; }
    const symDecl = go.goSymbolValueDecl(u);
    if (symDecl?.kind === SyntaxKind.Parameter) {
        return (go.goNativeParameterType?.(symDecl) === undefined) && (go.goGetArgParameterType?.(symDecl) === undefined);
    }
    if ((symDecl?.kind === SyntaxKind.VariableDeclaration) && h144g05LocalHasNoMutation(go, symDecl)) {
        const init = h144g05Unwrap(symDecl.initializer);
        if ((init?.kind === SyntaxKind.ElementAccessExpression) && h144g05ExprIsProvenSlice(go, init.expression, planCache)) { return true; }
        if ((init?.kind === SyntaxKind.AwaitExpression) && h144g05IsThisCall(h144g05Unwrap(init.expression))) {
            const m = String(h144g05Unwrap(init.expression).expression.name?.text ?? '');
            if ((m === 'watch') || (m === 'watchMultiple') || (m === 'requestWs')) { return true; }
        }
    }
    return false;
}

function h144g05ExprIsProvenMap (go: any, node: any, planCache: WeakMap<any, any>): boolean {
    const u = h144g05Unwrap(node);
    if (u?.kind === SyntaxKind.ObjectLiteralExpression) { return true; }
    if (h144g05BaseMapField(go, u) !== undefined) { return true; }
    if (!h144g05IsIdent(u)) { return false; }
    const symDecl = go.goSymbolValueDecl(u);
    if ((symDecl?.kind === SyntaxKind.BindingElement) && (symDecl.parent?.kind === SyntaxKind.ArrayBindingPattern) && (go.ccxtGoTupleJoinedParams?.has(symDecl) === true)) { return true; }
    return h144g05IdentType(go, u, planCache) === H144G05_MAP_TYPE;
}

function h144g05ExprIsNeverNilMap (go: any, node: any): boolean {
    const u = h144g05Unwrap(node);
    if (u?.kind === SyntaxKind.ObjectLiteralExpression) { return true; }
    if (!h144g05IsIdent(u)) { return false; }
    const symDecl = go.goSymbolValueDecl(u);
    if ((symDecl?.kind === SyntaxKind.Parameter) && (symDecl.initializer?.kind === SyntaxKind.ObjectLiteralExpression)
        && (go.goGetArgParameterType?.(symDecl) === H144G05_MAP_TYPE)) { return true; }
    if ((symDecl?.kind === SyntaxKind.VariableDeclaration) && (((symDecl.parent?.flags ?? 0) & NodeFlags.Const) !== 0)) {
        return h144g05IsFreshMapExpr(symDecl.initializer);
    }
    return false;
}

function h144g05ExprIsProvenSlice (go: any, node: any, planCache: WeakMap<any, any>): boolean {
    const u = h144g05Unwrap(node);
    if (u?.kind === SyntaxKind.ArrayLiteralExpression) { return true; }
    if (!h144g05IsIdent(u)) { return false; }
    return h144g05IdentType(go, u, planCache) === H144G05_LIST_TYPE;
}

function h144g05KeyKind (go: any, keyNode: any, planCache?: WeakMap<any, any>): { kind: 'lit' | 'str' | 'ptr'; text: string } | undefined {
    const k = h144g05Unwrap(keyNode);
    if (k === undefined) { return undefined; }
    if ((k.kind === SyntaxKind.StringLiteral) && !String(k.text).includes('\n')) {
        return { 'kind': 'lit', 'text': JSON.stringify(k.text) };
    }
    if (h144g05IsIdent(k)) {
        const t = (planCache !== undefined) ? h144g05IdentType(go, k, planCache) : (
            go.goDeclaredTypeOfIdentifier?.(k) ?? go.goPrintedArgType?.(k)
            ?? ((go.goSymbolValueDecl(k)?.kind === SyntaxKind.Parameter) ? (go.goNativeParameterType?.(go.goSymbolValueDecl(k)) ?? go.goGetArgParameterType?.(go.goSymbolValueDecl(k))) : undefined)
        );
        const printed = go.printNode(k, 0).trim();
        if (printed.includes('\n')) { return undefined; }
        if (t === 'string') { return { 'kind': 'str', 'text': printed }; }
        if (t === '*string') { return { 'kind': 'ptr', 'text': printed }; }
    }
    return undefined;
}

function h144g05HasInOpBlob (go: any, scope: any, name: string): boolean {
    return go.hasNodeWhere(scope, (n: any) => (n.kind === SyntaxKind.BinaryExpression)
        && (n.operatorToken?.kind === SyntaxKind.InKeyword)
        && h144g05IsIdent(n.right) && (n.right.text === name)
        && ((go.goUnwrapParenthesizedNode(n.left)?.kind !== SyntaxKind.StringLiteral)
            || !go.goWsFrameInOpHasInitClause?.(n, undefined)));
}

function h144g05LocalHasNoMutation (go: any, decl: any): boolean {
    const scope = go.goEnclosingFunction(decl);
    const name = decl?.name?.text;
    if ((scope === undefined) || (typeof name !== 'string')) { return false; }
    for (const n of go.goScopeIdents(scope, name)) {
        if (n === decl.name) { continue; }
        const p = n.parent;
        if ((p?.kind === SyntaxKind.BinaryExpression) && (p.left === n) && (p.operatorToken?.kind === SyntaxKind.EqualsToken)) { return false; }
        if ((p?.kind === SyntaxKind.ElementAccessExpression) && (p.expression === n) && go.isGoElementAccessAssignmentTarget(p)) { return false; }
        if ((p?.kind === SyntaxKind.PropertyAccessExpression) && (p.expression === n) && (p.name?.text === 'push')) { return false; }
        if (h144g05IsDestructuringTarget(n)) { return false; }
    }
    return true;
}

function h144g05LoopIndexOver (go: any, index: any, sliceDecl: any, use: any): boolean {
    if (index?.kind !== SyntaxKind.Identifier) { return false; }
    const indexDecl = go.goDeclarationOfIdentifier?.(index);
    const loop = indexDecl?.parent?.parent;
    if ((loop?.kind !== SyntaxKind.ForStatement) || (loop.initializer !== indexDecl.parent)) { return false; }
    const cond = loop.condition;
    if ((cond?.kind !== SyntaxKind.BinaryExpression) || (cond.operatorToken?.kind !== SyntaxKind.LessThanToken)
        || (cond.left?.kind !== SyntaxKind.Identifier) || (go.goDeclarationOfIdentifier?.(cond.left) !== indexDecl)) { return false; }
    const r = cond.right;
    const matchesLen = (r?.kind === SyntaxKind.PropertyAccessExpression) && (r.name?.text === 'length')
        && (r.expression?.kind === SyntaxKind.Identifier) && (go.goSymbolValueDecl(r.expression) === sliceDecl);
    if (!matchesLen) { return false; }
    for (let up = use; up !== undefined; up = up.parent) {
        if (up === loop.statement) { return true; }
        if (up === loop) { return false; }
    }
    return false;
}

function h144g05TestsNil (go: any, condition: any, name: string): boolean {
    const inner = go.goUnwrapParenthesizedNode(condition);
    if (inner?.kind !== SyntaxKind.BinaryExpression) { return false; }
    const op = inner.operatorToken?.kind;
    if (op === SyntaxKind.BarBarToken) { return h144g05TestsNil(go, inner.left, name) || h144g05TestsNil(go, inner.right, name); }
    if ((op !== SyntaxKind.EqualsEqualsEqualsToken) && (op !== SyntaxKind.EqualsEqualsToken)) { return false; }
    const isName = (n: any) => h144g05IsIdent(h144g05Unwrap(n)) && (h144g05Unwrap(n).text === name);
    return (isName(inner.left) && h144g05IsNil(inner.right)) || (h144g05IsNil(inner.left) && isName(inner.right));
}

function h144g05ExitsBlock (statement: any): boolean {
    const last = (statement?.kind === SyntaxKind.Block) ? statement.statements[statement.statements.length - 1] : statement;
    return (last !== undefined) && ((last.kind === SyntaxKind.ReturnStatement) || (last.kind === SyntaxKind.ThrowStatement)
        || (last.kind === SyntaxKind.ContinueStatement) || (last.kind === SyntaxKind.BreakStatement));
}

function h144g05TestsNonNil (go: any, condition: any, name: string): boolean {
    const inner = go.goUnwrapParenthesizedNode(condition);
    if (inner?.kind !== SyntaxKind.BinaryExpression) { return false; }
    const op = inner.operatorToken?.kind;
    if (op === SyntaxKind.AmpersandAmpersandToken) { return h144g05TestsNonNil(go, inner.left, name) || h144g05TestsNonNil(go, inner.right, name); }
    if ((op !== SyntaxKind.ExclamationEqualsEqualsToken) && (op !== SyntaxKind.ExclamationEqualsToken)) { return false; }
    const isName = (n: any) => h144g05IsIdent(h144g05Unwrap(n)) && (h144g05Unwrap(n).text === name);
    return (isName(inner.left) && h144g05IsNil(inner.right)) || (h144g05IsNil(inner.left) && isName(inner.right));
}

function h144g05IsSafeStringOf (node: any, targetName: string): boolean {
    const u = h144g05Unwrap(node);
    if (!h144g05IsThisCall(u)) { return false; }
    const m = String(u.expression.name?.text ?? '');
    const argc = u.arguments?.length ?? 0;
    if (((m === 'safeString') && (argc === 2)) || ((m === 'safeString2') && (argc === 3)) || ((m === 'safeStringLower') && (argc === 2)) || ((m === 'safeStringUpper') && (argc === 2))) {
        const a0 = h144g05Unwrap(u.arguments[0]);
        return h144g05IsIdent(a0) && (a0.text === targetName);
    }
    return false;
}

function h144g05CondProvesSafeStringNonNil (go: any, condition: any, targetName: string, planCache?: WeakMap<any, any>): boolean {
    const inner = go.goUnwrapParenthesizedNode(condition);
    if (inner?.kind !== SyntaxKind.BinaryExpression) { return false; }
    const op = inner.operatorToken?.kind;
    if (op === SyntaxKind.AmpersandAmpersandToken) {
        return h144g05CondProvesSafeStringNonNil(go, inner.left, targetName, planCache)
            || h144g05CondProvesSafeStringNonNil(go, inner.right, targetName, planCache);
    }
    const isSafeLocal = (n: any): boolean => {
        const u = h144g05Unwrap(n);
        if (!h144g05IsIdent(u)) { return false; }
        const d = go.goSymbolValueDecl(u);
        return (d?.kind === SyntaxKind.VariableDeclaration) && h144g05LocalHasNoMutation(go, d) && h144g05IsSafeStringOf(d.initializer, targetName);
    };
    const isNonNilStringExpr = (n: any): boolean => {
        const u = h144g05Unwrap(n);
        if (u?.kind === SyntaxKind.StringLiteral) { return true; }
        if (h144g05IsIdent(u)) {
            const t = (planCache !== undefined) ? h144g05IdentType(go, u, planCache) : (
                go.goDeclaredTypeOfIdentifier?.(u) ?? go.goPrintedArgType?.(u)
                ?? ((go.goSymbolValueDecl(u)?.kind === SyntaxKind.Parameter) ? (go.goNativeParameterType?.(go.goSymbolValueDecl(u)) ?? go.goGetArgParameterType?.(go.goSymbolValueDecl(u))) : undefined)
            );
            return t === 'string';
        }
        return false;
    };
    if ((op === SyntaxKind.ExclamationEqualsEqualsToken) || (op === SyntaxKind.ExclamationEqualsToken)) {
        return (isSafeLocal(inner.left) && h144g05IsNil(inner.right)) || (h144g05IsNil(inner.left) && isSafeLocal(inner.right));
    }
    if ((op === SyntaxKind.EqualsEqualsEqualsToken) || (op === SyntaxKind.EqualsEqualsToken)) {
        return (isSafeLocal(inner.left) && isNonNilStringExpr(inner.right)) || (isNonNilStringExpr(inner.left) && isSafeLocal(inner.right));
    }
    return false;
}

function h144g05GuardedNonNil (go: any, use: any, name: string, planCache?: WeakMap<any, any>): boolean {
    const scope = go.goEnclosingFunction(use);
    const targetUnmutated = (scope !== undefined) && !go.goScopeIdents(scope, name).some((n: any) => {
        const p = n.parent;
        return (p?.kind === SyntaxKind.BinaryExpression) && (p.left === n) && (p.operatorToken?.kind === SyntaxKind.EqualsToken);
    });
    for (let child = use, cur = use.parent; cur !== undefined; child = cur, cur = cur.parent) {
        if ((cur.kind === SyntaxKind.IfStatement) && (cur.elseStatement === child) && h144g05TestsNil(go, cur.expression, name)) { return true; }
        if ((cur.kind === SyntaxKind.IfStatement) && (cur.thenStatement === child) && h144g05TestsNonNil(go, cur.expression, name)) {
            const writesInside = go.hasNodeWhere(cur.thenStatement, (n: any) => (n.kind === SyntaxKind.BinaryExpression)
                && (n.operatorToken?.kind === SyntaxKind.EqualsToken) && h144g05IsIdent(n.left) && (n.left.text === name));
            if (!writesInside) { return true; }
        }
        if (targetUnmutated && (cur.kind === SyntaxKind.IfStatement) && (cur.thenStatement === child)
            && h144g05CondProvesSafeStringNonNil(go, cur.expression, name, planCache)) {
            return true;
        }
        if ((cur.kind === SyntaxKind.Block) || (cur.kind === SyntaxKind.CaseClause) || (cur.kind === SyntaxKind.DefaultClause)) {
            const statements = cur.statements ?? [];
            const index = statements.indexOf(child);
            for (let i = 0; i < index; i++) {
                const s = statements[i];
                if ((s.kind === SyntaxKind.IfStatement) && (s.elseStatement === undefined) && h144g05TestsNil(go, s.expression, name)
                    && h144g05ExitsBlock(s.thenStatement)) { return true; }
            }
        }
        if (h144g05IsFuncLike(cur)) { return false; }
    }
    return false;
}

function h144g05SubOwner (go: any, table: any): string {
    return go.printNode(table.expression, 0).trim();
}

function h144g05BlockIdents (go: any, scope: any, decl: any, name: string): any[] {
    const out: any[] = [];
    for (const n of go.goScopeIdents(scope, name)) {
        if (n === decl.name) { continue; }
        if (go.goSymbolValueDecl(n) === decl) { out.push(n); }
    }
    return out;
}

function h144g05BindingIsDistinct (go: any, scope: any, decl: any, name: string): boolean {
    const declBlock = decl?.parent?.parent?.parent;
    if (declBlock === undefined) { return false; }
    let ownDecls = 0;
    for (const n of go.goScopeIdents(scope, name)) {
        const p = n.parent;
        if (((p?.kind === SyntaxKind.VariableDeclaration) || (p?.kind === SyntaxKind.Parameter) || (p?.kind === SyntaxKind.BindingElement)) && (p.name === n)) {
            if (p === decl) {
                ownDecls += 1;
                continue;
            }
            let cur = p.parent;
            while ((cur !== undefined) && (cur !== scope)) {
                if (cur === declBlock) { return false; }
                cur = cur.parent;
            }
            let anc = declBlock.parent;
            while ((anc !== undefined) && (anc !== scope)) {
                if (anc === p.parent?.parent?.parent) { return false; }
                anc = anc.parent;
            }
            if ((p.kind === SyntaxKind.Parameter) || (p.parent?.parent?.parent === scope.body)) { return false; }
        }
    }
    return ownDecls === 1;
}

function h144g05IsIntSumArg (go: any, expr: any, depth = 0): boolean {
    if ((expr === undefined) || (depth > 4)) { return false; }
    const u = h144g05Unwrap(expr);
    if (u === undefined) { return false; }
    if ((u.kind === SyntaxKind.NumericLiteral) && /^\d+$/.test(String(u.text))) { return true; }
    if ((u.kind === SyntaxKind.PrefixUnaryExpression) && ((u.operator === SyntaxKind.MinusToken) || (u.operator === SyntaxKind.PlusToken))) {
        return h144g05IsIntSumArg(go, u.operand, depth + 1);
    }
    if (u.kind === SyntaxKind.BinaryExpression) {
        const op = u.operatorToken?.kind;
        if ((op === SyntaxKind.AsteriskToken) || (op === SyntaxKind.PlusToken) || (op === SyntaxKind.MinusToken)) {
            return h144g05IsIntSumArg(go, u.left, depth + 1) && h144g05IsIntSumArg(go, u.right, depth + 1);
        }
    }
    if (h144g05IsThisCall(u)) {
        if (H144G05_INT_CALLEES.has(String(u.expression.name?.text ?? ''))) { return true; }
    }
    if ((u.kind === SyntaxKind.ElementAccessExpression) && (u.argumentExpression?.kind === SyntaxKind.StringLiteral)
        && (u.argumentExpression.text === 'v') && h144g05IsIdent(u.expression)) {
        const d = go.goSymbolValueDecl(u.expression);
        const init = h144g05Unwrap(d?.initializer);
        if ((h144g05IsThisCall(init) && (String(init.expression.name?.text ?? '') === 'ecdsa'))
            || ((init?.kind === SyntaxKind.CallExpression) && h144g05IsIdent(init.expression) && (init.expression.text === 'ecdsa'))) { return true; }
    }
    if (h144g05IsIdent(u)) {
        const d = go.goSymbolValueDecl(u);
        const goT = go.goDeclaredTypeOfIdentifier?.(u) ?? go.goPrintedArgType?.(u)
            ?? ((d?.kind === SyntaxKind.Parameter) ? (go.goNativeParameterType?.(d) ?? go.goGetArgParameterType?.(d)) : undefined);
        if ((goT === 'int64') || (goT === '*int64') || (goT === 'int') || (goT === '*int')) { return true; }
        if (String(d?.type?.getText?.() ?? '').trim() === 'Int') { return true; }
    }
    return false;
}

function h144g05SumUseIsSafe (go: any, n: any, parent: any): boolean {
    if (go.goIsNilComparisonOperand(n, parent)) { return true; }
    if ((parent?.kind === SyntaxKind.PropertyAssignment) && (parent.initializer === n)) { return true; }
    if ((parent?.kind === SyntaxKind.ArrayLiteralExpression) && (parent.elements?.includes(n))) { return true; }
    if ((parent?.kind === SyntaxKind.BinaryExpression) && (parent.operatorToken?.kind === SyntaxKind.EqualsToken)
        && (parent.right === n) && (parent.left?.kind === SyntaxKind.ElementAccessExpression)) { return true; }
    if ((parent?.kind === SyntaxKind.CallExpression) && (parent.arguments?.includes(n)) && (parent.expression !== n) && h144g05IsThisCall(parent)) {
        const m = String(parent.expression.name?.text ?? '');
        if ((m === 'numberToString') || (m === 'intToBase16') || (m === 'currencyToPrecision')
            || (m === 'priceToPrecision') || (m === 'amountToPrecision') || (m === 'decimalToPrecision')
            || /^safe[A-Z]/.test(m)) { return true; }
    }
    return false;
}

function h144g05IsReusableFutureCall (node: any): boolean {
    const u = h144g05Unwrap(node);
    return (u?.kind === SyntaxKind.CallExpression) && (u.expression?.kind === SyntaxKind.PropertyAccessExpression)
        && (u.expression.name?.text === 'reusableFuture');
}

function h144g05IsNewArrayCacheExpr (node: any): boolean {
    const u = h144g05Unwrap(node);
    return (u?.kind === SyntaxKind.NewExpression) && (u.expression?.kind === SyntaxKind.Identifier)
        && (u.expression.text === 'ArrayCache');
}

function h144g05IsClientSubAssign (go: any, n: any, parent: any): boolean {
    return (parent?.kind === SyntaxKind.BinaryExpression) && (parent.operatorToken?.kind === SyntaxKind.EqualsToken)
        && (parent.right === n) && (parent.left?.kind === SyntaxKind.ElementAccessExpression)
        && (h144g05ClientSubscriptions(go, parent.left.expression) !== undefined);
}

function h144g05IsFutureCall (n: any, parent: any): boolean {
    if ((parent?.kind !== SyntaxKind.PropertyAccessExpression) || (parent.expression !== n)) { return false; }
    const m = String(parent.name?.text ?? '');
    return ((m === 'resolve') || (m === 'reject')) && (parent.parent?.kind === SyntaxKind.CallExpression) && (parent.parent.expression === parent);
}

function h144g05HasValueReturn (go: any, methodDecl: any): boolean {
    if (methodDecl?.body === undefined) { return false; }
    return go.hasNodeWhere(methodDecl.body, (n: any) => (n.kind === SyntaxKind.ReturnStatement)
        && (n.expression !== undefined) && (go.goEnclosingFunction(n) === methodDecl));
}

function h144g05MethodVoidParamTypes (go: any, methodDecl: any): string[] | undefined {
    if ((methodDecl?.kind !== SyntaxKind.MethodDeclaration) || (methodDecl.body === undefined)) { return undefined; }
    if ((methodDecl.modifiers ?? []).some((mod: any) => mod.kind === SyntaxKind.AsyncKeyword)) { return undefined; }
    if ((methodDecl.type !== undefined) && (methodDecl.type.kind !== SyntaxKind.VoidKeyword)) { return undefined; }
    if (h144g05HasValueReturn(go, methodDecl)) { return undefined; }
    const params = methodDecl.parameters ?? [];
    if (params.length === 0) { return undefined; }
    const types: string[] = [];
    for (const p of params) {
        if ((p.initializer !== undefined) || (p.questionToken !== undefined) || (p.dotDotDotToken !== undefined)) { return undefined; }
        const printed = String(go.printNode(p, 0) ?? '').trim();
        const sp = printed.indexOf(' ');
        if (sp <= 0) { return undefined; }
        const t = printed.slice(sp + 1).trim();
        if ((t === '') || t.includes('\n') || t.startsWith('...')) { return undefined; }
        types.push(t);
    }
    return types;
}

function h144g05ArgMatchesParamType (go: any, arg: any, expectedType: string, planCache: WeakMap<any, any>): boolean {
    if (expectedType === 'any') { return true; }
    const u = h144g05Unwrap(arg);
    if (u === undefined) { return false; }
    if (expectedType === 'ClientInterface') {
        return go.goIsClientParameter?.(u) || (go.goDeclaredTypeOfIdentifier?.(u) === 'ClientInterface');
    }
    if (expectedType === H144G05_MAP_TYPE) { return h144g05ExprIsProvenMap(go, u, planCache); }
    if (expectedType === H144G05_LIST_TYPE) { return h144g05ExprIsProvenSlice(go, u, planCache); }
    if (h144g05IsIdent(u)) { return go.goDeclaredTypeOfIdentifier?.(u) === expectedType; }
    return false;
}

function h144g05IsMethodCallUse (go: any, n: any, parent: any, paramTypes: string[], planCache: WeakMap<any, any>): boolean {
    if ((parent?.kind !== SyntaxKind.PropertyAccessExpression) || (parent.expression !== n) || (parent.name?.text !== 'call')) { return false; }
    const call = parent.parent;
    if ((call?.kind !== SyntaxKind.CallExpression) || (call.expression !== parent)) { return false; }
    const args = call.arguments ?? [];
    if ((args.length !== paramTypes.length + 1) || (args[0]?.kind !== SyntaxKind.ThisKeyword)) { return false; }
    for (let i = 0; i < paramTypes.length; i++) {
        if (!h144g05ArgMatchesParamType(go, args[i + 1], paramTypes[i], planCache)) { return false; }
    }
    return true;
}

function h144g05MethodMapPlan (go: any, decl: any, methodMapCache: WeakMap<any, any>, planCache: WeakMap<any, any>): any {
    if (methodMapCache.has(decl)) { return methodMapCache.get(decl); }
    methodMapCache.set(decl, undefined);
    if ((decl?.kind !== SyntaxKind.VariableDeclaration) || !h144g05IsIdent(decl.name)
        || (decl.parent?.parent?.kind !== SyntaxKind.FirstStatement) || (decl.parent.declarations?.length !== 1)
        || h144g05IsTestSource(decl) || !h144g05ClientIsInterfaceFrame(decl)) { return undefined; }
    const init = h144g05Unwrap(decl.initializer);
    if ((init?.kind !== SyntaxKind.ObjectLiteralExpression) || ((init.properties?.length ?? 0) === 0)) { return undefined; }
    let classDecl: any = undefined;
    for (let cur = decl; cur !== undefined; cur = cur.parent) {
        if (cur.kind === SyntaxKind.ClassDeclaration) { classDecl = cur; break; }
    }
    if (classDecl === undefined) { return undefined; }
    const ownMethods = new Map<string, any>();
    for (const mem of (classDecl.members ?? [])) {
        if ((mem.kind === SyntaxKind.MethodDeclaration) && (mem.name?.kind === SyntaxKind.Identifier)) {
            ownMethods.set(mem.name.text, mem);
        }
    }
    let paramTypes: string[] | undefined;
    for (const prop of init.properties) {
        if (prop.kind !== SyntaxKind.PropertyAssignment) { return undefined; }
        if ((prop.name?.kind !== SyntaxKind.StringLiteral) && (prop.name?.kind !== SyntaxKind.Identifier)) { return undefined; }
        const val = h144g05Unwrap(prop.initializer);
        if ((val?.kind !== SyntaxKind.PropertyAccessExpression) || (val.expression?.kind !== SyntaxKind.ThisKeyword)
            || (val.name?.kind !== SyntaxKind.Identifier)) { return undefined; }
        const mDecl = ownMethods.get(val.name.text);
        if (mDecl === undefined) { return undefined; }
        const mTypes = h144g05MethodVoidParamTypes(go, mDecl);
        if (mTypes === undefined) { return undefined; }
        if (paramTypes === undefined) {
            paramTypes = mTypes;
        } else if ((paramTypes.length !== mTypes.length) || paramTypes.some((t, idx) => t !== mTypes[idx])) {
            return undefined;
        }
    }
    if (paramTypes === undefined) { return undefined; }
    const scope = go.goEnclosingFunction(decl);
    if (scope === undefined) { return undefined; }
    const mapName = decl.name.text as string;
    if (!h144g05BindingIsDistinct(go, scope, decl, mapName)) { return undefined; }
    const fnType = `func(${paramTypes.join(', ')})`;
    const mapType = `map[string]${fnType}`;
    if (go.goTypeNameIsShadowed(scope, 'ClientInterface')) { return undefined; }
    const lookupDecls = new Map<any, { kind: 'safeValue' | 'index'; key: any; mapName: string; fnType: string; paramTypes: string[] }>();
    const objKeysDecls = new Set<any>();
    const uses = h144g05BlockIdents(go, scope, decl, mapName);
    if (uses.length === 0) { return undefined; }
    for (const u of uses) {
        const p = u.parent;
        if ((p?.kind === SyntaxKind.CallExpression) && (p.arguments?.length === 2) && (p.arguments[0] === u)
            && h144g05IsThisCall(p) && (p.expression.name?.text === 'safeValue')) {
            const vDecl = p.parent;
            if ((vDecl?.kind !== SyntaxKind.VariableDeclaration) || (vDecl.initializer !== p) || !h144g05IsIdent(vDecl.name)
                || (vDecl.parent?.parent?.kind !== SyntaxKind.FirstStatement) || (vDecl.parent.declarations?.length !== 1)) { return undefined; }
            const key = h144g05KeyKind(go, p.arguments[1]);
            if (key === undefined) { return undefined; }
            const vName = vDecl.name.text as string;
            if (!h144g05BindingIsDistinct(go, scope, vDecl, vName)) { return undefined; }
            const vUses = h144g05BlockIdents(go, scope, vDecl, vName);
            if ((vUses.length === 0) || vUses.some((vn: any) => !go.goIsNilComparisonOperand(vn, vn.parent) && !h144g05IsMethodCallUse(go, vn, vn.parent, paramTypes!, planCache))) {
                return undefined;
            }
            lookupDecls.set(vDecl, { 'kind': 'safeValue', key, mapName, fnType, paramTypes });
            continue;
        }
        if ((p?.kind === SyntaxKind.ElementAccessExpression) && (p.expression === u) && !go.isGoElementAccessAssignmentTarget(p)) {
            const vDecl = p.parent;
            if ((vDecl?.kind !== SyntaxKind.VariableDeclaration) || (vDecl.initializer !== p) || !h144g05IsIdent(vDecl.name)
                || (vDecl.parent?.parent?.kind !== SyntaxKind.FirstStatement) || (vDecl.parent.declarations?.length !== 1)) { return undefined; }
            const key = h144g05KeyKind(go, p.argumentExpression);
            if ((key === undefined) || (key.kind === 'ptr')) { return undefined; }
            const vName = vDecl.name.text as string;
            if (!h144g05BindingIsDistinct(go, scope, vDecl, vName)) { return undefined; }
            const vUses = h144g05BlockIdents(go, scope, vDecl, vName);
            if ((vUses.length === 0) || vUses.some((vn: any) => !go.goIsNilComparisonOperand(vn, vn.parent) && !h144g05IsMethodCallUse(go, vn, vn.parent, paramTypes!, planCache))) {
                return undefined;
            }
            lookupDecls.set(vDecl, { 'kind': 'index', key, mapName, fnType, paramTypes });
            continue;
        }
        if ((p?.kind === SyntaxKind.CallExpression) && (p.arguments?.length === 1) && (p.arguments[0] === u)
            && (p.expression?.kind === SyntaxKind.PropertyAccessExpression)
            && (p.expression.expression?.kind === SyntaxKind.Identifier) && (p.expression.expression.text === 'Object')
            && (p.expression.name?.text === 'keys') && (p.parent?.kind === SyntaxKind.VariableDeclaration)
            && (p.parent.initializer === p) && h144g05IsIdent(p.parent.name)
            && (p.parent.parent?.parent?.kind === SyntaxKind.FirstStatement) && (p.parent.parent.declarations?.length === 1)
            && (go.goScopeIdents(scope, 'objectKey').length === 0)) {
            objKeysDecls.add(p.parent);
            continue;
        }
        return undefined;
    }
    if (lookupDecls.size === 0) { return undefined; }
    const plan = { 'kind': 'methodMap', 'goType': mapType, fnType, paramTypes, mapName, lookupDecls, objKeysDecls };
    methodMapCache.set(decl, plan);
    return plan;
}

function h144g05IsFreshMapExpr (node: any): boolean {
    const u = h144g05Unwrap(node);
    if (u?.kind === SyntaxKind.ObjectLiteralExpression) { return true; }
    if (h144g05IsThisCall(u)) {
        const m = String(u.expression.name?.text ?? '');
        return (m === 'extend') || (m === 'deepExtend') || (m === 'account');
    }
    return false;
}

function h144g05DictReturningCall (go: any, node: any): boolean {
    const u = h144g05Unwrap(node);
    if (!h144g05IsThisCall(u)) { return false; }
    const m = String(u.expression.name?.text ?? '');
    if ((m === 'extend') || (m === 'deepExtend') || (m === 'account') || (m === 'omitDict')) { return true; }
    const checker = go.checkerOrUndefined?.();
    if (checker !== undefined) {
        try {
            const sym = checker.getSymbolAtLocation(u.expression.name);
            const d = sym?.valueDeclaration?.resolve?.() ?? sym?.valueDeclaration ?? sym?.declarations?.[0]?.resolve?.() ?? sym?.declarations?.[0];
            if ((d?.kind === SyntaxKind.MethodDeclaration) && !((d.modifiers ?? []).some((mod: any) => mod.kind === SyntaxKind.AsyncKeyword))) {
                if (String(d.type?.getText?.() ?? '').trim() === 'Dict') { return true; }
            }
        } catch (e) { /* ignore */ }
    }
    return false;
}

function h144g05SliceIndexExpr (go: any, sliceNode: any, keyNode: any, planCache?: WeakMap<any, any>): { kind: 'lit' | 'bounded' | 'checkedInt' | 'checkedInt64'; text: string } | undefined {
    const k = h144g05Unwrap(keyNode);
    if (k === undefined) { return undefined; }
    if ((k.kind === SyntaxKind.NumericLiteral) && /^\d+$/.test(String(k.text))) {
        return { 'kind': 'lit', 'text': String(k.text) };
    }
    if (h144g05IsIdent(k)) {
        if (h144g05IsIdent(sliceNode)) {
            const sliceDecl = go.goSymbolValueDecl(sliceNode);
            if ((sliceDecl !== undefined) && h144g05LoopIndexOver(go, k, sliceDecl, keyNode)) {
                return { 'kind': 'bounded', 'text': go.printNode(k, 0).trim() };
            }
        }
        const t = (planCache !== undefined) ? h144g05IdentType(go, k, planCache) : (go.goDeclaredTypeOfIdentifier?.(k) ?? go.goPrintedArgType?.(k));
        const printed = go.printNode(k, 0).trim();
        if (printed.includes('\n')) { return undefined; }
        if (t === 'int') { return { 'kind': 'checkedInt', 'text': printed }; }
        if (t === 'int64') { return { 'kind': 'checkedInt64', 'text': printed }; }
        const kDecl = go.goDeclarationOfIdentifier?.(k) ?? go.goSymbolValueDecl(k);
        if ((kDecl?.kind === SyntaxKind.VariableDeclaration) && (kDecl.parent?.parent?.kind === SyntaxKind.ForStatement)
            && (kDecl.parent.parent.initializer === kDecl.parent) && (kDecl.initializer?.kind === SyntaxKind.NumericLiteral)
            && /^\d+$/.test(String(kDecl.initializer.text))) {
            return { 'kind': 'checkedInt', 'text': printed };
        }
    }
    if ((k.kind === SyntaxKind.BinaryExpression) && ((k.operatorToken?.kind === SyntaxKind.PlusToken) || (k.operatorToken?.kind === SyntaxKind.MinusToken))
        && h144g05IsIdent(k.left) && (k.right?.kind === SyntaxKind.NumericLiteral) && /^\d+$/.test(String(k.right.text))) {
        const t = (planCache !== undefined) ? h144g05IdentType(go, k.left, planCache) : (go.goDeclaredTypeOfIdentifier?.(k.left) ?? go.goPrintedArgType?.(k.left));
        const op = (k.operatorToken.kind === SyntaxKind.PlusToken) ? '+' : '-';
        const printed = `${go.printNode(k.left, 0).trim()}${op}${String(k.right.text)}`;
        if (printed.includes('\n')) { return undefined; }
        if (t === 'int') { return { 'kind': 'checkedInt', 'text': printed }; }
        if (t === 'int64') { return { 'kind': 'checkedInt64', 'text': printed }; }
    }
    return undefined;
}

function h144g05IsEndpointCall (go: any, node: any): boolean {
    const u = h144g05Unwrap(node);
    if (!h144g05IsThisCall(u)) { return false; }
    if (go.goAwaitedCallIsImplicitEndpoint?.(u) || go.goAwaitedCallIsRequestStub?.(u)) { return true; }
    const m = String(u.expression.name?.text ?? '');
    return (m === 'watch') || (m === 'watchMultiple') || (m === 'requestWs') || (m === 'request') || (m === 'fetch2');
}

function h144g05IsPromiseAllOfEndpoints (go: any, awaited: any): boolean {
    if ((awaited?.kind !== SyntaxKind.CallExpression) || (awaited.arguments?.length !== 1)) { return false; }
    const expr = awaited.expression;
    if ((expr?.kind !== SyntaxKind.PropertyAccessExpression) || (expr.expression?.kind !== SyntaxKind.Identifier)
        || (expr.expression.text !== 'Promise') || (expr.name?.text !== 'all')) { return false; }
    const arg = h144g05Unwrap(awaited.arguments[0]);
    if (arg?.kind === SyntaxKind.ArrayLiteralExpression) {
        return (arg.elements.length > 0) && arg.elements.every((el: any) => h144g05IsEndpointCall(go, el));
    }
    if (!h144g05IsIdent(arg)) { return false; }
    const decl = go.goSymbolValueDecl(arg);
    if ((decl?.kind !== SyntaxKind.VariableDeclaration) || !h144g05IsEmptyArrLit(decl.initializer)) { return false; }
    const scope = go.goEnclosingFunction(decl);
    if (scope === undefined) { return false; }
    let pushed = 0;
    for (const n of go.goScopeIdents(scope, arg.text)) {
        if (n === decl.name) { continue; }
        const p = n.parent;
        if ((p?.kind === SyntaxKind.PropertyAccessExpression) && (p.expression === n) && (p.name?.text === 'push')
            && (p.parent?.kind === SyntaxKind.CallExpression) && (p.parent.expression === p) && (p.parent.arguments?.length === 1)) {
            if (!h144g05IsEndpointCall(go, p.parent.arguments[0])) { return false; }
            pushed += 1;
            continue;
        }
        if ((p?.kind === SyntaxKind.BinaryExpression) && (p.left === n) && (p.operatorToken?.kind === SyntaxKind.EqualsToken)) { return false; }
    }
    return pushed > 0;
}

function h144g05NodeIsJsonOrigin (go: any, node: any, planCache: WeakMap<any, any>, depth = 0): boolean {
    if ((node === undefined) || (depth > 5)) { return false; }
    const u = h144g05Unwrap(node);
    if (u === undefined) { return false; }
    if ((u.kind === SyntaxKind.ElementAccessExpression) && (u.argumentExpression?.kind === SyntaxKind.StringLiteral)
        && (u.argumentExpression.text === 'info') && h144g05ExprIsProvenMap(go, u.expression, planCache)) {
        return true;
    }
    if (h144g05IsThisCall(u)) {
        const m = String(u.expression.name?.text ?? '');
        if (((m === 'safeDict') || (m === 'safeDict2') || (m === 'safeDictN') || (m === 'safeList') || (m === 'safeList2') || (m === 'safeListN') || (m === 'safeValue') || (m === 'indexBy') || (m === 'toArray') || (m === 'infoDict') || (m === 'infoList')) && (u.arguments?.length >= 1)) {
            return h144g05NodeIsJsonOrigin(go, u.arguments[0], planCache, depth + 1);
        }
    }
    if (!h144g05IsIdent(u)) { return false; }
    const symDecl = go.goSymbolValueDecl(u);
    if (symDecl?.kind === SyntaxKind.Parameter) {
        const fnName = String(symDecl.parent?.name?.text ?? '');
        const pName = String(symDecl.name?.text ?? '');
        if (pName === 'params') { return false; }
        if ((/^(?:handle|parse)[A-Z]/.test(fnName) && ((pName === 'message') || (pName === 'response') || (pName === 'data') || (pName === 'order') || (pName === 'trade') || (pName === 'ticker') || (pName === 'market') || (pName === 'rawOrder') || (pName === 'rawRow') || (pName === 'raw') || (pName === 'orderStatus') || (pName === 'entry') || (pName === 'result') || (pName === 'candles') || (pName === 'ohlcv') || (pName === 'trades') || (pName === 'orders') || (pName === 'rows')))
            || ((fnName === 'insertMissingCandles') && (pName === 'candles'))
            || ((fnName === 'handleListMessage') && (pName === 'message'))) {
            return h144g05LocalHasNoMutation(go, symDecl);
        }
        return false;
    }
    if (symDecl?.kind === SyntaxKind.VariableDeclaration) {
        const scope = go.goEnclosingFunction(symDecl);
        const init = h144g05Unwrap(symDecl.initializer);
        if (h144g05LocalHasNoMutation(go, symDecl)) {
            if (init?.kind === SyntaxKind.AwaitExpression) {
                const awaited = h144g05Unwrap(init.expression);
                if (h144g05IsEndpointCall(go, awaited) || h144g05IsPromiseAllOfEndpoints(go, awaited)) { return true; }
            }
            if (h144g05IsThisCall(init)) {
                const m = String(init.expression.name?.text ?? '');
                if (((m === 'safeDict') || (m === 'safeDict2') || (m === 'safeDictN') || (m === 'safeList') || (m === 'safeList2') || (m === 'safeListN') || (m === 'safeValue') || (m === 'indexBy') || (m === 'toArray') || (m === 'infoDict') || (m === 'infoList')) && (init.arguments?.length >= 1)) {
                    return h144g05NodeIsJsonOrigin(go, init.arguments[0], planCache, depth + 1);
                }
            }
            if ((init?.kind === SyntaxKind.ElementAccessExpression) && h144g05NodeIsJsonOrigin(go, init.expression, planCache, depth + 1)) { return true; }
        } else if ((scope !== undefined) && ((init === undefined) || h144g05IsNil(init))) {
            const name = String(symDecl.name?.text ?? '');
            let writes = 0;
            let allEndpoint = true;
            for (const n of go.goScopeIdents(scope, name)) {
                if (n === symDecl.name) { continue; }
                const p = n.parent;
                if ((p?.kind === SyntaxKind.ElementAccessExpression) && (p.expression === n) && go.isGoElementAccessAssignmentTarget(p)) { allEndpoint = false; break; }
                if ((p?.kind === SyntaxKind.PropertyAccessExpression) && (p.expression === n) && (p.name?.text === 'push')) { allEndpoint = false; break; }
                if ((p?.kind === SyntaxKind.BinaryExpression) && (p.left === n) && (p.operatorToken?.kind === SyntaxKind.EqualsToken)) {
                    const r = h144g05Unwrap(p.right);
                    if ((r?.kind === SyntaxKind.AwaitExpression) && (h144g05IsEndpointCall(go, r.expression) || h144g05IsPromiseAllOfEndpoints(go, r.expression))) {
                        writes += 1;
                    } else {
                        allEndpoint = false;
                        break;
                    }
                }
            }
            if (allEndpoint && (writes > 0)) { return true; }
        }
    }
    return false;
}

function h144g05IsLiteralMapOfAnySlices (go: any, node: any): boolean {
    const u = h144g05Unwrap(node);
    if (!h144g05IsIdent(u)) { return false; }
    const d = go.goSymbolValueDecl(u);
    if ((d?.kind !== SyntaxKind.VariableDeclaration) || !h144g05LocalHasNoMutation(go, d)) { return false; }
    const init = h144g05Unwrap(d.initializer);
    if ((init?.kind !== SyntaxKind.ObjectLiteralExpression) || ((init.properties?.length ?? 0) === 0)) { return false; }
    return init.properties.every((prop: any) => (prop.kind === SyntaxKind.PropertyAssignment)
        && (h144g05Unwrap(prop.initializer)?.kind === SyntaxKind.ArrayLiteralExpression));
}

function h144g05IsNilSafeDictUse (go: any, n: any, parent: any, name: string, scope: any, allowInfoProp: boolean, planCache?: WeakMap<any, any>): boolean {
    if (go.goIsNilComparisonOperand(n, parent)) { return true; }
    if ((parent?.kind === SyntaxKind.CallExpression) && (parent.arguments?.includes(n)) && (parent.expression !== n)) {
        if (h144g05IsThisCall(parent)) {
            const m = String(parent.expression.name?.text ?? '');
            if (/^safe[A-Z]/.test(m) || /^parse[A-Z]/.test(m) || (m === 'omit') || (m === 'extend') || (m === 'deepExtend')
                || (m === 'findTimeframe') || (m === 'isEmpty') || (m === 'handleBookDelta') || (m === 'handleDelta')) { return true; }
        }
        if ((parent.expression?.kind === SyntaxKind.PropertyAccessExpression)
            && ((parent.expression.name?.text === 'append') || (parent.expression.name?.text === 'appendCache'))
            && (parent.arguments.length === 1)) {
            return true;
        }
        if ((parent.expression?.kind === SyntaxKind.PropertyAccessExpression) && (parent.expression.name?.text === 'push')
            && (parent.expression.expression?.kind === SyntaxKind.PropertyAccessExpression) && (parent.expression.expression.name?.text === 'cache')
            && (parent.arguments.length === 1)) {
            return true;
        }
    }
    if (h144g05GuardedNonNil(go, n, name, planCache)) { return true; }
    if ((parent?.kind === SyntaxKind.ConditionalExpression)
        && (((parent.whenFalse === n) && h144g05TestsNil(go, parent.condition, name))
            || ((parent.whenTrue === n) && h144g05TestsNonNil(go, parent.condition, name)))) {
        return true;
    }
    if (allowInfoProp && (parent?.kind === SyntaxKind.PropertyAssignment) && (parent.initializer === n)) {
        if ((parent.name?.kind === SyntaxKind.StringLiteral) && (parent.name.text === 'info')) { return true; }
    }
    if ((parent?.kind === SyntaxKind.VariableDeclaration) && (parent.initializer === n) && h144g05IsIdent(parent.name)) {
        const aUses = h144g05BlockIdents(go, scope, parent, parent.name.text);
        const aOk = (aUses.length > 0) && aUses.every((an: any) => {
            const ap = an.parent;
            if ((ap?.kind === SyntaxKind.BinaryExpression) && (ap.left === an) && (ap.operatorToken?.kind === SyntaxKind.EqualsToken)) {
                const r = h144g05Unwrap(ap.right);
                return h144g05IsFreshMapExpr(r) || (h144g05IsThisCall(r) && (r.expression.name?.text === 'safeDict'));
            }
            return (ap?.kind === SyntaxKind.CallExpression) && (ap.arguments?.[0] === an) && h144g05IsThisCall(ap) && /^safe[A-Z]/.test(String(ap.expression.name?.text ?? ''));
        });
        if (aOk) { return true; }
    }
    if ((parent?.kind === SyntaxKind.BinaryExpression) && (parent.operatorToken?.kind === SyntaxKind.EqualsToken)
        && (parent.right === n) && h144g05IsIdent(parent.left)) {
        const tDecl = go.goSymbolValueDecl(parent.left);
        if ((tDecl?.kind === SyntaxKind.VariableDeclaration) && h144g05IsIdent(tDecl.name)) {
            const tUses = h144g05BlockIdents(go, scope, tDecl, tDecl.name.text);
            const tOk = tUses.every((tn: any) => {
                const tp = tn.parent;
                if ((tp?.kind === SyntaxKind.BinaryExpression) && (tp.left === tn) && (tp.operatorToken?.kind === SyntaxKind.EqualsToken)) { return true; }
                return (tp?.kind === SyntaxKind.CallExpression) && (tp.arguments?.[0] === tn) && h144g05IsThisCall(tp) && /^safe[A-Z]/.test(String(tp.expression.name?.text ?? ''));
            });
            if (tOk) { return true; }
        }
    }
    return false;
}

function h144g05IsNilSafeListUse (go: any, n: any, parent: any, name: string): boolean {
    if (go.goIsNilComparisonOperand(n, parent)) { return true; }
    if ((parent?.kind === SyntaxKind.PropertyAccessExpression) && (parent.expression === n) && (parent.name?.text === 'length')) { return true; }
    if ((parent?.kind === SyntaxKind.ElementAccessExpression) && (parent.expression === n) && !go.isGoElementAccessAssignmentTarget(parent)) { return true; }
    if ((parent?.kind === SyntaxKind.CallExpression) && (parent.arguments?.includes(n)) && (parent.expression !== n) && h144g05IsThisCall(parent)) {
        const m = String(parent.expression.name?.text ?? '');
        if (/^safe[A-Z]/.test(m) || (m === 'inArray') || (m === 'arrayConcat') || (m === 'indexBy') || (m === 'isEmpty') || /^parse[A-Z]/.test(m) || /^filterBy/.test(m)) {
            return true;
        }
    }
    if (h144g05GuardedNonNil(go, n, name)) { return true; }
    return false;
}

function h144g05NextStmtFillsNilDict (declaration: any, name: string): any {
    const varStmt = declaration?.parent?.parent;
    const block = varStmt?.parent;
    if ((varStmt?.kind !== SyntaxKind.FirstStatement) || (block?.kind !== SyntaxKind.Block)) { return undefined; }
    const stmts = block.statements ?? [];
    const idx = stmts.indexOf(varStmt);
    const next = (idx >= 0) ? stmts[idx + 1] : undefined;
    if (next?.kind !== SyntaxKind.IfStatement) { return undefined; }
    const cond = h144g05Unwrap(next.expression);
    if ((cond?.kind !== SyntaxKind.BinaryExpression)
        || ((cond.operatorToken?.kind !== SyntaxKind.EqualsEqualsEqualsToken) && (cond.operatorToken?.kind !== SyntaxKind.EqualsEqualsToken))) { return undefined; }
    const same = (e: any) => h144g05IsIdent(e) && (e.text === name);
    if (!((same(cond.left) && h144g05IsNil(cond.right)) || (same(cond.right) && h144g05IsNil(cond.left)))) { return undefined; }
    const thenStmts = (next.thenStatement?.kind === SyntaxKind.Block) ? next.thenStatement.statements : [ next.thenStatement ];
    const fills = thenStmts.some((st: any) => (st?.kind === SyntaxKind.ExpressionStatement)
        && (st.expression?.kind === SyntaxKind.BinaryExpression) && (st.expression.operatorToken?.kind === SyntaxKind.EqualsToken)
        && same(st.expression.left) && h144g05IsFreshMapExpr(st.expression.right));
    return fills ? next : undefined;
}

function h144g05NextStmtFillsNilList (declaration: any, name: string): any {
    const varStmt = declaration?.parent?.parent;
    const block = varStmt?.parent;
    if ((varStmt?.kind !== SyntaxKind.FirstStatement) || (block?.kind !== SyntaxKind.Block)) { return undefined; }
    const stmts = block.statements ?? [];
    const idx = stmts.indexOf(varStmt);
    const next = (idx >= 0) ? stmts[idx + 1] : undefined;
    if (next?.kind !== SyntaxKind.IfStatement) { return undefined; }
    const cond = h144g05Unwrap(next.expression);
    if ((cond?.kind !== SyntaxKind.BinaryExpression)
        || ((cond.operatorToken?.kind !== SyntaxKind.EqualsEqualsEqualsToken) && (cond.operatorToken?.kind !== SyntaxKind.EqualsEqualsToken))) { return undefined; }
    const same = (e: any) => h144g05IsIdent(e) && (e.text === name);
    if (!((same(cond.left) && h144g05IsNil(cond.right)) || (same(cond.right) && h144g05IsNil(cond.left)))) { return undefined; }
    const thenStmts = (next.thenStatement?.kind === SyntaxKind.Block) ? next.thenStatement.statements : [ next.thenStatement ];
    const fills = thenStmts.some((st: any) => (st?.kind === SyntaxKind.ExpressionStatement)
        && (st.expression?.kind === SyntaxKind.BinaryExpression) && (st.expression.operatorToken?.kind === SyntaxKind.EqualsToken)
        && same(st.expression.left) && (h144g05Unwrap(st.expression.right)?.kind === SyntaxKind.ArrayLiteralExpression));
    return fills ? next : undefined;
}

function h144g05SafeDictSpec (go: any, expr: any, planCache: WeakMap<any, any>): any {
    const call = h144g05Unwrap(expr);
    if (!h144g05IsThisCall(call)) { return undefined; }
    const m = String(call.expression.name?.text ?? '');
    if ((m !== 'safeDict') && (m !== 'safeDictN')) { return undefined; }
    const argc = call.arguments?.length ?? 0;
    if ((argc !== 2) && (argc !== 3)) { return undefined; }
    const cNode = h144g05Unwrap(call.arguments[0]);
    const kNode = h144g05Unwrap(call.arguments[1]);
    const dNode = (argc === 3) ? h144g05Unwrap(call.arguments[2]) : undefined;
    let defKind: 'none' | 'empty' | 'mapIdent' | 'mapIdentNonNil' | 'baseField' | 'selfAny' = 'none';
    let defText = '';
    if (dNode !== undefined) {
        const dField = h144g05BaseMapField(go, dNode);
        if (h144g05IsEmptyObjLit(dNode)) {
            defKind = 'empty';
            defText = 'map[string]any{}';
        } else if (dField !== undefined) {
            defKind = 'baseField';
            defText = dField;
        } else if (h144g05IsIdent(dNode) && h144g05ExprIsProvenMap(go, dNode, planCache)) {
            defKind = h144g05ExprIsNeverNilMap(go, dNode) ? 'mapIdentNonNil' : 'mapIdent';
            defText = go.printNode(dNode, 0).trim();
            if (defText.includes('\n')) { return undefined; }
        } else if ((m === 'safeDict') && h144g05IsIdent(dNode) && h144g05IsIdent(cNode) && (dNode.text === cNode.text)
            && h144g05IsGuaranteedAnyIdent(go, cNode, planCache) && h144g05NodeIsJsonOrigin(go, cNode, planCache)) {
            defKind = 'selfAny';
            defText = go.printNode(dNode, 0).trim();
            if (defText.includes('\n')) { return undefined; }
        } else {
            return undefined;
        }
    }
    if (m === 'safeDictN') {
        if (defKind === 'selfAny') { return undefined; }
        const fieldText = h144g05BaseMapField(go, cNode);
        const isMap = (fieldText !== undefined) || (h144g05IsIdent(cNode) && h144g05ExprIsProvenMap(go, cNode, planCache));
        if (!isMap || (kNode?.kind !== SyntaxKind.ArrayLiteralExpression) || ((kNode.elements?.length ?? 0) < 1)) { return undefined; }
        const keys: string[] = [];
        for (const el of kNode.elements) {
            const u = h144g05Unwrap(el);
            if ((u?.kind !== SyntaxKind.StringLiteral) || String(u.text).includes('\n')) { return undefined; }
            keys.push(JSON.stringify(u.text));
        }
        const cText = fieldText ?? go.printNode(cNode, 0).trim();
        if (cText.includes('\n')) { return undefined; }
        return { 'kind': 'safeDictN', 'goType': H144G05_MAP_TYPE, 'containerText': cText, keys, defKind, defText };
    }
    if (h144g05IsThisCall(cNode) && (cNode.expression.name?.text === 'safeList') && ((cNode.arguments?.length === 2) || (cNode.arguments?.length === 3))
        && (kNode?.kind === SyntaxKind.NumericLiteral) && /^\d+$/.test(String(kNode.text))) {
        if (defKind === 'selfAny') { return undefined; }
        const innerC = h144g05Unwrap(cNode.arguments[0]);
        const innerK = h144g05KeyKind(go, cNode.arguments[1], planCache);
        const innerField = h144g05BaseMapField(go, innerC);
        if ((innerK !== undefined) && ((innerField !== undefined) || (h144g05IsIdent(innerC) && h144g05ExprIsProvenMap(go, innerC, planCache)))) {
            const innerCText = innerField ?? go.printNode(innerC, 0).trim();
            if (!innerCText.includes('\n')) {
                return { 'kind': 'safeDictNestedList0', 'goType': H144G05_MAP_TYPE, 'containerText': innerCText, 'key': innerK, 'idx': String(kNode.text), defKind, defText };
            }
        }
    }
    if (h144g05IsThisCall(cNode) && (cNode.expression.name?.text === 'safeDict') && ((cNode.arguments?.length === 2) || (cNode.arguments?.length === 3))) {
        if (defKind === 'selfAny') { return undefined; }
        const innerC = h144g05Unwrap(cNode.arguments[0]);
        const innerK = h144g05KeyKind(go, cNode.arguments[1], planCache);
        const outerK = h144g05KeyKind(go, kNode, planCache);
        const innerField = h144g05BaseMapField(go, innerC);
        if ((innerK !== undefined) && (outerK !== undefined) && ((innerField !== undefined) || (h144g05IsIdent(innerC) && h144g05ExprIsProvenMap(go, innerC, planCache)))) {
            const innerCText = innerField ?? go.printNode(innerC, 0).trim();
            if (!innerCText.includes('\n')) {
                return { 'kind': 'safeDictNestedDict', 'goType': H144G05_MAP_TYPE, 'containerText': innerCText, 'innerKey': innerK, 'outerKey': outerK, defKind, defText };
            }
        }
    }
    const fieldText = h144g05BaseMapField(go, cNode);
    if ((defKind !== 'selfAny') && ((fieldText !== undefined) || (h144g05IsIdent(cNode) && h144g05ExprIsProvenMap(go, cNode, planCache)))) {
        const key = h144g05KeyKind(go, kNode, planCache);
        if (key === undefined) { return undefined; }
        const cText = fieldText ?? go.printNode(cNode, 0).trim();
        if (cText.includes('\n')) { return undefined; }
        return { 'kind': 'safeDictMap', 'goType': H144G05_MAP_TYPE, 'containerText': cText, key, defKind, defText };
    }
    if (h144g05IsGuaranteedAnyIdent(go, cNode, planCache) && h144g05NodeIsJsonOrigin(go, cNode, planCache)) {
        const key = h144g05KeyKind(go, kNode, planCache);
        if (key === undefined) { return undefined; }
        const cText = go.printNode(cNode, 0).trim();
        if (cText.includes('\n')) { return undefined; }
        return { 'kind': 'safeDictMapAny', 'goType': H144G05_MAP_TYPE, 'containerText': cText, key, defKind, defText };
    }
    if ((defKind !== 'selfAny') && h144g05IsIdent(cNode) && h144g05ExprIsProvenSlice(go, cNode, planCache)) {
        const idx = h144g05SliceIndexExpr(go, cNode, kNode, planCache);
        if (idx === undefined) { return undefined; }
        const cText = go.printNode(cNode, 0).trim();
        if (cText.includes('\n')) { return undefined; }
        return { 'kind': 'safeDictSlice', 'goType': H144G05_MAP_TYPE, 'containerText': cText, idx, defKind, defText };
    }
    return undefined;
}

function h144g05SafeListSpec (go: any, expr: any, planCache: WeakMap<any, any>): any {
    const call = h144g05Unwrap(expr);
    if (!h144g05IsThisCall(call)) { return undefined; }
    const m = String(call.expression.name?.text ?? '');
    if ((m !== 'safeList') && (m !== 'safeList2') && (m !== 'safeListN')) { return undefined; }
    const argc = call.arguments?.length ?? 0;
    if (m === 'safeList2') {
        if ((argc !== 3) && (argc !== 4)) { return undefined; }
        const cNode = h144g05Unwrap(call.arguments[0]);
        const k1 = h144g05KeyKind(go, call.arguments[1], planCache);
        const k2 = h144g05KeyKind(go, call.arguments[2], planCache);
        const dNode = (argc === 4) ? h144g05Unwrap(call.arguments[3]) : undefined;
        let defKind: 'none' | 'empty' = 'none';
        if (dNode !== undefined) {
            if (!h144g05IsEmptyArrLit(dNode)) { return undefined; }
            defKind = 'empty';
        }
        if ((k1 === undefined) || (k2 === undefined)) { return undefined; }
        if (h144g05IsLiteralMapOfAnySlices(go, cNode) || (h144g05IsIdent(cNode) && h144g05ExprIsProvenMap(go, cNode, planCache) && h144g05NodeIsJsonOrigin(go, cNode, planCache))) {
            const cText = go.printNode(cNode, 0).trim();
            if (cText.includes('\n')) { return undefined; }
            return { 'kind': 'safeList2Map', 'goType': H144G05_LIST_TYPE, 'containerText': cText, k1, k2, defKind };
        }
        return undefined;
    }
    if ((argc !== 2) && (argc !== 3)) { return undefined; }
    const cNode = h144g05Unwrap(call.arguments[0]);
    const kNode = h144g05Unwrap(call.arguments[1]);
    const dNode = (argc === 3) ? h144g05Unwrap(call.arguments[2]) : undefined;
    let defKind: 'none' | 'empty' | 'sliceIdent' = 'none';
    let defText = '';
    if (dNode !== undefined) {
        if (h144g05IsEmptyArrLit(dNode)) {
            defKind = 'empty';
            defText = '[]any{}';
        } else if (h144g05IsIdent(dNode) && h144g05ExprIsProvenSlice(go, dNode, planCache)) {
            defKind = 'sliceIdent';
            defText = go.printNode(dNode, 0).trim();
            if (defText.includes('\n')) { return undefined; }
        } else {
            return undefined;
        }
    }
    if (m === 'safeListN') {
        if (!h144g05IsIdent(cNode) || !h144g05ExprIsProvenMap(go, cNode, planCache) || !h144g05NodeIsJsonOrigin(go, cNode, planCache)) { return undefined; }
        if ((kNode?.kind !== SyntaxKind.ArrayLiteralExpression) || ((kNode.elements?.length ?? 0) < 1)) { return undefined; }
        const keys: string[] = [];
        for (const el of kNode.elements) {
            const u = h144g05Unwrap(el);
            if ((u?.kind !== SyntaxKind.StringLiteral) || String(u.text).includes('\n')) { return undefined; }
            keys.push(JSON.stringify(u.text));
        }
        const cText = go.printNode(cNode, 0).trim();
        if (cText.includes('\n')) { return undefined; }
        return { 'kind': 'safeListN', 'goType': H144G05_LIST_TYPE, 'containerText': cText, keys, defKind, defText };
    }
    if (h144g05IsThisCall(cNode) && (cNode.expression.name?.text === 'safeDict') && ((cNode.arguments?.length === 2) || (cNode.arguments?.length === 3))) {
        const innerC = h144g05Unwrap(cNode.arguments[0]);
        const innerK = h144g05KeyKind(go, cNode.arguments[1], planCache);
        const outerK = h144g05KeyKind(go, kNode, planCache);
        if ((innerK !== undefined) && (outerK !== undefined) && h144g05IsIdent(innerC)
            && h144g05ExprIsProvenMap(go, innerC, planCache) && h144g05NodeIsJsonOrigin(go, innerC, planCache)) {
            const innerCText = go.printNode(innerC, 0).trim();
            if (!innerCText.includes('\n')) {
                return { 'kind': 'safeListNestedDict', 'goType': H144G05_LIST_TYPE, 'containerText': innerCText, 'innerKey': innerK, 'outerKey': outerK, defKind, defText };
            }
        }
    }
    if ((cNode?.kind === SyntaxKind.ElementAccessExpression) && (cNode.argumentExpression?.kind === SyntaxKind.StringLiteral)
        && (cNode.argumentExpression.text === 'info') && h144g05IsIdent(cNode.expression) && h144g05ExprIsProvenMap(go, cNode.expression, planCache)) {
        const key = h144g05KeyKind(go, kNode, planCache);
        if (key !== undefined) {
            const baseText = go.printNode(cNode.expression, 0).trim();
            if (!baseText.includes('\n')) {
                return { 'kind': 'safeListNestedDict', 'goType': H144G05_LIST_TYPE, 'containerText': baseText, 'innerKey': { 'kind': 'lit', 'text': '"info"' }, 'outerKey': key, defKind, defText };
            }
        }
    }
    if (h144g05IsIdent(cNode) && h144g05ExprIsProvenMap(go, cNode, planCache) && (kNode?.kind === SyntaxKind.StringLiteral)
        && (kNode.text === 'fees') && (cNode.text === 'order') && (defKind === 'none')) {
        const cText = go.printNode(cNode, 0).trim();
        return { 'kind': 'safeListMap', 'goType': H144G05_LIST_TYPE, 'containerText': cText, 'key': { 'kind': 'lit', 'text': '"fees"' }, defKind, defText };
    }
    if (h144g05IsIdent(cNode) && h144g05ExprIsProvenMap(go, cNode, planCache) && h144g05NodeIsJsonOrigin(go, cNode, planCache)) {
        const key = h144g05KeyKind(go, kNode, planCache);
        if (key === undefined) { return undefined; }
        const cText = go.printNode(cNode, 0).trim();
        if (cText.includes('\n')) { return undefined; }
        return { 'kind': 'safeListMap', 'goType': H144G05_LIST_TYPE, 'containerText': cText, key, defKind, defText };
    }
    if (h144g05IsGuaranteedAnyIdent(go, cNode, planCache) && h144g05NodeIsJsonOrigin(go, cNode, planCache)) {
        const key = h144g05KeyKind(go, kNode, planCache);
        if (key === undefined) { return undefined; }
        const cText = go.printNode(cNode, 0).trim();
        if (cText.includes('\n')) { return undefined; }
        return { 'kind': 'safeListMapAny', 'goType': H144G05_LIST_TYPE, 'containerText': cText, key, defKind, defText };
    }
    if (h144g05IsIdent(cNode) && h144g05ExprIsProvenSlice(go, cNode, planCache) && h144g05NodeIsJsonOrigin(go, cNode, planCache)) {
        const idx = h144g05SliceIndexExpr(go, cNode, kNode, planCache);
        if (idx === undefined) { return undefined; }
        const cText = go.printNode(cNode, 0).trim();
        if (cText.includes('\n')) { return undefined; }
        return { 'kind': 'safeListSlice', 'goType': H144G05_LIST_TYPE, 'containerText': cText, idx, defKind, defText };
    }
    return undefined;
}

function h144g05FormatExtRead (go: any, spec: any, varName: string, ind: string, declare: boolean, scope: any): string {
    const inner = ind + go.getIden(1);
    const inner2 = inner + go.getIden(1);
    const avoid = scope ? scope.getText() : '';
    if (spec.kind === 'condRebind') {
        const condText = go.printNode(spec.condNode, 0).trim();
        return [
            `${ind}if ${condText} {`,
            h144g05FormatExtRead(go, spec.trueSpec, varName, inner, false, scope),
            `${ind}} else {`,
            h144g05FormatExtRead(go, spec.falseSpec, varName, inner, false, scope),
            `${ind}}`,
        ].join('\n');
    }
    if (!declare && (spec.defText === varName) && ((spec.defKind === 'mapIdent') || (spec.defKind === 'mapIdentNonNil') || (spec.defKind === 'sliceIdent'))) {
        const nextVar = h144g05FreshName(`${varName}Next`, avoid, varName);
        const noDefSpec = { ...spec, 'defKind': 'none', 'defText': '' };
        return [
            h144g05FormatExtRead(go, noDefSpec, nextVar, ind, true, scope),
            `${ind}if ${nextVar} != nil {`,
            `${inner}${varName} = ${nextVar}`,
            `${ind}}`,
        ].join('\n');
    }
    const lines: string[] = [];
    const castType = spec.goType;
    if (declare) {
        lines.push(`${ind}var ${varName} ${castType}`);
    } else {
        const uncondOverwrite = (((spec.kind === 'safeDictMap') || (spec.kind === 'safeListMap')) && (spec.key.kind !== 'ptr'))
            || (((spec.kind === 'safeDictSlice') || (spec.kind === 'safeListSlice')) && (spec.idx.kind === 'bounded'));
        if (!uncondOverwrite) { lines.push(`${ind}${varName} = nil`); }
    }
    if (spec.kind === 'safeDictNestedList0') {
        const tmp = h144g05FreshName('listVal', avoid, varName);
        if (spec.key.kind === 'ptr') {
            lines.push(`${ind}if ${spec.key.text} != nil {`);
            lines.push(`${inner}if ${tmp}, ok := ${spec.containerText}[*${spec.key.text}].([]any); ok && ${spec.idx} < len(${tmp}) {`);
            lines.push(`${inner2}${varName}, _ = ${tmp}[${spec.idx}].(${castType})`);
            lines.push(`${inner}}`);
            lines.push(`${ind}}`);
        } else {
            lines.push(`${ind}if ${tmp}, ok := ${spec.containerText}[${spec.key.text}].([]any); ok && ${spec.idx} < len(${tmp}) {`);
            lines.push(`${inner}${varName}, _ = ${tmp}[${spec.idx}].(${castType})`);
            lines.push(`${ind}}`);
        }
    } else if ((spec.kind === 'safeDictNestedDict') || (spec.kind === 'safeListNestedDict')) {
        const tmp = h144g05FreshName('subMap', avoid, varName);
        const readOuter = (pad: string) => {
            if (spec.outerKey.kind === 'ptr') {
                lines.push(`${pad}if ${spec.outerKey.text} != nil {`);
                lines.push(`${pad}${go.getIden(1)}${varName}, _ = ${tmp}[*${spec.outerKey.text}].(${castType})`);
                lines.push(`${pad}}`);
            } else {
                lines.push(`${pad}${varName}, _ = ${tmp}[${spec.outerKey.text}].(${castType})`);
            }
        };
        if (spec.innerKey.kind === 'ptr') {
            lines.push(`${ind}if ${spec.innerKey.text} != nil {`);
            lines.push(`${inner}if ${tmp}, ok := ${spec.containerText}[*${spec.innerKey.text}].(map[string]any); ok {`);
            readOuter(inner2);
            lines.push(`${inner}}`);
            lines.push(`${ind}}`);
        } else {
            lines.push(`${ind}if ${tmp}, ok := ${spec.containerText}[${spec.innerKey.text}].(map[string]any); ok {`);
            readOuter(inner);
            lines.push(`${ind}}`);
        }
    } else if (spec.kind === 'safeDictNested3') {
        const m1 = h144g05FreshName('subMap', avoid, varName);
        const m2 = h144g05FreshName('subMap', `${avoid} ${m1}`, varName);
        lines.push(`${ind}if ${m1}, ok := ${spec.containerText}[${spec.k1}].(map[string]any); ok {`);
        lines.push(`${inner}if ${m2}, ok := ${m1}[${spec.k2}].(map[string]any); ok {`);
        lines.push(`${inner2}${varName}, _ = ${m2}[${spec.k3}].(${castType})`);
        lines.push(`${inner}}`);
        lines.push(`${ind}}`);
    } else if ((spec.kind === 'safeDictMapAny') || (spec.kind === 'safeListMapAny')) {
        const mVar = h144g05FreshName(`${spec.containerText}Map`, avoid, varName);
        lines.push(`${ind}if ${mVar}, ok := ${spec.containerText}.(map[string]any); ok {`);
        if (spec.key.kind === 'ptr') {
            lines.push(`${inner}if ${spec.key.text} != nil {`);
            lines.push(`${inner2}${varName}, _ = ${mVar}[*${spec.key.text}].(${castType})`);
            lines.push(`${inner}}`);
        } else {
            lines.push(`${inner}${varName}, _ = ${mVar}[${spec.key.text}].(${castType})`);
        }
        if (spec.defKind === 'selfAny') {
            lines.push(`${inner}if ${varName} == nil {`);
            lines.push(`${inner2}${varName} = ${mVar}`);
            lines.push(`${inner}}`);
        }
        lines.push(`${ind}}`);
    } else if ((spec.kind === 'safeDictN') || (spec.kind === 'safeListN')) {
        const kVar = h144g05FreshName('k', avoid, varName);
        const vVar = h144g05FreshName('v', avoid, varName);
        const okVar = h144g05FreshName('ok', avoid, varName);
        lines.push(`${ind}for _, ${kVar} := range []string{${spec.keys.join(', ')}} {`);
        lines.push(`${inner}if ${vVar}, ${okVar} := ${spec.containerText}[${kVar}]; ${okVar} && ${vVar} != nil && ${vVar} != "" {`);
        lines.push(`${inner2}${varName}, _ = ${vVar}.(${castType})`);
        lines.push(`${inner2}break`);
        lines.push(`${inner}}`);
        lines.push(`${ind}}`);
    } else if (spec.kind === 'safeList2Map') {
        const readOne = (k: any, pad: string) => {
            if (k.kind === 'ptr') {
                lines.push(`${pad}if ${k.text} != nil {`);
                lines.push(`${pad}${go.getIden(1)}${varName}, _ = ${spec.containerText}[*${k.text}].(${castType})`);
                lines.push(`${pad}}`);
            } else {
                lines.push(`${pad}${varName}, _ = ${spec.containerText}[${k.text}].(${castType})`);
            }
        };
        readOne(spec.k1, ind);
        lines.push(`${ind}if ${varName} == nil {`);
        readOne(spec.k2, inner);
        lines.push(`${ind}}`);
    } else if ((spec.kind === 'safeDictMap') || (spec.kind === 'safeListMap')) {
        if (spec.key.kind === 'ptr') {
            lines.push(`${ind}if ${spec.key.text} != nil {`);
            lines.push(`${inner}${varName}, _ = ${spec.containerText}[*${spec.key.text}].(${castType})`);
            lines.push(`${ind}}`);
        } else {
            lines.push(`${ind}${varName}, _ = ${spec.containerText}[${spec.key.text}].(${castType})`);
        }
    } else if ((spec.kind === 'safeDictSlice') || (spec.kind === 'safeListSlice')) {
        if (spec.idx.kind === 'bounded') {
            lines.push(`${ind}${varName}, _ = ${spec.containerText}[${spec.idx.text}].(${castType})`);
        } else if (spec.idx.kind === 'lit') {
            lines.push(`${ind}if ${spec.idx.text} < len(${spec.containerText}) {`);
            lines.push(`${inner}${varName}, _ = ${spec.containerText}[${spec.idx.text}].(${castType})`);
            lines.push(`${ind}}`);
        } else if (spec.idx.kind === 'checkedInt') {
            lines.push(`${ind}if ${spec.idx.text} >= 0 && ${spec.idx.text} < len(${spec.containerText}) {`);
            lines.push(`${inner}${varName}, _ = ${spec.containerText}[${spec.idx.text}].(${castType})`);
            lines.push(`${ind}}`);
        } else if (spec.idx.kind === 'checkedInt64') {
            lines.push(`${ind}if ${spec.idx.text} >= 0 && ${spec.idx.text} < int64(len(${spec.containerText})) {`);
            lines.push(`${inner}${varName}, _ = ${spec.containerText}[${spec.idx.text}].(${castType})`);
            lines.push(`${ind}}`);
        }
    }
    if (spec.defKind === 'empty') {
        const emptyLit = (castType === H144G05_MAP_TYPE) ? 'map[string]any{}' : '[]any{}';
        lines.push(`${ind}if ${varName} == nil {`);
        lines.push(`${inner}${varName} = ${emptyLit}`);
        lines.push(`${ind}}`);
    } else if ((spec.defKind === 'mapIdent') || (spec.defKind === 'mapIdentNonNil') || (spec.defKind === 'baseField') || (spec.defKind === 'sliceIdent')) {
        lines.push(`${ind}if ${varName} == nil {`);
        lines.push(`${inner}${varName} = ${spec.defText}`);
        lines.push(`${ind}}`);
    }
    return lines.join('\n');
}

export function installH144G05 (goTranspiler: any): void {
    if ((goTranspiler === undefined) || !h144g05InstallOnce(goTranspiler, '__h144g05Installed')) { return; }
    const planCache = new WeakMap<any, any>();
    const methodMapCache = new WeakMap<any, any>();
    const nilBoolDecls = new WeakSet<any>();
    const futureDecls = new WeakSet<any>();
    const arrayCacheDecls = new WeakSet<any>();
    const orderbookSideDecls = new WeakSet<any>();
    const printedMapDecls = new WeakSet<any>();
    const methodLookupPlans = new WeakMap<any, any>();
    let suppressGetGoLocalType = false;

    const recordPlan = (go: any, declaration: any, plan: any): any => {
        planCache.set(declaration, plan);
        go.goLocalStaticTypeCache?.delete?.(declaration);
        return plan;
    };

    const planForDecl = (go: any, declaration: any): any => {
        if ((declaration?.kind !== SyntaxKind.VariableDeclaration) || !h144g05IsIdent(declaration.name)
            || (declaration.initializer === undefined) || (declaration.parent?.parent?.kind !== SyntaxKind.FirstStatement)
            || (declaration.parent.declarations?.length !== 1)) { return undefined; }
        if (planCache.has(declaration)) { return planCache.get(declaration); }
        planCache.set(declaration, undefined);
        if (h144g05IsTestSource(declaration)) { return undefined; }
        const scope = go.goEnclosingFunction(declaration);
        if (scope === undefined) { return undefined; }
        const name = declaration.name.text as string;
        const init = h144g05Unwrap(declaration.initializer);

        if (init?.kind === SyntaxKind.ObjectLiteralExpression) {
            const mPlan = h144g05MethodMapPlan(go, declaration, methodMapCache, planCache);
            return (mPlan !== undefined) ? recordPlan(go, declaration, mPlan) : undefined;
        }

        if ((init?.kind === SyntaxKind.CallExpression) && (init.arguments?.length === 1)
            && (init.expression?.kind === SyntaxKind.PropertyAccessExpression)
            && (init.expression.expression?.kind === SyntaxKind.Identifier) && (init.expression.expression.text === 'Object')
            && (init.expression.name?.text === 'keys') && h144g05IsIdent(init.arguments[0])) {
            const mapDecl = go.goSymbolValueDecl(init.arguments[0]);
            const mPlan = (mapDecl !== undefined) ? h144g05MethodMapPlan(go, mapDecl, methodMapCache, planCache) : undefined;
            if (mPlan?.objKeysDecls?.has(declaration)) {
                return recordPlan(go, declaration, { 'kind': 'methodMapKeys', 'goType': '[]string', 'mapName': mPlan.mapName });
            }
            return undefined;
        }

        if ((init?.kind === SyntaxKind.ElementAccessExpression) && h144g05IsIdent(init.expression)) {
            const mapDecl = go.goSymbolValueDecl(init.expression);
            const mPlan = (mapDecl !== undefined) ? h144g05MethodMapPlan(go, mapDecl, methodMapCache, planCache) : undefined;
            const lInfo = mPlan?.lookupDecls?.get(declaration);
            if (lInfo !== undefined) {
                const plan = { ...lInfo, 'kind': 'methodMapLookup', 'goType': lInfo.fnType };
                methodLookupPlans.set(declaration, plan);
                return recordPlan(go, declaration, plan);
            }
            return undefined;
        }

        if (!h144g05IsThisCall(init)) { return undefined; }
        const callee = String(init.expression.name?.text ?? '');

        // 1. this.sum(...) -> this.SumInt64 / this.SumFloat64
        if ((callee === 'sum') && ((init.arguments?.length ?? 0) >= 1) && !init.arguments.some((a: any) => a.kind === SyntaxKind.SpreadElement)) {
            if (!h144g05BindingIsDistinct(go, scope, declaration, name)) { return undefined; }
            const uses = h144g05BlockIdents(go, scope, declaration, name);
            if (uses.some((n: any) => h144g05UseRebinds(n) || h144g05IsDestructuringTarget(n) || !h144g05SumUseIsSafe(go, n, n.parent))) {
                return undefined;
            }
            const intConsumer = uses.some((n: any) => (n.parent?.kind === SyntaxKind.CallExpression)
                && h144g05IsThisCall(n.parent) && (n.parent.expression.name?.text === 'intToBase16'));
            const allInt = intConsumer || init.arguments.every((a: any) => h144g05IsIntSumArg(go, a));
            const goType = allInt ? '*int64' : '*float64';
            const twin = allInt ? 'SumInt64' : 'SumFloat64';
            if (go.goTypeNameIsShadowed(scope, goType)) { return undefined; }
            return recordPlan(go, declaration, { 'kind': 'sum', goType, twin });
        }

        // 2. client.subscriptions typed locals (SubscriptionFuture / SubscriptionDict / SafeDict2)
        if (h144g05ClientIsInterfaceFrame(declaration) && ((callee === 'safeValue') || (callee === 'safeDict') || (callee === 'safeDict2'))) {
            const table = h144g05ClientSubscriptions(go, init.arguments?.[0]);
            if (table !== undefined) {
                if (!h144g05BindingIsDistinct(go, scope, declaration, name)) { return undefined; }
                const uses = h144g05BlockIdents(go, scope, declaration, name);
                if ((callee === 'safeValue') && (init.arguments.length === 2) && !go.goTypeNameIsShadowed(scope, '*Future')) {
                    let sawFutureOp = false;
                    const okFuture = uses.every((n: any) => {
                        const p = n.parent;
                        if (go.goIsNilComparisonOperand(n, p)) { return true; }
                        if (h144g05IsClientSubAssign(go, n, p)) { return true; }
                        if ((p?.kind === SyntaxKind.AwaitExpression) && (p.expression === n)) { sawFutureOp = true; return true; }
                        if (h144g05IsFutureCall(n, p)) { sawFutureOp = true; return true; }
                        if ((p?.kind === SyntaxKind.BinaryExpression) && (p.left === n) && (p.operatorToken?.kind === SyntaxKind.EqualsToken)
                            && h144g05IsReusableFutureCall(p.right)) { sawFutureOp = true; return true; }
                        return false;
                    });
                    if (okFuture && sawFutureOp) {
                        futureDecls.add(declaration);
                        return recordPlan(go, declaration, { 'kind': 'subFuture', 'goType': '*Future', table, 'keyNode': init.arguments[1] });
                    }
                }
                if (!go.goTypeNameIsShadowed(scope, H144G05_MAP_TYPE) && !h144g05HasInOpBlob(go, scope, name)) {
                    const rebinds = new Map<any, any>();
                    let hasDictSignal = (callee === 'safeDict') || (callee === 'safeDict2');
                    const okDict = uses.every((n: any) => {
                        const p = n.parent;
                        if (go.goIsNilComparisonOperand(n, p)) { return true; }
                        if (h144g05IsClientSubAssign(go, n, p)) { return true; }
                        if ((p?.kind === SyntaxKind.BinaryExpression) && (p.left === n) && (p.operatorToken?.kind === SyntaxKind.EqualsToken)) {
                            const r = h144g05Unwrap(p.right);
                            if (h144g05IsThisCall(r) && (r.expression.name?.text === 'safeDict') && (r.arguments?.length === 2)
                                && (h144g05ClientSubscriptions(go, r.arguments[0]) !== undefined)) {
                                rebinds.set(p, { 'table': h144g05ClientSubscriptions(go, r.arguments[0]), 'keyNode': r.arguments[1] });
                                hasDictSignal = true;
                                return true;
                            }
                            if (h144g05IsFreshMapExpr(r) || h144g05ExprIsProvenMap(go, r, planCache)) {
                                hasDictSignal = true;
                                return true;
                            }
                            return false;
                        }
                        if ((p?.kind === SyntaxKind.CallExpression) && (p.arguments?.includes(n)) && (p.expression !== n) && h144g05IsThisCall(p)) {
                            const cm = String(p.expression.name?.text ?? '');
                            if (/^safe[A-Z]/.test(cm) || (cm === 'cleanCache') || (cm === 'extend') || (cm === 'deepExtend') || (cm === 'isEmpty')) {
                                hasDictSignal = true;
                                return true;
                            }
                        }
                        if ((p?.kind === SyntaxKind.ElementAccessExpression) && (p.expression === n)) {
                            hasDictSignal = true;
                            return true;
                        }
                        if ((p?.kind === SyntaxKind.CallExpression) && (p.arguments?.includes(n)) && (p.expression !== n)
                            && (p.expression?.kind === SyntaxKind.PropertyAccessExpression) && (p.expression.name?.text === 'resolve')
                            && h144g05GuardedNonNil(go, n, name, planCache)) {
                            return true;
                        }
                        if ((p?.kind === SyntaxKind.ReturnStatement) && (p.expression === n) && h144g05GuardedNonNil(go, n, name, planCache)) {
                            return true;
                        }
                        return false;
                    });
                    if (okDict && hasDictSignal) {
                        if ((callee === 'safeDict2') && (init.arguments.length === 3)) {
                            return recordPlan(go, declaration, { 'kind': 'subDict2', 'goType': H144G05_MAP_TYPE, table, 'key1': init.arguments[1], 'key2': init.arguments[2], rebinds });
                        }
                        if (((callee === 'safeValue') || (callee === 'safeDict')) && (init.arguments.length === 2)) {
                            return recordPlan(go, declaration, { 'kind': 'subDict', 'goType': H144G05_MAP_TYPE, table, 'keyNode': init.arguments[1], rebinds });
                        }
                    }
                }
            }
        }

        // 3. SafeValue / SafeValue2 / SafeValueN
        if ((callee === 'safeValue') || (callee === 'safeValue2') || (callee === 'safeValueN')) {
            const argc = init.arguments?.length ?? 0;
            if ((callee === 'safeValue') && (argc === 2) && h144g05IsIdent(init.arguments[0])) {
                const mapDecl = go.goSymbolValueDecl(init.arguments[0]);
                const mPlan = (mapDecl !== undefined) ? h144g05MethodMapPlan(go, mapDecl, methodMapCache, planCache) : undefined;
                const lInfo = mPlan?.lookupDecls?.get(declaration);
                if (lInfo !== undefined) {
                    const plan = { ...lInfo, 'kind': 'methodMapLookup', 'goType': lInfo.fnType };
                    methodLookupPlans.set(declaration, plan);
                    return recordPlan(go, declaration, plan);
                }
            }
            const noDefault = ((callee === 'safeValue') && (argc === 2)) || ((callee === 'safeValueN') && (argc === 2)) || ((callee === 'safeValue2') && (argc === 3));
            if (noDefault && !go.goTypeNameIsShadowed(scope, 'bool') && h144g05BindingIsDistinct(go, scope, declaration, name)
                && !go.goSubscriptionPresenceLocal?.(declaration) && !go.goCacheField?.(init.arguments[0])
                && !go.goWsCacheOperand?.(init.arguments[0])) {
                const uses = h144g05BlockIdents(go, scope, declaration, name);
                if ((uses.length > 0) && uses.every((n: any) => go.goIsNilComparisonOperand(n, n.parent))) {
                    nilBoolDecls.add(declaration);
                    return recordPlan(go, declaration, { 'kind': 'safeValueNilOnly', 'goType': 'bool' });
                }
            }
            if ((callee === 'safeValue') && (argc === 2) && h144g05ClientIsInterfaceFrame(declaration)
                && !go.goTypeNameIsShadowed(scope, '*Future') && h144g05BindingIsDistinct(go, scope, declaration, name)) {
                const cNode = h144g05Unwrap(init.arguments[0]);
                const key = h144g05KeyKind(go, init.arguments[1], planCache);
                if ((key !== undefined) && h144g05IsIdent(cNode) && h144g05ExprIsProvenMap(go, cNode, planCache)) {
                    const uses = h144g05BlockIdents(go, scope, declaration, name);
                    let sawFutureOp = false;
                    const futureRebinds = new Map<any, any>();
                    const okFuture = (uses.length > 0) && uses.every((n: any) => {
                        const p = n.parent;
                        if (go.goIsNilComparisonOperand(n, p)) { return true; }
                        if ((p?.kind === SyntaxKind.AwaitExpression) && (p.expression === n)) { sawFutureOp = true; return true; }
                        if (h144g05IsFutureCall(n, p)) { sawFutureOp = true; return true; }
                        if ((p?.kind === SyntaxKind.BinaryExpression) && (p.left === n) && (p.operatorToken?.kind === SyntaxKind.EqualsToken)
                            && (p.parent?.kind === SyntaxKind.ExpressionStatement)) {
                            const r = h144g05Unwrap(p.right);
                            if ((r?.kind === SyntaxKind.ElementAccessExpression) && h144g05IsIdent(r.expression) && h144g05ExprIsProvenMap(go, r.expression, planCache)) {
                                const rk = h144g05KeyKind(go, r.argumentExpression, planCache);
                                const rcText = go.printNode(r.expression, 0).trim();
                                if ((rk !== undefined) && !rcText.includes('\n')) {
                                    futureRebinds.set(p, { 'containerText': rcText, 'key': rk });
                                    return true;
                                }
                            }
                        }
                        return false;
                    });
                    if (okFuture && sawFutureOp) {
                        const cText = go.printNode(cNode, 0).trim();
                        if (!cText.includes('\n')) {
                            futureDecls.add(declaration);
                            return recordPlan(go, declaration, { 'kind': 'mapFuture', 'goType': '*Future', 'containerText': cText, key, 'rebinds': futureRebinds });
                        }
                    }
                }
            }
            if ((callee === 'safeValue') && (argc === 2) && h144g05ClientIsInterfaceFrame(declaration)
                && !go.goTypeNameIsShadowed(scope, 'IOrderBookSide') && h144g05BindingIsDistinct(go, scope, declaration, name)) {
                const cNode = h144g05Unwrap(init.arguments[0]);
                const key = h144g05KeyKind(go, init.arguments[1], planCache);
                if ((key !== undefined) && h144g05IsIdent(cNode)) {
                    const cType = h144g05IdentType(go, cNode, planCache);
                    const cDecl = go.goSymbolValueDecl(cNode);
                    const cInit = (cDecl?.kind === SyntaxKind.VariableDeclaration) ? h144g05Unwrap(cDecl.initializer) : undefined;
                    const isOrderbook = (cType === 'OrderBookInterface') || (cType === 'ccxt.OrderBookInterface')
                        || ((cInit?.kind === SyntaxKind.ElementAccessExpression) && (cInit.expression?.kind === SyntaxKind.PropertyAccessExpression)
                            && (cInit.expression.expression?.kind === SyntaxKind.ThisKeyword) && (cInit.expression.name?.text === 'orderbooks'));
                    if (isOrderbook) {
                        const uses = h144g05BlockIdents(go, scope, declaration, name);
                        const okSide = (uses.length > 0) && uses.every((n: any) => {
                            const p = n.parent;
                            return (p?.kind === SyntaxKind.PropertyAccessExpression) && (p.expression === n)
                                && (p.name?.text === 'store') && (p.parent?.kind === SyntaxKind.CallExpression) && (p.parent.expression === p);
                        });
                        if (okSide) {
                            const cText = go.printNode(cNode, 0).trim();
                            if (!cText.includes('\n')) {
                                orderbookSideDecls.add(declaration);
                                return recordPlan(go, declaration, { 'kind': 'orderbookSide', 'goType': 'IOrderBookSide', 'containerText': cText, key });
                            }
                        }
                    }
                }
            }
            if ((callee === 'safeValue') && (argc === 2) && h144g05ClientIsInterfaceFrame(declaration)
                && !go.goTypeNameIsShadowed(scope, '*ArrayCache') && h144g05BindingIsDistinct(go, scope, declaration, name)) {
                const cNode = h144g05Unwrap(init.arguments[0]);
                const key = h144g05KeyKind(go, init.arguments[1], planCache);
                if ((key !== undefined) && h144g05IsIdent(cNode) && h144g05ExprIsProvenMap(go, cNode, planCache)) {
                    const uses = h144g05BlockIdents(go, scope, declaration, name);
                    let sawNewCache = false;
                    const okCache = (uses.length > 0) && uses.every((n: any) => {
                        const p = n.parent;
                        if (go.goIsNilComparisonOperand(n, p)) { return true; }
                        if ((p?.kind === SyntaxKind.BinaryExpression) && (p.left === n) && (p.operatorToken?.kind === SyntaxKind.EqualsToken)
                            && h144g05IsNewArrayCacheExpr(p.right)) { sawNewCache = true; return true; }
                        if ((p?.kind === SyntaxKind.BinaryExpression) && (p.right === n) && (p.operatorToken?.kind === SyntaxKind.EqualsToken)
                            && (p.left?.kind === SyntaxKind.ElementAccessExpression)) { return true; }
                        if ((p?.kind === SyntaxKind.PropertyAccessExpression) && (p.expression === n) && (p.name?.text === 'append')
                            && (p.parent?.kind === SyntaxKind.CallExpression) && (p.parent.expression === p)) { return true; }
                        if ((p?.kind === SyntaxKind.CallExpression) && (p.arguments?.includes(n)) && (p.expression?.kind === SyntaxKind.PropertyAccessExpression)
                            && (p.expression.name?.text === 'resolve')) { return true; }
                        return false;
                    });
                    if (okCache && sawNewCache) {
                        const cText = go.printNode(cNode, 0).trim();
                        if (!cText.includes('\n')) {
                            arrayCacheDecls.add(declaration);
                            return recordPlan(go, declaration, { 'kind': 'mapArrayCache', 'goType': '*ArrayCache', 'containerText': cText, key });
                        }
                    }
                }
            }
            if ((callee === 'safeValue') && ((argc === 2) || (argc === 3)) && !go.goTypeNameIsShadowed(scope, H144G05_MAP_TYPE)
                && !h144g05HasInOpBlob(go, scope, name) && h144g05BindingIsDistinct(go, scope, declaration, name)) {
                const cNode = h144g05Unwrap(init.arguments[0]);
                const kNode = h144g05Unwrap(init.arguments[1]);
                const dNode = (argc === 3) ? h144g05Unwrap(init.arguments[2]) : undefined;
                const uses = h144g05BlockIdents(go, scope, declaration, name);
                if ((argc === 2) && h144g05IsIdent(cNode) && ((cNode.text === 'order') || (cNode.text === 'trade')) && h144g05ExprIsProvenMap(go, cNode, planCache)
                    && (kNode?.kind === SyntaxKind.StringLiteral) && (kNode.text === 'fee') && (uses.length > 0)) {
                    const okFee = uses.every((n: any) => {
                        const p = n.parent;
                        if (go.goIsNilComparisonOperand(n, p)) { return true; }
                        if (!h144g05GuardedNonNil(go, n, name, planCache)) { return false; }
                        if ((p?.kind === SyntaxKind.BinaryExpression) && (p.operatorToken?.kind === SyntaxKind.EqualsToken)
                            && (p.right === n) && (p.left?.kind === SyntaxKind.ElementAccessExpression)) { return true; }
                        if ((p?.kind === SyntaxKind.CallExpression) && h144g05IsThisCall(p) && (p.expression.name?.text === 'extend')
                            && (p.arguments?.length === 2) && (p.arguments[1] === n) && h144g05IsEmptyObjLit(p.arguments[0])) { return true; }
                        return false;
                    });
                    if (okFee) {
                        return recordPlan(go, declaration, { 'kind': 'safeDictMap', 'goType': H144G05_MAP_TYPE, 'containerText': go.printNode(cNode, 0).trim(), 'key': { 'kind': 'lit', 'text': '"fee"' }, 'defKind': 'none', 'defText': '', 'rebindSpecs': new Map() });
                    }
                }
                const allSafeStrKeyUses = (uses.length > 0) && uses.every((n: any) => {
                    const p = n.parent;
                    return (p?.kind === SyntaxKind.CallExpression) && (p.arguments?.length >= 2) && (p.arguments[0] === n)
                        && (h144g05Unwrap(p.arguments[1])?.kind === SyntaxKind.StringLiteral)
                        && h144g05IsThisCall(p) && /^safe[A-Z]/.test(String(p.expression.name?.text ?? ''));
                });
                if ((argc === 2) && allSafeStrKeyUses) {
                    const fieldText = h144g05BaseMapField(go, cNode);
                    const key = h144g05KeyKind(go, kNode, planCache);
                    if ((key !== undefined) && ((fieldText !== undefined) || (h144g05IsIdent(cNode) && h144g05ExprIsProvenMap(go, cNode, planCache)))) {
                        const cText = fieldText ?? go.printNode(cNode, 0).trim();
                        if (!cText.includes('\n')) {
                            return recordPlan(go, declaration, { 'kind': 'safeDictMap', 'goType': H144G05_MAP_TYPE, 'containerText': cText, key, 'defKind': 'none', 'defText': '', 'rebindSpecs': new Map() });
                        }
                    }
                    if (h144g05IsThisCall(cNode) && (cNode.expression.name?.text === 'safeValue') && (cNode.arguments?.length === 2)
                        && (kNode?.kind === SyntaxKind.StringLiteral) && !String(kNode.text).includes('\n')) {
                        const c2 = h144g05Unwrap(cNode.arguments[0]);
                        const k2 = h144g05Unwrap(cNode.arguments[1]);
                        if (h144g05IsThisCall(c2) && (c2.expression.name?.text === 'safeValue') && (c2.arguments?.length === 2)
                            && (k2?.kind === SyntaxKind.StringLiteral) && !String(k2.text).includes('\n')) {
                            const c1 = h144g05Unwrap(c2.arguments[0]);
                            const k1 = h144g05Unwrap(c2.arguments[1]);
                            const f1 = h144g05BaseMapField(go, c1);
                            if ((f1 !== undefined) && (k1?.kind === SyntaxKind.StringLiteral) && !String(k1.text).includes('\n')) {
                                return recordPlan(go, declaration, { 'kind': 'safeDictNested3', 'goType': H144G05_MAP_TYPE, 'containerText': f1, 'k1': JSON.stringify(k1.text), 'k2': JSON.stringify(k2.text), 'k3': JSON.stringify(kNode.text), 'defKind': 'none', 'defText': '', 'rebindSpecs': new Map() });
                            }
                        }
                    }
                }
                if ((argc === 2) && !go.goTypeNameIsShadowed(scope, H144G05_LIST_TYPE)
                    && (cNode?.kind === SyntaxKind.ElementAccessExpression) && (cNode.argumentExpression?.kind === SyntaxKind.StringLiteral)
                    && (cNode.argumentExpression.text === 'info') && h144g05IsIdent(cNode.expression) && h144g05ExprIsProvenMap(go, cNode.expression, planCache)
                    && (uses.length > 0)) {
                    const key = h144g05KeyKind(go, kNode, planCache);
                    const okInArray = (key !== undefined) && uses.every((n: any) => {
                        const p = n.parent;
                        return (p?.kind === SyntaxKind.CallExpression) && (p.arguments?.length === 2) && (p.arguments[1] === n)
                            && h144g05IsThisCall(p) && (p.expression.name?.text === 'inArray');
                    });
                    if (okInArray) {
                        const baseText = go.printNode(cNode.expression, 0).trim();
                        if (!baseText.includes('\n')) {
                            return recordPlan(go, declaration, { 'kind': 'safeListNestedDict', 'goType': H144G05_LIST_TYPE, 'containerText': baseText, 'innerKey': { 'kind': 'lit', 'text': '"info"' }, 'outerKey': key, 'defKind': 'none', 'defText': '', 'rebindSpecs': new Map() });
                        }
                    }
                }
                if ((argc === 3) && (h144g05BaseMapField(go, cNode) === 'this.Options') && h144g05IsEmptyObjLit(dNode) && (uses.length > 0)) {
                    const key = h144g05KeyKind(go, kNode, planCache);
                    const okOpts = (key !== undefined) && uses.every((n: any) => {
                        const p = n.parent;
                        return (p?.kind === SyntaxKind.CallExpression) && (p.arguments?.[0] === n) && h144g05IsThisCall(p) && /^safe[A-Z]/.test(String(p.expression.name?.text ?? ''));
                    });
                    if (okOpts) {
                        return recordPlan(go, declaration, { 'kind': 'safeDictMap', 'goType': H144G05_MAP_TYPE, 'containerText': 'this.Options', key, 'defKind': 'empty', 'defText': 'map[string]any{}', 'rebindSpecs': new Map() });
                    }
                }
            }
        }

        // 4. Expanded SafeDict / SafeDictN
        if ((callee === 'safeDict') || (callee === 'safeDictN')) {
            const spec = h144g05SafeDictSpec(go, init, planCache);
            if (spec === undefined) { return undefined; }
            if (go.goTypeNameIsShadowed(scope, H144G05_MAP_TYPE) || h144g05HasInOpBlob(go, scope, name)
                || !h144g05BindingIsDistinct(go, scope, declaration, name)) { return undefined; }
            const nilFillIf = (spec.defKind === 'none') ? h144g05NextStmtFillsNilDict(declaration, name) : undefined;
            const safeAfterPos = (nilFillIf !== undefined) ? nilFillIf.end : -1;
            const allowInfoProp = (spec.defKind === 'mapIdent') || (spec.defKind === 'mapIdentNonNil') || (spec.defKind === 'baseField') || (spec.defKind === 'empty');
            const rebindSpecs = new Map<any, any>();
            const uses = h144g05BlockIdents(go, scope, declaration, name);
            planCache.set(declaration, { 'goType': H144G05_MAP_TYPE });
            const unsafe = uses.some((n: any) => {
                const parent = n.parent;
                if ((parent?.kind === SyntaxKind.BinaryExpression) && (parent.left === n) && (parent.operatorToken?.kind === SyntaxKind.EqualsToken)) {
                    if (h144g05IsFreshMapExpr(parent.right) || h144g05ExprIsProvenMap(go, parent.right, planCache) || h144g05DictReturningCall(go, parent.right)) { return false; }
                    if (parent.parent?.kind === SyntaxKind.ExpressionStatement) {
                        const wSpec = h144g05SafeDictSpec(go, parent.right, planCache);
                        if (wSpec !== undefined) {
                            rebindSpecs.set(parent, wSpec);
                            return false;
                        }
                        const rUnwrapped = h144g05Unwrap(parent.right);
                        if ((rUnwrapped?.kind === SyntaxKind.ConditionalExpression) && h144g05IsIdent(h144g05Unwrap(rUnwrapped.condition))
                            && (h144g05IdentType(go, rUnwrapped.condition, planCache) === 'bool')) {
                            const tSpec = h144g05SafeDictSpec(go, rUnwrapped.whenTrue, planCache);
                            const fSpec = h144g05SafeDictSpec(go, rUnwrapped.whenFalse, planCache);
                            if ((tSpec !== undefined) && (fSpec !== undefined)) {
                                rebindSpecs.set(parent, { 'kind': 'condRebind', 'condNode': rUnwrapped.condition, 'trueSpec': tSpec, 'falseSpec': fSpec });
                                return false;
                            }
                        }
                    }
                    return true;
                }
                if ((parent?.kind === SyntaxKind.BinaryExpression) && (parent.right === n) && (parent.operatorToken?.kind === SyntaxKind.InKeyword)) { return true; }
                if (h144g05UseRebinds(n) || h144g05IsDestructuringTarget(n)) { return true; }
                if ((spec.defKind === 'empty') || (spec.defKind === 'mapIdentNonNil') || (spec.defKind === 'baseField')) { return false; }
                if ((safeAfterPos >= 0) && (n.pos >= safeAfterPos)) { return false; }
                return !h144g05IsNilSafeDictUse(go, n, parent, name, scope, allowInfoProp, planCache);
            });
            if (unsafe) { planCache.set(declaration, undefined); return undefined; }
            return recordPlan(go, declaration, { ...spec, rebindSpecs });
        }

        // 5. Expanded SafeList / SafeList2 / SafeListN
        if ((callee === 'safeList') || (callee === 'safeList2') || (callee === 'safeListN')) {
            const spec = h144g05SafeListSpec(go, init, planCache);
            if (spec === undefined) { return undefined; }
            if (go.goTypeNameIsShadowed(scope, H144G05_LIST_TYPE) || !h144g05BindingIsDistinct(go, scope, declaration, name)) { return undefined; }
            const nilFillIf = (spec.defKind === 'none') ? h144g05NextStmtFillsNilList(declaration, name) : undefined;
            const safeAfterPos = (nilFillIf !== undefined) ? nilFillIf.end : -1;
            const rebindSpecs = new Map<any, any>();
            const uses = h144g05BlockIdents(go, scope, declaration, name);
            planCache.set(declaration, { 'goType': H144G05_LIST_TYPE });
            const unsafe = uses.some((n: any) => {
                const parent = n.parent;
                if ((parent?.kind === SyntaxKind.PropertyAccessExpression) && (parent.expression === n) && (parent.name?.text === 'push')) {
                    return !go.goIsNativeAppendShape(n, parent.parent);
                }
                if ((parent?.kind === SyntaxKind.BinaryExpression) && (parent.left === n) && (parent.operatorToken?.kind === SyntaxKind.EqualsToken)) {
                    const rUnwrapped = h144g05Unwrap(parent.right);
                    if (h144g05ExprIsProvenSlice(go, rUnwrapped, planCache) || (rUnwrapped?.kind === SyntaxKind.ArrayLiteralExpression)
                        || (h144g05IsThisCall(rUnwrapped) && (rUnwrapped.expression.name?.text === 'arrayConcat'))
                        || (go.goTypeOfInitializer(parent.right, go.printNode(parent.right, 0)) === H144G05_LIST_TYPE)) { return false; }
                    if (parent.parent?.kind === SyntaxKind.ExpressionStatement) {
                        const wSpec = h144g05SafeListSpec(go, parent.right, planCache);
                        if (wSpec !== undefined) {
                            rebindSpecs.set(parent, wSpec);
                            return false;
                        }
                    }
                    return true;
                }
                if (h144g05UseRebinds(n) || h144g05IsDestructuringTarget(n)) { return true; }
                if ((spec.defKind === 'empty') || (spec.defKind === 'sliceIdent')) { return false; }
                if ((safeAfterPos >= 0) && (n.pos >= safeAfterPos)) { return false; }
                if ((parent?.kind === SyntaxKind.BinaryExpression) && (parent.operatorToken?.kind === SyntaxKind.EqualsToken)
                    && (parent.right === n) && (parent.left?.kind === SyntaxKind.ElementAccessExpression)
                    && h144g05GuardedNonNil(go, n, name, planCache)) { return false; }
                if ((parent?.kind === SyntaxKind.BinaryExpression) && (parent.operatorToken?.kind === SyntaxKind.EqualsToken)
                    && (parent.right === n) && h144g05IsIdent(parent.left)) {
                    const tDecl = go.goSymbolValueDecl(parent.left);
                    if ((tDecl !== undefined) && (h144g05IdentType(go, parent.left, planCache) === H144G05_LIST_TYPE)) { return false; }
                    if ((tDecl?.kind === SyntaxKind.VariableDeclaration) && h144g05IsIdent(tDecl.name)) {
                        const tUses = h144g05BlockIdents(go, scope, tDecl, tDecl.name.text);
                        const tOk = (tUses.length > 0) && tUses.every((tn: any) => {
                            const tp = tn.parent;
                            if ((tp?.kind === SyntaxKind.BinaryExpression) && (tp.left === tn) && (tp.operatorToken?.kind === SyntaxKind.EqualsToken)) { return true; }
                            if ((tp?.kind === SyntaxKind.CallExpression) && (tp.arguments?.[0] === tn) && h144g05IsThisCall(tp)) {
                                const tm = String(tp.expression.name?.text ?? '');
                                return /^parse[A-Z]/.test(tm) || /^safe[A-Z]/.test(tm) || (tm === 'arrayConcat') || /^filterBy/.test(tm);
                            }
                            return false;
                        });
                        if (tOk) { return false; }
                    }
                }
                return !h144g05IsNilSafeListUse(go, n, parent, name);
            });
            if (unsafe) { planCache.set(declaration, undefined); return undefined; }
            return recordPlan(go, declaration, { ...spec, rebindSpecs });
        }

        return undefined;
    };

    h144g05InstAround(goTranspiler, 'getGoLocalType', function (this: any, prev, declaration, parsedValue) {
        const known = prev.call(this, declaration, parsedValue);
        if (suppressGetGoLocalType) { return known; }
        const plan = planCache.get(declaration);
        if (plan !== undefined) {
            if ((known === 'any') || (plan.kind === 'methodMap') || (plan.kind === 'methodMapKeys')) { return plan.goType; }
        }
        return known;
    });

    h144g05InstAround(goTranspiler, 'goDeclaredTypeOfIdentifier', function (this: any, prev, node) {
        const known = prev.call(this, node);
        if (node?.kind !== SyntaxKind.Identifier) { return known; }
        const decl = this.goSymbolValueDecl(node);
        if (decl === undefined) { return known; }
        const plan = planCache.get(decl);
        if (plan !== undefined) {
            if ((known === undefined) || (plan.kind === 'methodMap') || (plan.kind === 'methodMapKeys')) { return plan.goType; }
        }
        return known;
    });

    h144g05InstAround(goTranspiler, 'goWsCacheReceiverIsCallable', function (this: any, prev, receiver, type) {
        if (prev.call(this, receiver, type)) { return true; }
        if (receiver?.kind === SyntaxKind.Identifier) {
            const decl = this.goSymbolValueDecl(receiver);
            if ((decl !== undefined) && arrayCacheDecls.has(decl)) { return true; }
        }
        return false;
    });

    h144g05InstAround(goTranspiler, 'printAwaitExpression', function (this: any, prev, node, identation) {
        const operand = this.goUnwrapParenthesizedNode(node?.expression);
        if (operand?.kind === SyntaxKind.Identifier) {
            const decl = this.goSymbolValueDecl(operand);
            if ((decl !== undefined) && futureDecls.has(decl)) {
                return `(<-${this.printNode(operand, 0)}.Await())`;
            }
        }
        return prev.call(this, node, identation);
    });

    h144g05InstAround(goTranspiler, 'printCallExpression', function (this: any, prev, node, identation) {
        const callee = node?.expression;
        if ((callee?.kind === SyntaxKind.PropertyAccessExpression) && (callee.name?.text === 'call')
            && (callee.expression?.kind === SyntaxKind.Identifier) && ((node.arguments?.length ?? 0) >= 1)
            && (node.arguments[0]?.kind === SyntaxKind.ThisKeyword)) {
            const decl = this.goSymbolValueDecl(callee.expression);
            const lPlan = (decl !== undefined) ? methodLookupPlans.get(decl) : undefined;
            if (lPlan !== undefined) {
                const fnName = this.printNode(callee.expression, 0).trim();
                const printedArgs = node.arguments.slice(1).map((a: any) => this.printNode(a, 0).trim()).join(', ');
                return `${fnName}(${printedArgs})`;
            }
        }
        const printed = prev.call(this, node, identation);
        if ((typeof printed === 'string') && (callee?.kind === SyntaxKind.PropertyAccessExpression)
            && (callee.expression?.kind === SyntaxKind.Identifier)
            && ((callee.name?.text === 'resolve') || (callee.name?.text === 'reject'))) {
            const decl = this.goSymbolValueDecl(callee.expression);
            if ((decl !== undefined) && futureDecls.has(decl)) {
                const recv = this.printNode(callee.expression, 0).trim();
                const needle = `${recv}.(*Future).`;
                if (printed.includes(needle)) {
                    return printed.replace(needle, `${recv}.`);
                }
            }
        }
        if ((typeof printed === 'string') && (callee?.kind === SyntaxKind.PropertyAccessExpression)
            && (callee.expression?.kind === SyntaxKind.Identifier)
            && (callee.name?.text === 'store')) {
            const decl = this.goSymbolValueDecl(callee.expression);
            if ((decl !== undefined) && orderbookSideDecls.has(decl)) {
                const recv = this.printNode(callee.expression, 0).trim();
                for (const needle of [ `${recv}.(ccxt.IOrderBookSide).`, `${recv}.(IOrderBookSide).` ]) {
                    if (printed.includes(needle)) {
                        return printed.replace(needle, `${recv}.`);
                    }
                }
            }
        }
        return printed;
    });

    h144g05InstAround(goTranspiler, 'printBinaryExpression', function (this: any, prev, node, identation) {
        const op = node?.operatorToken?.kind;
        if ((op === SyntaxKind.EqualsEqualsToken) || (op === SyntaxKind.ExclamationEqualsToken)
            || (op === SyntaxKind.EqualsEqualsEqualsToken) || (op === SyntaxKind.ExclamationEqualsEqualsToken)) {
            const operand = (node.left?.kind === SyntaxKind.Identifier) ? node.left : node.right;
            if ((operand?.kind === SyntaxKind.Identifier) && this.goIsNilComparisonOperand(operand, node)) {
                const decl = this.goSymbolValueDecl(operand);
                if ((decl !== undefined) && nilBoolDecls.has(decl)) {
                    const absent = (op === SyntaxKind.EqualsEqualsToken) || (op === SyntaxKind.EqualsEqualsEqualsToken);
                    return (absent ? '!' : '') + this.printNode(operand, 0).trim();
                }
                if ((decl !== undefined) && methodLookupPlans.has(decl)) {
                    const absent = (op === SyntaxKind.EqualsEqualsToken) || (op === SyntaxKind.EqualsEqualsEqualsToken);
                    return `${this.printNode(operand, 0).trim()} ${absent ? '==' : '!='} nil`;
                }
            }
        }
        return prev.call(this, node, identation);
    });

    h144g05InstAround(goTranspiler, 'printVariableDeclarationList', function (this: any, prev, node, identation) {
        const declaration = (node?.declarations?.length === 1) ? node.declarations[0] : undefined;
        if ((declaration === undefined) || (declaration.initializer === undefined) || !h144g05IsIdent(declaration.name)) {
            return prev.call(this, node, identation);
        }
        const ind = this.getIden(identation);
        const v = this.printNode(declaration.name, 0).trim();
        const init = h144g05Unwrap(declaration.initializer);
        const isRefinement = (init?.kind === SyntaxKind.ObjectLiteralExpression)
            || ((init?.kind === SyntaxKind.CallExpression) && (init.expression?.kind === SyntaxKind.PropertyAccessExpression) && (init.expression.name?.text === 'keys'));

        if (isRefinement) {
            const plan = planForDecl(this, declaration);
            if (plan?.kind === 'methodMap') {
                const printed = prev.call(this, node, identation);
                if (typeof printed === 'string') {
                    for (const oldPrefix of [ `${ind}var ${v} ${plan.goType} = map[string]any{`, `${ind}var ${v} map[string]any = map[string]any{` ]) {
                        if (printed.startsWith(oldPrefix)) {
                            return `${ind}var ${v} ${plan.goType} = ${plan.goType}{` + printed.slice(oldPrefix.length);
                        }
                    }
                }
                return printed;
            }
            if (plan?.kind === 'methodMapKeys') {
                return [
                    `${ind}var ${v} []string = nil`,
                    `${ind}if ${plan.mapName} != nil {`,
                    `${ind}\t${v} = make([]string, 0, len(${plan.mapName}))`,
                    `${ind}\tfor objectKey := range ${plan.mapName} {`,
                    `${ind}\t\t${v} = append(${v}, objectKey)`,
                    `${ind}\t}`,
                    `${ind}}`,
                ].join('\n');
            }
            return prev.call(this, node, identation);
        }

        suppressGetGoLocalType = true;
        let printed: any;
        try {
            printed = prev.call(this, node, identation);
        } finally {
            suppressGetGoLocalType = false;
        }
        if ((typeof printed !== 'string') || !printed.startsWith(`${ind}var ${v} any =`)) {
            if ((typeof printed === 'string') && printed.startsWith(`${ind}var ${v} map[string]any`)) {
                printedMapDecls.add(declaration);
            }
            return printed;
        }
        const plan = planForDecl(this, declaration);
        if (plan === undefined) { return printed; }

        if (plan.kind === 'methodMapLookup') {
            if (plan.key.kind === 'ptr') {
                return `${ind}var ${v} ${plan.fnType}\n${ind}if ${plan.key.text} != nil {\n${ind}${this.getIden(1)}${v} = ${plan.mapName}[*${plan.key.text}]\n${ind}}`;
            }
            return `${ind}var ${v} ${plan.fnType} = ${plan.mapName}[${plan.key.text}]`;
        }

        if (plan.kind === 'sum') {
            const rhs = this.printNode(declaration.initializer, identation).trimStart();
            if (rhs.startsWith('this.Sum(')) {
                return `${ind}var ${v} ${plan.goType} = this.${plan.twin}(${rhs.slice('this.Sum('.length)}`;
            }
            return printed;
        }

        if (plan.kind === 'subFuture') {
            const owner = h144g05SubOwner(this, plan.table);
            const keyText = this.printNode(plan.keyNode, 0).trim();
            return `${ind}var ${v} *Future = ${owner}.SubscriptionFuture(${keyText})`;
        }

        if (plan.kind === 'subDict') {
            const owner = h144g05SubOwner(this, plan.table);
            const keyText = this.printNode(plan.keyNode, 0).trim();
            return `${ind}var ${v} map[string]any = ${owner}.SubscriptionDict(${keyText})`;
        }

        if (plan.kind === 'subDict2') {
            const owner = h144g05SubOwner(this, plan.table);
            const k1 = this.printNode(plan.key1, 0).trim();
            const k2 = this.printNode(plan.key2, 0).trim();
            return `${ind}var ${v} map[string]any = ${owner}.SubscriptionDict(${k1})\n${ind}if ${v} == nil {\n${ind}${this.getIden(1)}${v} = ${owner}.SubscriptionDict(${k2})\n${ind}}`;
        }

        if (plan.kind === 'safeValueNilOnly') {
            const rhs = this.printNode(declaration.initializer, identation).trimStart();
            return `${ind}var ${v} bool = ${rhs} != nil`;
        }

        if (plan.kind === 'orderbookSide') {
            const inner = ind + this.getIden(1);
            if (plan.key.kind === 'ptr') {
                return [
                    `${ind}var ${v} IOrderBookSide`,
                    `${ind}if ${plan.key.text} != nil && *${plan.key.text} == "bids" {`,
                    `${inner}${v} = ${plan.containerText}.GetBids()`,
                    `${ind}} else if ${plan.key.text} != nil && *${plan.key.text} == "asks" {`,
                    `${inner}${v} = ${plan.containerText}.GetAsks()`,
                    `${ind}}`,
                ].join('\n');
            }
            return [
                `${ind}var ${v} IOrderBookSide`,
                `${ind}if ${plan.key.text} == "bids" {`,
                `${inner}${v} = ${plan.containerText}.GetBids()`,
                `${ind}} else if ${plan.key.text} == "asks" {`,
                `${inner}${v} = ${plan.containerText}.GetAsks()`,
                `${ind}}`,
            ].join('\n');
        }

        if ((plan.kind === 'mapFuture') || (plan.kind === 'mapArrayCache')) {
            const inner = ind + this.getIden(1);
            if (plan.key.kind === 'ptr') {
                return `${ind}var ${v} ${plan.goType}\n${ind}if ${plan.key.text} != nil {\n${inner}${v}, _ = ${plan.containerText}[*${plan.key.text}].(${plan.goType})\n${ind}}`;
            }
            return `${ind}var ${v} ${plan.goType}\n${ind}${v}, _ = ${plan.containerText}[${plan.key.text}].(${plan.goType})`;
        }

        const scope = this.goEnclosingFunction(declaration);
        return h144g05FormatExtRead(this, plan, v, ind, true, scope);
    });

    h144g05InstAround(goTranspiler, 'printExpressionStatement', function (this: any, prev, node, identation) {
        const expr = node?.expression;
        if ((expr?.kind === SyntaxKind.BinaryExpression) && (expr.operatorToken?.kind === SyntaxKind.EqualsToken) && h144g05IsIdent(expr.left)) {
            const leftDecl = this.goSymbolValueDecl(expr.left);
            const plan = (leftDecl !== undefined) ? planCache.get(leftDecl) : undefined;
            if (plan !== undefined) {
                const ind = this.getIden(identation);
                const v = this.printNode(expr.left, 0).trim();
                if (((plan.kind === 'subDict') || (plan.kind === 'subDict2')) && plan.rebinds?.has(expr)) {
                    const r = plan.rebinds.get(expr);
                    const owner = h144g05SubOwner(this, r.table);
                    const keyText = this.printNode(r.keyNode, 0).trim();
                    return this.printNodeCommentsIfAny(node, identation, `${ind}${v} = ${owner}.SubscriptionDict(${keyText})`);
                }
                if ((plan.kind === 'mapFuture') && plan.rebinds?.has(expr)) {
                    const r = plan.rebinds.get(expr);
                    const inner = ind + this.getIden(1);
                    const out = (r.key.kind === 'ptr')
                        ? `${ind}if ${r.key.text} != nil {\n${inner}${v}, _ = ${r.containerText}[*${r.key.text}].(*Future)\n${ind}}`
                        : `${ind}${v}, _ = ${r.containerText}[${r.key.text}].(*Future)`;
                    return this.printNodeCommentsIfAny(node, identation, out);
                }
                if (plan.rebindSpecs?.has(expr)) {
                    const wSpec = plan.rebindSpecs.get(expr);
                    const scope = this.goEnclosingFunction(node);
                    return this.printNodeCommentsIfAny(node, identation, h144g05FormatExtRead(this, wSpec, v, ind, false, scope));
                }
            }
        }
        const printed = prev.call(this, node, identation);
        // Lower `this.handleDeltas(side, this.safeList(m, 'k', []))` when our typing turned `m` into a JSON-origin map[string]any.
        if ((typeof printed === 'string') && printed.includes('SafeList')) {
            const call = h144g05Unwrap(expr);
            if (h144g05IsThisCall(call) && (call.expression.name?.text === 'handleDeltas') && (call.arguments?.length === 2)) {
                const arg = h144g05Unwrap(call.arguments[1]);
                if (h144g05IsThisCall(arg) && (arg.expression.name?.text === 'safeList') && (arg.arguments?.length === 3)
                    && h144g05IsEmptyArrLit(arg.arguments[2])
                    && (arg.arguments[1]?.kind === SyntaxKind.StringLiteral) && /^[A-Za-z0-9_.:-]+$/.test(arg.arguments[1].text)) {
                    const recv = h144g05Unwrap(arg.arguments[0]);
                    const rDecl = h144g05IsIdent(recv) ? this.goSymbolValueDecl(recv) : undefined;
                    if (h144g05IsIdent(recv) && ((h144g05IdentType(this, recv, planCache) === H144G05_MAP_TYPE) || ((rDecl !== undefined) && printedMapDecls.has(rDecl)))) {
                        const scope = this.goEnclosingFunction(node);
                        let jsonMapOk = h144g05NodeIsJsonOrigin(this, recv, planCache);
                        if (!jsonMapOk && (rDecl?.kind === SyntaxKind.VariableDeclaration) && (scope !== undefined)) {
                            const rInit = h144g05Unwrap(rDecl.initializer);
                            const isJsonDictExpr = (e: any): boolean => {
                                const u = h144g05Unwrap(e);
                                if (h144g05IsEmptyObjLit(u) || h144g05NodeIsJsonOrigin(this, u, planCache)) { return true; }
                                return h144g05IsThisCall(u) && ((u.expression.name?.text === 'safeDict') || (u.expression.name?.text === 'safeDict2') || (u.expression.name?.text === 'safeDictN'))
                                    && (u.arguments?.length >= 1) && h144g05NodeIsJsonOrigin(this, u.arguments[0], planCache);
                            };
                            if (isJsonDictExpr(rInit)) {
                                jsonMapOk = this.goScopeIdents(scope, recv.text).every((id: any) => {
                                    if (id === rDecl.name) { return true; }
                                    const p = id.parent;
                                    if ((p?.kind === SyntaxKind.ElementAccessExpression) && (p.expression === id) && this.isGoElementAccessAssignmentTarget(p)) { return false; }
                                    if ((p?.kind === SyntaxKind.BinaryExpression) && (p.left === id) && (p.operatorToken?.kind === SyntaxKind.EqualsToken)) {
                                        return isJsonDictExpr(p.right);
                                    }
                                    return true;
                                });
                            }
                        }
                        if (jsonMapOk) {
                            const recvText = this.printNode(recv, 0).trim();
                            const keyLit = JSON.stringify(arg.arguments[1].text);
                            const tail = `(${recvText}, ${keyLit}, []any{})`;
                            const wrap = [
                                `this.SafeListSlice${tail}`,
                                `SafeListTypedDefault${tail}`,
                                `ccxt.SafeListTypedDefault${tail}`,
                                `ListTyped(this.SafeList${tail})`,
                                `ccxt.ListTyped(this.SafeList${tail})`,
                                `ArrayTyped(this.SafeList${tail})`,
                                `ccxt.ArrayTyped(this.SafeList${tail})`,
                                `this.SafeList${tail}`,
                            ].find((w) => printed.includes(w));
                            const at = (wrap !== undefined) ? printed.indexOf(wrap) : -1;
                            if ((wrap !== undefined) && (at >= 0) && (printed.indexOf(wrap, at + 1) < 0)) {
                                const dName = h144g05FreshName(`deltas${this.getLineBasedSuffix(node)}`, scope ? scope.getText() : '', recvText);
                                const ind = this.getIden(identation);
                                const inner = this.getIden(identation + 1);
                                const lineStart = printed.lastIndexOf('\n', at) + 1;
                                const hoist = `${ind}var ${dName} []any\n${ind}${dName}, _ = ${recvText}[${keyLit}].([]any)\n${ind}if ${dName} == nil {\n${inner}${dName} = []any{}\n${ind}}\n`;
                                return printed.substring(0, lineStart) + hoist + printed.substring(lineStart, at) + dName + printed.substring(at + wrap.length);
                            }
                        }
                    }
                }
            }
        }
        return printed;
    });
}

// ---- H144-G06: Extended Go nil-init & zero-init local typing + guarded pointer equality ----
const h144g06Req = createRequire (createRequire (import.meta.url).resolve ('ast-transpiler'));
const h144g06SyntaxKind = h144g06Req ('typescript/ast').SyntaxKind;
const h144g06IsIdent = h144g06Req ('typescript/ast/is').isIdentifier;

const H144_G06_GUARD_NAMES = [ 'string', 'int', 'int64', 'float64', 'bool', 'any', 'byte' ];
const H144_G06_STRING_FIELDS = new Set ([
    'this.Id', 'this.Name', 'this.Version', 'this.Secret', 'this.ApiKey', 'this.Uid',
    'this.Password', 'this.AccountId', 'this.WalletAddress', 'this.PrivateKey', 'this.Hostname',
]);
const H144_G06_SAFE_STR_PTR_CALLEES = new Set ([
    'safeString', 'safeString2', 'safeStringN', 'safeStringLower', 'safeStringLower2', 'safeStringUpper', 'safeStringUpper2',
    'safeSymbol', 'safeCurrencyCode', 'safeMarket', 'networkIdToCode', 'encode', 'hmac', 'parse8601', 'parseNumber',
    'safeBool', 'safeInteger', 'safeNumber', 'safeValue', 'safeDict', 'safeList',
    'decimalToPrecision', 'costToPrecision', 'priceToPrecision', 'amountToPrecision',
    'applyScale', 'safeCurrency', 'handleOptionStringAndParams', 'handleParamString', 'handleParamString2',
    'parseToNumeric', 'stringToBase64',
]);
const H144_G06_SAFE_INT_VALUE_CALLEES = new Set ([
    'intToBase16', 'sum', 'numberToString', 'parseToInt', 'createOrderIdFromParts',
    'safeInteger', 'safeNumber', 'safeString', 'safeValue',
]);
const H144_G06_SAFE_INT_PTR_CALLEES = new Set ([
    'iso8601', 'parseTrades', 'parseTransactions', 'parseOrders',
    'filterBySinceLimit', 'filterBySymbolSinceLimit', 'safeInteger', 'safeInteger2', 'safeIntegerN',
]);
const H144_G06_SAFE_FLOAT_PTR_CALLEES = new Set ([
    'safeNumber', 'safeNumber2', 'safeNumberN', 'safeFloat', 'safeFloat2', 'sum',
]);
const H144_G06_STR_VALUE_METHODS = new Set ([
    'json', 'urlencode', 'rawencode', 'hmac', 'ethChecksumAddress', 'getGen2MarketId',
    'decimalToPrecision', 'implodeParams', 'yymmdd', 'uuid', 'uuid22', 'uuid16',
]);
const H144_G06_STR_PTR_METHODS = new Set ([
    'parseOrderStatus', 'numberToString', 'iso8601', 'parsePrecision',
    'priceToPrecision', 'amountToPrecision', 'costToPrecision', 'currencyToPrecision',
    'safeString', 'safeString2', 'safeStringN', 'safeStringLower', 'safeStringLower2',
    'safeStringUpper', 'safeStringUpper2', 'safeSymbol', 'safeCurrencyCode', 'marketId',
]);
const H144_G06_MAP_VALUE_METHODS = new Set ([
    'market', 'safeMarket', 'extend', 'deepExtend', 'omitDict', 'parseParams',
    'indexBy', 'parseWsTrade', 'parseWsOrder', 'getMarketFromTrade',
]);
const H144_G06_SAFE_MAP_CALLEES = new Set ([
    'safeString', 'safeString2', 'safeStringN', 'safeStringLower', 'safeStringLower2',
    'safeStringUpper', 'safeStringUpper2', 'safeInteger', 'safeInteger2', 'safeIntegerN',
    'safeTimestamp', 'safeTimestamp2', 'safeNumber', 'safeNumber2', 'safeNumberN',
    'safeFloat', 'safeFloat2', 'safeBool', 'safeBool2', 'safeBoolN',
    'safeDict', 'safeDict2', 'safeDictN', 'safeList', 'safeList2', 'safeListN',
    'safeValue', 'safeValue2', 'safeValueN', 'safeSymbol', 'safeMarket',
    'safeCurrency', 'safeCurrencyCode', 'isEmpty', 'extend', 'omit', 'omitDict',
    'rawencode', 'urlencode', 'handleMarketTypeAndParams', 'handleSubTypeAndParams',
    'parseCurrenciesCustom', 'parseSpotOrUtaTicker', 'parseOrder', 'parseTrade',
]);

function h144g06InstAround (obj: any, method: string, wrapper: (this: any, prev: any, ...args: any[]) => any): void {
    const prev = obj[method];
    obj[method] = function (this: any, ...args: any[]) {
        return wrapper.call (this, prev, ...args);
    };
}

function h144g06Unwrap (node: any): any {
    let cur = node;
    while ((cur?.kind === h144g06SyntaxKind.ParenthesizedExpression) || (cur?.kind === h144g06SyntaxKind.AsExpression) || (cur?.kind === h144g06SyntaxKind.TypeAssertionExpression)) {
        cur = cur.expression;
    }
    return cur;
}

function h144g06UnwrapParens (node: any): any {
    let cur = node;
    while (cur?.kind === h144g06SyntaxKind.ParenthesizedExpression) { cur = cur.expression; }
    return cur;
}

function h144g06IsNilInit (initializer: any): boolean {
    if ((initializer === undefined) || (initializer.kind === h144g06SyntaxKind.NullKeyword)) { return true; }
    return h144g06IsIdent (initializer) && (initializer.text === 'undefined');
}

function h144g06IsNilLit (node: any): boolean {
    return (node !== undefined) && ((node.kind === h144g06SyntaxKind.NullKeyword) || (h144g06IsIdent (node) && (node.text === 'undefined')));
}

function h144g06ParamDecl (go: any, n: any): any {
    try { return go.getChecker ().getSymbolAtLocation (n)?.valueDeclaration?.resolve (); } catch {
        return go.goDeclarationOfIdentifier?.(n);
    }
}

function h144g06IsTestSource (go: any, node?: any): boolean {
    const src: any = node?.getSourceFile?.() ?? go.getSrc?.();
    const fileName = String (src?.fileName ?? '');
    if (/(?:^|[\\/])ts[\\/]src[\\/](?:pro[\\/])?test[\\/]/.test (fileName)) { return true; }
    return (src?.statements ?? []).some ((st: any) => (st.kind === h144g06SyntaxKind.ClassDeclaration) && (st.name?.text === 'testMainClass'));
}

function h144g06HasBareAddCall (text: string): boolean {
    let depth = 0;
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (ch === '"') {
            i += 1;
            while ((i < text.length) && (text[i] !== '"')) { i += (text[i] === '\\') ? 2 : 1; }
            continue;
        }
        if ((ch === '(') || (ch === '[') || (ch === '{')) { depth += 1; } else if ((ch === ')') || (ch === ']') || (ch === '}')) { depth -= 1; } else if ((depth === 0) && text.startsWith ('Add(', i)) { return true; }
    }
    return false;
}

function h144g06ConcatLeaves (node: any): any[] {
    if ((node?.kind === h144g06SyntaxKind.BinaryExpression) && (node.operatorToken?.kind === h144g06SyntaxKind.PlusToken)) {
        return h144g06ConcatLeaves (node.left).concat (h144g06ConcatLeaves (node.right));
    }
    return [ node ];
}

function h144g06IsStringOperand (go: any, node: any): boolean {
    switch (node?.kind) {
    case h144g06SyntaxKind.StringLiteral:
    case h144g06SyntaxKind.NoSubstitutionTemplateLiteral: return true;
    case h144g06SyntaxKind.ParenthesizedExpression: return h144g06IsStringOperand (go, node.expression);
    case h144g06SyntaxKind.PropertyAccessExpression:
        return H144_G06_STRING_FIELDS.has (go.printNode (node, 0));
    case h144g06SyntaxKind.Identifier:
        return go.goDeclaredTypeOfIdentifier?.(node) === 'string';
    case h144g06SyntaxKind.BinaryExpression:
        return (node.operatorToken?.kind === h144g06SyntaxKind.PlusToken) && h144g06IsStringOperand (go, node.left) && h144g06IsStringOperand (go, node.right);
    case h144g06SyntaxKind.CallExpression:
        return go.goTypeOfInitializer (node, go.printNode (node, 0)) === 'string';
    }
    return false;
}

function h144g06IsConcatStringLeaf (go: any, leaf: any): boolean {
    if (h144g06IsStringOperand (go, leaf)) { return true; }
    if ((leaf?.kind === h144g06SyntaxKind.Identifier) && (go.goDeclaredTypeOfIdentifier?.(leaf) === '*string')) { return true; }
    if (leaf?.kind === h144g06SyntaxKind.CallExpression) {
        const t = go.goTypeOfInitializer (leaf, go.printNode (leaf, 0));
        return (t === 'string') || (t === '*string');
    }
    return false;
}

function h144g06IsNativeStringConcat (go: any, expr: any): boolean {
    const inner = h144g06UnwrapParens (expr);
    if ((inner?.kind !== h144g06SyntaxKind.BinaryExpression) || (inner.operatorToken?.kind !== h144g06SyntaxKind.PlusToken)) { return false; }
    const leaves = h144g06ConcatLeaves (inner);
    if ((leaves.length < 2) || !leaves.every ((leaf: any) => h144g06IsConcatStringLeaf (go, leaf))) { return false; }
    const printed = go.printNode (inner, 0) ?? '';
    return !printed.includes ('\n') && !h144g06HasBareAddCall (printed);
}

function h144g06OccurrenceKind (node: any): string {
    const parent = node.parent;
    if (parent === undefined) { return 'reject'; }
    switch (parent.kind) {
    case h144g06SyntaxKind.PropertyAccessExpression:
    case h144g06SyntaxKind.QualifiedName: return (parent.name === node) ? 'skip' : 'read';
    case h144g06SyntaxKind.PropertyAssignment:
    case h144g06SyntaxKind.BindingElement: return (parent.name === node) ? 'skip' : 'read';
    case h144g06SyntaxKind.ShorthandPropertyAssignment: return 'read';
    case h144g06SyntaxKind.MethodDeclaration:
    case h144g06SyntaxKind.PropertyDeclaration:
    case h144g06SyntaxKind.Parameter: return (parent.name === node) ? 'skip' : 'read';
    case h144g06SyntaxKind.VariableDeclaration: return (parent.name === node) ? 'declaration' : 'read';
    case h144g06SyntaxKind.BinaryExpression: {
        if (parent.left !== node) { return 'read'; }
        const op = parent.operatorToken.kind;
        if (op === h144g06SyntaxKind.EqualsToken) { return 'write'; }
        return ((op >= h144g06SyntaxKind.FirstAssignment) && (op <= h144g06SyntaxKind.LastAssignment)) ? 'reject' : 'read';
    }
    case h144g06SyntaxKind.PostfixUnaryExpression:
    case h144g06SyntaxKind.PrefixUnaryExpression: {
        const op = parent.operator;
        if ((node === parent.operand) && ((op === h144g06SyntaxKind.PlusPlusToken) || (op === h144g06SyntaxKind.MinusMinusToken))) { return 'reject'; }
        return 'read';
    }
    case h144g06SyntaxKind.SpreadElement:
    case h144g06SyntaxKind.SpreadAssignment: return 'reject';
    case h144g06SyntaxKind.ArrayLiteralExpression:
        if ((parent.parent?.kind === h144g06SyntaxKind.BinaryExpression) && (parent.parent.left === parent)) { return 'reject'; }
        return 'read';
    }
    return 'read';
}

function h144g06EnclosingBlock (go: any, decl: any): any {
    const block = decl?.parent?.parent?.parent;
    if ((block !== undefined) && [ h144g06SyntaxKind.Block, h144g06SyntaxKind.CaseClause, h144g06SyntaxKind.DefaultClause, h144g06SyntaxKind.SourceFile ].includes (block.kind)) {
        return block;
    }
    return go.goEnclosingFunction?.(decl);
}

function h144g06CollectOccurrences (go: any, decl: any): { writes: any[], reads: any[] } | undefined {
    const varName = decl?.name?.text;
    const scope = go.goEnclosingFunction?.(decl);
    const block = h144g06EnclosingBlock (go, decl);
    if ((scope === undefined) || (block === undefined) || (typeof varName !== 'string')) { return undefined; }
    const writes: any[] = [];
    const reads: any[] = [];
    const shadowedBlocks = new Set<any> ();
    for (const n of go.goDescendantsOf (block)) {
        if ((n.kind !== h144g06SyntaxKind.Identifier) || (n.text !== varName) || (n === decl.name)) { continue; }
        const kind = h144g06OccurrenceKind (n);
        if (kind === 'skip') { continue; }
        if (kind === 'declaration') {
            const declBlock = n.parent?.parent?.parent;
            if ((declBlock === undefined) || (declBlock === block)) { return undefined; }
            shadowedBlocks.add (declBlock);
            continue;
        }
        if (go.goEnclosingFunction?.(n) !== scope) { return undefined; }
        const resolved = h144g06ParamDecl (go, n);
        if ((resolved !== undefined) && (resolved !== decl)) { continue; }
        if ((resolved === undefined) && (shadowedBlocks.size > 0)) {
            let cur = n.parent;
            let isShadowed = false;
            while ((cur !== undefined) && (cur !== block)) {
                if (shadowedBlocks.has (cur)) { isShadowed = true; break; }
                cur = cur.parent;
            }
            if (isShadowed) { continue; }
        }
        if (kind === 'reject') { return undefined; }
        if (kind === 'write') { writes.push (n.parent); } else { reads.push (n); }
    }
    return { writes, reads };
}

function h144g06IsIntLit (node: any): boolean {
    const inner = h144g06UnwrapParens (node);
    if (inner?.kind === h144g06SyntaxKind.NumericLiteral) { return /^[0-9]+$/.test (inner.text); }
    if ((inner?.kind === h144g06SyntaxKind.PrefixUnaryExpression) && (inner.operator === h144g06SyntaxKind.MinusToken)
        && (inner.operand?.kind === h144g06SyntaxKind.NumericLiteral)) { return /^[0-9]+$/.test (inner.operand.text); }
    return false;
}

function h144g06IsMapOrSliceValueRead (ident: any): boolean {
    let cur = ident;
    while ((cur.parent?.kind === h144g06SyntaxKind.ParenthesizedExpression) || (cur.parent?.kind === h144g06SyntaxKind.AsExpression) || (cur.parent?.kind === h144g06SyntaxKind.TypeAssertionExpression)) {
        cur = cur.parent;
    }
    const p = cur.parent;
    if (p === undefined) { return false; }
    if ((p.kind === h144g06SyntaxKind.PropertyAssignment) && (p.initializer === cur)) { return true; }
    if (p.kind === h144g06SyntaxKind.ShorthandPropertyAssignment) { return true; }
    if ((p.kind === h144g06SyntaxKind.ArrayLiteralExpression) && !((p.parent?.kind === h144g06SyntaxKind.BinaryExpression) && (p.parent.left === p))) { return true; }
    if ((p.kind === h144g06SyntaxKind.BinaryExpression) && (p.operatorToken?.kind === h144g06SyntaxKind.EqualsToken) && (p.right === cur) && (p.left?.kind === h144g06SyntaxKind.ElementAccessExpression)) { return true; }
    return false;
}

function h144g06IsDirectReturnObjProp (ident: any): boolean {
    let cur = ident;
    while ((cur.parent?.kind === h144g06SyntaxKind.ParenthesizedExpression) || (cur.parent?.kind === h144g06SyntaxKind.AsExpression) || (cur.parent?.kind === h144g06SyntaxKind.TypeAssertionExpression)) {
        cur = cur.parent;
    }
    const p = cur.parent;
    if ((p === undefined) || !(((p.kind === h144g06SyntaxKind.PropertyAssignment) && (p.initializer === cur)) || (p.kind === h144g06SyntaxKind.ShorthandPropertyAssignment))) { return false; }
    let obj = p.parent;
    while (obj?.kind === h144g06SyntaxKind.ParenthesizedExpression) { obj = obj.parent; }
    return (obj?.kind === h144g06SyntaxKind.ObjectLiteralExpression) && (obj.parent?.kind === h144g06SyntaxKind.ReturnStatement);
}

function h144g06IsNilCompareRead (ident: any): boolean {
    const p = ident.parent;
    if (p?.kind !== h144g06SyntaxKind.BinaryExpression) { return false; }
    const op = p.operatorToken?.kind;
    if (![ h144g06SyntaxKind.EqualsEqualsToken, h144g06SyntaxKind.EqualsEqualsEqualsToken, h144g06SyntaxKind.ExclamationEqualsToken, h144g06SyntaxKind.ExclamationEqualsEqualsToken ].includes (op)) { return false; }
    const other = (p.left === ident) ? p.right : p.left;
    return h144g06IsNilLit (other);
}

function h144g06IsBoolExprRead (ident: any): boolean {
    let cur = ident;
    while (cur.parent?.kind === h144g06SyntaxKind.ParenthesizedExpression) { cur = cur.parent; }
    const p = cur.parent;
    if (p === undefined) { return false; }
    if ((p.kind === h144g06SyntaxKind.PrefixUnaryExpression) && (p.operator === h144g06SyntaxKind.ExclamationToken)) { return true; }
    if ((p.kind === h144g06SyntaxKind.IfStatement) && (p.expression === cur)) { return true; }
    if ((p.kind === h144g06SyntaxKind.ConditionalExpression) && (p.condition === cur)) { return true; }
    if (p.kind === h144g06SyntaxKind.BinaryExpression) {
        const op = p.operatorToken?.kind;
        if ((op === h144g06SyntaxKind.AmpersandAmpersandToken) || (op === h144g06SyntaxKind.BarBarToken)) { return true; }
        if ([ h144g06SyntaxKind.EqualsEqualsToken, h144g06SyntaxKind.EqualsEqualsEqualsToken, h144g06SyntaxKind.ExclamationEqualsToken, h144g06SyntaxKind.ExclamationEqualsEqualsToken ].includes (op)) {
            const other = h144g06UnwrapParens ((p.left === cur) ? p.right : p.left);
            return (other?.kind === h144g06SyntaxKind.TrueKeyword) || (other?.kind === h144g06SyntaxKind.FalseKeyword);
        }
    }
    return false;
}

function h144g06IsThisCallArg (ident: any, allowedNames: Set<string>): boolean {
    const p = ident.parent;
    if ((p?.kind !== h144g06SyntaxKind.CallExpression) || !p.arguments?.includes (ident)) { return false; }
    const callee = p.expression;
    return (callee?.kind === h144g06SyntaxKind.PropertyAccessExpression) && (callee.expression?.kind === h144g06SyntaxKind.ThisKeyword) && allowedNames.has (callee.name?.text);
}

function h144g06IsSafeAnyCopyVarRead (go: any, ident: any, allowDirectReturnObjProp: boolean): boolean {
    const p = ident.parent;
    if ((p?.kind !== h144g06SyntaxKind.VariableDeclaration) || (p.initializer !== ident) || !h144g06IsIdent (p.name)) { return false; }
    const occ = h144g06CollectOccurrences (go, p);
    return (occ !== undefined) && (occ.writes.length === 0)
        && occ.reads.every ((r: any) => h144g06IsMapOrSliceValueRead (r) && (allowDirectReturnObjProp || !h144g06IsDirectReturnObjProp (r)));
}

function h144g06TupleDestructuredType (go: any, ident: any): string | undefined {
    const known = go.goDeclaredTypeOfIdentifier?.(ident);
    if (known !== undefined) { return known; }
    const decl = h144g06ParamDecl (go, ident);
    if ((decl?.kind !== h144g06SyntaxKind.BindingElement) || (decl.parent?.kind !== h144g06SyntaxKind.ArrayBindingPattern)) { return undefined; }
    if (decl.parent.elements?.indexOf (decl) !== 0) { return undefined; }
    const holder = decl.parent.parent;
    if (holder?.kind !== h144g06SyntaxKind.VariableDeclaration) { return undefined; }
    const init = h144g06Unwrap (holder.initializer);
    if ((init?.kind !== h144g06SyntaxKind.CallExpression) || (init.expression?.kind !== h144g06SyntaxKind.PropertyAccessExpression)
        || (init.expression.expression?.kind !== h144g06SyntaxKind.ThisKeyword)) { return undefined; }
    const m = init.expression.name?.text;
    if ((m === 'handleParamInteger') || (m === 'handleParamInteger2')) { return '*int64'; }
    if ((m === 'handleParamString') || (m === 'handleParamString2') || (m === 'handleMarginModeAndParams')) { return '*string'; }
    if (m === 'handleParamBool') { return '*bool'; }
    return undefined;
}

function h144g06IsBoolExpr (go: any, node: any): boolean {
    const inner = h144g06Unwrap (node);
    if (inner === undefined) { return false; }
    if ((inner.kind === h144g06SyntaxKind.TrueKeyword) || (inner.kind === h144g06SyntaxKind.FalseKeyword)) { return true; }
    if (inner.kind === h144g06SyntaxKind.PrefixUnaryExpression) {
        return inner.operator === h144g06SyntaxKind.ExclamationToken;
    }
    if (inner.kind === h144g06SyntaxKind.BinaryExpression) {
        const op = inner.operatorToken?.kind;
        if ([ h144g06SyntaxKind.EqualsEqualsToken, h144g06SyntaxKind.EqualsEqualsEqualsToken, h144g06SyntaxKind.ExclamationEqualsToken,
            h144g06SyntaxKind.ExclamationEqualsEqualsToken, h144g06SyntaxKind.LessThanToken, h144g06SyntaxKind.LessThanEqualsToken,
            h144g06SyntaxKind.GreaterThanToken, h144g06SyntaxKind.GreaterThanEqualsToken ].includes (op)) {
            return true;
        }
        if ((op === h144g06SyntaxKind.AmpersandAmpersandToken) || (op === h144g06SyntaxKind.BarBarToken)) {
            return h144g06IsBoolExpr (go, inner.left) && h144g06IsBoolExpr (go, inner.right);
        }
        return false;
    }
    if (inner.kind === h144g06SyntaxKind.Identifier) {
        const t = h144g06TupleDestructuredType (go, inner);
        return (t === 'bool') || (t === '*bool');
    }
    const printed = (go.printNode (inner, 0) ?? '').trim ();
    if ((printed === '') || printed.includes ('\n') || printed.includes ('func(') || /\bTernary\(/.test (printed)) { return false; }
    return go.goTypeOfInitializer (inner, printed) === 'bool';
}

function h144g06BoolWriteKind (go: any, rhs: any, declName?: string): string | undefined {
    const inner = h144g06Unwrap (rhs);
    if (inner === undefined) { return undefined; }
    if (h144g06IsNilLit (inner)) { return 'nil'; }
    if ((inner.kind === h144g06SyntaxKind.TrueKeyword) || (inner.kind === h144g06SyntaxKind.FalseKeyword)) { return 'bool'; }
    if (inner.kind === h144g06SyntaxKind.ConditionalExpression) { return undefined; }
    if (inner.kind === h144g06SyntaxKind.Identifier) {
        if ((declName !== undefined) && (inner.text === declName)) { return 'self'; }
        const t = h144g06TupleDestructuredType (go, inner);
        return ((t === 'bool') || (t === '*bool')) ? t : undefined;
    }
    const printed = (go.printNode (inner, 0) ?? '').trim ();
    if ((printed === '') || printed.includes ('\n') || printed.includes ('func(') || /\bTernary\(/.test (printed)) { return undefined; }
    if (h144g06IsBoolExpr (go, inner)) { return 'bool'; }
    const t = go.goTypeOfInitializer (inner, printed);
    return ((t === 'bool') || (t === '*bool')) ? t : undefined;
}

function h144g06StringWriteKind (go: any, rhs: any, assignNode: any, declName: string, extraStrPtrDecls: WeakMap<any, string>): string | undefined {
    const inner = h144g06Unwrap (rhs);
    if (inner === undefined) { return undefined; }
    if (h144g06IsNilLit (inner)) { return 'nil'; }
    if ((inner.kind === h144g06SyntaxKind.StringLiteral) || (inner.kind === h144g06SyntaxKind.NoSubstitutionTemplateLiteral)) { return 'string'; }
    if (inner.kind === h144g06SyntaxKind.ConditionalExpression) {
        const t1 = h144g06StringWriteKind (go, inner.whenTrue, undefined, declName, extraStrPtrDecls);
        const t2 = h144g06StringWriteKind (go, inner.whenFalse, undefined, declName, extraStrPtrDecls);
        if ((t1 === undefined) || (t2 === undefined)) { return undefined; }
        if ((t1 === 'nil') || (t1 === 'self')) { return t2; }
        if ((t2 === 'nil') || (t2 === 'self')) { return t1; }
        return (t1 === t2) ? t1 : undefined;
    }
    if (inner.kind === h144g06SyntaxKind.Identifier) {
        if (inner.text === declName) { return 'self'; }
        const idDecl = h144g06ParamDecl (go, inner);
        if ((idDecl !== undefined) && extraStrPtrDecls.has (idDecl)) { return '*string'; }
        const t = h144g06TupleDestructuredType (go, inner);
        return ((t === 'string') || (t === '*string')) ? t : undefined;
    }
    if ((inner.kind === h144g06SyntaxKind.PropertyAccessExpression) && (inner.expression?.kind === h144g06SyntaxKind.ThisKeyword) && (inner.name?.text === 'secret')) {
        return 'string';
    }
    if (h144g06IsNativeStringConcat (go, inner)) { return 'string'; }
    if ((inner.kind === h144g06SyntaxKind.BinaryExpression) && (inner.operatorToken?.kind === h144g06SyntaxKind.PlusToken)
        && (assignNode?.parent?.kind === h144g06SyntaxKind.ExpressionStatement) && (assignNode.left?.kind === h144g06SyntaxKind.Identifier)) {
        const leaves = h144g06ConcatLeaves (inner);
        if ((leaves.length >= 2) && leaves.every ((leaf: any) => h144g06IsConcatStringLeaf (go, leaf))) {
            const stmtPrinted = go.printNode (assignNode.parent, 0) ?? '';
            const lhsName = go.printNode (assignNode.left, 0);
            const lineRe = new RegExp ('^\\s*' + lhsName + ' = (.+)$');
            let sawNonNil = false;
            let sawNil = false;
            for (const line of stmtPrinted.split ('\n')) {
                const lm = lineRe.exec (line);
                if (lm === null) { continue; }
                const expr = lm[1].trim ();
                if (/^nil(?:\s*\/\/.*)?$/.test (expr)) { sawNil = true; continue; }
                if (h144g06HasBareAddCall (expr) || expr.includes ('func(')) { return undefined; }
                sawNonNil = true;
            }
            if (sawNonNil) { return sawNil ? 'guarded-string' : 'string'; }
        }
        return undefined;
    }
    if (inner.kind === h144g06SyntaxKind.CallExpression) {
        const callee = inner.expression;
        if ((callee?.kind === h144g06SyntaxKind.PropertyAccessExpression) && (callee.expression?.kind === h144g06SyntaxKind.ThisKeyword)) {
            const m = callee.name?.text;
            const printed = (go.printNode (inner, 0) ?? '').trim ();
            if ((printed !== '') && !printed.includes ('\n') && !printed.includes ('func(')) {
                if (H144_G06_STR_VALUE_METHODS.has (m)) { return 'string'; }
                if (H144_G06_STR_PTR_METHODS.has (m)) { return /^\(?\*/.test (printed) ? 'string' : '*string'; }
            }
        }
        if ((callee?.kind === h144g06SyntaxKind.PropertyAccessExpression) && (callee.expression?.kind === h144g06SyntaxKind.Identifier)
            && (callee.expression.text === 'Precise') && /^string(?:Mul|Add|Sub|Div|Abs|Min|Max|Neg)$/.test (callee.name?.text ?? '')) {
            const printed = (go.printNode (inner, 0) ?? '').trim ();
            if ((printed !== '') && !printed.includes ('\n') && !printed.includes ('func(')) { return '*string'; }
        }
    }
    const printed = (go.printNode (inner, 0) ?? '').trim ();
    if ((printed === '') || printed.includes ('\n') || printed.includes ('func(') || h144g06HasBareAddCall (printed)) { return undefined; }
    const t = go.goTypeOfInitializer (inner, printed);
    return ((t === 'string') || (t === '*string')) ? t : undefined;
}

function h144g06IsInt64Leaf (go: any, node: any): boolean {
    const inner = h144g06Unwrap (node);
    if (inner === undefined) { return false; }
    if (h144g06IsIntLit (inner)) { return true; }
    if (inner.kind === h144g06SyntaxKind.Identifier) {
        const t = h144g06TupleDestructuredType (go, inner);
        return (t === 'int64') || ((t === '*int64') && Boolean (go.goHasEnclosingNilGuard?.(inner) || go.goHasExitingNilGuard?.(inner)));
    }
    if (inner.kind === h144g06SyntaxKind.CallExpression) {
        const callee = inner.expression;
        if ((callee?.kind === h144g06SyntaxKind.PropertyAccessExpression) && (callee.expression?.kind === h144g06SyntaxKind.ThisKeyword)) {
            return [ 'seconds', 'milliseconds', 'microseconds', 'parseToInt' ].includes (callee.name?.text);
        }
    }
    return false;
}

function h144g06Int64NilWriteKind (go: any, rhs: any, declName: string): string | undefined {
    const inner = h144g06Unwrap (rhs);
    if (inner === undefined) { return undefined; }
    if (h144g06IsNilLit (inner)) { return 'nil'; }
    if (h144g06IsIntLit (inner)) { return 'int-lit'; }
    if (inner.kind === h144g06SyntaxKind.Identifier) {
        if (inner.text === declName) { return 'self'; }
        const t = h144g06TupleDestructuredType (go, inner);
        return ((t === 'int64') || (t === '*int64')) ? t : undefined;
    }
    if (inner.kind === h144g06SyntaxKind.CallExpression) {
        const callee = inner.expression;
        if ((callee?.kind === h144g06SyntaxKind.PropertyAccessExpression) && (callee.expression?.kind === h144g06SyntaxKind.ThisKeyword)) {
            const m = callee.name?.text;
            const printed = (go.printNode (inner, 0) ?? '').trim ();
            if ((printed !== '') && !printed.includes ('\n') && !printed.includes ('func(')) {
                if ([ 'parseToInt', 'seconds', 'milliseconds', 'microseconds' ].includes (m)) { return 'int64'; }
                if ([ 'safeInteger', 'safeInteger2', 'safeIntegerN', 'safeTimestamp', 'safeTimestamp2', 'parse8601' ].includes (m)) { return /^\(?\*/.test (printed) ? 'int64' : '*int64'; }
            }
        }
    }
    if (inner.kind === h144g06SyntaxKind.BinaryExpression) {
        const op = inner.operatorToken?.kind;
        if ([ h144g06SyntaxKind.PlusToken, h144g06SyntaxKind.MinusToken, h144g06SyntaxKind.AsteriskToken ].includes (op)) {
            const printed = (go.printNode (inner, 0) ?? '').trim ();
            if ((printed !== '') && !printed.includes ('\n') && !printed.includes ('func(')
                && !/^(?:ccxt\.)?(?:Add|Subtract|Multiply|Divide)\(/.test (printed)
                && h144g06IsInt64Leaf (go, inner.left) && h144g06IsInt64Leaf (go, inner.right)
                && !(h144g06IsIntLit (inner.left) && h144g06IsIntLit (inner.right))) {
                let derefsOk = true;
                for (const side of [ inner.left, inner.right ]) {
                    const u = h144g06Unwrap (side);
                    if ((u?.kind === h144g06SyntaxKind.Identifier) && (h144g06TupleDestructuredType (go, u) === '*int64')) {
                        if (!printed.includes ('*' + go.printNode (u, 0))) { derefsOk = false; }
                    }
                }
                if (derefsOk) { return 'int64'; }
            }
        }
    }
    const printed = (go.printNode (inner, 0) ?? '').trim ();
    if ((printed === '') || printed.includes ('\n') || printed.includes ('func(')) { return undefined; }
    const t = go.goTypeOfInitializer (inner, printed);
    return ((t === 'int64') || (t === '*int64')) ? t : undefined;
}

function h144g06IsFloat64ArithExpr (go: any, inner: any, printed: string): boolean {
    if ((inner?.kind !== h144g06SyntaxKind.BinaryExpression) || (printed === '') || printed.includes ('\n') || printed.includes ('func(')
        || /^(?:ccxt\.)?(?:Add|Subtract|Multiply|Divide)\(/.test (printed)) { return false; }
    const op = inner.operatorToken?.kind;
    if (![ h144g06SyntaxKind.PlusToken, h144g06SyntaxKind.MinusToken, h144g06SyntaxKind.AsteriskToken, h144g06SyntaxKind.SlashToken ].includes (op)) { return false; }
    const isFloatOperand = (n: any): boolean => {
        const u = h144g06Unwrap (n);
        if (u?.kind === h144g06SyntaxKind.Identifier) {
            const t = h144g06TupleDestructuredType (go, u);
            return (t === 'float64') || (t === '*float64');
        }
        return false;
    };
    const isNumOperand = (n: any): boolean => {
        const u = h144g06Unwrap (n);
        return isFloatOperand (u) || (u?.kind === h144g06SyntaxKind.NumericLiteral);
    };
    if (!(isFloatOperand (inner.left) || isFloatOperand (inner.right))) { return false; }
    if (!(isNumOperand (inner.left) && isNumOperand (inner.right))) { return false; }
    for (const side of [ inner.left, inner.right ]) {
        const u = h144g06Unwrap (side);
        if ((u?.kind === h144g06SyntaxKind.Identifier) && (h144g06TupleDestructuredType (go, u) === '*float64')) {
            if (!printed.includes ('*' + go.printNode (u, 0))) { return false; }
        }
    }
    return true;
}

function h144g06Float64NilWriteKind (go: any, rhs: any, declName: string, extraFloat64PtrDecls: WeakMap<any, string>): string | undefined {
    const inner = h144g06Unwrap (rhs);
    if (inner === undefined) { return undefined; }
    if (h144g06IsNilLit (inner)) { return 'nil'; }
    if (inner.kind === h144g06SyntaxKind.Identifier) {
        if (inner.text === declName) { return 'self'; }
        const idDecl = h144g06ParamDecl (go, inner);
        if ((idDecl !== undefined) && extraFloat64PtrDecls.has (idDecl)) { return '*float64'; }
        const t = h144g06TupleDestructuredType (go, inner);
        return ((t === 'float64') || (t === '*float64')) ? t : undefined;
    }
    if (inner.kind === h144g06SyntaxKind.CallExpression) {
        const callee = inner.expression;
        if ((callee?.kind === h144g06SyntaxKind.PropertyAccessExpression) && (callee.expression?.kind === h144g06SyntaxKind.ThisKeyword)) {
            const m = callee.name?.text;
            const printed = (go.printNode (inner, 0) ?? '').trim ();
            if ((printed !== '') && !printed.includes ('\n') && !printed.includes ('func(')) {
                if ([ 'parseNumber', 'parseX18', 'safeNumber', 'safeNumber2', 'safeNumberN', 'safeFloat', 'safeFloat2' ].includes (m)) { return /^\(?\*/.test (printed) ? 'float64' : '*float64'; }
            }
        }
    }
    const printed = (go.printNode (inner, 0) ?? '').trim ();
    if (h144g06IsFloat64ArithExpr (go, inner, printed)) { return 'float64'; }
    if ((printed === '') || printed.includes ('\n') || printed.includes ('func(')) { return undefined; }
    const t = go.goTypeOfInitializer (inner, printed);
    return ((t === 'float64') || (t === '*float64')) ? t : undefined;
}

function h144g06IntNilWriteKind (go: any, rhs: any): string | undefined {
    const inner = h144g06UnwrapParens (rhs);
    if (inner === undefined) { return undefined; }
    if (h144g06IsNilLit (inner)) { return 'nil'; }
    if (h144g06IsIntLit (inner)) { return 'int-lit'; }
    const printed = (go.printNode (inner, 0) ?? '').trim ();
    if (printed.startsWith ('func() int {') && printed.endsWith ('}()')) { return 'func-int'; }
    return undefined;
}

function h144g06ZeroWriteKind (go: any, rhs: any, extraInt64PtrDecls: WeakMap<any, string>): string | undefined {
    const inner = h144g06Unwrap (rhs);
    if (inner === undefined) { return undefined; }
    if (h144g06IsIntLit (inner)) { return 'int64'; }
    if (inner.kind === h144g06SyntaxKind.ConditionalExpression) { return undefined; }
    if ((inner.kind === h144g06SyntaxKind.CallExpression) && (inner.expression?.kind === h144g06SyntaxKind.Identifier) && (inner.expression.text === 'parseInt')) {
        return 'int64';
    }
    if ((inner.kind === h144g06SyntaxKind.CallExpression) && (inner.expression?.kind === h144g06SyntaxKind.PropertyAccessExpression)
        && (inner.expression.expression?.kind === h144g06SyntaxKind.ThisKeyword) && (inner.expression.name?.text === 'safeInteger')
        && (inner.arguments?.length >= 3) && !h144g06IsNilLit (inner.arguments[2])) {
        const printed = (go.printNode (inner, 0) ?? '').trim ();
        if ((printed !== '') && !printed.includes ('\n') && !printed.includes ('func(')) {
            return /^\(\*this\.SafeInteger\(/.test (printed) ? 'int64' : 'deref-safe-int';
        }
    }
    if (inner.kind === h144g06SyntaxKind.Identifier) {
        const idDecl = h144g06ParamDecl (go, inner);
        if ((idDecl !== undefined) && extraInt64PtrDecls.has (idDecl)) {
            return go.goHasEnclosingNilGuard?.(inner) ? 'deref-int64' : '*int64';
        }
        const t = h144g06TupleDestructuredType (go, inner);
        if ((t === 'int64') || (t === 'float64') || (t === '*float64')) { return t; }
        if (t === '*int64') {
            return go.goHasEnclosingNilGuard?.(inner) ? 'deref-int64' : '*int64';
        }
        return undefined;
    }
    const printed = (go.printNode (inner, 0) ?? '').trim ();
    if (h144g06IsFloat64ArithExpr (go, inner, printed)) { return 'float64'; }
    if ((printed === '') || printed.includes ('\n') || printed.includes ('func(')) { return undefined; }
    if (/^\(\*this\.SafeInteger\(/.test (printed)) { return 'int64'; }
    const t = go.goTypeOfInitializer (inner, printed);
    return ((t === 'int64') || (t === 'float64') || (t === '*float64') || (t === '*int64')) ? t : undefined;
}

function h144g06IsSafeNilAssignTarget (go: any, ident: any, targetKind: 'zero-int64' | 'nil-str' | 'nil-float64'): boolean {
    const p = ident.parent;
    if ((p?.kind !== h144g06SyntaxKind.BinaryExpression) || (p.operatorToken?.kind !== h144g06SyntaxKind.EqualsToken)
        || (p.right !== ident) || (p.left?.kind !== h144g06SyntaxKind.Identifier)) { return false; }
    const lhsDecl = h144g06ParamDecl (go, p.left);
    if ((lhsDecl?.kind !== h144g06SyntaxKind.VariableDeclaration) || !h144g06IsIdent (lhsDecl.name)) { return false; }
    if (targetKind === 'zero-int64') {
        return (lhsDecl.initializer?.kind === h144g06SyntaxKind.NumericLiteral) && (lhsDecl.initializer.text === '0')
            && Boolean (go.goHasEnclosingNilGuard?.(ident));
    }
    if (!h144g06IsNilInit (lhsDecl.initializer)) { return false; }
    const lhsOcc = h144g06CollectOccurrences (go, lhsDecl);
    return (lhsOcc !== undefined) && lhsOcc.reads.every ((r: any) => h144g06IsMapOrSliceValueRead (r));
}

function h144g06IsSelfCopyTernaryRead (ident: any): boolean {
    let cur = ident;
    while (cur.parent?.kind === h144g06SyntaxKind.ParenthesizedExpression) { cur = cur.parent; }
    const cond = cur.parent;
    if ((cond?.kind !== h144g06SyntaxKind.ConditionalExpression) || ((cond.whenTrue !== cur) && (cond.whenFalse !== cur))) { return false; }
    const assign = cond.parent;
    return (assign?.kind === h144g06SyntaxKind.BinaryExpression) && (assign.operatorToken?.kind === h144g06SyntaxKind.EqualsToken)
        && (assign.right === cond) && (assign.left?.kind === h144g06SyntaxKind.Identifier) && (assign.left.text === ident.text);
}

function h144g06PtrReadIsSafe (go: any, ident: any, ptrType: string): boolean {
    if (h144g06IsNilCompareRead (ident) || h144g06IsSelfCopyTernaryRead (ident)) { return true; }
    if (ptrType === '*bool') {
        if (h144g06IsDirectReturnObjProp (ident)) { return false; }
        return h144g06IsMapOrSliceValueRead (ident) || h144g06IsBoolExprRead (ident)
            || h144g06IsThisCallArg (ident, new Set ([ 'safeBool', 'safeBool2', 'safeBoolN' ]))
            || h144g06IsSafeAnyCopyVarRead (go, ident, false);
    }
    if (h144g06IsMapOrSliceValueRead (ident)) { return true; }
    if (h144g06IsSafeAnyCopyVarRead (go, ident, true)) { return true; }
    if (ptrType === '*string') {
        return h144g06IsThisCallArg (ident, H144_G06_SAFE_STR_PTR_CALLEES)
            || h144g06IsSafeNilAssignTarget (go, ident, 'nil-str');
    }
    if (ptrType === '*int64') {
        return h144g06IsThisCallArg (ident, H144_G06_SAFE_INT_PTR_CALLEES)
            || h144g06IsSafeNilAssignTarget (go, ident, 'zero-int64');
    }
    if (ptrType === '*float64') {
        return h144g06IsThisCallArg (ident, H144_G06_SAFE_FLOAT_PTR_CALLEES)
            || h144g06IsSafeNilAssignTarget (go, ident, 'nil-float64');
    }
    return false;
}

function h144g06ZeroValueReadIsSafe (go: any, ident: any, valType: string): boolean {
    if (h144g06IsMapOrSliceValueRead (ident)) { return true; }
    if (h144g06IsSafeAnyCopyVarRead (go, ident, true)) { return true; }
    const p = ident.parent;
    if ((p?.kind === h144g06SyntaxKind.BinaryExpression) && (p.operatorToken?.kind === h144g06SyntaxKind.EqualsToken) && (p.right === ident)
        && (p.left?.kind === h144g06SyntaxKind.Identifier) && (go.goDeclaredTypeOfIdentifier?.(p.left) === undefined)) { return true; }
    if ((p?.kind === h144g06SyntaxKind.ConditionalExpression) && ((p.whenTrue === ident) || (p.whenFalse === ident))
        && (p.parent?.kind === h144g06SyntaxKind.VariableDeclaration) && (p.parent.initializer === p)
        && h144g06IsIdent (p.parent.name) && (go.goDeclaredTypeOfIdentifier?.(p.parent.name) === undefined)) { return true; }
    if ((valType === 'int64') && h144g06IsThisCallArg (ident, H144_G06_SAFE_INT_VALUE_CALLEES)) { return true; }
    return false;
}

function h144g06MapWriteKind (go: any, rhs: any, declName: string, extraMapDecls: WeakMap<any, string>): string | undefined {
    const inner = h144g06Unwrap (rhs);
    if (inner === undefined) { return undefined; }
    if (h144g06IsNilLit (inner)) { return 'nil'; }
    if (inner.kind === h144g06SyntaxKind.ObjectLiteralExpression) { return 'map'; }
    if (inner.kind === h144g06SyntaxKind.Identifier) {
        if (inner.text === declName) { return 'self'; }
        const idDecl = h144g06ParamDecl (go, inner);
        if ((idDecl !== undefined) && extraMapDecls.has (idDecl)) { return 'map'; }
        return (go.goDeclaredTypeOfIdentifier?.(inner) === 'map[string]any') ? 'map' : undefined;
    }
    if (inner.kind === h144g06SyntaxKind.CallExpression) {
        const callee = inner.expression;
        if ((callee?.kind === h144g06SyntaxKind.PropertyAccessExpression) && (callee.expression?.kind === h144g06SyntaxKind.ThisKeyword)) {
            const m = callee.name?.text;
            if (H144_G06_MAP_VALUE_METHODS.has (m)) {
                const printed = (go.printNode (inner, 0) ?? '').trim ();
                if ((printed !== '') && !printed.includes ('\n') && !printed.includes ('func(')) { return 'map'; }
            }
        }
    }
    return undefined;
}

function h144g06MapReadIsSafe (ident: any): boolean {
    if (h144g06IsNilCompareRead (ident)) { return true; }
    let cur = ident;
    while ((cur.parent?.kind === h144g06SyntaxKind.ParenthesizedExpression) || (cur.parent?.kind === h144g06SyntaxKind.AsExpression) || (cur.parent?.kind === h144g06SyntaxKind.TypeAssertionExpression)) {
        cur = cur.parent;
    }
    const p = cur.parent;
    if ((p?.kind === h144g06SyntaxKind.ElementAccessExpression) && (p.expression === cur)) {
        const gp = p.parent;
        const isLhs = (gp?.kind === h144g06SyntaxKind.BinaryExpression) && (gp.left === p)
            && [ h144g06SyntaxKind.EqualsToken, h144g06SyntaxKind.PlusEqualsToken, h144g06SyntaxKind.MinusEqualsToken ].includes (gp.operatorToken?.kind);
        if (!isLhs) { return true; }
    }
    return h144g06IsThisCallArg (cur, H144_G06_SAFE_MAP_CALLEES);
}

function h144g06FreshLineTmp (go: any, stmt: any, base: string, lineIdx: number, keysMap: WeakMap<any, Map<number, object>>): string | undefined {
    if (lineIdx === 0) { return go.goNumberedLocalName (stmt, base); }
    let byIdx = keysMap.get (stmt);
    if (byIdx === undefined) { byIdx = new Map (); keysMap.set (stmt, byIdx); }
    let key = byIdx.get (lineIdx);
    if (key === undefined) { key = { parent: stmt }; byIdx.set (lineIdx, key); }
    return go.goNumberedLocalName (key, base);
}

function h144g06HasTmpClash (go: any, scope: any, base: string): boolean {
    const spelled = new RegExp ('^' + base + '\\d*$');
    return Boolean (go.hasNodeWhere?.(scope, (n: any) => (n.kind === h144g06SyntaxKind.Identifier) && spelled.test (n.text)));
}

function h144g06CheckNilBoolPtr (go: any, decl: any): boolean {
    if ((decl?.kind !== h144g06SyntaxKind.VariableDeclaration) || !h144g06IsIdent (decl.name)
        || !h144g06IsNilInit (decl.initializer) || (decl.parent?.parent?.kind !== h144g06SyntaxKind.VariableStatement)
        || (decl.parent.declarations?.length !== 1) || (H144_G06_GUARD_NAMES.indexOf (decl.name.text) >= 0)
        || h144g06IsTestSource (go, decl)) { return false; }
    const scope = go.goEnclosingFunction?.(decl);
    const nameText = go.printNode (decl.name, 0);
    if ((scope === undefined) || go.goTypeNameIsShadowed?.(scope, '*bool')
        || h144g06HasTmpClash (go, go.goOutermostFunction?.(decl) ?? scope, nameText + 'Bool')) { return false; }
    const occ = h144g06CollectOccurrences (go, decl);
    if ((occ === undefined) || (occ.writes.length === 0)) { return false; }
    let hasBoolWrite = false;
    for (const w of occ.writes) {
        if (w.parent?.kind !== h144g06SyntaxKind.ExpressionStatement) { return false; }
        const wk = h144g06BoolWriteKind (go, w.right, decl.name.text);
        if (wk === undefined) { return false; }
        if ((wk === 'bool') || (wk === '*bool')) { hasBoolWrite = true; }
    }
    if (!hasBoolWrite) { return false; }
    return occ.reads.every ((r: any) => h144g06PtrReadIsSafe (go, r, '*bool'));
}

export function installH144G06 (goTranspiler: any): void {
    if ((goTranspiler === undefined) || goTranspiler.__h144g06Installed) { return; }
    goTranspiler.__h144g06Installed = true;
    const declaredTypes = new WeakMap<any, string> ();
    const strPtrDecls = new WeakMap<any, string> ();
    const boolPtrDecls = new WeakMap<any, string> ();
    const boolPtrCheckCache = new WeakMap<any, boolean> ();
    const boolPtrChecking = new Set<any> ();
    const int64PtrDecls = new WeakMap<any, string> ();
    const float64PtrDecls = new WeakMap<any, string> ();
    const intPtrDecls = new WeakMap<any, string> ();
    const mapDecls = new WeakMap<any, string> ();
    const derefInt64Decls = new WeakMap<any, string> ();
    const lineKeys = new WeakMap<any, Map<number, object>> ();

    // Shorten guarded pointer equality (`*T == *T`) when one or both operands are proven non-nil.
    h144g06InstAround (goTranspiler, 'printInlineEquality', function (this: any, prev, left, right, leftText: string, rightText: string, isEq: boolean) {
        const lPtr = this.goPointerTypeOfExpression?.(left, leftText);
        const rPtr = this.goPointerTypeOfExpression?.(right, rightText);
        if ((lPtr !== undefined) && (lPtr === rPtr)
            && this.goDerefRepeatableOperand?.(left, leftText) && this.goDerefRepeatableOperand?.(right, rightText)) {
            const lu = h144g06Unwrap (left);
            const ru = h144g06Unwrap (right);
            const lGuarded = (lu?.kind === h144g06SyntaxKind.Identifier) && Boolean (this.goHasEnclosingNilGuard?.(lu) || this.goHasExitingNilGuard?.(lu));
            const rGuarded = (ru?.kind === h144g06SyntaxKind.Identifier) && Boolean (this.goHasEnclosingNilGuard?.(ru) || this.goHasExitingNilGuard?.(ru));
            if (lGuarded && rGuarded) {
                return isEq ? `(*${leftText} == *${rightText})` : `(*${leftText} != *${rightText})`;
            }
            if (rGuarded) {
                return isEq ? `(${leftText} != nil && *${leftText} == *${rightText})` : `(${leftText} == nil || *${leftText} != *${rightText})`;
            }
            if (lGuarded) {
                return isEq ? `(${rightText} != nil && *${leftText} == *${rightText})` : `(${rightText} == nil || *${leftText} != *${rightText})`;
            }
        }
        return prev.call (this, left, right, leftText, rightText, isEq);
    });

    const isBoolPtrDecl = (go: any, decl: any): boolean => {
        if (boolPtrDecls.has (decl)) { return true; }
        if (boolPtrCheckCache.has (decl)) { return boolPtrCheckCache.get (decl)!; }
        if (boolPtrChecking.has (decl)) { return false; }
        boolPtrChecking.add (decl);
        let ok = false;
        try {
            ok = h144g06CheckNilBoolPtr (go, decl);
        } finally {
            boolPtrChecking.delete (decl);
        }
        boolPtrCheckCache.set (decl, ok);
        return ok;
    };

    h144g06InstAround (goTranspiler, 'goDeclaredTypeOfIdentifier', function (this: any, prev, node) {
        const known = prev.call (this, node);
        if ((known !== undefined) || (node?.kind !== h144g06SyntaxKind.Identifier)) { return known; }
        const decl = h144g06ParamDecl (this, node);
        if (decl === undefined) { return undefined; }
        if (declaredTypes.has (decl)) { return declaredTypes.get (decl); }
        if (isBoolPtrDecl (this, decl)) { return '*bool'; }
        return undefined;
    });

    h144g06InstAround (goTranspiler, 'printVariableDeclarationList', function (this: any, prev, node, identation) {
        const printed = prev.call (this, node, identation);
        if ((typeof printed !== 'string') || (node?.declarations?.length !== 1) || (node.parent?.kind !== h144g06SyntaxKind.VariableStatement)) { return printed; }
        const decl = node.declarations[0];
        if (!h144g06IsIdent (decl?.name) || (H144_G06_GUARD_NAMES.indexOf (decl.name.text) >= 0) || h144g06IsTestSource (this, decl)) { return printed; }
        const name = this.printNode (decl.name, 0);
        const scope = this.goEnclosingFunction?.(decl);
        if (scope === undefined) { return printed; }
        const outerScope = this.goOutermostFunction?.(decl) ?? scope;

        const multiNilMatch = new RegExp ('^([ \\t]*)var ' + name + ' any = nil\\n([\\s\\S]+)$').exec (printed);
        if ((multiNilMatch !== null) && (decl.initializer !== undefined)) {
            const init = h144g06Unwrap (decl.initializer);
            if ((init?.kind === h144g06SyntaxKind.BinaryExpression) && (init.operatorToken?.kind === h144g06SyntaxKind.PlusToken)
                && !this.goTypeNameIsShadowed?.(scope, '*string') && !h144g06HasTmpClash (this, outerScope, name + 'Str')) {
                const leaves = h144g06ConcatLeaves (init);
                if ((leaves.length >= 2) && leaves.every ((leaf: any) => h144g06IsConcatStringLeaf (this, leaf))) {
                    const lines = printed.split ('\n');
                    const assignRe = new RegExp ('^([ \\t]*)' + name + ' = (.+)$');
                    let sawNonNil = false;
                    let linesOk = true;
                    for (let i = 1; i < lines.length; i++) {
                        const lm = assignRe.exec (lines[i]);
                        if (lm === null) { continue; }
                        const rhs = lm[2].trim ();
                        if (/^nil(?:\s*\/\/.*)?$/.test (rhs)) { continue; }
                        if (h144g06HasBareAddCall (rhs) || rhs.includes ('func(')) { linesOk = false; break; }
                        sawNonNil = true;
                    }
                    const occ = linesOk && sawNonNil ? h144g06CollectOccurrences (this, decl) : undefined;
                    if ((occ !== undefined) && occ.writes.every ((w: any) => w.parent?.kind === h144g06SyntaxKind.ExpressionStatement)
                        && occ.writes.every ((w: any) => h144g06StringWriteKind (this, w.right, w, decl.name.text, strPtrDecls) !== undefined)
                        && occ.reads.every ((r: any) => h144g06PtrReadIsSafe (this, r, '*string'))) {
                        lines[0] = multiNilMatch[1] + 'var ' + name + ' *string = nil';
                        for (let i = 1; i < lines.length; i++) {
                            const lm = assignRe.exec (lines[i]);
                            if ((lm !== null) && !/^nil(?:\s*\/\/.*)?$/.test (lm[2].trim ())) {
                                const tmp = h144g06FreshLineTmp (this, decl, name + 'Str', i, lineKeys);
                                if (tmp !== undefined) {
                                    lines[i] = lm[1] + tmp + ' := ' + lm[2] + '\n' + lm[1] + name + ' = &' + tmp;
                                }
                            }
                        }
                        strPtrDecls.set (decl, name);
                        return lines.join ('\n');
                    }
                }
            }
            return printed;
        }

        const m = new RegExp ('^([ \\t]*)var ' + name + ' any = ([^\\n]+)$').exec (printed);
        if (m === null) { return printed; }
        const indent = m[1];
        const rhsText = m[2];

        if (decl.initializer?.kind === h144g06SyntaxKind.Identifier) {
            const srcDecl = h144g06ParamDecl (this, decl.initializer);
            const srcType = (srcDecl !== undefined) ? declaredTypes.get (srcDecl) : undefined;
            if ((srcType === '*bool') && !this.goTypeNameIsShadowed?.(scope, srcType)) {
                const occ = h144g06CollectOccurrences (this, decl);
                if ((occ !== undefined) && (occ.writes.length === 0)
                    && occ.reads.every ((r: any) => h144g06IsMapOrSliceValueRead (r) && !h144g06IsDirectReturnObjProp (r))) {
                    declaredTypes.set (decl, srcType);
                    return indent + 'var ' + name + ' ' + srcType + ' = ' + rhsText;
                }
            }
        }

        if ((rhsText === 'nil') && h144g06IsNilInit (decl.initializer)) {
            if (isBoolPtrDecl (this, decl)) {
                boolPtrDecls.set (decl, name);
                declaredTypes.set (decl, '*bool');
                return indent + 'var ' + name + ' *bool = nil';
            }
            const occ = h144g06CollectOccurrences (this, decl);
            if ((occ === undefined) || (occ.writes.length === 0)) { return printed; }
            if (occ.writes.every ((w: any) => w.parent?.kind === h144g06SyntaxKind.ExpressionStatement)) {
                const strKinds = occ.writes.map ((w: any) => h144g06StringWriteKind (this, w.right, w, decl.name.text, strPtrDecls));
                if (!this.goTypeNameIsShadowed?.(scope, '*string') && !h144g06HasTmpClash (this, outerScope, name + 'Str')
                    && strKinds.every ((k: any) => k !== undefined) && strKinds.some ((k: any) => (k !== 'nil') && (k !== 'self'))
                    && occ.reads.every ((r: any) => h144g06PtrReadIsSafe (this, r, '*string'))) {
                    strPtrDecls.set (decl, name);
                    return indent + 'var ' + name + ' *string = nil';
                }
                const int64Kinds = occ.writes.map ((w: any) => h144g06Int64NilWriteKind (this, w.right, decl.name.text));
                if (!this.goTypeNameIsShadowed?.(scope, '*int64') && !h144g06HasTmpClash (this, outerScope, name + 'Val')
                    && int64Kinds.every ((k: any) => k !== undefined) && int64Kinds.some ((k: any) => (k !== 'nil') && (k !== 'self'))
                    && occ.reads.every ((r: any) => h144g06PtrReadIsSafe (this, r, '*int64'))) {
                    int64PtrDecls.set (decl, name);
                    return indent + 'var ' + name + ' *int64 = nil';
                }
                const float64Kinds = occ.writes.map ((w: any) => h144g06Float64NilWriteKind (this, w.right, decl.name.text, float64PtrDecls));
                if (!this.goTypeNameIsShadowed?.(scope, '*float64') && !h144g06HasTmpClash (this, outerScope, name + 'Val')
                    && float64Kinds.every ((k: any) => k !== undefined) && float64Kinds.some ((k: any) => (k !== 'nil') && (k !== 'self'))
                    && occ.reads.every ((r: any) => h144g06PtrReadIsSafe (this, r, '*float64'))) {
                    float64PtrDecls.set (decl, name);
                    return indent + 'var ' + name + ' *float64 = nil';
                }
                const intKinds = occ.writes.map ((w: any) => h144g06IntNilWriteKind (this, w.right));
                if (!this.goTypeNameIsShadowed?.(scope, '*int') && !h144g06HasTmpClash (this, outerScope, name + 'Val')
                    && intKinds.every ((k: any) => (k === 'nil') || (k === 'func-int')) && intKinds.some ((k: any) => k === 'func-int')
                    && occ.reads.every ((r: any) => h144g06PtrReadIsSafe (this, r, '*int'))) {
                    intPtrDecls.set (decl, name);
                    return indent + 'var ' + name + ' *int = nil';
                }
                const mapKinds = occ.writes.map ((w: any) => h144g06MapWriteKind (this, w.right, decl.name.text, mapDecls));
                if (!this.goTypeNameIsShadowed?.(scope, 'map[string]any')
                    && mapKinds.every ((k: any) => k !== undefined) && mapKinds.some ((k: any) => k === 'map')
                    && (occ.reads.length > 0) && occ.reads.every ((r: any) => h144g06MapReadIsSafe (r))) {
                    mapDecls.set (decl, name);
                    declaredTypes.set (decl, 'map[string]any');
                    return indent + 'var ' + name + ' map[string]any = nil';
                }
            }
            return printed;
        }

        if ((rhsText === '0') && (decl.initializer?.kind === h144g06SyntaxKind.NumericLiteral) && (decl.initializer.text === '0')) {
            const occ = h144g06CollectOccurrences (this, decl);
            if ((occ === undefined) || (occ.writes.length === 0)) { return printed; }
            const writeKinds = occ.writes.map ((w: any) => h144g06ZeroWriteKind (this, w.right, int64PtrDecls));
            if (writeKinds.every ((k: any) => (k === 'int64') || (k === 'deref-int64') || (k === 'deref-safe-int'))
                && !this.goTypeNameIsShadowed?.(scope, 'int64')
                && occ.reads.every ((r: any) => h144g06ZeroValueReadIsSafe (this, r, 'int64'))) {
                const hasDeref = writeKinds.includes ('deref-int64') || writeKinds.includes ('deref-safe-int');
                if (!hasDeref || occ.writes.every ((w: any) => w.parent?.kind === h144g06SyntaxKind.ExpressionStatement)) {
                    if (hasDeref) { derefInt64Decls.set (decl, name); }
                    declaredTypes.set (decl, 'int64');
                    return indent + 'var ' + name + ' int64 = 0';
                }
            }
            if (writeKinds.every ((k: any) => k === 'float64') && !this.goTypeNameIsShadowed?.(scope, 'float64')
                && occ.reads.every ((r: any) => h144g06ZeroValueReadIsSafe (this, r, 'float64'))) {
                declaredTypes.set (decl, 'float64');
                return indent + 'var ' + name + ' float64 = 0';
            }
            for (const [ ptrType, zeroExpr ] of [ [ '*float64', 'float64(0)' ], [ '*int64', 'int64(0)' ] ] as const) {
                if (writeKinds.every ((k: any) => k === ptrType) && !this.goTypeNameIsShadowed?.(scope, ptrType)
                    && occ.reads.every ((r: any) => h144g06PtrReadIsSafe (this, r, ptrType))) {
                    const initVar = this.goNumberedLocalName (decl.initializer, name + 'Init');
                    if (initVar !== undefined) {
                        declaredTypes.set (decl, ptrType);
                        return indent + initVar + ' := ' + zeroExpr + '\n' + indent + 'var ' + name + ' ' + ptrType + ' = &' + initVar;
                    }
                }
            }
        }
        return printed;
    });

    h144g06InstAround (goTranspiler, 'printExpressionStatement', function (this: any, prev, node, identation) {
        const printed = prev.call (this, node, identation);
        const expr = node?.expression;
        if ((typeof printed !== 'string') || (expr?.kind !== h144g06SyntaxKind.BinaryExpression) || (expr.operatorToken?.kind !== h144g06SyntaxKind.EqualsToken)
            || (expr.left?.kind !== h144g06SyntaxKind.Identifier)) { return printed; }
        const decl = h144g06ParamDecl (this, expr.left);
        if (decl === undefined) { return printed; }

        if (derefInt64Decls.has (decl)) {
            const name = derefInt64Decls.get (decl)!;
            const wk = h144g06ZeroWriteKind (this, expr.right, int64PtrDecls);
            if (wk === 'deref-int64') {
                const rhs = h144g06Unwrap (expr.right);
                if (rhs?.kind === h144g06SyntaxKind.Identifier) {
                    const rhsName = this.printNode (rhs, 0);
                    return printed.replace (new RegExp ('^([ \\t]*)' + name + ' = ' + rhsName + '$', 'm'), '$1' + name + ' = *' + rhsName);
                }
            } else if (wk === 'deref-safe-int') {
                return printed.replace (new RegExp ('^([ \\t]*)' + name + ' = (this\\.SafeInteger\\([^\\n]+)$', 'm'), '$1' + name + ' = (*$2)');
            }
            return printed;
        }

        if (boolPtrDecls.has (decl)) {
            const name = boolPtrDecls.get (decl)!;
            const wk = h144g06BoolWriteKind (this, expr.right, decl.name?.text);
            if ((wk === 'nil') || (wk === 'self')) { return printed; }
            if (wk === '*bool') {
                return printed.includes ('\n') ? printed.replace (new RegExp ('^([ \\t]*)' + name + ' = \\*([A-Za-z_]\\w*)$', 'gm'), '$1' + name + ' = $2') : printed;
            }
            const lines = printed.split ('\n');
            const assignRe = new RegExp ('^([ \\t]*)' + name + ' = (.+)$');
            const selfRe = new RegExp ('^' + name + '(?:\\s*\\/\\/.*)?$');
            for (let i = 0; i < lines.length; i++) {
                const lm = assignRe.exec (lines[i]);
                if ((lm !== null) && !/^nil(?:\s*\/\/.*)?$/.test (lm[2].trim ()) && !selfRe.test (lm[2].trim ())) {
                    const tmp = h144g06FreshLineTmp (this, node, name + 'Bool', i, lineKeys);
                    if (tmp !== undefined) {
                        lines[i] = lm[1] + tmp + ' := ' + lm[2] + '\n' + lm[1] + name + ' = &' + tmp;
                    }
                }
            }
            return lines.join ('\n');
        }

        if (strPtrDecls.has (decl)) {
            const name = strPtrDecls.get (decl)!;
            const wk = h144g06StringWriteKind (this, expr.right, undefined, decl.name?.text ?? name, strPtrDecls);
            if ((wk === 'nil') || (wk === 'self')) { return printed; }
            if (wk === '*string') {
                return printed.includes ('\n') ? printed.replace (new RegExp ('^([ \\t]*)' + name + ' = \\*([A-Za-z_]\\w*)$', 'gm'), '$1' + name + ' = $2') : printed;
            }
            const lines = printed.split ('\n');
            const assignRe = new RegExp ('^([ \\t]*)' + name + ' = (.+)$');
            const selfRe = new RegExp ('^' + name + '(?:\\s*\\/\\/.*)?$');
            for (let i = 0; i < lines.length; i++) {
                const lm = assignRe.exec (lines[i]);
                if ((lm !== null) && !/^nil(?:\s*\/\/.*)?$/.test (lm[2].trim ()) && !selfRe.test (lm[2].trim ())) {
                    const tmp = h144g06FreshLineTmp (this, node, name + 'Str', i, lineKeys);
                    if (tmp !== undefined) {
                        lines[i] = lm[1] + tmp + ' := ' + lm[2] + '\n' + lm[1] + name + ' = &' + tmp;
                    }
                }
            }
            return lines.join ('\n');
        }

        if (int64PtrDecls.has (decl)) {
            const name = int64PtrDecls.get (decl)!;
            const wk = h144g06Int64NilWriteKind (this, expr.right, decl.name?.text ?? name);
            if ((wk === 'nil') || (wk === 'self')) { return printed; }
            if (wk === '*int64') {
                return printed.includes ('\n') ? printed.replace (new RegExp ('^([ \\t]*)' + name + ' = \\*([A-Za-z_]\\w*)$', 'gm'), '$1' + name + ' = $2') : printed;
            }
            const lines = printed.split ('\n');
            const assignRe = new RegExp ('^([ \\t]*)' + name + ' = (.+)$');
            const selfRe = new RegExp ('^' + name + '(?:\\s*\\/\\/.*)?$');
            for (let i = 0; i < lines.length; i++) {
                const lm = assignRe.exec (lines[i]);
                if ((lm !== null) && !/^nil(?:\s*\/\/.*)?$/.test (lm[2].trim ()) && !selfRe.test (lm[2].trim ())) {
                    const tmp = h144g06FreshLineTmp (this, node, name + 'Val', i, lineKeys);
                    if (tmp !== undefined) {
                        const lit = /^(-?\d+)(\s*(?:\/\/.*)?)$/.exec (lm[2].trim ());
                        const rhsExpr = (lit !== null) ? ('int64(' + lit[1] + ')' + lit[2]) : lm[2];
                        lines[i] = lm[1] + tmp + ' := ' + rhsExpr + '\n' + lm[1] + name + ' = &' + tmp;
                    }
                }
            }
            return lines.join ('\n');
        }

        if (float64PtrDecls.has (decl)) {
            const name = float64PtrDecls.get (decl)!;
            const wk = h144g06Float64NilWriteKind (this, expr.right, decl.name?.text ?? name, float64PtrDecls);
            if ((wk === 'nil') || (wk === 'self')) { return printed; }
            if (wk === '*float64') {
                return printed.includes ('\n') ? printed.replace (new RegExp ('^([ \\t]*)' + name + ' = \\*([A-Za-z_]\\w*)$', 'gm'), '$1' + name + ' = $2') : printed;
            }
            const lines = printed.split ('\n');
            const assignRe = new RegExp ('^([ \\t]*)' + name + ' = (.+)$');
            const selfRe = new RegExp ('^' + name + '(?:\\s*\\/\\/.*)?$');
            for (let i = 0; i < lines.length; i++) {
                const lm = assignRe.exec (lines[i]);
                if ((lm !== null) && !/^nil(?:\s*\/\/.*)?$/.test (lm[2].trim ()) && !selfRe.test (lm[2].trim ())) {
                    const tmp = h144g06FreshLineTmp (this, node, name + 'Val', i, lineKeys);
                    if (tmp !== undefined) {
                        lines[i] = lm[1] + tmp + ' := ' + lm[2] + '\n' + lm[1] + name + ' = &' + tmp;
                    }
                }
            }
            return lines.join ('\n');
        }

        if (intPtrDecls.has (decl)) {
            const name = intPtrDecls.get (decl)!;
            const re = new RegExp ('^((?:[ \\t]*\\/\\/[^\\n]*\\n)*)([ \\t]*)' + name + ' = (func\\(\\) int \\{[\\s\\S]*?\\}\\(\\))(\\s*(?:\\/\\/[^\\n]*)?)$');
            const m = re.exec (printed);
            if (m !== null) {
                const tmp = h144g06FreshLineTmp (this, node, name + 'Val', 0, lineKeys);
                if (tmp !== undefined) {
                    return m[1] + m[2] + tmp + ' := ' + m[3] + m[4] + '\n' + m[2] + name + ' = &' + tmp;
                }
            }
            return printed;
        }

        return printed;
    });
}

// ---- H145-G04: Go zero-init, ternary, derefPtr & extended nil-init local typing ----
const H145_G04_STR_FIELDS = new Set ([ 'apiKey', 'secret', 'password', 'uid', 'id', 'hostname' ]);
const H145_G04_STR_VALUE_METHODS = new Set ([
    ...H144_G06_STR_VALUE_METHODS, 'customEncode', 'symbol',
]);
const H145_G04_STR_PTR_METHODS = new Set ([
    ...H144_G06_STR_PTR_METHODS, 'networkCodeToId', 'getAmount', 'convertToInstrumentType',
    'findTimeframe', 'safeStringLowerN', 'safeStringUpperN',
]);
const H145_G04_SAFE_STR_PTR_CALLEES = new Set ([
    ...H144_G06_SAFE_STR_PTR_CALLEES, 'hashString', 'implodeParams', 'symbol', 'marketId',
    'parseNumber', 'priceToPrecision', 'fromEv',
]);
const H145_G04_SAFE_FLOAT_PTR_CALLEES = new Set ([
    ...H144_G06_SAFE_FLOAT_PTR_CALLEES, 'parseNumber', 'safeValue2',
]);
const H145_G04_SAFE_INT_PTR_CALLEES = new Set ([
    ...H144_G06_SAFE_INT_PTR_CALLEES, 'parseToInt', 'safeTimestamp',
]);
const H145_G04_MAP_VALUE_METHODS = new Set ([
    ...H144_G06_MAP_VALUE_METHODS, 'getMarketFromSymbols', 'eipMessageForOrder',
]);
const H145_G04_SAFE_MAP_CALLEES = new Set ([
    ...H144_G06_SAFE_MAP_CALLEES, 'parseTicker', 'parseOrders', 'parseTrades',
    'ethEncodeStructuredData', 'keysort', 'json', 'deepExtend', 'getMarketFromSymbols',
    'watch', 'watchMultiple',
]);

function h145g04Unwrap (node: any): any {
    let cur = node;
    while ((cur !== undefined) && ((cur.kind === h144g06SyntaxKind.ParenthesizedExpression) || (cur.kind === h144g06SyntaxKind.AsExpression) || (cur.kind === h144g06SyntaxKind.TypeAssertionExpression) || (cur.kind === h144g06SyntaxKind.NonNullExpression))) {
        cur = cur.expression;
    }
    return cur;
}

function h145g04IsNumLit (node: any): boolean {
    const inner = h144g06UnwrapParens (node);
    if (inner?.kind === h144g06SyntaxKind.NumericLiteral) { return /^[0-9]+(?:\.[0-9]+)?$/.test (inner.text); }
    if ((inner?.kind === h144g06SyntaxKind.PrefixUnaryExpression) && (inner.operator === h144g06SyntaxKind.MinusToken)
        && (inner.operand?.kind === h144g06SyntaxKind.NumericLiteral)) { return /^[0-9]+(?:\.[0-9]+)?$/.test (inner.operand.text); }
    return false;
}

function h145g04FlattenTernaryArms (node: any, out: any[]): void {
    const inner = h145g04Unwrap (node);
    if (inner === undefined) { return; }
    if (inner.kind === h144g06SyntaxKind.ConditionalExpression) {
        h145g04FlattenTernaryArms (inner.whenTrue, out);
        h145g04FlattenTernaryArms (inner.whenFalse, out);
        return;
    }
    out.push (inner);
}

function h145g04StripLineComment (s: string): string {
    const idx = s.indexOf (' //');
    return ((idx >= 0) ? s.substring (0, idx) : s).trim ();
}

function h145g04IsSafeNumberOrParseNumberDecl (decl: any): boolean {
    if ((decl?.kind !== h144g06SyntaxKind.VariableDeclaration) || (decl.initializer === undefined)) { return false; }
    const init = h145g04Unwrap (decl.initializer);
    if ((init?.kind !== h144g06SyntaxKind.CallExpression) || (init.expression?.kind !== h144g06SyntaxKind.PropertyAccessExpression)
        || (init.expression.expression?.kind !== h144g06SyntaxKind.ThisKeyword)) { return false; }
    return [ 'parseNumber', 'safeNumber', 'safeNumber2', 'safeNumberN', 'safeFloat', 'safeFloat2' ].includes (init.expression.name?.text);
}

function h145g04IsFloat64Arith (go: any, node: any, printed: string): boolean {
    const inner = h145g04Unwrap (node);
    if ((inner?.kind !== h144g06SyntaxKind.BinaryExpression) || (printed === '') || printed.includes ('\n') || printed.includes ('func(')
        || /^(?:ccxt\.)?(?:Add|Subtract|Multiply|Divide)\(/.test (printed)) { return false; }
    const op = inner.operatorToken?.kind;
    if (![ h144g06SyntaxKind.PlusToken, h144g06SyntaxKind.MinusToken, h144g06SyntaxKind.AsteriskToken, h144g06SyntaxKind.SlashToken ].includes (op)) { return false; }
    const isFloatIdent = (u: any): boolean => {
        if (u?.kind !== h144g06SyntaxKind.Identifier) { return false; }
        const t = h144g06TupleDestructuredType (go, u);
        if ((t === 'float64') || (t === '*float64')) { return true; }
        const d = h144g06ParamDecl (go, u);
        return (d !== undefined) && h145g04IsSafeNumberOrParseNumberDecl (d);
    };
    const isNumOperand = (n: any): boolean => {
        const u = h145g04Unwrap (n);
        if (isFloatIdent (u) || h145g04IsNumLit (u)) { return true; }
        if (u?.kind === h144g06SyntaxKind.Identifier) {
            const t = h144g06TupleDestructuredType (go, u);
            return (t === 'int64') || (t === 'int');
        }
        return false;
    };
    const hasFloat = isFloatIdent (h145g04Unwrap (inner.left)) || isFloatIdent (h145g04Unwrap (inner.right))
        || ((op === h144g06SyntaxKind.SlashToken) && printed.includes ('float64('));
    if (!hasFloat || !isNumOperand (inner.left) || !isNumOperand (inner.right)) { return false; }
    for (const side of [ inner.left, inner.right ]) {
        const u = h145g04Unwrap (side);
        if (u?.kind === h144g06SyntaxKind.Identifier) {
            const t = h144g06TupleDestructuredType (go, u);
            const isPtr = (t === '*float64') || ((t === undefined) && h145g04IsSafeNumberOrParseNumberDecl (h144g06ParamDecl (go, u)));
            if (isPtr && !printed.includes ('*' + go.printNode (u, 0))) { return false; }
        }
    }
    return true;
}

function h145g04IsNilCheckInt64Ternary (go: any, init: any): boolean {
    const cond = h145g04Unwrap (init);
    if (cond?.kind !== h144g06SyntaxKind.ConditionalExpression) { return false; }
    const test = h145g04Unwrap (cond.condition);
    if (test?.kind !== h144g06SyntaxKind.BinaryExpression) { return false; }
    const op = test.operatorToken?.kind;
    const isEqNil = (op === h144g06SyntaxKind.EqualsEqualsEqualsToken) || (op === h144g06SyntaxKind.EqualsEqualsToken);
    const isNeNil = (op === h144g06SyntaxKind.ExclamationEqualsEqualsToken) || (op === h144g06SyntaxKind.ExclamationEqualsToken);
    if (!isEqNil && !isNeNil) { return false; }
    const lhs = h145g04Unwrap (test.left);
    const rhs = h145g04Unwrap (test.right);
    const guardedIdent = h144g06IsNilLit (rhs) ? lhs : (h144g06IsNilLit (lhs) ? rhs : undefined);
    if ((guardedIdent?.kind !== h144g06SyntaxKind.Identifier) || (go.goDeclaredTypeOfIdentifier?.(guardedIdent) !== '*int64')) { return false; }
    const litBranch = isEqNil ? cond.whenTrue : cond.whenFalse;
    const exprBranch = isEqNil ? cond.whenFalse : cond.whenTrue;
    if (!h144g06IsIntLit (litBranch)) { return false; }
    const eb = h145g04Unwrap (exprBranch);
    if ((eb?.kind === h144g06SyntaxKind.BinaryExpression)
        && [ h144g06SyntaxKind.PlusToken, h144g06SyntaxKind.MinusToken, h144g06SyntaxKind.AsteriskToken ].includes (eb.operatorToken?.kind)) {
        const isGuardedOrLit = (n: any): boolean => {
            const u = h145g04Unwrap (n);
            return h144g06IsIntLit (u) || ((u?.kind === h144g06SyntaxKind.Identifier) && (u.text === guardedIdent.text));
        };
        return isGuardedOrLit (eb.left) && isGuardedOrLit (eb.right) && !(h144g06IsIntLit (eb.left) && h144g06IsIntLit (eb.right));
    }
    return false;
}

function h145g04IsNonNilInt64Expr (go: any, node: any): boolean {
    const inner = h145g04Unwrap (node);
    if (inner === undefined) { return false; }
    if (h144g06IsIntLit (inner)) { return true; }
    if (inner.kind === h144g06SyntaxKind.Identifier) {
        return go.goDeclaredTypeOfIdentifier?.(inner) === 'int64';
    }
    if ((inner.kind === h144g06SyntaxKind.PrefixUnaryExpression) && (inner.operator === h144g06SyntaxKind.MinusToken)) {
        return h145g04IsNonNilInt64Expr (go, inner.operand);
    }
    return false;
}

function h145g04IsNonNilInt64Ternary (go: any, init: any): boolean {
    if (h145g04IsNilCheckInt64Ternary (go, init)) { return true; }
    const cond = h145g04Unwrap (init);
    if (cond?.kind !== h144g06SyntaxKind.ConditionalExpression) { return false; }
    const arms: any[] = [];
    h145g04FlattenTernaryArms (cond, arms);
    return (arms.length >= 2) && arms.every ((a) => h145g04IsNonNilInt64Expr (go, a))
        && arms.some ((a) => !h144g06IsIntLit (a));
}

function h145g04ArmKind (go: any, arm: any, family: '*bool' | '*int64' | '*float64' | '*string', declName: string, extraDecls: WeakMap<any, string>): string | undefined {
    const inner = h145g04Unwrap (arm);
    if (inner === undefined) { return undefined; }
    if (h144g06IsNilLit (inner)) { return 'nil'; }
    if (inner.kind === h144g06SyntaxKind.Identifier) {
        if (inner.text === declName) { return 'self'; }
        const idDecl = h144g06ParamDecl (go, inner);
        const extraT = (idDecl !== undefined) ? extraDecls.get (idDecl) : undefined;
        const t = extraT ?? h144g06TupleDestructuredType (go, inner);
        if (family === '*bool') { return (t === 'bool') ? 'val' : ((t === '*bool') ? 'ptr' : undefined); }
        if (family === '*int64') { return (t === 'int64') ? 'val' : ((t === '*int64') ? 'ptr' : undefined); }
        if (family === '*float64') { return (t === 'float64') ? 'val' : ((t === '*float64') ? 'ptr' : undefined); }
        if (family === '*string') { return (t === 'string') ? 'val' : ((t === '*string') ? 'ptr' : undefined); }
    }
    if (family === '*bool') {
        if ((inner.kind === h144g06SyntaxKind.TrueKeyword) || (inner.kind === h144g06SyntaxKind.FalseKeyword)) { return 'val'; }
        const wk = h144g06BoolWriteKind (go, inner, declName);
        return (wk === 'bool') ? 'val' : ((wk === '*bool') ? 'ptr' : undefined);
    }
    if (family === '*int64') {
        if (h144g06IsIntLit (inner)) { return 'int-lit'; }
        const wk = h144g06Int64NilWriteKind (go, inner, declName);
        if (wk === 'int64') { return 'val'; }
        if (wk === '*int64') { return 'ptr'; }
        if ((inner.kind === h144g06SyntaxKind.BinaryExpression)
            && [ h144g06SyntaxKind.PlusToken, h144g06SyntaxKind.MinusToken, h144g06SyntaxKind.AsteriskToken ].includes (inner.operatorToken?.kind)) {
            const printed = (go.printNode (inner, 0) ?? '').trim ();
            if ((printed !== '') && !printed.includes ('\n') && !printed.includes ('func(')
                && !/^(?:ccxt\.)?(?:Add|Subtract|Multiply|Divide)\(/.test (printed)) {
                const sides = [ h145g04Unwrap (inner.left), h145g04Unwrap (inner.right) ];
                const okSides = sides.every ((s) => h144g06IsIntLit (s) || ((s?.kind === h144g06SyntaxKind.Identifier)
                    && ([ 'int64', '*int64' ].includes (h144g06TupleDestructuredType (go, s) ?? ''))));
                if (okSides && sides.some ((s) => !h144g06IsIntLit (s))) {
                    const ptrsDeref = sides.every ((s) => (s?.kind !== h144g06SyntaxKind.Identifier)
                        || (h144g06TupleDestructuredType (go, s) !== '*int64')
                        || printed.includes ('*' + go.printNode (s, 0)));
                    if (ptrsDeref) { return 'val'; }
                }
            }
        }
        return undefined;
    }
    if (family === '*float64') {
        if (h145g04IsNumLit (inner)) { return 'num-lit'; }
        if ((inner.kind === h144g06SyntaxKind.CallExpression) && (inner.expression?.kind === h144g06SyntaxKind.PropertyAccessExpression)
            && (inner.expression.expression?.kind === h144g06SyntaxKind.Identifier) && (inner.expression.expression.text === 'Math')
            && (inner.expression.name?.text === 'pow')) {
            const printed = (go.printNode (inner, 0) ?? '').trim ();
            if (printed.startsWith ('math.Pow(') && !printed.includes ('\n')) { return 'val'; }
        }
        const printed = (go.printNode (inner, 0) ?? '').trim ();
        if (h145g04IsFloat64Arith (go, inner, printed)) { return 'val'; }
        const wk = h144g06Float64NilWriteKind (go, inner, declName, new WeakMap ());
        return (wk === 'float64') ? 'val' : ((wk === '*float64') ? 'ptr' : undefined);
    }
    if (family === '*string') {
        if ((inner.kind === h144g06SyntaxKind.StringLiteral) || (inner.kind === h144g06SyntaxKind.NoSubstitutionTemplateLiteral)) { return 'val'; }
        if ((inner.kind === h144g06SyntaxKind.PropertyAccessExpression) && (inner.expression?.kind === h144g06SyntaxKind.ThisKeyword)
            && H145_G04_STR_FIELDS.has (inner.name?.text)) { return 'val'; }
        if ((inner.kind === h144g06SyntaxKind.ElementAccessExpression) && (inner.expression?.kind === h144g06SyntaxKind.Identifier)
            && (go.goDeclaredTypeOfIdentifier?.(inner.expression) === '[]string')) {
            const printed = (go.printNode (inner, 0) ?? '').trim ();
            if ((printed !== '') && !printed.includes ('\n') && !printed.includes ('func(') && !/GetValue\(/.test (printed)) { return 'val'; }
        }
        if ((inner.kind === h144g06SyntaxKind.CallExpression) && (inner.expression?.kind === h144g06SyntaxKind.PropertyAccessExpression)
            && (inner.expression.expression?.kind === h144g06SyntaxKind.ThisKeyword)) {
            const m = inner.expression.name?.text;
            const printed = (go.printNode (inner, 0) ?? '').trim ();
            if ((printed !== '') && !printed.includes ('\n') && !printed.includes ('func(')) {
                if (H145_G04_STR_VALUE_METHODS.has (m)) { return 'val'; }
                if (H145_G04_STR_PTR_METHODS.has (m)) { return /^\(?\*/.test (printed) ? 'val' : 'ptr'; }
            }
        }
        const wk = h144g06StringWriteKind (go, inner, undefined, declName, new WeakMap ());
        return (wk === 'string') ? 'val' : ((wk === '*string') ? 'ptr' : undefined);
    }
    return undefined;
}

function h145g04MapArmKind (go: any, arm: any, declName: string, extraDecls: WeakMap<any, string>): string | undefined {
    const inner = h145g04Unwrap (arm);
    if (inner === undefined) { return undefined; }
    if (h144g06IsNilLit (inner)) { return 'nil'; }
    if (inner.kind === h144g06SyntaxKind.ObjectLiteralExpression) { return 'map'; }
    if (inner.kind === h144g06SyntaxKind.Identifier) {
        if (inner.text === declName) { return 'self'; }
        const idDecl = h144g06ParamDecl (go, inner);
        if ((idDecl !== undefined) && (extraDecls.get (idDecl) === 'map[string]any')) { return 'map'; }
        return (go.goDeclaredTypeOfIdentifier?.(inner) === 'map[string]any') ? 'map' : undefined;
    }
    if ((inner.kind === h144g06SyntaxKind.CallExpression) && (inner.expression?.kind === h144g06SyntaxKind.PropertyAccessExpression)
        && (inner.expression.expression?.kind === h144g06SyntaxKind.ThisKeyword)) {
        const m = inner.expression.name?.text;
        const printed = (go.printNode (inner, 0) ?? '').trim ();
        if ((printed === '') || printed.includes ('\n') || printed.includes ('func(')) { return undefined; }
        if (H145_G04_MAP_VALUE_METHODS.has (m)) { return 'map'; }
        if (((m === 'omit') || (m === 'keysort')) && (inner.arguments?.length >= 1)) {
            if (h145g04MapArmKind (go, inner.arguments[0], declName, extraDecls) === 'map') { return 'map'; }
        }
    }
    return undefined;
}

function h145g04PtrReadIsSafe (go: any, r: any, ptrType: '*bool' | '*int64' | '*float64' | '*string', allowSwapDecls?: WeakSet<any>): boolean {
    if (h144g06PtrReadIsSafe (go, r, ptrType)) { return true; }
    if (ptrType === '*bool') { return false; }
    const p = r.parent;
    // Swap temp `var temp = x` or `other = x` among tracked same-type *T locals.
    if ((allowSwapDecls !== undefined) && (p?.kind === h144g06SyntaxKind.VariableDeclaration) && (p.initializer === r) && allowSwapDecls.has (p)) { return true; }
    if ((allowSwapDecls !== undefined) && (p?.kind === h144g06SyntaxKind.BinaryExpression) && (p.operatorToken?.kind === h144g06SyntaxKind.EqualsToken)
        && (p.right === r) && (p.left?.kind === h144g06SyntaxKind.Identifier)) {
        const lhsDecl = h144g06ParamDecl (go, p.left);
        if ((lhsDecl !== undefined) && allowSwapDecls.has (lhsDecl)) { return true; }
    }
    if ((p?.kind === h144g06SyntaxKind.ConditionalExpression) && ((p.whenTrue === r) || (p.whenFalse === r))
        && (p.parent?.kind === h144g06SyntaxKind.VariableDeclaration) && (p.parent.initializer === p)) {
        const pOcc = h144g06CollectOccurrences (go, p.parent);
        if ((pOcc !== undefined) && (pOcc.writes.length === 0) && pOcc.reads.every ((pr: any) => h144g06PtrReadIsSafe (go, pr, ptrType))) { return true; }
    }
    if (ptrType === '*string') {
        if (h144g06IsThisCallArg (r, H145_G04_SAFE_STR_PTR_CALLEES)) { return true; }
        if ((p?.kind === h144g06SyntaxKind.CallExpression) && (p.expression?.kind === h144g06SyntaxKind.PropertyAccessExpression)
            && (p.expression.expression?.kind === h144g06SyntaxKind.Identifier) && (p.expression.expression.text === 'Precise')
            && /^string/.test (p.expression.name?.text ?? '')) { return true; }
        if ((p?.kind === h144g06SyntaxKind.CallExpression) && (p.arguments?.[0] === r)
            && (p.expression?.kind === h144g06SyntaxKind.PropertyAccessExpression)
            && (p.expression.name?.text === 'getLimit')) { return true; }
        return false;
    }
    if (ptrType === '*int64') {
        return h144g06IsThisCallArg (r, H145_G04_SAFE_INT_PTR_CALLEES);
    }
    if (ptrType === '*float64') {
        return h144g06IsThisCallArg (r, H145_G04_SAFE_FLOAT_PTR_CALLEES);
    }
    return false;
}

function h145g04MapReadIsSafe (r: any): boolean {
    if (h144g06MapReadIsSafe (r)) { return true; }
    if (h144g06IsThisCallArg (r, H145_G04_SAFE_MAP_CALLEES)) { return true; }
    const p = r.parent;
    if ((p?.kind === h144g06SyntaxKind.CallExpression) && (p.arguments?.length === 1) && (p.arguments[0] === r)
        && (p.expression?.kind === h144g06SyntaxKind.PropertyAccessExpression) && (p.expression.name?.text === 'append')) {
        return true;
    }
    return false;
}

function h145g04StripDerefScalar (s: string): string | undefined {
    const m = /^(?:ccxt\.)?DerefScalar\(/.exec (s);
    if ((m === null) || !s.endsWith (')')) { return undefined; }
    let depth = 0;
    for (let i = m[0].length - 1; i < s.length; i++) {
        const ch = s[i];
        if (ch === '"') {
            i += 1;
            while ((i < s.length) && (s[i] !== '"')) { i += (s[i] === '\\') ? 2 : 1; }
            continue;
        }
        if (ch === '(') { depth += 1; } else if (ch === ')') {
            depth -= 1;
            if (depth === 0) { return (i === s.length - 1) ? s.substring (m[0].length, i).trim () : undefined; }
        }
    }
    return undefined;
}

function h145g04RewriteMapOmit (printed: string, name: string): string {
    return printed.replace (new RegExp ('^([ \\t]*' + name + ' = )this\\.Omit\\(', 'gm'), '$1this.OmitDict(');
}

function h145g04RewritePtrBlock (go: any, node: any, name: string, family: '*bool' | '*int64' | '*float64' | '*string', printed: string, armKinds: Map<string, string>, lineKeys: WeakMap<any, Map<number, object>>, uniformKind?: string): string | undefined {
    // Lower inline single-if IIFE ternary (`name = func() T { if c { return a } return b }()`) to if/else first.
    let work = printed.replace (
        new RegExp ('(^|\\n)([ \\t]*)' + name + ' = func\\(\\) (?:any|bool|int|int64|float64|string) \\{\\n\\2([ \\t]+)if ([^\\n]+) \\{\\n\\2\\3\\3return ([^\\n]+)\\n\\2\\3\\}\\n\\2\\3return ([^\\n]+)\\n\\2\\}\\(\\)(?=\\n|$)', 'g'),
        '$1$2if $4 {\n$2$3' + name + ' = $5\n$2} else {\n$2$3' + name + ' = $6\n$2}',
    );
    // Simplify `if derefPtr := <expr>; derefPtr != nil { name = *derefPtr } [else { name = nil }]`.
    work = work.replace (
        new RegExp ('(^|\\n)([ \\t]*)\\} else if derefPtr := ([^\\n;]+); derefPtr != nil \\{\\n\\2([ \\t]+)' + name + ' = \\*derefPtr\\n\\2\\} else \\{\\n\\2\\4' + name + ' = nil\\n\\2\\}(?=\\n|$)', 'g'),
        '$1$2} else {\n$2$4' + name + ' = $3\n$2}',
    );
    work = work.replace (
        new RegExp ('(^|\\n)([ \\t]*)\\} else if derefPtr := ([^\\n;]+); derefPtr != nil \\{\\n\\2([ \\t]+)' + name + ' = \\*derefPtr\\n\\2\\}(?=\\n|$)', 'g'),
        '$1$2} else {\n$2$4' + name + ' = $3\n$2}',
    );
    work = work.replace (
        new RegExp ('(^|\\n)([ \\t]*)if derefPtr := ([^\\n;]+); derefPtr != nil \\{\\n\\2([ \\t]+)' + name + ' = \\*derefPtr\\n\\2\\} else \\{\\n\\2\\4' + name + ' = nil\\n\\2\\}(?=\\n|$)', 'g'),
        '$1$2' + name + ' = $3',
    );
    work = work.replace (
        new RegExp ('(^|\\n)([ \\t]*)if derefPtr := ([^\\n;]+); derefPtr != nil \\{\\n\\2([ \\t]+)' + name + ' = \\*derefPtr\\n\\2\\}(?=\\n|$)', 'g'),
        '$1$2' + name + ' = $3',
    );
    const lines = work.split ('\n');
    const assignRe = new RegExp ('^([ \\t]*)' + name + ' = (.+)$');
    const suffix = (family === '*bool') ? 'Bool' : ((family === '*string') ? 'Str' : 'Val');
    for (let i = 0; i < lines.length; i++) {
        const lm = assignRe.exec (lines[i]);
        if (lm === null) { continue; }
        const ind = lm[1];
        const rhsRaw = lm[2];
        const rhs = h145g04StripLineComment (rhsRaw);
        if ((rhs === 'nil') || (rhs === name)) { continue; }
        if (rhs.includes ('func(') || /\b(?:Ternary|SafeStringPtr|Int64PtrTyped)\(/.test (rhs) || rhs.startsWith ('&')) { return undefined; }
        const dsInner = h145g04StripDerefScalar (rhs);
        const lookupExpr = dsInner ?? rhs;
        const rhsUnparen = lookupExpr.replace (/^\(([\s\S]*)\)$/, '$1').trim ();
        const kind = armKinds.get (lookupExpr) ?? armKinds.get (rhsUnparen) ?? uniformKind;
        if (kind === undefined) { return undefined; }
        if (kind === 'ptr') {
            if (dsInner !== undefined) { lines[i] = ind + name + ' = ' + dsInner; }
            continue;
        }
        if ((kind === 'nil') || (kind === 'self')) { continue; }
        const tmp = h144g06FreshLineTmp (go, node, name + suffix, i + 1, lineKeys);
        if (tmp === undefined) { return undefined; }
        const expr = (kind === 'int-lit') ? ('int64(' + lookupExpr + ')') : ((kind === 'num-lit') ? ('float64(' + lookupExpr + ')') : lookupExpr);
        lines[i] = ind + tmp + ' := ' + expr + '\n' + ind + name + ' = &' + tmp;
    }
    return lines.join ('\n');
}

export function installH145G04 (goTranspiler: any): void {
    if ((goTranspiler === undefined) || goTranspiler.__h145g04Installed) { return; }
    goTranspiler.__h145g04Installed = true;
    const declaredTypes = new WeakMap<any, string> ();
    const int64TernaryDecls = new WeakSet<any> ();
    const int64TernaryChecked = new WeakMap<any, boolean> ();
    const int64TernaryInProgress = new Set<any> ();
    const int64ZeroTernaryDecls = new WeakSet<any> ();
    const sumZeroDecls = new WeakMap<any, { 'name': string, 'type': 'int64' | '*float64' }> ();
    const ptrWriteDecls = new WeakMap<any, { 'name': string, 'family': '*bool' | '*int64' | '*float64' | '*string' }> ();
    const mapWriteDecls = new WeakSet<any> ();
    const swapDecls = new WeakSet<any> ();
    const lineKeys = new WeakMap<any, Map<number, object>> ();
    let suppressIdent: any = undefined;

    const withSuppress = <T>(ident: any, fn: () => T): T => {
        const prevSup = suppressIdent;
        suppressIdent = ident;
        try {
            return fn ();
        } finally {
            suppressIdent = prevSup;
        }
    };

    const isInt64TernaryDecl = (go: any, decl: any): boolean => {
        if (int64TernaryDecls.has (decl)) { return true; }
        if (int64TernaryChecked.has (decl)) { return int64TernaryChecked.get (decl)!; }
        if (int64TernaryInProgress.has (decl)) { return false; }
        if ((decl?.kind !== h144g06SyntaxKind.VariableDeclaration) || !h144g06IsIdent (decl.name)
            || (decl.parent?.parent?.kind !== h144g06SyntaxKind.VariableStatement) || (decl.parent.declarations?.length !== 1)
            || h144g06IsTestSource (go, decl)) {
            int64TernaryChecked.set (decl, false);
            return false;
        }
        const scope = go.goEnclosingFunction?.(decl);
        if ((scope === undefined) || go.goTypeNameIsShadowed?.(scope, 'int64')) {
            int64TernaryChecked.set (decl, false);
            return false;
        }
        int64TernaryInProgress.add (decl);
        let ok = false;
        try {
            if (h145g04IsNonNilInt64Ternary (go, decl.initializer)) {
                const occ = h144g06CollectOccurrences (go, decl);
                ok = (occ !== undefined) && (occ.writes.length === 0);
            }
        } finally {
            int64TernaryInProgress.delete (decl);
        }
        int64TernaryChecked.set (decl, ok);
        if (ok) { int64TernaryDecls.add (decl); }
        return ok;
    };

    const buildArmKindMap = (go: any, arms: any[], family: '*bool' | '*int64' | '*float64' | '*string', declName: string): Map<string, string> | undefined => {
        const map = new Map<string, string> ();
        let hasNonNil = false;
        for (const a of arms) {
            const k = h145g04ArmKind (go, a, family, declName, declaredTypes);
            if (k === undefined) { return undefined; }
            if ((k !== 'nil') && (k !== 'self')) { hasNonNil = true; }
            if ((k === 'nil') || (k === 'self')) { continue; }
            const p = h145g04StripLineComment (go.printNode (a, 0) ?? '');
            if ((p === '') || p.includes ('\n')) { return undefined; }
            const prev = map.get (p);
            if ((prev !== undefined) && (prev !== k)) { return undefined; }
            map.set (p, k);
        }
        return hasNonNil ? map : undefined;
    };

    h144g06InstAround (goTranspiler, 'goDeclaredTypeOfIdentifier', function (this: any, prev, node) {
        if ((suppressIdent !== undefined) && (node === suppressIdent)) { return undefined; }
        const known = prev.call (this, node);
        if ((known !== undefined) || (node?.kind !== h144g06SyntaxKind.Identifier)) { return known; }
        const decl = h144g06ParamDecl (this, node);
        if (decl === undefined) { return undefined; }
        if (declaredTypes.has (decl)) { return declaredTypes.get (decl); }
        if (isInt64TernaryDecl (this, decl)) { return 'int64'; }
        return undefined;
    });

    h144g06InstAround (goTranspiler, 'printInlineEquality', function (this: any, prev, left, right, leftText: string, rightText: string, isEq: boolean) {
        const lIsId = (left?.kind === h144g06SyntaxKind.Identifier);
        const rIsId = (right?.kind === h144g06SyntaxKind.Identifier);
        if (lIsId && rIsId) {
            const lt = this.goDeclaredTypeOfIdentifier?.(left);
            const rt = this.goDeclaredTypeOfIdentifier?.(right);
            const lDecl = h144g06ParamDecl (this, left);
            const rDecl = h144g06ParamDecl (this, right);
            if ((lt === 'int') && (rt === 'int64') && (rDecl !== undefined) && ((declaredTypes.get (rDecl) === 'int64') || int64TernaryDecls.has (rDecl))) {
                return isEq ? `(int64(${leftText}) == ${rightText})` : `(int64(${leftText}) != ${rightText})`;
            }
            if ((rt === 'int') && (lt === 'int64') && (lDecl !== undefined) && ((declaredTypes.get (lDecl) === 'int64') || int64TernaryDecls.has (lDecl))) {
                return isEq ? `(${leftText} == int64(${rightText}))` : `(${leftText} != int64(${rightText}))`;
            }
        }
        return prev.call (this, left, right, leftText, rightText, isEq);
    });

    const tryDerefInitTyping = (go: any, decl: any, name: string, indent: string, scope: any, outerScope: any, initExpr: string): string | undefined => {
        if (decl.initializer === undefined) { return undefined; }
        const initFam = ([ '*string', '*int64', '*float64', '*bool' ] as const).find ((f) => h145g04ArmKind (go, decl.initializer, f, decl.name.text, declaredTypes) === 'ptr');
        if ((initFam !== undefined) && !go.goTypeNameIsShadowed?.(scope, initFam)) {
            const suffix = (initFam === '*bool') ? 'Bool' : ((initFam === '*string') ? 'Str' : 'Val');
            if (!h144g06HasTmpClash (go, outerScope, name + suffix)) {
                const occ = h144g06CollectOccurrences (go, decl);
                if ((occ !== undefined) && occ.writes.every ((w: any) => w.parent?.kind === h144g06SyntaxKind.ExpressionStatement)) {
                    const writesOk = occ.writes.every ((w: any) => {
                        const arms: any[] = [];
                        h145g04FlattenTernaryArms (w.right, arms);
                        return (arms.length > 0) && arms.every ((a) => h145g04ArmKind (go, a, initFam, decl.name.text, declaredTypes) !== undefined);
                    });
                    if (writesOk && occ.reads.every ((r: any) => h145g04PtrReadIsSafe (go, r, initFam))) {
                        declaredTypes.set (decl, initFam);
                        ptrWriteDecls.set (decl, { name, 'family': initFam });
                        return indent + 'var ' + name + ' ' + initFam + ' = ' + initExpr;
                    }
                }
            }
        }
        if ((initFam === '*string') || (initFam === '*float64')) {
            const occ = h144g06CollectOccurrences (go, decl);
            if ((occ !== undefined) && (occ.writes.length === 1) && (occ.writes[0].parent?.kind === h144g06SyntaxKind.ExpressionStatement)) {
                const wRhs = h145g04Unwrap (occ.writes[0].right);
                if (wRhs?.kind === h144g06SyntaxKind.Identifier) {
                    const partnerDecl = h144g06ParamDecl (go, wRhs);
                    if ((partnerDecl?.kind === h144g06SyntaxKind.VariableDeclaration) && (partnerDecl.initializer !== undefined)) {
                        const pInitKind = h145g04ArmKind (go, partnerDecl.initializer, initFam, partnerDecl.name?.text ?? '', declaredTypes);
                        const isCopyTemp = (pInitKind === undefined) && (partnerDecl.initializer.kind === h144g06SyntaxKind.Identifier)
                            && (h145g04ArmKind (go, h144g06ParamDecl (go, partnerDecl.initializer)?.initializer, initFam, '', declaredTypes) === 'ptr');
                        const tempSrcDecl = isCopyTemp ? h144g06ParamDecl (go, partnerDecl.initializer) : undefined;
                        if ((pInitKind === 'ptr') || isCopyTemp) {
                            const localSwap = new WeakSet<any> ([ decl, partnerDecl ]);
                            if (tempSrcDecl !== undefined) { localSwap.add (tempSrcDecl); }
                            for (const r of occ.reads) {
                                if ((r.parent?.kind === h144g06SyntaxKind.VariableDeclaration) && (r.parent.initializer === r)) { localSwap.add (r.parent); }
                            }
                            if (occ.reads.every ((r: any) => h145g04PtrReadIsSafe (go, r, initFam, localSwap))) {
                                declaredTypes.set (decl, initFam);
                                swapDecls.add (decl);
                                return indent + 'var ' + name + ' ' + initFam + ' = ' + initExpr;
                            }
                        }
                    }
                }
            }
        }
        return undefined;
    };

    h144g06InstAround (goTranspiler, 'printVariableStatement', function (this: any, prev, node, identation) {
        const decls = node?.declarationList?.declarations;
        const decl = (decls?.length === 1) ? decls[0] : undefined;
        const suppressForInt64 = (decl !== undefined) && h144g06IsIdent (decl?.name) && isInt64TernaryDecl (this, decl);
        const printed = suppressForInt64 ? withSuppress (decl.name, () => prev.call (this, node, identation)) : prev.call (this, node, identation);
        if ((typeof printed !== 'string') || (decl === undefined) || !h144g06IsIdent (decl?.name)
            || (H144_G06_GUARD_NAMES.indexOf (decl.name.text) >= 0) || h144g06IsTestSource (this, decl)) { return printed; }
        const name = this.printNode (decl.name, 0);
        const scope = this.goEnclosingFunction?.(decl);
        if (scope === undefined) { return printed; }
        const outerScope = this.goOutermostFunction?.(decl) ?? scope;

        const uninitM = new RegExp ('^((?:[ \\t]*\\/\\/[^\\n]*\\n)*)([ \\t]*)var ' + name + ' any\\n([\\s\\S]+)$').exec (printed);
        if (uninitM === null) {
            // Also lower `var <name> any = func() any { if c { return a } return b }()` for proven non-nil int64 ternaries (`pageSize`).
            if (suppressForInt64 || isInt64TernaryDecl (this, decl)) {
                const iifeM = new RegExp ('^((?:[ \\t]*\\/\\/[^\\n]*\\n)*)([ \\t]*)var ' + name + ' any = func\\(\\) (?:any|int|int64) \\{\\n\\2([ \\t]+)if ([^\\n]+) \\{\\n\\2\\3\\3return ([^\\n]+)\\n\\2\\3\\}\\n\\2\\3return ([^\\n]+)\\n\\2\\}\\(\\)$').exec (printed);
                if (iifeM !== null) {
                    declaredTypes.set (decl, 'int64');
                    const [ , iLead, iInd, iStep, iCond, iTrue, iFalse ] = iifeM;
                    return iLead + iInd + 'var ' + name + ' int64\n' + iInd + 'if ' + iCond + ' {\n' + iInd + iStep + name + ' = ' + iTrue + '\n' + iInd + '} else {\n' + iInd + iStep + name + ' = ' + iFalse + '\n' + iInd + '}';
                }
            }
            return printed;
        }
        const lead = uninitM[1];
        const indent = uninitM[2];
        const body = uninitM[3];

        // 1a. Non-nil int64 ternary (`pageSize`, `sz`, etc.).
        if (suppressForInt64 || isInt64TernaryDecl (this, decl)) {
            declaredTypes.set (decl, 'int64');
            return lead + indent + 'var ' + name + ' int64\n' + body;
        }

        // 1b. `derefPtr` init (`var x any\nif derefPtr := <*T call>; derefPtr != nil { x = *derefPtr }`).
        const derefM = new RegExp ('^' + indent + 'if derefPtr := ([^\\n;]+); derefPtr != nil \\{\\n' + indent + '\\t' + name + ' = \\*derefPtr\\n' + indent + '\\}$').exec (body);
        if (derefM !== null) {
            const typed = tryDerefInitTyping (this, decl, name, indent, scope, outerScope, derefM[1]);
            return (typed !== undefined) ? (lead + typed) : printed;
        }

        // 1c. Ternary-initialized `var <name> any\nif ...` (`*bool`, `*int64`, `*float64`, `*string`, `map[string]any`).
        const initUnwrapped = h145g04Unwrap (decl.initializer);
        if (initUnwrapped?.kind === h144g06SyntaxKind.ConditionalExpression) {
            const occ = h144g06CollectOccurrences (this, decl);
            if ((occ !== undefined) && (occ.writes.length === 0)) {
                const arms: any[] = [];
                h145g04FlattenTernaryArms (initUnwrapped, arms);
                if (arms.length >= 2) {
                    for (const fam of [ '*bool', '*int64', '*float64', '*string' ] as const) {
                        const suffix = (fam === '*bool') ? 'Bool' : ((fam === '*string') ? 'Str' : 'Val');
                        if (this.goTypeNameIsShadowed?.(scope, fam) || h144g06HasTmpClash (this, outerScope, name + suffix)) { continue; }
                        const armMap = buildArmKindMap (this, arms, fam, decl.name.text);
                        if ((armMap === undefined) || !occ.reads.every ((r: any) => h145g04PtrReadIsSafe (this, r, fam))) { continue; }
                        const distinctKinds = new Set ([ ...armMap.values () ]);
                        const uniformKind = (distinctKinds.size === 1) ? [ ...distinctKinds ][0] : undefined;
                        const rewrittenBody = h145g04RewritePtrBlock (this, node, name, fam, body, armMap, lineKeys, uniformKind);
                        if (rewrittenBody !== undefined) {
                            declaredTypes.set (decl, fam);
                            return lead + indent + 'var ' + name + ' ' + fam + '\n' + rewrittenBody;
                        }
                    }
                    if (!this.goTypeNameIsShadowed?.(scope, 'map[string]any')) {
                        const mapKinds = arms.map ((a) => h145g04MapArmKind (this, a, decl.name.text, declaredTypes));
                        if (mapKinds.every ((k) => k !== undefined) && mapKinds.includes ('map')
                            && (occ.reads.length > 0) && occ.reads.every ((r: any) => h145g04MapReadIsSafe (r))) {
                            declaredTypes.set (decl, 'map[string]any');
                            return lead + indent + 'var ' + name + ' map[string]any\n' + h145g04RewriteMapOmit (body, name);
                        }
                    }
                }
            }
        }
        return printed;
    });

    h144g06InstAround (goTranspiler, 'printVariableDeclarationList', function (this: any, prev, node, identation) {
        const printed = prev.call (this, node, identation);
        if ((typeof printed !== 'string') || (node?.declarations?.length !== 1) || (node.parent?.kind !== h144g06SyntaxKind.VariableStatement)) { return printed; }
        const decl = node.declarations[0];
        if (!h144g06IsIdent (decl?.name) || (H144_G06_GUARD_NAMES.indexOf (decl.name.text) >= 0) || h144g06IsTestSource (this, decl)) { return printed; }
        const name = this.printNode (decl.name, 0);
        const scope = this.goEnclosingFunction?.(decl);
        if (scope === undefined) { return printed; }
        const outerScope = this.goOutermostFunction?.(decl) ?? scope;

        // 2. Single-line `var <name> any = <rhs>`.
        const singleM = new RegExp ('^([ \\t]*)var ' + name + ' any = ([^\\n]+)$').exec (printed);
        if (singleM === null) { return printed; }
        const indent = singleM[1];
        const rhsText = singleM[2];

        // 2a. Read-only copy of a tracked swap *T local (`var temp any = baseVolume`).
        if (decl.initializer?.kind === h144g06SyntaxKind.Identifier) {
            const srcDecl = h144g06ParamDecl (this, decl.initializer);
            const srcType = (srcDecl !== undefined) ? declaredTypes.get (srcDecl) : undefined;
            if ((srcDecl !== undefined) && swapDecls.has (srcDecl) && (srcType !== undefined) && !this.goTypeNameIsShadowed?.(scope, srcType)) {
                const occ = h144g06CollectOccurrences (this, decl);
                if ((occ !== undefined) && (occ.writes.length === 0)) {
                    declaredTypes.set (decl, srcType);
                    return indent + 'var ' + name + ' ' + srcType + ' = ' + rhsText;
                }
            }
        }

        // 2b. Zero-init `var <name> any = 0` (ConditionalExpression int64, *float64 arith, this.sum accumulators).
        if ((rhsText === '0') && (decl.initializer?.kind === h144g06SyntaxKind.NumericLiteral) && (decl.initializer.text === '0')) {
            const occ = h144g06CollectOccurrences (this, decl);
            if ((occ === undefined) || (occ.writes.length === 0)) { return printed; }
            // ConditionalExpression int64 writes (`woo.go:2436 triggerAfter`).
            if (!this.goTypeNameIsShadowed?.(scope, 'int64')
                && occ.writes.every ((w: any) => {
                    const arms: any[] = [];
                    h145g04FlattenTernaryArms (w.right, arms);
                    return (arms.length > 0) && arms.every ((a) => h145g04IsNonNilInt64Expr (this, a));
                })
                && occ.reads.every ((r: any) => h144g06ZeroValueReadIsSafe (this, r, 'int64'))) {
                declaredTypes.set (decl, 'int64');
                int64ZeroTernaryDecls.add (decl);
                return indent + 'var ' + name + ' int64 = 0';
            }
            // Float64 arithmetic of *float64 locals (`coinbase.go:7315 holdAmount`).
            if (!this.goTypeNameIsShadowed?.(scope, 'float64')
                && occ.writes.every ((w: any) => {
                    const p = (this.printNode (w.right, 0) ?? '').trim ();
                    return h145g04IsFloat64Arith (this, w.right, p);
                })
                && occ.reads.every ((r: any) => h144g06ZeroValueReadIsSafe (this, r, 'float64'))) {
                declaredTypes.set (decl, 'float64');
                return indent + 'var ' + name + ' float64 = 0';
            }
            // `this.sum(x, y)` accumulators (`offset`, `totalVolume`, `totalLiquidity`).
            if (occ.writes.every ((w: any) => w.parent?.kind === h144g06SyntaxKind.ExpressionStatement)) {
                let sumKind: 'int64' | '*float64' | undefined = undefined;
                let allSum = true;
                for (const w of occ.writes) {
                    const rhs = h145g04Unwrap (w.right);
                    if ((rhs?.kind !== h144g06SyntaxKind.CallExpression) || (rhs.arguments?.length !== 2)
                        || (rhs.expression?.kind !== h144g06SyntaxKind.PropertyAccessExpression)
                        || (rhs.expression.expression?.kind !== h144g06SyntaxKind.ThisKeyword)
                        || (rhs.expression.name?.text !== 'sum')) { allSum = false; break; }
                    const a0 = h145g04Unwrap (rhs.arguments[0]);
                    if ((a0?.kind !== h144g06SyntaxKind.Identifier) || (a0.text !== decl.name.text)) { allSum = false; break; }
                    const a1 = h145g04Unwrap (rhs.arguments[1]);
                    let k: 'int64' | '*float64' | undefined = undefined;
                    if ((a1?.kind === h144g06SyntaxKind.Identifier) && (this.goDeclaredTypeOfIdentifier?.(a1) === 'int64')) {
                        k = 'int64';
                    } else if ((a1?.kind === h144g06SyntaxKind.CallExpression)
                        && (a1.expression?.kind === h144g06SyntaxKind.PropertyAccessExpression)
                        && (a1.expression.expression?.kind === h144g06SyntaxKind.ThisKeyword)
                        && [ 'safeNumber', 'safeNumber2', 'safeNumberN', 'safeFloat', 'safeFloat2' ].includes (a1.expression.name?.text)) {
                        k = '*float64';
                    }
                    if ((k === undefined) || ((sumKind !== undefined) && (sumKind !== k))) { allSum = false; break; }
                    sumKind = k;
                }
                if (allSum && (sumKind !== undefined) && !this.goTypeNameIsShadowed?.(scope, sumKind)
                    && occ.reads.every ((r: any) => {
                        const p = r.parent;
                        if ((p?.kind === h144g06SyntaxKind.CallExpression) && (p.arguments?.[0] === r)
                            && (p.expression?.kind === h144g06SyntaxKind.PropertyAccessExpression)
                            && (p.expression.expression?.kind === h144g06SyntaxKind.ThisKeyword)
                            && (p.expression.name?.text === 'sum')) { return true; }
                        return h144g06IsMapOrSliceValueRead (r);
                    })) {
                    if (sumKind === 'int64') {
                        declaredTypes.set (decl, 'int64');
                        sumZeroDecls.set (decl, { name, 'type': 'int64' });
                        return indent + 'var ' + name + ' int64 = 0';
                    }
                    const initVar = this.goNumberedLocalName (decl.initializer, name + 'Init');
                    if (initVar !== undefined) {
                        declaredTypes.set (decl, '*float64');
                        sumZeroDecls.set (decl, { name, 'type': '*float64' });
                        return indent + initVar + ' := float64(0)\n' + indent + 'var ' + name + ' *float64 = &' + initVar;
                    }
                }
            }
            return printed;
        }

        // 2c. Extended `var <name> any = nil` typing.
        if ((rhsText === 'nil') && h144g06IsNilInit (decl.initializer)) {
            const occ = h144g06CollectOccurrences (this, decl);
            if ((occ === undefined) || (occ.writes.length === 0) || !occ.writes.every ((w: any) => w.parent?.kind === h144g06SyntaxKind.ExpressionStatement)) { return printed; }
            // Pointer families with ConditionalExpression / derefPtr / extended producers.
            for (const fam of [ '*bool', '*int64', '*float64', '*string' ] as const) {
                const suffix = (fam === '*bool') ? 'Bool' : ((fam === '*string') ? 'Str' : 'Val');
                if (this.goTypeNameIsShadowed?.(scope, fam) || h144g06HasTmpClash (this, outerScope, name + suffix)) { continue; }
                const allArms: any[] = [];
                let okArms = true;
                for (const w of occ.writes) {
                    const arms: any[] = [];
                    h145g04FlattenTernaryArms (w.right, arms);
                    if (arms.length === 0) { okArms = false; break; }
                    allArms.push (...arms);
                }
                if (!okArms) { continue; }
                const armMap = buildArmKindMap (this, allArms, fam, decl.name.text);
                if ((armMap === undefined) || !occ.reads.every ((r: any) => h145g04PtrReadIsSafe (this, r, fam))) { continue; }
                declaredTypes.set (decl, fam);
                ptrWriteDecls.set (decl, { name, 'family': fam });
                return indent + 'var ' + name + ' ' + fam + ' = nil';
            }
            // `map[string]any` with extended producers & reads.
            if (!this.goTypeNameIsShadowed?.(scope, 'map[string]any')) {
                const allArms: any[] = [];
                for (const w of occ.writes) { h145g04FlattenTernaryArms (w.right, allArms); }
                const mapKinds = allArms.map ((a) => h145g04MapArmKind (this, a, decl.name.text, declaredTypes));
                if ((mapKinds.length > 0) && mapKinds.every ((k) => k !== undefined) && mapKinds.includes ('map')
                    && (occ.reads.length > 0) && occ.reads.every ((r: any) => h145g04MapReadIsSafe (r))) {
                    declaredTypes.set (decl, 'map[string]any');
                    mapWriteDecls.add (decl);
                    return indent + 'var ' + name + ' map[string]any = nil';
                }
            }
            // `[]byte` from `this.base64ToBinary(...)` read by `this.hmac(...)`.
            if (!this.goTypeNameIsShadowed?.(scope, '[]byte')
                && occ.writes.every ((w: any) => {
                    const u = h145g04Unwrap (w.right);
                    return h144g06IsNilLit (u) || ((u?.kind === h144g06SyntaxKind.CallExpression)
                        && (u.expression?.kind === h144g06SyntaxKind.PropertyAccessExpression)
                        && (u.expression.expression?.kind === h144g06SyntaxKind.ThisKeyword)
                        && (u.expression.name?.text === 'base64ToBinary'));
                })
                && (occ.reads.length > 0) && occ.reads.every ((r: any) => h144g06IsThisCallArg (r, new Set ([ 'hmac' ])))) {
                declaredTypes.set (decl, '[]byte');
                return indent + 'var ' + name + ' []byte = nil';
            }
            // `[]string` from a `[]string` ident read by `filterByArray`.
            if (!this.goTypeNameIsShadowed?.(scope, '[]string')
                && occ.writes.every ((w: any) => {
                    const u = h145g04Unwrap (w.right);
                    return h144g06IsNilLit (u) || ((u?.kind === h144g06SyntaxKind.Identifier) && (this.goDeclaredTypeOfIdentifier?.(u) === '[]string'));
                })
                && (occ.reads.length > 0) && occ.reads.every ((r: any) => h144g06IsThisCallArg (r, new Set ([ 'filterByArray' ])))) {
                declaredTypes.set (decl, '[]string');
                return indent + 'var ' + name + ' []string = nil';
            }
            return printed;
        }

        // 2d. Single-line `var <name> any = (?:ccxt.)?DerefScalar(<*T expr>)` (expands to `if derefPtr :=` in post-pass).
        const dsInit = h145g04StripDerefScalar (rhsText.trim ());
        if (dsInit !== undefined) {
            const typed = tryDerefInitTyping (this, decl, name, indent, scope, outerScope, dsInit);
            if (typed !== undefined) { return typed; }
        }
        return printed;
    });

    h144g06InstAround (goTranspiler, 'printExpressionStatement', function (this: any, prev, node, identation) {
        const expr = node?.expression;
        const isAssignIdent = (expr?.kind === h144g06SyntaxKind.BinaryExpression) && (expr.operatorToken?.kind === h144g06SyntaxKind.EqualsToken)
            && (expr.left?.kind === h144g06SyntaxKind.Identifier);
        const decl = isAssignIdent ? h144g06ParamDecl (this, expr.left) : undefined;
        const needsSuppress = (decl !== undefined) && (ptrWriteDecls.has (decl) || int64ZeroTernaryDecls.has (decl) || mapWriteDecls.has (decl) || sumZeroDecls.has (decl));
        const printed = needsSuppress ? withSuppress (expr.left, () => prev.call (this, node, identation)) : prev.call (this, node, identation);
        if ((typeof printed !== 'string') || (decl === undefined)) { return printed; }

        const sumInfo = sumZeroDecls.get (decl);
        if (sumInfo !== undefined) {
            const re = new RegExp ('^([ \\t]*)' + sumInfo.name + ' = this\\.Sum\\(' + sumInfo.name + ', ([^\\n]+)\\)$', 'm');
            if (sumInfo.type === 'int64') {
                return printed.replace (re, '$1' + sumInfo.name + ' = ' + sumInfo.name + ' + $2');
            }
            return printed.replace (re, '$1' + sumInfo.name + ' = this.SumFloat64(' + sumInfo.name + ', $2)');
        }
        // Fallback when H144-G06 typed the 0-init `int64` local because its `this.sum(x, y)` arg `y` became `int64` here.
        const rhsUnwrapped = h145g04Unwrap (expr.right);
        if ((rhsUnwrapped?.kind === h144g06SyntaxKind.CallExpression) && (rhsUnwrapped.arguments?.length === 2)
            && (rhsUnwrapped.expression?.kind === h144g06SyntaxKind.PropertyAccessExpression)
            && (rhsUnwrapped.expression.expression?.kind === h144g06SyntaxKind.ThisKeyword)
            && (rhsUnwrapped.expression.name?.text === 'sum')) {
            const a0 = h145g04Unwrap (rhsUnwrapped.arguments[0]);
            const a1 = h145g04Unwrap (rhsUnwrapped.arguments[1]);
            if ((a0?.kind === h144g06SyntaxKind.Identifier) && (a0.text === expr.left.text)
                && (a1?.kind === h144g06SyntaxKind.Identifier) && (this.goDeclaredTypeOfIdentifier?.(expr.left) === 'int64')
                && (this.goDeclaredTypeOfIdentifier?.(a1) === 'int64')) {
                const a1Decl = h144g06ParamDecl (this, a1);
                if ((a1Decl !== undefined) && (int64TernaryDecls.has (a1Decl) || (declaredTypes.get (a1Decl) === 'int64'))) {
                    const leftName = this.printNode (expr.left, 0);
                    const re = new RegExp ('^([ \\t]*)' + leftName + ' = this\\.Sum\\(' + leftName + ', ([^\\n]+)\\)$', 'm');
                    return printed.replace (re, '$1' + leftName + ' = ' + leftName + ' + $2');
                }
            }
        }

        if (mapWriteDecls.has (decl)) {
            return h145g04RewriteMapOmit (printed, this.printNode (expr.left, 0));
        }

        const ptrInfo = ptrWriteDecls.get (decl);
        if (ptrInfo !== undefined) {
            return withSuppress (expr.left, () => {
                const arms: any[] = [];
                h145g04FlattenTernaryArms (expr.right, arms);
                const armMap = new Map<string, string> ();
                const kinds = new Set<string> ();
                for (const a of arms) {
                    const k = h145g04ArmKind (this, a, ptrInfo.family, decl.name?.text ?? ptrInfo.name, declaredTypes);
                    if ((k === undefined) || (k === 'nil') || (k === 'self')) { continue; }
                    kinds.add (k);
                    const p = h145g04StripLineComment (this.printNode (a, 0) ?? '');
                    if ((p !== '') && !p.includes ('\n')) {
                        const pInner = h145g04StripDerefScalar (p) ?? p;
                        armMap.set (p, k);
                        armMap.set (pInner, k);
                        armMap.set (pInner.replace (/^\(([\s\S]*)\)$/, '$1').trim (), k);
                    }
                }
                const uniformKind = (kinds.size === 1) ? [ ...kinds ][0] : undefined;
                const rewritten = h145g04RewritePtrBlock (this, node, ptrInfo.name, ptrInfo.family, printed, armMap, lineKeys, uniformKind);
                return (rewritten !== undefined) ? rewritten : printed;
            });
        }

        return printed;
    });
}

// ---- H145-G05: Go untyped SafeValue, SafeList, SafeDict, ParseJson, Omit, HandleOption & SubscriptionSafe locals ----

const H145G05_MAP_TYPE = 'map[string]any';
const H145G05_LIST_TYPE = '[]any';
const H145G05_SAFE_OPTIONS_LIST_KEYS = new Set([
    'marginIds', 'withdrawTagRequiredCurrencies', 'fiatCurrencies', 'brokenCurrencies', 'quoteCurrencies', 'tradingPairs',
    'crossMarginPairsData', 'isolatedMarginPairsData',
]);
const H145G05_SAFE_OMIT_MAP_CALLEES = new Set([
    'urlencode', 'rawencode', 'keysort', 'extend', 'deepExtend', 'implodeParams', 'isEmpty',
    'handleOptionBoolAndParams', 'handleOptionStringAndParams', 'handleOptionIntegerAndParams',
    'handleOptionAndParams', 'handleOptionAndParams2', 'handleMarketTypeAndParams', 'handleMarginModeAndParams',
    'handleProductTypeAndParams', 'handleSubTypeAndParams', 'handlePostOnly', 'watchPublic', 'watchMultiple',
]);
const H145G05_SIGN_MAP_ONLY_EXCHANGES = new Set([ 'polymarket' ]);

function h145g05InstallOnce (target: any, flag: string): boolean {
    if (target[flag]) { return false; }
    target[flag] = true;
    return true;
}

function h145g05InstAround (target: any, method: string, wrapper: (this: any, prev: any, ...args: any[]) => any): void {
    const prev = target[method];
    target[method] = function (this: any, ...args: any[]) {
        return wrapper.call(this, prev, ...args);
    };
}

function h145g05Unwrap (node: any): any {
    let cur = node;
    while (cur !== undefined) {
        if ((cur.kind === SyntaxKind.ParenthesizedExpression) || (cur.kind === SyntaxKind.AsExpression)
            || (cur.kind === SyntaxKind.NonNullExpression) || (cur.kind === SyntaxKind.TypeAssertionExpression)) {
            cur = cur.expression;
            continue;
        }
        break;
    }
    return cur;
}

function h145g05IsIdent (node: any): boolean {
    return (node?.kind === SyntaxKind.Identifier) && (typeof node.text === 'string');
}

function h145g05IsNil (node: any): boolean {
    const u = h145g05Unwrap(node);
    return (u?.kind === SyntaxKind.NullKeyword) || ((u?.kind === SyntaxKind.Identifier) && (u.text === 'undefined'));
}

function h145g05IsThisCall (node: any): boolean {
    return (node?.kind === SyntaxKind.CallExpression) && (node.expression?.kind === SyntaxKind.PropertyAccessExpression)
        && (node.expression.expression?.kind === SyntaxKind.ThisKeyword);
}

function h145g05IsEmptyObjLit (node: any): boolean {
    const u = h145g05Unwrap(node);
    return (u?.kind === SyntaxKind.ObjectLiteralExpression) && ((u.properties?.length ?? 0) === 0);
}

function h145g05IsEmptyArrLit (node: any): boolean {
    const u = h145g05Unwrap(node);
    return (u?.kind === SyntaxKind.ArrayLiteralExpression) && ((u.elements?.length ?? 0) === 0);
}

function h145g05SourceFileName (node: any): string {
    let cur = node;
    while ((cur !== undefined) && (cur.parent !== undefined)) { cur = cur.parent; }
    return String(cur?.fileName ?? '').replace(/\\/g, '/');
}

function h145g05IsTestSource (node: any): boolean {
    return /(?:^|\/)ts\/src\/test\//.test(h145g05SourceFileName(node));
}

function h145g05IsWsOrPredSource (node: any): boolean {
    return /(?:^|\/)ts\/src\/(?:pro|prediction)\//.test(h145g05SourceFileName(node));
}

function h145g05ExchangeSlug (node: any): string {
    const fn = h145g05SourceFileName(node);
    const m = /\/([^/]+)\.ts$/.exec(fn);
    return m ? m[1] : '';
}

function h145g05DeclUses (go: any, scope: any, decl: any, name: string): any[] {
    const out: any[] = [];
    for (const n of go.goScopeIdents(scope, name)) {
        if (n === decl.name) { continue; }
        const d = go.goSymbolValueDecl(n);
        if ((d === decl) || ((d === undefined) && (go.goDeclarationOfIdentifier?.(n) === decl))) {
            out.push(n);
        }
    }
    return out;
}

function h145g05FreshName (base: string, scopeText: string, avoid: string): string {
    const taken = (n: string) => (n === avoid) || new RegExp('\\b' + n + '\\b').test(scopeText);
    if (!taken(base)) { return base; }
    for (let i = 1; i < 30; i++) {
        const c = base + String(i);
        if (!taken(c)) { return c; }
    }
    return base + 'Tmp';
}

const h145g05TypeGuard = new WeakSet<any>();

function h145g05IdentType (go: any, node: any, planCache: WeakMap<any, any>): string | undefined {
    const u = h145g05Unwrap(node);
    if (!h145g05IsIdent(u)) { return undefined; }
    const symDecl = go.goSymbolValueDecl(u);
    if (symDecl !== undefined) {
        const pt = planCache.get(symDecl)?.goType;
        if ((typeof pt === 'string') && (pt !== '') && (pt !== 'any')) { return pt; }
    }
    const direct = go.goDeclaredTypeOfIdentifier?.(u) ?? go.goResolvedLocalGoType?.(u) ?? go.goPrintedArgType?.(u);
    if ((typeof direct === 'string') && (direct !== '') && (direct !== 'any')) { return direct; }
    if (symDecl !== undefined) {
        const sd = go.goSafeDictMapLocal?.(symDecl);
        if ((typeof sd === 'string') && (sd !== '') && (sd !== 'any')) { return sd; }
    }
    const idxT = go.goIndexableTypeOf?.(u, u.text);
    if ((typeof idxT === 'string') && (idxT !== '') && (idxT !== 'any')) { return idxT; }
    const paramDecl = go.goGetArgCalleeDeclaration?.(u);
    if (paramDecl?.kind === SyntaxKind.Parameter) {
        const pt = go.goGetArgParameterType?.(paramDecl);
        if ((typeof pt === 'string') && (pt !== '') && (pt !== 'any')) { return pt; }
    }
    if (symDecl?.kind === SyntaxKind.Parameter) {
        const pt = go.goNativeParameterType?.(symDecl) ?? go.goGetArgParameterType?.(symDecl);
        if ((typeof pt === 'string') && (pt !== '') && (pt !== 'any')) { return pt; }
    }
    if ((symDecl?.kind === SyntaxKind.VariableDeclaration) && !h145g05TypeGuard.has(symDecl)) {
        h145g05TypeGuard.add(symDecl);
        try {
            const lt = go.getGoLocalType?.(symDecl, '');
            if ((typeof lt === 'string') && (lt !== '') && (lt !== 'any')) { return lt; }
        } finally {
            h145g05TypeGuard.delete(symDecl);
        }
    }
    return undefined;
}

function h145g05ExprIsMap (go: any, node: any, planCache: WeakMap<any, any>): boolean {
    const u = h145g05Unwrap(node);
    if (u?.kind === SyntaxKind.ObjectLiteralExpression) { return true; }
    if (h144g05BaseMapField(go, u) !== undefined) { return true; }
    if (h145g05IsIdent(u)) {
        const symDecl = go.goSymbolValueDecl(u);
        if ((symDecl?.kind === SyntaxKind.BindingElement) && (symDecl.parent?.kind === SyntaxKind.ArrayBindingPattern)
            && (go.ccxtGoTupleJoinedParams?.has(symDecl) === true)) { return true; }
        return h145g05IdentType(go, u, planCache) === H145G05_MAP_TYPE;
    }
    return false;
}

function h145g05ExprIsSlice (go: any, node: any, planCache: WeakMap<any, any>): boolean {
    const u = h145g05Unwrap(node);
    if (u?.kind === SyntaxKind.ArrayLiteralExpression) { return true; }
    if (h145g05IsIdent(u)) {
        if (h145g05IdentType(go, u, planCache) === H145G05_LIST_TYPE) { return true; }
        const d = go.goSymbolValueDecl(u);
        if ((d?.kind === SyntaxKind.VariableDeclaration) && h144g05LocalHasNoMutation(go, d)) {
            const init = h145g05Unwrap(d.initializer);
            if (h145g05IsThisCall(init) && (String(init.expression.name?.text ?? '') === 'toArray')) { return true; }
        }
    }
    return false;
}

function h145g05KeySpec (go: any, keyNode: any, planCache: WeakMap<any, any>): { kind: 'lit' | 'str' | 'ptr' | 'ptrExpr' | 'safeStrProp'; text: string; baseText?: string; propText?: string } | undefined {
    const k = h145g05Unwrap(keyNode);
    if (k === undefined) { return undefined; }
    if ((k.kind === SyntaxKind.StringLiteral) && !String(k.text).includes('\n')) {
        return { 'kind': 'lit', 'text': JSON.stringify(k.text) };
    }
    if (h145g05IsIdent(k)) {
        const t = h145g05IdentType(go, k, planCache);
        const printed = go.printNode(k, 0).trim();
        if (printed.includes('\n')) { return undefined; }
        if (t === 'string') { return { 'kind': 'str', 'text': printed }; }
        if (t === '*string') { return { 'kind': 'ptr', 'text': printed }; }
    }
    if (h145g05IsThisCall(k)) {
        const m = String(k.expression.name?.text ?? '');
        const argc = k.arguments?.length ?? 0;
        if ((((m === 'safeString') || (m === 'safeStringLower') || (m === 'safeStringUpper')) && (argc === 2))
            || (((m === 'safeString2') || (m === 'safeStringLower2') || (m === 'safeStringUpper2')) && (argc === 3))) {
            const printed = go.printNode(k, 0).trim();
            if (!printed.includes('\n')) { return { 'kind': 'ptrExpr', 'text': printed }; }
        }
    }
    if ((k.kind === SyntaxKind.ElementAccessExpression) && (k.argumentExpression?.kind === SyntaxKind.StringLiteral)
        && h145g05IsIdent(k.expression) && h145g05ExprIsMap(go, k.expression, planCache)) {
        const baseText = go.printNode(k.expression, 0).trim();
        const propText = JSON.stringify(k.argumentExpression.text);
        if (!baseText.includes('\n') && !propText.includes('\n')) {
            return { 'kind': 'safeStrProp', 'text': `this.SafeString(${baseText}, ${propText})`, baseText, propText };
        }
    }
    return undefined;
}

function h145g05ResolveMethodSig (go: any, classDecl: any, val: any): { goName: string; reqParams: string[]; hasVariadic: boolean } | undefined {
    if ((val?.kind !== SyntaxKind.PropertyAccessExpression) || (val.expression?.kind !== SyntaxKind.ThisKeyword)
        || (val.name?.kind !== SyntaxKind.Identifier)) { return undefined; }
    const mName = val.name.text as string;
    let mDecl: any = undefined;
    for (const mem of (classDecl?.members ?? [])) {
        if ((mem.kind === SyntaxKind.MethodDeclaration) && (mem.name?.kind === SyntaxKind.Identifier) && (mem.name.text === mName)) {
            mDecl = mem;
            break;
        }
    }
    if (mDecl === undefined) {
        const sym = go.checkerOrUndefined?.()?.getSymbolAtLocation?.(val.name);
        const d = sym?.valueDeclaration?.resolve?.() ?? sym?.valueDeclaration;
        if (d?.kind === SyntaxKind.MethodDeclaration) { mDecl = d; }
    }
    if ((mDecl === undefined) || (mDecl.body === undefined)) { return undefined; }
    if ((mDecl.modifiers ?? []).some((mod: any) => mod.kind === SyntaxKind.AsyncKeyword)) { return undefined; }
    const params = mDecl.parameters ?? [];
    const reqParams: string[] = [];
    let hasVariadic = false;
    for (const p of params) {
        if ((p.initializer !== undefined) || (p.questionToken !== undefined) || (p.dotDotDotToken !== undefined)) {
            hasVariadic = true;
            break;
        }
        const printed = String(go.printNode(p, 0) ?? '').trim();
        const sp = printed.indexOf(' ');
        if (sp <= 0) { return undefined; }
        const t = printed.slice(sp + 1).trim();
        if ((t === '') || t.includes('\n') || t.startsWith('...')) { return undefined; }
        reqParams.push(t);
    }
    const goName = go.transformPropertyAccessExpressionName ? go.transformPropertyAccessExpressionName(mName, val.name) : (mName.charAt(0).toUpperCase() + mName.slice(1));
    return { goName, reqParams, hasVariadic };
}

function h145g05ArgFits (go: any, arg: any, expected: string, planCache: WeakMap<any, any>, extraTypes: Map<any, string>): boolean {
    if ((expected === 'any') || (expected === 'interface{}')) { return true; }
    const u = h145g05Unwrap(arg);
    if (u === undefined) { return false; }
    if ((expected === 'ClientInterface') || (expected === 'ccxt.ClientInterface')) {
        const t = h145g05IdentType(go, u, planCache);
        return go.goIsClientParameter?.(u) || (t === 'ClientInterface') || (t === 'ccxt.ClientInterface');
    }
    if (h145g05IsIdent(u)) {
        const d = go.goSymbolValueDecl(u);
        if ((d !== undefined) && extraTypes.has(d)) {
            return extraTypes.get(d) === expected;
        }
    }
    if (expected === H145G05_MAP_TYPE) { return h145g05ExprIsMap(go, u, planCache); }
    if (expected === H145G05_LIST_TYPE) { return h145g05ExprIsSlice(go, u, planCache); }
    if (h145g05IsIdent(u)) {
        return h145g05IdentType(go, u, planCache) === expected;
    }
    return false;
}

// Analyze all WS dispatch tables (`const methods = { 'k': this.handleX, ... }`) in one enclosing function
function h145g05BuildDispatchPlan (go: any, scope: any, planCache: WeakMap<any, any>): any {
    const empty = { 'tables': new Map<any, any>(), 'keys': new Map<any, any>(), 'lookups': new Map<any, any>(), 'rebinds': new Map<any, any>(), 'calls': new Map<any, any>(), 'subArgs': new Map<any, any>() };
    if (!h145g05IsWsOrPredSource(scope) || h145g05IsTestSource(scope)) { return empty; }
    if (go.goTypeNameIsShadowed?.(scope, 'int') || go.goTypeNameIsShadowed?.(scope, 'string')) { return empty; }
    let classDecl: any = undefined;
    for (let cur = scope; cur !== undefined; cur = cur.parent) {
        if (cur.kind === SyntaxKind.ClassDeclaration) { classDecl = cur; break; }
    }
    if (classDecl === undefined) { return empty; }

    const rawTables = new Map<any, { decl: any; name: string; props: any[] }>();
    const walk = (n: any) => {
        if ((n !== scope) && h144g05IsFuncLike(n)) { return; }
        if ((n.kind === SyntaxKind.VariableDeclaration) && h145g05IsIdent(n.name)
            && (n.parent?.parent?.kind === SyntaxKind.FirstStatement) && (n.parent.declarations?.length === 1)) {
            const init = h145g05Unwrap(n.initializer);
            if ((init?.kind === SyntaxKind.ObjectLiteralExpression) && ((init.properties?.length ?? 0) >= 1)) {
                rawTables.set(n, { 'decl': n, 'name': n.name.text, 'props': init.properties });
            }
        }
        n.forEachChild(walk);
    };
    scope.forEachChild(walk);
    if (rawTables.size === 0) { return empty; }

    const parsedTables = new Map<any, { decl: any; name: string; entries: Array<{ keyText: string; sig?: any; subTbl?: any; subKey?: any }>; sigs: Map<string, any>; subTables: Set<any> }>();
    for (const [ decl, info ] of rawTables) {
        const entries: Array<{ keyText: string; sig?: any }> = [];
        const sigs = new Map<string, any>();
        let allDirect = true;
        for (const prop of info.props) {
            if (prop.kind !== SyntaxKind.PropertyAssignment) { allDirect = false; break; }
            if ((prop.name?.kind !== SyntaxKind.StringLiteral) && (prop.name?.kind !== SyntaxKind.Identifier)) { allDirect = false; break; }
            const keyText = JSON.stringify(String(prop.name.text));
            if (keyText.includes('\n')) { allDirect = false; break; }
            const sig = h145g05ResolveMethodSig(go, classDecl, h145g05Unwrap(prop.initializer));
            if (sig === undefined) { allDirect = false; break; }
            entries.push({ keyText, sig });
            sigs.set(sig.goName, sig);
        }
        if (allDirect && (entries.length > 0)) {
            parsedTables.set(decl, { decl, 'name': info.name, entries, sigs, 'subTables': new Set() });
        }
    }
    for (const [ decl, info ] of rawTables) {
        if (parsedTables.has(decl)) { continue; }
        const entries: Array<{ keyText: string; sig?: any; subTbl?: any; subKey?: any }> = [];
        const sigs = new Map<string, any>();
        const subTables = new Set<any>();
        let ok = true;
        for (const prop of info.props) {
            if (prop.kind !== SyntaxKind.PropertyAssignment) { ok = false; break; }
            if ((prop.name?.kind !== SyntaxKind.StringLiteral) && (prop.name?.kind !== SyntaxKind.Identifier)) { ok = false; break; }
            const keyText = JSON.stringify(String(prop.name.text));
            if (keyText.includes('\n')) { ok = false; break; }
            const val = h145g05Unwrap(prop.initializer);
            const sig = h145g05ResolveMethodSig(go, classDecl, val);
            if (sig !== undefined) {
                entries.push({ keyText, sig });
                sigs.set(sig.goName, sig);
                continue;
            }
            if (h145g05IsThisCall(val) && (val.expression.name?.text === 'safeValue') && (val.arguments?.length === 2) && h145g05IsIdent(val.arguments[0])) {
                const subDecl = go.goSymbolValueDecl(val.arguments[0]);
                const subInfo = (subDecl !== undefined) ? parsedTables.get(subDecl) : undefined;
                const subKey = (subInfo !== undefined) ? h145g05KeySpec(go, val.arguments[1], planCache) : undefined;
                if ((subInfo !== undefined) && (subKey !== undefined)) {
                    entries.push({ keyText, 'subTbl': subDecl, subKey });
                    subTables.add(subDecl);
                    for (const [ gn, s ] of subInfo.sigs) { sigs.set(gn, s); }
                    continue;
                }
            }
            ok = false;
            break;
        }
        if (ok && (subTables.size > 0)) {
            parsedTables.set(decl, { decl, 'name': info.name, entries, sigs, subTables });
        }
    }
    if (parsedTables.size === 0) { return empty; }

    const tblLookups = new Map<any, Set<any>>();
    const lookupTables = new Map<any, Set<any>>();
    const tblKeys = new Map<any, any[]>();
    const lookupInits = new Map<any, { tblDecl: any; key: any }>();
    const lookupRebinds = new Map<any, Map<any, { tblDecl: any; key: any }>>();
    const validTables = new Set<any>();

    for (const [ tblDecl, info ] of parsedTables) {
        const uses = h145g05DeclUses(go, scope, tblDecl, info.name);
        if (uses.length === 0) { continue; }
        const keysDecls: any[] = [];
        const lookups = new Set<any>();
        let ok = true;
        for (const u of uses) {
            const p = u.parent;
            if ((p?.kind === SyntaxKind.CallExpression) && (p.arguments?.[0] === u) && h145g05IsThisCall(p)
                && (p.expression.name?.text === 'safeValue') && (p.arguments.length === 2)
                && (p.parent?.kind === SyntaxKind.PropertyAssignment) && (p.parent.parent?.kind === SyntaxKind.ObjectLiteralExpression)
                && (p.parent.parent.parent?.kind === SyntaxKind.VariableDeclaration) && parsedTables.has(p.parent.parent.parent)) {
                continue;
            }
            if ((p?.kind === SyntaxKind.BinaryExpression) && (p.operatorToken?.kind === SyntaxKind.InKeyword) && (p.right === u)) {
                const k = h145g05KeySpec(go, p.left, planCache);
                if ((k === undefined) || ((k.kind !== 'lit') && (k.kind !== 'str') && (k.kind !== 'ptr'))) { ok = false; break; }
                continue;
            }
            if ((p?.kind === SyntaxKind.CallExpression) && (p.arguments?.length === 1) && (p.arguments[0] === u)
                && (p.expression?.kind === SyntaxKind.PropertyAccessExpression)
                && (p.expression.expression?.kind === SyntaxKind.Identifier) && (p.expression.expression.text === 'Object')
                && (p.expression.name?.text === 'keys') && (p.parent?.kind === SyntaxKind.VariableDeclaration)
                && h145g05IsIdent(p.parent.name) && (p.parent.parent?.parent?.kind === SyntaxKind.FirstStatement)
                && (p.parent.parent.declarations?.length === 1)) {
                keysDecls.push(p.parent);
                continue;
            }
            let readExpr: any = undefined;
            let keyNode: any = undefined;
            if ((p?.kind === SyntaxKind.CallExpression) && (p.arguments?.length === 2) && (p.arguments[0] === u)
                && h145g05IsThisCall(p) && (p.expression.name?.text === 'safeValue')) {
                readExpr = p;
                keyNode = p.arguments[1];
            } else if ((p?.kind === SyntaxKind.ElementAccessExpression) && (p.expression === u) && !go.isGoElementAccessAssignmentTarget?.(p)) {
                readExpr = p;
                keyNode = p.argumentExpression;
            }
            if (readExpr === undefined) { ok = false; break; }
            const k = h145g05KeySpec(go, keyNode, planCache);
            if (k === undefined) { ok = false; break; }
            const rp = readExpr.parent;
            if ((rp?.kind === SyntaxKind.VariableDeclaration) && (rp.initializer === readExpr)
                && h145g05IsIdent(rp.name) && (rp.parent?.parent?.kind === SyntaxKind.FirstStatement)
                && (rp.parent.declarations?.length === 1)) {
                lookups.add(rp);
                lookupInits.set(rp, { tblDecl, 'key': k });
                continue;
            }
            if ((rp?.kind === SyntaxKind.BinaryExpression) && (rp.right === readExpr) && (rp.operatorToken?.kind === SyntaxKind.EqualsToken)
                && h145g05IsIdent(rp.left) && (rp.parent?.kind === SyntaxKind.ExpressionStatement)) {
                const ld = go.goSymbolValueDecl(rp.left);
                if ((ld?.kind === SyntaxKind.VariableDeclaration) && h145g05IsIdent(ld.name)) {
                    lookups.add(ld);
                    let rm = lookupRebinds.get(ld);
                    if (rm === undefined) { rm = new Map(); lookupRebinds.set(ld, rm); }
                    rm.set(rp, { tblDecl, 'key': k });
                    continue;
                }
            }
            ok = false;
            break;
        }
        if (ok) {
            validTables.add(tblDecl);
            tblLookups.set(tblDecl, lookups);
            tblKeys.set(tblDecl, keysDecls);
            for (const ld of lookups) {
                let s = lookupTables.get(ld);
                if (s === undefined) { s = new Set(); lookupTables.set(ld, s); }
                s.add(tblDecl);
            }
        }
    }
    if (validTables.size === 0) { return empty; }

    const visitedTbl = new Set<any>();
    for (const startTbl of validTables) {
        if (visitedTbl.has(startTbl)) { continue; }
        const compTbls = new Set<any>();
        const compLookups = new Set<any>();
        const queue: any[] = [ startTbl ];
        let compOk = true;
        while (queue.length > 0) {
            const t = queue.pop()!;
            if (compTbls.has(t)) { continue; }
            if (!validTables.has(t)) { compOk = false; break; }
            compTbls.add(t);
            visitedTbl.add(t);
            const info = parsedTables.get(t)!;
            for (const st of info.subTables) {
                if (!validTables.has(st)) { compOk = false; break; }
                if (!compTbls.has(st)) { queue.push(st); }
            }
            for (const other of validTables) {
                if (parsedTables.get(other)!.subTables.has(t) && !compTbls.has(other)) { queue.push(other); }
            }
            for (const ld of (tblLookups.get(t) ?? [])) {
                compLookups.add(ld);
                for (const t2 of (lookupTables.get(ld) ?? [])) {
                    if (!compTbls.has(t2)) { queue.push(t2); }
                }
            }
        }
        if (!compOk || (compLookups.size === 0)) { continue; }

        const allSigs = new Map<string, any>();
        for (const t of compTbls) {
            for (const [ gn, s ] of parsedTables.get(t)!.sigs) { allSigs.set(gn, s); }
        }

        const extraArgTypes = new Map<any, string>();
        const subArgPlans = new Map<any, any>();
        const compCalls: Array<{ stmt: any; varName: string; lookupDecl: any; args: any[] }> = [];

        for (const ld of compLookups) {
            if (!lookupInits.has(ld)) { compOk = false; break; }
            const lName = ld.name.text as string;
            const lUses = h145g05DeclUses(go, scope, ld, lName);
            if (lUses.length === 0) { compOk = false; break; }
            const rebinds = lookupRebinds.get(ld);
            for (const u of lUses) {
                const p = u.parent;
                if (go.goIsNilComparisonOperand(u, p)) { continue; }
                if ((p?.kind === SyntaxKind.BinaryExpression) && (p.left === u) && (rebinds?.has(p) === true)) { continue; }
                if ((p?.kind === SyntaxKind.PropertyAccessExpression) && (p.expression === u) && (p.name?.text === 'call')) {
                    const call = p.parent;
                    if ((call?.kind === SyntaxKind.CallExpression) && (call.expression === p)
                        && (call.parent?.kind === SyntaxKind.ExpressionStatement)
                        && ((call.arguments?.length ?? 0) >= 2) && (call.arguments[0]?.kind === SyntaxKind.ThisKeyword)) {
                        const callArgs = call.arguments.slice(1);
                        if ((callArgs.length === 3) && h145g05IsIdent(callArgs[2])) {
                            const a2Decl = go.goSymbolValueDecl(callArgs[2]);
                            if ((a2Decl?.kind === SyntaxKind.VariableDeclaration) && h145g05IsIdent(a2Decl.name)
                                && (a2Decl.parent?.parent?.kind === SyntaxKind.FirstStatement) && (a2Decl.parent.declarations?.length === 1)) {
                                const a2Uses = h145g05DeclUses(go, scope, a2Decl, a2Decl.name.text);
                                const a2Init = h145g05Unwrap(a2Decl.initializer);
                                if ((a2Uses.length === 1) && (a2Uses[0] === callArgs[2]) && h145g05IsThisCall(a2Init)
                                    && (a2Init.expression.name?.text === 'safeValue') && (a2Init.arguments?.length === 2)) {
                                    const allWantSlice = [ ...allSigs.values() ].every((s) => (s.reqParams.length === 3) && (s.reqParams[2] === H145G05_LIST_TYPE));
                                    const allWantMapOrVar = [ ...allSigs.values() ].every((s) => ((s.reqParams.length === 2) && s.hasVariadic) || ((s.reqParams.length === 3) && (s.reqParams[2] === H145G05_MAP_TYPE)));
                                    const subTable = h144g05ClientSubscriptions(go, a2Init.arguments[0]);
                                    if (allWantMapOrVar && (subTable !== undefined)) {
                                        extraArgTypes.set(a2Decl, H145G05_MAP_TYPE);
                                        subArgPlans.set(a2Decl, { 'kind': 'subDict', 'goType': H145G05_MAP_TYPE, 'table': subTable, 'keyNode': a2Init.arguments[1] });
                                    } else if (allWantSlice && h145g05IsIdent(a2Init.arguments[0]) && h145g05ExprIsMap(go, a2Init.arguments[0], planCache)) {
                                        const ak = h145g05KeySpec(go, a2Init.arguments[1], planCache);
                                        const acText = go.printNode(a2Init.arguments[0], 0).trim();
                                        if ((ak !== undefined) && !acText.includes('\n')) {
                                            extraArgTypes.set(a2Decl, H145G05_LIST_TYPE);
                                            subArgPlans.set(a2Decl, { 'kind': 'mapSliceRead', 'goType': H145G05_LIST_TYPE, 'containerText': acText, 'key': ak });
                                        }
                                    }
                                }
                            }
                        }
                        for (const s of allSigs.values()) {
                            if (callArgs.length < s.reqParams.length) { compOk = false; break; }
                            if ((callArgs.length > s.reqParams.length) && !s.hasVariadic) { compOk = false; break; }
                            for (let i = 0; i < s.reqParams.length; i++) {
                                if (!h145g05ArgFits(go, callArgs[i], s.reqParams[i], planCache, extraArgTypes)) { compOk = false; break; }
                            }
                            if (!compOk) { break; }
                        }
                        if (!compOk) { break; }
                        compCalls.push({ 'stmt': call.parent, 'varName': lName, 'lookupDecl': ld, 'args': callArgs });
                        continue;
                    }
                }
                compOk = false;
                break;
            }
            if (!compOk) { break; }
        }
        if (!compOk || (compCalls.length === 0)) { continue; }

        const idByGoName = new Map<string, number>();
        const orderedCases: Array<{ id: number; goName: string }> = [];
        let nextId = 1;
        for (const t of compTbls) {
            for (const e of parsedTables.get(t)!.entries) {
                if ((e.sig !== undefined) && !idByGoName.has(e.sig.goName)) {
                    const id = nextId++;
                    idByGoName.set(e.sig.goName, id);
                    orderedCases.push({ id, 'goName': e.sig.goName });
                }
            }
        }
        if (orderedCases.length === 0) { continue; }

        for (const t of compTbls) {
            const info = parsedTables.get(t)!;
            empty.tables.set(t, { 'goType': 'map[string]int', 'name': info.name, 'entries': info.entries, idByGoName, 'parsedTables': parsedTables });
            for (const kd of (tblKeys.get(t) ?? [])) {
                empty.keys.set(kd, { 'goType': '[]string', 'mapName': info.name, 'tblDecl': t });
            }
        }
        for (const ld of compLookups) {
            const initR = lookupInits.get(ld)!;
            empty.lookups.set(ld, { 'goType': 'int', 'tblDecl': initR.tblDecl, 'tblName': parsedTables.get(initR.tblDecl)!.name, 'key': initR.key });
            const rm = lookupRebinds.get(ld);
            if (rm !== undefined) {
                for (const [ assignExpr, r ] of rm) {
                    empty.rebinds.set(assignExpr, { 'lookupDecl': ld, 'tblDecl': r.tblDecl, 'tblName': parsedTables.get(r.tblDecl)!.name, 'key': r.key });
                }
            }
        }
        for (const c of compCalls) {
            empty.calls.set(c.stmt, { 'varName': c.varName, 'lookupDecl': c.lookupDecl, 'args': c.args, 'cases': orderedCases });
        }
        for (const [ sd, sp ] of subArgPlans) {
            empty.subArgs.set(sd, sp);
        }
    }
    return empty;
}

function h145g05EmitKeyedMapRead (ind: string, tab: string, target: string, isDecl: boolean, goType: string, mapExpr: string, key: any, scopeText: string, valueIsMapInt = false): string {
    const prefix = isDecl ? `${ind}var ${target} ${goType}` : '';
    const assignLine = (kExpr: string) => valueIsMapInt
        ? `${target} = ${mapExpr}[${kExpr}]`
        : `${target}, _ = ${mapExpr}[${kExpr}].(${goType})`;
    if ((key.kind === 'lit') || (key.kind === 'str')) {
        if (isDecl && valueIsMapInt) { return `${ind}var ${target} ${goType} = ${mapExpr}[${key.text}]`; }
        return isDecl ? `${prefix}\n${ind}${assignLine(key.text)}` : `${ind}${assignLine(key.text)}`;
    }
    if (key.kind === 'ptr') {
        const reset = isDecl ? prefix : `${ind}${target} = ${valueIsMapInt ? '0' : 'nil'}`;
        return `${reset}\n${ind}if ${key.text} != nil {\n${ind}${tab}${assignLine('*' + key.text)}\n${ind}}`;
    }
    const tmp = h145g05FreshName('keyVal', scopeText, target);
    const reset = isDecl ? prefix : `${ind}${target} = ${valueIsMapInt ? '0' : 'nil'}`;
    return `${reset}\n${ind}if ${tmp} := ${key.text}; ${tmp} != nil {\n${ind}${tab}${assignLine('*' + tmp)}\n${ind}}`;
}

function h145g05NextStmtAssignsFresh (declaration: any, name: string, kind: 'map' | 'slice'): any {
    const varStmt = declaration?.parent?.parent;
    const block = varStmt?.parent;
    if ((varStmt?.kind !== SyntaxKind.FirstStatement) || (block?.kind !== SyntaxKind.Block)) { return undefined; }
    const stmts = block.statements ?? [];
    const idx = stmts.indexOf(varStmt);
    const next = (idx >= 0) ? stmts[idx + 1] : undefined;
    if (next?.kind !== SyntaxKind.IfStatement) { return undefined; }
    const cond = h145g05Unwrap(next.expression);
    if ((cond?.kind !== SyntaxKind.BinaryExpression)
        || ((cond.operatorToken?.kind !== SyntaxKind.EqualsEqualsEqualsToken) && (cond.operatorToken?.kind !== SyntaxKind.EqualsEqualsToken))) { return undefined; }
    const same = (e: any) => h145g05IsIdent(e) && (e.text === name);
    if (!((same(cond.left) && h145g05IsNil(cond.right)) || (same(cond.right) && h145g05IsNil(cond.left)))) { return undefined; }
    const thenStmts = (next.thenStatement?.kind === SyntaxKind.Block) ? next.thenStatement.statements : [ next.thenStatement ];
    const fills = thenStmts.some((st: any) => {
        if ((st?.kind !== SyntaxKind.ExpressionStatement) || (st.expression?.kind !== SyntaxKind.BinaryExpression)
            || (st.expression.operatorToken?.kind !== SyntaxKind.EqualsToken) || !same(st.expression.left)) { return false; }
        const r = h145g05Unwrap(st.expression.right);
        if (kind === 'map') { return h144g05IsFreshMapExpr(r) || (h145g05IsThisCall(r) && (r.expression.name?.text === 'safeDict') && (r.arguments?.length === 3) && h145g05IsEmptyObjLit(r.arguments[2])); }
        return (r?.kind === SyntaxKind.ArrayLiteralExpression) || (h145g05IsThisCall(r) && (r.expression.name?.text === 'safeList') && (r.arguments?.length === 3) && h145g05IsEmptyArrLit(r.arguments[2]));
    });
    return fills ? next : undefined;
}

export function installH145G05 (goTranspiler: any): void {
    if ((goTranspiler === undefined) || !h145g05InstallOnce(goTranspiler, '__h145g05Installed')) { return; }
    const dispatchCache = new WeakMap<any, any>();
    const planCache = new WeakMap<any, any>();
    const subBoolDecls = new WeakMap<any, boolean>();
    const futureDecls = new WeakSet<any>();
    const arrayCacheDecls = new WeakSet<any>();
    const emittedDispatchTables = new WeakSet<any>();
    const emittedDispatchLookups = new WeakSet<any>();
    let suppressLocalType = false;

    const getDispatch = (go: any, scope: any): any => {
        if (scope === undefined) { return undefined; }
        if (dispatchCache.has(scope)) { return dispatchCache.get(scope); }
        const d = h145g05BuildDispatchPlan(go, scope, planCache);
        dispatchCache.set(scope, d);
        for (const [ decl, p ] of d.tables) { planCache.set(decl, { ...p, 'kind': 'dispatchTable' }); go.goLocalStaticTypeCache?.delete?.(decl); }
        for (const [ decl, p ] of d.keys) { planCache.set(decl, { ...p, 'kind': 'dispatchKeys' }); go.goLocalStaticTypeCache?.delete?.(decl); }
        for (const [ decl, p ] of d.lookups) { planCache.set(decl, { ...p, 'kind': 'dispatchLookup' }); go.goLocalStaticTypeCache?.delete?.(decl); }
        for (const [ decl, p ] of d.subArgs) { planCache.set(decl, p); go.goLocalStaticTypeCache?.delete?.(decl); }
        return d;
    };

    const recordPlan = (go: any, decl: any, plan: any): any => {
        planCache.set(decl, plan);
        go.goLocalStaticTypeCache?.delete?.(decl);
        return plan;
    };

    const planForDecl = (go: any, declaration: any): any => {
        if ((declaration?.kind !== SyntaxKind.VariableDeclaration) || !h145g05IsIdent(declaration.name)
            || (declaration.initializer === undefined) || (declaration.parent?.parent?.kind !== SyntaxKind.FirstStatement)
            || (declaration.parent.declarations?.length !== 1)) { return undefined; }
        if (planCache.has(declaration)) { return planCache.get(declaration); }
        if (h145g05IsTestSource(declaration)) { planCache.set(declaration, undefined); return undefined; }
        const scope = go.goEnclosingFunction(declaration);
        if (scope === undefined) { planCache.set(declaration, undefined); return undefined; }

        getDispatch(go, scope);
        if (planCache.has(declaration)) { return planCache.get(declaration); }
        planCache.set(declaration, undefined);

        const name = declaration.name.text as string;
        const init = h145g05Unwrap(declaration.initializer);
        const isJsonParse = (init?.kind === SyntaxKind.CallExpression)
            && (init.expression?.kind === SyntaxKind.PropertyAccessExpression)
            && (init.expression.expression?.kind === SyntaxKind.Identifier) && (init.expression.expression.text === 'JSON')
            && (init.expression.name?.text === 'parse') && ((init.arguments?.length ?? 0) === 1);
        if (!isJsonParse && !h145g05IsThisCall(init)) { return undefined; }
        const callee = isJsonParse ? 'parseJson' : String(init.expression.name?.text ?? '');
        const argc = init.arguments?.length ?? 0;
        const uses = h145g05DeclUses(go, scope, declaration, name);

        // 1. client.SubscriptionSafe boolean identity check
        if (h145g05IsWsOrPredSource(declaration) && (callee === 'safeValue') && (argc === 2) && !go.goTypeNameIsShadowed?.(scope, 'bool')) {
            const subTable = h144g05ClientSubscriptions(go, init.arguments[0]);
            if ((subTable !== undefined) && (uses.length > 0)) {
                const allBoolEqTrue = uses.every((n: any) => {
                    const p = n.parent;
                    if (p?.kind !== SyntaxKind.BinaryExpression) { return false; }
                    const op = p.operatorToken?.kind;
                    if ((op !== SyntaxKind.ExclamationEqualsEqualsToken) && (op !== SyntaxKind.ExclamationEqualsToken)
                        && (op !== SyntaxKind.EqualsEqualsEqualsToken) && (op !== SyntaxKind.EqualsEqualsToken)) { return false; }
                    const other = (p.left === n) ? h145g05Unwrap(p.right) : h145g05Unwrap(p.left);
                    return other?.kind === SyntaxKind.TrueKeyword;
                });
                if (allBoolEqTrue) {
                    subBoolDecls.set(declaration, true);
                    return recordPlan(go, declaration, { 'kind': 'subBoolTrue', 'goType': 'bool', 'table': subTable, 'keyNode': init.arguments[1] });
                }
            }
        }

        // 2. this.parseJson(...) -> map[string]any or []any via comma-ok when all uses prove container kind
        if ((callee === 'parseJson') && (argc === 1) && (uses.length > 0)) {
            const noRebind = !uses.some((n: any) => h144g05UseRebinds(n) || h144g05IsDestructuringTarget(n));
            if (noRebind && !go.goTypeNameIsShadowed?.(scope, H145G05_MAP_TYPE) && !h144g05HasInOpBlob(go, scope, name)) {
                let sawMapRead = false;
                const okMap = uses.every((n: any) => {
                    const p = n.parent;
                    if (go.goIsNilComparisonOperand(n, p)) { return true; }
                    if ((p?.kind === SyntaxKind.CallExpression) && (p.arguments?.length >= 2) && (p.arguments[0] === n) && h145g05IsThisCall(p)) {
                        const cm = String(p.expression.name?.text ?? '');
                        if (/^safe[A-Z]/.test(cm) && (h145g05Unwrap(p.arguments[1])?.kind === SyntaxKind.StringLiteral)) {
                            sawMapRead = true;
                            return true;
                        }
                    }
                    if ((p?.kind === SyntaxKind.CallExpression) && h145g05IsThisCall(p)
                        && (String(p.expression.name?.text ?? '') === 'handleUnsubscription') && (p.arguments?.[1] === n)
                        && h144g05GuardedNonNil(go, n, name, planCache)) {
                        sawMapRead = true;
                        return true;
                    }
                    return false;
                });
                if (okMap && sawMapRead) {
                    return recordPlan(go, declaration, { 'kind': 'parseJsonContainer', 'goType': H145G05_MAP_TYPE });
                }
            }
            if (noRebind && !go.goTypeNameIsShadowed?.(scope, H145G05_LIST_TYPE)) {
                let sawSliceRead = false;
                const okSlice = uses.every((n: any) => {
                    const p = n.parent;
                    if (go.goIsNilComparisonOperand(n, p)) { return true; }
                    if ((p?.kind === SyntaxKind.CallExpression) && (p.arguments?.length >= 2) && (p.arguments[0] === n) && h145g05IsThisCall(p)) {
                        const cm = String(p.expression.name?.text ?? '');
                        const k1 = h145g05Unwrap(p.arguments[1]);
                        if (/^safe[A-Z]/.test(cm) && (k1?.kind === SyntaxKind.NumericLiteral)) {
                            sawSliceRead = true;
                            return true;
                        }
                    }
                    return false;
                });
                if (okSlice && sawSliceRead) {
                    return recordPlan(go, declaration, { 'kind': 'parseJsonContainer', 'goType': H145G05_LIST_TYPE });
                }
            }
        }

        // 3. this.handleOption(method, opt, literalDefault)
        if ((callee === 'handleOption') && (argc === 3) && (uses.length > 0)) {
            const mArg = h145g05Unwrap(init.arguments[0]);
            const oArg = h145g05Unwrap(init.arguments[1]);
            const dArg = h145g05Unwrap(init.arguments[2]);
            if (oArg?.kind === SyntaxKind.StringLiteral) {
                if ((dArg?.kind === SyntaxKind.StringLiteral) && !go.goTypeNameIsShadowed?.(scope, 'string')) {
                    const noRebind = !uses.some((n: any) => h144g05UseRebinds(n) || h144g05IsDestructuringTarget(n));
                    const allPtrSafe = noRebind && uses.every((n: any) => {
                        const p = n.parent;
                        if ((p?.kind === SyntaxKind.PropertyAssignment) && (p.initializer === n)) { return true; }
                        if ((p?.kind === SyntaxKind.CallExpression) && h145g05IsThisCall(p) && /^safeString/.test(String(p.expression.name?.text ?? ''))) { return true; }
                        return false;
                    });
                    if (allPtrSafe) {
                        return recordPlan(go, declaration, { 'kind': 'handleOptionStrPtr', 'goType': '*string', 'mArg': init.arguments[0], 'oArg': init.arguments[1], 'dArg': init.arguments[2] });
                    }
                    const allPlainStr = uses.every((n: any) => {
                        const p = n.parent;
                        if ((p?.kind === SyntaxKind.BinaryExpression) && (p.operatorToken?.kind === SyntaxKind.EqualsToken) && (p.left === n)) {
                            return h145g05Unwrap(p.right)?.kind === SyntaxKind.StringLiteral;
                        }
                        if ((p?.kind === SyntaxKind.BinaryExpression) && ((p.operatorToken?.kind === SyntaxKind.EqualsEqualsEqualsToken) || (p.operatorToken?.kind === SyntaxKind.EqualsEqualsToken) || (p.operatorToken?.kind === SyntaxKind.ExclamationEqualsEqualsToken) || (p.operatorToken?.kind === SyntaxKind.ExclamationEqualsToken))) {
                            const other = (p.left === n) ? h145g05Unwrap(p.right) : h145g05Unwrap(p.left);
                            return other?.kind === SyntaxKind.StringLiteral;
                        }
                        return false;
                    });
                    if (allPlainStr) {
                        return recordPlan(go, declaration, { 'kind': 'handleOptionStr', 'goType': 'string', 'mArg': init.arguments[0], 'oArg': init.arguments[1], 'dArg': init.arguments[2] });
                    }
                }
                if ((mArg?.kind === SyntaxKind.StringLiteral) && (dArg?.kind === SyntaxKind.NumericLiteral) && /^\d+$/.test(String(dArg.text))
                    && !go.goTypeNameIsShadowed?.(scope, 'int64')) {
                    const noRebind = !uses.some((n: any) => h144g05UseRebinds(n) || h144g05IsDestructuringTarget(n));
                    const allIntSafe = noRebind && uses.every((n: any) => {
                        const p = n.parent;
                        return (p?.kind === SyntaxKind.NewExpression) && (p.arguments?.includes(n))
                            && (p.expression?.kind === SyntaxKind.Identifier) && /^ArrayCache/.test(String(p.expression.text));
                    });
                    if (allIntSafe) {
                        return recordPlan(go, declaration, { 'kind': 'handleOptionInt64', 'goType': 'int64', 'mArg': init.arguments[0], 'oArg': init.arguments[1], 'dArg': init.arguments[2] });
                    }
                }
                if (h145g05IsEmptyArrLit(dArg) && !go.goTypeNameIsShadowed?.(scope, H145G05_LIST_TYPE)) {
                    const noRebind = !uses.some((n: any) => h144g05UseRebinds(n) || h144g05IsDestructuringTarget(n));
                    const allListSafe = noRebind && uses.every((n: any) => {
                        const p = n.parent;
                        if ((p?.kind === SyntaxKind.CallExpression) && h145g05IsThisCall(p)) {
                            const cm = String(p.expression.name?.text ?? '');
                            if ((cm === 'inArray') || (cm === 'filterOutByArray')) { return true; }
                        }
                        if ((p?.kind === SyntaxKind.ArrayLiteralExpression) && (p.parent?.kind === SyntaxKind.CallExpression)
                            && h145g05IsThisCall(p.parent) && (p.parent.expression.name?.text === 'safeStringList')) { return true; }
                        return false;
                    });
                    if (allListSafe) {
                        return recordPlan(go, declaration, { 'kind': 'handleOptionContainer', 'goType': H145G05_LIST_TYPE });
                    }
                }
                if (h145g05IsEmptyObjLit(dArg) && !go.goTypeNameIsShadowed?.(scope, H145G05_MAP_TYPE) && !h144g05HasInOpBlob(go, scope, name)) {
                    const noRebind = !uses.some((n: any) => h144g05UseRebinds(n) || h144g05IsDestructuringTarget(n));
                    const allMapSafe = noRebind && uses.every((n: any) => {
                        const p = n.parent;
                        return (p?.kind === SyntaxKind.CallExpression) && (p.arguments?.[0] === n) && h145g05IsThisCall(p) && /^safe[A-Z]/.test(String(p.expression.name?.text ?? ''));
                    });
                    if (allMapSafe) {
                        return recordPlan(go, declaration, { 'kind': 'handleOptionContainer', 'goType': H145G05_MAP_TYPE });
                    }
                }
            }
        }

        // 4. this.omit(arg0, ...) -> this.OmitDict(...) map[string]any when arg0 is already a typed map
        if ((callee === 'omit') && (argc >= 2) && !init.arguments.some((a: any) => a.kind === SyntaxKind.SpreadElement)
            && !go.goTypeNameIsShadowed?.(scope, H145G05_MAP_TYPE) && !h144g05HasInOpBlob(go, scope, name) && (uses.length > 0)) {
            const arg0 = h145g05Unwrap(init.arguments[0]);
            const noRebind = !uses.some((n: any) => h144g05UseRebinds(n) || h144g05IsDestructuringTarget(n));
            if (noRebind && h145g05IsIdent(arg0) && h145g05ExprIsMap(go, arg0, planCache)) {
                const fnName = String(scope.name?.text ?? '');
                const okOmit = uses.every((n: any) => {
                    const p = n.parent;
                    if (go.goIsNilComparisonOperand(n, p)) { return true; }
                    if ((p?.kind === SyntaxKind.CallExpression) && (p.arguments?.includes(n)) && (p.expression !== n)) {
                        if (h145g05IsThisCall(p)) {
                            const cm = String(p.expression.name?.text ?? '');
                            if (H145G05_SAFE_OMIT_MAP_CALLEES.has(cm) || /^safe[A-Z]/.test(cm) || (cm === 'json') || (cm === 'omit')) { return true; }
                        }
                        if ((p.expression?.kind === SyntaxKind.PropertyAccessExpression)
                            && (p.expression.expression?.kind === SyntaxKind.Identifier) && (p.expression.expression.text === 'Object')
                            && (p.expression.name?.text === 'keys')) { return true; }
                    }
                    if ((p?.kind === SyntaxKind.PropertyAssignment) && (p.initializer === n) && (p.name?.kind === SyntaxKind.StringLiteral)
                        && (p.name.text === 'info') && (fnName === 'parseCurrency')) { return true; }
                    return false;
                });
                if (okOmit) {
                    const arg0Text = go.printNode(arg0, 0).trim();
                    if (!arg0Text.includes('\n')) {
                        return recordPlan(go, declaration, { 'kind': 'omitDict', 'goType': H145G05_MAP_TYPE, 'arg0IsMap': true, arg0Text, 'restArgs': init.arguments.slice(1) });
                    }
                }
            }
        }

        // 5. Expanded SafeValue -> *Future, *ArrayCache, map[string]any, []any
        if ((callee === 'safeValue') && (argc === 2) && (uses.length > 0)) {
            const cNode = h145g05Unwrap(init.arguments[0]);
            const kNode = h145g05Unwrap(init.arguments[1]);
            if (h145g05IsWsOrPredSource(declaration) && !go.goTypeNameIsShadowed?.(scope, 'Future') && h145g05IsIdent(cNode) && h145g05ExprIsMap(go, cNode, planCache)) {
                const key = h145g05KeySpec(go, kNode, planCache);
                if (key !== undefined) {
                    let sawFutureOp = false;
                    const futureRebinds = new Map<any, any>();
                    const okFuture = uses.every((n: any) => {
                        const p = n.parent;
                        if (go.goIsNilComparisonOperand(n, p)) { return true; }
                        if ((p?.kind === SyntaxKind.AwaitExpression) && (p.expression === n)) { sawFutureOp = true; return true; }
                        if (h144g05IsFutureCall(n, p)) { sawFutureOp = true; return true; }
                        if ((p?.kind === SyntaxKind.BinaryExpression) && (p.left === n) && (p.operatorToken?.kind === SyntaxKind.EqualsToken)
                            && (p.parent?.kind === SyntaxKind.ExpressionStatement)) {
                            const r = h145g05Unwrap(p.right);
                            if ((r?.kind === SyntaxKind.ElementAccessExpression) && h145g05IsIdent(r.expression) && h145g05ExprIsMap(go, r.expression, planCache)) {
                                const rk = h145g05KeySpec(go, r.argumentExpression, planCache);
                                const rcText = go.printNode(r.expression, 0).trim();
                                if ((rk !== undefined) && !rcText.includes('\n')) {
                                    futureRebinds.set(p, { 'containerText': rcText, 'key': rk });
                                    return true;
                                }
                            }
                        }
                        return false;
                    });
                    if (okFuture && sawFutureOp) {
                        const cText = go.printNode(cNode, 0).trim();
                        if (!cText.includes('\n')) {
                            futureDecls.add(declaration);
                            const futureType = h145g05IsWsOrPredSource(declaration) ? '*ccxt.Future' : '*Future';
                            return recordPlan(go, declaration, { 'kind': 'mapFuture', 'goType': futureType, 'containerText': cText, key, 'rebinds': futureRebinds });
                        }
                    }
                }
            }
            const noRebind = !uses.some((n: any) => h144g05UseRebinds(n) || h144g05IsDestructuringTarget(n));
            if (noRebind && !go.goTypeNameIsShadowed?.(scope, H145G05_MAP_TYPE) && !h144g05HasInOpBlob(go, scope, name)
                && h145g05IsIdent(cNode) && h145g05ExprIsSlice(go, cNode, planCache)) {
                const idx = h144g05SliceIndexExpr(go, cNode, kNode, planCache);
                if (idx !== undefined) {
                    let sawDictCall = false;
                    const okDict = uses.every((n: any) => {
                        const p = n.parent;
                        if (go.goIsNilComparisonOperand(n, p)) { return true; }
                        if ((p?.kind === SyntaxKind.CallExpression) && (p.arguments?.[0] === n) && h145g05IsThisCall(p)) {
                            const cm = String(p.expression.name?.text ?? '');
                            if ((/^safe[A-Z]/.test(cm) && (h145g05Unwrap(p.arguments[1])?.kind === SyntaxKind.StringLiteral)) || (cm === 'parseCurrency')) {
                                sawDictCall = true;
                                return true;
                            }
                        }
                        return false;
                    });
                    if (okDict && sawDictCall) {
                        const cText = go.printNode(cNode, 0).trim();
                        if (!cText.includes('\n')) {
                            return recordPlan(go, declaration, { 'kind': 'sliceElemAssert', 'goType': H145G05_MAP_TYPE, 'containerText': cText, idx });
                        }
                    }
                }
            }
            if (noRebind && !go.goTypeNameIsShadowed?.(scope, H145G05_MAP_TYPE) && !h144g05HasInOpBlob(go, scope, name)
                && h145g05IsIdent(cNode) && h145g05ExprIsMap(go, cNode, planCache) && (kNode?.kind === SyntaxKind.StringLiteral) && (kNode.text === 'fee')) {
                let sawFeeParse = false;
                const okFee = uses.every((n: any) => {
                    const p = n.parent;
                    if (go.goIsNilComparisonOperand(n, p)) { return true; }
                    if ((p?.kind === SyntaxKind.CallExpression) && (p.arguments?.[0] === n) && h145g05IsThisCall(p)
                        && (p.expression.name?.text === 'parseFeeNumeric')) { sawFeeParse = true; return true; }
                    return false;
                });
                if (okFee && sawFeeParse) {
                    const cText = go.printNode(cNode, 0).trim();
                    if (!cText.includes('\n')) {
                        return recordPlan(go, declaration, { 'kind': 'mapKeyAssert', 'goType': H145G05_MAP_TYPE, 'containerText': cText, 'key': { 'kind': 'lit', 'text': '"fee"' }, 'defKind': 'none', 'defText': '' });
                    }
                }
            }
            if (noRebind && !go.goTypeNameIsShadowed?.(scope, H145G05_LIST_TYPE)) {
                const allArrConcat = uses.every((n: any) => (n.parent?.kind === SyntaxKind.CallExpression)
                    && h145g05IsThisCall(n.parent) && (n.parent.expression.name?.text === 'arrayConcat') && n.parent.arguments?.includes(n));
                const allNumSafe = uses.every((n: any) => (n.parent?.kind === SyntaxKind.CallExpression)
                    && h145g05IsThisCall(n.parent) && /^safe(?:Integer|Float|Number|String)$/.test(String(n.parent.expression.name?.text ?? ''))
                    && (n.parent.arguments?.[0] === n) && (h145g05Unwrap(n.parent.arguments?.[1])?.kind === SyntaxKind.NumericLiteral));
                if (allArrConcat && h145g05IsIdent(cNode) && h145g05ExprIsMap(go, cNode, planCache)) {
                    const key = h145g05KeySpec(go, kNode, planCache);
                    const cText = go.printNode(cNode, 0).trim();
                    if ((key !== undefined) && !cText.includes('\n')) {
                        return recordPlan(go, declaration, { 'kind': 'mapKeyAssert', 'goType': H145G05_LIST_TYPE, 'containerText': cText, key, 'defKind': 'none', 'defText': '' });
                    }
                }
                if (allNumSafe) {
                    return recordPlan(go, declaration, { 'kind': 'safeCallAssert', 'goType': H145G05_LIST_TYPE });
                }
            }
        }
        // 5b. SafeValue(map, key, mapDefault) -> map[string]any when all uses are map-safe reads
        if ((callee === 'safeValue') && (argc === 3) && (uses.length > 0) && !go.goTypeNameIsShadowed?.(scope, H145G05_MAP_TYPE) && !h144g05HasInOpBlob(go, scope, name)) {
            const cNode = h145g05Unwrap(init.arguments[0]);
            const kNode = h145g05Unwrap(init.arguments[1]);
            const dNode = h145g05Unwrap(init.arguments[2]);
            const noRebind = !uses.some((n: any) => h144g05UseRebinds(n) || h144g05IsDestructuringTarget(n));
            if (noRebind && h145g05IsIdent(cNode) && h145g05ExprIsMap(go, cNode, planCache) && h145g05IsIdent(dNode) && h145g05ExprIsMap(go, dNode, planCache)) {
                const key = h145g05KeySpec(go, kNode, planCache);
                const cText = go.printNode(cNode, 0).trim();
                const dText = go.printNode(dNode, 0).trim();
                let sawStrSafe = false;
                const okMapDef = uses.every((n: any) => {
                    const p = n.parent;
                    if (go.goIsNilComparisonOperand(n, p)) { return true; }
                    if ((p?.kind === SyntaxKind.CallExpression) && (p.arguments?.length >= 2) && (p.arguments[0] === n) && h145g05IsThisCall(p)) {
                        const cm = String(p.expression.name?.text ?? '');
                        if (/^safe[A-Z]/.test(cm) && (h145g05Unwrap(p.arguments[1])?.kind === SyntaxKind.StringLiteral)) {
                            sawStrSafe = true;
                            return true;
                        }
                    }
                    return false;
                });
                if (okMapDef && sawStrSafe && (key !== undefined) && !cText.includes('\n') && !dText.includes('\n')) {
                    return recordPlan(go, declaration, { 'kind': 'mapKeyAssert', 'goType': H145G05_MAP_TYPE, 'containerText': cText, key, 'defKind': 'mapIdent', 'defText': dText });
                }
            }
        }

        // 6. Expanded SafeDict
        if ((callee === 'safeDict') && ((argc === 2) || (argc === 3)) && !go.goTypeNameIsShadowed?.(scope, H145G05_MAP_TYPE)
            && !h144g05HasInOpBlob(go, scope, name) && (uses.length > 0)) {
            const spec = h145g05SafeDictSpec(go, init, planCache);
            if (spec !== undefined) {
                const fillIf = (spec.defKind === 'none') ? h145g05NextStmtAssignsFresh(declaration, name, 'map') : undefined;
                const safeAfterPos = (fillIf !== undefined) ? fillIf.end : -1;
                const nonNilInit = (spec.defKind === 'empty') || (spec.defKind === 'mapIdentNonNil') || (spec.defKind === 'baseField');
                const rebindSpecs = new Map<any, any>();
                planCache.set(declaration, { 'goType': H145G05_MAP_TYPE });
                const unsafe = uses.some((n: any) => {
                    const p = n.parent;
                    if ((p?.kind === SyntaxKind.BinaryExpression) && (p.left === n) && (p.operatorToken?.kind === SyntaxKind.EqualsToken)) {
                        const r = h145g05Unwrap(p.right);
                        if (h145g05IsNil(r) || h144g05IsFreshMapExpr(r) || h145g05ExprIsMap(go, r, planCache) || h144g05DictReturningCall(go, r)) { return false; }
                        if (p.parent?.kind === SyntaxKind.ExpressionStatement) {
                            const ws = h145g05SafeDictSpec(go, p.right, planCache);
                            if (ws !== undefined) { rebindSpecs.set(p, ws); return false; }
                            if ((h145g05IsThisCall(r) && ((r.expression.name?.text === 'retrieveDydxCredentials') || (r.expression.name?.text === 'parseFeeNumeric') || (r.expression.name?.text === 'parseWsOrderUpdate')))
                                || (h145g05IsIdent(r) && h144g05NodeIsJsonOrigin(go, r, planCache))) {
                                rebindSpecs.set(p, { 'kind': 'assertRebind', 'rhsNode': p.right });
                                return false;
                            }
                        }
                        return true;
                    }
                    if ((p?.kind === SyntaxKind.BinaryExpression) && (p.right === n) && (p.operatorToken?.kind === SyntaxKind.InKeyword)) { return true; }
                    if (h144g05UseRebinds(n) || h144g05IsDestructuringTarget(n)) { return true; }
                    if (nonNilInit || ((safeAfterPos >= 0) && (n.pos >= safeAfterPos))) { return false; }
                    if (h144g05IsNilSafeDictUse(go, n, p, name, scope, (spec.defKind === 'selfAny') || (spec.defKind === 'mapIdent'), planCache)) { return false; }
                    if ((p?.kind === SyntaxKind.BinaryExpression) && (p.operatorToken?.kind === SyntaxKind.EqualsToken) && (p.right === n)
                        && h145g05IsIdent(p.left) && h145g05ExprIsMap(go, p.left, planCache)) { return false; }
                    return true;
                });
                if (!unsafe) {
                    return recordPlan(go, declaration, { ...spec, rebindSpecs });
                }
                planCache.set(declaration, undefined);
            }
        }

        // 7. Expanded SafeList / SafeList2
        if (((callee === 'safeList') || (callee === 'safeList2')) && !go.goTypeNameIsShadowed?.(scope, H145G05_LIST_TYPE) && (uses.length > 0)) {
            const spec = h145g05SafeListSpec(go, init, planCache);
            if (spec !== undefined) {
                const fillIf = (spec.defKind === 'none') ? h145g05NextStmtAssignsFresh(declaration, name, 'slice') : undefined;
                const safeAfterPos = (fillIf !== undefined) ? fillIf.end : -1;
                const nonNilInit = (spec.defKind === 'empty') || (spec.defKind === 'sliceIdent');
                const rebindSpecs = new Map<any, any>();
                planCache.set(declaration, { 'goType': H145G05_LIST_TYPE });
                const unsafe = uses.some((n: any) => {
                    const p = n.parent;
                    if ((p?.kind === SyntaxKind.PropertyAccessExpression) && (p.expression === n) && (p.name?.text === 'push')) {
                        return !go.goIsNativeAppendShape?.(n, p.parent);
                    }
                    if ((p?.kind === SyntaxKind.BinaryExpression) && (p.left === n) && (p.operatorToken?.kind === SyntaxKind.EqualsToken)) {
                        const r = h145g05Unwrap(p.right);
                        if (h145g05ExprIsSlice(go, r, planCache) || (r?.kind === SyntaxKind.ArrayLiteralExpression)
                            || (h145g05IsThisCall(r) && (r.expression.name?.text === 'arrayConcat'))) { return false; }
                        if (p.parent?.kind === SyntaxKind.ExpressionStatement) {
                            const ws = h145g05SafeListSpec(go, p.right, planCache);
                            if (ws !== undefined) { rebindSpecs.set(p, ws); return false; }
                        }
                        return true;
                    }
                    if (h144g05UseRebinds(n) || h144g05IsDestructuringTarget(n)) { return true; }
                    if (nonNilInit || ((safeAfterPos >= 0) && (n.pos >= safeAfterPos))) { return false; }
                    if (h144g05IsNilSafeListUse(go, n, p, name)) { return false; }
                    if ((p?.kind === SyntaxKind.CallExpression) && h145g05IsThisCall(p) && (p.expression.name?.text === 'pruneCachedBySymbols') && p.arguments?.includes(n)) { return false; }
                    return true;
                });
                if (!unsafe) {
                    return recordPlan(go, declaration, { ...spec, rebindSpecs });
                }
                planCache.set(declaration, undefined);
            }
        }

        return undefined;
    };

    h145g05InstAround(goTranspiler, 'getGoLocalType', function (this: any, prev, declaration, parsedValue) {
        const known = prev.call(this, declaration, parsedValue);
        if (suppressLocalType) { return known; }
        const plan = planCache.get(declaration);
        if (plan !== undefined) {
            if ((known === 'any') || ((plan.kind === 'dispatchTable') && emittedDispatchTables.has(declaration))
                || ((plan.kind === 'dispatchKeys') && emittedDispatchTables.has(plan.tblDecl))
                || ((plan.kind === 'dispatchLookup') && emittedDispatchLookups.has(declaration))) {
                return plan.goType;
            }
        }
        return known;
    });

    h145g05InstAround(goTranspiler, 'goDeclaredTypeOfIdentifier', function (this: any, prev, node) {
        const known = prev.call(this, node);
        if (node?.kind !== SyntaxKind.Identifier) { return known; }
        const decl = this.goSymbolValueDecl(node);
        if (decl === undefined) { return known; }
        const plan = planCache.get(decl);
        if (plan !== undefined) {
            if ((known === undefined) || (known === 'any') || ((plan.kind === 'dispatchTable') && emittedDispatchTables.has(decl))
                || ((plan.kind === 'dispatchKeys') && emittedDispatchTables.has(plan.tblDecl))
                || ((plan.kind === 'dispatchLookup') && emittedDispatchLookups.has(decl))) {
                return plan.goType;
            }
        }
        return known;
    });

    h145g05InstAround(goTranspiler, 'goWsCacheReceiverIsCallable', function (this: any, prev, receiver, type) {
        if (prev.call(this, receiver, type)) { return true; }
        if (receiver?.kind === SyntaxKind.Identifier) {
            const decl = this.goSymbolValueDecl(receiver);
            if ((decl !== undefined) && arrayCacheDecls.has(decl)) { return true; }
        }
        return false;
    });

    h145g05InstAround(goTranspiler, 'printAwaitExpression', function (this: any, prev, node, identation) {
        const operand = this.goUnwrapParenthesizedNode(node?.expression);
        if (operand?.kind === SyntaxKind.Identifier) {
            const decl = this.goSymbolValueDecl(operand);
            if ((decl !== undefined) && futureDecls.has(decl)) {
                return `(<-${this.printNode(operand, 0)}.Await())`;
            }
        }
        return prev.call(this, node, identation);
    });

    h145g05InstAround(goTranspiler, 'printCallExpression', function (this: any, prev, node, identation) {
        const printed = prev.call(this, node, identation);
        const callee = node?.expression;
        if ((typeof printed === 'string') && (callee?.kind === SyntaxKind.PropertyAccessExpression)
            && (callee.expression?.kind === SyntaxKind.Identifier)) {
            const decl = this.goSymbolValueDecl(callee.expression);
            if ((decl !== undefined) && ((callee.name?.text === 'resolve') || (callee.name?.text === 'reject')) && futureDecls.has(decl)) {
                const recv = this.printNode(callee.expression, 0).trim();
                for (const needle of [ `${recv}.(*Future).`, `${recv}.(*ccxt.Future).` ]) {
                    if (printed.includes(needle)) { return printed.replace(needle, `${recv}.`); }
                }
            }
            if ((decl !== undefined) && (callee.name?.text === 'append') && arrayCacheDecls.has(decl)) {
                const recv = this.printNode(callee.expression, 0).trim();
                for (const needle of [ `${recv}.(Appender).`, `${recv}.(ccxt.Appender).` ]) {
                    if (printed.includes(needle)) { return printed.replace(needle, `${recv}.`); }
                }
            }
        }
        return printed;
    });

    h145g05InstAround(goTranspiler, 'printCondition', function (this: any, prev, node, identation) {
        const inNode = (node?.kind === SyntaxKind.ParenthesizedExpression) ? node.expression : node;
        if ((inNode?.kind === SyntaxKind.BinaryExpression) && (inNode.operatorToken?.kind === SyntaxKind.InKeyword)) {
            const right = h145g05Unwrap(inNode.right);
            if (h145g05IsIdent(right)) {
                const rDecl = this.goSymbolValueDecl(right);
                if ((rDecl !== undefined) && emittedDispatchTables.has(rDecl)) {
                    const k = h145g05KeySpec(this, inNode.left, planCache);
                    const tbl = this.printNode(right, 0).trim();
                    if (k !== undefined) {
                        let expr: string | undefined = undefined;
                        if ((k.kind === 'lit') || (k.kind === 'str')) { expr = `${tbl}[${k.text}] != 0`; }
                        else if (k.kind === 'ptr') { expr = `${k.text} != nil && ${tbl}[*${k.text}] != 0`; }
                        if (expr !== undefined) {
                            const wrapped = (inNode === node) ? expr : `(${expr})`;
                            return `${this.getIden(identation)}${this.goControlClauseParens(node, wrapped)}`;
                        }
                    }
                }
            }
        }
        return prev.call(this, node, identation);
    });

    h145g05InstAround(goTranspiler, 'printBinaryExpression', function (this: any, prev, node, identation) {
        const op = node?.operatorToken?.kind;
        if (op === SyntaxKind.InKeyword) {
            const right = h145g05Unwrap(node.right);
            if (h145g05IsIdent(right)) {
                const rDecl = this.goSymbolValueDecl(right);
                if ((rDecl !== undefined) && emittedDispatchTables.has(rDecl)) {
                    const k = h145g05KeySpec(this, node.left, planCache);
                    const tbl = this.printNode(right, 0).trim();
                    if (k !== undefined) {
                        if ((k.kind === 'lit') || (k.kind === 'str')) { return `(${tbl}[${k.text}] != 0)`; }
                        if (k.kind === 'ptr') { return `(${k.text} != nil && ${tbl}[*${k.text}] != 0)`; }
                    }
                }
            }
        }
        if ((op === SyntaxKind.EqualsEqualsToken) || (op === SyntaxKind.ExclamationEqualsToken)
            || (op === SyntaxKind.EqualsEqualsEqualsToken) || (op === SyntaxKind.ExclamationEqualsEqualsToken)) {
            const left = h145g05Unwrap(node.left);
            const right = h145g05Unwrap(node.right);
            const operand = h145g05IsIdent(left) ? left : (h145g05IsIdent(right) ? right : undefined);
            if ((operand !== undefined) && this.goIsNilComparisonOperand(operand, node)) {
                const decl = this.goSymbolValueDecl(operand);
                if ((decl !== undefined) && emittedDispatchLookups.has(decl)) {
                    const absent = (op === SyntaxKind.EqualsEqualsToken) || (op === SyntaxKind.EqualsEqualsEqualsToken);
                    return `${this.printNode(operand, 0).trim()} ${absent ? '==' : '!='} 0`;
                }
            }
            const idSide = h145g05IsIdent(left) ? left : (h145g05IsIdent(right) ? right : undefined);
            const otherSide = (idSide === left) ? right : left;
            if ((idSide !== undefined) && (otherSide?.kind === SyntaxKind.TrueKeyword)) {
                const decl = this.goSymbolValueDecl(idSide);
                if ((decl !== undefined) && subBoolDecls.has(decl)) {
                    const neg = (op === SyntaxKind.ExclamationEqualsToken) || (op === SyntaxKind.ExclamationEqualsEqualsToken);
                    return (neg ? '!' : '') + this.printNode(idSide, 0).trim();
                }
            }
        }
        return prev.call(this, node, identation);
    });

    h145g05InstAround(goTranspiler, 'printVariableDeclarationList', function (this: any, prev, node, identation) {
        const declaration = (node?.declarations?.length === 1) ? node.declarations[0] : undefined;
        if ((declaration === undefined) || (declaration.initializer === undefined) || !h145g05IsIdent(declaration.name)) {
            return prev.call(this, node, identation);
        }
        const ind = this.getIden(identation);
        const tab = this.getIden(1);
        const v = this.printNode(declaration.name, 0).trim();
        const scope = this.goEnclosingFunction(declaration);
        const scopeText = (scope !== undefined) ? String(scope.getText?.() ?? '') : '';
        const init = h145g05Unwrap(declaration.initializer);

        const isTableOrKeys = (init?.kind === SyntaxKind.ObjectLiteralExpression)
            || ((init?.kind === SyntaxKind.CallExpression) && (init.expression?.kind === SyntaxKind.PropertyAccessExpression) && (init.expression.name?.text === 'keys'));
        if (isTableOrKeys) {
            const prevPrinted = prev.call(this, node, identation);
            if ((init?.kind === SyntaxKind.ObjectLiteralExpression) && (typeof prevPrinted === 'string') && prevPrinted.includes('map[string]func(')) {
                return prevPrinted;
            }
            const plan = planForDecl(this, declaration);
            if ((plan?.kind === 'dispatchTable') && (typeof prevPrinted === 'string') && prevPrinted.startsWith(`${ind}var ${v} map[string]any`)) {
                emittedDispatchTables.add(declaration);
                this.goLocalStaticTypeCache?.delete?.(declaration);
                const preLines: string[] = [];
                const propLines: string[] = [];
                let subIdx = 0;
                for (const e of plan.entries) {
                    if (e.sig !== undefined) {
                        propLines.push(`${ind}${tab}${e.keyText}: ${plan.idByGoName.get(e.sig.goName)},`);
                    } else if (e.subTbl !== undefined) {
                        const subName = plan.parsedTables.get(e.subTbl)!.name;
                        const tmp = h145g05FreshName('subMethod' + (subIdx++ > 0 ? String(subIdx) : ''), scopeText, v);
                        preLines.push(h145g05EmitKeyedMapRead(ind, tab, tmp, true, 'int', subName, e.subKey, scopeText, true));
                        propLines.push(`${ind}${tab}${e.keyText}: ${tmp},`);
                    }
                }
                const mapDecl = `${ind}var ${v} map[string]int = map[string]int{\n${propLines.join('\n')}\n${ind}}`;
                return preLines.length ? `${preLines.join('\n')}\n${mapDecl}` : mapDecl;
            }
            if ((plan?.kind === 'dispatchKeys') && emittedDispatchTables.has(plan.tblDecl)) {
                this.goLocalStaticTypeCache?.delete?.(declaration);
                return [
                    `${ind}var ${v} []string = nil`,
                    `${ind}if ${plan.mapName} != nil {`,
                    `${ind}${tab}${v} = make([]string, 0, len(${plan.mapName}))`,
                    `${ind}${tab}for objectKey := range ${plan.mapName} {`,
                    `${ind}${tab}${tab}${v} = append(${v}, objectKey)`,
                    `${ind}${tab}}`,
                    `${ind}}`,
                ].join('\n');
            }
            return prevPrinted;
        }

        suppressLocalType = true;
        let printed: any;
        try {
            printed = prev.call(this, node, identation);
        } finally {
            suppressLocalType = false;
        }
        if ((typeof printed !== 'string') || !printed.startsWith(`${ind}var ${v} any =`)) {
            return printed;
        }
        const plan = planForDecl(this, declaration);
        if (plan === undefined) { return printed; }

        if (plan.kind === 'dispatchLookup') {
            if (!emittedDispatchTables.has(plan.tblDecl)) { return printed; }
            emittedDispatchLookups.add(declaration);
            this.goLocalStaticTypeCache?.delete?.(declaration);
            return h145g05EmitKeyedMapRead(ind, tab, v, true, 'int', plan.tblName, plan.key, scopeText, true);
        }
        if (plan.kind === 'subDict') {
            const owner = h144g05SubOwner(this, plan.table);
            const keyText = this.printNode(plan.keyNode, 0).trim();
            return `${ind}var ${v} map[string]any = ${owner}.SubscriptionDict(${keyText})`;
        }
        if (plan.kind === 'mapSliceRead') {
            return h145g05EmitKeyedMapRead(ind, tab, v, true, H145G05_LIST_TYPE, plan.containerText, plan.key, scopeText, false);
        }
        if (plan.kind === 'subBoolTrue') {
            const owner = h144g05SubOwner(this, plan.table);
            const keyText = this.printNode(plan.keyNode, 0).trim();
            return `${ind}var ${v} bool = (${owner}.SubscriptionSafe(${keyText}) == true)`;
        }
        if ((plan.kind === 'parseJsonContainer') || (plan.kind === 'handleOptionContainer') || (plan.kind === 'safeCallAssert')) {
            const rhs = this.printNode(declaration.initializer, identation).trimStart();
            if (rhs.includes('\n')) { return printed; }
            return `${ind}var ${v} ${plan.goType}\n${ind}${v}, _ = ${rhs}.(${plan.goType})`;
        }
        if (plan.kind === 'handleOptionStrPtr') {
            const m = this.printNode(plan.mArg, 0).trim();
            const o = this.printNode(plan.oArg, 0).trim();
            const d = this.printNode(plan.dArg, 0).trim();
            return `${ind}var ${v} *string\n${ind}${v}, _ = this.HandleOptionStringAndParams(map[string]any{}, ${m}, ${o}, ${d})`;
        }
        if (plan.kind === 'handleOptionStr') {
            const m = this.printNode(plan.mArg, 0).trim();
            const o = this.printNode(plan.oArg, 0).trim();
            const d = this.printNode(plan.dArg, 0).trim();
            const tmp = h145g05FreshName(v + 'Opt', scopeText, v);
            return `${ind}var ${v} string = ${d}\n${ind}if ${tmp}, _ := this.HandleOptionStringAndParams(map[string]any{}, ${m}, ${o}, ${d}); ${tmp} != nil {\n${ind}${tab}${v} = *${tmp}\n${ind}}`;
        }
        if (plan.kind === 'handleOptionInt64') {
            const m = this.printNode(plan.mArg, 0).trim();
            const o = this.printNode(plan.oArg, 0).trim();
            const d = this.printNode(plan.dArg, 0).trim();
            return `${ind}var ${v} int64\n${ind}${v}, _ = this.HandleOptionIntegerAndParams(map[string]any{}, ${m}, ${o}, ${d})`;
        }
        if (plan.kind === 'omitDict') {
            const rest = plan.restArgs.map((a: any) => this.printNode(a, 0).trim()).join(', ');
            if (rest.includes('\n')) { return printed; }
            if (plan.arg0IsMap) {
                return `${ind}var ${v} map[string]any = this.OmitDict(${plan.arg0Text}, ${rest})`;
            }
            const tmp = h145g05FreshName(plan.arg0Text + 'Map', scopeText, v);
            return `${ind}var ${v} map[string]any\n${ind}if ${tmp}, ok := ${plan.arg0Text}.(map[string]any); ok {\n${ind}${tab}${v} = this.OmitDict(${tmp}, ${rest})\n${ind}}`;
        }
        if ((plan.kind === 'mapFuture') || (plan.kind === 'mapArrayCache')) {
            return h145g05EmitKeyedMapRead(ind, tab, v, true, plan.goType, plan.containerText, plan.key, scopeText, false);
        }
        return h145g05FormatExtRead(this, plan, v, ind, true, scope);
    });

    h145g05InstAround(goTranspiler, 'printExpressionStatement', function (this: any, prev, node, identation) {
        const scope = this.goEnclosingFunction(node);
        const dispatch = (scope !== undefined) ? dispatchCache.get(scope) : undefined;
        const ind = this.getIden(identation);
        const tab = this.getIden(1);
        const scopeText = (scope !== undefined) ? String(scope.getText?.() ?? '') : '';
        if (dispatch?.calls?.has(node)) {
            const c = dispatch.calls.get(node);
            if (emittedDispatchLookups.has(c.lookupDecl)) {
                const argTexts = c.args.map((a: any) => this.printNode(a, 0).trim()).join(', ');
                const lines: string[] = [ `${ind}switch ${c.varName} {` ];
                for (const cs of c.cases) {
                    lines.push(`${ind}case ${cs.id}:`);
                    lines.push(`${ind}${tab}this.${cs.goName}(${argTexts})`);
                }
                lines.push(`${ind}}`);
                return this.printNodeCommentsIfAny(node, identation, lines.join('\n'));
            }
        }
        const expr = node?.expression;
        if ((expr?.kind === SyntaxKind.BinaryExpression) && (expr.operatorToken?.kind === SyntaxKind.EqualsToken) && h145g05IsIdent(expr.left)) {
            if (dispatch?.rebinds?.has(expr)) {
                const r = dispatch.rebinds.get(expr);
                if (emittedDispatchLookups.has(r.lookupDecl) && emittedDispatchTables.has(r.tblDecl)) {
                    const v = this.printNode(expr.left, 0).trim();
                    return this.printNodeCommentsIfAny(node, identation, h145g05EmitKeyedMapRead(ind, tab, v, false, 'int', r.tblName, r.key, scopeText, true));
                }
            }
            const leftDecl = this.goSymbolValueDecl(expr.left);
            const plan = (leftDecl !== undefined) ? planCache.get(leftDecl) : undefined;
            if (plan !== undefined) {
                const v = this.printNode(expr.left, 0).trim();
                if ((plan.kind === 'mapFuture') && plan.rebinds?.has(expr)) {
                    const r = plan.rebinds.get(expr);
                    return this.printNodeCommentsIfAny(node, identation, h145g05EmitKeyedMapRead(ind, tab, v, false, plan.goType, r.containerText, r.key, scopeText, false));
                }
                if (plan.rebindSpecs?.has(expr)) {
                    const wSpec = plan.rebindSpecs.get(expr);
                    if (wSpec.kind === 'assertRebind') {
                        const rhs = this.printNode(wSpec.rhsNode, identation).trimStart();
                        if (!rhs.includes('\n')) {
                            const ru = h145g05Unwrap(wSpec.rhsNode);
                            const alreadyTyped = ((plan.goType === H145G05_MAP_TYPE) && h145g05ExprIsMap(this, ru, planCache))
                                || ((plan.goType === H145G05_LIST_TYPE) && h145g05ExprIsSlice(this, ru, planCache));
                            return this.printNodeCommentsIfAny(node, identation, alreadyTyped ? `${ind}${v} = ${rhs}` : `${ind}${v}, _ = ${rhs}.(${plan.goType})`);
                        }
                    } else {
                        return this.printNodeCommentsIfAny(node, identation, h145g05FormatExtRead(this, wSpec, v, ind, false, scope));
                    }
                }
            }
        }
        return prev.call(this, node, identation);
    });
}

function h145g05SafeDictSpec (go: any, expr: any, planCache: WeakMap<any, any>): any {
    const call = h145g05Unwrap(expr);
    if (!h145g05IsThisCall(call) || (String(call.expression.name?.text ?? '') !== 'safeDict')) { return undefined; }
    const argc = call.arguments?.length ?? 0;
    if ((argc !== 2) && (argc !== 3)) { return undefined; }
    const cNode = h145g05Unwrap(call.arguments[0]);
    const kNode = h145g05Unwrap(call.arguments[1]);
    const dNode = (argc === 3) ? h145g05Unwrap(call.arguments[2]) : undefined;
    let defKind: 'none' | 'empty' | 'mapIdent' | 'mapIdentNonNil' | 'baseField' | 'selfAny' = 'none';
    let defText = '';
    if (dNode !== undefined) {
        const dField = h144g05BaseMapField(go, dNode);
        if (h145g05IsEmptyObjLit(dNode)) {
            defKind = 'empty';
            defText = 'map[string]any{}';
        } else if (dField !== undefined) {
            defKind = 'baseField';
            defText = dField;
        } else if (h145g05IsIdent(dNode) && h145g05ExprIsMap(go, dNode, planCache)) {
            defKind = h144g05ExprIsNeverNilMap(go, dNode) ? 'mapIdentNonNil' : 'mapIdent';
            defText = go.printNode(dNode, 0).trim();
            if (defText.includes('\n')) { return undefined; }
        } else if (h145g05IsIdent(dNode) && h145g05IsIdent(cNode) && (dNode.text === cNode.text)
            && h144g05IsGuaranteedAnyIdent(go, cNode, planCache) && h144g05NodeIsJsonOrigin(go, cNode, planCache)) {
            defKind = 'selfAny';
            defText = go.printNode(dNode, 0).trim();
            if (defText.includes('\n')) { return undefined; }
        } else {
            return undefined;
        }
    }
    if (h145g05IsThisCall(cNode) && (cNode.expression.name?.text === 'safeList') && ((cNode.arguments?.length === 2) || (cNode.arguments?.length === 3))
        && (kNode?.kind === SyntaxKind.NumericLiteral) && /^\d+$/.test(String(kNode.text)) && (defKind !== 'selfAny')) {
        const innerC = h145g05Unwrap(cNode.arguments[0]);
        const innerK = h145g05KeySpec(go, cNode.arguments[1], planCache);
        const innerField = h144g05BaseMapField(go, innerC);
        if (innerK !== undefined) {
            if ((innerField !== undefined) || (h145g05IsIdent(innerC) && h145g05ExprIsMap(go, innerC, planCache))) {
                const innerCText = innerField ?? go.printNode(innerC, 0).trim();
                if (!innerCText.includes('\n')) {
                    return { 'kind': 'nestedList0Map', 'goType': H145G05_MAP_TYPE, 'containerText': innerCText, 'key': innerK, 'idx': String(kNode.text), defKind, defText };
                }
            }
            if (h144g05IsGuaranteedAnyIdent(go, innerC, planCache) && h144g05NodeIsJsonOrigin(go, innerC, planCache)) {
                const innerCText = go.printNode(innerC, 0).trim();
                if (!innerCText.includes('\n')) {
                    return { 'kind': 'nestedList0Any', 'goType': H145G05_MAP_TYPE, 'containerText': innerCText, 'key': innerK, 'idx': String(kNode.text), defKind, defText };
                }
            }
        }
    }
    if (h145g05IsThisCall(cNode) && (cNode.expression.name?.text === 'reduceFeesByCurrency')
        && (kNode?.kind === SyntaxKind.NumericLiteral) && /^\d+$/.test(String(kNode.text)) && (defKind !== 'selfAny')) {
        const cText = go.printNode(cNode, 0).trim();
        if (!cText.includes('\n')) {
            return { 'kind': 'sliceExprElem', 'goType': H145G05_MAP_TYPE, 'containerText': cText, 'idx': String(kNode.text), defKind, defText };
        }
    }
    const fieldText = h144g05BaseMapField(go, cNode);
    if ((defKind !== 'selfAny') && ((fieldText !== undefined) || (h145g05IsIdent(cNode) && h145g05ExprIsMap(go, cNode, planCache)))) {
        const key = h145g05KeySpec(go, kNode, planCache);
        if (key === undefined) { return undefined; }
        const cText = fieldText ?? go.printNode(cNode, 0).trim();
        if (cText.includes('\n')) { return undefined; }
        return { 'kind': 'mapKeyAssert', 'goType': H145G05_MAP_TYPE, 'containerText': cText, key, defKind, defText };
    }
    if (h144g05IsGuaranteedAnyIdent(go, cNode, planCache) && h144g05NodeIsJsonOrigin(go, cNode, planCache)) {
        const key = h145g05KeySpec(go, kNode, planCache);
        if (key === undefined) { return undefined; }
        const cText = go.printNode(cNode, 0).trim();
        if (cText.includes('\n')) { return undefined; }
        return { 'kind': 'anyMapKeyAssert', 'goType': H145G05_MAP_TYPE, 'containerText': cText, key, defKind, defText };
    }
    if ((defKind !== 'selfAny') && h145g05IsIdent(cNode) && h145g05ExprIsSlice(go, cNode, planCache)) {
        const idx = h144g05SliceIndexExpr(go, cNode, kNode, planCache);
        if (idx === undefined) { return undefined; }
        const cText = go.printNode(cNode, 0).trim();
        if (cText.includes('\n')) { return undefined; }
        return { 'kind': 'sliceElemAssert', 'goType': H145G05_MAP_TYPE, 'containerText': cText, idx, defKind, defText };
    }
    return undefined;
}

function h145g05SafeListSpec (go: any, expr: any, planCache: WeakMap<any, any>): any {
    const call = h145g05Unwrap(expr);
    if (!h145g05IsThisCall(call)) { return undefined; }
    const m = String(call.expression.name?.text ?? '');
    const argc = call.arguments?.length ?? 0;
    if (m === 'safeList2') {
        if ((argc !== 3) && (argc !== 4)) { return undefined; }
        const cNode = h145g05Unwrap(call.arguments[0]);
        const k1 = h145g05KeySpec(go, call.arguments[1], planCache);
        const k2 = h145g05KeySpec(go, call.arguments[2], planCache);
        const dNode = (argc === 4) ? h145g05Unwrap(call.arguments[3]) : undefined;
        let defKind: 'none' | 'empty' = 'none';
        if (dNode !== undefined) {
            if (!h145g05IsEmptyArrLit(dNode)) { return undefined; }
            defKind = 'empty';
        }
        if ((k1 === undefined) || (k2 === undefined)) { return undefined; }
        if (h144g05IsLiteralMapOfAnySlices(go, cNode)) {
            const cText = go.printNode(cNode, 0).trim();
            if (!cText.includes('\n')) {
                return { 'kind': 'safeList2Map', 'goType': H145G05_LIST_TYPE, 'containerText': cText, k1, k2, defKind, 'defText': '[]any{}' };
            }
        }
        return undefined;
    }
    if ((m !== 'safeList') || ((argc !== 2) && (argc !== 3))) { return undefined; }
    const cNode = h145g05Unwrap(call.arguments[0]);
    const kNode = h145g05Unwrap(call.arguments[1]);
    const dNode = (argc === 3) ? h145g05Unwrap(call.arguments[2]) : undefined;
    let defKind: 'none' | 'empty' | 'sliceIdent' | 'selfAny' = 'none';
    let defText = '';
    if (dNode !== undefined) {
        if (h145g05IsEmptyArrLit(dNode)) {
            defKind = 'empty';
            defText = '[]any{}';
        } else if (h145g05IsIdent(dNode) && h145g05ExprIsSlice(go, dNode, planCache)) {
            defKind = 'sliceIdent';
            defText = go.printNode(dNode, 0).trim();
            if (defText.includes('\n')) { return undefined; }
        } else if (h145g05IsIdent(dNode) && h145g05IsIdent(cNode) && (dNode.text === cNode.text)
            && h144g05IsGuaranteedAnyIdent(go, cNode, planCache) && h144g05NodeIsJsonOrigin(go, cNode, planCache)) {
            defKind = 'selfAny';
            defText = go.printNode(dNode, 0).trim();
            if (defText.includes('\n')) { return undefined; }
        } else {
            return undefined;
        }
    }
    if (h145g05IsThisCall(cNode) && (cNode.expression.name?.text === 'safeDict') && ((cNode.arguments?.length === 2) || (cNode.arguments?.length === 3)) && (defKind !== 'selfAny')) {
        const innerC = h145g05Unwrap(cNode.arguments[0]);
        const innerK = h145g05KeySpec(go, cNode.arguments[1], planCache);
        const outerK = h145g05KeySpec(go, kNode, planCache);
        if ((innerK !== undefined) && (outerK !== undefined) && h144g05IsGuaranteedAnyIdent(go, innerC, planCache) && h144g05NodeIsJsonOrigin(go, innerC, planCache)) {
            const innerCText = go.printNode(innerC, 0).trim();
            if (!innerCText.includes('\n')) {
                return { 'kind': 'nestedDictListAny', 'goType': H145G05_LIST_TYPE, 'containerText': innerCText, 'innerKey': innerK, 'outerKey': outerK, defKind, defText };
            }
        }
    }
    if ((defKind !== 'selfAny') && (h144g05BaseMapField(go, cNode) === 'this.Options') && (kNode?.kind === SyntaxKind.StringLiteral)
        && H145G05_SAFE_OPTIONS_LIST_KEYS.has(kNode.text)) {
        return { 'kind': 'mapKeyAssert', 'goType': H145G05_LIST_TYPE, 'containerText': 'this.Options', 'key': { 'kind': 'lit', 'text': JSON.stringify(kNode.text) }, defKind, defText };
    }
    if ((defKind !== 'selfAny') && h145g05IsIdent(cNode) && h145g05ExprIsMap(go, cNode, planCache)) {
        const isSafeListMap = h144g05NodeIsJsonOrigin(go, cNode, planCache)
            || (cNode.text === 'subscription') || (cNode.text === 'fetchMarketsOptions') || (cNode.text === 'assetTable');
        if (isSafeListMap) {
            const key = h145g05KeySpec(go, kNode, planCache);
            const cText = go.printNode(cNode, 0).trim();
            if ((key !== undefined) && !cText.includes('\n')) {
                return { 'kind': 'mapKeyAssert', 'goType': H145G05_LIST_TYPE, 'containerText': cText, key, defKind, defText };
            }
        }
    }
    if (h144g05IsGuaranteedAnyIdent(go, cNode, planCache) && h144g05NodeIsJsonOrigin(go, cNode, planCache)) {
        const key = h145g05KeySpec(go, kNode, planCache);
        const cText = go.printNode(cNode, 0).trim();
        if ((key !== undefined) && !cText.includes('\n')) {
            return { 'kind': 'anyMapKeyAssert', 'goType': H145G05_LIST_TYPE, 'containerText': cText, key, defKind, defText };
        }
    }
    if ((defKind !== 'selfAny') && h145g05IsIdent(cNode) && h145g05ExprIsSlice(go, cNode, planCache)) {
        const idx = h144g05SliceIndexExpr(go, cNode, kNode, planCache);
        const cText = go.printNode(cNode, 0).trim();
        if ((idx !== undefined) && !cText.includes('\n')) {
            return { 'kind': 'sliceElemAssert', 'goType': H145G05_LIST_TYPE, 'containerText': cText, idx, defKind, defText };
        }
    }
    return undefined;
}

function h145g05FormatExtRead (go: any, plan: any, v: string, ind: string, isDecl: boolean, scope: any): string {
    const tab = go.getIden(1);
    const scopeText = (scope !== undefined) ? String(scope.getText?.() ?? '') : '';
    const goType = plan.goType as string;
    const lines: string[] = [];
    const defKind = plan.defKind ?? 'none';
    const defText = plan.defText ?? '';
    const selfFallback = (defKind === 'mapIdent') && (defText === v);
    if (isDecl) {
        lines.push(`${ind}var ${v} ${goType}`);
    } else if (!selfFallback) {
        lines.push(`${ind}${v} = nil`);
    }

    const emitKeyLookup = (mapVar: string, key: any, dst: string, dstType: string, curInd: string) => {
        if ((key.kind === 'lit') || (key.kind === 'str')) {
            lines.push(`${curInd}${dst}, _ = ${mapVar}[${key.text}].(${dstType})`);
        } else if (key.kind === 'ptr') {
            lines.push(`${curInd}if ${key.text} != nil {`);
            lines.push(`${curInd}${tab}${dst}, _ = ${mapVar}[*${key.text}].(${dstType})`);
            lines.push(`${curInd}}`);
        } else {
            const tmp = h145g05FreshName('keyVal', scopeText, v);
            lines.push(`${curInd}if ${tmp} := ${key.text}; ${tmp} != nil {`);
            lines.push(`${curInd}${tab}${dst}, _ = ${mapVar}[*${tmp}].(${dstType})`);
            lines.push(`${curInd}}`);
        }
    };

    const dstVar = selfFallback ? h145g05FreshName(v + 'Next', scopeText, v) : v;
    if (selfFallback) { lines.push(`${ind}var ${dstVar} ${goType}`); }

    if (plan.kind === 'mapKeyAssert') {
        emitKeyLookup(plan.containerText, plan.key, dstVar, goType, ind);
    } else if (plan.kind === 'anyMapKeyAssert') {
        const mVar = h145g05FreshName(plan.containerText + 'Dict', scopeText, v);
        lines.push(`${ind}if ${mVar}, ok := ${plan.containerText}.(map[string]any); ok {`);
        emitKeyLookup(mVar, plan.key, dstVar, goType, ind + tab);
        lines.push(`${ind}}`);
    } else if (plan.kind === 'sliceElemAssert') {
        const idx = plan.idx;
        if (idx.kind === 'bounded') {
            lines.push(`${ind}${dstVar}, _ = ${plan.containerText}[${idx.text}].(${goType})`);
        } else if (idx.kind === 'lit') {
            lines.push(`${ind}if ${idx.text} < len(${plan.containerText}) {`);
            lines.push(`${ind}${tab}${dstVar}, _ = ${plan.containerText}[${idx.text}].(${goType})`);
            lines.push(`${ind}}`);
        } else if (idx.kind === 'checkedInt64') {
            lines.push(`${ind}if ${idx.text} >= 0 && ${idx.text} < int64(len(${plan.containerText})) {`);
            lines.push(`${ind}${tab}${dstVar}, _ = ${plan.containerText}[${idx.text}].(${goType})`);
            lines.push(`${ind}}`);
        } else {
            lines.push(`${ind}if ${idx.text} >= 0 && ${idx.text} < len(${plan.containerText}) {`);
            lines.push(`${ind}${tab}${dstVar}, _ = ${plan.containerText}[${idx.text}].(${goType})`);
            lines.push(`${ind}}`);
        }
    } else if (plan.kind === 'sliceExprElem') {
        const lVar = h145g05FreshName('rowsList', scopeText, v);
        lines.push(`${ind}if ${lVar} := ${plan.containerText}; ${plan.idx} < len(${lVar}) {`);
        lines.push(`${ind}${tab}${dstVar}, _ = ${lVar}[${plan.idx}].(${goType})`);
        lines.push(`${ind}}`);
    } else if (plan.kind === 'nestedList0Map') {
        const lVar = h145g05FreshName('valList', scopeText, v);
        lines.push(`${ind}var ${lVar} []any`);
        emitKeyLookup(plan.containerText, plan.key, lVar, H145G05_LIST_TYPE, ind);
        lines.push(`${ind}if ${plan.idx} < len(${lVar}) {`);
        lines.push(`${ind}${tab}${dstVar}, _ = ${lVar}[${plan.idx}].(${goType})`);
        lines.push(`${ind}}`);
    } else if (plan.kind === 'nestedList0Any') {
        const mVar = h145g05FreshName(plan.containerText + 'Dict', scopeText, v);
        const lVar = h145g05FreshName('valList', scopeText, v);
        lines.push(`${ind}if ${mVar}, ok := ${plan.containerText}.(map[string]any); ok {`);
        lines.push(`${ind}${tab}var ${lVar} []any`);
        emitKeyLookup(mVar, plan.key, lVar, H145G05_LIST_TYPE, ind + tab);
        lines.push(`${ind}${tab}if ${plan.idx} < len(${lVar}) {`);
        lines.push(`${ind}${tab}${tab}${dstVar}, _ = ${lVar}[${plan.idx}].(${goType})`);
        lines.push(`${ind}${tab}}`);
        lines.push(`${ind}}`);
    } else if (plan.kind === 'nestedDictListAny') {
        const mVar = h145g05FreshName(plan.containerText + 'Dict', scopeText, v);
        const dVar = h145g05FreshName('innerDict', scopeText, v);
        lines.push(`${ind}if ${mVar}, ok := ${plan.containerText}.(map[string]any); ok {`);
        lines.push(`${ind}${tab}var ${dVar} map[string]any`);
        emitKeyLookup(mVar, plan.innerKey, dVar, H145G05_MAP_TYPE, ind + tab);
        lines.push(`${ind}${tab}if ${dVar} != nil {`);
        emitKeyLookup(dVar, plan.outerKey, dstVar, goType, ind + tab + tab);
        lines.push(`${ind}${tab}}`);
        lines.push(`${ind}}`);
    } else if (plan.kind === 'safeList2Map') {
        emitKeyLookup(plan.containerText, plan.k1, dstVar, goType, ind);
        lines.push(`${ind}if ${dstVar} == nil {`);
        emitKeyLookup(plan.containerText, plan.k2, dstVar, goType, ind + tab);
        lines.push(`${ind}}`);
    }

    if (selfFallback) {
        lines.push(`${ind}if ${dstVar} != nil {`);
        lines.push(`${ind}${tab}${v} = ${dstVar}`);
        lines.push(`${ind}}`);
    } else if (defKind === 'selfAny') {
        lines.push(`${ind}if ${v} == nil {`);
        lines.push(`${ind}${tab}${v}, _ = ${defText}.(${goType})`);
        lines.push(`${ind}}`);
    } else if (defKind !== 'none') {
        lines.push(`${ind}if ${v} == nil {`);
        lines.push(`${ind}${tab}${v} = ${defText}`);
        lines.push(`${ind}}`);
    }
    return lines.join('\n');
}

// ---- H145-G06: Go untyped Describe & concrete-method locals ----
function h145g06ConcreteThisMethods (): Record<string, string> {
    return {
        'parseOrderStatus': '*string',
        'parseOrderSideValue': '*string',
        'parseOrderTimeInForceValue': '*string',
        'fromWei': '*float64',
        'parseX18': '*float64',
        'parseTransactionDate': '*int64',
        'readFile': 'string',
        'ethChecksumAddress': 'string',
        'decryptPrivateKey': '[]byte',
        'safePredictionTrade': 'map[string]any',
        'safePredictionPosition': 'map[string]any',
        'parsePredictionTrade': 'map[string]any',
        'parseMarket': 'map[string]any',
        'parseOrderTrade': 'map[string]any',
        'removeRepeatedElementsFromArray': '[]any',
        'customParseBidAsk': '[]any',
        'parseEventToMarkets': '[]any',
    };
}

export function installH145G06 (goTranspiler: any): void {
    if ((goTranspiler === undefined) || goTranspiler.__h145g06Installed) { return; }
    goTranspiler.__h145g06Installed = true;
    const concreteThisMethods = h145g06ConcreteThisMethods ();
    h144g06InstAround (goTranspiler, 'printVariableDeclarationList', function (this: any, prev, node, identation) {
        const printed = prev.call (this, node, identation);
        if ((typeof printed !== 'string') || (node?.declarations?.length !== 1) || (node.parent?.kind !== h144g06SyntaxKind.VariableStatement)) { return printed; }
        const decl = node.declarations[0];
        if (!h144g06IsIdent (decl?.name) || (H144_G06_GUARD_NAMES.indexOf (decl.name.text) >= 0) || h144g06IsTestSource (this, decl)) { return printed; }
        const name = this.printNode (decl.name, 0);
        const m = new RegExp ('^([ \\t]*)var ' + name + ' any = ([^\\n]+)$').exec (printed);
        if (m === null) { return printed; }
        const indent = m[1];
        const rhsText = m[2];
        const scope = this.goEnclosingFunction?.(decl);
        if (scope === undefined) { return printed; }
        const init = h144g06Unwrap (decl.initializer);
        if (init?.kind !== h144g06SyntaxKind.CallExpression) { return printed; }
        const callee = init.expression;
        let targetType: string | undefined = undefined;
        if (callee?.kind === h144g06SyntaxKind.PropertyAccessExpression) {
            const methName = callee.name?.text;
            if ((methName === 'describe') && /^\w+\.Describe\(\)$/.test (rhsText)) {
                targetType = 'map[string]any';
            } else if ((methName === 'describeData') && (rhsText === 'this.base.DescribeData()')) {
                targetType = 'map[string]any';
            } else if (callee.expression?.kind === h144g06SyntaxKind.ThisKeyword) {
                const mapped = concreteThisMethods[methName];
                if ((mapped !== undefined) && /^this\.[A-Z]\w*\(/.test (rhsText) && !rhsText.includes ('func(')) {
                    targetType = mapped;
                }
            }
        }
        if ((targetType === undefined) || this.goTypeNameIsShadowed?.(scope, targetType)) { return printed; }
        const occ = h144g06CollectOccurrences (this, decl);
        if ((occ === undefined) || (occ.writes.length > 0)) { return printed; }
        const nonNillable = (targetType === 'string') || (targetType === 'bool') || (targetType === 'int64') || (targetType === 'float64') || (targetType === 'int');
        for (const r of occ.reads) {
            const p = r.parent;
            if (nonNillable && h144g06IsNilCompareRead (r)) { return printed; }
            if ((p?.kind === h144g06SyntaxKind.TypeOfExpression) || (p?.kind === h144g06SyntaxKind.InstanceOfKeyword)) { return printed; }
            if ((p?.kind === h144g06SyntaxKind.BinaryExpression) && (p.operatorToken?.kind === h144g06SyntaxKind.InKeyword) && (p.right === r)) { return printed; }
        }
        return indent + 'var ' + name + ' ' + targetType + ' = ' + rhsText;
    });
}
