// ==== Imports & Types ====
import { Transpiler } from 'ast-transpiler';
import { getProgramBatch } from './worker-program-batch.js';
import { ts, csharpTypeOfValue, unwrapParens, installCsharpPrinterHooks } from './csharp-local-types.js';
import log from 'ololog';
interface CsharpWorkerTask {
    transpilerConfig: any;
    configKey?: string;
    file?: string;
    files?: string[];
    roots?: string[];
}
// ==== Printer Setup ====
const CSHARP_BOOLEAN_RETURN_CALLS = new Set ([ 'isEqual', 'isTrue', 'inOp' ]);
function booleanReturnValueType (csharp: any, node: any, scope: any): string | undefined {
    const value = unwrapParens (node);
    if (value?.kind === ts.SyntaxKind.CallExpression && value.expression?.kind === ts.SyntaxKind.Identifier && CSHARP_BOOLEAN_RETURN_CALLS.has (value.expression.text)) { return csharp.BOOLEAN_KEYWORD; }
    return csharpTypeOfValue (csharp, node, { scope, stack: new Set (), depth: 0 });
}
function installAsyncBooleanReturns (csharp: any) {
    const asyncBooleanValueType = (node: any): string | undefined => {
        if (node?.kind !== ts.SyntaxKind.MethodDeclaration || !csharp.isAsyncFunction (node)) { return undefined; }
        if (!node.type) {
            const override = typeof csharp.getMethodOverride === 'function' ? csharp.getMethodOverride (node) : undefined;
            return (override === undefined || override === node) ? undefined : asyncBooleanValueType (override);
        }
        const typeNode = node.type.typeArguments?.[0];
        if (typeNode === undefined) { return undefined; }
        const type = csharp.getChecker ().getTypeFromTypeNode (typeNode);
        const members = type.isUnionType () ? ts.typeParts (type) : [ type ];
        let nullable = false, sawBoolean = false, sawOther = false;
        for (const member of members) {
            if (member.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Null)) { nullable = true; }
            else if (member.flags & ts.TypeFlags.BooleanLike) { sawBoolean = true; }
            else { sawOther = true; }
        }
        return (!sawBoolean || sawOther) ? undefined : (nullable ? csharp.BOOLEAN_KEYWORD + '?' : csharp.BOOLEAN_KEYWORD);
    };
    const origBoolReturn = csharp.csharpBooleanReturnType.bind (csharp);
    csharp.csharpBooleanReturnType = (node: any) => (asyncBooleanValueType (node) ?? origBoolReturn (node));
    const origPrintFnType = csharp.printFunctionType.bind (csharp);
    csharp.printFunctionType = (node: any) => {
        const result = origPrintFnType (node);
        return (csharp.isAsyncFunction (node) && (result === 'bool' || result === 'bool?')) ? 'Task<' + result + '>' : result;
    };
}
function installBooleanReturnCasts (csharp: any) {
    if (!csharp || typeof csharp.printReturnStatement !== 'function' || csharp._localBooleanReturnCastsPatched) { return; }
    const upstream = csharp.printReturnStatement.bind (csharp);
    csharp.printReturnStatement = (node: any, identation: any) => {
        const printed = upstream (node, identation);
        if (typeof printed !== 'string' || !node.expression) { return printed; }
        const booleanType = csharp.csharpBooleanReturnType (ts.findAncestor (node.parent, ts.isFunctionLike));
        if (booleanType === undefined || booleanReturnValueType (csharp, node.expression, csharp.csharpEnclosingFunction (node)) !== booleanType) { return printed; }
        const value = csharp.printNode (node.expression, identation).trim ();
        const wrapper = `((${booleanType})((object)(${value}))${booleanType.endsWith ('?') ? '' : '!'})`;
        const at = printed.indexOf (wrapper);
        return (at < 0) ? printed : printed.slice (0, at) + value + printed.slice (at + wrapper.length);
    };
    csharp._localBooleanReturnCastsPatched = true;
}
export function setupCsharpPrinter (transpiler: Transpiler) {
    transpiler.setVerboseMode (false);
    const csharp = transpiler.csharpTranspiler;
    (csharp as any).csharpPascalInt64TaskCalls = true;
    csharp.printElementAccessExpressionExceptionIfAny = (node: any) => {
        const parent = node.parent;
        const isAssignLeft = parent?.kind === ts.SyntaxKind.BinaryExpression
            && (parent.operatorToken.kind === ts.SyntaxKind.EqualsToken || parent.operatorToken.kind === ts.SyntaxKind.PlusEqualsToken)
            && parent?.left === node;
        if (!isAssignLeft || !csharp.ELEMENT_ACCESS_WRAPPER_OPEN || !csharp.ELEMENT_ACCESS_WRAPPER_CLOSE) { return undefined; }
        const program = (transpiler as any).context?.program ?? (transpiler as any).byPathOldProgram;
        const sourceFile = node.getSourceFile ();
        if (!program || program.getSourceFile (sourceFile.fileName) !== sourceFile) { return undefined; }
        const { expression, argumentExpression } = node;
        const type = csharp.getChecker ().getTypeAtLocation (argumentExpression);
        const parts: any[] | undefined = ts.typeParts (type);
        if (type.isUnionType () && parts !== undefined && parts.some ((t) => csharp.isStringType (t.flags))) {
            const cast = ts.isStringLiteralLike (argumentExpression) ? '' : '(string)';
            return `((IDictionary<string,object>)${csharp.printNode (expression, 0)})[${cast}${csharp.printNode (argumentExpression, 0)}]`;
        }
        return undefined;
    };
    installCsharpPrinterHooks (transpiler, { installAsyncBooleanReturns, installBooleanReturnCasts });
}
// ==== Piscina Worker Entry ====
let cachedTranspiler: Transpiler | null = null;
let cachedConfigKey: string | null = null;
let rawComments: string[] = [];
let programCache: ReturnType<typeof Transpiler.createProgramCache> | null = null;
const verbose = !!process.env['CCXT_TRANSPILE_VERBOSE'];
export default async ({ transpilerConfig, configKey, file, files, roots }: CsharpWorkerTask) => {
    const key = configKey || JSON.stringify (transpilerConfig);
    if (!cachedTranspiler || cachedConfigKey !== key) {
        if (!programCache) { programCache = Transpiler.createProgramCache (); }
        cachedTranspiler = new Transpiler (transpilerConfig, programCache);
        setupCsharpPrinter (cachedTranspiler);
        cachedTranspiler.csharpTranspiler.transformLeadingComment = (comment: string) => { rawComments.push (comment); return comment; };
        cachedConfigKey = key;
    }
    const transpiler = cachedTranspiler;
    rawComments = [];
    const filePaths: string[] = files ?? [ file as string ];
    const programRoots = (roots && roots.length) ? roots : filePaths;
    const batch = getProgramBatch (transpiler, programRoots, key);
    const result: any[] = [];
    for (const filePath of filePaths) {
        if (verbose) { log.blue ('[worker][csharp] Transpiling', filePath); }
        result.push (batch ? batch.transpileCSharpByPath (filePath) : transpiler.transpileCSharpByPath (filePath));
    }
    return { result, comments: rawComments };
};
