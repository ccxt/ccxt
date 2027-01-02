// @ts-nocheck
import assert from 'assert';
import ccxt from '../../../../ccxt.js';

export default function testOptionTypes () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange', 'options': { 'fetchX': { 'wrongBool': 'yes', 'wrongString': 5, 'wrongInteger': '5' } } });
    assert.throws (() => exchange.handleOptionBoolAndParams ({}, 'fetchX', 'wrongBool', false), (e) => (e instanceof ccxt.BadRequest) && e.message.includes ('fetchX() option wrongBool must be a boolean'));
    assert.strictEqual (exchange.handleOptionStringAndParams ({}, 'fetchX', 'wrongString', 'x')[0], 5);
    assert.strictEqual (exchange.handleOptionIntegerAndParams ({}, 'fetchX', 'wrongInteger', 1)[0], '5');
    const [ marginMode, params ] = exchange.handleMarginModeAndParams ('fetchX', { 'marginMode': false });
    assert.strictEqual (marginMode, false);
    assert (!('marginMode' in params));
}
