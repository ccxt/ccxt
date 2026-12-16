// Run: npx tsx --test build/tests/test.py-php-retire-helpers.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { createInMemoryIRProgram, lowerSourceFile, PhpPrinter, PythonPrinter } from '../ir/index.js';

// Use CCXT's nullable aliases: the in-memory checker itself has strictNullChecks off.
function check (body: string, expected: [string, string][], scriptMode = false) {
    const source = `
        type Int = number | undefined;
        type Num = number | undefined;
        type NullableList = any[] | undefined;
        class Base {
            value (): any { return undefined; }
            amount (): Num { return undefined; }
            page (): NullableList { return undefined; }
            offset (): number { return 1; }
        }
        export default class X extends Base {
            demo (a: number, b: number, n: Int, x: any, s: string, data: Uint8Array, other: Uint8Array,
                  rows: any[], more: any[], pair: [number, number], page: NullableList, exchange: any): void {
                ${body}
            }
        }`;
    const { checker, sourceFile } = createInMemoryIRProgram (source, 'helpers.ts');
    const mod = lowerSourceFile (sourceFile, checker, { strict: false });
    const options = { async: false, includeHeader: false, includeImports: false, scriptMode, uncamelcaseIdentifiers: scriptMode };
    const py = new PythonPrinter ().printModule (mod, options);
    const php = new PhpPrinter ().printModule (mod, options);
    for (const [pythonLine, phpLine] of expected) {
        assert.ok (py.split ('\n').some ((line) => line.trim () === pythonLine), `expected ${pythonLine}\n${py}`);
        assert.ok (php.split ('\n').some ((line) => line.trim () === phpLine + ';'), `expected ${phpLine}\n${php}`);
    }
}

test ('strip and binaryLength use native operations, grouping compound receivers', () => {
    check (`
        const trimmed = this.strip (s);
        const joined = this.strip (s + s);
        const size = this.binaryLength (this.value ());`, [
        ['trimmed = s.strip()', '$trimmed = trim($s)'],
        ['joined = (s + s).strip()', '$joined = trim($s . $s)'],
        ['size = len(self.value())', '$size = strlen($this->value())'],
    ]);
});

test ('binaryConcat handles empty, single and multiple buffers and preserves precedence', () => {
    check (`
        const empty = this.binaryConcat ();
        const one = this.binaryConcat (data);
        const first = this.binaryConcat (data, other, this.value ())[0];
        const choice = this.binaryConcat (x ? data : other, data);`, [
        ["empty = b''", "$empty = ''"],
        ['one = data', '$one = $data'],
        ['first = (data + other + self.value())[0]', '$first = ($data . $other . $this->value())[0]'],
        ['choice = ((data if x else other) + data)', '$choice = (($x ? $data : $other) . $data)'],
    ]);
});

test ('inArray uses strict PHP membership and cannot turn a Python equality into a comparison chain', () => {
    check (`
        const found = this.inArray (x, rows);
        const missing = !this.inArray (x, rows);
        const left = this.inArray (x, rows) === false;
        const right = true === this.inArray (a === b, rows);`, [
        ['found = (x in rows)', '$found = in_array($x, $rows, true)'],
        ['missing = (x not in rows)', '$missing = !in_array($x, $rows, true)'],
        ['left = (x in rows) is False', '$left = in_array($x, $rows, true) === false'],
        ['right = True is ((a == b) in rows)', '$right = true === in_array($a === $b, $rows, true)'],
    ]);
});

test ('arrayConcat distinguishes arrays and tuples, nullable lists and unvalidated responses', () => {
    check (`
        const merged = this.arrayConcat (rows, pair);
        const nullable = this.arrayConcat (this.page (), page);
        const dynamic = this.arrayConcat (rows, this.value ());`, [
        ['merged = (rows + pair)', '$merged = array_merge($rows, $pair)'],
        ['nullable = ((self.page() or []) + (page or []))', '$nullable = array_merge(($this->page() ?? array()), ($page ?? array()))'],
        ['dynamic = (rows + (self.value() or []))', "$dynamic = array_merge(...array_filter(array($rows, $this->value()), 'is_array'))"],
    ]);
});

test ('arraySlice selects binary-safe PHP substr and converts exclusive end indices to lengths', () => {
    check (`
        const tail = this.arraySlice (rows, -a);
        const prefix = this.arraySlice (rows, 0, n);
        const seed = this.arraySlice (data, 0, 32);
        const suffix = this.arraySlice (s, 1);
        const chunk = this.arraySlice (rows, a, b);
        const bytes = this.arraySlice (data, 2, 4);
        const selected = this.arraySlice (x ? rows : more, 1);
        const once = this.arraySlice (rows, this.offset (), 10);`, [
        ['tail = rows[-a:]', '$tail = array_slice($rows, -$a)'],
        ['prefix = rows[0:n]', '$prefix = array_slice($rows, 0, $n)'],
        ['seed = data[0:32]', '$seed = substr($data, 0, 32)'],
        ['suffix = s[1:]', '$suffix = substr($s, 1)'],
        ['chunk = rows[a:b]', '$chunk = array_slice($rows, $a, $b - $a)'],
        ['bytes = data[2:4]', '$bytes = substr($data, 2, 4 - 2)'],
        ['selected = (rows if x else more)[1:]', '$selected = array_slice($x ? $rows : $more, 1)'],
        ['once = rows[self.offset():10]', '$once = array_slice(array_slice($rows, 0, 10), $this->offset())'],
    ]);
});

test ('slice preserves empty ranges, negative ends and a nullable non-prefix end', () => {
    check (`
        const empty = this.arraySlice (rows, 0, 0);
        const reversed = this.arraySlice (rows, 3, 1);
        const middle = this.arraySlice (data, 1, -1);
        const rest = this.arraySlice (rows, 1, n);`, [
        ['empty = rows[0:0]', '$empty = array_slice($rows, 0, 0)'],
        ['reversed = rows[3:1]', '$reversed = array_slice($rows, 3, 0)'],
        ['middle = data[1:-1]', '$middle = substr($data, 1, -1)'],
        ['rest = rows[1:n]', '$rest = array_slice(array_slice($rows, 0, $n), 1)'],
    ]);
});

test ('sum uses grouped arithmetic for numbers and handles nullable and unknown values once', () => {
    check (`
        const zero = this.sum ();
        const total = this.sum (a, b, 1) * 2;
        const nullable = this.sum (n, this.amount ());
        const unknown = this.sum (a, this.value ());
        const single = this.sum (x);`, [
        ['zero = 0', '$zero = 0'],
        ['total = (a + b + 1) * 2', '$total = ($a + $b + 1) * 2'],
        ['nullable = sum(x for x in (n, self.amount()) if isinstance(x, (int, float)))', '$nullable = (($n ?? 0) + ($this->amount() ?? 0))'],
        ['unknown = sum(x for x in (a, self.value()) if isinstance(x, (int, float)))', "$unknown = array_sum(array_filter(array($a, $this->value()), 'is_numeric'))"],
        ['single = sum(x for x in (x,) if isinstance(x, (int, float)))', "$single = array_sum(array_filter(array($x), 'is_numeric'))"],
    ]);
});

test ('exchange receiver keeps all seven public methods in script mode', () => {
    check (`
        exchange.strip (s);
        exchange.binaryLength (data);
        exchange.binaryConcat (data, other);
        exchange.inArray (x, rows);
        exchange.arrayConcat (rows, more);
        exchange.arraySlice (rows, 0, 2);
        exchange.sum (a, b);`, [
        ['exchange.strip(s)', '$exchange->strip($s)'],
        ['exchange.binary_length(data)', '$exchange->binary_length($data)'],
        ['exchange.binary_concat(data, other)', '$exchange->binary_concat($data, $other)'],
        ['exchange.in_array(x, rows)', '$exchange->in_array($x, $rows)'],
        ['exchange.array_concat(rows, more)', '$exchange->array_concat($rows, $more)'],
        ['exchange.array_slice(rows, 0, 2)', '$exchange->array_slice($rows, 0, 2)'],
        ['exchange.sum(a, b)', '$exchange->sum($a, $b)'],
    ], true);
});
