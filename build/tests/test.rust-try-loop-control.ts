import assert from 'node:assert/strict';
import { printStmts } from '../ir/printers/rust/stmt.js';
import type { RustMethodContext } from '../ir/printers/rust/context.js';
import type { IRExpr, IRStmt } from '../ir/types.js';

const int = (value: number): IRExpr => ({ kind: 'intLit', value, type: { kind: 'int' } });
const ret = (value: number): IRStmt => ({ kind: 'returnStmt', value: int(value) });
const repeat = (body: IRStmt[]): IRStmt => ({
    kind: 'forRange', varName: 'i', start: int(0), end: int(3), step: int(1), inclusive: false, direction: 'up', body,
});
const attempt = (tryBody: IRStmt[]): IRStmt => ({
    kind: 'tryStmt', tryBody, catchBody: [ret(7)],
});
const fail: IRStmt = { kind: 'throwStmt', expr: { kind: 'strLit', value: 'fixture error', type: { kind: 'string' } } };
const breaking: IRStmt = { kind: 'breakStmt' };
const continuing: IRStmt = { kind: 'continueStmt' };

function render(body: IRStmt[], base = false): string {
    const lines: string[] = [];
    const ctx: RustMethodContext = {
        method: {
            name: 'fixture', snakeName: 'fixture', params: [], returnType: { kind: 'int' },
            isAsync: true, isStatic: false, isOverride: false, hasAwait: false, visibility: 'public', body,
        },
        isWs: false, isPrediction: false, parentExchangeId: '', parentIsWs: false,
        restExchangeImports: new Map(), isTypedUnified: false, isDescribe: false,
        isAsync: true, inTryAsync: false, inTrySync: false, retTy: 'i64',
        mutatesThis: false, localOptions: false, mutatingMethods: new Set(), recursiveCalls: new Set(),
        ownMethods: new Map(), ownMethodSigs: new Map(), params: new Map(), cacheRows: new Map(),
        tmpCounter: 0, indentUnit: '    ', vars: new Map(),
        base: base ? { calls: new Map(), qualify: (name, args) => `${name}(${args.join(', ')})`, fallible: false } : undefined,
    };
    printStmts(ctx, lines, body, 1);
    return lines.join('\n');
}

const local = render([attempt([repeat([breaking]), repeat([continuing]), fail]), ret(0)]);
const outerBreak = render([repeat([attempt([breaking]), ret(9)]), ret(0)]);
const outerContinue = render([repeat([attempt([continuing]), ret(9)]), ret(0)]);
const nested = render([repeat([attempt([attempt([breaking])]), ret(9)]), ret(0)]);
const baseBreak = render([repeat([attempt([breaking]), ret(9)]), ret(0)], true);

if (process.argv.includes('--emit')) {
    console.log(JSON.stringify({ local, outerBreak, outerContinue, nested, baseBreak }));
} else {
    assert.match(local, /async \{[\s\S]+break;[\s\S]+continue;[\s\S]+else if let Err/);
    assert.match(outerBreak, /return None;[\s\S]+\}\)\)\.await;[\s\S]+\{ break; \}/);
    assert.match(outerContinue, /return None;[\s\S]+\}\)\)\.await;[\s\S]+\{ continue; \}/);
    assert.match(nested, /return None;[\s\S]+return None;[\s\S]+\{ break; \}/);
    assert.match(baseBreak, /call_typed\(async \{[\s\S]+return None;[\s\S]+\{ break; \}/);
}
