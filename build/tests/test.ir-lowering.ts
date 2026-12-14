import assert from 'node:assert/strict';
import test from 'node:test';
import { lowerSourceFile } from '../ir/lower.js';
import { createInMemoryIRProgram, createIRProgram } from '../ir/program.js';
import { IR_FLOAT, IR_INT, irNullable, type IRStmt } from '../ir/types.js';

function declaration(body: readonly IRStmt[], name: string) {
    const stmt = body.find(s => s.kind === 'varDecl' && s.name === name);
    assert.ok(stmt?.kind === 'varDecl' && stmt.init, name);
    return stmt;
}

test('conditional expressions retain dynamic arms and nullable integers', () => {
    const { sourceFile, checker } = createInMemoryIRProgram(`
        type Int = number | undefined;
        type Dict = Record<string, any>;
        type NullableDict = Dict | undefined;
        class Exchange {
            demo(raw: any, dict: Dict, parsed: NullableDict, n: Int, flag: boolean) {
                const response = (parsed !== undefined) ? parsed : raw;
                const reversed = flag ? raw : dict;
                const dynamic = raw ?? dict;
                const fallback = parsed ?? raw;
                const known = dict ?? raw;
                const empty = undefined ?? dict;
                const maybe = flag ? 1 : n;
                const resolved = n ?? 1;
                const min = Math.min(n, 500);
                const max = Math.max(1000, n);
                const mixed = Math.min(n, 1.5);
                const power = Math.pow(2, -1);
            }
        }`);
    const body = lowerSourceFile(sourceFile, checker, { strict: true }).classes[0].methods[0].body;
    const type = (name: string) => declaration(body, name).init!.type;
    for (const name of ['response', 'reversed', 'dynamic', 'fallback']) {
        assert.equal(type(name).kind, 'any', name);
    }
    assert.equal(declaration(body, 'response').varType.kind, 'any');
    assert.equal(type('known').kind, 'dict');
    assert.equal(type('empty').kind, 'dict');
    assert.deepEqual(type('maybe'), irNullable(IR_INT));
    for (const name of ['resolved', 'min', 'max']) {
        assert.deepEqual(type(name), IR_INT, name);
    }
    assert.deepEqual(type('mixed'), IR_FLOAT);
    assert.deepEqual(type('power'), IR_FLOAT);
});

test('bitbank candle window and resolved timestamp stay integral', () => {
    const file = 'ts/src/bitbank.ts';
    const { program, checker } = createIRProgram([file]);
    const mod = lowerSourceFile(program.getSourceFile(file)!, checker, { strict: true });
    const body = mod.classes[0].methods.find(m => m.name === 'fetchOHLCV')!.body;
    for (const name of ['duration', 'windowLimit', 'windowMs', 'sinceResolved']) {
        const stmt = declaration(body, name);
        assert.deepEqual(stmt.varType, IR_INT, name);
        assert.deepEqual(stmt.init!.type, IR_INT, name);
    }
    assert.deepEqual(declaration(body, 'limitResolved').init!.type, irNullable(IR_INT));
});
