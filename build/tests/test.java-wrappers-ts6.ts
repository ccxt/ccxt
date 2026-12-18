import assert from 'node:assert/strict';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import test from 'node:test';
import { parseMethodsFromTS, PREDICTION_BASE_TS } from '../generateJavaWrappers.js';
import { javaIsTypedMapDto } from '../javaTypedCore.js';

test('Java wrapper and core modules have no legacy transpiler dependencies', () => {
    for (const file of [ 'build/generateJavaWrappers.ts', 'build/javaTypedCore.ts' ]) {
        assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /ast-transpiler|stripOverloads|java-local-types/, file);
    }
});

test('Exchange and PredictionExchange implementations retain their Java wrapper types and defaults', () => {
    const methods = parseMethodsFromTS();
    const exchange = new Map(methods.map(m => [ m.name, m ]));
    assert.ok(methods.length >= 220);
    assert.equal(exchange.size, methods.length);
    assert.equal(exchange.get('fetchCurrencies')?.javaReturnType, 'Currencies');
    assert.equal(exchange.get('fetchMarkets')?.javaReturnType, 'List<MarketInterface>');
    assert.equal(exchange.get('watchOHLCV')?.isWatch, true);

    const optional = (method: string, name: string) => exchange.get(method)?.optionalParams.find(p => p.name === name);
    assert.deepEqual(optional('fetchOHLCV', 'timeframe'), {
        name: 'timeframe', javaType: 'String', isOptional: true, defaultValue: '"1m"',
    });
    assert.deepEqual(optional('fetchOpenInterestHistory', 'timeframe'), {
        name: 'timeframe', javaType: 'String', isOptional: true, defaultValue: '"1h"',
    });
    assert.deepEqual(optional('loadAccounts', 'reload'), {
        name: 'reload', javaType: 'Boolean', isOptional: true, defaultValue: 'false',
    });

    const prediction = new Map(parseMethodsFromTS(PREDICTION_BASE_TS).map(m => [ m.name, m.javaReturnType ]));
    assert.ok(prediction.size >= 25);
    assert.equal(prediction.get('fetchEvents'), 'List<PredictionEvent>');
    assert.equal(prediction.get('fetchEvent'), 'PredictionEvent');
    assert.equal(prediction.get('fetchTicker'), 'PredictionTicker');
    assert.equal(prediction.get('fetchTickers'), 'PredictionTickers');
    assert.equal(prediction.get('fetchOHLCV'), 'List<OHLCV>');
});

test('only Java DTOs extending TypedMap are recognized', () => {
    assert.equal(javaIsTypedMapDto('Order'), true);
    assert.equal(javaIsTypedMapDto('Position'), true);
    assert.equal(javaIsTypedMapDto('TypedMap'), false);
    assert.equal(javaIsTypedMapDto('Object'), false);
    assert.equal(javaIsTypedMapDto('DoesNotExist'), false);
});

test('parsing either base creates no temporary overload files', t => {
    const temporary = /\.nooverloads\..*\.ts$/;
    const files = () => fs.readdirSync('ts/src/base').filter(name => temporary.test(name));
    const before = files();
    // Observe writes even if the parser deletes the file before returning.
    const write = t.mock.method(fs, 'writeFileSync');
    syncBuiltinESMExports();
    try {
        parseMethodsFromTS();
        parseMethodsFromTS(PREDICTION_BASE_TS);
        assert.deepEqual(write.mock.calls.map(call => String(call.arguments[0])).filter(name => temporary.test(name)), []);
        assert.deepEqual(files(), before);
    } finally {
        write.mock.restore();
        syncBuiltinESMExports();
    }
});
