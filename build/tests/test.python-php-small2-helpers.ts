// Run: npx tsx --test build/tests/test.python-php-small2-helpers.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { createInMemoryIRProgram } from '../ir/program.js';
import { lowerSourceFile } from '../ir/lower.js';
import { PhpPrinter } from '../ir/printers/php.js';
import { PythonPrinter } from '../ir/printers/python.js';

const source = `
    type Int = number | undefined;
    type Dict = { [key: string]: any };
    class ArrayCache extends Array<any> {}
    class ArrayAccess { count (): number { return 0; } }
    export default class X {
        demo (since: number, maybe: Int, x: any, s: string, rows: string[], page: string[] | undefined,
              data: Dict, cache: ArrayCache, obj: ArrayAccess, other: any): void {
            const seconds = this.parseToInt (since / 1000);
            const half = this.parseToInt (s.length / 2);
            const asserted = this.parseToInt ((x as number) / 2);
            const constant = this.parseToInt (100);
            const rounded = this.parseToInt (Math.ceil (since / 10));
            const down = this.parseToInt (Math.floor (since / 10));
            const nearest = this.parseToInt (Math.round (since / 10));
            const text = this.parseToInt ('1.5');
            const unknown = this.parseToInt (x);
            const nullable = this.parseToInt (maybe);
            const dynamic = this.parseToInt (x / 1000);
            const large = this.parseToInt (9007199254740992);
            if (!this.isEmpty (rows)) { this.touch (); }
            if (this.isEmpty (page)) { this.touch (); }
            const hasData = !this.isEmpty (data);
            const same = this.isEmpty (rows) === false;
            const mapping: Dict = {};
            const blank = this.isEmpty (mapping);
            const cast = this.isEmpty (x as string[]);
            const raw = this.isEmpty (x);
            const string = this.isEmpty (s);
            const cached = this.isEmpty (cache);
            const object = this.isEmpty (obj);
            const bytes = this.encode (x);
            const first = this.encode (s + this.next ())[0];
            const choice = this.encode (x ? s : this.next ())[0];
            const external = other.encode (s);
            const check = other.isEmpty (rows);
            const count = other.parseToInt (100);
        }
        shadow (since: number, float: any): void {
            const value = this.parseToInt (since / 1000);
        }
        shadowLocal (since: number): void {
            const earlier = this.parseToInt (since / 1000);
            const int = 0;
        }
    }`;
const { checker, sourceFile } = createInMemoryIRProgram (source, 'small2.ts');
const mod = lowerSourceFile (sourceFile, checker, { strict: false });
const opts = { async: false, includeHeader: false, includeImports: false, uncamelcaseIdentifiers: true };
const py = new PythonPrinter ().printModule (mod, opts);
const php = new PhpPrinter ().printModule (mod, opts);

function lines (output: string, ...expected: string[]) {
    const actual = output.split ('\n').map ((line) => line.trim ());
    for (const line of expected) assert.ok (actual.includes (line), `missing ${line}\n${output}`);
}

test ('Python preserves float rounding on numeric division and respects shadowed builtins', () => {
    lines (py, 'seconds = int(float(since / 1000))', 'half = int(len(s) / 2)', 'asserted = self.parse_to_int((x) / 2)', 'constant = 100',
        "text = self.parse_to_int('1.5')", 'unknown = self.parse_to_int(x)', 'nullable = self.parse_to_int(maybe)',
        'dynamic = self.parse_to_int(x / 1000)', 'large = self.parse_to_int(9007199254740992)',
        'value = self.parse_to_int(since / 1000)', 'earlier = self.parse_to_int(since / 1000)', 'count = other.parse_to_int(100)');
});

test ('PHP removes redundant integer conversions but not precision-sensitive division', () => {
    lines (php, '$constant = 100;', '$rounded = ((int) ceil($since / 10));', '$seconds = $this->parse_to_int($since / 1000);',
        '$down = ((int) floor($since / 10));', '$nearest = ((int) round($since / 10));',
        "$text = $this->parse_to_int('1.5');", '$unknown = $this->parse_to_int($x);', '$nullable = $this->parse_to_int($maybe);',
        '$large = $this->parse_to_int(9007199254740992);', '$count = $other->parse_to_int(100);');
});

test ('Python collection tests retain boolean values and comparison precedence', () => {
    lines (py, 'if rows:', 'if not page:', 'has_data = bool(data)', 'same = (not rows) is False',
        'blank = (not mapping)', 'cast = self.is_empty(x)',
        'raw = self.is_empty(x)', 'string = self.is_empty(s)', 'cached = self.is_empty(cache)',
        'object = self.is_empty(obj)', 'check = other.is_empty(rows)');
});

test ('PHP empty only tests arrays and nullable arrays, not caches or objects', () => {
    lines (php, 'if (!empty($rows)) {', 'if (empty($page)) {', '$has_data = !empty($data);', '$same = empty($rows) === false;',
        '$blank = empty($mapping);', '$cast = $this->is_empty($x);',
        '$raw = $this->is_empty($x);', '$string = $this->is_empty($s);', '$cached = $this->is_empty($cache);',
        '$object = $this->is_empty($obj);', '$check = $other->is_empty($rows);');
});

test ('only PHP this.encode is an identity; group non-atomic arguments and evaluate once', () => {
    lines (php, '$bytes = $x;', '$first = ($s . $this->next())[0];', '$choice = ($x ? $s : $this->next())[0];', '$external = $other->encode($s);');
    lines (py, 'bytes = self.encode(x)', 'external = other.encode(s)');
});
