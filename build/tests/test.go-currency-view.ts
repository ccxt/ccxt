import assert from 'node:assert/strict';
import test from 'node:test';
import { printGoBase } from '../ir/printers/go/basePrinter.js';

test('Go currency helpers read the normalized currency view once per lookup', () => {
    const { content } = printGoBase('./ts/src/base/Exchange.ts', {});
    for (const method of ['SafeCurrency', 'SafeCurrencyCode']) {
        const start = content.indexOf('func (this *BaseExchange) ' + method + '(');
        assert.notEqual(start, -1, method);
        const body = content.slice(start, content.indexOf('\n}', start));
        assert.equal(body.match(/this\.CurrenciesByIdMap\.Get\(\)\[/g)?.length, 1, method);
        assert.doesNotMatch(body, /SafeDict\(this\.Currencies_by_id,/);
    }
});
