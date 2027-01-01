import assert from 'node:assert/strict';
import test from 'node:test';
import Exchange from '../../ts/src/base/Exchange.js';

test('market defaults preserve explicit overrides and keep nested maps independent', () => {
    const exchange = new Exchange();
    const empty = exchange.safeMarketStructure();
    const spot = exchange.safeMarketStructure({ spot: true, swap: true, future: null, option: 1, contract: 'yes', index: true,
        precision: undefined, limits: null, marginModes: { cross: false }, extra: 7 });
    assert.ok(spot && empty);
    assert.deepEqual(Object.keys(spot), [...Object.keys(empty), 'extra']);
    assert.equal(spot.precision, undefined);
    assert.equal(spot.limits, null);
    assert.deepEqual(spot.marginModes, { cross: false });
    assert.deepEqual([spot.swap, spot.future, spot.option, spot.contract, spot.index], [true, false, false, false, true]);
    const other = exchange.safeMarketStructure({ spot: false, contract: null });
    assert.ok(other);
    assert.equal(other.contract, null);
    const invalidSpot = exchange.safeMarketStructure({ spot: 'true', contract: null });
    assert.equal(invalidSpot?.contract, null);
    assert.notEqual(empty.limits!.amount, other.limits!.amount);
    assert.notEqual(empty.precision, other.precision);
    assert.notEqual(empty.marginModes, other.marginModes);
});

test('market lookup preserves disambiguation, fallback and malformed entries', () => {
    const exchange = new Exchange();
    const spot = exchange.safeMarketStructure({ id: 'X', spot: true, type: 'spot' });
    const swap = exchange.safeMarketStructure({ id: 'X', swap: true, type: 'swap' });
    exchange.markets_by_id = { X: [spot, swap], Y: [swap], 'A/B': [], 'C/D': null as any };
    assert.equal(exchange.safeMarket(undefined, spot), spot);
    assert.equal(exchange.safeMarket('Y', spot), swap);
    assert.equal(exchange.safeMarket('X', spot, undefined, 'swap'), swap);
    assert.throws(() => exchange.safeMarket('X'));
    assert.equal(exchange.safeMarket('A/B', spot, '/'), spot);
    assert.equal(exchange.safeMarket('C/D', spot, '/'), spot);
    assert.equal(exchange.safeMarket('BTC-USDT', spot, '-').symbol, 'BTC/USDT');
});
