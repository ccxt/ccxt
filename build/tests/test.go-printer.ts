import assert from 'node:assert/strict';
import test from 'node:test';
import { lowerSourceFile } from '../ir/lower.js';
import { GoPrinter } from '../ir/printers/go.js';
import { createInMemoryIRProgram } from '../ir/program.js';

function printGo(methods: string): string {
    const { sourceFile, checker } = createInMemoryIRProgram(`class Demo { ${methods} }`);
    const mod = lowerSourceFile(sourceFile, checker, { strict: true });
    return new GoPrinter().printModule(mod);
}

test('Go uses native operations only for proven base-helper operands', () => {
    const code = printGo(`
        demo(s: string, opt: string | undefined, names: string[], x: any, rows: any[], data: Uint8Array, y: number, z: number) {
            const seed = this.arraySlice(data, 0, 32);
            const sig = this.eddsa(s, seed);
            const total = this.sum(y, z);
            let joined: any[] = [];
            joined = this.arrayConcat(joined, this.safeList(x, 'data', []));
            return [this.inArray(s, names), this.inArray(opt, ['a', 'b']), this.inArray(x, names), this.inArray(s, rows), this.inArray(s, []), joined,
                this.arrayConcat([x], []), this.arrayConcat([], []), this.arrayConcat(rows, []), this.arraySlice(rows, -2), this.arraySlice(x, 0),
                this.binaryConcat(data, data), this.binaryConcat(data, x), this.binaryLength(data), this.binaryLength(x),
                this.strip(s), this.strip(x), this.sum(x, 2), this.sum(2, 7), total, sig];
        }`);
    for (const fragment of ['slices.Contains(names, s)', 'opt != nil && slices.Contains([]string{"a", "b"}, *opt)', 'this.InArray(x, names)', 'this.InArray(s, rows)',
        'slices.Contains([]string{}, s)', 'joined = append(slices.Clone(joined),', 'slices.Concat([]any{x}, []any{})', 'append(slices.Clone([]any{}), []any{}...)', 'this.ArrayConcat(rows, []any{})',
        'append([]any{}, rows[max(0, int64(len(rows))-2):]...)', 'this.ArraySlice(x, 0)', 'append([]byte{}, data[:min(32, int64(len(data)))]...)',
        'slices.Concat(data, data)', 'this.BinaryConcat(data, x)', 'len(data)', 'this.BinaryLength(x)', 'strings.TrimSpace(s)', 'this.Strip(x)',
        'this.Sum(x, 2)', '(2 + 7)', '(y + z)']) assert.ok(code.includes(fragment), `${fragment} missing in ${code}`);
});

test('Go folds only adjacent pure duplicates in the same logical chain', () => {
    const code = printGo(`
        check(): boolean { return true; }
        demo(ok: boolean, x: any): boolean {
            if (ok && (x !== undefined) && (x !== null)) return true;
            if ((ok || (undefined === x)) || (x === null)) return true;
            if ((ok || (x !== undefined)) && (x !== null)) return true;
            if (ok && (x === undefined) && (x !== null)) return true;
            if (ok && this.check() && this.check()) return true;
            if (ok && (x !== undefined) && this.check() && (x !== null)) return true;
            return false;
        }`);
    assert.deepEqual(code.split('\n').filter(line => line.startsWith('\tif ')), [
        '\tif (ok) && (x != nil) {',
        '\tif (ok) || (x == nil) {',
        '\tif ((ok) || (x != nil)) && (x != nil) {',
        '\tif ((ok) && (x == nil)) && (x != nil) {',
        '\tif ((ok) && (this.Check())) && (this.Check()) {',
        '\tif (((ok) && (x != nil)) && (this.Check())) && (x != nil) {',
    ]);
});

test('Go goroutines return through the channel and leave nested results intact', () => {
    const code = printGo(`
        async demo(ok: boolean): Promise<any> {
            if (ok) return undefined;
            try { if (!ok) return 7; } catch (e) { return 9; }
            return (k: any) => null;
        }
        async fallback(): Promise<any> {}
        sync(): any { return null; }`);
    assert.ok(code.includes('demoBody(ch chan AsyncResult[any], ok bool) {\n\tdefer close(ch)\n\tdefer ReturnPanicError(ch)'));
    assert.ok(code.includes('if ok {\n\t\tch <- AsyncResult[any]{Value: nil}\n\t\treturn\n\t}'));
    assert.match(code, /Value: 7}\n\t{3}(tryReturned\d+) = true\n\t{3}return\n[\s\S]*Value: 9}\n\t\treturn\n\t}\n\tif \1 {\n\t\treturn\n\t}/);
    assert.ok(code.includes('ch <- AsyncResult[any]{Value: func(k any) any { return nil }}\n}'));
    assert.ok(code.includes('ch <- AsyncResult[any]{Value: nil}\n}'));
    assert.ok(code.includes('Sync() any {\n\treturn nil\n}'));
});

test('Go forwards optional arguments only to goroutines that extract them', () => {
    const code = printGo(`
        async ignored(ok: boolean, value?: string): Promise<any> { return ok; }
        async active(unused?: string, value: string = "x"): Promise<string> { return value; }
    `);
    assert.ok(code.includes('IgnoredAsync(ok bool, optionalArgs ...any) <-chan AsyncResult[any] {'));
    assert.ok(code.includes('go this.ignoredBody(ch, ok)'));
    assert.ok(code.includes('ignoredBody(ch chan AsyncResult[any], ok bool) {'));
    assert.ok(code.includes('go this.activeBody(ch, optionalArgs...)'));
    assert.ok(code.includes('activeBody(ch chan AsyncResult[string], optionalArgs ...any) {'));
    assert.ok(code.includes('GetArgString(optionalArgs, 1, "x")'));
});

test('Go embeds exchange-specific base structs for exchanges backed by base/exchanges', () => {
    const cases: Array<[string, string]> = [
        ['dydx', 'DydxExchange'],
        ['lighter', 'LighterExchange'],
        ['mexc', 'MexcExchange'],
        ['paradex', 'StarknetExchange'],
        ['extended', 'StarknetExchange'],
        ['apex', 'ZklinkExchange'],
        ['demo', 'Exchange'],
    ];
    for (const [id, expectedBase] of cases) {
        const { sourceFile, checker } = createInMemoryIRProgram(
            `export default class ${id} extends Exchange { describe() { return {}; } }`,
            `ts/src/${id}.ts`,
        );
        const mod = lowerSourceFile(sourceFile, checker, { strict: true });
        const code = new GoPrinter().printModule(mod);
        const goClass = id[0].toUpperCase() + id.slice(1);
        assert.ok(code.includes(`type ${goClass} struct {\n\t${expectedBase}\n}`), `${id}: expected ${expectedBase}`);
    }
});

test('Go preserves typed transaction slots inherited from LighterExchange', () => {
    const { sourceFile, checker } = createInMemoryIRProgram(`
        export default class lighter extends LighterExchange {
            sample(signer: any, request: any) {
                const [txType, txInfo, message] = this.lighterSignApproveIntegrator(signer, request);
                return [txType, txInfo, message];
            }
        }
        declare class LighterExchange {
            lighterSignApproveIntegrator(signer: any, request: any): any[];
        }`, 'ts/src/lighter.ts');
    const mod = lowerSourceFile(sourceFile, checker, { strict: true });
    const code = new GoPrinter().printModule(mod);
    assert.ok(code.includes('var txType uint8 ='));
    assert.ok(code.includes('var txInfo string ='));
    assert.ok(code.includes('var message string ='));
});
