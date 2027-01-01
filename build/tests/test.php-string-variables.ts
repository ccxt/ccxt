// Run: npx tsx --test build/tests/test.php-string-variables.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { createInMemoryIRProgram, lowerSourceFile, PhpPrinter } from '../ir/index.js';

const phpPrinter = new PhpPrinter ();

function phpOf (body: string, paramsSig = ''): string {
    const src = [
        'type Dict = Record<string, any>;',
        'class Base {',
        '    urls: any;',
        '    orderbooks: any;',
        '    hmac (a: any, b: any): string { return ""; }',
        '    safeString (a: any, b: string, d?: string): string { return ""; }',
        '    seconds (): number { return 0; }',
        '}',
        'export default class X extends Base {',
        `    demo (${paramsSig}): void {`,
        body,
        '    }',
        '}',
    ].join ('\n');
    const { checker, sourceFile } = createInMemoryIRProgram (src, 'x.ts');
    const mod = lowerSourceFile (sourceFile, checker, { strict: false });
    return phpPrinter.printModule (mod, { async: false, includeHeader: false, includeImports: false });
}

function assertHas (php: string, expected: string) {
    assert.ok (php.includes (expected), `expected ${expected}\n--- got ---\n${php}`);
}

test ('query key named like a local stays literal, the local is prefixed', () => {
    const php = phpOf ([
        '        const signature = this.hmac (payload, secret);',
        "        queryString += '&signature=' + signature;",
    ].join ('\n'), 'queryString: string, payload: string, secret: string');
    assertHas (php, "$queryString .= '&signature=' . $signature;");
});

test ('url query built from a method argument', () => {
    const php = phpOf ("        const url = this.urls['api']['ws']['spot'] + '?listenKey=' + listenKey;", 'listenKey: string');
    assertHas (php, "$url = $this->urls['api']['ws']['spot'] . '?listenKey=' . $listenKey;");
});

test ('message hash with several variable-named segments', () => {
    const php = phpOf ([
        "        const depth = this.safeString (message, 'dp');",
        '        const orderbook = this.orderbooks[symbol];',
        "        const messageHash = 'uta:orderbook:' + symbol + ':depth:' + depth;",
    ].join ('\n'), 'message: Dict, symbol: string');
    assertHas (php, "$messageHash = 'uta:orderbook:' . $symbol . ':depth:' . $depth;");
});

test ('dict keys and double-quoted literals are data', () => {
    const php = phpOf ([
        "        const margin = this.safeString (market, 'super-margin-leverage-ratio', '1');",
        '        const x = { "margin": margin, "a margin.b": 1 };',
    ].join ('\n'), 'market: Dict');
    assertHas (php, "$this->safe_string($market, 'super-margin-leverage-ratio', '1')");
    assertHas (php, "'margin' => $margin");
    assertHas (php, "'a margin.b' => 1");
});

test ('escaped quotes and empty literals do not desync the printer', () => {
    const php = phpOf ("        const s = 'it\\'s ' + s0 + '' + 'end s';", 's0: string');
    assertHas (php, "$s = 'it\\'s ' . $s0 . '' . 'end s';");
});

test ('numeric addition emits + while string concatenation emits .', () => {
    const php = phpOf ([
        '        const goodTillBlockTime = this.seconds () + ttl;',
        "        const label = 'ttl:' + ttlStr;",
    ].join ('\n'), 'ttl: number, ttlStr: string');
    assertHas (php, '$goodTillBlockTime = $this->seconds() + $ttl;');
    assertHas (php, "$label = 'ttl:' . $ttlStr;");
});

test ('string lengths use the same units as slice offsets while binary lengths count bytes', () => {
    const php = phpOf ([
        '        const index = text.indexOf (token);',
        '        const tail = text.slice (index + token.length);',
        '        const size = data.length;',
    ].join ('\n'), 'text: string, token: string, data: Uint8Array');
    assertHas (php, '$index = mb_strpos($text, $token);');
    assertHas (php, '$tail = mb_substr($text, $index + mb_strlen($token));');
    assertHas (php, '$size = strlen($data);');
});
