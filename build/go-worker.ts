import { createRequire } from 'node:module';
import { Transpiler, installCcxtGoLocalTypes, installCcxtGoIndexableTypes, installCcxtGoParamTypes, installCcxtGoDictParams, installCcxtGoGb05ParamTypes, installCcxtGoGb11HandleErrorsCode, installCcxtGoSignTyping, installNumParams, installRfGo5OwnedTables, installFmGo5G01, installFmGo5G04, installCcxtGoTupleSlotReads, installCcxtGoFeeTierLiterals, installFmGo5GP08, installFmGo5OG02 } from 'ast-transpiler';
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
        installH144G06(cachedTranspiler.goTranspiler);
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
    if ((m === 'handleOptionIntegerAndParams') || (m === 'handleParamInteger') || (m === 'handleParamInteger2')) { return '*int64'; }
    if ((m === 'handleOptionStringAndParams') || (m === 'handleParamString') || (m === 'handleParamString2') || (m === 'handleMarginModeAndParams')) { return '*string'; }
    if ((m === 'handleOptionBoolAndParams') || (m === 'handleParamBool')) { return '*bool'; }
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
            const re = new RegExp ('^([ \\t]*)' + name + ' = (func\\(\\) int \\{[\\s\\S]*?\\}\\(\\))(\\s*(?:\\/\\/[^\\n]*)?)$');
            const m = re.exec (printed);
            if (m !== null) {
                const tmp = h144g06FreshLineTmp (this, node, name + 'Val', 0, lineKeys);
                if (tmp !== undefined) {
                    return m[1] + tmp + ' := ' + m[2] + m[3] + '\n' + m[1] + name + ' = &' + tmp;
                }
            }
            return printed;
        }

        return printed;
    });
}
