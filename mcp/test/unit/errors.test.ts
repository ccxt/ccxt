import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isBenignStreamClose, toErrorEnvelope } from '../../ts/errors.js';
import { ccxt } from '../../ts/ccxt-loader.js';

class ExchangeClosedByUser extends Error {}
class NetworkError extends Error {}

test ('isBenignStreamClose recognizes ccxt.pro close-time rejections', () => {
    assert.equal (isBenignStreamClose (new ExchangeClosedByUser ('binance closedByUser')), true);
    assert.equal (isBenignStreamClose (new Error ('WebSocket connection closed')), true);
    assert.equal (isBenignStreamClose (new Error ('WebSocket was closed before the connection was established')), true);
    assert.equal (isBenignStreamClose (new Error ('socket hang up')), true);
    assert.equal (isBenignStreamClose (new Error ('read ECONNRESET')), true);
    assert.equal (isBenignStreamClose ('kraken closed by user'), true);
});

test ('a local DNS/getaddrinfo failure is not reported as the exchange being down', () => {
    const err = new NetworkError ('binance GET https://api.binance.com/... failed, reason: getaddrinfo ENOTFOUND api.binance.com');
    const env: any = toErrorEnvelope (err, { 'exchange': 'binance' });
    assert.equal (env.error.code, 'EXCHANGE_UNAVAILABLE');
    assert.match (env.error.hint, /local|dns|network/i, 'hint names the local cause');
    assert.ok (!env.error.hint.includes ('under maintenance'), 'must not blame the exchange for a local DNS failure');
});

test ('a genuine exchange-unavailable (non-DNS) keeps the plain retry hint', () => {
    const err = new NetworkError ('binance 503 Service Temporarily Unavailable');
    const env: any = toErrorEnvelope (err, { 'exchange': 'binance' });
    assert.equal (env.error.code, 'EXCHANGE_UNAVAILABLE');
    assert.ok (!/local network\/DNS/i.test (env.error.hint), 'a real 503 is not reclassified as local');
});

test ('a plain OperationFailed after a write is an unknown outcome, not an exchange error', () => {
    const err = new ccxt.OperationFailed ('binance {"code":-1006,"msg":"An unexpected response was received from the message bus. Execution status unknown."}');
    const write: any = toErrorEnvelope (err, { 'exchange': 'binance', 'mutating': true });
    assert.equal (write.error.code, 'UNKNOWN_OUTCOME');
    assert.equal (write.error.retryable, false);
    assert.match (write.error.hint, /"closed"/, 'reconcile also looks at closed orders');
    assert.equal ((toErrorEnvelope (err, { 'exchange': 'binance' }) as any).error.code, 'EXCHANGE_ERROR', 'reads are unchanged');
    assert.equal ((toErrorEnvelope (new ccxt.BadRequest ('x'), { 'mutating': true }) as any).error.code, 'BAD_REQUEST', 'definite rejections stay as they are');
});

test ('isBenignStreamClose does not swallow genuine faults', () => {
    assert.equal (isBenignStreamClose (new NetworkError ('ETIMEDOUT reaching host')), false);
    assert.equal (isBenignStreamClose (new Error ('Cannot read properties of undefined')), false);
    assert.equal (isBenignStreamClose (new TypeError ('x is not a function')), false);
    assert.equal (isBenignStreamClose (undefined), false);
    assert.equal (isBenignStreamClose (null), false);
});

test ('hosted error hints never point at a tool the hosted profile does not register', () => {
    class BadSymbol extends Error {}
    class BadRequest extends Error {}
    for (const error of [ new BadSymbol ('x does not have market symbol NOPE/XYZ'), new BadRequest ('bad') ]) {
        const local: any = toErrorEnvelope (error, { 'hosted': false });
        const hosted: any = toErrorEnvelope (error, { 'hosted': true });
        assert.equal (local.error.code, hosted.error.code);
        assert.doesNotMatch (hosted.error.hint, /search_events|describe_method/, hosted.error.code);
    }
    assert.match ((toErrorEnvelope (new BadSymbol ('x'), { 'hosted': false }) as any).error.hint, /search_events/, 'the local hint is unchanged');
});
