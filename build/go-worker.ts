import { Transpiler, installCcxtGoLocalTypes, installCcxtGoIndexableTypes, installCcxtGoParamTypes, installCcxtGoDictParams, installCcxtGoGb05ParamTypes, installCcxtGoGb11HandleErrorsCode, installCcxtGoSignTyping, installNumParams, installRfGo5OwnedTables, installFmGo5G01, installFmGo5G04, installCcxtGoTupleSlotReads, installCcxtGoFeeTierLiterals, installFmGo5GP08, installFmGo5OG02 } from 'ast-transpiler';
import { createRequire } from 'node:module';
import { getProgramBatch } from './worker-program-batch.js';
import log from 'ololog'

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
        installH144G02(cachedTranspiler.goTranspiler);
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
