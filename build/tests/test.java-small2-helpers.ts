import assert from 'node:assert/strict';
import test from 'node:test';
import { lowerSourceFile } from '../ir/lower.js';
import { createInMemoryIRProgram } from '../ir/program.js';
import { JavaPrinter } from '../ir/printers/java.js';

function print(body: string): string {
    const { sourceFile, checker } = createInMemoryIRProgram(`
        type Int = number | undefined;
        type Dict = Record<string, any>;
        class Example {
            demo(since: Int, raw: any, text: string, rows: any[], params: Dict) { ${body} }
        }`);
    return new JavaPrinter().printModule(lowerSourceFile(sourceFile, checker, { strict: true }));
}

test('Java keeps double division for a guarded Long and the Long box in map values', () => {
    const out = print(`
        if (since !== undefined) {
            params['ts'] = this.parseToInt(since / 1000);
            const zero = this.parseToInt(since / 0);
            const direct = this.parseToInt(since);
        }
        const nullable = this.parseToInt(since / 1000);
        const opaque = this.parseToInt(raw / 2);
        const decimal = this.parseToInt(2.5 / 2);
        const fromText = this.parseToInt(text);
    `);
    for (const name of ['zero', 'direct', 'nullable', 'opaque', 'decimal', 'fromText']) {
        assert.ok(out.includes(`${name} = this.parseToInt(`), name);
    }
    assert.ok(out.includes('.put("ts", Long.valueOf((long) (since / 1000.0)));'));
});

test('Java divides bounded lengths as integers and preserves already rounded results', () => {
    const out = print(`
        const count = this.parseToInt(rows.length / 20);
        const bytes = this.parseToInt(text.length / 2);
        const size = this.parseToInt(rows.length);
        const literal = this.parseToInt(300);
        const rounded = this.parseToInt(Math.floor(raw));
        if (since !== undefined) {
            since = undefined;
            const changed = this.parseToInt(since / 1000);
        }
    `);
    assert.ok(out.includes('changed = this.parseToInt('));
    assert.ok(out.includes('Long count = Long.valueOf((long) (rows).size() / 20L);'));
    assert.ok(out.includes('Long bytes = Long.valueOf((long) (text).length() / 2L);'));
    assert.ok(out.includes('Long size = Long.valueOf((long) (rows).size());'));
    assert.ok(out.includes('Long literal = Long.valueOf(300L);'));
    assert.ok(out.includes('Long rounded = Long.valueOf((long) Math.floor('));
});

test('Java recognizes non-null initializers but not reads without a default', () => {
    const out = print(`
        const micros = this.safeInteger(raw, 'ts', 0);
        const optional = this.safeInteger(raw, 'ts');
        const total = rows.length * 1000;
        const fees = this.safeList(raw, 'fees', []);
        const seconds = this.parseToInt(micros / 1000);
        const minutes = this.parseToInt(total / 60);
        const absent = this.parseToInt(optional / 1000);
        return (rows !== undefined) && !this.isEmpty(rows) && !this.isEmpty(fees);
    `);
    assert.ok(out.includes('absent = this.parseToInt('));
    assert.ok(out.includes('seconds = Long.valueOf((long) (micros / 1000.0));'));
    assert.ok(out.includes('minutes = Long.valueOf((long) (total / 60.0));'));
    assert.ok(out.includes('(!rows.isEmpty())'));
    assert.ok(out.includes('(!fees.isEmpty())'));
});

test('Java tests fresh collections directly and null-checks only plain collection bindings', () => {
    const out = print(`
        const items: any[] = [];
        const map: Dict = {};
        const empty = this.isEmpty(items);
        if (!this.isEmpty(map)) { return false; }
        if (this.isEmpty(rows)) { return this.isEmpty(raw); }
        if (this.isEmpty(text)) { return this.isEmpty(this.safeList(raw, 'a')); }
        this.isEmpty(rows);
        const bytes = this.encode('payload');
        return !this.isEmpty(params);
    `);
    assert.ok(out.includes('return this.isEmpty(raw);'));
    assert.ok(out.includes('this.isEmpty(text)'));
    assert.ok(out.includes('this.isEmpty(this.safeList(raw, "a", null))'));
    assert.ok(out.includes('this.isEmpty(rows);'));
    assert.ok(out.includes('byte[] bytes = this.encode("payload");'));
    assert.ok(out.includes('Boolean empty = items.isEmpty();'));
    assert.ok(out.includes('if (!map.isEmpty())'));
    assert.ok(out.includes('if ((rows == null || rows.isEmpty()))'));
    assert.ok(out.includes('return (params != null && !params.isEmpty());'));
});
