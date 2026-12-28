import assert from 'node:assert/strict';
import test from 'node:test';
import Exchange from '../../ts/src/base/Exchange.js';

test('currency code lookup respects cached records, supplied currencies and common aliases', () => {
    const exchange = new Exchange();
    exchange.commonCurrencies = { 'XBT': 'BTC' };
    const supplied = exchange.safeCurrency('GBP');
    assert.equal(exchange.safeCurrencyCode('xbt'), 'BTC');
    assert.equal(exchange.safeCurrencyCode(''), undefined);
    assert.equal(exchange.safeCurrencyCode(undefined), undefined);
    assert.equal(exchange.safeCurrencyCode(undefined, supplied), 'GBP');
    assert.equal(exchange.safeCurrencyCode('xbt', supplied), 'BTC');
    exchange.currencies_by_id = { 'xbt': supplied };
    assert.equal(exchange.safeCurrency('xbt'), supplied);
    assert.equal(exchange.safeCurrencyCode('xbt'), 'GBP');
    assert.equal(exchange.safeCurrencyCode('XBT'), 'BTC');
    exchange.substituteCommonCurrencyCodes = false;
    assert.equal(exchange.safeCurrencyCode('XBT'), 'XBT');
});

test('currency defaults preserve explicit fields and aggregate network data', () => {
    const exchange = new Exchange();
    const first = exchange.safeCurrencyStructure({});
    const second = exchange.safeCurrencyStructure({});
    assert.notEqual(first.networks, second.networks);
    assert.notEqual(first.fees, second.fees);
    assert.notEqual(exchange.safeDict(first.limits, 'deposit'), exchange.safeDict(second.limits, 'deposit'));
    assert.deepEqual(first.limits, {
        deposit: { min: undefined, max: undefined },
        withdraw: { min: undefined, max: undefined },
    });
    const limits = { withdraw: { min: 1 } };
    assert.deepEqual(exchange.safeCurrencyStructure({ limits }).limits, limits);
    assert.equal(exchange.safeCurrencyStructure({ limits: null }).limits, null);
    const explicit = exchange.safeCurrencyStructure({ networks: null, fees: null, limits: undefined });
    assert.equal(explicit.networks, null);
    assert.equal(explicit.fees, null);
    assert.equal(explicit.limits, undefined);
    const result = exchange.safeCurrencyStructure({ networks: {
        A: { fee: 3, deposit: false, withdraw: true, limits: { deposit: { min: 2 } } },
        B: { fee: 1, deposit: true, withdraw: false, limits: { deposit: { min: 1 } } },
    } });
    assert.deepEqual([result.fee, result.deposit, result.withdraw, exchange.safeDict(result.limits, 'deposit')?.['min']], [1, true, true, 1]);
    assert.deepEqual(Object.keys(result), Object.keys(first));
});

test('currency cache hits read one record and code misses avoid record construction', () => {
    const exchange = new Exchange();
    const cached = exchange.safeCurrency('BTC');
    let reads = 0;
    exchange.currencies_by_id = { get BTC() { reads++; return cached; } };
    assert.equal(exchange.safeCurrency('BTC'), cached);
    assert.equal(reads, 1);
    assert.equal(exchange.safeCurrencyCode('BTC'), 'BTC');
    assert.equal(reads, 2);
    exchange.safeCurrencyStructure = () => assert.fail('Unexpected full currency allocation');
    assert.equal(exchange.safeCurrencyCode('eth'), 'ETH');
});
