import assert from 'node:assert/strict';
import test from 'node:test';
import { lowerSourceFile } from '../ir/lower.js';
import { CSharpPrinter } from '../ir/printers/csharp.js';
import { createInMemoryIRProgram } from '../ir/program.js';

test('C# only specializes helpers with matching overload, null and copy semantics', () => {
    const { sourceFile, checker } = createInMemoryIRProgram(`class Demo {
        demo(raw: any, s: string, n: number, buf: Uint8Array, maybe?: number) {
            if (typeof raw !== 'string') return undefined;
            const trimmed = this.strip(raw);
            const keys = ['a', 'b']; const other = this.safeList(raw, 'x');
            const pieces = s.split('/'); const rest = this.arraySlice(pieces, 1);
            const checks = [this.strip(s), this.inArray(s, keys), this.inArray(s, ['a']), this.inArray(1, keys), this.inArray(s, other), this.inArray(s, raw)];
            const merged = [this.arrayConcat(keys, keys), this.arrayConcat(keys, other)];
            const bytes = this.encode(s);
            const lengths = [this.binaryLength(bytes), this.binaryLength(buf), this.binaryLength(raw)];
            const copies = [this.binaryConcat(), this.binaryConcat(bytes, bytes), this.binaryConcat(bytes, buf)];
            const slices = [this.arraySlice(bytes, 0, 32), this.arraySlice(keys, -1)];
            const sums = [this.sum(n, 2), this.sum(2, 1), this.sum(this.seconds(), 60), this.sum(9007199254740992, 1), this.sum(1, maybe), this.sum(s, n)];
        }
        unknown(x: any) { return this.strip(x); }
    }`);
    const code = new CSharpPrinter().printModule(lowerSourceFile(sourceFile, checker, { strict: true }));
    assert.match(code, /raw is not string (_text\d+)[\s\S]*trimmed = \1\.Trim\(\)/);
    for (const fragment of [
        'pieces.Skip(1).ToList()', 'this.inArray(s, raw)', 's.Trim()',
        'keys.Contains(s)', 'new List<object>() { "a" }.Contains(s)', 'this.inArray(1, keys)', '(other?.Contains(s) ?? false)',
        'keys.Concat(keys).ToList()', 'this.arrayConcat(keys, other)', 'bytes.Length', '(buf?.Length ?? 0)', 'this.binaryLength(raw)',
        'Array.Empty<byte>()', 'bytes.Concat(bytes).ToArray()', 'this.binaryConcat(bytes, buf)', 'bytes[0..32]', 'this.arraySlice(keys, (-1L))',
        '(n + 2)', '(2L + 1L)', '(this.seconds() + 60L)', 'this.sum(9007199254740992L, 1)', 'this.sum(1, maybe)', 'this.sum(s, n)', 'this.strip(x)',
    ]) assert.ok(code.includes(fragment), `${fragment} missing in ${code}`);
});
