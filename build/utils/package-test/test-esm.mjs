import assert from 'node:assert/strict';
import ccxt from 'ccxt';
import BinancePro from 'ccxt/pro/binance';
import BinanceProJs from 'ccxt/pro/binance.js';
import BinanceRest from 'ccxt/binance';
import Polymarket from 'ccxt/prediction/polymarket';
import { Exchange, BaseExchange } from 'ccxt/base/Exchange';
import { ExchangeError, NetworkError } from 'ccxt/base/errors';

console.log('[ESM] Version', ccxt.version);
console.log('[ESM] number of exchanges:', Object.keys(ccxt.exchanges).length);

const pro = new BinancePro();
assert.equal(pro.id, 'binance');
assert.equal(pro.has.ws, true);
assert.equal(BinancePro, BinanceProJs);
assert.ok(pro instanceof Exchange);

const rest = new BinanceRest();
assert.equal(rest.id, 'binance');
assert.ok(rest instanceof Exchange);

const poly = new Polymarket();
assert.equal(poly.id, 'polymarket');
assert.equal(poly.has.prediction, true);
assert.ok(poly instanceof BaseExchange);

assert.equal(typeof ExchangeError, 'function');
assert.equal(typeof NetworkError, 'function');

let blockedErr;
try {
    await import('ccxt/abstract/binance');
} catch (err) {
    blockedErr = err;
}
assert.ok(blockedErr, 'expected ccxt/abstract/binance import to fail');
assert.equal(blockedErr.code, 'ERR_PACKAGE_PATH_NOT_EXPORTED');

console.log('[ESM] Subpath exports and internal exclusions OK');
