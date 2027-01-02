import assert from 'node:assert/strict';
import test from 'node:test';
import { lowerSourceFile } from '../ir/lower.js';
import { GoPrinter } from '../ir/printers/go.js';
import { createInMemoryIRProgram } from '../ir/program.js';

function printGo(methods: string): string {
    const { sourceFile, checker } = createInMemoryIRProgram(`
        type int = number;
        type Int = int | undefined;
        type Str = string | undefined;
        class Demo { ${methods} }`);
    return new GoPrinter().printModule(lowerSourceFile(sourceFile, checker, { strict: true }));
}

test('Go parseToInt truncates runtime floats, not fractional constants or inner divisions', () => {
    const code = printGo(`
        demo(value: number, divisor: int, x: any, text: string) {
            const whole = this.parseToInt(value);
            const seconds = this.parseToInt(value / 1000);
            const ratio = this.parseToInt(this.milliseconds() / divisor);
            const fraction = this.parseToInt(0.5);
            this.parseToInt(value);
            return [whole, seconds, ratio, fraction, this.parseToInt(x), this.parseToInt(text)];
        }`);
    assert.ok(code.includes('var whole int64 = int64(value)'));
    assert.ok(code.includes('var seconds int64 = int64(value / float64(1000))'));
    assert.ok(code.includes('var ratio int64 = int64(float64(this.Milliseconds()) / float64(divisor))'));
    assert.ok(code.includes('this.ParseToInt(0.5)'));
    assert.ok(code.includes('\n\tthis.ParseToInt(value)\n'));
    assert.ok(code.includes('this.ParseToInt(x), this.ParseToInt(text)'));
});

test('Go parseToInt preserves float64 rounding on guarded pointers and the nil sentinel otherwise', () => {
    const code = printGo(`
        demo(since: Int, x: any, amount: number | undefined) {
            if (amount !== undefined) return this.parseToInt(amount);
            const before = this.parseToInt(since);
            const missing = this.parseToInt(this.safeInteger(x, 'id'));
            const present = this.parseToInt(this.safeInteger(x, 'id', 0));
            if (since !== undefined) {
                const after = this.parseToInt(since);
                return [after, this.parseToInt(since / 1000)];
            }
            return [before, missing, present];
        }`);
    assert.ok(code.includes('return int64(*amount)'));
    assert.ok(code.includes('var after int64 = int64(float64(*since))'));
    assert.ok(code.includes('int64(*since / 1000)'));
    assert.ok(code.includes('var present int64 = int64(float64(*this.SafeInteger(x, "id", 0)))'));
    assert.ok(code.includes('var before int64 = this.ParseToInt(since)'));
    assert.ok(code.includes('var missing int64 = this.ParseToInt(this.SafeInteger(x, "id"))'));
});

test('Go isEmpty checks length only for slices and maps, including nil ones', () => {
    const code = printGo(`
        rows(): string[] { return ['a']; }
        demo(x: any, text: string, opt: Str) {
            const dict = { 'id': text };
            const empty = this.isEmpty(dict);
            if (!this.isEmpty(this.rows())) return empty;
            return [this.isEmpty(x), this.isEmpty(text), this.isEmpty(opt), this.isEmpty(this.options)];
        }`);
    assert.ok(code.includes('var empty bool = len(dict) == 0'));
    assert.ok(code.includes('if len(this.Rows()) != 0 {'));
    assert.equal(code.split('this.Rows()').length, 2);
    assert.ok(code.includes('this.IsEmpty(x), this.IsEmpty(text), this.IsEmpty(opt), this.IsEmpty(this.Options)'));
});

test('Go encode passes strings through to crypto without changing local types or unwrapping nullable inputs', () => {
    const code = printGo(`
        data(): string { return 'payload'; }
        demo(x: any, text: string, key: Str) {
            const payload = this.encode(this.data());
            const signature = this.hmac(this.encode(text), this.encode(this.secret), sha256);
            if (key !== undefined) return this.encode(key);
            return [payload, signature, this.encode(key), this.encode(x)];
        }`);
    assert.ok(code.includes('var payload string = this.Data()'));
    assert.equal(code.split('this.Data()').length, 2);
    assert.ok(code.includes('this.Hmac(text, this.Secret,'));
    assert.ok(code.includes('return *key'));
    assert.ok(code.includes('this.Encode(key), this.Encode(x)'));
});
