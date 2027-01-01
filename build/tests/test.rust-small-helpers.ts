import assert from 'node:assert/strict';
import test from 'node:test';
import { lowerSourceFile } from '../ir/lower.js';
import { RustPrinter } from '../ir/printers/rust.js';
import { createInMemoryIRProgram } from '../ir/program.js';

test('Rust uses native operations only for proven helper operands', () => {
    const { sourceFile, checker } = createInMemoryIRProgram(`
        class demo {
            check(key: string, rows: any[], more: any[], value: any, raw: Uint8Array) {
                const alias = raw;
                const unchecked = this.binaryConcat(alias, this.encode(key));
                const literal = this.inArray(key, ['red', 'blue', 'red']);
                const optional = this.inArray(this.safeString(value, 'key'), ['', 'red']);
                const bytes = this.encode(key);
                const length = this.binaryLength(bytes);
                const joined = this.binaryConcat(bytes, this.encode(key));
                const trimmed = this.strip(key);
                const merged = this.arrayConcat(rows, more);
                const part = this.arraySlice(rows, 0, 3);
                const tail = this.arraySlice(rows, -2);
                const total = this.sum(this.safeInteger(value, 'n'), 2);
                const common = this.inArray('spot', rows);
                const numbers = this.inArray(this.safeInteger(value, 'id'), [1, 2]);
                const numeric = this.inArray('01', rows);
                const mixed = this.inArray(key, ['red', 1]);
                const dynamic = this.inArray(key, value);
                const fallback = this.arrayConcat(rows, value);
                const bound = this.arraySlice(rows, value);
                const unknown = this.binaryConcat(bytes, value);
                const size = this.binaryLength(value);
                const text = this.strip(value);
                const sum = this.sum(value, 1);
            }
        }`);
    const out = new RustPrinter().printModule(lowerSourceFile(sourceFile, checker, { strict: true }));
    assert.match(out, /matches!\(key, "red" \| "blue"\)/);
    assert.match(out, /\.as_deref\(\), Some\("" \| "red"\)\)/);
    assert.match(out, /bytes\.0\.len\(\) as i64/);
    assert.match(out, /Bytes\(Arc::new\(\[.*\.concat\(\)\)\)/);
    assert.match(out, /key\.trim\(\)/);
    assert.match(out, /merged: List = Arc::new\(\[.*\.concat\(\)\)/);
    assert.match(out, /part: List = Arc::new\(rows\[\.\.rows\.len\(\)\.min\(3\)\]\.to_vec\(\)\)/);
    assert.match(out, /rows\.len\(\)\.saturating_sub\(2\)/);
    assert.match(out, /\.flatten\(\)\.reduce\(std::ops::Add::add\)/);
    assert.match(out, /rows\.contains\(&Value::Str\("spot"\.into\(\)\)\)/);
    assert.match(out, /matches!\(.*Some\(1 \| 2\)\)/);
    assert.match(out, /self\.in_array\("01",/);
    assert.equal(out.match(/self\.in_array\(/g)?.length, 3);
    assert.equal(out.match(/self\.binary_concat\(/g)?.length, 2);
    for (const helper of ['sum', 'array_concat_t', 'array_slice', 'binary_length', 'strip']) {
        assert.equal(out.split(`self.${helper}(`).length, 2, helper);
    }
});
