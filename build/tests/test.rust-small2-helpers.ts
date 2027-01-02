import assert from 'node:assert/strict';
import test from 'node:test';
import { lowerSourceFile } from '../ir/lower.js';
import { RustPrinter } from '../ir/printers/rust.js';
import { createInMemoryIRProgram } from '../ir/program.js';

function print(body: string) {
    const { sourceFile, checker } = createInMemoryIRProgram(`
        type Dict = Record<string, any>;
        type List = any[];
        type int = number;
        type Int = int | undefined;
        class demo {
            probe(rows: List, data: Dict, raw: any, text: string, ms: int, n: number, since: Int = undefined) {
                ${body}
            }
        }`);
    return new RustPrinter().printModule(lowerSourceFile(sourceFile, checker, { strict: true }));
}

test('Rust isEmpty borrows concrete containers and returns a bool', () => {
    const out = print(`
        const result: Dict = {};
        result['x'] = 1;
        if (this.isEmpty(result)) return false;
        if (!this.isEmpty(rows)) return false;
        if (this.isEmpty(data)) return false;
        if (this.isEmpty(this.safeList(raw, 'legs', []))) return false;
        const keys = this.safeDict(raw, 'keys');
        if (this.isEmpty(keys)) return false;
        if (this.isEmpty(raw)) return false;
        return this.isEmpty(text);`);
    assert.match(out, /if result\.is_empty\(\) \{/);
    assert.match(out, /if !\(rows\.is_empty\(\)\) \{/);
    assert.match(out, /if data\.is_empty\(\) \{/);
    assert.equal(out.match(/self\.safe_list_k_t\(/g)?.length, 1);
    assert.match(out, /self\.safe_list_k_t\(raw, "legs"\)\)?\.is_empty\(\)/);
    assert.match(out, /self\.is_empty\(&\(keys\)\)/);
    assert.match(out, /self\.is_empty\(raw\)/);
    assert.match(out, /self\.is_empty\(Value::from\(text\)\)/);
});

test('Rust parseToInt preserves floating division, existing default and result shape', () => {
    const out = print(`
        const seconds = this.parseToInt(ms / 1000);
        const millis: int = this.parseToInt(since / 1000000);
        const now = this.parseToInt(this.milliseconds() / 1000);
        const unbounded = this.parseToInt(ms / 2);
        const dynamic = this.parseToInt(ms / n);
        const floating = this.parseToInt(n / 1000);`);
    assert.match(out, /seconds: Option<i64> = Some\(\(ms as f64 \/ 1000\.0\) as i64\);/);
    assert.match(out, /millis: i64 = \(since\.unwrap_or\(0\) as f64 \/ 1000000\.0\) as i64;/);
    assert.equal(out.match(/self\.milliseconds\(\)/g)?.length, 1);
    assert.match(out, /now: Option<i64> = Some\(.*self\.milliseconds\(\).* as f64 \/ 1000\.0\) as i64\);/);
    for (const name of ['unbounded', 'dynamic', 'floating']) {
        assert.ok(out.includes(`${name}: Option<i64> = self.parse_to_int(`), name);
    }
});

test('Rust consumes proven parseToInt results directly in arithmetic and formatting', () => {
    const out = print(`
        const plus = (this.parseToInt(ms / 1000) as int) + 99;
        const display = (this.parseToInt(ms / 1000) as int) + 's';`);
    assert.match(out, /plus: i64 = \(\(ms as f64 \/ 1000\.0\) as i64 \+ \(99i64\)\);/);
    assert.match(out, /format!\("\{\}\{\}", \(ms as f64 \/ 1000\.0\) as i64, "s"\)/);
});

test('Rust parseToInt skips the numeric text round trip only for bounded integers', () => {
    const out = print(`
        const count = this.parseToInt(100);
        const bit = this.parseToInt(ms % 2);
        const wide = this.parseToInt(ms);
        const missing = this.parseToInt(since);
        const unknown = this.parseToInt(raw);
        const token = this.parseToInt(text);`);
    assert.match(out, /count: Option<i64> = Some\(100i64\);/);
    assert.match(out, /bit: Option<i64> = Some\(.*ms.* % .*2i64.*\);/);
    assert.match(out, /self\.parse_to_int\(&\(ms\)\)/);
    assert.match(out, /self\.parse_to_int\(&\(since\)\)/);
    assert.match(out, /self\.parse_to_int\(raw\)/);
    assert.match(out, /self\.parse_to_int\(text\)/);
});
