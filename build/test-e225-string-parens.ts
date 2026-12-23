// Regression for string-literal and comment preservation in the Typed IR pipeline.
// Run: npx tsx build/test-e225-string-parens.ts
import { createInMemoryIRProgram, lowerSourceFile, PythonPrinter, PhpPrinter } from './ir/index.js';

const pyPrinter = new PythonPrinter ();
const phpPrinter = new PhpPrinter ();

function transpileSnippet (body: string) {
    const src = [
        'class ArgumentsRequired extends Error {}',
        'class NotSupported extends Error {}',
        'class InvalidOrder extends Error {}',
        'class ExchangeError extends Error {}',
        'class Base {',
        '    id: string = "x";',
        '    foo (a: any): void {}',
        '    bar (a: any): void {}',
        '    log (a: any): void {}',
        '    safeString (a: any, b: string): string { return ""; }',
        '}',
        'export default class X extends Base {',
        '    demo (bar: any, baz: any, x: any, body: string): void {',
        body,
        '    }',
        '}',
    ].join ('\n');
    const { checker, sourceFile } = createInMemoryIRProgram (src, 'e225.ts');
    const mod = lowerSourceFile (sourceFile, checker, { strict: false });
    return {
        py: pyPrinter.printModule (mod, { async: false, includeHeader: false, includeImports: false }),
        php: phpPrinter.printModule (mod, { async: false, includeHeader: false, includeImports: false }),
    };
}

function assert (cond: boolean, msg: string) {
    if (!cond) {
        console.error ('FAIL:', msg);
        process.exit (1);
    }
    console.log ('ok:', msg);
}

// 1) Apostrophe in a // comment must not desync - the call still collapses
{
    const { py } = transpileSnippet ([
        "        // doesn't matter what the caller's id is",
        '        this.foo (bar);',
    ].join ('\n'));
    assert (py.includes ('self.foo(bar)'), "call after doesn't-comment collapses");
    assert (!py.includes ('self.foo (bar)'), 'no leftover space on the call');
}

// 2) Prose parenthetical inside a thrown-message string keeps the space
{
    const { py } = transpileSnippet ("        throw new ArgumentsRequired (this.id + ' parameter (symbol) is required');");
    assert (py.includes ('parameter (symbol)'), 'prose parenthetical keeps the space');
    assert (py.includes ('ArgumentsRequired('), 'the constructor call still collapses');
}

// 3) Mixed line: call collapses, string content survives
{
    const { py } = transpileSnippet ("        this.log (' fetch (spot) markets ');");
    assert (py.includes ("' fetch (spot) markets '"), 'in-string prose intact on a mixed line');
}

// 4) House method-mention inside a string keeps its source form
{
    const { py } = transpileSnippet ("        throw new NotSupported (this.id + ' fetchMarginModes () is not supported yet');");
    assert (py.includes ('fetchMarginModes ()'), 'in-string method mention keeps the source space');
}

// 5) PHP: ->-shaped prose inside a string is data, not a call (limitless class)
{
    const { php } = transpileSnippet ("        throw new ArgumentsRequired (this.id + ' pass params.conditionId (a bytes32 hex string)');");
    assert (php.includes ('conditionId (a bytes32'), 'php prose parenthetical keeps the space');
}

// 6) Snake-cased mention inside a python string keeps its space (binance class)
{
    const { py } = transpileSnippet ("        throw new InvalidOrder (this.id + ' use this.priceToPrecision (symbol, amount) ' + body);");
    assert (py.includes ('priceToPrecision (symbol, amount)'), 'in-string call-shaped prose keeps the space');
}

// 7) Escaped quote inside a string does not desync the printer
{
    const { py } = transpileSnippet ("        throw new ExchangeError (this.id + ' can\\'t resolve (key) here');");
    assert (py.includes ('resolve (key)'), 'escaped quote handled, prose space kept');
}

// 8) Real calls on later lines still collapse after any of the above
{
    const { py } = transpileSnippet ([
        "        const a = this.safeString (x, 'label (raw)');",
        '        this.bar (baz);',
    ].join ('\n'));
    assert (py.includes ("'label (raw)'"), 'string arg intact');
    assert (py.includes ('self.bar(baz)'), 'subsequent call collapses');
}

console.log ('All E225 string-paren regressions passed.');
