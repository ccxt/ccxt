import assert from 'node:assert/strict';
import test from 'node:test';
import { lowerSourceFile } from '../ir/lower.js';
import { CSharpPrinter } from '../ir/printers/csharp.js';
import { createInMemoryIRProgram } from '../ir/program.js';

function printCs(body: string): string {
    const { sourceFile, checker } = createInMemoryIRProgram(`
        type Dict = Record<string, any>;
        type int = number;
        type Int = number | undefined;
        class Demo {
            demo(raw: any, text: string, rows: any[], since: Int, id: int, params: Dict = {}) { ${body} }
        }`);
    return new CSharpPrinter().printModule(lowerSourceFile(sourceFile, checker, { strict: true }));
}

test('C# isEmpty reads fresh collections directly, keeping strings and objects boxed', () => {
    const code = printCs(`
        const entries: any[] = [];
        const request: Dict = {};
        const query = this.omit(params, 'id');
        const empty = this.isEmpty(entries);
        const missing = this.isEmpty(request);
        const present = !this.isEmpty(query);
        const plain = this.isEmpty(text);
        const opaque = !this.isEmpty(raw);
    `);
    assert.ok(code.includes('this.isEmpty(text)'));
    assert.ok(code.includes('!(this.isEmpty(raw))'));
    assert.ok(code.includes('bool empty = (entries.Count == 0);'));
    assert.ok(code.includes('bool missing = (request.Count == 0);'));
    assert.ok(code.includes('bool present = (query.Count != 0);'));
});

test('C# isEmpty treats null as empty and evaluates a collection producer once', () => {
    const code = printCs(`
        const empty = this.isEmpty(rows);
        const present = !this.isEmpty(this.safeDict(raw, 'data'));
        const items = this.safeList(raw, 'items', []);
        const missing = this.isEmpty(items);
    `);
    assert.equal(code.match(/this\.safeDict\(/g)?.length, 1);
    assert.ok(code.includes('bool empty = ((rows?.Count ?? 0) == 0);'));
    assert.ok(code.includes('bool present = (this.safeDict(raw, "data")?.Count > 0);'));
    assert.ok(code.includes('bool missing = ((items?.Count ?? 0) == 0);'));
});
