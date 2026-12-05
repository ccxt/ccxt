import ts from 'typescript6';

// ==== Prediction Endpoint Wrappers ====
// Bind optional params once as map[string]any (or untyped `any` when an endpoint accepts list args).
export function goPredictionEndpointBody (body: string, listArg = false): string {
    const bind = 'ccxt.GetArg(args, 0, nil)';
    if (body.split (bind).length !== 2) {
        return body;
    }
    if (listArg) {
        return [
            '\tvar params any',
            '\tif len(args) > 0 {',
            '\t\tparams = args[0]',
            '\t}',
            body.replace (bind, 'params'),
        ].join ('\n');
    }
    return [
        '\tvar params map[string]any = ccxt.GetArgMap(args, 0, nil)',
        body.replace (bind, 'params'),
    ].join ('\n');
}

// Collect prediction implicit endpoints that receive an array-typed first argument.
export function goPredictionListArgEndpoints (files: string[]): Set<string> {
    const out = new Set<string> ();
    const program = ts.createProgram (files, { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, noEmit: true, skipLibCheck: true });
    const checker = program.getTypeChecker ();
    const visit = (node: ts.Node) => {
        if (ts.isCallExpression (node) && ts.isPropertyAccessExpression (node.expression) && (node.expression.expression.kind === ts.SyntaxKind.ThisKeyword) && (node.arguments.length > 0)) {
            const type = checker.getTypeAtLocation (node.arguments[0]);
            const parts = type.isUnion () ? type.types : [ type ];
            if (parts.some ((t) => checker.isArrayType (t) || checker.isTupleType (t))) {
                out.add (node.expression.name.text);
            }
        }
        ts.forEachChild (node, visit);
    };
    for (const file of files) {
        const source = program.getSourceFile (file);
        if (source !== undefined) {
            visit (source);
        }
    }
    return out;
}

// the ccxt import is needed only while some body still names package ccxt
export function goPredictionNeedsCcxtImport (methods: string[]): boolean {
    return methods.some (m => m.includes ('ccxt.'));
}

// self-check: the typed bind replaces the one GetArg and nothing else; a list-fed endpoint keeps the box
export function goPredictionEndpointBodySelfTest (): string[] {
    const body = '\treturn ccxt.Fetch2Result[any](this, "p", ccxt.GetArg(args, 0, nil))';
    const out = goPredictionEndpointBody (body);
    const boxed = goPredictionEndpointBody (body, true);
    const fails: string[] = [];
    if (!out.startsWith ('\tvar params map[string]any = ccxt.GetArgMap(args, 0, nil)\n')) { fails.push ('goPredictionEndpointBody: params not typed'); }
    if (out.includes ('GetArg(') || !out.endsWith ('(this, "p", params)')) { fails.push ('goPredictionEndpointBody: bind not replaced'); }
    if (!boxed.startsWith ('\tvar params any\n') || boxed.includes ('GetArgMap')) { fails.push ('goPredictionEndpointBody: list-fed endpoint typed'); }
    return fails;
}
