import assert from 'node:assert/strict';
import test from 'node:test';
import { lowerSourceFile } from '../ir/lower.js';
import { createInMemoryIRProgram } from '../ir/program.js';
import { JavaPrinter } from '../ir/printers/java.js';

test('Java emits native helpers only for known boxes, lists and ranges', () => {
    const { sourceFile, checker } = createInMemoryIRProgram(`class Venue {
        demo(raw: any, s: string | undefined, names: string[], bytes: Uint8Array) {
            if (typeof raw !== 'string') { return undefined; }
            const text = this.strip(raw);
            const parts = text.split('-');
            const rest: string[] = this.arraySlice(parts, 1);
            const words = ['a', 'b'];
            const other = [this.strip(s), this.binaryLength(names), this.arrayConcat(names, rest)];
            for (let i = 0; i < 2; i++) { const index = this.sum(i, i); }
            this.sum(1, 2);
            return [this.inArray(s, words), this.inArray(s, ['a']), this.inArray(s, names), this.inArray(s, [1]),
                this.binaryLength(bytes), this.binaryConcat(), this.binaryConcat(bytes, bytes), this.arraySlice(names, -1),
                this.sum(0.5, 1), this.sum(0.5, 0.5), this.sum(9007199254740992, 1), this.sum(this.safeInteger(names, 0), 1)];
        }
    }`);
    const java = new JavaPrinter().printModule(lowerSourceFile(sourceFile, checker, { strict: true }));
    for (const fragment of ['raw instanceof String raw2', 'raw2.trim()', 'new ArrayList<>(parts.subList(1, parts.size()))',
        'this.strip(s)', 'this.binaryLength(names)', 'this.arrayConcat(names, rest)',
        '((long) i + i)', 'this.sum(1L, 2L);', 'words.contains(s)', 'Arrays.asList("a").contains(s)', 'this.inArray(s, names)',
        'this.inArray(s, new ArrayList<Object>', 'bytes.length', 'new byte[0]', 'this.binaryConcat(bytes, bytes)', 'this.arraySlice(names,',
        '(0.5 + 1L)', 'this.sum(0.5, 0.5)', 'this.sum(9007199254740992L, 1L)', 'this.sum(this.safeInteger(names, 0L), 1L)']) {
        assert.ok(java.includes(fragment), `${fragment}\n${java}`);
    }
});
